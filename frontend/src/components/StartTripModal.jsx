import React, { useState, useEffect } from 'react';
import api from '../api/axios';
import { X, Plane, Users, UserPlus, ShieldCheck, Check, Trash2 } from 'lucide-react';

const StartTripModal = ({ isOpen, onClose, vault, summary, onTripStarted }) => {
    const [tripName, setTripName] = useState('');
    const [selectedKeys, setSelectedKeys] = useState([]);
    const [outsideMembers, setOutsideMembers] = useState([]);

    // Outside member search / picker
    const [allUsers, setAllUsers] = useState([]);
    const [contacts, setContacts] = useState([]);
    const [searchText, setSearchText] = useState('');
    const [showDropdown, setShowDropdown] = useState(false);
    const [selectedContactId, setSelectedContactId] = useState('');
    const [guestInput, setGuestInput] = useState('');
    const [loading, setLoading] = useState(false);

    const perMember = summary?.perMember || [];

    useEffect(() => {
        if (isOpen && vault) {
            setTripName(`${vault.name} Trip`);
            setSelectedKeys((summary?.perMember || []).map((m) => m.key));
            setOutsideMembers([]);
            setSearchText('');
            setSelectedContactId('');
            setGuestInput('');
            fetchUsersAndContacts();
        }
    }, [isOpen, vault, summary]);

    const fetchUsersAndContacts = async () => {
        try {
            const [uRes, cRes] = await Promise.all([
                api.get('/users'),
                api.get('/users/dummy')
            ]);
            setAllUsers(uRes.data || []);
            setContacts(cRes.data || []);
        } catch (err) {
            console.error(err);
        }
    };

    if (!isOpen || !vault) return null;

    const toggleVaultMember = (key) => {
        setSelectedKeys((prev) =>
            prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
        );
    };

    const existingUserIds = new Set([
        ...perMember.filter((m) => m.userId).map((m) => m.userId),
        ...outsideMembers.filter((o) => o.userId).map((o) => o.userId)
    ]);

    const existingContactIds = new Set([
        ...perMember.filter((m) => m.dummyUserId).map((m) => m.dummyUserId),
        ...outsideMembers.filter((o) => o.dummyUserId).map((o) => o.dummyUserId)
    ]);

    const searchMatches = searchText.trim()
        ? allUsers.filter(
            (u) =>
                !existingUserIds.has(u._id) &&
                (u.name.toLowerCase().includes(searchText.toLowerCase()) ||
                    u.email.toLowerCase().includes(searchText.toLowerCase()))
        )
        : [];

    const addOutsideUser = (u) => {
        setOutsideMembers((prev) => [
            ...prev,
            { type: 'user', userId: u._id, email: u.email, label: `${u.name} (${u.email})` }
        ]);
        setSearchText('');
        setShowDropdown(false);
    };

    const addOutsideContact = () => {
        if (!selectedContactId) return;
        const contact = contacts.find((c) => c._id === selectedContactId);
        if (!contact) return;
        setOutsideMembers((prev) => [
            ...prev,
            { type: 'contact', dummyUserId: contact._id, label: `${contact.name} (Contact)` }
        ]);
        setSelectedContactId('');
    };

    const addOutsideGuest = () => {
        const trimmed = guestInput.trim();
        if (!trimmed) return;
        if (outsideMembers.some((o) => o.guestName?.toLowerCase() === trimmed.toLowerCase())) return;
        setOutsideMembers((prev) => [
            ...prev,
            { type: 'guest', guestName: trimmed, label: `${trimmed} (Guest)` }
        ]);
        setGuestInput('');
    };

    const removeOutside = (idx) => {
        setOutsideMembers((prev) => prev.filter((_, i) => i !== idx));
    };

    const tripAvailableTreasury = perMember
        .filter((m) => selectedKeys.includes(m.key))
        .reduce((sum, m) => sum + Math.max(0, m.remainingBalance || 0), 0);

    const protectedDropoutFund = perMember
        .filter((m) => !selectedKeys.includes(m.key))
        .reduce((sum, m) => sum + Math.max(0, m.remainingBalance || 0), 0);

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (!tripName.trim() || loading) return;
        if (selectedKeys.length === 0 && outsideMembers.length === 0) {
            alert('Please select at least one trip attendee.');
            return;
        }
        setLoading(true);
        try {
            const res = await api.post(`/vaults/${vault._id}/trips/start`, {
                name: tripName.trim(),
                selectedMemberKeys: selectedKeys,
                outsideMembers: outsideMembers.map((o) => ({
                    userId: o.userId,
                    dummyUserId: o.dummyUserId,
                    guestName: o.guestName
                }))
            });
            onTripStarted(res.data.trip);
            onClose();
        } catch (err) {
            alert(err.response?.data?.msg || 'Failed to start trip');
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4 animate-fade-in">
            <div className="bg-white dark:bg-slate-900 rounded-2xl w-full max-w-xl p-6 shadow-2xl max-h-[90vh] overflow-y-auto border border-gray-100 dark:border-slate-800">
                <div className="flex justify-between items-center mb-5">
                    <div className="flex items-center gap-2.5">
                        <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400">
                            <Plane size={20} />
                        </div>
                        <div>
                            <h2 className="text-xl font-bold text-gray-800 dark:text-white">Start Vault Trip</h2>
                            <p className="text-xs text-gray-500 dark:text-gray-400">
                                Choose who is attending from {vault.name} + add any outside friends
                            </p>
                        </div>
                    </div>
                    <button
                        onClick={onClose}
                        className="p-2 hover:bg-gray-100 dark:hover:bg-slate-800 rounded-full text-gray-500 cursor-pointer"
                    >
                        <X size={20} />
                    </button>
                </div>

                <form onSubmit={handleSubmit} className="space-y-5">
                    {/* Trip Name */}
                    <div>
                        <label className="block text-xs font-bold uppercase text-gray-500 dark:text-gray-400 mb-1.5">
                            Trip Name *
                        </label>
                        <input
                            type="text"
                            required
                            className="w-full px-4 py-2.5 bg-gray-50 dark:bg-slate-950 border border-gray-200 dark:border-slate-800 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none text-gray-900 dark:text-white"
                            placeholder="e.g. Goa Trip Dec 2026"
                            value={tripName}
                            onChange={(e) => setTripName(e.target.value)}
                        />
                    </div>

                    {/* Step 1: Select Vault Members */}
                    <div>
                        <div className="flex justify-between items-center mb-2">
                            <label className="text-xs font-bold uppercase text-gray-500 dark:text-gray-400 flex items-center gap-1.5">
                                <Users size={13} />
                                Vault Members Attending ({selectedKeys.length}/{perMember.length})
                            </label>
                            <div className="flex gap-2">
                                <button
                                    type="button"
                                    onClick={() => setSelectedKeys(perMember.map((m) => m.key))}
                                    className="text-xs font-bold text-indigo-600 dark:text-indigo-400 cursor-pointer"
                                >
                                    Select All
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setSelectedKeys([])}
                                    className="text-xs text-gray-400 hover:text-gray-600 cursor-pointer"
                                >
                                    Clear
                                </button>
                            </div>
                        </div>

                        <div className="space-y-2 max-h-48 overflow-y-auto p-3 rounded-xl bg-gray-50 dark:bg-slate-950 border border-gray-200 dark:border-slate-800">
                            {perMember.map((m) => {
                                const checked = selectedKeys.includes(m.key);
                                return (
                                    <div
                                        key={m.key}
                                        onClick={() => toggleVaultMember(m.key)}
                                        className={`flex items-center justify-between p-2.5 rounded-lg border cursor-pointer transition-all ${
                                            checked
                                                ? 'bg-indigo-50 dark:bg-indigo-950/30 border-indigo-200 dark:border-indigo-900/60'
                                                : 'bg-white dark:bg-slate-900 border-transparent opacity-65 hover:opacity-100'
                                        }`}
                                    >
                                        <div className="flex items-center gap-3">
                                            <div className={`w-5 h-5 rounded-md border flex items-center justify-center ${
                                                checked
                                                    ? 'bg-indigo-600 border-indigo-600 text-white'
                                                    : 'border-gray-300 dark:border-slate-700'
                                            }`}>
                                                {checked && <Check size={12} />}
                                            </div>
                                            <div>
                                                <p className="text-sm font-semibold text-gray-800 dark:text-white">{m.name}</p>
                                                <p className="text-[11px] text-gray-500 dark:text-gray-400">
                                                    {checked ? 'Attending trip' : 'Not attending — wallet stays protected'}
                                                </p>
                                            </div>
                                        </div>
                                        <span className={`text-sm font-bold ${
                                            checked ? 'text-emerald-600 dark:text-emerald-400' : 'text-gray-400'
                                        }`}>
                                            ₹{(m.remainingBalance || 0).toFixed(0)}
                                        </span>
                                    </div>
                                );
                            })}
                        </div>

                        {/* Live Treasury Preview */}
                        <div className="mt-2.5 p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/25 border border-emerald-200/60 dark:border-emerald-900/40 flex flex-wrap justify-between items-center gap-2 text-xs">
                            <span className="flex items-center gap-1.5 text-emerald-700 dark:text-emerald-300 font-semibold">
                                <ShieldCheck size={15} />
                                Trip Available Treasury: <strong>₹{tripAvailableTreasury.toFixed(2)}</strong>
                            </span>
                            {protectedDropoutFund > 0 && (
                                <span className="text-amber-700 dark:text-amber-400 font-medium">
                                    ₹{protectedDropoutFund.toFixed(2)} protected for non-attending members
                                </span>
                            )}
                        </div>
                    </div>

                    {/* Step 2: Optional Outside Members */}
                    <div className="pt-2 border-t border-gray-100 dark:border-slate-800">
                        <label className="block text-xs font-bold uppercase text-gray-500 dark:text-gray-400 mb-2 flex items-center gap-1.5">
                            <UserPlus size={13} />
                            Add Outside Members (Optional — Non-Vault Friends)
                        </label>
                        <p className="text-[11px] text-gray-500 dark:text-gray-400 mb-3">
                            Outside members start with ₹0 vault credit. When they pay for Vault members, Admin reimburses them from the Vault members&apos; remaining funds!
                        </p>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            {/* Search Registered Users */}
                            <div className="relative">
                                <input
                                    type="text"
                                    className="w-full px-3.5 py-2 text-sm bg-gray-50 dark:bg-slate-950 border border-gray-200 dark:border-slate-800 rounded-lg text-gray-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500"
                                    placeholder="Search user by name/email..."
                                    value={searchText}
                                    onChange={(e) => {
                                        setSearchText(e.target.value);
                                        setShowDropdown(true);
                                    }}
                                    onFocus={() => setShowDropdown(true)}
                                    onBlur={() => setTimeout(() => setShowDropdown(false), 180)}
                                />
                                {showDropdown && searchMatches.length > 0 && (
                                    <div className="absolute top-full left-0 right-0 mt-1 bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 rounded-xl shadow-xl max-h-40 overflow-y-auto z-50">
                                        {searchMatches.map((u) => (
                                            <div
                                                key={u._id}
                                                onMouseDown={() => addOutsideUser(u)}
                                                className="px-3 py-2 hover:bg-indigo-50 dark:hover:bg-slate-800 cursor-pointer border-b border-gray-50 dark:border-slate-800 last:border-0"
                                            >
                                                <p className="text-sm font-semibold text-gray-800 dark:text-white">{u.name}</p>
                                                <p className="text-[11px] text-gray-500">{u.email}</p>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>

                            {/* Or Contact */}
                            <div className="flex gap-1.5">
                                <select
                                    className="flex-1 px-3 py-2 text-sm bg-gray-50 dark:bg-slate-950 border border-gray-200 dark:border-slate-800 rounded-lg text-gray-800 dark:text-gray-200 outline-none"
                                    value={selectedContactId}
                                    onChange={(e) => setSelectedContactId(e.target.value)}
                                >
                                    <option value="">Pick contact...</option>
                                    {contacts
                                        .filter((c) => !existingContactIds.has(c._id))
                                        .map((c) => (
                                            <option key={c._id} value={c._id}>{c.name}</option>
                                        ))}
                                </select>
                                <button
                                    type="button"
                                    onClick={addOutsideContact}
                                    disabled={!selectedContactId}
                                    className="px-3 py-2 text-xs font-bold bg-indigo-600 text-white rounded-lg disabled:opacity-40 cursor-pointer"
                                >
                                    Add
                                </button>
                            </div>
                        </div>

                        {/* Quick Guest Name */}
                        <div className="flex gap-2 mt-2.5">
                            <input
                                type="text"
                                className="flex-1 px-3.5 py-2 text-sm bg-gray-50 dark:bg-slate-950 border border-gray-200 dark:border-slate-800 rounded-lg text-gray-900 dark:text-white outline-none"
                                placeholder="Or add a guest name (e.g. Rahul)..."
                                value={guestInput}
                                onChange={(e) => setGuestInput(e.target.value)}
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                        e.preventDefault();
                                        addOutsideGuest();
                                    }
                                }}
                            />
                            <button
                                type="button"
                                onClick={addOutsideGuest}
                                disabled={!guestInput.trim()}
                                className="px-4 py-2 text-xs font-bold bg-slate-700 hover:bg-slate-800 text-white rounded-lg disabled:opacity-40 cursor-pointer"
                            >
                                + Guest
                            </button>
                        </div>

                        {outsideMembers.length > 0 && (
                            <div className="flex flex-wrap gap-2 mt-3">
                                {outsideMembers.map((o, idx) => (
                                    <span
                                        key={idx}
                                        className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200/70 dark:border-amber-800/60"
                                    >
                                        {o.label}
                                        <button
                                            type="button"
                                            onClick={() => removeOutside(idx)}
                                            className="hover:text-rose-600 cursor-pointer"
                                        >
                                            <Trash2 size={12} />
                                        </button>
                                    </span>
                                ))}
                            </div>
                        )}
                    </div>

                    <div className="flex justify-end gap-3 pt-3 border-t border-gray-100 dark:border-slate-800">
                        <button
                            type="button"
                            onClick={onClose}
                            className="px-5 py-2.5 rounded-xl bg-gray-100 dark:bg-slate-800 text-gray-700 dark:text-gray-300 font-medium cursor-pointer"
                        >
                            Cancel
                        </button>
                        <button
                            type="submit"
                            disabled={loading}
                            className="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold shadow-lg shadow-emerald-500/20 flex items-center gap-2 cursor-pointer disabled:opacity-50"
                        >
                            <Plane size={16} />
                            {loading ? 'Starting...' : 'Start Trip'}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
};

export default StartTripModal;

