const GroupExpense = require('../models/GroupExpense');
const Group = require('../models/Group');
const Settlement = require('../models/Settlement');
const GroupExpenseUserMeta = require('../models/GroupExpenseUserMeta');
const PaymentMethod = require('../models/PaymentMethod');
const groupExpenseMetaController = require('./groupExpenseMetaController');
const mongoose = require('mongoose');
const { computeVaultTripLedger, toIdStr } = require('../utils/vaultLedger');
const { parseISTDate } = require('../utils/istDate');

const assertGroupWritable = (group) => {
    if (group.status === 'closed') {
        throw Object.assign(new Error('Group is frozen'), { statusCode: 400, msg: 'Group is frozen. Resume the group to modify expenses.' });
    }
};

const isAuthorizedGroupActor = (group, userId) => {
    const isMember = group.members.some(m => m.userId && m.userId.toString() === userId);
    const isTripAdmin = group.isVaultTrip && group.tripAdminId && group.tripAdminId.toString() === userId;
    const isSupportAdmin = group.isVaultTrip && group.supportAdminId && group.supportAdminId.toString() === userId;
    return isMember || isTripAdmin || isSupportAdmin;
};

const saveUserMeta = async (userId, groupExpenseId, { category, paymentMethodId, paymentMethodName }) => {
    if (!category && !paymentMethodId && !paymentMethodName) return;

    let resolvedPaymentName = paymentMethodName || 'Unspecified';
    if (paymentMethodId) {
        const pm = await PaymentMethod.findById(paymentMethodId);
        if (pm && pm.userId.toString() === userId.toString()) {
            resolvedPaymentName = pm.name;
        }
    }

    await GroupExpenseUserMeta.findOneAndUpdate(
        { userId, groupExpenseId },
        {
            category: category || undefined,
            paymentMethodId: paymentMethodId || undefined,
            paymentMethodName: resolvedPaymentName,
            updatedAt: new Date()
        },
        { upsert: true, new: true }
    );
};

exports.addExpense = async (req, res) => {
    const {
        description,
        amount,
        splits,
        payerId,
        payerGuestName,
        date,
        userMeta,
        fundingSource,
        useVaultCredit
    } = req.body;
    const groupId = req.params.groupId;

    try {
        const group = await Group.findById(groupId);
        if (!group) {
            return res.status(404).json({ msg: 'Group not found' });
        }

        assertGroupWritable(group);

        if (!isAuthorizedGroupActor(group, req.user.id)) {
            return res.status(401).json({ msg: 'Not authorized' });
        }

        const resolvedFundingSource = (group.isVaultTrip && fundingSource === 'treasury')
            ? 'treasury'
            : 'personal';
        const resolvedUseVaultCredit = group.isVaultTrip
            ? (resolvedFundingSource === 'treasury' ? true : useVaultCredit !== false)
            : false;

        let finalPayerId = undefined;
        let finalPayerGuestName = undefined;

        if (resolvedFundingSource === 'treasury') {
            finalPayerId = group.tripAdminId || group.createdBy;
            finalPayerGuestName = undefined;
        } else if (payerId) {
            if (payerId.startsWith('guest:')) {
                finalPayerGuestName = payerId.split(':')[1];
            } else {
                finalPayerId = payerId;
            }
        } else if (payerGuestName) {
            finalPayerGuestName = payerGuestName;
        } else {
            finalPayerId = req.user.id;
        }

        const now = new Date();
        const newExpense = new GroupExpense({
            groupId,
            payerId: finalPayerId,
            payerGuestName: finalPayerGuestName,
            amount,
            description,
            date: parseISTDate(date),
            fundingSource: resolvedFundingSource,
            useVaultCredit: resolvedUseVaultCredit,
            enteredBy: req.user.id,
            updatedBy: req.user.id,
            lastUpdatedAt: now,
            splits
        });

        await newExpense.save();

        if (userMeta) {
            await saveUserMeta(req.user.id, newExpense._id, userMeta);
        }

        res.json(newExpense);
    } catch (err) {
        if (err.statusCode) return res.status(err.statusCode).json({ msg: err.msg });
        console.error(err.message);
        res.status(500).send('Server error');
    }
};

