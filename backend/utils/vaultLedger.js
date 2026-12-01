const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

const toIdStr = (val) => {
    if (!val) return null;
    if (typeof val === 'string') return val;
    if (val._id) return val._id.toString();
    return val.toString();
};

const buildNameToIdMap = (members = []) => {
    const map = {};
    members.forEach((m) => {
        const uid = toIdStr(m.userId);
        if (uid && m.guestName) {
            map[m.guestName.toLowerCase()] = uid;
        }
    });
    return map;
};

const getCanonicalKey = (id, guestName, nameToId = {}) => {
    const idStr = toIdStr(id);
    if (idStr) return idStr;
    if (guestName && nameToId[guestName.toLowerCase()]) {
        return nameToId[guestName.toLowerCase()];
    }
    return guestName ? `guest:${guestName.toLowerCase()}` : 'unknown';
};

const getMemberKeyFromDoc = (member, nameToId = {}) => {
    return getCanonicalKey(member.userId, member.guestName, nameToId);
};

/**
 * Deterministic Waterfall Ledger Engine for a Vault Trip Group.
 *
 * Rules:
 * 1. Each Vault Member attending the trip starts with `openingVaultBalance`.
 *    Outside members start with 0.
 * 2. Expenses are processed chronologically (date ASC, _id ASC).
 * 3. `fundingSource === 'treasury'`:
 *    - Admin physically paid from the Vault Treasury.
 *    - Each split draws `min(split.amount, remainingVault[member])`.
 *    - Any uncovered shortfall (e.g., outsider or depleted vault member) is owed to Admin.
 * 4. `fundingSource === 'personal'`:
 *    - Payer paid out-of-pocket.
 *    - If `useVaultCredit !== false`, each split draws `min(split.amount, remainingVault[member])`.
 *    - Admin owes Payer the covered amount (to reimburse from held Vault cash).
 *    - Any uncovered shortfall is owed directly by the split member to Payer.
 * 5. Confirmed settlements reduce directed and net balances symmetrically.
 */
