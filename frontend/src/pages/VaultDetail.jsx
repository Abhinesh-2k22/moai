import React, { useState, useEffect, useContext, useMemo } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import api from '../api/axios';
import { AuthContext } from '../context/AuthContext';
import { ThemeContext } from '../context/ThemeContext';
import Avatar from '../components/Avatar';
import StartTripModal from '../components/StartTripModal';
import {
    Vault as VaultIcon, Crown, Plus, UserPlus, ArrowRightLeft, Plane,
    CheckCircle2, Clock, Trash2, Filter, RotateCcw, ShieldCheck,
    Wallet, TrendingDown, PiggyBank, ExternalLink, X, Check, Award,
    History, BarChart3, Users, RefreshCw, Lock, Pencil, UserCog
} from 'lucide-react';
import {
    ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, Legend
} from 'recharts';
import { format } from 'date-fns';
import { getNowISTDateInput, getNowISTMonthInput, toISTDateInput, toISTISOString, formatISTDateTime, formatISTFullDate } from '../utils/istTime';

const formatMonthLabel = (ym) => {
    if (!ym || !/^\d{4}-\d{2}$/.test(ym)) return ym || '';
    const [y, m] = ym.split('-').map(Number);
    return format(new Date(y, m - 1, 1), 'MMM yyyy');
};

const currentYearMonth = () => getNowISTMonthInput();

