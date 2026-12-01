const Vault = require('../models/Vault');
const VaultContribution = require('../models/VaultContribution');
const Group = require('../models/Group');
const GroupExpense = require('../models/GroupExpense');
const Settlement = require('../models/Settlement');
const User = require('../models/User');
const DummyUser = require('../models/DummyUser');
const {
    round2,
    toIdStr,
    buildNameToIdMap,
    getCanonicalKey,
    getMemberKeyFromDoc,
    computeVaultTripLedger,
    computeVaultSummary
} = require('../utils/vaultLedger');
const { parseISTDate } = require('../utils/istDate');

const isVaultMemberUser = (vault, userId) => {
    return vault.members.some((m) => m.userId && toIdStr(m.userId) === userId);
};

const isVaultAdmin = (vault, userId) => {
    return toIdStr(vault.adminId) === userId;
};

const isSupportAdmin = (vault, userId) => {
    return Boolean(vault.supportAdminId && toIdStr(vault.supportAdminId) === userId);
};

const canManageVault = (vault, userId) => {
    return isVaultAdmin(vault, userId) || isSupportAdmin(vault, userId);
};

/**
 * Loads a Vault, its contributions, closed trips, optional active trip + live ledger, and summary.
 */
const loadVaultComputed = async (vaultId) => {
    const vault = await Vault.findById(vaultId)
        .populate('adminId', 'name email profilePic')
        .populate('supportAdminId', 'name email profilePic')
        .populate('createdBy', 'name email profilePic')
        .populate('members.userId', 'name email profilePic')
        .populate('members.dummyUserId', 'name description')
        .populate('members.addedBy', 'name')
        .populate('adminHistory.fromAdminId', 'name email')
        .populate('adminHistory.toAdminId', 'name email');

    if (!vault) return null;

    const [contributions, closedTrips] = await Promise.all([
        VaultContribution.find({ vaultId })
            .populate('memberUserId', 'name email profilePic')
            .populate('memberDummyId', 'name description')
            .populate('recordedBy', 'name')
            .populate('updatedBy', 'name')
            .sort({ forMonth: -1, paidDate: -1, createdAt: -1 }),
        Group.find({ vaultId, isVaultTrip: true, status: 'closed' })
            .populate('members.userId', 'name email profilePic')
            .populate('members.dummyUserId', 'name description')
            .populate('tripAdminId', 'name email profilePic')
            .populate('supportAdminId', 'name email profilePic')
            .sort({ 'tripClosedSummary.closedAt': -1, createdAt: -1 })
    ]);

    let activeTrip = null;
    let activeTripLedger = null;

    if (vault.activeTripId) {
        activeTrip = await Group.findById(vault.activeTripId)
            .populate('members.userId', 'name email profilePic')
            .populate('members.dummyUserId', 'name description')
            .populate('tripAdminId', 'name email profilePic')
            .populate('supportAdminId', 'name email profilePic');

        if (activeTrip && activeTrip.status === 'open') {
            const [tripExpenses, tripSettlements] = await Promise.all([
                GroupExpense.find({ groupId: activeTrip._id }),
                Settlement.find({ groupId: activeTrip._id, confirmed: true })
            ]);
            activeTripLedger = computeVaultTripLedger(activeTrip, tripExpenses, tripSettlements);
        } else {
            activeTrip = null;
        }
    }

    const summary = computeVaultSummary(vault, contributions, closedTrips, activeTripLedger);

    return {
        vault,
        contributions,
        closedTrips,
        activeTrip,
        activeTripLedger,
        summary
    };
};

// POST /api/vaults
exports.createVault = async (req, res) => {
    const { name, description, monthlyTarget } = req.body;

    if (!name || !name.trim()) {
        return res.status(400).json({ msg: 'Vault name is required' });
    }

    try {
        const newVault = new Vault({
            name: name.trim(),
            description: (description || '').trim(),
            monthlyTarget: Math.max(0, Number(monthlyTarget) || 0),
            createdBy: req.user.id,
            adminId: req.user.id,
            members: [{ userId: req.user.id }]
        });

        await newVault.save();
        const computed = await loadVaultComputed(newVault._id);
        res.status(201).json({
            ...computed.vault.toObject(),
            summary: computed.summary
        });
    } catch (err) {
        console.error(err.message);
        res.status(500).send('Server error');
    }
};