exports.getExpenses = async (req, res) => {
    try {
        const { startDate, endDate } = req.query;
        const query = { groupId: req.params.groupId };

        if (startDate || endDate) {
            query.date = {};
            if (startDate) query.date.$gte = parseISTDate(`${startDate}T00:00:00+05:30`);
            if (endDate) {
                query.date.$lte = parseISTDate(`${endDate}T23:59:59.999+05:30`);
            }
        }

        const expenses = await GroupExpense.find(query)
            .populate('payerId', 'name profilePic')
            .populate('enteredBy', 'name profilePic')
            .populate('updatedBy', 'name profilePic')
            .populate('splits.userId', 'name profilePic')
            .sort({ date: -1 });
        res.json(expenses);
    } catch (err) {
        console.error(err.message);
        res.status(500).send('Server error');
    }
};

exports.getVaultTripLedger = async (req, res) => {
    const groupId = req.params.groupId;
    try {
        const group = await Group.findById(groupId)
            .populate('members.userId', 'name email profilePic')
            .populate('members.dummyUserId', 'name description')
            .populate('tripAdminId', 'name email profilePic');

        if (!group || !group.isVaultTrip) {
            return res.status(404).json({ msg: 'Not a Vault Trip group' });
        }

        const [expenses, settlements] = await Promise.all([
            GroupExpense.find({ groupId }),
            Settlement.find({ groupId, confirmed: true })
        ]);

        const ledger = computeVaultTripLedger(group, expenses, settlements);
        res.json(ledger);
    } catch (err) {
        console.error(err.message);
        res.status(500).send('Server error');
    }
};

exports.getBalances = async (req, res) => {
    const groupId = req.params.groupId;
    const userIdStr = req.user.id;
    try {
        const expenses = await GroupExpense.find({ groupId });
        const settlements = await Settlement.find({ groupId, confirmed: true });

        const group = await mongoose.model('Group').findById(groupId);

        // Vault Trip uses deterministic Waterfall Ledger
        if (group && group.isVaultTrip) {
            const ledger = computeVaultTripLedger(group, expenses, settlements);
            const allKeys = new Set([
                ...Object.keys(ledger.balances),
                ...Object.keys(ledger.openingVault)
            ]);
            const myDirected = ledger.directed[userIdStr] || {};
            const formattedBalances = [];

            for (const key of allKeys) {
                const amount = ledger.balances[key] || 0;
                const entry = {
                    key,
                    amount,
                    openingVaultBalance: ledger.openingVault[key] || 0,
                    vaultUsed: ledger.vaultUsed[key] || 0,
                    remainingVault: ledger.remainingVault[key] || 0
                };
                if (key !== userIdStr) {
                    entry.relativeToMe = myDirected[key] || 0;
                }
                formattedBalances.push(entry);
            }

            return res.json(formattedBalances);
        }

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

        const isMe = (key, guestName) => {
            if (key === userIdStr) return true;
            const userMember = group?.members.find(m => m.userId && m.userId.toString() === userIdStr);
            if (userMember?.guestName && guestName && userMember.guestName.toLowerCase() === guestName.toLowerCase()) return true;
            return false;
        };

        let balances = {};
        let pairwise = {};

        expenses.forEach(exp => {
            const payerKey = getCanonicalKey(exp.payerId, exp.payerGuestName);
            if (!balances[payerKey]) balances[payerKey] = 0;
            balances[payerKey] += exp.amount;

            exp.splits.forEach(split => {
                const debtorKey = getCanonicalKey(split.userId, split.guestName);
                if (!balances[debtorKey]) balances[debtorKey] = 0;
                balances[debtorKey] -= split.amount;

                const payerIsMe = isMe(payerKey, exp.payerGuestName);
                const debtorIsMe = isMe(debtorKey, split.guestName);

                if (payerIsMe && !debtorIsMe) {
                    if (!pairwise[debtorKey]) pairwise[debtorKey] = 0;
                    pairwise[debtorKey] += split.amount;
                } else if (!payerIsMe && debtorIsMe) {
                    if (!pairwise[payerKey]) pairwise[payerKey] = 0;
                    pairwise[payerKey] -= split.amount;
                }
            });
        });

        settlements.forEach(set => {
            const fromKey = getCanonicalKey(set.fromUserId, set.fromGuestName);
            const toKey = getCanonicalKey(set.toUserId, set.toGuestName);

            if (!balances[fromKey]) balances[fromKey] = 0;
            if (!balances[toKey]) balances[toKey] = 0;

            balances[fromKey] += set.amount;
            balances[toKey] -= set.amount;

            const fromIsMe = isMe(fromKey, set.fromGuestName);
            const toIsMe = isMe(toKey, set.toGuestName);

            if (fromIsMe && !toIsMe) {
                if (!pairwise[toKey]) pairwise[toKey] = 0;
                pairwise[toKey] += set.amount;
            } else if (!fromIsMe && toIsMe) {
                if (!pairwise[fromKey]) pairwise[fromKey] = 0;
                pairwise[fromKey] -= set.amount;
            }
        });

        const formattedBalances = [];
        for (const [key, amount] of Object.entries(balances)) {
            const entry = { key, amount };
            if (key !== userIdStr && !isMe(key, key.startsWith('guest:') ? key.split(':')[1] : null)) {
                entry.relativeToMe = pairwise[key] || 0;
            }
            formattedBalances.push(entry);
        }

        res.json(formattedBalances);
    } catch (err) {
        console.error(err.message);
        res.status(500).send('Server error');
    }
};

