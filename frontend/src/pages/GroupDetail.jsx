import React, { useState, useEffect, useContext } from 'react';
import { useParams, Link } from 'react-router-dom';
import api from '../api/axios';
import { AuthContext } from '../context/AuthContext';
import AddGroupExpenseModal from '../components/AddGroupExpenseModal';
import TagGroupExpenseModal from '../components/TagGroupExpenseModal';
import ConfirmSettlementModal from '../components/ConfirmSettlementModal';
import { getMemberLabel, getMemberInitial } from '../utils/groupMembers';
import { Plus, UserPlus, Clock, ArrowUpRight, ArrowDownLeft, Wallet, X, Pencil, Trash2, Lock, Unlock, Tag, Vault as VaultIcon, Crown, Plane, CheckCircle2, Award, ArrowLeft } from 'lucide-react';
import { format, startOfMonth, endOfMonth, subMonths } from 'date-fns';
import { formatISTShortDate, formatISTDateTime } from '../utils/istTime';
import Avatar from '../components/Avatar';

const GroupDetail = () => {
    const { id } = useParams();
    const { user } = useContext(AuthContext);
    const [group, setGroup] = useState(null);
    const [expenses, setExpenses] = useState([]);
    const [balances, setBalances] = useState([]);
    const [vaultLedger, setVaultLedger] = useState(null);
    const [endingTrip, setEndingTrip] = useState(false);
    const [postTripSummary, setPostTripSummary] = useState(null);
    const [isExpenseModalOpen, setIsExpenseModalOpen] = useState(false);
    const [editingExpense, setEditingExpense] = useState(null);
    const [expenseMeta, setExpenseMeta] = useState({});
    const [taggingExpense, setTaggingExpense] = useState(null);
    const [activeSplitPopup, setActiveSplitPopup] = useState(null);

    // Member Addition State
    const [isAddingMember, setIsAddingMember] = useState(false);
    const [newMemberEmail, setNewMemberEmail] = useState('');
    const [selectedContactId, setSelectedContactId] = useState('');
    const [contacts, setContacts] = useState([]);
    const [allUsers, setAllUsers] = useState([]);
    const [searchResults, setSearchResults] = useState([]);
    const [showDropdown, setShowDropdown] = useState(false);

    // Settlement Modal State
    const [isSettleModalOpen, setIsSettleModalOpen] = useState(false);
    const [settleData, setSettleData] = useState(null);
    const [settlePaymentMethodId, setSettlePaymentMethodId] = useState('');
    const [paymentMethods, setPaymentMethods] = useState([]);
    const [isSettleLoading, setIsSettleLoading] = useState(false);

    // Date and Sort Filters
    const [startDate, setStartDate] = useState('');
    const [endDate, setEndDate] = useState('');
    const [filterPaidBy, setFilterPaidBy] = useState('');
    const [filterSplitWith, setFilterSplitWith] = useState('');
    const [sortBy, setSortBy] = useState('date-desc');

    let filteredExpenses = expenses.filter(exp => {
        let matchPaidBy = true;
        let matchSplitWith = true;

        if (filterPaidBy) {
            const payerKey = exp.payerId ? exp.payerId._id : `guest:${exp.payerGuestName}`;
            if (payerKey !== filterPaidBy) {
                matchPaidBy = false;
            }
        }

        if (filterSplitWith) {
            const splitKeys = exp.splits.map(s => s.userId ? s.userId._id : `guest:${s.guestName}`);
            if (!splitKeys.includes(filterSplitWith)) {
                matchSplitWith = false;
            }
        }

        return matchPaidBy && matchSplitWith;
    });

    filteredExpenses.sort((a, b) => {
        if (sortBy === 'date-desc') {
            return new Date(b.date) - new Date(a.date);
        } else if (sortBy === 'date-asc') {
            return new Date(a.date) - new Date(b.date);
        } else if (sortBy === 'amount-desc') {
            return b.amount - a.amount;
        } else if (sortBy === 'amount-asc') {
            return a.amount - b.amount;
        }
        return 0;
    });

    useEffect(() => {
        fetchGroupData();
    }, [id, startDate, endDate]);

    useEffect(() => {
        if (isAddingMember) {
            fetchAllUsers();
            fetchContacts();
        }
    }, [isAddingMember]);

    const fetchPaymentMethods = async () => {
        try {
            const res = await api.get('/payment-methods/ensure-defaults');
            setPaymentMethods(res.data);
            const unspecified = res.data.find(m => m.name === 'Unspecified');
            if (unspecified) setSettlePaymentMethodId(unspecified._id);
        } catch (err) {
            console.error(err);
        }
    };

    useEffect(() => {
        fetchPaymentMethods();
    }, []);

    const fetchContacts = async () => {
        try {
            const res = await api.get('/users/dummy');
            setContacts(res.data);
        } catch (err) {
            console.error(err);
        }
    };

    const fetchAllUsers = async () => {
        try {
            const res = await api.get('/users');
            setAllUsers(res.data);
        } catch (err) {
            console.error("Failed to fetch users", err);
        }
    };

    const fetchGroupData = async () => {
        try {
            const [groupRes, expenseRes, balanceRes, metaRes] = await Promise.all([
                api.get(`/groups/${id}`),
                api.get(`/groups/${id}/expenses`, { params: { startDate, endDate } }),
                api.get(`/groups/${id}/expenses/balances`),
                api.get(`/groups/${id}/expenses/meta`)
            ]);
            setGroup(groupRes.data);
            setExpenses(expenseRes.data);
            setBalances(balanceRes.data);
            const metaMap = {};
            metaRes.data.forEach(m => {
                metaMap[m.groupExpenseId] = m;
            });
            setExpenseMeta(metaMap);

            if (groupRes.data?.isVaultTrip) {
                const ledgerRes = await api.get(`/groups/${id}/expenses/vault-ledger`);
                setVaultLedger(ledgerRes.data);
            } else {
                setVaultLedger(null);
            }
        } catch (err) {
            console.error(err);
        }
    };

    const handleEndVaultTrip = async () => {
        if (!group?.isVaultTrip || !group?.vaultId || endingTrip) return;
        const vId = group.vaultId._id || group.vaultId;
        if (!window.confirm(`End trip "${group.name}"? Once closed, it becomes a permanently archived VAULT group and leftover funds carry forward in your Vault.`)) {
            return;
        }
        setEndingTrip(true);
        try {
            const res = await api.post(`/vaults/${vId}/trips/${group._id}/end`);
            setPostTripSummary({
                tripName: group.name,
                vaultId: vId,
                vaultName: group.vaultId?.name || 'Vault',
                ...res.data.tripClosedSummary,
                remainingFund: res.data.vaultSummary?.remainingFund || 0
            });
            fetchGroupData();
        } catch (err) {
            alert(err.response?.data?.msg || 'Cannot end trip yet');
        } finally {
            setEndingTrip(false);
        }
    };

    const handleAddMember = async (e) => {
        e.preventDefault();
        try {
            const payload = {};
            if (selectedContactId) {
                payload.dummyUserId = selectedContactId;
            } else if (newMemberEmail) {
                payload.email = newMemberEmail;
            }
            await api.post(`/groups/${id}/members`, payload);
            setNewMemberEmail('');
            setSelectedContactId('');
            setIsAddingMember(false);
            fetchGroupData();
        } catch (err) {
            alert(err.response?.data?.msg || 'Error adding member');
        }
    };

    const handleToggleFreeze = async () => {
        const newStatus = group.status === 'closed' ? 'open' : 'closed';
        const action = newStatus === 'closed' ? 'freeze' : 'resume';
        if (!window.confirm(`Are you sure you want to ${action} this group?`)) return;
        try {
            await api.patch(`/groups/${id}/status`, { status: newStatus });
            fetchGroupData();
        } catch (err) {
            alert(err.response?.data?.msg || `Failed to ${action} group`);
        }
    };

    const initiateSettleUp = (otherUserId, otherGuestName, amount, theyPaidMe = false) => {
        setSettleData({ otherUserId, otherGuestName, amount, theyPaidMe });
        setIsSettleModalOpen(true);
    };

    const executeSettleUp = async () => {
        if (!settleData) return;
        if (isSettleLoading) return;
        setIsSettleLoading(true);
        const { otherUserId, otherGuestName, amount, theyPaidMe } = settleData;

        try {
            if (theyPaidMe) {
                await api.post('/settlements', {
                    groupId: id,
                    fromUserId: otherUserId || undefined,
                    fromGuestName: otherGuestName || undefined,
                    amount,
                    paymentMethodId: settlePaymentMethodId || undefined
                });
            } else {
                await api.post('/settlements', {
                    groupId: id,
                    toUserId: otherUserId || undefined,
                    toGuestName: otherGuestName || undefined,
                    amount,
                    paymentMethodId: settlePaymentMethodId || undefined
                });
            }
            fetchGroupData();
            setIsSettleModalOpen(false);
            setSettleData(null);
        } catch (err) {
            alert(err.response?.data?.msg || 'Failed to record settlement');
        } finally {
            setIsSettleLoading(false);
        }
    };

    const handleEditExpense = (expense) => {
        setEditingExpense(expense);
        setIsExpenseModalOpen(true);
    };

    const handleDeleteExpense = async (expenseId) => {
        if (!window.confirm('Are you sure you want to delete this expense?')) return;
        try {
            await api.delete(`/groups/${id}/expenses/${expenseId}`);
            fetchGroupData();
        } catch (err) {
            console.error(err);
            alert('Failed to delete expense');
        }
    };

    const handleCloseModal = () => {
        setIsExpenseModalOpen(false);
        setEditingExpense(null);
    };

    if (!group) return <div className="flex justify-center items-center h-screen bg-gray-50 dark:bg-slate-900"><div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-indigo-600"></div></div>;

    const isVaultTrip = !!group.isVaultTrip;
    const isTripAdmin = isVaultTrip && (group.tripAdminId === user.id || group.tripAdminId?._id === user.id);
    const isTripSupportAdmin = isVaultTrip && group.supportAdminId && (group.supportAdminId === user.id || group.supportAdminId?._id === user.id);
    const isOwner = isVaultTrip
        ? (isTripAdmin || isTripSupportAdmin)
        : (group.createdBy === user.id || group.createdBy?._id === user.id);
    const isFrozen = group.status === 'closed';
    const isTripSettled = vaultLedger ? vaultLedger.isSettled : balances.every(b => Math.abs(b.amount) <= 0.01);

    return (
        <div className="space-y-8 animate-fade-in">
            {/* Vault Trip Banner */}
            {isVaultTrip && (
                <div className="glass-card p-5 rounded-2xl border border-violet-200/80 dark:border-violet-900/60 bg-gradient-to-r from-violet-50/70 via-white/60 to-emerald-50/60 dark:from-violet-950/30 dark:via-slate-900/70 dark:to-emerald-950/25">
                    <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                        <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                                <Link
                                    to={`/vaults/${group.vaultId?._id || group.vaultId}`}
                                    className="inline-flex items-center gap-1 text-xs font-bold text-violet-700 dark:text-violet-300 bg-violet-100 dark:bg-violet-950/60 px-2.5 py-1 rounded-full hover:bg-violet-200 transition-colors"
                                >
                                    <ArrowLeft size={12} />
                                    Back to Vault: {group.vaultId?.name || 'Vault'}
                                </Link>
                                <span className="px-2.5 py-1 text-xs font-bold rounded-full bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 flex items-center gap-1">
                                    <Crown size={12} />
                                    Treasury Admin: {group.tripAdminId?.name || 'Admin'}
                                </span>
                                {group.supportAdminId?.name && (
                                    <span className="px-2.5 py-1 text-xs font-bold rounded-full bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 flex items-center gap-1">
                                        Support Admin: {group.supportAdminId.name}
                                    </span>
                                )}
                            </div>
                        </div>

                        {vaultLedger && (
                            <div className="flex flex-wrap gap-4 text-xs">
                                <div>
                                    <p className="text-gray-400 font-bold uppercase text-[10px]">Trip Vault Pool</p>
                                    <p className="font-bold text-gray-800 dark:text-white text-sm">₹{vaultLedger.totals.totalOpeningVault.toFixed(2)}</p>
                                </div>
                                <div>
                                    <p className="text-gray-400 font-bold uppercase text-[10px]">Used from Vault</p>
                                    <p className="font-bold text-rose-600 dark:text-rose-400 text-sm">₹{vaultLedger.totals.totalVaultUsed.toFixed(2)}</p>
                                </div>
                                <div>
                                    <p className="text-gray-400 font-bold uppercase text-[10px]">Trip Vault Left</p>
                                    <p className="font-bold text-emerald-600 dark:text-emerald-400 text-sm">₹{vaultLedger.totals.totalRemainingVault.toFixed(2)}</p>
                                </div>
                                <div>
                                    <p className="text-gray-400 font-bold uppercase text-[10px]">Total Trip Spend</p>
                                    <p className="font-bold text-indigo-600 dark:text-indigo-400 text-sm">₹{vaultLedger.totals.totalSpent.toFixed(2)}</p>
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            )}

            <div className="glass-card p-8 rounded-2xl relative overflow-hidden">
                <div className="absolute top-0 right-0 p-8 opacity-5">
                    {isVaultTrip ? <VaultIcon size={120} className="text-violet-600 dark:text-violet-400" /> : <Wallet size={120} className="text-indigo-600 dark:text-indigo-400" />}
                </div>

                <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 relative z-10">
                    <div>
                        <div className="flex flex-wrap items-center gap-2.5 mb-2">
                            <h1 className="text-3xl font-bold text-gray-800 dark:text-white">{group.name}</h1>
                            {isVaultTrip && (
                                <span className="px-3 py-1 text-xs font-bold rounded-full uppercase tracking-wide bg-violet-100 dark:bg-violet-950/60 text-violet-700 dark:text-violet-300 flex items-center gap-1">
                                    <VaultIcon size={12} /> VAULT
                                </span>
                            )}
                            <span className={`px-3 py-1 text-xs font-bold rounded-full uppercase tracking-wide ${isFrozen ? 'bg-amber-100/30 text-amber-700 dark:text-amber-400' : 'bg-indigo-100/30 text-indigo-700 dark:text-indigo-400'}`}>
                                {isFrozen ? (isVaultTrip ? 'Closed' : 'Frozen') : (isVaultTrip ? 'Live Trip' : 'Active')}
                            </span>
                        </div>
                        <div className="text-gray-500 dark:text-gray-400 flex items-center gap-2">
                            <span className="flex -space-x-2">
                                {group.members.slice(0, 3).map((m, i) => {
                                    if (m.userId) {
                                        return (
                                            <Avatar
                                                key={i}
                                                user={m.userId}
                                                size="w-8 h-8"
                                                className="border-2 border-white dark:border-slate-800 cursor-help"
                                                title={getMemberLabel(m, user.id)}
                                            />
                                        );
                                    } else {
                                        return (
                                            <div
                                                key={i}
                                                className="w-8 h-8 rounded-full bg-indigo-100 dark:bg-indigo-950/40 border-2 border-white dark:border-slate-800 flex items-center justify-center text-xs font-bold text-indigo-600 dark:text-indigo-400 cursor-help"
                                                title={getMemberLabel(m, user.id)}
                                            >
                                                {getMemberInitial(m)}
                                            </div>
                                        );
                                    }
                                })}
                                {group.members.length > 3 && (
                                    <div className="w-8 h-8 rounded-full bg-gray-100 dark:bg-slate-800 border-2 border-white dark:border-slate-800 flex items-center justify-center text-xs font-bold text-gray-500 dark:text-gray-400">
                                        +{group.members.length - 3}
                                    </div>
                                )}
                            </span>
                            <span className="ml-2">{group.members.length} Members</span>
                        </div>
                    </div>

                    <div className="flex gap-3 w-full md:w-auto flex-wrap">
                        {isOwner && !isVaultTrip && (
                            <button
                                onClick={handleToggleFreeze}
                                className="flex-1 md:flex-none flex items-center justify-center gap-2 bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-850 text-gray-700 dark:text-gray-300 px-5 py-2.5 rounded-xl hover:bg-gray-50 dark:hover:bg-slate-800/80 transition-all font-medium shadow-sm cursor-pointer"
                            >
                                {isFrozen ? <Unlock size={18} /> : <Lock size={18} />}
                                {isFrozen ? 'Resume' : 'Freeze'}
                            </button>
                        )}
                        {isOwner && isVaultTrip && !isFrozen && (
                            <button
                                onClick={handleEndVaultTrip}
                                disabled={!isTripSettled || endingTrip}
                                title={isTripSettled ? 'Close trip and archive to Groups with VAULT tag' : 'All trip settlements must be ₹0 before ending the trip'}
                                className={`flex-1 md:flex-none flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl transition-all font-bold shadow-sm ${
                                    isTripSettled
                                        ? 'bg-rose-600 hover:bg-rose-700 text-white cursor-pointer shadow-rose-500/20'
                                        : 'bg-gray-100 dark:bg-slate-800 text-gray-400 dark:text-gray-500 border border-gray-200 dark:border-slate-700 cursor-not-allowed'
                                }`}
                            >
                                {isTripSettled ? <CheckCircle2 size={18} /> : <Lock size={18} />}
                                {endingTrip ? 'Closing...' : 'End Trip'}
                            </button>
                        )}
                        {isOwner && !isFrozen && (
                            <button
                                onClick={() => {
                                    if (!isVaultTrip && expenses.length > 0) {
                                        const isSettled = balances.every(b => Math.abs(b.amount) <= 0.01);
                                        if (!isSettled) {
                                            alert('Cannot add members because the group has unsettled balances. Please settle all debts first.');
                                            return;
                                        }
                                    }
                                    setIsAddingMember(!isAddingMember);
                                }}
                                className={`flex-1 md:flex-none flex items-center justify-center gap-2 border px-5 py-2.5 rounded-xl transition-all font-medium shadow-sm cursor-pointer ${
                                    !isVaultTrip && expenses.length > 0 && !balances.every(b => Math.abs(b.amount) <= 0.01)
                                    ? 'bg-gray-100 dark:bg-slate-800 border-gray-200 dark:border-slate-700 text-gray-400 dark:text-gray-500 opacity-70 cursor-not-allowed'
                                    : 'bg-white dark:bg-slate-900 border-gray-200 dark:border-slate-850 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-slate-800/80'
                                }`}
                                title={!isVaultTrip && expenses.length > 0 && !balances.every(b => Math.abs(b.amount) <= 0.01) ? "Please settle all debts before adding members" : ""}
                            >
                                <UserPlus size={18} />
                                Add Member
                            </button>
                        )}
                        {!isFrozen && (
                        <button
                            onClick={() => { setEditingExpense(null); setIsExpenseModalOpen(true); }}
                            className="flex-1 md:flex-none flex items-center justify-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white px-5 py-2.5 rounded-xl transition-all font-medium shadow-lg hover:shadow-indigo-500/30 cursor-pointer"
                        >
                            <Plus size={18} />
                            Add Expense
                        </button>
                        )}
                    </div>
                </div>

                {isAddingMember && (
                    <div className="mt-6 bg-gray-50/80 dark:bg-slate-900/50 p-6 rounded-xl border border-gray-200 dark:border-slate-800/80 animate-slide-up backdrop-blur-sm">
                        <h3 className="font-bold text-gray-800 dark:text-white mb-4">Add New Member</h3>
                        <form onSubmit={handleAddMember} className="space-y-4">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                <div>
                                    <label className="block text-xs font-bold text-gray-500 dark:text-gray-400 uppercase mb-2">Search User (Name/Email)</label>
                                    <div className="relative">
                                        <input
                                            type="text"
                                            className="w-full px-4 py-2.5 bg-white dark:bg-slate-950 border border-gray-200 dark:border-slate-850 text-gray-900 dark:text-white rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none transition-all"
                                            placeholder="Type to search..."
                                            value={newMemberEmail}
                                            onChange={(e) => {
                                                const val = e.target.value;
                                                setNewMemberEmail(val);

                                                if (val.length > 0) {
                                                    const lowerVal = val.toLowerCase();
                                                    const filtered = allUsers.filter(u =>
                                                        (u.name.toLowerCase().includes(lowerVal) || u.email.toLowerCase().includes(lowerVal)) &&
                                                        !group.members.some(m => m.userId && m.userId._id === u._id) // Exclude existing members
                                                    );
                                                    setSearchResults(filtered);
                                                    setShowDropdown(true);
                                                } else {
                                                    setSearchResults([]);
                                                    setShowDropdown(false);
                                                }
                                            }}
                                            onFocus={() => {
                                                if (newMemberEmail && searchResults.length > 0) setShowDropdown(true);
                                            }}
                                            onBlur={() => setTimeout(() => setShowDropdown(false), 200)}
                                        />

                                        {/* Search Results Dropdown */}
                                        {showDropdown && searchResults.length > 0 && (
                                            <div className="absolute top-full left-0 right-0 mt-1 bg-white dark:bg-slate-900 border border-gray-100 dark:border-slate-800 rounded-xl shadow-xl max-h-48 overflow-y-auto z-50 animate-fade-in">
                                                {searchResults.map(user => (
                                                    <div
                                                        key={user._id}
                                                        className="px-4 py-3 hover:bg-indigo-50 dark:hover:bg-slate-850 cursor-pointer transition-colors border-b border-gray-50 dark:border-slate-800 last:border-0"
                                                        onMouseDown={() => {
                                                            setNewMemberEmail(user.email);
                                                            setShowDropdown(false);
                                                        }}
                                                    >
                                                        <p className="font-bold text-gray-800 dark:text-gray-200 text-sm">{user.name}</p>
                                                        <p className="text-xs text-gray-500 dark:text-gray-400">@{user.username || 'no-username'} • {user.email}</p>
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                </div>
                                <div className="relative">
                                    <div className="absolute inset-y-0 -left-3 md:flex items-center hidden">
                                        <span className="bg-gray-200 dark:bg-slate-800 text-gray-500 dark:text-gray-400 text-xs font-bold px-2 py-1 rounded">OR</span>
                                    </div>
                                    <label className="block text-xs font-bold text-gray-500 dark:text-gray-400 uppercase mb-2">Add Contact</label>
                                    <select
                                        className="w-full px-4 py-2.5 bg-white dark:bg-slate-950 border border-gray-200 dark:border-slate-850 text-gray-800 dark:text-gray-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none transition-all"
                                        value={selectedContactId}
                                        onChange={(e) => {
                                            setSelectedContactId(e.target.value);
                                            setNewMemberEmail('');
                                        }}
                                        disabled={!!newMemberEmail}
                                    >
                                        <option value="">Select from your contacts...</option>
                                        {contacts
                                            .filter(c => !group.members.some(m => m.dummyUserId && (m.dummyUserId._id || m.dummyUserId) === c._id))
                                            .map(c => (
                                                <option key={c._id} value={c._id}>{c.name}</option>
                                            ))}
                                    </select>
                                </div>
                            </div>
                            <div className="flex justify-end gap-3 pt-2">
                                <button type="button" onClick={() => setIsAddingMember(false)} className="px-5 py-2 text-gray-600 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-slate-800 rounded-lg font-medium transition-colors cursor-pointer">Cancel</button>
                                <button type="submit" className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-medium shadow-md transition-all cursor-pointer">Add Member</button>
                            </div>
                        </form>
                    </div>
                )}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                {/* Balances Section */}
                <div className="lg:col-span-1 space-y-4">
                    <h2 className="text-xl font-bold text-gray-800 dark:text-white flex items-center gap-2">
                        Balances <span className="text-sm font-normal text-gray-500 dark:text-gray-400 bg-gray-100 dark:bg-slate-800 px-2 py-0.5 rounded-full">{balances.length}</span>
                    </h2>
                    <div className="space-y-3">
                        {balances.map((b) => {
                            let name = 'Unknown';
                            let isMe = false;
                            let toUserId = null;
                            let toGuestName = null;
                            let matchedMember = null;

                            if (b.key.startsWith('guest:')) {
                                const guestKey = b.key.split(':')[1];
                                matchedMember = group.members.find(m =>
                                    m.guestName && m.guestName.toLowerCase() === guestKey
                                );
                                name = matchedMember ? getMemberLabel(matchedMember, user.id) : guestKey;
                                toGuestName = matchedMember?.guestName || guestKey;
                            } else {
                                matchedMember = group.members.find(m => m.userId && m.userId._id === b.key);
                                if (matchedMember) {
                                    name = matchedMember.userId.name;
                                } else if (isVaultTrip && group.tripAdminId && (group.tripAdminId._id || group.tripAdminId) === b.key) {
                                    name = `${group.tripAdminId.name} (Vault Admin)`;
                                }
                                toUserId = b.key;
                                if (b.key === user.id) isMe = true;
                            }

                            const relative = b.relativeToMe || 0;
                            const canSettle = !isMe && Math.abs(relative) > 0.01;
                            const memberIsVault = isVaultTrip && matchedMember?.isVaultMember;
                            const memberIsTripAdmin = isVaultTrip && group.tripAdminId && (group.tripAdminId._id || group.tripAdminId) === b.key;

                            return (
                                <div key={b.key} className="glass-card p-4 rounded-xl flex justify-between items-center group hover:shadow-md transition-all">
                                    <div className="flex items-center gap-3">
                                        <div className={`w-10 h-10 rounded-full flex items-center justify-center text-lg font-bold ${b.amount >= 0 ? 'bg-emerald-100 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400' : 'bg-rose-100 dark:bg-rose-950/40 text-rose-600 dark:text-rose-450'
                                            }`}>
                                            {name.charAt(0)}
                                        </div>
                                        <div>
                                            <div className="flex items-center gap-1.5 flex-wrap">
                                                <p className="font-bold text-gray-800 dark:text-white">{isMe ? 'You' : name}</p>
                                                {memberIsTripAdmin && (
                                                    <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-400 font-bold">
                                                        Admin
                                                    </span>
                                                )}
                                                {isVaultTrip && matchedMember && (
                                                    <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-bold ${
                                                        memberIsVault
                                                            ? 'bg-violet-100 dark:bg-violet-950/50 text-violet-700 dark:text-violet-300'
                                                            : 'bg-gray-100 dark:bg-slate-800 text-gray-500 dark:text-gray-400'
                                                    }`}>
                                                        {memberIsVault ? 'Vault' : 'Outside'}
                                                    </span>
                                                )}
                                            </div>
                                            <p className="text-xs text-gray-500 dark:text-gray-400">
                                                {isVaultTrip && memberIsVault
                                                    ? `Vault left: ₹${(b.remainingVault ?? 0).toFixed(0)} / ₹${(b.openingVaultBalance ?? 0).toFixed(0)}`
                                                    : (isMe ? 'Personal Balance' : 'Group Member')}
                                            </p>
                                        </div>
                                    </div>
                                    <div className="text-right flex flex-col items-end gap-1">
                                        <p className={`font-bold ${b.amount >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                                            {b.amount >= 0 ? '+' : '-'}₹{Math.abs(b.amount).toFixed(2)}
                                        </p>
                                        <p className="text-xs text-gray-400 dark:text-gray-500">{b.amount >= 0 ? 'gets back' : 'owes'}</p>
                                        {canSettle && (
                                            <button
                                                onClick={() => initiateSettleUp(toUserId, toGuestName, Math.abs(relative), relative > 0)}
                                                className="text-xs px-2 py-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg font-medium cursor-pointer"
                                            >
                                                {relative < 0 ? `Pay ₹${Math.abs(relative).toFixed(2)}` : `Record ₹${relative.toFixed(2)} received`}
                                            </button>
                                        )}
                                    </div>
                                </div>
                            );
                        })}
                        {balances.length === 0 && (
                            <div className="text-center py-8 text-gray-400 dark:text-gray-500 bg-gray-50/20 dark:bg-slate-900/20 rounded-xl border border-dashed border-gray-200 dark:border-slate-800/80">
                                No balances yet
                            </div>
                        )}
                    </div>
                </div>

                {/* Expenses List */}
                <div className="lg:col-span-2 space-y-4">
                    <div className="flex flex-col gap-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <h2 className="text-lg sm:text-xl font-bold text-gray-800 dark:text-white flex items-center gap-2 flex-wrap">
                                Expense History
                                <span className="text-xs sm:text-sm font-normal text-gray-500 dark:text-gray-400 bg-gray-100 dark:bg-slate-800 px-2 py-0.5 rounded-full">{expenses.length}</span>
                                <span className="text-xs sm:text-sm font-bold text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/40 px-2.5 py-0.5 rounded-full">
                                    Total: ₹{filteredExpenses.reduce((acc, curr) => acc + curr.amount, 0).toFixed(2)}
                                </span>
                            </h2>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                            <div className="flex bg-gray-100 dark:bg-slate-900 rounded-lg p-1 gap-1">
                                <button
                                    onClick={() => {
                                        const prev = subMonths(new Date(), 1);
                                        setStartDate(format(startOfMonth(prev), 'yyyy-MM-dd'));
                                        setEndDate(format(endOfMonth(prev), 'yyyy-MM-dd'));
                                    }}
                                    className="px-2.5 py-1 text-xs font-medium text-gray-600 dark:text-gray-300 hover:bg-white dark:hover:bg-slate-800 hover:shadow-sm rounded-md transition-all cursor-pointer"
                                >
                                    Prev Month
                                </button>
                                <button
                                    onClick={() => {
                                        const now = new Date();
                                        setStartDate(format(startOfMonth(now), 'yyyy-MM-dd'));
                                        setEndDate(format(endOfMonth(now), 'yyyy-MM-dd'));
                                    }}
                                    className="px-2.5 py-1 text-xs font-medium text-gray-600 dark:text-gray-300 hover:bg-white dark:hover:bg-slate-800 hover:shadow-sm rounded-md transition-all cursor-pointer"
                                >
                                    This Month
                                </button>
                            </div>
                            <div className="flex items-center gap-1.5 bg-white dark:bg-slate-900 p-1 rounded-lg border border-gray-200 dark:border-slate-800 shadow-sm max-w-full overflow-x-auto">
                                <input
                                    type="date"
                                    className="text-xs border-none focus:ring-0 text-gray-600 dark:text-gray-300 bg-transparent min-w-0"
                                    value={startDate}
                                    onChange={(e) => setStartDate(e.target.value)}
                                    title="Start Date"
                                />
                                <span className="text-gray-400 dark:text-gray-600">-</span>
                                <input
                                    type="date"
                                    className="text-xs border-none focus:ring-0 text-gray-600 dark:text-gray-300 bg-transparent min-w-0"
                                    value={endDate}
                                    onChange={(e) => setEndDate(e.target.value)}
                                    title="End Date"
                                />
                            </div>
                            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                                <select 
                                    className="flex-1 sm:flex-none text-xs bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 text-gray-600 dark:text-gray-300 rounded-lg p-1.5 focus:ring-2 focus:ring-indigo-500 outline-none shadow-sm"
                                    value={sortBy}
                                    onChange={(e) => setSortBy(e.target.value)}
                                >
                                    <option value="date-desc">Date (Newest)</option>
                                    <option value="date-asc">Date (Oldest)</option>
                                    <option value="amount-desc">Amount (High to Low)</option>
                                    <option value="amount-asc">Amount (Low to High)</option>
                                </select>
                                <select 
                                    className="flex-1 sm:flex-none text-xs bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 text-gray-600 dark:text-gray-300 rounded-lg p-1.5 focus:ring-2 focus:ring-indigo-500 outline-none shadow-sm"
                                    value={filterPaidBy}
                                    onChange={(e) => setFilterPaidBy(e.target.value)}
                                >
                                    <option value="">Paid By: All</option>
                                    {group?.members.map((m, idx) => {
                                        const val = m.userId ? m.userId._id : `guest:${m.guestName}`;
                                        return <option key={`p-${idx}`} value={val}>{getMemberLabel(m, user.id)}</option>;
                                    })}
                                </select>
                                <select 
                                    className="flex-1 sm:flex-none text-xs bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 text-gray-600 dark:text-gray-300 rounded-lg p-1.5 focus:ring-2 focus:ring-indigo-500 outline-none shadow-sm"
                                    value={filterSplitWith}
                                    onChange={(e) => setFilterSplitWith(e.target.value)}
                                >
                                    <option value="">Split With: All</option>
                                    {group?.members.map((m, idx) => {
                                        const val = m.userId ? m.userId._id : `guest:${m.guestName}`;
                                        return <option key={`s-${idx}`} value={val}>{getMemberLabel(m, user.id)}</option>;
                                    })}
                                </select>
                            </div>
                        </div>
                    </div>
                    <div className="space-y-3">
                        {filteredExpenses.map((exp) => {
                            const updatedTime = exp.lastUpdatedAt || exp.updatedAt;
                            const createdTime = exp.createdAt;
                            const wasEdited = Boolean(
                                updatedTime && createdTime && (new Date(updatedTime).getTime() - new Date(createdTime).getTime() > 2000)
                            );
                            const actorName = exp.updatedBy?.name || exp.enteredBy?.name || null;

                            return (
                            <div key={exp._id} className="glass-card p-3.5 sm:p-5 rounded-xl hover:shadow-md transition-all group border border-gray-100 dark:border-slate-850">
                                {/* Top Row: Avatar + Title/Payer + Action Buttons */}
                                <div className="flex items-start justify-between gap-2.5 sm:gap-3">
                                    <div className="flex items-start gap-2.5 sm:gap-3.5 min-w-0 flex-1">
                                        {exp.payerId ? (
                                            <Avatar
                                                user={exp.payerId}
                                                size="w-9 h-9 sm:w-11 sm:h-11"
                                                className="shadow-sm flex-shrink-0 mt-0.5"
                                            />
                                        ) : (
                                            <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-full bg-gradient-to-br from-indigo-500 to-purple-600 text-white border border-gray-200 dark:border-slate-800/80 flex items-center justify-center font-bold text-xs sm:text-sm shadow-sm flex-shrink-0 mt-0.5">
                                                {exp.payerGuestName?.charAt(0).toUpperCase() || '?'}
                                            </div>
                                        )}
                                        <div className="min-w-0 flex-1">
                                            <p className="font-bold text-gray-800 dark:text-white text-sm sm:text-base leading-snug break-words flex items-center gap-1.5 flex-wrap">
                                                <span>{exp.description}</span>
                                                {isVaultTrip && exp.fundingSource === 'treasury' && (
                                                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-violet-100 dark:bg-violet-950/60 text-violet-700 dark:text-violet-300 inline-flex items-center gap-1">
                                                        <VaultIcon size={10} /> Treasury
                                                    </span>
                                                )}
                                            </p>
                                            <p className="text-xs sm:text-sm text-gray-500 dark:text-gray-400 flex items-center gap-1 flex-wrap mt-0.5">
                                                {isVaultTrip && exp.fundingSource === 'treasury' ? (
                                                    <span className="font-medium text-violet-600 dark:text-violet-400">
                                                        Vault Treasury ({group.tripAdminId?.name || (exp.payerId ? exp.payerId.name : 'Admin')})
                                                    </span>
                                                ) : (
                                                    <span className="font-medium text-indigo-600 dark:text-indigo-400">
                                                        {exp.payerId ? exp.payerId.name : exp.payerGuestName}
                                                    </span>
                                                )}
                                                <span>paid</span>
                                                <span className="font-bold text-gray-800 dark:text-gray-100">₹{exp.amount.toFixed(2)}</span>
                                            </p>
                                        </div>
                                    </div>

                                    {/* Right: Date + Edit/Delete buttons cleanly aligned */}
                                    <div className="flex items-center gap-1.5 flex-shrink-0">
                                        <span className="text-[11px] sm:text-xs font-medium text-gray-400 dark:text-gray-500 mr-0.5 whitespace-nowrap">
                                            {formatISTShortDate(exp.date)}
                                        </span>
                                        {!isFrozen && (
                                            <>
                                                <button
                                                    onClick={() => handleEditExpense(exp)}
                                                    className="p-1.5 sm:p-2 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400 rounded-lg hover:bg-indigo-100 dark:hover:bg-indigo-950/80 transition-colors cursor-pointer"
                                                    title="Edit Expense"
                                                >
                                                    <Pencil size={14} className="sm:w-4 sm:h-4" />
                                                </button>
                                                <button
                                                    onClick={() => handleDeleteExpense(exp._id)}
                                                    className="p-1.5 sm:p-2 bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-450 rounded-lg hover:bg-rose-100 dark:hover:bg-rose-950/80 transition-colors cursor-pointer"
                                                    title="Delete Expense"
                                                >
                                                    <Trash2 size={14} className="sm:w-4 sm:h-4" />
                                                </button>
                                            </>
                                        )}
                                    </div>
                                </div>

                                {/* Optional Meta Tags Row */}
                                {(
                                    (isVaultTrip && vaultLedger?.expenseBreakdowns?.[exp._id]?.totalVaultCovered > 0) ||
                                    expenseMeta[exp._id]?.category ||
                                    (expenseMeta[exp._id]?.paymentMethodName && expenseMeta[exp._id].paymentMethodName !== 'Unspecified')
                                ) && (
                                    <div className="flex items-center gap-1.5 flex-wrap mt-2 pl-0 sm:pl-14">
                                        {isVaultTrip && vaultLedger?.expenseBreakdowns?.[exp._id]?.totalVaultCovered > 0 && (
                                            <span className="text-[10px] sm:text-[11px] font-semibold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 px-2 py-0.5 rounded-full">
                                                Vault covered ₹{vaultLedger.expenseBreakdowns[exp._id].totalVaultCovered.toFixed(2)}
                                            </span>
                                        )}
                                        {expenseMeta[exp._id]?.category && (
                                            <span className="text-[10px] sm:text-xs bg-gray-100 dark:bg-slate-800 text-gray-600 dark:text-gray-300 px-2 py-0.5 rounded-full">
                                                {expenseMeta[exp._id].category}
                                            </span>
                                        )}
                                        {expenseMeta[exp._id]?.paymentMethodName && expenseMeta[exp._id].paymentMethodName !== 'Unspecified' && (
                                            <span className="text-[10px] sm:text-xs bg-purple-50 dark:bg-purple-950/40 text-purple-600 dark:text-purple-400 px-2 py-0.5 rounded-full">
                                                {expenseMeta[exp._id].paymentMethodName}
                                            </span>
                                        )}
                                    </div>
                                )}

                                {/* Middle Row: Splits + Tag Button on Left | Lent/Owe/Vault Status Pill on Right */}
                                <div className="flex flex-wrap items-center justify-between gap-2 mt-2.5 pl-0 sm:pl-14">
                                    <div className="flex items-center gap-2.5 flex-wrap relative">
                                        <div className="flex items-center gap-1.5 relative">
                                            <span className="text-[11px] sm:text-xs text-gray-400 dark:text-gray-500 font-medium">Split:</span>
                                            <div 
                                                className="flex -space-x-1.5 overflow-hidden cursor-pointer p-0.5 rounded hover:bg-gray-100 dark:hover:bg-slate-800/40 transition-colors relative"
                                                onMouseEnter={() => setActiveSplitPopup(exp._id)}
                                                onMouseLeave={() => setActiveSplitPopup(null)}
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    setActiveSplitPopup(prev => prev === exp._id ? null : exp._id);
                                                }}
                                            >
                                                {exp.splits.map((split, sIdx) => {
                                                    const key = split.userId?._id || split.guestName || sIdx;
                                                    if (split.userId) {
                                                        return (
                                                            <Avatar
                                                                key={key}
                                                                user={split.userId}
                                                                size="w-5 h-5"
                                                                className="border border-white dark:border-slate-800 shadow-sm"
                                                                title={split.userId.name}
                                                            />
                                                        );
                                                    } else {
                                                        return (
                                                            <div
                                                                key={key}
                                                                className="w-5 h-5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 flex items-center justify-center text-[9px] font-bold border border-white dark:border-slate-800 shadow-sm"
                                                                title={`${split.guestName} (Guest)`}
                                                            >
                                                                {split.guestName?.charAt(0).toUpperCase() || '?'}
                                                            </div>
                                                        );
                                                    }
                                                })}
                                            </div>

                                            {activeSplitPopup === exp._id && (
                                                <div 
                                                    className="absolute left-0 bottom-full mb-2 w-56 max-w-[calc(100vw-3rem)] bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 rounded-xl p-3.5 shadow-xl z-30 animate-fade-in text-left cursor-default"
                                                    onClick={(e) => e.stopPropagation()}
                                                >
                                                    <div className="text-[10px] font-bold text-gray-400 dark:text-gray-500 uppercase tracking-wider mb-2">Split Details</div>
                                                    
                                                    <div className="flex flex-col gap-0.5 mb-2.5 pb-2 border-b border-gray-100 dark:border-slate-850">
                                                        <span className="text-[9px] font-semibold text-gray-400 dark:text-gray-500 uppercase">Paid By</span>
                                                        <span className="text-xs font-bold text-indigo-600 dark:text-indigo-400 truncate">
                                                            {exp.payerId ? exp.payerId.name : exp.payerGuestName} (₹{exp.amount.toFixed(2)})
                                                        </span>
                                                    </div>

                                                    <div className="space-y-1.5">
                                                        <span className="text-[9px] font-semibold text-gray-400 dark:text-gray-500 uppercase tracking-wider block">Split Breakdown</span>
                                                        <div className="max-h-32 overflow-y-auto space-y-1.5 pr-1 custom-scrollbar">
                                                            {exp.splits.map((split, sIdx) => (
                                                                <div key={sIdx} className="flex justify-between items-center text-xs gap-2">
                                                                    <span className="text-gray-600 dark:text-gray-300 truncate max-w-[115px]">
                                                                        {split.userId ? split.userId.name : `${split.guestName} (Guest)`}
                                                                    </span>
                                                                    <span className="font-semibold text-gray-800 dark:text-gray-200 whitespace-nowrap">
                                                                        ₹{split.amount.toFixed(2)}
                                                                    </span>
                                                                </div>
                                                            ))}
                                                        </div>
                                                    </div>
                                                </div>
                                            )}
                                        </div>

                                        {(() => {
                                            const mySplit = exp.splits.find(s => s.userId && s.userId._id === user.id);
                                            const isPayer = exp.payerId && exp.payerId._id === user.id;
                                            if (mySplit || isPayer) {
                                                return (
                                                    <button
                                                        onClick={() => setTaggingExpense(exp)}
                                                        className="text-[11px] sm:text-xs flex items-center gap-1 text-indigo-600 dark:text-indigo-400 hover:text-indigo-800 dark:hover:text-indigo-300 font-medium cursor-pointer"
                                                    >
                                                        <Tag size={11} />
                                                        {expenseMeta[exp._id] ? 'Edit tags' : 'Tag'}
                                                    </button>
                                                );
                                            }
                                            return null;
                                        })()}
                                    </div>

                                    {/* User Impact Pill */}
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                        {(() => {
                                            const mySplit = exp.splits.find(s => s.userId && s.userId._id === user.id);
                                            const isPayer = exp.payerId && exp.payerId._id === user.id;

                                            if (isVaultTrip && vaultLedger?.expenseBreakdowns?.[exp._id]) {
                                                const bd = vaultLedger.expenseBreakdowns[exp._id];
                                                const myBd = bd.splits.find(s => s.key === user.id);
                                                return (
                                                    <>
                                                        {myBd && myBd.vaultCovered > 0.01 && (
                                                            <div className="flex items-center gap-1 text-violet-700 dark:text-violet-300 bg-violet-50 dark:bg-violet-950/30 px-2 py-0.5 rounded-lg whitespace-nowrap">
                                                                <VaultIcon size={11} />
                                                                <span className="text-[11px] sm:text-xs font-bold">Vault: ₹{myBd.vaultCovered.toFixed(2)}</span>
                                                            </div>
                                                        )}
                                                        {myBd && myBd.shortfall > 0.01 && (exp.fundingSource === 'treasury' || !isPayer) && (
                                                            <div className="flex items-center gap-1 text-rose-500 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/20 px-2 py-0.5 rounded-lg whitespace-nowrap">
                                                                <ArrowDownLeft size={11} />
                                                                <span className="text-[11px] sm:text-xs font-bold">You owe ₹{myBd.shortfall.toFixed(2)}</span>
                                                            </div>
                                                        )}
                                                        {exp.fundingSource !== 'treasury' && isPayer && (
                                                            <div className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/20 px-2 py-0.5 rounded-lg whitespace-nowrap">
                                                                <ArrowUpRight size={11} />
                                                                <span className="text-[11px] sm:text-xs font-bold">Paid ₹{exp.amount.toFixed(2)}</span>
                                                            </div>
                                                        )}
                                                    </>
                                                );
                                            }

                                            if (isPayer) {
                                                const myShare = mySplit ? mySplit.amount : 0;
                                                const lentAmount = exp.amount - myShare;
                                                if (lentAmount > 0.01) {
                                                    return (
                                                        <div className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/20 px-2 py-0.5 rounded-lg whitespace-nowrap">
                                                            <ArrowUpRight size={12} />
                                                            <span className="text-[11px] sm:text-xs font-bold">You lent ₹{lentAmount.toFixed(2)}</span>
                                                        </div>
                                                    );
                                                }
                                            } else if (mySplit) {
                                                return (
                                                    <div className="flex items-center gap-1 text-rose-500 dark:text-rose-450 bg-rose-50 dark:bg-rose-950/20 px-2 py-0.5 rounded-lg whitespace-nowrap">
                                                        <ArrowDownLeft size={12} />
                                                        <span className="text-[11px] sm:text-xs font-bold">You owe ₹{mySplit.amount.toFixed(2)}</span>
                                                    </div>
                                                );
                                            }
                                            return null;
                                        })()}
                                    </div>
                                </div>

                                {/* Subtle Bottom Audit Footer: Expense IST Time + Last Updated By & When */}
                                <div className="mt-2.5 pt-2 border-t border-gray-100/80 dark:border-slate-800/70 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[10px] sm:text-[11px] text-gray-400 dark:text-gray-500">
                                    <span className="inline-flex items-center gap-1">
                                        <Clock size={10} className="opacity-70" />
                                        {formatISTDateTime(exp.date)}
                                    </span>
                                    {(actorName || updatedTime) && (
                                        <span className="truncate max-w-full">
                                            {wasEdited ? 'Last updated' : 'Added'}
                                            {actorName ? ` by ${actorName}` : ''}
                                            {updatedTime ? ` · ${formatISTDateTime(updatedTime)}` : ''}
                                        </span>
                                    )}
                                </div>
                            </div>
                            );
                        })}
                        {filteredExpenses.length === 0 && expenses.length > 0 && (
                            <div className="text-center py-12 text-gray-400 dark:text-gray-500 bg-gray-50/20 dark:bg-slate-900/20 rounded-xl border border-dashed border-gray-200 dark:border-slate-800/80">
                                No expenses match your filters.
                            </div>
                        )}
                        {expenses.length === 0 && (
                            <div className="text-center py-12 text-gray-400 dark:text-gray-500 bg-gray-50/20 dark:bg-slate-900/20 rounded-xl border border-dashed border-gray-200 dark:border-slate-800/80">
                                <div className="flex flex-col items-center gap-3">
                                    <div className="p-3 bg-white dark:bg-slate-900 rounded-full shadow-sm">
                                        <Wallet size={24} className="text-gray-300 dark:text-gray-600" />
                                    </div>
                                    <p>No expenses recorded yet.</p>
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            </div>

            <AddGroupExpenseModal
                isOpen={isExpenseModalOpen}
                onClose={handleCloseModal}
                group={group}
                vaultLedger={vaultLedger}
                onExpenseAdded={fetchGroupData}
                expenseToEdit={editingExpense}
            />

            <TagGroupExpenseModal
                isOpen={!!taggingExpense}
                onClose={() => setTaggingExpense(null)}
                expense={taggingExpense}
                groupId={id}
                existingMeta={taggingExpense ? expenseMeta[taggingExpense._id] : null}
                onSaved={fetchGroupData}
            />

            <ConfirmSettlementModal
                isOpen={isSettleModalOpen && settleData !== null}
                onClose={() => setIsSettleModalOpen(false)}
                onConfirm={executeSettleUp}
                title="Settle Up"
                message={`You are about to record a settlement of ₹${settleData?.amount.toFixed(2)}.`}
                amount={settleData?.amount || 0}
                paymentMethods={paymentMethods}
                paymentMethodId={settlePaymentMethodId}
                setPaymentMethodId={setSettlePaymentMethodId}
                loading={isSettleLoading}
            />

            {postTripSummary && (
                <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4 animate-fade-in">
                    <div className="bg-white dark:bg-slate-900 rounded-2xl w-full max-w-md p-6 shadow-2xl border border-emerald-200 dark:border-emerald-900/60">
                        <div className="text-center mb-5">
                            <div className="w-14 h-14 mx-auto rounded-2xl bg-emerald-100 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mb-3">
                                <Award size={30} />
                            </div>
                            <h2 className="text-2xl font-bold text-gray-800 dark:text-white">Trip Closed!</h2>
                            <p className="text-sm text-gray-500 mt-1">
                                <strong>{postTripSummary.tripName}</strong> is now archived in Groups with a <strong>VAULT</strong> tag.
                            </p>
                        </div>

                        <div className="grid grid-cols-2 gap-3 mb-4">
                            <div className="p-3 rounded-xl bg-gray-50 dark:bg-slate-950 border border-gray-100 dark:border-slate-800">
                                <p className="text-[10px] font-bold uppercase text-gray-400">Total Trip Cost</p>
                                <p className="text-lg font-bold text-gray-800 dark:text-white">₹{(postTripSummary.totalSpent || 0).toFixed(2)}</p>
                            </div>
                            <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-100 dark:border-emerald-900/40">
                                <p className="text-[10px] font-bold uppercase text-emerald-600">Covered by Vault</p>
                                <p className="text-lg font-bold text-emerald-700 dark:text-emerald-400">₹{(postTripSummary.totalTreasuryUsed || 0).toFixed(2)}</p>
                            </div>
                            <div className="p-3 rounded-xl bg-indigo-50 dark:bg-indigo-950/30 border border-indigo-100 dark:border-indigo-900/40">
                                <p className="text-[10px] font-bold uppercase text-indigo-600">Extra Out-of-Pocket</p>
                                <p className="text-lg font-bold text-indigo-700 dark:text-indigo-400">₹{(postTripSummary.totalPersonalSpent || 0).toFixed(2)}</p>
                            </div>
                            <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-100 dark:border-amber-900/40">
                                <p className="text-[10px] font-bold uppercase text-amber-600">Carry-Forward Vault</p>
                                <p className="text-lg font-bold text-amber-700 dark:text-amber-400">₹{(postTripSummary.remainingFund || 0).toFixed(2)}</p>
                            </div>
                        </div>

                        <div className="flex gap-2.5">
                            <Link
                                to={`/vaults/${postTripSummary.vaultId}`}
                                className="flex-1 py-2.5 text-center rounded-xl bg-violet-600 hover:bg-violet-700 text-white font-bold text-sm"
                            >
                                Return to Vault
                            </Link>
                            <button
                                onClick={() => setPostTripSummary(null)}
                                className="flex-1 py-2.5 rounded-xl bg-gray-100 dark:bg-slate-800 text-gray-700 dark:text-gray-200 font-semibold text-sm cursor-pointer"
                            >
                                Stay Here
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default GroupDetail;