// GET /api/vaults
exports.getVaults = async (req, res) => {
    try {
        const vaults = await Vault.find({ 'members.userId': req.user.id })
            .select('_id')
            .sort({ createdAt: -1 });

        const results = [];
        let myAdminCustodyTotal = 0;
        let myPersonalVaultSavings = 0;

        for (const v of vaults) {
            const data = await loadVaultComputed(v._id);
            if (!data) continue;

            const amAdmin = isVaultAdmin(data.vault, req.user.id);
            if (amAdmin) {
                myAdminCustodyTotal = round2(myAdminCustodyTotal + data.summary.adminHeldCash);
            }

            const myEntry = data.summary.perMember.find((m) => m.key === req.user.id);
            if (myEntry) {
                myPersonalVaultSavings = round2(myPersonalVaultSavings + myEntry.remainingBalance);
            }

            results.push({
                _id: data.vault._id,
                name: data.vault.name,
                description: data.vault.description,
                monthlyTarget: data.vault.monthlyTarget,
                adminId: data.vault.adminId,
                supportAdminId: data.vault.supportAdminId || null,
                createdBy: data.vault.createdBy,
                members: data.vault.members,
                activeTripId: data.vault.activeTripId,
                activeTripName: data.activeTrip ? data.activeTrip.name : null,
                closedTripsCount: data.closedTrips.length,
                status: data.vault.status,
                createdAt: data.vault.createdAt,
                summary: {
                    grossCollected: data.summary.grossCollected,
                    netCollected: data.summary.netCollected,
                    totalRefunded: data.summary.totalRefunded,
                    totalUsed: data.summary.totalUsed,
                    remainingFund: data.summary.remainingFund,
                    adminHeldCash: data.summary.adminHeldCash,
                    myRemainingBalance: myEntry ? myEntry.remainingBalance : 0
                }
            });
        }

        res.json({
            vaults: results,
            myAdminCustodyTotal,
            myPersonalVaultSavings
        });
    } catch (err) {
        console.error(err.message);
        res.status(500).send('Server error');
    }
};

// GET /api/vaults/custody/summary
exports.getCustodySummary = async (req, res) => {
    try {
        const vaults = await Vault.find({ 'members.userId': req.user.id }).select('_id');
        let adminHeldTotal = 0;
        let myVaultSavingsTotal = 0;
        let adminVaultCount = 0;

        for (const v of vaults) {
            const data = await loadVaultComputed(v._id);
            if (!data) continue;
            if (isVaultAdmin(data.vault, req.user.id)) {
                adminHeldTotal = round2(adminHeldTotal + data.summary.adminHeldCash);
                adminVaultCount += 1;
            }
            const myEntry = data.summary.perMember.find((m) => m.key === req.user.id);
            if (myEntry) {
                myVaultSavingsTotal = round2(myVaultSavingsTotal + myEntry.remainingBalance);
            }
        }

        res.json({
            adminHeldTotal,
            myVaultSavingsTotal,
            adminVaultCount,
            totalVaults: vaults.length
        });
    } catch (err) {
        console.error(err.message);
        res.status(500).send('Server error');
    }
};

// GET /api/vaults/:id
exports.getVault = async (req, res) => {
    try {
        const data = await loadVaultComputed(req.params.id);
        if (!data) {
            return res.status(404).json({ msg: 'Vault not found' });
        }

        if (!isVaultMemberUser(data.vault, req.user.id)) {
            return res.status(401).json({ msg: 'Not authorized to view this vault' });
        }

        res.json({
            vault: data.vault,
            summary: data.summary,
            contributions: data.contributions,
            activeTrip: data.activeTrip,
            activeTripLedger: data.activeTripLedger,
            closedTrips: data.closedTrips
        });
    } catch (err) {
        console.error(err.message);
        res.status(500).send('Server error');
    }
};

// PATCH /api/vaults/:id
exports.updateVault = async (req, res) => {
    const { name, description, monthlyTarget } = req.body;
    try {
        const vault = await Vault.findById(req.params.id);
        if (!vault) return res.status(404).json({ msg: 'Vault not found' });
        if (!canManageVault(vault, req.user.id)) {
            return res.status(401).json({ msg: 'Only the vault admin or support admin can update vault settings' });
        }

        if (name !== undefined && name.trim()) vault.name = name.trim();
        if (description !== undefined) vault.description = description.trim();
        if (monthlyTarget !== undefined) vault.monthlyTarget = Math.max(0, Number(monthlyTarget) || 0);

        await vault.save();
        const data = await loadVaultComputed(vault._id);
        res.json({ vault: data.vault, summary: data.summary });
    } catch (err) {
        console.error(err.message);
        res.status(500).send('Server error');
    }
};

