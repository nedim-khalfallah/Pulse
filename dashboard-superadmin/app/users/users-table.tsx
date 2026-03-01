'use client';

import { useState } from 'react';
import { Users as UsersIcon, Search, Filter, MoreVertical, Edit, Shield, Activity, Lock, Unlock, ChevronLeft, ChevronRight } from 'lucide-react';
import { User } from './page';

interface UsersTableProps {
    users: User[];
    loading: boolean;
    onEdit: (user: User) => void;
    onToggleStatus: (userId: number, isActive: boolean) => void;
    onViewActivity: (userName: string) => void;
}

export default function UsersTable({ users, loading, onEdit, onToggleStatus, onViewActivity }: UsersTableProps) {
    const [searchTerm, setSearchTerm] = useState('');
    const [filterClient, setFilterClient] = useState('');
    const [currentPage, setCurrentPage] = useState(1);
    const itemsPerPage = 10;

    // Filter Logic
    const filteredUsers = users.filter(user => {
        const term = searchTerm.toLowerCase();
        const matchesSearch =
            user.fullName.toLowerCase().includes(term) ||
            user.email.toLowerCase().includes(term) ||
            (user.client?.name || '').toLowerCase().includes(term);

        const matchesClient = !filterClient || user.client?.id === filterClient;
        return matchesSearch && matchesClient;
    });

    // Pagination Logic
    const totalPages = Math.ceil(filteredUsers.length / itemsPerPage);
    const paginatedUsers = filteredUsers.slice(
        (currentPage - 1) * itemsPerPage,
        currentPage * itemsPerPage
    );

    const uniqueClients = Array.from(new Set(users.map(u => u.client?.name).filter(Boolean))).sort();

    if (loading) {
        return <div className="p-8 text-center text-text-tertiary animate-pulse">Loading users directory...</div>;
    }

    return (
        <div className="space-y-4">
            {/* Toolbar */}
            <div className="flex flex-col md:flex-row gap-4 justify-between items-center bg-bg-secondary p-4 rounded-xl border border-border-medium">
                <div className="relative w-full md:w-96">
                    <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-text-tertiary w-4 h-4" />
                    <input
                        type="text"
                        placeholder="Search users..."
                        value={searchTerm}
                        onChange={(e) => { setSearchTerm(e.target.value); setCurrentPage(1); }}
                        className="w-full pl-10 bg-bg-tertiary border border-border-medium rounded-lg px-3 py-2 text-text-primary focus:border-primary focus:outline-none transition-colors"
                    />
                </div>

                <div className="flex gap-3 w-full md:w-auto">
                    <div className="relative flex-1 md:w-64">
                        <Filter className="absolute left-3 top-1/2 transform -translate-y-1/2 text-text-tertiary w-4 h-4" />
                        <select
                            value={filterClient}
                            onChange={(e) => { setFilterClient(e.target.value); setCurrentPage(1); }}
                            className="w-full pl-10 bg-bg-tertiary border border-border-medium rounded-lg px-3 py-2 text-text-primary focus:border-primary focus:outline-none transition-colors appearance-none"
                        >
                            <option value="">All Organizations</option>
                            {uniqueClients.map(clientName => {
                                // Find ID for this name (inefficient but simple for now)
                                const client = users.find(u => u.client?.name === clientName)?.client;
                                return <option key={client?.id} value={client?.id}>{clientName}</option>
                            })}
                        </select>
                    </div>
                </div>
            </div>

            {/* Table */}
            <div className="bg-bg-secondary rounded-xl border border-border-medium overflow-hidden">
                <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                        <thead>
                            <tr className="bg-bg-tertiary/50 border-b border-border-medium">
                                <th className="py-3 px-6 text-xs font-semibold text-text-tertiary uppercase tracking-wider w-1/3">User Profile</th>
                                <th className="py-3 px-6 text-xs font-semibold text-text-tertiary uppercase tracking-wider">Organization</th>
                                <th className="py-3 px-6 text-xs font-semibold text-text-tertiary uppercase tracking-wider">Status</th>
                                <th className="py-3 px-6 text-xs font-semibold text-text-tertiary uppercase tracking-wider">Joined</th>
                                <th className="py-3 px-6 text-xs font-semibold text-text-tertiary uppercase tracking-wider text-right">Actions</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-border-subtle">
                            {paginatedUsers.length === 0 ? (
                                <tr>
                                    <td colSpan={5} className="py-12 text-center text-text-tertiary">
                                        No users found matching your criteria.
                                    </td>
                                </tr>
                            ) : (
                                paginatedUsers.map((user) => (
                                    <tr key={user.id} className="hover:bg-bg-tertiary/30 transition-colors group">
                                        <td className="py-3 px-6">
                                            <div className="flex items-center gap-3">
                                                <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center text-primary font-bold text-sm">
                                                    {user.fullName.charAt(0)}
                                                </div>
                                                <div>
                                                    <div className="font-medium text-text-primary">{user.fullName}</div>
                                                    <div className="text-xs text-text-tertiary">{user.email}</div>
                                                </div>
                                            </div>
                                        </td>
                                        <td className="py-3 px-6">
                                            {user.client ? (
                                                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-bg-elevated border border-border-subtle text-xs font-medium text-text-secondary">
                                                    <UsersIcon className="w-3 h-3 text-text-tertiary" />
                                                    {user.client.name}
                                                </span>
                                            ) : (
                                                <span className="text-xs text-text-tertiary italic">No Org</span>
                                            )}
                                        </td>
                                        <td className="py-3 px-6">
                                            <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium border ${user.isActive
                                                    ? 'bg-status-success/10 text-status-success border-status-success/20'
                                                    : 'bg-status-critical/10 text-status-critical border-status-critical/20'
                                                }`}>
                                                <span className={`w-1.5 h-1.5 rounded-full ${user.isActive ? 'bg-status-success' : 'bg-status-critical'}`}></span>
                                                {user.isActive ? 'Active' : 'Disabled'}
                                            </span>
                                        </td>
                                        <td className="py-3 px-6 text-sm text-text-tertiary">
                                            {new Date(user.createdAt).toLocaleDateString()}
                                        </td>
                                        <td className="py-3 px-6 text-right">
                                            <div className="flex justify-end gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                                                <button
                                                    onClick={() => onViewActivity(user.fullName)}
                                                    className="p-1.5 hover:bg-bg-elevated rounded-lg text-text-secondary transition-colors"
                                                    title="View Activity"
                                                >
                                                    <Activity className="w-4 h-4" />
                                                </button>
                                                <button
                                                    onClick={() => onToggleStatus(parseInt(user.id), user.isActive)}
                                                    className={`p-1.5 hover:bg-bg-elevated rounded-lg transition-colors ${user.isActive ? 'text-status-success hover:text-status-critical' : 'text-status-critical hover:text-status-success'}`}
                                                    title={user.isActive ? 'Disable User' : 'Enable User'}
                                                >
                                                    {user.isActive ? <Lock className="w-4 h-4" /> : <Unlock className="w-4 h-4" />}
                                                </button>
                                                <button
                                                    onClick={() => onEdit(user)}
                                                    className="p-1.5 hover:bg-bg-elevated rounded-lg text-primary transition-colors"
                                                    title="Edit User"
                                                >
                                                    <Edit className="w-4 h-4" />
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>

                {/* Pagination */}
                {totalPages > 1 && (
                    <div className="flex items-center justify-between px-6 py-4 border-t border-border-medium bg-bg-tertiary/20">
                        <div className="text-sm text-text-tertiary">
                            Showing <span className="font-medium text-text-primary">{(currentPage - 1) * itemsPerPage + 1}</span> to <span className="font-medium text-text-primary">{Math.min(currentPage * itemsPerPage, filteredUsers.length)}</span> of <span className="font-medium text-text-primary">{filteredUsers.length}</span> results
                        </div>
                        <div className="flex gap-2">
                            <button
                                onClick={() => setCurrentPage(curr => Math.max(1, curr - 1))}
                                disabled={currentPage === 1}
                                className="p-2 rounded-lg border border-border-medium hover:bg-bg-elevated disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                            >
                                <ChevronLeft className="w-4 h-4" />
                            </button>
                            <button
                                onClick={() => setCurrentPage(curr => Math.min(totalPages, curr + 1))}
                                disabled={currentPage === totalPages}
                                className="p-2 rounded-lg border border-border-medium hover:bg-bg-elevated disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                            >
                                <ChevronRight className="w-4 h-4" />
                            </button>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}
