'use client';

import { Building, Search, Filter, ChevronDown, Eye, Edit, Key, Send, Power, Check, X, ChevronLeft, ChevronRight } from 'lucide-react';
import { useState, useMemo } from 'react';

interface ClientsTableProps {
    clients: any[];
    loading: boolean;
    onEdit: (client: any) => void;
    onView: (client: any) => void;
    onToggleStatus: (client: any) => void;
}

export default function ClientsTable({ clients, loading, onEdit, onView, onToggleStatus }: ClientsTableProps) {
    const [searchQuery, setSearchQuery] = useState('');
    const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
    const [sortBy, setSortBy] = useState<'name' | 'users' | 'sensors' | 'createdAt'>('name');
    const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');
    const [currentPage, setCurrentPage] = useState(1);
    const itemsPerPage = 10;

    // Filter and sort clients
    const filteredAndSortedClients = useMemo(() => {
        let filtered = clients.filter(client => {
            const matchesSearch =
                client.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
                client.slug.toLowerCase().includes(searchQuery.toLowerCase()) ||
                client.contactEmail?.toLowerCase().includes(searchQuery.toLowerCase());

            const matchesStatus =
                statusFilter === 'all' ||
                (statusFilter === 'active' && client.isActive) ||
                (statusFilter === 'inactive' && !client.isActive);

            return matchesSearch && matchesStatus;
        });

        // Sort
        filtered.sort((a, b) => {
            let aValue, bValue;

            switch (sortBy) {
                case 'name':
                    aValue = a.name.toLowerCase();
                    bValue = b.name.toLowerCase();
                    break;
                case 'users':
                    aValue = a.users?.length || 0;
                    bValue = b.users?.length || 0;
                    break;
                case 'sensors':
                    aValue = 0; // TODO: Add sensor count
                    bValue = 0;
                    break;
                case 'createdAt':
                    aValue = new Date(a.createdAt).getTime();
                    bValue = new Date(b.createdAt).getTime();
                    break;
                default:
                    return 0;
            }

            if (aValue < bValue) return sortDirection === 'asc' ? -1 : 1;
            if (aValue > bValue) return sortDirection === 'asc' ? 1 : -1;
            return 0;
        });

        return filtered;
    }, [clients, searchQuery, statusFilter, sortBy, sortDirection]);

    // Pagination
    const totalPages = Math.ceil(filteredAndSortedClients.length / itemsPerPage);
    const paginatedClients = filteredAndSortedClients.slice(
        (currentPage - 1) * itemsPerPage,
        currentPage * itemsPerPage
    );

    const handleSort = (field: typeof sortBy) => {
        if (sortBy === field) {
            setSortDirection(sortDirection === 'asc' ? 'desc' : 'asc');
        } else {
            setSortBy(field);
            setSortDirection('asc');
        }
    };

    if (loading) {
        return <div className="p-8 text-center text-text-tertiary animate-pulse">Loading organizations...</div>;
    }

    return (
        <div className="space-y-4 h-full flex flex-col">
            {/* Search and Filters */}
            <div className="flex gap-3 items-center">
                {/* Search */}
                <div className="flex-1 relative">
                    <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-text-tertiary" />
                    <input
                        type="text"
                        placeholder="Search by name, slug, or email..."
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        className="w-full pl-10 pr-4 py-2 bg-bg-secondary border border-border-subtle rounded-lg text-text-primary placeholder:text-text-tertiary focus:border-primary focus:outline-none transition-colors"
                    />
                </div>

                {/* Status Filter */}
                <div className="flex gap-2 bg-bg-secondary border border-border-subtle rounded-lg p-1">
                    <button
                        onClick={() => setStatusFilter('all')}
                        className={`px-3 py-1.5 rounded text-xs font-medium transition-colors ${statusFilter === 'all'
                                ? 'bg-primary text-white'
                                : 'text-text-secondary hover:text-text-primary'
                            }`}
                    >
                        All ({clients.length})
                    </button>
                    <button
                        onClick={() => setStatusFilter('active')}
                        className={`px-3 py-1.5 rounded text-xs font-medium transition-colors ${statusFilter === 'active'
                                ? 'bg-status-success text-white'
                                : 'text-text-secondary hover:text-text-primary'
                            }`}
                    >
                        Active ({clients.filter(c => c.isActive).length})
                    </button>
                    <button
                        onClick={() => setStatusFilter('inactive')}
                        className={`px-3 py-1.5 rounded text-xs font-medium transition-colors ${statusFilter === 'inactive'
                                ? 'bg-status-critical text-white'
                                : 'text-text-secondary hover:text-text-primary'
                            }`}
                    >
                        Inactive ({clients.filter(c => !c.isActive).length})
                    </button>
                </div>
            </div>

            {/* Results count */}
            <div className="text-sm text-text-tertiary">
                Showing {paginatedClients.length} of {filteredAndSortedClients.length} organizations
            </div>

            {/* Table */}
            <div className="flex-1 bg-bg-secondary rounded-lg border border-border-medium overflow-hidden flex flex-col min-h-0">
                <div className="overflow-auto flex-1">
                    <table className="w-full">
                        <thead className="sticky top-0 bg-bg-tertiary border-b border-border-medium z-10">
                            <tr>
                                <th
                                    onClick={() => handleSort('name')}
                                    className="text-left px-4 py-3 text-xs font-semibold text-text-tertiary uppercase tracking-wider cursor-pointer hover:bg-bg-elevated transition-colors group"
                                >
                                    <div className="flex items-center gap-2">
                                        Organization
                                        {sortBy === 'name' && (
                                            <ChevronDown className={`w-3 h-3 transition-transform ${sortDirection === 'desc' ? 'rotate-180' : ''}`} />
                                        )}
                                    </div>
                                </th>
                                <th className="text-left px-4 py-3 text-xs font-semibold text-text-tertiary uppercase tracking-wider">
                                    Contact
                                </th>
                                <th
                                    onClick={() => handleSort('users')}
                                    className="text-left px-4 py-3 text-xs font-semibold text-text-tertiary uppercase tracking-wider cursor-pointer hover:bg-bg-elevated transition-colors"
                                >
                                    <div className="flex items-center gap-2">
                                        Users
                                        {sortBy === 'users' && (
                                            <ChevronDown className={`w-3 h-3 transition-transform ${sortDirection === 'desc' ? 'rotate-180' : ''}`} />
                                        )}
                                    </div>
                                </th>
                                <th className="text-left px-4 py-3 text-xs font-semibold text-text-tertiary uppercase tracking-wider">
                                    Plan
                                </th>
                                <th className="text-left px-4 py-3 text-xs font-semibold text-text-tertiary uppercase tracking-wider">
                                    Status
                                </th>
                                <th className="text-right px-4 py-3 text-xs font-semibold text-text-tertiary uppercase tracking-wider">
                                    Actions
                                </th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-border-subtle">
                            {paginatedClients.length === 0 ? (
                                <tr>
                                    <td colSpan={6} className="px-4 py-12 text-center text-text-tertiary">
                                        No organizations found
                                    </td>
                                </tr>
                            ) : (
                                paginatedClients.map((client) => (
                                    <tr
                                        key={client.id}
                                        className="hover:bg-bg-elevated/50 transition-colors cursor-pointer"
                                        onClick={() => onView(client)}
                                    >
                                        <td className="px-4 py-3">
                                            <div className="flex items-center gap-3">
                                                <div className="w-10 h-10 rounded-lg bg-bg-elevated border border-border-medium flex items-center justify-center flex-shrink-0">
                                                    {client.logoUrl ? (
                                                        <img src={client.logoUrl} alt={client.name} className="w-6 h-6 object-contain" />
                                                    ) : (
                                                        <Building className="w-5 h-5 text-primary" />
                                                    )}
                                                </div>
                                                <div className="min-w-0">
                                                    <div className="font-semibold text-text-primary truncate">{client.name}</div>
                                                    <div className="text-xs text-text-tertiary font-mono truncate">{client.slug}</div>
                                                </div>
                                            </div>
                                        </td>
                                        <td className="px-4 py-3">
                                            <div className="text-sm text-text-secondary truncate max-w-[200px]">
                                                {client.contactEmail || '-'}
                                            </div>
                                        </td>
                                        <td className="px-4 py-3">
                                            <div className="text-sm text-text-primary font-medium">
                                                {client.users?.length || 0} / {client.maxUsers}
                                            </div>
                                        </td>
                                        <td className="px-4 py-3">
                                            <span className="inline-flex items-center px-2 py-1 rounded text-xs font-semibold bg-bg-elevated text-text-primary capitalize">
                                                {client.subscriptionPlan}
                                            </span>
                                        </td>
                                        <td className="px-4 py-3">
                                            <div className="flex items-center gap-2">
                                                {client.isActive ? (
                                                    <>
                                                        <span className="w-2 h-2 rounded-full bg-status-success"></span>
                                                        <span className="text-sm text-status-success font-medium">Active</span>
                                                    </>
                                                ) : (
                                                    <>
                                                        <span className="w-2 h-2 rounded-full bg-status-critical"></span>
                                                        <span className="text-sm text-status-critical font-medium">Inactive</span>
                                                    </>
                                                )}
                                            </div>
                                        </td>
                                        <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                                            <div className="flex items-center justify-end gap-1">
                                                <button
                                                    onClick={() => onView(client)}
                                                    className="p-1.5 hover:bg-bg-elevated rounded text-text-secondary hover:text-text-primary transition-colors"
                                                    title="View Details"
                                                >
                                                    <Eye className="w-4 h-4" />
                                                </button>
                                                <button
                                                    onClick={() => onEdit(client)}
                                                    className="p-1.5 hover:bg-bg-elevated rounded text-text-secondary hover:text-primary transition-colors"
                                                    title="Edit"
                                                >
                                                    <Edit className="w-4 h-4" />
                                                </button>
                                                <button
                                                    onClick={() => onToggleStatus(client)}
                                                    className={`p-1.5 hover:bg-bg-elevated rounded transition-colors ${client.isActive
                                                            ? 'text-status-success hover:text-status-critical'
                                                            : 'text-status-critical hover:text-status-success'
                                                        }`}
                                                    title={client.isActive ? 'Deactivate' : 'Activate'}
                                                >
                                                    <Power className="w-4 h-4" />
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
                    <div className="border-t border-border-medium px-4 py-3 bg-bg-tertiary/50">
                        <div className="flex items-center justify-between">
                            <div className="text-sm text-text-tertiary">
                                Page {currentPage} of {totalPages}
                            </div>
                            <div className="flex gap-2">
                                <button
                                    onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                                    disabled={currentPage === 1}
                                    className="px-3 py-1.5 rounded bg-bg-secondary border border-border-subtle text-text-primary hover:bg-bg-elevated disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center gap-1"
                                >
                                    <ChevronLeft className="w-4 h-4" />
                                    Previous
                                </button>
                                <button
                                    onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                                    disabled={currentPage === totalPages}
                                    className="px-3 py-1.5 rounded bg-bg-secondary border border-border-subtle text-text-primary hover:bg-bg-elevated disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center gap-1"
                                >
                                    Next
                                    <ChevronRight className="w-4 h-4" />
                                </button>
                            </div>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}