// POST /api/vaults/:id/members
exports.addMember = async (req, res) => {
    const { email, guestName, dummyUserId } = req.body;
    try {
        const vault = await Vault.findById(req.params.id);
        if (!vault) return res.status(404).json({ msg: 'Vault not found' });

        if (!canManageVault(vault, req.user.id)) {
            return res.status(401).json({ msg: 'Only the vault admin or support admin can add members' });
        }

        if (dummyUserId) {
            const contact = await DummyUser.findById(dummyUserId);
            if (!contact || contact.createdBy.toString() !== req.user.id) {
                return res.status(404).json({ msg: 'Contact not found' });
            }
            const exists = vault.members.some(
                (m) => m.dummyUserId && m.dummyUserId.toString() === dummyUserId
            );
            if (exists) return res.status(400).json({ msg: 'Contact is already in this vault' });

            vault.members.push({
                guestName: contact.name,
                dummyUserId: contact._id,
                addedBy: req.user.id
            });
        } else if (email) {
            const userToAdd = await User.findOne({ email: email.trim().toLowerCase() })
                || await User.findOne({ email: email.trim() });
            if (!userToAdd) return res.status(404).json({ msg: 'User not found' });

            const exists = vault.members.some(
                (m) => m.userId && m.userId.toString() === userToAdd.id
            );
            if (exists) return res.status(400).json({ msg: 'User is already in this vault' });

            vault.members.push({ userId: userToAdd.id, addedBy: req.user.id });
        } else if (guestName && guestName.trim()) {
            const lower = guestName.trim().toLowerCase();
            const exists = vault.members.some(
                (m) => m.guestName && m.guestName.toLowerCase() === lower && !m.dummyUserId
            );
            if (exists) return res.status(400).json({ msg: 'Guest is already in this vault' });

            vault.members.push({ guestName: guestName.trim(), addedBy: req.user.id });
        } else {
            return res.status(400).json({ msg: 'Please provide email, guestName, or dummyUserId' });
        }

        await vault.save();
        const data = await loadVaultComputed(vault._id);
        res.json({ vault: data.vault, summary: data.summary });
    } catch (err) {
        console.error(err.message);
        res.status(500).send('Server error');
    }
};

// PATCH /api/vaults/:id/admin
exports.transferAdmin = async (req, res) => {
    const { newAdminId, note } = req.body;

    if (!newAdminId) {
        return res.status(400).json({ msg: 'Please select a new admin' });
    }

    try {
        const data = await loadVaultComputed(req.params.id);
        if (!data) return res.status(404).json({ msg: 'Vault not found' });

        const vault = await Vault.findById(req.params.id);

        if (!isVaultAdmin(vault, req.user.id)) {
            return res.status(401).json({ msg: 'Only the current admin can transfer admin role' });
        }

        if (vault.activeTripId) {
            return res.status(400).json({
                msg: 'Cannot transfer admin while a trip is active. Please settle and end the active trip first so treasury custody stays accurate.'
            });
        }

        if (newAdminId === req.user.id) {
            return res.status(400).json({ msg: 'You are already the admin of this vault' });
        }

        const targetMember = vault.members.find(
            (m) => m.userId && m.userId.toString() === newAdminId
        );
        if (!targetMember) {
            return res.status(400).json({ msg: 'New admin must be a registered user in this vault' });
        }

        vault.adminHistory.push({
            fromAdminId: req.user.id,
            toAdminId: newAdminId,
            handedOverAmount: round2(data.summary.remainingFund),
            note: (note || '').trim(),
            transferredAt: new Date()
        });
        // Outgoing admin automatically becomes Support Admin until the new admin assigns another
        vault.supportAdminId = req.user.id;
        vault.adminId = newAdminId;
        await vault.save();

        const updated = await loadVaultComputed(vault._id);
        res.json({
            vault: updated.vault,
            summary: updated.summary,
            msg: 'Admin transferred successfully. You are now the Support Admin.'
        });
    } catch (err) {
        console.error(err.message);
        res.status(500).send('Server error');
    }
};