const computeVaultTripLedger = (group, expenses = [], settlements = []) => {
    const members = group?.members || [];
    const nameToId = buildNameToIdMap(members);
    const adminKey = toIdStr(group?.tripAdminId) || toIdStr(group?.createdBy) || 'unknown';

    const openingVault = {};
    const remainingVault = {};
    const vaultUsed = {};
    const balances = {};
    const directed = {}; // directed[A][B] > 0 means B owes A; < 0 means A owes B

    const ensureBalance = (key) => {
        if (balances[key] === undefined) balances[key] = 0;
        if (!directed[key]) directed[key] = {};
    };

    const addDebt = (debtorKey, creditorKey, rawAmount) => {
        const amount = round2(rawAmount);
        if (!debtorKey || !creditorKey || debtorKey === creditorKey || Math.abs(amount) < 0.005) {
            return;
        }
        ensureBalance(debtorKey);
        ensureBalance(creditorKey);

        balances[creditorKey] = round2(balances[creditorKey] + amount);
        balances[debtorKey] = round2(balances[debtorKey] - amount);

        directed[creditorKey][debtorKey] = round2((directed[creditorKey][debtorKey] || 0) + amount);
        directed[debtorKey][creditorKey] = round2((directed[debtorKey][creditorKey] || 0) - amount);
    };

    // Initialize member vault wallets
    let totalOpeningVault = 0;
    members.forEach((m) => {
        const key = getMemberKeyFromDoc(m, nameToId);
        const openAmt = m.isVaultMember ? round2(Math.max(0, Number(m.openingVaultBalance) || 0)) : 0;
        openingVault[key] = openAmt;
        remainingVault[key] = openAmt;
        vaultUsed[key] = 0;
        totalOpeningVault = round2(totalOpeningVault + openAmt);
    });

    // Sort expenses chronologically for deterministic waterfall
    const sortedExpenses = [...expenses].sort((a, b) => {
        const dA = new Date(a.date || a.createdAt || 0).getTime();
        const dB = new Date(b.date || b.createdAt || 0).getTime();
        if (dA !== dB) return dA - dB;
        const idA = toIdStr(a._id) || '';
        const idB = toIdStr(b._id) || '';
        return idA.localeCompare(idB);
    });

    let totalSpent = 0;
    let totalVaultUsed = 0;
    let totalTreasuryPaidOut = 0;
    let totalPersonalPaid = 0;
    const expenseBreakdowns = {};

    sortedExpenses.forEach((exp) => {
        const expId = toIdStr(exp._id);
        const expAmount = round2(exp.amount);
        const fundingSource = exp.fundingSource === 'treasury' ? 'treasury' : 'personal';
        const shouldUseVault = fundingSource === 'treasury' ? true : exp.useVaultCredit !== false;
        const payerKey = fundingSource === 'treasury'
            ? adminKey
            : getCanonicalKey(exp.payerId, exp.payerGuestName, nameToId);

        totalSpent = round2(totalSpent + expAmount);
        if (fundingSource === 'treasury') {
            totalTreasuryPaidOut = round2(totalTreasuryPaidOut + expAmount);
        } else {
            totalPersonalPaid = round2(totalPersonalPaid + expAmount);
        }

        let expVaultCovered = 0;
        let expShortfall = 0;
        const splitBreakdowns = [];

        (exp.splits || []).forEach((split) => {
            const memberKey = getCanonicalKey(split.userId, split.guestName, nameToId);
            const splitAmt = round2(split.amount);
            const avail = shouldUseVault ? (remainingVault[memberKey] || 0) : 0;
            const vaultCovered = round2(Math.min(splitAmt, Math.max(0, avail)));
            const shortfall = round2(splitAmt - vaultCovered);

            if (vaultCovered > 0) {
                remainingVault[memberKey] = round2((remainingVault[memberKey] || 0) - vaultCovered);
                vaultUsed[memberKey] = round2((vaultUsed[memberKey] || 0) + vaultCovered);
                totalVaultUsed = round2(totalVaultUsed + vaultCovered);
                expVaultCovered = round2(expVaultCovered + vaultCovered);
            }

            if (shortfall > 0) {
                expShortfall = round2(expShortfall + shortfall);
            }

            if (fundingSource === 'treasury') {
                // Admin paid from Treasury jar. Shortfall (outsider or depleted vault) is owed to Admin.
                if (shortfall > 0) {
                    addDebt(memberKey, adminKey, shortfall);
                }
            } else {
                // Payer paid from own pocket.
                // Admin reimburses Payer for vaultCovered portion from held vault cash.
                if (vaultCovered > 0) {
                    addDebt(adminKey, payerKey, vaultCovered);
                }
                // Split member personally owes Payer for any uncovered shortfall.
                if (shortfall > 0) {
                    addDebt(memberKey, payerKey, shortfall);
                }
            }

            splitBreakdowns.push({
                key: memberKey,
                amount: splitAmt,
                vaultCovered,
                shortfall
            });
        });

        if (expId) {
            expenseBreakdowns[expId] = {
                fundingSource,
                totalVaultCovered: expVaultCovered,
                totalShortfall: expShortfall,
                splits: splitBreakdowns
            };
        }
    });

    // Apply confirmed settlements
    (settlements || []).forEach((set) => {
        if (set.confirmed === false) return;
        const sameIds = toIdStr(set.fromUserId) && toIdStr(set.fromUserId) === toIdStr(set.toUserId);
        const fromKey = (sameIds && set.fromGuestName)
            ? getCanonicalKey(null, set.fromGuestName, nameToId)
            : getCanonicalKey(set.fromUserId, set.fromGuestName, nameToId);
        const toKey = (sameIds && set.toGuestName)
            ? getCanonicalKey(null, set.toGuestName, nameToId)
            : getCanonicalKey(set.toUserId, set.toGuestName, nameToId);
        // fromKey paid toKey -> reduces fromKey's debt to toKey -> equivalent to addDebt(toKey, fromKey, amount)
        addDebt(toKey, fromKey, set.amount);
    });

    // Clean near-zero floating noise
    Object.keys(balances).forEach((k) => {
        if (Math.abs(balances[k]) < 0.01) balances[k] = 0;
    });
    Object.keys(directed).forEach((a) => {
        Object.keys(directed[a]).forEach((b) => {
            if (Math.abs(directed[a][b]) < 0.01) directed[a][b] = 0;
        });
    });

    const isSettled = Object.values(balances).every((amt) => Math.abs(amt) <= 0.01);
    const totalRemainingVault = round2(
        Object.values(remainingVault).reduce((sum, v) => sum + v, 0)
    );
    const adminBalance = round2(balances[adminKey] || 0);

    return {
        adminKey,
        adminBalance,
        balances,
        directed,
        isSettled,
        openingVault,
        remainingVault,
        vaultUsed,
        totals: {
            totalOpeningVault,
            totalVaultUsed,
            totalRemainingVault,
            totalSpent,
            totalTreasuryPaidOut,
            totalPersonalPaid
        },
        expenseBreakdowns
    };
};

