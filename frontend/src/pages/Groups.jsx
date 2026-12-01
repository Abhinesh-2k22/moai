import React, { useState, useEffect } from 'react';
import api from '../api/axios';
import { Link } from 'react-router-dom';
import { Plus, Users, ArrowRight, FolderOpen, Lock, Vault as VaultIcon, Plane } from 'lucide-react';

const Groups = () => {
    const [groups, setGroups] = useState([]);
    const [filterTab, setFilterTab] = useState('all'); // 'all' | 'regular' | 'vault'
    const [isCreating, setIsCreating] = useState(false);
    const [newGroupName, setNewGroupName] = useState('');

    useEffect(() => {
        fetchGroups();
    }, []);

    const fetchGroups = async () => {
        try {
            const res = await api.get('/groups');
            setGroups(res.data);
        } catch (err) {
            console.error(err);
        }
    };

    const handleCreateGroup = async (e) => {
        e.preventDefault();
        try {
            await api.post('/groups', { name: newGroupName });
            setNewGroupName('');
            setIsCreating(false);
            fetchGroups();
        } catch (err) {
            console.error(err);
        }
    };

    const visibleGroups = groups.filter((g) => {
        if (filterTab === 'regular') return !g.isVaultTrip;
        if (filterTab === 'vault') return !!g.isVaultTrip;
        return true;
    });

    const vaultTripCount = groups.filter((g) => g.isVaultTrip).length;

    return (
        <div className="space-y-8 animate-fade-in">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                <div>
                    <h1 className="text-3xl font-bold text-gray-800 dark:text-white">Groups</h1>
                    <p className="text-gray-500 dark:text-gray-400 mt-1">Manage shared expenses with friends & family</p>
                </div>
                <button
                    onClick={() => setIsCreating(true)}
                    className="flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white px-6 py-3 rounded-xl transition-all shadow-lg hover:shadow-indigo-500/30 transform hover:-translate-y-1 cursor-pointer"
                >
                    <Plus size={20} />
                    Create Group
                </button>
            </div>

            {vaultTripCount > 0 && (
                <div className="flex gap-2 bg-white/70 dark:bg-slate-900/70 p-1.5 rounded-xl border border-gray-200/70 dark:border-slate-800 w-fit">
                    {[
                        { id: 'all', label: `All (${groups.length})` },
                        { id: 'regular', label: `Regular (${groups.length - vaultTripCount})` },
                        { id: 'vault', label: `Vault Trips (${vaultTripCount})` }
                    ].map((tab) => (
                        <button
                            key={tab.id}
                            onClick={() => setFilterTab(tab.id)}
                            className={`px-4 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                                filterTab === tab.id
                                    ? 'bg-indigo-600 text-white shadow-sm'
                                    : 'text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-slate-800'
                            }`}
                        >
                            {tab.label}
                        </button>
                    ))}
                </div>
            )}

            {isCreating && (
                <div className="glass-card p-6 rounded-2xl animate-slide-up">
                    <h3 className="text-lg font-bold mb-4 text-gray-800 dark:text-white">Create New Group</h3>
                    <form onSubmit={handleCreateGroup} className="flex gap-4">
                        <input
                            type="text"
                            className="flex-1 px-4 py-3 bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 text-gray-900 dark:text-white rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none transition-all"
                            placeholder="Enter group name (e.g. 'Summer Trip')"
                            value={newGroupName}
                            onChange={(e) => setNewGroupName(e.target.value)}
                            required
                        />
                        <button
                            type="submit"
                            className="bg-emerald-600 hover:bg-emerald-700 text-white px-8 py-3 rounded-xl transition-all font-medium shadow-lg hover:shadow-emerald-500/30 cursor-pointer"
                        >
                            Create
                        </button>
                        <button
                            type="button"
                            onClick={() => setIsCreating(false)}
                            className="bg-gray-100 dark:bg-slate-800 text-gray-700 dark:text-gray-300 px-8 py-3 rounded-xl hover:bg-gray-200 dark:hover:bg-slate-700 transition-all font-medium cursor-pointer"
                        >
                            Cancel
                        </button>
                    </form>
                </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {visibleGroups.map((group) => (
                    <Link
                        key={group._id}
                        to={`/groups/${group._id}`}
                        className="glass-card p-6 rounded-2xl hover:shadow-card-hover transition-all duration-300 group relative overflow-hidden border border-white/60 dark:border-slate-800/80"
                    >
                        <div className="absolute top-0 right-0 p-4 opacity-5 group-hover:opacity-10 transition-opacity">
                            {group.isVaultTrip ? (
                                <VaultIcon size={80} className="text-violet-600 dark:text-violet-400" />
                            ) : (
                                <Users size={80} className="text-indigo-600 dark:text-indigo-400" />
                            )}
                        </div>

                        <div className="flex justify-between items-start gap-2 mb-6 relative z-10">
                            <div className={`p-3 rounded-xl transition-colors duration-300 ${
                                group.isVaultTrip
                                    ? 'bg-violet-50 dark:bg-violet-950/40 text-violet-600 dark:text-violet-400 group-hover:bg-violet-600 group-hover:text-white'
                                    : 'bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400 group-hover:bg-indigo-600 group-hover:text-white'
                            }`}>
                                {group.isVaultTrip ? <VaultIcon size={24} /> : <Users size={24} />}
                            </div>
                            <div className="flex flex-wrap gap-1.5 justify-end">
                                {group.isVaultTrip && (
                                    <span className="px-2.5 py-1 text-[11px] font-bold rounded-full flex items-center gap-1 bg-violet-100 dark:bg-violet-950/60 text-violet-700 dark:text-violet-300 border border-violet-200/70 dark:border-violet-800/60">
                                        <VaultIcon size={11} />
                                        VAULT
                                    </span>
                                )}
                                <span className={`px-3 py-1 text-xs font-bold rounded-full flex items-center gap-1 ${group.status === 'open'
                                        ? 'bg-emerald-50 dark:bg-emerald-950/20 text-emerald-600 dark:text-emerald-400 border border-emerald-100/20'
                                        : 'bg-slate-100 dark:bg-slate-800 text-gray-600 dark:text-gray-300 border border-gray-200 dark:border-slate-750/80'
                                    }`}>
                                    {group.status === 'open' ? (group.isVaultTrip ? <Plane size={12} /> : <FolderOpen size={12} />) : <Lock size={12} />}
                                    {group.status === 'open' ? (group.isVaultTrip ? 'LIVE TRIP' : 'ACTIVE') : (group.isVaultTrip ? 'CLOSED' : 'FROZEN')}
                                </span>
                            </div>
                        </div>

                        <h3 className="text-xl font-bold text-gray-800 dark:text-white mb-1 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors">{group.name}</h3>
                        {group.isVaultTrip && group.vaultId?.name && (
                            <p className="text-xs font-semibold text-violet-600 dark:text-violet-400 mb-2">
                                Vault: {group.vaultId.name}
                            </p>
                        )}
                        <p className="text-gray-500 dark:text-gray-400 text-sm mb-6 flex items-center gap-2">
                            <span className="w-2 h-2 rounded-full bg-gray-300 dark:bg-slate-600"></span>
                            {group.members.length} Members
                        </p>

                        <div className="flex items-center text-indigo-600 dark:text-indigo-400 font-bold text-sm group-hover:gap-2 transition-all">
                            View Details <ArrowRight size={16} className="ml-1" />
                        </div>
                    </Link>
                ))}

                {visibleGroups.length === 0 && !isCreating && (
                    <div className="col-span-full py-12 text-center text-gray-400 dark:text-gray-500 bg-gray-50/50 dark:bg-slate-900/20 rounded-2xl border border-dashed border-gray-200 dark:border-slate-800/80">
                        <div className="flex flex-col items-center gap-4">
                            <div className="p-4 bg-white dark:bg-slate-900 rounded-full shadow-sm">
                                <Users size={32} className="text-gray-300 dark:text-gray-600" />
                            </div>
                            <p>No groups yet. Create one to start sharing expenses!</p>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
};

export default Groups;