// PATCH /api/vaults/:id/support-admin
exports.updateSupportAdmin = async (req, res) => {
    const { supportAdminId } = req.body; // null or '' clears support admin

    try {
        const vault = await Vault.findById(req.params.id);
        if (!vault) return res.status(404).json({ msg: 'Vault not found' });

        if (!isVaultAdmin(vault, req.user.id)) {
            return res.status(401).json({ msg: 'Only the primary vault admin can assign or change the support admin' });
        }

        if (!supportAdminId) {
            vault.supportAdminId = null;
        } else {
            if (supportAdminId === toIdStr(vault.adminId)) {
                return res.status(400).json({ msg: 'Primary admin already has full control. Choose a different member as support admin.' });
            }
            const targetMember = vault.members.find(
                (m) => m.userId && toIdStr(m.userId) === supportAdminId
            );
            if (!targetMember) {
                return res.status(400).json({ msg: 'Support admin must be a registered user in this vault' });
            }
            vault.supportAdminId = supportAdminId;
        }

        await vault.save();

        // Sync supportAdminId onto active trip Group if one is live
        if (vault.activeTripId) {
            await Group.findByIdAndUpdate(vault.activeTripId, {
                supportAdminId: vault.supportAdminId || null
            });
        }

        const updated = await loadVaultComputed(vault._id);
        res.json({
            vault: updated.vault,
            summary: updated.summary,
            msg: vault.supportAdminId ? 'Support admin updated' : 'Support admin removed'
        });
    } catch (err) {
        console.error(err.message);
        res.status(500).send('Server error');
    }
};

// POST /api/vaults/:id/contributions (supports single or bulk entries)
exports.addContribution = async (req, res) => {
    const {
        entries, // Optional array for bulk monthly logging: [{ memberKey, amount, note? }]
        memberKey,
        memberUserId,
        memberDummyId,
        memberGuestName,
        amount,
        forMonth,
        paidDate,
        paymentMethodName,
        note,
        type
    } = req.body;

    try {
        const data = await loadVaultComputed(req.params.id);
        if (!data) return res.status(404).json({ msg: 'Vault not found' });
        const vault = data.vault;

        if (!canManageVault(vault, req.user.id)) {
            return res.status(401).json({ msg: 'Only the vault admin or support admin can update collected funds' });
        }

        const entryType = ['contribution', 'refund', 'adjustment'].includes(type) ? type : 'contribution';
        const resolvedMonth = forMonth || new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 7);
        const resolvedPaidDate = parseISTDate(paidDate);
        const nameToId = buildNameToIdMap(vault.members);

        const rawList = Array.isArray(entries) && entries.length > 0
            ? entries
            : [{ memberKey, memberUserId, memberDummyId, memberGuestName, amount, note }];

        const docsToInsert = [];
        const activeTripBalanceAdditions = {}; // memberKey -> delta to add to active trip openingVaultBalance

        for (const item of rawList) {
            const amt = round2(item.amount);
            if (!amt || amt <= 0) {
                return res.status(400).json({ msg: 'Contribution amount must be greater than 0' });
            }

            // Resolve member from vault.members
            let matchedMember = null;
            if (item.memberKey) {
                matchedMember = vault.members.find(
                    (m) => getMemberKeyFromDoc(m, nameToId) === item.memberKey
                );
            } else if (item.memberUserId) {
                matchedMember = vault.members.find(
                    (m) => m.userId && toIdStr(m.userId) === item.memberUserId
                );
            } else if (item.memberGuestName) {
                matchedMember = vault.members.find(
                    (m) => m.guestName && m.guestName.toLowerCase() === item.memberGuestName.toLowerCase()
                );
            }

            if (!matchedMember) {
                return res.status(400).json({ msg: 'Member not found in this vault' });
            }

            const canonicalKey = getMemberKeyFromDoc(matchedMember, nameToId);
            const memberSummary = data.summary.perMember.find((m) => m.key === canonicalKey);
            const currentRemaining = memberSummary ? memberSummary.remainingBalance : 0;

            if (entryType === 'refund') {
                if (data.activeTrip) {
                    const inActiveTrip = data.activeTrip.members.some(
                        (m) => getMemberKeyFromDoc(m, nameToId) === canonicalKey
                    );
                    if (inActiveTrip) {
                        return res.status(400).json({
                            msg: 'Cannot refund a member who is currently attending an active trip. End the trip first.'
                        });
                    }
                }
                if (amt > currentRemaining + 0.01) {
                    return res.status(400).json({
                        msg: `Refund amount (₹${amt}) exceeds member's remaining vault balance (₹${currentRemaining.toFixed(2)})`
                    });
                }
            } else if (data.activeTrip) {
                // If an attending member adds a top-up mid-trip, sync their openingVaultBalance!
                activeTripBalanceAdditions[canonicalKey] = round2(
                    (activeTripBalanceAdditions[canonicalKey] || 0) + amt
                );
            }

            docsToInsert.push({
                vaultId: vault._id,
                memberUserId: matchedMember.userId ? toIdStr(matchedMember.userId) : undefined,
                memberDummyId: matchedMember.dummyUserId ? toIdStr(matchedMember.dummyUserId) : undefined,
                memberGuestName: matchedMember.userId ? undefined : matchedMember.guestName,
                type: entryType,
                amount: amt,
                forMonth: item.forMonth || resolvedMonth,
                paidDate: item.paidDate ? parseISTDate(item.paidDate) : resolvedPaidDate,
                recordedBy: req.user.id,
                paymentMethodName: item.paymentMethodName || paymentMethodName || 'Unspecified',
                note: (item.note !== undefined ? item.note : note) || ''
            });
        }

        const inserted = await VaultContribution.insertMany(docsToInsert);

        // Sync mid-trip top-ups to active trip openingVaultBalance
        if (vault.activeTripId && Object.keys(activeTripBalanceAdditions).length > 0) {
            const activeGroup = await Group.findById(vault.activeTripId);
            if (activeGroup && activeGroup.status === 'open') {
                const tripNameMap = buildNameToIdMap(activeGroup.members);
                let modified = false;
                activeGroup.members.forEach((m) => {
                    const k = getMemberKeyFromDoc(m, tripNameMap);
                    if (m.isVaultMember && activeTripBalanceAdditions[k]) {
                        m.openingVaultBalance = round2((m.openingVaultBalance || 0) + activeTripBalanceAdditions[k]);
                        modified = true;
                    }
                });
                if (modified) await activeGroup.save();
            }
        }

        const updated = await loadVaultComputed(vault._id);
        res.status(201).json({
            created: inserted,
            summary: updated.summary,
            contributions: updated.contributions
        });
    } catch (err) {
        console.error(err.message);
        res.status(500).send('Server error');
    }
};

