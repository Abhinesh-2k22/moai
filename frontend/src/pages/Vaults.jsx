import React, { useState, useEffect, useContext } from 'react';
import { Link } from 'react-router-dom';
import api from '../api/axios';
import { AuthContext } from '../context/AuthContext';
import { Plus, Vault as VaultIcon, ArrowRight, Crown, Plane, Users, ShieldCheck, Wallet } from 'lucide-react';

const Vaults = () => {
    const { user } = useContext(AuthContext);
    const [vaults, setVaults] = useState([]);
    const [myAdminCustodyTotal, setMyAdminCustodyTotal] = useState(0);
    const [myPersonalVaultSavings, setMyPersonalVaultSavings] = useState(0);
    const [loading, setLoading] = useState(true);

    const [isCreating, setIsCreating] = useState(false);
    const [name, setName] = useState('');
    const [description, setDescription] = useState('');
    const [monthlyTarget, setMonthlyTarget] = useState('');
    const [submitting, setSubmitting] = useState(false);

    useEffect(() => {
        fetchVaults();
    }, []);

    const fetchVaults = async () => {
        try {
            const res = await api.get('/vaults');
            setVaults(res.data.vaults || []);
            setMyAdminCustodyTotal(res.data.myAdminCustodyTotal || 0);
            setMyPersonalVaultSavings(res.data.myPersonalVaultSavings || 0);
        } catch (err) {
            console.error(err);
        } finally {
            setLoading(false);
        }
    };

    const handleCreateVault = async (e) => {
        e.preventDefault();
        if (!name.trim() || submitting) return;
        setSubmitting(true);
        try {
            await api.post('/vaults', {
                name: name.trim(),
                description: description.trim(),
                monthlyTarget: Number(monthlyTarget) || 0
            });
            setName('');
            setDescription('');
            setMonthlyTarget('');
            setIsCreating(false);
            fetchVaults();
        } catch (err) {
            alert(err.response?.data?.msg || 'Failed to create vault');
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <div className="space-y-8 animate-fade-in">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                <div>
                    <h1 className="text-3xl font-bold text-gray-800 dark:text-white flex items-center gap-2.5">
                        <span className="p-2 rounded-xl bg-gradient-to-br from-violet-500 to-indigo-600 text-white shadow-md">
                            <VaultIcon size={22} />
                        </span>
                        Vaults
                    </h1>
                    <p className="text-gray-500 dark:text-gray-400 mt-1">
                        Pool monthly trip funds with friends, track treasury usage, and run trips seamlessly
                    </p>
                </div>
                <button
                    onClick={() => setIsCreating(!isCreating)}
                    className="flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white px-6 py-3 rounded-xl transition-all shadow-lg hover:shadow-indigo-500/30 transform hover:-translate-y-0.5 cursor-pointer font-medium"
                >
                    <Plus size={20} />
                    Create Vault
                </button>
            </div>

            {/* Top Summary Strip */}
            {(vaults.length > 0) && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div className="glass-card p-5 rounded-2xl border border-white/60 dark:border-slate-800/80 flex items-center gap-4">
                        <div className="p-3 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400 rounded-xl">
                            <VaultIcon size={24} />
                        </div>
                        <div>
                            <p className="text-xs font-bold uppercase text-gray-400 dark:text-gray-500">Active Vaults</p>
                            <p className="text-2xl font-bold text-gray-800 dark:text-white">{vaults.length}</p>
                        </div>
                    </div>

                    <div className="glass-card p-5 rounded-2xl border border-white/60 dark:border-slate-800/80 flex items-center gap-4">
                        <div className="p-3 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 rounded-xl">
                            <Wallet size={24} />
                        </div>
                        <div>
                            <p className="text-xs font-bold uppercase text-gray-400 dark:text-gray-500">Your Vault Savings</p>
                            <p className="text-2xl font-bold text-emerald-600 dark:text-emerald-400">
                                ₹{myPersonalVaultSavings.toFixed(2)}
                            </p>
                        </div>
                    </div>

                    <div className="glass-card p-5 rounded-2xl border border-white/60 dark:border-slate-800/80 flex items-center gap-4">
                        <div className="p-3 bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 rounded-xl">
                            <ShieldCheck size={24} />
                        </div>
                        <div>
                            <p className="text-xs font-bold uppercase text-gray-400 dark:text-gray-500">Held by You (As Admin)</p>
                            <p className="text-2xl font-bold text-amber-600 dark:text-amber-400">
                                ₹{myAdminCustodyTotal.toFixed(2)}
                            </p>
                        </div>
                    </div>
                </div>
            )}

            {/* Create Vault Form */}
            {isCreating && (
                <div className="glass-card p-6 rounded-2xl animate-slide-up border border-indigo-100 dark:border-indigo-900/40">
                    <h3 className="text-lg font-bold mb-1 text-gray-800 dark:text-white">Create New Vault</h3>
                    <p className="text-xs text-gray-500 dark:text-gray-400 mb-4">
                        You will start as the Vault Admin and can nominate another member as Admin anytime.
                    </p>
                    <form onSubmit={handleCreateVault} className="space-y-4">
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                            <div>
                                <label className="block text-xs font-bold text-gray-500 dark:text-gray-400 uppercase mb-1.5">
                                    Vault Name *
                                </label>
                                <input
                                    type="text"
                                    className="w-full px-4 py-3 bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 text-gray-900 dark:text-white rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none"
                                    placeholder="e.g. Goa Squad Trip Fund"
                                    value={name}
                                    onChange={(e) => setName(e.target.value)}
                                    required
                                />
                            </div>
                            <div>
                                <label className="block text-xs font-bold text-gray-500 dark:text-gray-400 uppercase mb-1.5">
                                    Monthly Target / Person (Optional)
                                </label>
                                <div className="relative">
                                    <span className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400 font-bold">₹</span>
                                    <input
                                        type="number"
                                        min="0"
                                        step="1"
                                        className="w-full pl-9 pr-4 py-3 bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 text-gray-900 dark:text-white rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none"
                                        placeholder="e.g. 2000"
                                        value={monthlyTarget}
                                        onChange={(e) => setMonthlyTarget(e.target.value)}
                                    />
                                </div>
                            </div>
                            <div>
                                <label className="block text-xs font-bold text-gray-500 dark:text-gray-400 uppercase mb-1.5">
                                    Description (Optional)
                                </label>
                                <input
                                    type="text"
                                    className="w-full px-4 py-3 bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 text-gray-900 dark:text-white rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none"
                                    placeholder="Saving for Dec trip..."
                                    value={description}
                                    onChange={(e) => setDescription(e.target.value)}
                                />
                            </div>
                        </div>
                        <div className="flex justify-end gap-3 pt-2">
                            <button
                                type="button"
                                onClick={() => setIsCreating(false)}
                                className="bg-gray-100 dark:bg-slate-800 text-gray-700 dark:text-gray-300 px-6 py-2.5 rounded-xl hover:bg-gray-200 dark:hover:bg-slate-700 transition-all font-medium cursor-pointer"
                            >
                                Cancel
                            </button>
                            <button
                                type="submit"
                                disabled={submitting}
                                className="bg-emerald-600 hover:bg-emerald-700 text-white px-8 py-2.5 rounded-xl transition-all font-medium shadow-lg hover:shadow-emerald-500/30 cursor-pointer disabled:opacity-50"
                            >
                                {submitting ? 'Creating...' : 'Create Vault'}
                            </button>
                        </div>
                    </form>
                </div>
            )}

            {/* Vaults Grid */}
            {loading ? (
                <div className="flex justify-center py-16">
                    <div className="animate-spin rounded-full h-10 w-10 border-t-2 border-b-2 border-indigo-600"></div>
                </div>
            ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                    {vaults.map((vault) => {
                        const isAdmin = vault.adminId?._id === user?.id || vault.adminId === user?.id;
                        const isSupportAdmin = vault.supportAdminId && (vault.supportAdminId._id === user?.id || vault.supportAdminId === user?.id);
                        const collected = vault.summary?.netCollected || 0;
                        const used = vault.summary?.totalUsed || 0;
                        const remaining = vault.summary?.remainingFund || 0;
                        const usedPct = collected > 0 ? Math.min(100, (used / collected) * 100) : 0;

                        return (
                            <Link
                                key={vault._id}
                                to={`/vaults/${vault._id}`}
                                className="glass-card p-6 rounded-2xl hover:shadow-card-hover transition-all duration-300 group relative overflow-hidden border border-white/60 dark:border-slate-800/80 flex flex-col justify-between"
                            >
                                <div className="absolute top-0 right-0 p-4 opacity-5 group-hover:opacity-10 transition-opacity pointer-events-none">
                                    <VaultIcon size={88} className="text-violet-600 dark:text-violet-400" />
                                </div>

                                <div>
                                    <div className="flex justify-between items-start gap-2 mb-4 relative z-10">
                                        <div className="p-3 bg-violet-50 dark:bg-violet-950/40 text-violet-600 dark:text-violet-400 rounded-xl group-hover:bg-violet-600 group-hover:text-white transition-colors duration-300">
                                            <VaultIcon size={24} />
                                        </div>
                                        <div className="flex flex-wrap gap-1.5 justify-end">
                                            {vault.activeTripId && (
                                                <span className="px-2.5 py-1 text-[11px] font-bold rounded-full bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 border border-emerald-200/60 dark:border-emerald-800/50 flex items-center gap-1 animate-pulse">
                                                    <Plane size={11} />
                                                    LIVE TRIP
                                                </span>
                                            )}
                                            <span className={`px-2.5 py-1 text-[11px] font-bold rounded-full flex items-center gap-1 ${
                                                isAdmin
                                                    ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 border border-amber-200/60 dark:border-amber-800/40'
                                                    : 'bg-slate-100 dark:bg-slate-800 text-gray-600 dark:text-gray-300'
                                            }`}>
                                                <Crown size={11} />
                                                {isAdmin ? 'You (Admin)' : `Admin: ${vault.adminId?.name || 'Unknown'}`}
                                            </span>
                                            {isSupportAdmin && (
                                                <span className="px-2.5 py-1 text-[11px] font-bold rounded-full bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 border border-sky-200/60 dark:border-sky-800/50 flex items-center gap-1">
                                                    <ShieldCheck size={11} />
                                                    Support Admin
                                                </span>
                                            )}
                                        </div>
                                    </div>

                                    <h3 className="text-xl font-bold text-gray-800 dark:text-white mb-1 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors">
                                        {vault.name}
                                    </h3>
                                    {vault.description && (
                                        <p className="text-xs text-gray-500 dark:text-gray-400 line-clamp-1 mb-3">
                                            {vault.description}
                                        </p>
                                    )}

                                    <div className="flex items-center gap-3 text-xs text-gray-500 dark:text-gray-400 mb-4">
                                        <span className="flex items-center gap-1">
                                            <Users size={13} />
                                            {vault.members?.length || 0} Members
                                        </span>
                                        {vault.monthlyTarget > 0 && (
                                            <span className="px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400 font-semibold">
                                                ₹{vault.monthlyTarget}/mo
                                            </span>
                                        )}
                                        {vault.closedTripsCount > 0 && (
                                            <span>• {vault.closedTripsCount} past {vault.closedTripsCount === 1 ? 'trip' : 'trips'}</span>
                                        )}
                                    </div>

                                    {/* Mini Treasury Stats */}
                                    <div className="grid grid-cols-3 gap-2 p-3 rounded-xl bg-gray-50/80 dark:bg-slate-900/60 border border-gray-100 dark:border-slate-800/80 mb-3">
                                        <div>
                                            <p className="text-[10px] font-bold uppercase text-gray-400">Collected</p>
                                            <p className="text-sm font-bold text-gray-800 dark:text-white">₹{collected.toFixed(0)}</p>
                                        </div>
                                        <div>
                                            <p className="text-[10px] font-bold uppercase text-gray-400">Used</p>
                                            <p className="text-sm font-bold text-rose-600 dark:text-rose-400">₹{used.toFixed(0)}</p>
                                        </div>
                                        <div>
                                            <p className="text-[10px] font-bold uppercase text-gray-400">Remaining</p>
                                            <p className="text-sm font-bold text-emerald-600 dark:text-emerald-400">₹{remaining.toFixed(0)}</p>
                                        </div>
                                    </div>

                                    <div className="w-full h-1.5 bg-gray-100 dark:bg-slate-800 rounded-full overflow-hidden mb-4">
                                        <div
                                            className="h-full bg-gradient-to-r from-violet-500 to-indigo-500 rounded-full transition-all duration-500"
                                            style={{ width: `${100 - usedPct}%` }}
                                        />
                                    </div>
                                </div>

                                <div className="flex items-center justify-between pt-1">
                                    <span className="text-xs text-gray-500 dark:text-gray-400">
                                        Your wallet: <strong className="text-gray-800 dark:text-gray-200">₹{(vault.summary?.myRemainingBalance || 0).toFixed(0)}</strong>
                                    </span>
                                    <span className="flex items-center text-indigo-600 dark:text-indigo-400 font-bold text-sm group-hover:gap-1.5 transition-all">
                                        Open Vault <ArrowRight size={15} className="ml-1" />
                                    </span>
                                </div>
                            </Link>
                        );
                    })}

                    {vaults.length === 0 && !isCreating && (
                        <div className="col-span-full py-16 text-center text-gray-400 dark:text-gray-500 bg-gray-50/50 dark:bg-slate-900/20 rounded-2xl border border-dashed border-gray-200 dark:border-slate-800/80">
                            <div className="flex flex-col items-center gap-4">
                                <div className="p-4 bg-white dark:bg-slate-900 rounded-full shadow-sm">
                                    <VaultIcon size={34} className="text-violet-400" />
                                </div>
                                <div>
                                    <p className="text-base font-semibold text-gray-700 dark:text-gray-300">No vaults yet</p>
                                    <p className="text-sm mt-1">Create your first Vault to collect monthly trip funds with friends!</p>
                                </div>
                                <button
                                    onClick={() => setIsCreating(true)}
                                    className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-medium text-sm shadow-md cursor-pointer"
                                >
                                    Create Your First Vault
                                </button>
                            </div>
                        </div>
                    )}
                </div>
            )}
        </div>
    );
};

export default Vaults;