const VaultDetail = () => {
    const { id } = useParams();
    const navigate = useNavigate();
    const { user } = useContext(AuthContext);
    const { theme } = useContext(ThemeContext);
    const isDark = theme === 'dark';

    const [vault, setVault] = useState(null);
    const [summary, setSummary] = useState(null);
    const [contributions, setContributions] = useState([]);
    const [activeTrip, setActiveTrip] = useState(null);
    const [activeTripLedger, setActiveTripLedger] = useState(null);
    const [closedTrips, setClosedTrips] = useState([]);
    const [loading, setLoading] = useState(true);

    const [activeTab, setActiveTab] = useState('members'); // 'members' | 'contributions' | 'trips'

    // Filters for Contributions tab
    const [filterMonth, setFilterMonth] = useState('');
    const [filterStartMonth, setFilterStartMonth] = useState('');
    const [filterEndMonth, setFilterEndMonth] = useState('');
    const [filterMemberKey, setFilterMemberKey] = useState('');
    const [filterType, setFilterType] = useState('');

    // Add Member Panel
    const [isAddingMember, setIsAddingMember] = useState(false);
    const [newMemberEmail, setNewMemberEmail] = useState('');
    const [selectedContactId, setSelectedContactId] = useState('');
    const [newGuestName, setNewGuestName] = useState('');
    const [allUsers, setAllUsers] = useState([]);
    const [contacts, setContacts] = useState([]);
    const [searchResults, setSearchResults] = useState([]);
    const [showDropdown, setShowDropdown] = useState(false);

    // Single Contribution / Refund / Edit Modal
    const [contribModal, setContribModal] = useState({ open: false, type: 'contribution', prefillMemberKey: '', editingId: null });
    const [cMemberKey, setCMemberKey] = useState('');
    const [cAmount, setCAmount] = useState('');
    const [cMonth, setCMonth] = useState(() => currentYearMonth());
    const [cPaidDate, setCPaidDate] = useState(() => getNowISTDateInput());
    const [cNote, setCNote] = useState('');
    const [cType, setCType] = useState('contribution');
    const [cSubmitting, setCSubmitting] = useState(false);

    // Edit Vault Settings Modal
    const [isEditVaultOpen, setIsEditVaultOpen] = useState(false);
    const [editVaultName, setEditVaultName] = useState('');
    const [editVaultTarget, setEditVaultTarget] = useState('');
    const [editVaultDesc, setEditVaultDesc] = useState('');
    const [savingVault, setSavingVault] = useState(false);

    // Support Admin Modal (Primary Admin only)
    const [isSupportAdminModalOpen, setIsSupportAdminModalOpen] = useState(false);
    const [selectedSupportAdminId, setSelectedSupportAdminId] = useState('');
    const [savingSupportAdmin, setSavingSupportAdmin] = useState(false);

    // Bulk Monthly Logging Modal
    const [isBulkModalOpen, setIsBulkModalOpen] = useState(false);
    const [bulkMonth, setBulkMonth] = useState(() => currentYearMonth());
    const [bulkPaidDate, setBulkPaidDate] = useState(() => getNowISTDateInput());
    const [bulkSelections, setBulkSelections] = useState({}); // key -> { checked, amount }
    const [bulkSubmitting, setBulkSubmitting] = useState(false);

    // Transfer Admin Modal
    const [isTransferOpen, setIsTransferOpen] = useState(false);
    const [newAdminId, setNewAdminId] = useState('');
    const [transferNote, setTransferNote] = useState('');
    const [transferring, setTransferring] = useState(false);

    // Start Trip Modal & Post-Trip Summary Modal
    const [isStartTripOpen, setIsStartTripOpen] = useState(false);
    const [endingTrip, setEndingTrip] = useState(false);
    const [postTripSummary, setPostTripSummary] = useState(null);

    const fetchVault = async () => {
        try {
            const res = await api.get(`/vaults/${id}`);
            setVault(res.data.vault);
            setSummary(res.data.summary);
            setContributions(res.data.contributions || []);
            setActiveTrip(res.data.activeTrip || null);
            setActiveTripLedger(res.data.activeTripLedger || null);
            setClosedTrips(res.data.closedTrips || []);
        } catch (err) {
            console.error(err);
            alert(err.response?.data?.msg || 'Failed to load vault');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchVault();
    }, [id]);

    useEffect(() => {
        if (isAddingMember) {
            Promise.all([api.get('/users'), api.get('/users/dummy')])
                .then(([uRes, cRes]) => {
                    setAllUsers(uRes.data || []);
                    setContacts(cRes.data || []);
                })
                .catch(console.error);
        }
    }, [isAddingMember]);

    const isAdmin = vault && (vault.adminId?._id === user?.id || vault.adminId === user?.id);
    const isSupportAdmin = vault && vault.supportAdminId && (vault.supportAdminId._id === user?.id || vault.supportAdminId === user?.id);
    const canManage = Boolean(isAdmin || isSupportAdmin);
    const perMember = summary?.perMember || [];
    const monthWise = summary?.monthWise || [];
    const thisMonth = currentYearMonth();

    // Filtered contributions (client-side for instant responsiveness)
    const filteredContributions = useMemo(() => {
        return contributions.filter((c) => {
            if (filterMonth && c.forMonth !== filterMonth) return false;
            if (!filterMonth && filterStartMonth && c.forMonth < filterStartMonth) return false;
            if (!filterMonth && filterEndMonth && c.forMonth > filterEndMonth) return false;
            if (filterType && c.type !== filterType) return false;
            if (filterMemberKey) {
                const cKey = c.memberUserId
                    ? (c.memberUserId._id || c.memberUserId)
                    : `guest:${(c.memberGuestName || '').toLowerCase()}`;
                if (cKey !== filterMemberKey) return false;
            }
            return true;
        });
    }, [contributions, filterMonth, filterStartMonth, filterEndMonth, filterMemberKey, filterType]);

    const filteredTotals = useMemo(() => {
        return filteredContributions.reduce(
            (acc, c) => {
                if (c.type === 'refund') {
                    acc.refunded += c.amount;
                    acc.net -= c.amount;
                } else {
                    acc.collected += c.amount;
                    acc.net += c.amount;
                }
                return acc;
            },
            { collected: 0, refunded: 0, net: 0 }
        );
    }, [filteredContributions]);

    // All distinct months for the Monthly Collection Matrix
    const matrixMonths = useMemo(() => {
        const set = new Set(monthWise.map((m) => m.month));
        set.add(thisMonth);
        return Array.from(set).sort().slice(-6); // latest 6 months for clean horizontal matrix
    }, [monthWise, thisMonth]);

    const chartData = useMemo(() => {
        return monthWise.map((m) => ({
            month: formatMonthLabel(m.month),
            Collected: m.collected,
            Refunded: m.refunded
        }));
    }, [monthWise]);

    // Open Single Contribution / Refund Modal (Add Mode)
    const openContribModal = (type = 'contribution', prefillKey = '') => {
        const firstKey = prefillKey || perMember[0]?.key || '';
        const targetMember = perMember.find((m) => m.key === firstKey);
        setCMemberKey(firstKey);
        setCType(type);
        if (type === 'refund') {
            setCAmount(targetMember ? String(Math.max(0, targetMember.remainingBalance)) : '');
        } else {
            setCAmount(vault?.monthlyTarget > 0 ? String(vault.monthlyTarget) : '');
        }
        setCMonth(currentYearMonth());
        setCPaidDate(getNowISTDateInput());
        setCNote(type === 'refund' ? 'Dropout / balance refund' : '');
        setContribModal({ open: true, type, prefillMemberKey: prefillKey, editingId: null });
    };

    // Open Contribution Modal in Edit Mode
    const openEditContribModal = (entry) => {
        const mKey = entry.memberUserId
            ? (entry.memberUserId._id || entry.memberUserId)
            : `guest:${(entry.memberGuestName || '').toLowerCase()}`;
        setCMemberKey(mKey);
        setCType(entry.type || 'contribution');
        setCAmount(String(entry.amount));
        setCMonth(entry.forMonth || currentYearMonth());
        setCPaidDate(entry.paidDate ? toISTDateInput(entry.paidDate) : getNowISTDateInput());
        setCNote(entry.note || '');
        setContribModal({ open: true, type: entry.type || 'contribution', prefillMemberKey: mKey, editingId: entry._id });
    };

    const handleSaveContribution = async (e) => {
        e.preventDefault();
        if (cSubmitting) return;
        setCSubmitting(true);
        try {
            const payload = {
                memberKey: cMemberKey,
                amount: parseFloat(cAmount),
                forMonth: cMonth,
                paidDate: toISTISOString(cPaidDate),
                note: cNote,
                type: cType
            };
            if (contribModal.editingId) {
                await api.put(`/vaults/${id}/contributions/${contribModal.editingId}`, payload);
            } else {
                await api.post(`/vaults/${id}/contributions`, payload);
            }
            setContribModal({ open: false, type: 'contribution', prefillMemberKey: '', editingId: null });
            fetchVault();
        } catch (err) {
            alert(err.response?.data?.msg || 'Failed to save entry');
        } finally {
            setCSubmitting(false);
        }
    };

    const openEditVaultModal = () => {
        if (!vault) return;
        setEditVaultName(vault.name || '');
        setEditVaultTarget(vault.monthlyTarget ? String(vault.monthlyTarget) : '');
        setEditVaultDesc(vault.description || '');
        setIsEditVaultOpen(true);
    };

    const handleSaveVaultSettings = async (e) => {
        e.preventDefault();
        if (!editVaultName.trim() || savingVault) return;
        setSavingVault(true);
        try {
            await api.patch(`/vaults/${id}`, {
                name: editVaultName.trim(),
                description: editVaultDesc.trim(),
                monthlyTarget: Math.max(0, Number(editVaultTarget) || 0)
            });
            setIsEditVaultOpen(false);
            fetchVault();
        } catch (err) {
            alert(err.response?.data?.msg || 'Failed to update vault');
        } finally {
            setSavingVault(false);
        }
    };

    const openSupportAdminModal = () => {
        setSelectedSupportAdminId(vault?.supportAdminId?._id || vault?.supportAdminId || '');
        setIsSupportAdminModalOpen(true);
    };

    const handleSaveSupportAdmin = async (e) => {
        e.preventDefault();
        if (savingSupportAdmin) return;
        setSavingSupportAdmin(true);
        try {
            await api.patch(`/vaults/${id}/support-admin`, {
                supportAdminId: selectedSupportAdminId || null
            });
            setIsSupportAdminModalOpen(false);
            fetchVault();
        } catch (err) {
            alert(err.response?.data?.msg || 'Failed to update support admin');
        } finally {
            setSavingSupportAdmin(false);
        }
    };

    // Open Bulk Monthly Logging Modal
    const openBulkModal = (targetMonth = currentYearMonth()) => {
        setBulkMonth(targetMonth);
        setBulkPaidDate(getNowISTDateInput());
        const defaultAmt = vault?.monthlyTarget > 0 ? String(vault.monthlyTarget) : '';
        const map = {};
        perMember.forEach((m) => {
            const alreadyPaid = m.byMonth?.[targetMonth] || 0;
            const remainingForMonth = vault?.monthlyTarget > 0
                ? Math.max(0, vault.monthlyTarget - alreadyPaid)
                : Number(defaultAmt || 0);
            map[m.key] = {
                checked: alreadyPaid === 0,
                amount: remainingForMonth > 0 ? String(remainingForMonth) : defaultAmt
            };
        });
        setBulkSelections(map);
        setIsBulkModalOpen(true);
    };

    const handleBulkMonthChange = (newMonth) => {
        setBulkMonth(newMonth);
        const defaultAmt = vault?.monthlyTarget > 0 ? String(vault.monthlyTarget) : '';
        const map = {};
        perMember.forEach((m) => {
            const alreadyPaid = m.byMonth?.[newMonth] || 0;
            const remainingForMonth = vault?.monthlyTarget > 0
                ? Math.max(0, vault.monthlyTarget - alreadyPaid)
                : Number(defaultAmt || 0);
            map[m.key] = {
                checked: alreadyPaid === 0,
                amount: remainingForMonth > 0 ? String(remainingForMonth) : defaultAmt
            };
        });
        setBulkSelections(map);
    };

    const handleBulkSubmit = async (e) => {
        e.preventDefault();
        if (bulkSubmitting) return;
        const entries = Object.entries(bulkSelections)
            .filter(([, v]) => v.checked && parseFloat(v.amount) > 0)
            .map(([memberKey, v]) => ({
                memberKey,
                amount: parseFloat(v.amount)
            }));

        if (entries.length === 0) {
            alert('Select at least one member with a valid amount.');
            return;
        }

        setBulkSubmitting(true);
        try {
            await api.post(`/vaults/${id}/contributions`, {
                entries,
                forMonth: bulkMonth,
                paidDate: toISTISOString(bulkPaidDate),
                type: 'contribution',
                note: `Monthly collection (${formatMonthLabel(bulkMonth)})`
            });
            setIsBulkModalOpen(false);
            fetchVault();
        } catch (err) {
            alert(err.response?.data?.msg || 'Bulk logging failed');
        } finally {
            setBulkSubmitting(false);
        }
    };

    const handleDeleteContribution = async (cid) => {
        if (!window.confirm('Delete this contribution entry?')) return;
        try {
            await api.delete(`/vaults/${id}/contributions/${cid}`);
            fetchVault();
        } catch (err) {
            alert(err.response?.data?.msg || 'Cannot delete entry');
        }
    };

    const handleAddMember = async (e) => {
        e.preventDefault();
        try {
            const payload = {};
            if (selectedContactId) payload.dummyUserId = selectedContactId;
            else if (newMemberEmail.trim()) payload.email = newMemberEmail.trim();
            else if (newGuestName.trim()) payload.guestName = newGuestName.trim();
            else {
                alert('Enter user email, select a contact, or enter a guest name');
                return;
            }
            await api.post(`/vaults/${id}/members`, payload);
            setNewMemberEmail('');
            setSelectedContactId('');
            setNewGuestName('');
            setIsAddingMember(false);
            fetchVault();
        } catch (err) {
            alert(err.response?.data?.msg || 'Failed to add member');
        }
    };

    const handleTransferAdmin = async (e) => {
        e.preventDefault();
        if (!newAdminId || transferring) return;
        setTransferring(true);
        try {
            await api.patch(`/vaults/${id}/admin`, {
                newAdminId,
                note: transferNote
            });
            setIsTransferOpen(false);
            setNewAdminId('');
            setTransferNote('');
            fetchVault();
        } catch (err) {
            alert(err.response?.data?.msg || 'Failed to transfer admin');
        } finally {
            setTransferring(false);
        }
    };

    const handleEndTrip = async () => {
        if (!activeTrip || endingTrip) return;
        if (!window.confirm(`End trip "${activeTrip.name}"? Once closed, it becomes a frozen VAULT group in Groups and leftover funds remain in the Vault.`)) {
            return;
        }
        setEndingTrip(true);
        try {
            const res = await api.post(`/vaults/${id}/trips/${activeTrip._id}/end`);
            setPostTripSummary({
                tripName: activeTrip.name,
                tripId: activeTrip._id,
                ...res.data.tripClosedSummary,
                remainingFund: res.data.vaultSummary?.remainingFund || 0,
                perMember: res.data.vaultSummary?.perMember || []
            });
            fetchVault();
        } catch (err) {
            alert(err.response?.data?.msg || 'Cannot end trip yet');
        } finally {
            setEndingTrip(false);
        }
    };

    if (loading || !vault || !summary) {
        return (
            <div className="flex justify-center items-center h-96">
                <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-indigo-600"></div>
            </div>
        );
    }

    const usedPct = summary.netCollected > 0
        ? Math.min(100, (summary.totalUsed / summary.netCollected) * 100)
        : 0;

    const eligibleNewAdmins = vault.members.filter(
        (m) => m.userId && (m.userId._id || m.userId) !== (vault.adminId?._id || vault.adminId)
    );

    return (
        <div className="space-y-6 animate-fade-in">
            {/* Header Card */}
            <div className="glass-card p-6 md:p-8 rounded-2xl relative overflow-hidden">
                <div className="absolute top-0 right-0 p-6 opacity-5 pointer-events-none">
                    <VaultIcon size={130} className="text-violet-600 dark:text-violet-400" />
                </div>

                <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-5 relative z-10">
                    <div>
                        <div className="flex flex-wrap items-center gap-2.5 mb-2">
                            <h1 className="text-2xl md:text-3xl font-bold text-gray-800 dark:text-white">{vault.name}</h1>
                            <span className="px-3 py-1 text-xs font-bold rounded-full bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 border border-amber-200/70 dark:border-amber-800/50 flex items-center gap-1">
                                <Crown size={12} />
                                Admin: {isAdmin ? `${vault.adminId?.name} (You)` : vault.adminId?.name}
                            </span>
                            {vault.supportAdminId && (
                                <span className="px-3 py-1 text-xs font-bold rounded-full bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 border border-sky-200/70 dark:border-sky-800/50 flex items-center gap-1">
                                    <ShieldCheck size={12} />
                                    Support Admin: {isSupportAdmin ? `${vault.supportAdminId?.name} (You)` : vault.supportAdminId?.name}
                                </span>
                            )}
                            {vault.monthlyTarget > 0 && (
                                <span className="px-3 py-1 text-xs font-bold rounded-full bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400">
                                    Target: ₹{vault.monthlyTarget}/mo
                                </span>
                            )}
                        </div>
                        {vault.description && (
                            <p className="text-sm text-gray-500 dark:text-gray-400 mb-3">{vault.description}</p>
                        )}
                        <div className="flex items-center gap-2 text-sm text-gray-500 dark:text-gray-400">
                            <span className="flex -space-x-2">
                                {vault.members.slice(0, 5).map((m, i) =>
                                    m.userId ? (
                                        <Avatar
                                            key={i}
                                            user={m.userId}
                                            size="w-8 h-8"
                                            className="border-2 border-white dark:border-slate-800"
                                            title={m.userId.name}
                                        />
                                    ) : (
                                        <div
                                            key={i}
                                            className="w-8 h-8 rounded-full bg-violet-100 dark:bg-violet-950/50 border-2 border-white dark:border-slate-800 flex items-center justify-center text-xs font-bold text-violet-600 dark:text-violet-300"
                                            title={m.guestName}
                                        >
                                            {(m.guestName || '?').charAt(0).toUpperCase()}
                                        </div>
                                    )
                                )}
                                {vault.members.length > 5 && (
                                    <div className="w-8 h-8 rounded-full bg-gray-100 dark:bg-slate-800 border-2 border-white dark:border-slate-800 flex items-center justify-center text-xs font-bold">
                                        +{vault.members.length - 5}
                                    </div>
                                )}
                            </span>
                            <span className="ml-1 font-medium">{vault.members.length} Vault Members</span>
                        </div>
                    </div>

                    {/* Action Buttons */}
                    <div className="flex flex-wrap gap-2.5 w-full lg:w-auto">
                        {canManage && (
                            <>
                                <button
                                    onClick={() => openBulkModal()}
                                    className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold shadow-md shadow-indigo-500/20 cursor-pointer transition-all"
                                >
                                    <CheckCircle2 size={16} />
                                    Bulk Log Month
                                </button>
                                <button
                                    onClick={() => openContribModal('contribution')}
                                    className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-slate-800 text-sm font-semibold shadow-sm cursor-pointer"
                                >
                                    <Plus size={16} />
                                    Add Fund
                                </button>
                                <button
                                    onClick={() => setIsAddingMember(!isAddingMember)}
                                    className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-slate-800 text-sm font-semibold shadow-sm cursor-pointer"
                                >
                                    <UserPlus size={16} />
                                    Member
                                </button>
                                <button
                                    onClick={openEditVaultModal}
                                    className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-slate-800 text-sm font-semibold shadow-sm cursor-pointer"
                                    title="Edit vault name, monthly target, or description"
                                >
                                    <Pencil size={15} />
                                    Edit Vault
                                </button>
                            </>
                        )}

                        {isAdmin && (
                            <>
                                <button
                                    onClick={openSupportAdminModal}
                                    className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 text-sky-700 dark:text-sky-400 hover:bg-sky-50 dark:hover:bg-sky-950/30 text-sm font-semibold shadow-sm cursor-pointer"
                                    title="Assign or change Support Admin (helps manage vault without holding money)"
                                >
                                    <UserCog size={16} />
                                    Support Admin
                                </button>
                                <button
                                    onClick={() => {
                                        if (activeTrip) {
                                            alert('Cannot transfer admin while a trip is active. Please settle and end the active trip first.');
                                            return;
                                        }
                                        setIsTransferOpen(true);
                                    }}
                                    title={activeTrip ? 'End the active trip before transferring admin' : 'Nominate a new Primary Vault Admin'}
                                    className={`flex items-center gap-1.5 px-4 py-2.5 rounded-xl border text-sm font-semibold shadow-sm cursor-pointer ${
                                        activeTrip
                                            ? 'bg-gray-100 dark:bg-slate-800 border-gray-200 dark:border-slate-700 text-gray-400 cursor-not-allowed'
                                            : 'bg-white dark:bg-slate-900 border-gray-200 dark:border-slate-800 text-amber-700 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/30'
                                    }`}
                                >
                                    <ArrowRightLeft size={16} />
                                    Change Admin
                                </button>
                            </>
                        )}

                        {activeTrip ? (
                            <Link
                                to={`/groups/${activeTrip._id}`}
                                className="flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold shadow-lg shadow-emerald-500/20"
                            >
                                <Plane size={16} />
                                Open Active Trip
                            </Link>
                        ) : canManage ? (
                            <button
                                onClick={() => setIsStartTripOpen(true)}
                                className="flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold shadow-lg shadow-emerald-500/20 cursor-pointer"
                            >
                                <Plane size={16} />
                                Start Trip
                            </button>
                        ) : null}
                    </div>
                </div>

                {/* Inline Add Member Form (Admin / Support Admin) */}
                {isAddingMember && canManage && (
                    <div className="mt-6 bg-gray-50/90 dark:bg-slate-900/60 p-5 rounded-xl border border-gray-200 dark:border-slate-800 animate-slide-up">
                        <h3 className="font-bold text-gray-800 dark:text-white mb-3 text-sm">Add Member to Vault</h3>
                        <form onSubmit={handleAddMember} className="space-y-3">
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                <div className="relative">
                                    <label className="block text-[11px] font-bold uppercase text-gray-500 mb-1">Registered User</label>
                                    <input
                                        type="text"
                                        className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-950 border border-gray-200 dark:border-slate-800 rounded-lg text-gray-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500"
                                        placeholder="Search name or email..."
                                        value={newMemberEmail}
                                        onChange={(e) => {
                                            const val = e.target.value;
                                            setNewMemberEmail(val);
                                            setSelectedContactId('');
                                            setNewGuestName('');
                                            if (val.trim()) {
                                                const lower = val.toLowerCase();
                                                setSearchResults(
                                                    allUsers.filter(
                                                        (u) =>
                                                            (u.name.toLowerCase().includes(lower) || u.email.toLowerCase().includes(lower)) &&
                                                            !vault.members.some((m) => m.userId && (m.userId._id || m.userId) === u._id)
                                                    )
                                                );
                                                setShowDropdown(true);
                                            } else {
                                                setSearchResults([]);
                                                setShowDropdown(false);
                                            }
                                        }}
                                        onBlur={() => setTimeout(() => setShowDropdown(false), 180)}
                                    />
                                    {showDropdown && searchResults.length > 0 && (
                                        <div className="absolute top-full left-0 right-0 mt-1 bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 rounded-xl shadow-xl max-h-44 overflow-y-auto z-50">
                                            {searchResults.map((u) => (
                                                <div
                                                    key={u._id}
                                                    onMouseDown={() => {
                                                        setNewMemberEmail(u.email);
                                                        setShowDropdown(false);
                                                    }}
                                                    className="px-3.5 py-2.5 hover:bg-indigo-50 dark:hover:bg-slate-800 cursor-pointer border-b border-gray-50 dark:border-slate-800 last:border-0"
                                                >
                                                    <p className="font-bold text-xs text-gray-800 dark:text-gray-200">{u.name}</p>
                                                    <p className="text-[11px] text-gray-500">{u.email}</p>
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </div>
                                <div>
                                    <label className="block text-[11px] font-bold uppercase text-gray-500 mb-1">Or Contact</label>
                                    <select
                                        className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-950 border border-gray-200 dark:border-slate-800 rounded-lg text-gray-800 dark:text-gray-200 outline-none"
                                        value={selectedContactId}
                                        onChange={(e) => {
                                            setSelectedContactId(e.target.value);
                                            setNewMemberEmail('');
                                            setNewGuestName('');
                                        }}
                                    >
                                        <option value="">Select contact...</option>
                                        {contacts
                                            .filter((c) => !vault.members.some((m) => m.dummyUserId && (m.dummyUserId._id || m.dummyUserId) === c._id))
                                            .map((c) => (
                                                <option key={c._id} value={c._id}>{c.name}</option>
                                            ))}
                                    </select>
                                </div>
                                <div>
                                    <label className="block text-[11px] font-bold uppercase text-gray-500 mb-1">Or Guest Name</label>
                                    <input
                                        type="text"
                                        className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-950 border border-gray-200 dark:border-slate-800 rounded-lg text-gray-900 dark:text-white outline-none"
                                        placeholder="e.g. Kiran"
                                        value={newGuestName}
                                        onChange={(e) => {
                                            setNewGuestName(e.target.value);
                                            setNewMemberEmail('');
                                            setSelectedContactId('');
                                        }}
                                    />
                                </div>
                            </div>
                            <div className="flex justify-end gap-2">
                                <button type="button" onClick={() => setIsAddingMember(false)} className="px-4 py-1.5 text-sm text-gray-500 hover:bg-gray-200 dark:hover:bg-slate-800 rounded-lg cursor-pointer">
                                    Cancel
                                </button>
                                <button type="submit" className="px-5 py-1.5 text-sm bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-lg cursor-pointer">
                                    Add Member
                                </button>
                            </div>
                        </form>
                    </div>
                )}
            </div>

            {/* 4 Treasury KPI Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="glass-card p-5 rounded-2xl border border-white/60 dark:border-slate-800/80">
                    <div className="flex items-center justify-between mb-2">
                        <span className="text-xs font-bold uppercase text-gray-400">Total Collected</span>
                        <div className="p-2 rounded-lg bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400">
                            <PiggyBank size={18} />
                        </div>
                    </div>
                    <p className="text-2xl font-bold text-gray-800 dark:text-white">₹{summary.netCollected.toFixed(2)}</p>
                    {summary.totalRefunded > 0 && (
                        <p className="text-[11px] text-gray-500 mt-1">
                            Gross ₹{summary.grossCollected.toFixed(0)} − ₹{summary.totalRefunded.toFixed(0)} refunded
                        </p>
                    )}
                </div>

                <div className="glass-card p-5 rounded-2xl border border-white/60 dark:border-slate-800/80">
                    <div className="flex items-center justify-between mb-2">
                        <span className="text-xs font-bold uppercase text-gray-400">Used Fund</span>
                        <div className="p-2 rounded-lg bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400">
                            <TrendingDown size={18} />
                        </div>
                    </div>
                    <p className="text-2xl font-bold text-rose-600 dark:text-rose-400">₹{summary.totalUsed.toFixed(2)}</p>
                    <p className="text-[11px] text-gray-500 mt-1">
                        {usedPct.toFixed(1)}% of net treasury utilized
                    </p>
                </div>

                <div className="glass-card p-5 rounded-2xl border border-white/60 dark:border-slate-800/80">
                    <div className="flex items-center justify-between mb-2">
                        <span className="text-xs font-bold uppercase text-gray-400">Remaining Fund</span>
                        <div className="p-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400">
                            <Wallet size={18} />
                        </div>
                    </div>
                    <p className="text-2xl font-bold text-emerald-600 dark:text-emerald-400">₹{summary.remainingFund.toFixed(2)}</p>
                    <div className="w-full h-1.5 bg-gray-100 dark:bg-slate-800 rounded-full overflow-hidden mt-2">
                        <div
                            className="h-full bg-emerald-500 rounded-full transition-all"
                            style={{ width: `${100 - usedPct}%` }}
                        />
                    </div>
                </div>

                <div className="glass-card p-5 rounded-2xl border border-amber-200/60 dark:border-amber-900/40 bg-amber-50/30 dark:bg-amber-950/10">
                    <div className="flex items-center justify-between mb-2">
                        <span className="text-xs font-bold uppercase text-amber-700 dark:text-amber-400">
                            Held by {vault.adminId?.name}
                        </span>
                        <div className="p-2 rounded-lg bg-amber-100 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400">
                            <ShieldCheck size={18} />
                        </div>
                    </div>
                    <p className="text-2xl font-bold text-amber-700 dark:text-amber-300">₹{summary.adminHeldCash.toFixed(2)}</p>
                    <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-1">
                        {Math.abs(summary.pendingAdminNet) > 0.01
                            ? summary.pendingAdminNet < 0
                                ? `Includes ₹${Math.abs(summary.pendingAdminNet).toFixed(0)} awaiting trip payout`
                                : `₹${summary.pendingAdminNet.toFixed(0)} owed back to Admin from trip`
                            : 'Matches book treasury balance'}
                    </p>
                </div>
            </div>

            {/* Live Active Trip Spotlight Banner */}
            {activeTrip && activeTripLedger && (
                <div className="glass-card p-5 rounded-2xl border-2 border-emerald-400/60 dark:border-emerald-700/60 bg-gradient-to-r from-emerald-50/60 via-white/60 to-indigo-50/60 dark:from-emerald-950/30 dark:via-slate-900/70 dark:to-indigo-950/30">
                    <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                        <div className="space-y-1">
                            <div className="flex items-center gap-2">
                                <span className="px-2.5 py-0.5 text-[11px] font-bold uppercase rounded-full bg-emerald-600 text-white flex items-center gap-1">
                                    <Plane size={11} /> Live Trip
                                </span>
                                <h2 className="text-xl font-bold text-gray-800 dark:text-white">{activeTrip.name}</h2>
                            </div>
                            <p className="text-xs text-gray-600 dark:text-gray-300 flex flex-wrap gap-3 pt-1">
                                <span>Attendees: <strong>{activeTrip.members.length}</strong></span>
                                <span>• Trip Spent: <strong>₹{activeTripLedger.totals.totalSpent.toFixed(2)}</strong></span>
                                <span>• Vault Used: <strong className="text-rose-600 dark:text-rose-400">₹{activeTripLedger.totals.totalVaultUsed.toFixed(2)}</strong></span>
                                <span>• Trip Vault Left: <strong className="text-emerald-600 dark:text-emerald-400">₹{activeTripLedger.totals.totalRemainingVault.toFixed(2)}</strong></span>
                            </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2.5">
                            <span className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 ${
                                activeTripLedger.isSettled
                                    ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                                    : 'bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300'
                            }`}>
                                {activeTripLedger.isSettled ? <CheckCircle2 size={14} /> : <Clock size={14} />}
                                {activeTripLedger.isSettled ? 'All Settled (₹0)' : 'Pending Settlements'}
                            </span>
                            <Link
                                to={`/groups/${activeTrip._id}`}
                                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold flex items-center gap-1.5 shadow-md"
                            >
                                Add Expenses & Settle <ExternalLink size={14} />
                            </Link>
                            {canManage && (
                                <button
                                    onClick={handleEndTrip}
                                    disabled={!activeTripLedger.isSettled || endingTrip}
                                    title={activeTripLedger.isSettled ? 'Close this trip and archive to Groups' : 'Settle all trip balances to ₹0 before ending the trip'}
                                    className={`px-4 py-2 rounded-xl text-sm font-bold flex items-center gap-1.5 transition-all ${
                                        activeTripLedger.isSettled
                                            ? 'bg-rose-600 hover:bg-rose-700 text-white shadow-md cursor-pointer'
                                            : 'bg-gray-200 dark:bg-slate-800 text-gray-400 cursor-not-allowed'
                                    }`}
                                >
                                    <Lock size={14} />
                                    {endingTrip ? 'Closing...' : 'End Trip'}
                                </button>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {/* Navigation Tabs */}
            <div className="flex gap-2 bg-white/70 dark:bg-slate-900/70 p-1.5 rounded-2xl border border-gray-200/70 dark:border-slate-800 w-fit">
                {[
                    { id: 'members', label: 'Members & Wallets', icon: Users },
                    { id: 'contributions', label: 'Contributions & Filters', icon: BarChart3 },
                    { id: 'trips', label: `Trips & History (${closedTrips.length + (activeTrip ? 1 : 0)})`, icon: History }
                ].map((tab) => {
                    const Icon = tab.icon;
                    const active = activeTab === tab.id;
                    return (
                        <button
                            key={tab.id}
                            onClick={() => setActiveTab(tab.id)}
                            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-all cursor-pointer ${
                                active
                                    ? 'bg-indigo-600 text-white shadow-md'
                                    : 'text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-slate-800'
                            }`}
                        >
                            <Icon size={16} />
                            {tab.label}
                        </button>
                    );
                })}
            </div>

            {/* TAB 1: MEMBERS & WALLETS */}
            {activeTab === 'members' && (
                <div className="glass-card rounded-2xl overflow-hidden border border-white/60 dark:border-slate-800/80">
                    <div className="p-5 border-b border-gray-100 dark:border-slate-800 flex flex-wrap justify-between items-center gap-2">
                        <div>
                            <h3 className="font-bold text-gray-800 dark:text-white text-lg">Individual Vault Wallets</h3>
                            <p className="text-xs text-gray-500 dark:text-gray-400">
                                Each member&apos;s balance is tracked independently — protecting dropouts and uneven contributions automatically.
                            </p>
                        </div>
                        <span className="text-xs font-semibold px-3 py-1 rounded-full bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400">
                            This Month: {formatMonthLabel(thisMonth)}
                        </span>
                    </div>

                    <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse">
                            <thead>
                                <tr className="bg-gray-50/70 dark:bg-slate-900/60 text-[11px] font-bold uppercase text-gray-500 dark:text-gray-400 border-b border-gray-100 dark:border-slate-800">
                                    <th className="py-3.5 px-5">Member</th>
                                    <th className="py-3.5 px-4 text-right">Contributed</th>
                                    <th className="py-3.5 px-4 text-right">Refunded</th>
                                    <th className="py-3.5 px-4 text-right">Used in Trips</th>
                                    <th className="py-3.5 px-4 text-right">Remaining Wallet</th>
                                    <th className="py-3.5 px-4 text-center">{formatMonthLabel(thisMonth)}</th>
                                    {canManage && <th className="py-3.5 px-5 text-right">Actions</th>}
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-100 dark:divide-slate-800/80 text-sm">
                                {perMember.map((m) => {
                                    const memberIsAdmin = m.userId && m.userId === (vault.adminId?._id || vault.adminId);
                                    const memberIsSupportAdmin = m.userId && vault.supportAdminId && m.userId === (vault.supportAdminId._id || vault.supportAdminId);
                                    const paidThisMonth = m.byMonth?.[thisMonth] || 0;
                                    const target = vault.monthlyTarget || 0;
                                    let monthBadge = null;
                                    if (target > 0) {
                                        if (paidThisMonth >= target) {
                                            monthBadge = <span className="px-2.5 py-0.5 text-xs font-bold rounded-full bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400">Paid (₹{paidThisMonth})</span>;
                                        } else if (paidThisMonth > 0) {
                                            monthBadge = <span className="px-2.5 py-0.5 text-xs font-bold rounded-full bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400">Partial (₹{paidThisMonth})</span>;
                                        } else {
                                            monthBadge = <span className="px-2.5 py-0.5 text-xs font-bold rounded-full bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400">Pending</span>;
                                        }
                                    } else {
                                        monthBadge = paidThisMonth > 0
                                            ? <span className="px-2.5 py-0.5 text-xs font-bold rounded-full bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400">₹{paidThisMonth}</span>
                                            : <span className="text-xs text-gray-400">—</span>;
                                    }

                                    return (
                                        <tr key={m.key} className="hover:bg-gray-50/50 dark:hover:bg-slate-800/30 transition-colors">
                                            <td className="py-3.5 px-5">
                                                <div className="flex items-center gap-3">
                                                    <div className="w-9 h-9 rounded-full bg-gradient-to-br from-violet-500 to-indigo-600 text-white font-bold flex items-center justify-center text-sm">
                                                        {m.name.charAt(0).toUpperCase()}
                                                    </div>
                                                    <div>
                                                        <div className="flex items-center gap-1.5">
                                                            <span className="font-bold text-gray-800 dark:text-white">
                                                                {m.userId === user?.id ? `${m.name} (You)` : m.name}
                                                            </span>
                                                            {memberIsAdmin && (
                                                                <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-400 flex items-center gap-0.5">
                                                                    <Crown size={10} /> Admin
                                                                </span>
                                                            )}
                                                            {memberIsSupportAdmin && (
                                                                <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-sky-100 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 flex items-center gap-0.5">
                                                                    <ShieldCheck size={10} /> Support
                                                                </span>
                                                            )}
                                                        </div>
                                                        {!m.userId && (
                                                            <span className="text-[11px] text-gray-400">Contact / Guest</span>
                                                        )}
                                                    </div>
                                                </div>
                                            </td>
                                            <td className="py-3.5 px-4 text-right font-semibold text-gray-800 dark:text-gray-200">
                                                ₹{(m.contributed + m.adjustments).toFixed(2)}
                                            </td>
                                            <td className="py-3.5 px-4 text-right text-amber-600 dark:text-amber-400 font-medium">
                                                {m.refunded > 0 ? `-₹${m.refunded.toFixed(2)}` : '—'}
                                            </td>
                                            <td className="py-3.5 px-4 text-right text-rose-600 dark:text-rose-400 font-medium">
                                                {m.totalUsed > 0 ? `-₹${m.totalUsed.toFixed(2)}` : '₹0.00'}
                                            </td>
                                            <td className="py-3.5 px-4 text-right font-bold text-emerald-600 dark:text-emerald-400">
                                                ₹{m.remainingBalance.toFixed(2)}
                                            </td>
                                            <td className="py-3.5 px-4 text-center">{monthBadge}</td>
                                            {canManage && (
                                                <td className="py-3.5 px-5 text-right">
                                                    <div className="flex justify-end gap-1.5">
                                                        <button
                                                            onClick={() => openContribModal('contribution', m.key)}
                                                            className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-100 cursor-pointer"
                                                        >
                                                            + Collect
                                                        </button>
                                                        {m.remainingBalance > 0.01 && (
                                                            <button
                                                                onClick={() => openContribModal('refund', m.key)}
                                                                className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 hover:bg-amber-100 cursor-pointer"
                                                                title="Refund remaining balance (e.g. dropout)"
                                                            >
                                                                Refund
                                                            </button>
                                                        )}
                                                    </div>
                                                </td>
                                            )}
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}

            {/* TAB 2: CONTRIBUTIONS, MATRIX, CHART & FILTERS */}
            {activeTab === 'contributions' && (
                <div className="space-y-6">
                    {/* Chart + Monthly Collection Matrix */}
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                        {/* Month-wise Collection Bar Chart */}
                        <div className="glass-card p-5 rounded-2xl border border-white/60 dark:border-slate-800/80">
                            <h3 className="font-bold text-gray-800 dark:text-white mb-4 flex items-center gap-2">
                                <BarChart3 size={18} className="text-indigo-500" />
                                Month-wise Collection
                            </h3>
                            {chartData.length > 0 ? (
                                <div className="h-64">
                                    <ResponsiveContainer width="100%" height="100%">
                                        <BarChart data={chartData}>
                                            <CartesianGrid strokeDasharray="3 3" stroke={isDark ? '#1e293b' : '#e2e8f0'} />
                                            <XAxis dataKey="month" stroke={isDark ? '#94a3b8' : '#64748b'} fontSize={12} />
                                            <YAxis stroke={isDark ? '#94a3b8' : '#64748b'} fontSize={12} />
                                            <Tooltip
                                                contentStyle={{
                                                    backgroundColor: isDark ? '#0f172a' : '#ffffff',
                                                    borderColor: isDark ? '#1e293b' : '#e2e8f0',
                                                    borderRadius: '12px'
                                                }}
                                            />
                                            <Legend />
                                            <Bar dataKey="Collected" fill="#6366f1" radius={[6, 6, 0, 0]} />
                                            <Bar dataKey="Refunded" fill="#f59e0b" radius={[6, 6, 0, 0]} />
                                        </BarChart>
                                    </ResponsiveContainer>
                                </div>
                            ) : (
                                <div className="h-64 flex items-center justify-center text-sm text-gray-400">
                                    No contributions recorded yet
                                </div>
                            )}
                        </div>

                        {/* Monthly Collection Matrix */}
                        <div className="glass-card p-5 rounded-2xl border border-white/60 dark:border-slate-800/80 overflow-x-auto">
                            <h3 className="font-bold text-gray-800 dark:text-white mb-4">
                                Monthly Collection Matrix
                            </h3>
                            <table className="w-full text-left text-xs border-collapse">
                                <thead>
                                    <tr className="border-b border-gray-100 dark:border-slate-800 text-gray-500">
                                        <th className="py-2 pr-3 font-bold">Member</th>
                                        {matrixMonths.map((ym) => (
                                            <th key={ym} className="py-2 px-2 text-center font-bold whitespace-nowrap">
                                                {formatMonthLabel(ym)}
                                            </th>
                                        ))}
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-100 dark:divide-slate-800/70">
                                    {perMember.map((m) => (
                                        <tr key={m.key}>
                                            <td className="py-2.5 pr-3 font-semibold text-gray-800 dark:text-gray-200 whitespace-nowrap">
                                                {m.name}
                                            </td>
                                            {matrixMonths.map((ym) => {
                                                const paid = m.byMonth?.[ym] || 0;
                                                const target = vault.monthlyTarget || 0;
                                                const isFull = target > 0 ? paid >= target : paid > 0;
                                                const isPartial = target > 0 && paid > 0 && paid < target;
                                                return (
                                                    <td key={ym} className="py-2.5 px-2 text-center">
                                                        {isFull ? (
                                                            <span className="inline-block px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 font-bold">
                                                                ₹{paid}
                                                            </span>
                                                        ) : isPartial ? (
                                                            <span className="inline-block px-2 py-0.5 rounded-md bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 font-bold">
                                                                ₹{paid}
                                                            </span>
                                                        ) : (
                                                            <span className="inline-block px-2 py-0.5 rounded-md bg-gray-100 dark:bg-slate-800 text-gray-400">
                                                                —
                                                            </span>
                                                        )}
                                                    </td>
                                                );
                                            })}
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </div>

                    {/* Filterable Contribution Log */}
                    <div className="glass-card p-5 rounded-2xl border border-white/60 dark:border-slate-800/80 space-y-4">
                        <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-3">
                            <div className="flex items-center gap-2.5 flex-wrap">
                                <h3 className="font-bold text-gray-800 dark:text-white flex items-center gap-2">
                                    <Filter size={16} className="text-indigo-500" />
                                    Contribution Ledger
                                </h3>
                                <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400">
                                    Filtered Net: ₹{filteredTotals.net.toFixed(2)} ({filteredContributions.length} entries)
                                </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                                <input
                                    type="month"
                                    value={filterMonth}
                                    onChange={(e) => {
                                        setFilterMonth(e.target.value);
                                        setFilterStartMonth('');
                                        setFilterEndMonth('');
                                    }}
                                    title="Filter exact month"
                                    className="text-xs px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 text-gray-700 dark:text-gray-200"
                                />
                                <select
                                    value={filterMemberKey}
                                    onChange={(e) => setFilterMemberKey(e.target.value)}
                                    className="text-xs px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 text-gray-700 dark:text-gray-200"
                                >
                                    <option value="">All Members</option>
                                    {perMember.map((m) => (
                                        <option key={m.key} value={m.key}>{m.name}</option>
                                    ))}
                                </select>
                                <select
                                    value={filterType}
                                    onChange={(e) => setFilterType(e.target.value)}
                                    className="text-xs px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 text-gray-700 dark:text-gray-200"
                                >
                                    <option value="">All Types</option>
                                    <option value="contribution">Contributions</option>
                                    <option value="refund">Refunds</option>
                                    <option value="adjustment">Adjustments</option>
                                </select>
                                {(filterMonth || filterStartMonth || filterEndMonth || filterMemberKey || filterType) && (
                                    <button
                                        onClick={() => {
                                            setFilterMonth('');
                                            setFilterStartMonth('');
                                            setFilterEndMonth('');
                                            setFilterMemberKey('');
                                            setFilterType('');
                                        }}
                                        className="flex items-center gap-1 text-xs px-2.5 py-1.5 rounded-lg bg-gray-100 dark:bg-slate-800 text-gray-600 dark:text-gray-300 hover:bg-gray-200 cursor-pointer"
                                    >
                                        <RotateCcw size={12} /> Reset
                                    </button>
                                )}
                            </div>
                        </div>

                        <div className="space-y-2.5">
                            {filteredContributions.map((c) => {
                                const memberName = c.memberUserId?.name || c.memberDummyId?.name || c.memberGuestName || 'Unknown';
                                const isRefund = c.type === 'refund';
                                return (
                                    <div
                                        key={c._id}
                                        className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-4 rounded-xl bg-gray-50/70 dark:bg-slate-900/50 border border-gray-100 dark:border-slate-800/80"
                                    >
                                        <div className="flex items-center gap-3">
                                            <div className={`w-10 h-10 rounded-full flex items-center justify-center font-bold text-sm ${
                                                isRefund
                                                    ? 'bg-amber-100 dark:bg-amber-950/50 text-amber-700 dark:text-amber-400'
                                                    : 'bg-emerald-100 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400'
                                            }`}>
                                                {memberName.charAt(0).toUpperCase()}
                                            </div>
                                            <div>
                                                <div className="flex items-center gap-2 flex-wrap">
                                                    <span className="font-bold text-gray-800 dark:text-white">{memberName}</span>
                                                    <span className="px-2 py-0.5 text-[11px] font-bold rounded-full bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400">
                                                        {formatMonthLabel(c.forMonth)}
                                                    </span>
                                                    <span className={`px-2 py-0.5 text-[10px] font-bold uppercase rounded-full ${
                                                        isRefund
                                                            ? 'bg-amber-100 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300'
                                                            : 'bg-emerald-100 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                                                    }`}>
                                                        {c.type}
                                                    </span>
                                                </div>
                                                <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                                                    Logged by <strong>{c.recordedBy?.name || 'Admin'}</strong> on{' '}
                                                    {c.paidDate ? formatISTFullDate(c.paidDate) : ''}
                                                    {c.note ? ` • ${c.note}` : ''}
                                                </p>
                                                {c.updatedBy?.name && c.lastUpdatedAt && (
                                                    <p className="text-[10px] text-gray-400 dark:text-gray-500 mt-0.5">
                                                        Edited by {c.updatedBy.name} · {formatISTDateTime(c.lastUpdatedAt)}
                                                    </p>
                                                )}
                                            </div>
                                        </div>

                                        <div className="flex items-center gap-2 sm:gap-3 self-end sm:self-center">
                                            <span className={`text-lg font-bold ${
                                                isRefund ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'
                                            }`}>
                                                {isRefund ? '-' : '+'}₹{c.amount.toFixed(2)}
                                            </span>
                                            {canManage && (
                                                <button
                                                    onClick={() => openEditContribModal(c)}
                                                    className="p-1.5 rounded-lg text-indigo-500 hover:text-indigo-700 bg-indigo-50/70 dark:bg-indigo-950/40 hover:bg-indigo-100 dark:hover:bg-indigo-950/80 cursor-pointer"
                                                    title="Edit entry"
                                                >
                                                    <Pencil size={15} />
                                                </button>
                                            )}
                                            {canManage && !activeTrip && (
                                                <button
                                                    onClick={() => handleDeleteContribution(c._id)}
                                                    className="p-1.5 rounded-lg text-gray-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                                                    title="Delete entry"
                                                >
                                                    <Trash2 size={15} />
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                );
                            })}

                            {filteredContributions.length === 0 && (
                                <div className="py-10 text-center text-sm text-gray-400 border border-dashed border-gray-200 dark:border-slate-800 rounded-xl">
                                    No matching contribution entries found.
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {/* TAB 3: TRIPS & ADMIN HANDOVER HISTORY */}
            {activeTab === 'trips' && (
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                    <div className="lg:col-span-2 space-y-4">
                        <h3 className="font-bold text-gray-800 dark:text-white text-lg">Vault Trips</h3>
                        {activeTrip && (
                            <Link
                                to={`/groups/${activeTrip._id}`}
                                className="block glass-card p-5 rounded-2xl border-2 border-emerald-400/50 hover:shadow-md transition-all"
                            >
                                <div className="flex justify-between items-center">
                                    <div>
                                        <span className="text-[11px] font-bold uppercase text-emerald-600 dark:text-emerald-400">Active Trip</span>
                                        <h4 className="text-lg font-bold text-gray-800 dark:text-white">{activeTrip.name}</h4>
                                        <p className="text-xs text-gray-500 mt-1">{activeTrip.members.length} attendees</p>
                                    </div>
                                    <span className="text-indigo-600 dark:text-indigo-400 font-bold text-sm flex items-center gap-1">
                                        Open <ExternalLink size={15} />
                                    </span>
                                </div>
                            </Link>
                        )}

                        {closedTrips.map((trip) => (
                            <Link
                                key={trip._id}
                                to={`/groups/${trip._id}`}
                                className="block glass-card p-5 rounded-2xl border border-white/60 dark:border-slate-800/80 hover:shadow-md transition-all"
                            >
                                <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
                                    <div>
                                        <div className="flex items-center gap-2 mb-1">
                                            <span className="px-2 py-0.5 text-[10px] font-bold uppercase rounded-full bg-violet-100 dark:bg-violet-950/50 text-violet-700 dark:text-violet-300">
                                                VAULT • CLOSED
                                            </span>
                                            <span className="text-xs text-gray-400">
                                                {trip.tripClosedSummary?.closedAt
                                                    ? format(new Date(trip.tripClosedSummary.closedAt), 'dd MMM yyyy')
                                                    : ''}
                                            </span>
                                        </div>
                                        <h4 className="text-lg font-bold text-gray-800 dark:text-white">{trip.name}</h4>
                                        <p className="text-xs text-gray-500 mt-1">
                                            {trip.members.length} members • Total Spent: <strong>₹{(trip.tripClosedSummary?.totalSpent || 0).toFixed(2)}</strong> • Funded by Vault: <strong className="text-emerald-600 dark:text-emerald-400">₹{(trip.tripClosedSummary?.totalTreasuryUsed || 0).toFixed(2)}</strong>
                                        </p>
                                    </div>
                                    <span className="text-indigo-600 dark:text-indigo-400 font-bold text-xs flex items-center gap-1">
                                        View Archive <ExternalLink size={14} />
                                    </span>
                                </div>
                            </Link>
                        ))}

                        {!activeTrip && closedTrips.length === 0 && (
                            <div className="glass-card p-10 rounded-2xl text-center text-gray-400 text-sm">
                                No trips started from this Vault yet.
                            </div>
                        )}
                    </div>

                    {/* Admin Handover History */}
                    <div className="space-y-4">
                        <h3 className="font-bold text-gray-800 dark:text-white text-lg">Admin Custody Trail</h3>
                        <div className="glass-card p-5 rounded-2xl border border-white/60 dark:border-slate-800/80 space-y-3">
                            {(vault.adminHistory || []).length === 0 ? (
                                <p className="text-xs text-gray-500 dark:text-gray-400">
                                    No admin handovers yet. <strong>{vault.adminId?.name}</strong> has been Admin since creation.
                                </p>
                            ) : (
                                [...vault.adminHistory].reverse().map((h, i) => (
                                    <div key={i} className="p-3 rounded-xl bg-gray-50 dark:bg-slate-900/60 border border-gray-100 dark:border-slate-800 text-xs">
                                        <p className="font-bold text-gray-800 dark:text-white">
                                            {h.fromAdminId?.name || 'Former Admin'} → {h.toAdminId?.name || 'New Admin'}
                                        </p>
                                        <p className="text-amber-700 dark:text-amber-400 font-semibold mt-0.5">
                                            Handed over: ₹{(h.handedOverAmount || 0).toFixed(2)}
                                        </p>
                                        <p className="text-gray-400 mt-0.5">
                                            {h.transferredAt ? format(new Date(h.transferredAt), 'dd MMM yyyy, hh:mm a') : ''}
                                            {h.note ? ` • ${h.note}` : ''}
                                        </p>
                                    </div>
                                ))
                            )}
                        </div>
                    </div>
                </div>
            )}

            {/* MODAL: Single Contribution / Refund / Edit */}
            {contribModal.open && (
                <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4 animate-fade-in">
                    <div className="bg-white dark:bg-slate-900 rounded-2xl w-full max-w-md p-6 shadow-2xl border border-gray-100 dark:border-slate-800">
                        <div className="flex justify-between items-center mb-5">
                            <h2 className="text-xl font-bold text-gray-800 dark:text-white">
                                {contribModal.editingId
                                    ? 'Edit Contribution Entry'
                                    : (cType === 'refund' ? 'Refund Vault Member' : 'Record Fund Contribution')}
                            </h2>
                            <button
                                onClick={() => setContribModal({ open: false, type: 'contribution', prefillMemberKey: '', editingId: null })}
                                className="p-1.5 hover:bg-gray-100 dark:hover:bg-slate-800 rounded-full text-gray-500 cursor-pointer"
                            >
                                <X size={20} />
                            </button>
                        </div>
                        <form onSubmit={handleSaveContribution} className="space-y-4">
                            {contribModal.editingId && (
                                <div>
                                    <label className="block text-xs font-bold uppercase text-gray-500 mb-1">Entry Type</label>
                                    <select
                                        value={cType}
                                        onChange={(e) => setCType(e.target.value)}
                                        className="w-full px-3.5 py-2.5 bg-gray-50 dark:bg-slate-950 border border-gray-200 dark:border-slate-800 rounded-xl text-gray-900 dark:text-white outline-none"
                                    >
                                        <option value="contribution">Contribution</option>
                                        <option value="refund">Refund</option>
                                        <option value="adjustment">Adjustment</option>
                                    </select>
                                </div>
                            )}
                            <div>
                                <label className="block text-xs font-bold uppercase text-gray-500 mb-1">Member</label>
                                <select
                                    required
                                    value={cMemberKey}
                                    onChange={(e) => setCMemberKey(e.target.value)}
                                    className="w-full px-3.5 py-2.5 bg-gray-50 dark:bg-slate-950 border border-gray-200 dark:border-slate-800 rounded-xl text-gray-900 dark:text-white outline-none"
                                >
                                    {perMember.map((m) => (
                                        <option key={m.key} value={m.key}>
                                            {m.name} (Wallet: ₹{m.remainingBalance.toFixed(0)})
                                        </option>
                                    ))}
                                </select>
                            </div>
                            <div className="grid grid-cols-2 gap-3">
                                <div>
                                    <label className="block text-xs font-bold uppercase text-gray-500 mb-1">Amount (₹)</label>
                                    <input
                                        type="number"
                                        required
                                        min="0.01"
                                        step="0.01"
                                        value={cAmount}
                                        onChange={(e) => setCAmount(e.target.value)}
                                        className="w-full px-3.5 py-2.5 bg-gray-50 dark:bg-slate-950 border border-gray-200 dark:border-slate-800 rounded-xl font-bold text-gray-900 dark:text-white outline-none"
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs font-bold uppercase text-gray-500 mb-1">For Month</label>
                                    <input
                                        type="month"
                                        required
                                        value={cMonth}
                                        onChange={(e) => setCMonth(e.target.value)}
                                        className="w-full px-3.5 py-2.5 bg-gray-50 dark:bg-slate-950 border border-gray-200 dark:border-slate-800 rounded-xl text-gray-900 dark:text-white outline-none"
                                    />
                                </div>
                            </div>
                            <div>
                                <label className="block text-xs font-bold uppercase text-gray-500 mb-1">Paid Date (IST)</label>
                                <input
                                    type="date"
                                    required
                                    value={cPaidDate}
                                    onChange={(e) => setCPaidDate(e.target.value)}
                                    className="w-full px-3.5 py-2.5 bg-gray-50 dark:bg-slate-950 border border-gray-200 dark:border-slate-800 rounded-xl text-gray-900 dark:text-white outline-none"
                                />
                            </div>
                            <div>
                                <label className="block text-xs font-bold uppercase text-gray-500 mb-1">Note (Optional)</label>
                                <input
                                    type="text"
                                    value={cNote}
                                    onChange={(e) => setCNote(e.target.value)}
                                    placeholder="e.g. Paid via UPI"
                                    className="w-full px-3.5 py-2.5 bg-gray-50 dark:bg-slate-950 border border-gray-200 dark:border-slate-800 rounded-xl text-gray-900 dark:text-white outline-none"
                                />
                            </div>
                            <button
                                type="submit"
                                disabled={cSubmitting}
                                className={`w-full py-3 rounded-xl font-bold text-white shadow-lg cursor-pointer disabled:opacity-50 ${
                                    cType === 'refund'
                                        ? 'bg-amber-600 hover:bg-amber-700'
                                        : 'bg-indigo-600 hover:bg-indigo-700'
                                }`}
                            >
                                {cSubmitting
                                    ? 'Saving...'
                                    : contribModal.editingId
                                        ? 'Update Entry'
                                        : (cType === 'refund' ? 'Confirm Refund' : 'Save Contribution')}
                            </button>
                        </form>
                    </div>
                </div>
            )}

            {/* MODAL: Bulk Monthly Logging ("Mark Month Paid") */}
            {isBulkModalOpen && (
                <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4 animate-fade-in">
                    <div className="bg-white dark:bg-slate-900 rounded-2xl w-full max-w-lg p-6 shadow-2xl max-h-[90vh] overflow-y-auto border border-gray-100 dark:border-slate-800">
                        <div className="flex justify-between items-center mb-4">
                            <div>
                                <h2 className="text-xl font-bold text-gray-800 dark:text-white">Bulk Log Monthly Collection</h2>
                                <p className="text-xs text-gray-500">Tick everyone who paid for the selected month and save in one click</p>
                            </div>
                            <button onClick={() => setIsBulkModalOpen(false)} className="p-1.5 hover:bg-gray-100 dark:hover:bg-slate-800 rounded-full text-gray-500 cursor-pointer">
                                <X size={20} />
                            </button>
                        </div>

                        <form onSubmit={handleBulkSubmit} className="space-y-4">
                            <div className="grid grid-cols-2 gap-3">
                                <div>
                                    <label className="block text-xs font-bold uppercase text-gray-500 mb-1">Collection Month</label>
                                    <input
                                        type="month"
                                        value={bulkMonth}
                                        onChange={(e) => handleBulkMonthChange(e.target.value)}
                                        className="w-full px-3.5 py-2 bg-gray-50 dark:bg-slate-950 border border-gray-200 dark:border-slate-800 rounded-xl text-gray-900 dark:text-white"
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs font-bold uppercase text-gray-500 mb-1">Paid Date</label>
                                    <input
                                        type="date"
                                        value={bulkPaidDate}
                                        onChange={(e) => setBulkPaidDate(e.target.value)}
                                        className="w-full px-3.5 py-2 bg-gray-50 dark:bg-slate-950 border border-gray-200 dark:border-slate-800 rounded-xl text-gray-900 dark:text-white"
                                    />
                                </div>
                            </div>

                            <div className="space-y-2 max-h-64 overflow-y-auto p-3 rounded-xl bg-gray-50 dark:bg-slate-950 border border-gray-200 dark:border-slate-800">
                                {perMember.map((m) => {
                                    const state = bulkSelections[m.key] || { checked: false, amount: '' };
                                    const alreadyPaid = m.byMonth?.[bulkMonth] || 0;
                                    return (
                                        <div
                                            key={m.key}
                                            className={`flex items-center justify-between gap-3 p-2.5 rounded-lg border ${
                                                state.checked
                                                    ? 'bg-indigo-50 dark:bg-indigo-950/30 border-indigo-200 dark:border-indigo-900/50'
                                                    : 'bg-white dark:bg-slate-900 border-transparent'
                                            }`}
                                        >
                                            <div
                                                className="flex items-center gap-2.5 flex-1 cursor-pointer"
                                                onClick={() =>
                                                    setBulkSelections((prev) => ({
                                                        ...prev,
                                                        [m.key]: { ...state, checked: !state.checked }
                                                    }))
                                                }
                                            >
                                                <div className={`w-5 h-5 rounded-md border flex items-center justify-center ${
                                                    state.checked ? 'bg-indigo-600 border-indigo-600 text-white' : 'border-gray-300 dark:border-slate-700'
                                                }`}>
                                                    {state.checked && <Check size={12} />}
                                                </div>
                                                <div>
                                                    <p className="text-sm font-semibold text-gray-800 dark:text-white">{m.name}</p>
                                                    {alreadyPaid > 0 && (
                                                        <p className="text-[10px] text-emerald-600 dark:text-emerald-400">
                                                            Already logged ₹{alreadyPaid} this month
                                                        </p>
                                                    )}
                                                </div>
                                            </div>
                                            <div className="relative w-28">
                                                <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-gray-400 font-bold">₹</span>
                                                <input
                                                    type="number"
                                                    min="0"
                                                    step="0.01"
                                                    disabled={!state.checked}
                                                    value={state.amount}
                                                    onChange={(e) =>
                                                        setBulkSelections((prev) => ({
                                                            ...prev,
                                                            [m.key]: { ...state, amount: e.target.value }
                                                        }))
                                                    }
                                                    className="w-full pl-6 pr-2 py-1.5 text-sm font-bold rounded-lg bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-700 text-gray-800 dark:text-white disabled:opacity-40"
                                                />
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>

                            <div className="flex justify-end gap-3 pt-2">
                                <button type="button" onClick={() => setIsBulkModalOpen(false)} className="px-5 py-2.5 rounded-xl bg-gray-100 dark:bg-slate-800 text-gray-700 dark:text-gray-300 font-medium cursor-pointer">
                                    Cancel
                                </button>
                                <button type="submit" disabled={bulkSubmitting} className="px-6 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold shadow-lg cursor-pointer disabled:opacity-50">
                                    {bulkSubmitting ? 'Logging...' : 'Log Selected Contributions'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* MODAL: Transfer Admin */}
            {isTransferOpen && (
                <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4 animate-fade-in">
                    <div className="bg-white dark:bg-slate-900 rounded-2xl w-full max-w-md p-6 shadow-2xl border border-gray-100 dark:border-slate-800">
                        <div className="flex justify-between items-center mb-4">
                            <h2 className="text-xl font-bold text-gray-800 dark:text-white flex items-center gap-2">
                                <Crown size={20} className="text-amber-500" />
                                Nominate New Vault Admin
                            </h2>
                            <button onClick={() => setIsTransferOpen(false)} className="p-1.5 hover:bg-gray-100 dark:hover:bg-slate-800 rounded-full text-gray-500 cursor-pointer">
                                <X size={20} />
                            </button>
                        </div>

                        <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-900/50 text-xs text-amber-800 dark:text-amber-300 mb-4 space-y-1">
                            <p>
                                Treasury Handover Amount: <strong>₹{summary.remainingFund.toFixed(2)}</strong>. Make sure to physically/bank transfer this remaining balance to the new Admin; it will be recorded in the Admin Custody Trail.
                            </p>
                            <p className="text-sky-700 dark:text-sky-300 font-semibold">
                                You will automatically become the Support Admin so you can still manage entries on their behalf (unless the new Admin assigns a different Support Admin).
                            </p>
                        </div>

                        {eligibleNewAdmins.length === 0 ? (
                            <p className="text-sm text-gray-500 py-4">
                                Add at least one other registered Moai user to this Vault before transferring Admin role.
                            </p>
                        ) : (
                            <form onSubmit={handleTransferAdmin} className="space-y-4">
                                <div>
                                    <label className="block text-xs font-bold uppercase text-gray-500 mb-1">Select New Admin</label>
                                    <select
                                        required
                                        value={newAdminId}
                                        onChange={(e) => setNewAdminId(e.target.value)}
                                        className="w-full px-3.5 py-2.5 bg-gray-50 dark:bg-slate-950 border border-gray-200 dark:border-slate-800 rounded-xl text-gray-900 dark:text-white"
                                    >
                                        <option value="">Choose a vault member...</option>
                                        {eligibleNewAdmins.map((m) => (
                                            <option key={m.userId._id} value={m.userId._id}>
                                                {m.userId.name} ({m.userId.email})
                                            </option>
                                        ))}
                                    </select>
                                </div>
                                <div>
                                    <label className="block text-xs font-bold uppercase text-gray-500 mb-1">Handover Note (Optional)</label>
                                    <input
                                        type="text"
                                        value={transferNote}
                                        onChange={(e) => setTransferNote(e.target.value)}
                                        placeholder="e.g. Transferred via UPI"
                                        className="w-full px-3.5 py-2.5 bg-gray-50 dark:bg-slate-950 border border-gray-200 dark:border-slate-800 rounded-xl text-gray-900 dark:text-white"
                                    />
                                </div>
                                <button
                                    type="submit"
                                    disabled={transferring}
                                    className="w-full py-3 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold shadow-lg cursor-pointer disabled:opacity-50"
                                >
                                    {transferring ? 'Transferring...' : 'Confirm Admin Handover'}
                                </button>
                            </form>
                        )}
                    </div>
                </div>
            )}

            {/* MODAL: Edit Vault Settings */}
            {isEditVaultOpen && (
                <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4 animate-fade-in">
                    <div className="bg-white dark:bg-slate-900 rounded-2xl w-full max-w-md p-6 shadow-2xl border border-gray-100 dark:border-slate-800">
                        <div className="flex justify-between items-center mb-4">
                            <h2 className="text-xl font-bold text-gray-800 dark:text-white flex items-center gap-2">
                                <Pencil size={18} className="text-indigo-500" />
                                Edit Vault Settings
                            </h2>
                            <button onClick={() => setIsEditVaultOpen(false)} className="p-1.5 hover:bg-gray-100 dark:hover:bg-slate-800 rounded-full text-gray-500 cursor-pointer">
                                <X size={20} />
                            </button>
                        </div>
                        <form onSubmit={handleSaveVaultSettings} className="space-y-4">
                            <div>
                                <label className="block text-xs font-bold uppercase text-gray-500 mb-1">Vault Name *</label>
                                <input
                                    type="text"
                                    required
                                    value={editVaultName}
                                    onChange={(e) => setEditVaultName(e.target.value)}
                                    className="w-full px-3.5 py-2.5 bg-gray-50 dark:bg-slate-950 border border-gray-200 dark:border-slate-800 rounded-xl text-gray-900 dark:text-white outline-none"
                                />
                            </div>
                            <div>
                                <label className="block text-xs font-bold uppercase text-gray-500 mb-1">Monthly Target / Member (₹)</label>
                                <input
                                    type="number"
                                    min="0"
                                    step="1"
                                    value={editVaultTarget}
                                    onChange={(e) => setEditVaultTarget(e.target.value)}
                                    placeholder="0"
                                    className="w-full px-3.5 py-2.5 bg-gray-50 dark:bg-slate-950 border border-gray-200 dark:border-slate-800 rounded-xl text-gray-900 dark:text-white outline-none"
                                />
                            </div>
                            <div>
                                <label className="block text-xs font-bold uppercase text-gray-500 mb-1">Description</label>
                                <input
                                    type="text"
                                    value={editVaultDesc}
                                    onChange={(e) => setEditVaultDesc(e.target.value)}
                                    placeholder="Optional description..."
                                    className="w-full px-3.5 py-2.5 bg-gray-50 dark:bg-slate-950 border border-gray-200 dark:border-slate-800 rounded-xl text-gray-900 dark:text-white outline-none"
                                />
                            </div>
                            <button
                                type="submit"
                                disabled={savingVault}
                                className="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold shadow-lg cursor-pointer disabled:opacity-50"
                            >
                                {savingVault ? 'Saving...' : 'Save Changes'}
                            </button>
                        </form>
                    </div>
                </div>
            )}

            {/* MODAL: Assign / Change Support Admin (Primary Admin only) */}
            {isSupportAdminModalOpen && (
                <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4 animate-fade-in">
                    <div className="bg-white dark:bg-slate-900 rounded-2xl w-full max-w-md p-6 shadow-2xl border border-gray-100 dark:border-slate-800">
                        <div className="flex justify-between items-center mb-4">
                            <h2 className="text-xl font-bold text-gray-800 dark:text-white flex items-center gap-2">
                                <UserCog size={20} className="text-sky-500" />
                                Manage Support Admin
                            </h2>
                            <button onClick={() => setIsSupportAdminModalOpen(false)} className="p-1.5 hover:bg-gray-100 dark:hover:bg-slate-800 rounded-full text-gray-500 cursor-pointer">
                                <X size={20} />
                            </button>
                        </div>

                        <div className="p-3.5 rounded-xl bg-sky-50 dark:bg-sky-950/30 border border-sky-200/70 dark:border-sky-900/50 text-xs text-sky-800 dark:text-sky-300 mb-4">
                            A <strong>Support Admin</strong> does <strong>not</strong> hold treasury cash, but can add/edit/delete contributions, add members, edit vault settings, and start/end trips on your behalf. Only you (Primary Admin) can transfer custody or change the Support Admin.
                        </div>

                        <form onSubmit={handleSaveSupportAdmin} className="space-y-4">
                            <div>
                                <label className="block text-xs font-bold uppercase text-gray-500 mb-1">Support Admin</label>
                                <select
                                    value={selectedSupportAdminId}
                                    onChange={(e) => setSelectedSupportAdminId(e.target.value)}
                                    className="w-full px-3.5 py-2.5 bg-gray-50 dark:bg-slate-950 border border-gray-200 dark:border-slate-800 rounded-xl text-gray-900 dark:text-white outline-none"
                                >
                                    <option value="">None (No Support Admin)</option>
                                    {eligibleNewAdmins.map((m) => (
                                        <option key={m.userId._id} value={m.userId._id}>
                                            {m.userId.name} ({m.userId.email})
                                        </option>
                                    ))}
                                </select>
                            </div>
                            <button
                                type="submit"
                                disabled={savingSupportAdmin}
                                className="w-full py-3 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-bold shadow-lg cursor-pointer disabled:opacity-50"
                            >
                                {savingSupportAdmin ? 'Updating...' : 'Save Support Admin'}
                            </button>
                        </form>
                    </div>
                </div>
            )}

            {/* MODAL: Start Trip */}
            <StartTripModal
                isOpen={isStartTripOpen}
                onClose={() => setIsStartTripOpen(false)}
                vault={vault}
                summary={summary}
                onTripStarted={(trip) => {
                    fetchVault();
                    if (trip?._id) navigate(`/groups/${trip._id}`);
                }}
            />

            {/* MODAL: Post-Trip Summary Card */}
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
                                to={`/groups/${postTripSummary.tripId}`}
                                className="flex-1 py-2.5 text-center rounded-xl bg-gray-100 dark:bg-slate-800 text-gray-700 dark:text-gray-200 font-semibold text-sm"
                            >
                                View Closed Group
                            </Link>
                            <button
                                onClick={() => setPostTripSummary(null)}
                                className="flex-1 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-sm cursor-pointer"
                            >
                                Done
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default VaultDetail;