// GET /api/vaults/:id/contributions (filterable)
exports.getContributions = async (req, res) => {
    const { month, startMonth, endMonth, memberKey, type } = req.query;
    try {
        const vault = await Vault.findById(req.params.id).populate('members.userId', 'name email');
        if (!vault) return res.status(404).json({ msg: 'Vault not found' });
        if (!isVaultMemberUser(vault, req.user.id)) {
            return res.status(401).json({ msg: 'Not authorized' });
        }

        const query = { vaultId: vault._id };
        if (month) {
            query.forMonth = month;
        } else if (startMonth || endMonth) {
            query.forMonth = {};
            if (startMonth) query.forMonth.$gte = startMonth;
            if (endMonth) query.forMonth.$lte = endMonth;
        }
        if (type && ['contribution', 'refund', 'adjustment'].includes(type)) {
            query.type = type;
        }
        if (memberKey) {
            if (memberKey.startsWith('guest:')) {
                const gName = memberKey.slice(6);
                query.memberGuestName = new RegExp(`^${gName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i');
            } else {
                query.memberUserId = memberKey;
            }
        }

        const items = await VaultContribution.find(query)
            .populate('memberUserId', 'name email profilePic')
            .populate('memberDummyId', 'name description')
            .populate('recordedBy', 'name')
            .populate('updatedBy', 'name')
            .sort({ forMonth: -1, paidDate: -1, createdAt: -1 });

        const totals = items.reduce(
            (acc, item) => {
                if (item.type === 'refund') {
                    acc.refunded = round2(acc.refunded + item.amount);
                    acc.net = round2(acc.net - item.amount);
                } else {
                    acc.collected = round2(acc.collected + item.amount);
                    acc.net = round2(acc.net + item.amount);
                }
                return acc;
            },
            { collected: 0, refunded: 0, net: 0 }
        );

        res.json({ contributions: items, totals });
    } catch (err) {
        console.error(err.message);
        res.status(500).send('Server error');
    }
};

// PUT /api/vaults/:id/contributions/:cid
exports.updateContribution = async (req, res) => {
    const { memberKey, amount, forMonth, paidDate, note, type } = req.body;

    try {
        const data = await loadVaultComputed(req.params.id);
        if (!data) return res.status(404).json({ msg: 'Vault not found' });
        const vault = data.vault;

        if (!canManageVault(vault, req.user.id)) {
            return res.status(401).json({ msg: 'Only the vault admin or support admin can edit contributions' });
        }

        const entry = await VaultContribution.findOne({
            _id: req.params.cid,
            vaultId: vault._id
        });
        if (!entry) return res.status(404).json({ msg: 'Contribution record not found' });

        const newAmt = round2(amount);
        if (!newAmt || newAmt <= 0) {
            return res.status(400).json({ msg: 'Amount must be greater than 0' });
        }

        const newType = ['contribution', 'refund', 'adjustment'].includes(type) ? type : entry.type;
        const nameToId = buildNameToIdMap(vault.members);

        const oldKey = getCanonicalKey(entry.memberUserId, entry.memberGuestName, nameToId);
        let matchedMember = null;
        if (memberKey) {
            matchedMember = vault.members.find((m) => getMemberKeyFromDoc(m, nameToId) === memberKey);
        } else {
            matchedMember = vault.members.find((m) => getMemberKeyFromDoc(m, nameToId) === oldKey);
        }
        if (!matchedMember) {
            return res.status(400).json({ msg: 'Selected member not found in this vault' });
        }
        const newKey = getMemberKeyFromDoc(matchedMember, nameToId);

        const oldSigned = entry.type === 'refund' ? -round2(entry.amount) : round2(entry.amount);
        const newSigned = newType === 'refund' ? -newAmt : newAmt;

        // Compute net deltas per member
        const memberDeltas = {};
        if (oldKey === newKey) {
            memberDeltas[oldKey] = round2(newSigned - oldSigned);
        } else {
            memberDeltas[oldKey] = round2(-oldSigned);
            memberDeltas[newKey] = round2(newSigned);
        }

        // Validate no member drops below ₹0 remaining balance
        for (const [mKey, delta] of Object.entries(memberDeltas)) {
            const mSum = data.summary.perMember.find((m) => m.key === mKey);
            const currentRem = mSum ? mSum.remainingBalance : 0;
            if (currentRem + delta < -0.01) {
                return res.status(400).json({
                    msg: `Cannot apply this edit because ${mSum?.name || 'member'}'s remaining balance would become negative (₹${(currentRem + delta).toFixed(2)}). Funds already used in trips exceed the new amount.`
                });
            }
        }

        // Sync active trip openingVaultBalance if a trip is live
        if (vault.activeTripId) {
            const activeGroup = await Group.findById(vault.activeTripId);
            if (activeGroup && activeGroup.status === 'open') {
                const tripNameMap = buildNameToIdMap(activeGroup.members);
                let modified = false;
                for (const m of activeGroup.members) {
                    const k = getMemberKeyFromDoc(m, tripNameMap);
                    if (m.isVaultMember && memberDeltas[k]) {
                        const proposedOpen = round2((m.openingVaultBalance || 0) + memberDeltas[k]);
                        const usedNow = round2(data.activeTripLedger?.vaultUsed?.[k] || 0);
                        if (proposedOpen < usedNow - 0.01) {
                            return res.status(400).json({
                                msg: `Cannot reduce balance below ₹${usedNow.toFixed(2)} already spent in the active trip.`
                            });
                        }
                        m.openingVaultBalance = Math.max(0, proposedOpen);
                        modified = true;
                    }
                }
                if (modified) await activeGroup.save();
            }
        }

        entry.memberUserId = matchedMember.userId ? toIdStr(matchedMember.userId) : undefined;
        entry.memberDummyId = matchedMember.dummyUserId ? toIdStr(matchedMember.dummyUserId) : undefined;
        entry.memberGuestName = matchedMember.userId ? undefined : matchedMember.guestName;
        entry.amount = newAmt;
        entry.type = newType;
        if (forMonth) entry.forMonth = forMonth;
        if (paidDate) entry.paidDate = parseISTDate(paidDate);
        if (note !== undefined) entry.note = note;
        entry.updatedBy = req.user.id;
        entry.lastUpdatedAt = new Date();

        await entry.save();

        const updated = await loadVaultComputed(vault._id);
        res.json({
            entry,
            summary: updated.summary,
            contributions: updated.contributions
        });
    } catch (err) {
        console.error(err.message);
        res.status(500).send('Server error');
    }
};