exports.updateExpense = async (req, res) => {
    const {
        description,
        amount,
        splits,
        payerId,
        payerGuestName,
        date,
        fundingSource,
        useVaultCredit
    } = req.body;
    const expenseId = req.params.expenseId;

    try {
        const expense = await GroupExpense.findById(expenseId);
        if (!expense) {
            return res.status(404).json({ msg: 'Expense not found' });
        }

        const group = await Group.findById(expense.groupId);
        if (!group) {
            return res.status(404).json({ msg: 'Group not found' });
        }

        assertGroupWritable(group);

        if (!isAuthorizedGroupActor(group, req.user.id)) {
            return res.status(401).json({ msg: 'Not authorized' });
        }

        expense.description = description;
        expense.amount = amount;
        expense.splits = splits;
        expense.date = parseISTDate(date);
        expense.updatedBy = req.user.id;
        expense.lastUpdatedAt = new Date();

        if (group.isVaultTrip && fundingSource !== undefined) {
            expense.fundingSource = fundingSource === 'treasury' ? 'treasury' : 'personal';
            expense.useVaultCredit = expense.fundingSource === 'treasury' ? true : useVaultCredit !== false;
        }

        if (group.isVaultTrip && expense.fundingSource === 'treasury') {
            expense.payerId = group.tripAdminId || group.createdBy;
            expense.payerGuestName = undefined;
        } else if (payerId) {
            if (payerId.startsWith('guest:')) {
                expense.payerGuestName = payerId.split(':')[1];
                expense.payerId = undefined;
            } else {
                expense.payerId = payerId;
                expense.payerGuestName = undefined;
            }
        } else if (payerGuestName) {
            expense.payerGuestName = payerGuestName;
            expense.payerId = undefined;
        }

        await expense.save();
        res.json(expense);
    } catch (err) {
        if (err.statusCode) return res.status(err.statusCode).json({ msg: err.msg });
        console.error(err.message);
        res.status(500).send('Server error');
    }
};

exports.deleteExpense = async (req, res) => {
    const expenseId = req.params.expenseId;

    try {
        const expense = await GroupExpense.findById(expenseId);
        if (!expense) {
            return res.status(404).json({ msg: 'Expense not found' });
        }

        const group = await Group.findById(expense.groupId);
        if (group) {
            assertGroupWritable(group);
        }

        if (group && !isAuthorizedGroupActor(group, req.user.id)) {
            return res.status(401).json({ msg: 'Not authorized' });
        }

        await groupExpenseMetaController.deleteMetaForExpense(expenseId);
        await expense.deleteOne();
        res.json({ msg: 'Expense removed' });
    } catch (err) {
        if (err.statusCode) return res.status(err.statusCode).json({ msg: err.msg });
        console.error(err.message);
        res.status(500).send('Server error');
    }
};