/**
 * Computes full Vault summary across contributions, closed trips, and optional live active trip.
 */
const computeVaultSummary = (vault, contributions = [], closedTrips = [], activeTripLedger = null) => {
    const members = vault?.members || [];
    const nameToId = buildNameToIdMap(members);

    const memberMap = {};
    const ensureMember = (key, meta = {}) => {
        if (!memberMap[key]) {
            memberMap[key] = {
                key,
                userId: meta.userId || null,
                dummyUserId: meta.dummyUserId || null,
                guestName: meta.guestName || null,
                name: meta.name || meta.guestName || 'Unknown',
                profilePic: meta.profilePic || null,
                contributed: 0,
                refunded: 0,
                adjustments: 0,
                netContributed: 0,
                usedClosedTrips: 0,
                usedActiveTrip: 0,
                totalUsed: 0,
                remainingBalance: 0,
                byMonth: {}
            };
        }
        return memberMap[key];
    };

    // Seed all Vault members
    members.forEach((m) => {
        const key = getMemberKeyFromDoc(m, nameToId);
        const uid = toIdStr(m.userId);
        const name = (m.userId && m.userId.name) || (m.dummyUserId && m.dummyUserId.name) || m.guestName || 'Unknown';
        ensureMember(key, {
            userId: uid,
            dummyUserId: toIdStr(m.dummyUserId),
            guestName: m.guestName || null,
            name,
            profilePic: m.userId?.profilePic || null
        });
    });

    // Aggregate contributions
    let grossCollected = 0;
    let totalRefunded = 0;
    let totalAdjustments = 0;
    const monthWiseMap = {};

    contributions.forEach((c) => {
        const key = getCanonicalKey(c.memberUserId, c.memberGuestName, nameToId);
        const entry = ensureMember(key, {
            userId: toIdStr(c.memberUserId),
            dummyUserId: toIdStr(c.memberDummyId),
            guestName: c.memberGuestName || null,
            name: (c.memberUserId && c.memberUserId.name) || c.memberGuestName || 'Unknown'
        });
        const amt = round2(c.amount);
        const month = c.forMonth || 'Unknown';

        if (!monthWiseMap[month]) {
            monthWiseMap[month] = { month, collected: 0, refunded: 0, net: 0, count: 0 };
        }
        if (!entry.byMonth[month]) {
            entry.byMonth[month] = 0;
        }

        if (c.type === 'refund') {
            entry.refunded = round2(entry.refunded + amt);
            totalRefunded = round2(totalRefunded + amt);
            monthWiseMap[month].refunded = round2(monthWiseMap[month].refunded + amt);
            monthWiseMap[month].net = round2(monthWiseMap[month].net - amt);
        } else if (c.type === 'adjustment') {
            entry.adjustments = round2(entry.adjustments + amt);
            totalAdjustments = round2(totalAdjustments + amt);
            monthWiseMap[month].collected = round2(monthWiseMap[month].collected + amt);
            monthWiseMap[month].net = round2(monthWiseMap[month].net + amt);
            entry.byMonth[month] = round2(entry.byMonth[month] + amt);
        } else {
            entry.contributed = round2(entry.contributed + amt);
            grossCollected = round2(grossCollected + amt);
            monthWiseMap[month].collected = round2(monthWiseMap[month].collected + amt);
            monthWiseMap[month].net = round2(monthWiseMap[month].net + amt);
            monthWiseMap[month].count += 1;
            entry.byMonth[month] = round2(entry.byMonth[month] + amt);
        }
    });

    // Aggregate closed trips vault usage
    let closedTripsVaultUsed = 0;
    (closedTrips || []).forEach((trip) => {
        const perMember = trip?.tripClosedSummary?.perMemberVaultUsed || [];
        perMember.forEach((item) => {
            const key = item.memberKey || getCanonicalKey(item.userId, item.guestName, nameToId);
            const used = round2(item.vaultUsed || 0);
            if (used > 0) {
                const entry = ensureMember(key, {
                    userId: toIdStr(item.userId),
                    guestName: item.guestName || null
                });
                entry.usedClosedTrips = round2(entry.usedClosedTrips + used);
                closedTripsVaultUsed = round2(closedTripsVaultUsed + used);
            }
        });
    });

    // Aggregate active trip live vault usage
    let activeTripVaultUsed = 0;
    if (activeTripLedger && activeTripLedger.vaultUsed) {
        Object.entries(activeTripLedger.vaultUsed).forEach(([key, usedRaw]) => {
            const used = round2(usedRaw);
            if (used > 0 && memberMap[key]) {
                memberMap[key].usedActiveTrip = round2(memberMap[key].usedActiveTrip + used);
                activeTripVaultUsed = round2(activeTripVaultUsed + used);
            }
        });
    }

    // Finalize member net & remaining balances
    let netCollected = 0;
    let totalUsed = 0;
    let remainingFund = 0;

    const perMember = Object.values(memberMap).map((m) => {
        m.netContributed = round2(m.contributed + m.adjustments - m.refunded);
        m.totalUsed = round2(m.usedClosedTrips + m.usedActiveTrip);
        m.remainingBalance = round2(m.netContributed - m.totalUsed);

        netCollected = round2(netCollected + m.netContributed);
        totalUsed = round2(totalUsed + m.totalUsed);
        remainingFund = round2(remainingFund + m.remainingBalance);
        return m;
    });

    const monthWise = Object.values(monthWiseMap).sort((a, b) => a.month.localeCompare(b.month));

    // Admin physical custody cash:
    // Book remaining fund minus adminBalance from active trip:
    // - If adminBalance > 0 (e.g. outsider owes admin ₹1k fronted from treasury), admin holds ₹1k less cash until repaid.
    // - If adminBalance < 0 (e.g. admin owes outsider ₹2k from vault), admin still physically holds that ₹2k until settled.
    const pendingAdminNet = activeTripLedger ? round2(activeTripLedger.adminBalance || 0) : 0;
    const adminHeldCash = round2(remainingFund - pendingAdminNet);

    return {
        grossCollected,
        totalRefunded,
        totalAdjustments,
        netCollected,
        closedTripsVaultUsed,
        activeTripVaultUsed,
        totalUsed,
        remainingFund,
        pendingAdminNet,
        adminHeldCash,
        perMember,
        monthWise
    };
};

module.exports = {
    round2,
    toIdStr,
    buildNameToIdMap,
    getCanonicalKey,
    getMemberKeyFromDoc,
    computeVaultTripLedger,
    computeVaultSummary
};