// DELETE /api/vaults/:id/contributions/:cid
exports.deleteContribution = async (req, res) => {
    try {
        const data = await loadVaultComputed(req.params.id);
        if (!data) return res.status(404).json({ msg: 'Vault not found' });

        if (!canManageVault(data.vault, req.user.id)) {
            return res.status(401).json({ msg: 'Only the vault admin or support admin can delete contributions' });
        }

        if (data.vault.activeTripId) {
            return res.status(400).json({
                msg: 'Cannot delete contributions while a trip is active. End the trip first.'
            });
        }

        const entry = await VaultContribution.findOne({
            _id: req.params.cid,
            vaultId: data.vault._id
        });
        if (!entry) return res.status(404).json({ msg: 'Contribution record not found' });

        // Prevent negative remaining balance
        if (entry.type !== 'refund') {
            const nameToId = buildNameToIdMap(data.vault.members);
            const key = getCanonicalKey(entry.memberUserId, entry.memberGuestName, nameToId);
            const memberSummary = data.summary.perMember.find((m) => m.key === key);
            if (memberSummary && memberSummary.remainingBalance - entry.amount < -0.01) {
                return res.status(400).json({
                    msg: 'Cannot delete this contribution because part of those funds have already been spent or refunded.'
                });
            }
        }

        await entry.deleteOne();
        const updated = await loadVaultComputed(data.vault._id);
        res.json({ msg: 'Entry deleted', summary: updated.summary, contributions: updated.contributions });
    } catch (err) {
        console.error(err.message);
        res.status(500).send('Server error');
    }
};

