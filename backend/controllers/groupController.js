const Group = require('../models/Group');
const User = require('../models/User');
const DummyUser = require('../models/DummyUser');
const GroupExpense = require('../models/GroupExpense');
const Settlement = require('../models/Settlement');
const Vault = require('../models/Vault');
const { computeVaultTripLedger, toIdStr, buildNameToIdMap, getMemberKeyFromDoc } = require('../utils/vaultLedger');
const { loadVaultComputed } = require('./vaultController');

const isGroupSettled = async (groupId) => {
    const expenses = await GroupExpense.find({ groupId });
    const settlements = await Settlement.find({ groupId, confirmed: true });
    const group = await Group.findById(groupId);

    if (group && group.isVaultTrip) {
        const ledger = computeVaultTripLedger(group, expenses, settlements);
        return ledger.isSettled;
    }

    let balances = {};
    const nameToId = {};
    if (group) {
        group.members.forEach(m => {
            if (m.userId && m.guestName) {
                nameToId[m.guestName.toLowerCase()] = m.userId.toString();
            }
        });
    }

    const getCanonicalKey = (id, guestName) => {
        const idStr = id ? (id._id || id).toString() : null;
        if (idStr) return idStr;
        if (guestName && nameToId[guestName.toLowerCase()]) {
            return nameToId[guestName.toLowerCase()];
        }
        return guestName ? `guest:${guestName.toLowerCase()}` : 'unknown';
    };

    expenses.forEach(exp => {
        const payerKey = getCanonicalKey(exp.payerId, exp.payerGuestName);
        if (!balances[payerKey]) balances[payerKey] = 0;
        balances[payerKey] += exp.amount;

        exp.splits.forEach(split => {
            const debtorKey = getCanonicalKey(split.userId, split.guestName);
            if (!balances[debtorKey]) balances[debtorKey] = 0;
            balances[debtorKey] -= split.amount;
        });
    });

    settlements.forEach(set => {
        const fromKey = getCanonicalKey(set.fromUserId, set.fromGuestName);
        const toKey = getCanonicalKey(set.toUserId, set.toGuestName);

        if (!balances[fromKey]) balances[fromKey] = 0;
        if (!balances[toKey]) balances[toKey] = 0;

        balances[fromKey] += set.amount;
        balances[toKey] -= set.amount;
    });

    for (const amount of Object.values(balances)) {
        if (Math.abs(amount) > 0.01) return false;
    }
    return true;
};

exports.createGroup = async (req, res) => {
    const { name } = req.body;

    try {
        const newGroup = new Group({
            name,
            createdBy: req.user.id,
            members: [{ userId: req.user.id }]
        });

        const group = await newGroup.save();
        res.json(group);
    } catch (err) {
        console.error(err.message);
        res.status(500).send('Server error');
    }
};

exports.getGroups = async (req, res) => {
    try {
        const groups = await Group.find({
            $or: [
                { 'members.userId': req.user.id },
                { tripAdminId: req.user.id },
                { supportAdminId: req.user.id }
            ]
        })
            .populate('members.userId', 'name email profilePic')
            .populate('members.dummyUserId', 'name description')
            .populate('members.addedBy', 'name')
            .populate('vaultId', 'name adminId supportAdminId')
            .populate('tripAdminId', 'name email profilePic')
            .populate('supportAdminId', 'name email profilePic')
            .sort({ createdAt: -1 });
        res.json(groups);
    } catch (err) {
        console.error(err.message);
        res.status(500).send('Server error');
    }
};