// POST /api/vaults/:id/trips/start
exports.startTrip = async (req, res) => {
    const { name, selectedMemberKeys, outsideMembers } = req.body;

    if (!name || !name.trim()) {
        return res.status(400).json({ msg: 'Trip name is required' });
    }

    try {
        const data = await loadVaultComputed(req.params.id);
        if (!data) return res.status(404).json({ msg: 'Vault not found' });
        const vault = await Vault.findById(req.params.id);

        if (!canManageVault(vault, req.user.id)) {
            return res.status(401).json({ msg: 'Only the vault admin or support admin can start a trip' });
        }

        if (vault.activeTripId) {
            return res.status(400).json({
                msg: 'A trip is already active for this vault. Please end the current trip before starting a new one.'
            });
        }

        const nameToId = buildNameToIdMap(data.vault.members);
        const selectedKeys = Array.isArray(selectedMemberKeys) ? selectedMemberKeys : [];

        const tripMembers = [];
        const addedKeys = new Set();

        // 1. Add selected Vault members with their current remaining balance snapshotted
        for (const vm of data.vault.members) {
            const key = getMemberKeyFromDoc(vm, nameToId);
            if (selectedKeys.length > 0 && !selectedKeys.includes(key)) continue;

            const memberSummary = data.summary.perMember.find((m) => m.key === key);
            const openingBal = memberSummary ? Math.max(0, round2(memberSummary.remainingBalance)) : 0;

            tripMembers.push({
                userId: vm.userId ? toIdStr(vm.userId) : undefined,
                dummyUserId: vm.dummyUserId ? toIdStr(vm.dummyUserId) : undefined,
                guestName: vm.guestName || undefined,
                addedBy: vm.addedBy ? toIdStr(vm.addedBy) : req.user.id,
                isVaultMember: true,
                openingVaultBalance: openingBal
            });
            addedKeys.add(key);
        }

        // 2. Add outside members (users / contacts / guests)
        if (Array.isArray(outsideMembers)) {
            for (const ext of outsideMembers) {
                if (ext.userId || ext.email) {
                    const userDoc = ext.userId
                        ? await User.findById(ext.userId)
                        : await User.findOne({ email: ext.email.trim() });
                    if (!userDoc) {
                        return res.status(404).json({ msg: `Outside user not found: ${ext.email || ext.userId}` });
                    }
                    const key = userDoc.id;
                    if (!addedKeys.has(key)) {
                        tripMembers.push({
                            userId: userDoc.id,
                            addedBy: req.user.id,
                            isVaultMember: false,
                            openingVaultBalance: 0
                        });
                        addedKeys.add(key);
                    }
                } else if (ext.dummyUserId) {
                    const contact = await DummyUser.findById(ext.dummyUserId);
                    if (!contact) continue;
                    const key = `guest:${contact.name.toLowerCase()}`;
                    if (!addedKeys.has(key)) {
                        tripMembers.push({
                            guestName: contact.name,
                            dummyUserId: contact._id,
                            addedBy: req.user.id,
                            isVaultMember: false,
                            openingVaultBalance: 0
                        });
                        addedKeys.add(key);
                    }
                } else if (ext.guestName && ext.guestName.trim()) {
                    const gName = ext.guestName.trim();
                    const key = `guest:${gName.toLowerCase()}`;
                    if (!addedKeys.has(key)) {
                        tripMembers.push({
                            guestName: gName,
                            addedBy: req.user.id,
                            isVaultMember: false,
                            openingVaultBalance: 0
                        });
                        addedKeys.add(key);
                    }
                }
            }
        }

        if (tripMembers.length === 0) {
            return res.status(400).json({ msg: 'Please select at least one trip member' });
        }

        const tripGroup = new Group({
            name: name.trim(),
            createdBy: vault.adminId,
            tripAdminId: vault.adminId,
            supportAdminId: vault.supportAdminId || null,
            vaultId: vault._id,
            isVaultTrip: true,
            status: 'open',
            members: tripMembers
        });

        await tripGroup.save();

        vault.activeTripId = tripGroup._id;
        await vault.save();

        const populatedTrip = await Group.findById(tripGroup._id)
            .populate('members.userId', 'name email profilePic')
            .populate('members.dummyUserId', 'name description')
            .populate('tripAdminId', 'name email profilePic')
            .populate('supportAdminId', 'name email profilePic')
            .populate('vaultId', 'name adminId supportAdminId');

        res.status(201).json({
            trip: populatedTrip,
            msg: 'Trip started successfully'
        });
    } catch (err) {
        console.error(err.message);
        res.status(500).send('Server error');
    }
};