exports.addMember = async (req, res) => {
    const { email, guestName, dummyUserId } = req.body;
    const groupId = req.params.id;

    try {
        const group = await Group.findById(groupId);

        if (!group) {
            return res.status(404).json({ msg: 'Group not found' });
        }

        if (group.status === 'closed') {
            return res.status(400).json({ msg: 'Group is frozen. Resume the group to add members.' });
        }

        const isAuthorizedManager = group.isVaultTrip
            ? ((group.tripAdminId && group.tripAdminId.toString() === req.user.id) ||
                (group.supportAdminId && group.supportAdminId.toString() === req.user.id) ||
                group.createdBy.toString() === req.user.id)
            : group.createdBy.toString() === req.user.id;

        if (!isAuthorizedManager) {
            return res.status(401).json({ msg: group.isVaultTrip ? 'Only the vault admin or support admin can add trip members' : 'Only the group owner can add members' });
        }

        // For normal groups, require settled balances before adding members mid-stream.
        // For Vault Trips, allow late joiners (pre-trip booking support) with openingVaultBalance snapshotted!
        if (!group.isVaultTrip) {
            const expenseCount = await GroupExpense.countDocuments({ groupId });

            if (expenseCount > 0) {
                const settled = await isGroupSettled(groupId);
                if (!settled) {
                    return res.status(400).json({ msg: 'Cannot add members because the group has unsettled balances. Please settle all debts first.' });
                }
            }
        }

        // Check if this late joiner belongs to the parent Vault (so we snapshot their vault wallet!)
        let vaultSummaryData = null;
        let vaultNameMap = {};
        if (group.isVaultTrip && group.vaultId) {
            vaultSummaryData = await loadVaultComputed(group.vaultId);
            if (vaultSummaryData?.vault) {
                vaultNameMap = buildNameToIdMap(vaultSummaryData.vault.members);
            }
        }

        const resolveVaultInfo = (userId, gName) => {
            if (!vaultSummaryData?.vault) return { isVaultMember: false, openingVaultBalance: 0 };
            const targetKey = userId ? toIdStr(userId) : (gName ? `guest:${gName.toLowerCase()}` : null);
            const inVault = vaultSummaryData.vault.members.some(
                (m) => getMemberKeyFromDoc(m, vaultNameMap) === targetKey
            );
            if (!inVault) return { isVaultMember: false, openingVaultBalance: 0 };
            const memberSum = vaultSummaryData.summary.perMember.find((m) => m.key === targetKey);
            return {
                isVaultMember: true,
                openingVaultBalance: memberSum ? Math.max(0, memberSum.remainingBalance) : 0
            };
        };

        if (dummyUserId) {
            const contact = await DummyUser.findById(dummyUserId);
            if (!contact || contact.createdBy.toString() !== req.user.id) {
                return res.status(404).json({ msg: 'Contact not found' });
            }

            const alreadyMember = group.members.some(m =>
                m.dummyUserId && m.dummyUserId.toString() === dummyUserId
            );
            if (alreadyMember) {
                return res.status(400).json({ msg: 'Contact already in group' });
            }

            const vInfo = resolveVaultInfo(null, contact.name);
            group.members.push({
                guestName: contact.name,
                dummyUserId: contact._id,
                addedBy: req.user.id,
                ...vInfo
            });
        } else {
            if (email) {
                const userToAdd = await User.findOne({ email });
                if (!userToAdd) {
                    return res.status(404).json({ msg: 'User not found' });
                }

                if (group.members.some(member => member.userId && member.userId.toString() === userToAdd.id)) {
                    return res.status(400).json({ msg: 'User already in group' });
                }

                const vInfo = resolveVaultInfo(userToAdd.id, null);
                group.members.push({ userId: userToAdd.id, ...vInfo });
            } else if (guestName) {
                const lowerName = guestName.toLowerCase();
                if (group.members.some(m => m.guestName && m.guestName.toLowerCase() === lowerName && !m.dummyUserId)) {
                    return res.status(400).json({ msg: 'Guest already in group' });
                }
                const vInfo = resolveVaultInfo(null, guestName);
                group.members.push({ guestName, addedBy: req.user.id, ...vInfo });
            } else {
                return res.status(400).json({ msg: 'Please provide email, guestName, or dummyUserId' });
            }
        }

        await group.save();

        const updatedGroup = await Group.findById(groupId)
            .populate('members.userId', 'name email profilePic')
            .populate('members.dummyUserId', 'name description')
            .populate('members.addedBy', 'name')
            .populate('vaultId', 'name adminId supportAdminId')
            .populate('tripAdminId', 'name email profilePic')
            .populate('supportAdminId', 'name email profilePic');
        res.json(updatedGroup);

    } catch (err) {
        console.error(err.message);
        res.status(500).send('Server error');
    }
};

exports.getGroup = async (req, res) => {
    try {
        const group = await Group.findById(req.params.id)
            .populate('members.userId', 'name email profilePic')
            .populate('members.dummyUserId', 'name description')
            .populate('members.addedBy', 'name')
            .populate('vaultId', 'name adminId supportAdminId')
            .populate('tripAdminId', 'name email profilePic')
            .populate('supportAdminId', 'name email profilePic');

        if (!group) {
            return res.status(404).json({ msg: 'Group not found' });
        }

        const isMember = group.members.some(member => member.userId && member.userId._id.toString() === req.user.id);
        const isTripAdmin = group.tripAdminId && group.tripAdminId._id.toString() === req.user.id;
        const isSupportAdmin = group.supportAdminId && group.supportAdminId._id.toString() === req.user.id;
        let isParentVaultMember = false;
        if (!isMember && !isTripAdmin && !isSupportAdmin && group.isVaultTrip && group.vaultId) {
            const parentVault = await Vault.findById(group.vaultId._id || group.vaultId);
            if (parentVault && parentVault.members.some(m => m.userId && m.userId.toString() === req.user.id)) {
                isParentVaultMember = true;
            }
        }

        if (!isMember && !isTripAdmin && !isSupportAdmin && !isParentVaultMember) {
            return res.status(401).json({ msg: 'Not authorized' });
        }

        res.json(group);
    } catch (err) {
        console.error(err.message);
        res.status(500).send('Server error');
    }
};

exports.updateGroupStatus = async (req, res) => {
    const { status } = req.body;
    const groupId = req.params.id;

    if (!['open', 'closed'].includes(status)) {
        return res.status(400).json({ msg: 'Status must be open or closed' });
    }

    try {
        const group = await Group.findById(groupId);
        if (!group) {
            return res.status(404).json({ msg: 'Group not found' });
        }

        if (group.isVaultTrip) {
            return res.status(400).json({
                msg: group.status === 'closed'
                    ? 'Closed Vault Trips are permanently locked to preserve the Vault ledger.'
                    : 'Use "End Trip" to close a Vault Trip once all settlements are ₹0.'
            });
        }

        if (group.createdBy.toString() !== req.user.id) {
            return res.status(401).json({ msg: 'Only the group owner can change group status' });
        }

        group.status = status;
        await group.save();
        res.json(group);
    } catch (err) {
        console.error(err.message);
        res.status(500).send('Server error');
    }
};