// POST /api/vaults/:id/trips/:groupId/end
exports.endTrip = async (req, res) => {
    try {
        const vault = await Vault.findById(req.params.id);
        if (!vault) return res.status(404).json({ msg: 'Vault not found' });

        if (!canManageVault(vault, req.user.id)) {
            return res.status(401).json({ msg: 'Only the vault admin or support admin can end the trip' });
        }

        const group = await Group.findById(req.params.groupId)
            .populate('members.userId', 'name email profilePic')
            .populate('members.dummyUserId', 'name description');

        if (!group || !group.isVaultTrip || toIdStr(group.vaultId) !== toIdStr(vault._id)) {
            return res.status(404).json({ msg: 'Vault trip not found' });
        }

        if (group.status === 'closed') {
            return res.status(400).json({ msg: 'This trip is already closed' });
        }

        const [expenses, settlements] = await Promise.all([
            GroupExpense.find({ groupId: group._id }),
            Settlement.find({ groupId: group._id, confirmed: true })
        ]);

        const ledger = computeVaultTripLedger(group, expenses, settlements);

        if (!ledger.isSettled) {
            const unsettled = Object.entries(ledger.balances)
                .filter(([, amt]) => Math.abs(amt) > 0.01)
                .map(([key, amount]) => ({ key, amount }));

            return res.status(400).json({
                msg: 'Cannot end trip yet. All trip settlements must be ₹0 before closing.',
                unsettled
            });
        }

        const nameToId = buildNameToIdMap(group.members);
        const perMemberVaultUsed = [];

        group.members.forEach((m) => {
            if (!m.isVaultMember) return;
            const key = getMemberKeyFromDoc(m, nameToId);
            const used = round2(ledger.vaultUsed[key] || 0);
            perMemberVaultUsed.push({
                memberKey: key,
                userId: m.userId ? toIdStr(m.userId) : undefined,
                guestName: m.guestName || undefined,
                vaultUsed: used
            });
        });

        group.status = 'closed';
        group.tripClosedSummary = {
            closedAt: new Date(),
            totalSpent: ledger.totals.totalSpent,
            totalTreasuryUsed: ledger.totals.totalVaultUsed,
            totalPersonalSpent: round2(ledger.totals.totalSpent - ledger.totals.totalVaultUsed),
            perMemberVaultUsed
        };
        await group.save();

        if (toIdStr(vault.activeTripId) === toIdStr(group._id)) {
            vault.activeTripId = null;
            await vault.save();
        }

        const updatedVault = await loadVaultComputed(vault._id);

        res.json({
            msg: 'Trip closed successfully! It is now archived in Groups with a VAULT tag, and your Vault has resumed with remaining funds.',
            trip: group,
            tripClosedSummary: group.tripClosedSummary,
            vaultSummary: updatedVault.summary
        });
    } catch (err) {
        console.error(err.message);
        res.status(500).send('Server error');
    }
};

exports.loadVaultComputed = loadVaultComputed;

