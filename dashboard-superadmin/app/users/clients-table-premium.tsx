'use client';

import { Building, Search, Filter, ChevronDown, Eye, Edit, MoreVertical, Power, ChevronLeft, ChevronRight, Trash2 } from 'lucide-react';
import { useState, useMemo } from 'react';
import ApiKeyCell from './api-key-cell';
import CredentialsEmailCell from './credentials-email-cell';

interface ClientsTablePremiumProps {
    clients: any[];
    loading: boolean;
    onEdit: (client: any) => void;
    onView: (client: any) => void;
    onToggleStatus: (client: any) => void;
    onRefresh: () => void;
}

export default function ClientsTablePremium({ clients, loading, onEdit, onView, onToggleStatus, onRefresh }: ClientsTablePremiumProps) {
    const [searchQuery, setSearchQuery] = useState('');
    const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
    const [keyFilter, setKeyFilter] = useState<'all' | 'has-key' | 'no-key'>('all');
    const [sortBy, setSortBy] = useState<'name' | 'users' | 'createdAt'>('name');
    const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');
    const [currentPage, setCurrentPage] = useState(1);
    const [openMenuId, setOpenMenuId] = useState<string | null>(null);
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

            const matchesKey =
                keyFilter === 'all' ||
                (keyFilter === 'has-key' && client.apiKey) ||
                (keyFilter === 'no-key' && !client.apiKey);

            return matchesSearch && matchesStatus && matchesKey;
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
    }, [clients, searchQuery, statusFilter, keyFilter, sortBy, sortDirection]);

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

    const hasKeyCount = clients.filter(c => c.apiKey).length;
    const noKeyCount = clients.filter(c => !c.apiKey).length;

    return (
        <div className="space-y-4 h-full flex flex-col">
            {/* Search and Filters */}
            <div className="flex gap-3 items-center flex-wrap">
                {/* Search */}
                <div className="flex-1 min-w-[300px] relative">
                    <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-text-tertiary" />
                    <input
                        type="text"
                        placeholder="Search organizations by name, slug, or email..."
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        className="w-full pl-10 pr-4 py-2.5 bg-bg-secondary border border-border-subtle rounded-lg text-text-primary placeholder:text-text-tertiary focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 transition-all"
                    />
                </div>

                {/* Status Filter */}
                <div className="flex gap-2 bg-bg-secondary border border-border-subtle rounded-lg p-1">
                    <button
                        onClick={() => setStatusFilter('all')}
                        className={`px-3 py-1.5 rounded text-xs font-semibold transition-all ${statusFilter === 'all'
                                ? 'bg-primary text-white shadow-lg shadow-primary/30'
                                : 'text-text-secondary hover:text-text-primary hover:bg-bg-elevated'
                            }`}
                    >
                        All ({clients.length})
                    </button>
                    <button
                        onClick={() => setStatusFilter('active')}
                        className={`px-3 py-1.5 rounded text-xs font-semibold transition-all ${statusFilter === 'active'
                                ? 'bg-status-success text-white shadow-lg shadow-status-success/30'
                                : 'text-text-secondary hover:text-text-primary hover:bg-bg-elevated'
                            }`}
                    >
                        Active ({clients.filter(c => c.isActive).length})
                    </button>
                    <button
                        onClick={() => setStatusFilter('inactive')}
                        className={`px-3 py-1.5 rounded text-xs font-semibold transition-all ${statusFilter === 'inactive'
                                ? 'bg-status-critical text-white shadow-lg shadow-status-critical/30'
                                : 'text-text-secondary hover:text-text-primary hover:bg-bg-elevated'
                            }`}
                    >
                        Inactive ({clients.filter(c => !c.isActive).length})
                    </button>
                </div>

                {/* API Key Filter */}
                <div className="flex gap-2 bg-bg-secondary border border-border-subtle rounded-lg p-1">
                    <button
                        onClick={() => setKeyFilter('all')}
                        className={`px-3 py-1.5 rounded text-xs font-semibold transition-all ${keyFilter === 'all'
                                ? 'bg-primary text-white shadow-lg shadow-primary/30'
                                : 'text-text-secondary hover:text-text-primary hover:bg-bg-elevated'
                            }`}
                    >
                        All Keys
                    </button>
                    <button
                        onClick={() => setKeyFilter('has-key')}
                        className={`px-3 py-1.5 rounded text-xs font-semibold transition-all ${keyFilter === 'has-key'
                                ? 'bg-status-success text-white shadow-lg shadow-status-success/30'
                                : 'text-text-secondary hover:text-text-primary hover:bg-bg-elevated'
                            }`}
                    >
                        Has Key ({hasKeyCount})
                    </button>
                    <button
                        onClick={() => setKeyFilter('no-key')}
                        className={`px-3 py-1.5 rounded text-xs font-semibold transition-all ${keyFilter === 'no-key'
                                ? 'bg-status-warning text-white shadow-lg shadow-status-warning/30'
                                : 'text-text-secondary hover:text-text-primary hover:bg-bg-elevated'
                            }`}
                    >
                        No Key ({noKeyCount})
                    </button>
                </div>
            </div>

            {/* Results count */}
            <div className="flex items-center justify-between text-sm">
                <span className="text-text-tertiary">
                    Showing <span className="text-text-primary font-semibold">{paginatedClients.length}</span> of <span className="text-text-primary font-semibold">{filteredAndSortedClients.length}</span> organizations
                </span>
                {searchQuery && (
                    <button
                        onClick={() => setSearchQuery('')}
                        className="text-xs text-primary hover:text-primary-hover transition-colors"
                    >
                        Clear search
                    </button>
                )}
            </div>

            {/* Premium Table */}
            <div className="flex-1 bg-bg-secondary rounded-xl border border-border-medium overflow-hidden flex flex-col min-h-0 shadow-xl">
                <div className="overflow-auto flex-1">
                    <table className="w-full">
                        <thead className="sticky top-0 bg-gradient-to-b from-bg-tertiary to-bg-tertiary/95 border-b border-border-medium z-10 backdrop-blur-sm">
                            <tr>
                                <th
                                    onClick={() => handleSort('name')}
                                    className="text-left px-6 py-4 text-xs font-bold text-text-tertiary uppercase tracking-wider cursor-pointer hover:bg-bg-elevated/50 transition-colors group"
                                >
                                    <div className="flex items-center gap-2">
                                        Organization
                                        {sortBy === 'name' && (
                                            <ChevronDown className={`w-3.5 h-3.5 transition-transform text-primary ${sortDirection === 'desc' ? 'rotate-180' : ''}`} />
                                        )}
                                    </div>
                                </th>
                                <th className="text-left px-6 py-4 text-xs font-bold text-text-tertiary uppercase tracking-wider">
                                    Contact
                                </th>
                                <th
                                    onClick={() => handleSort('users')}
                                    className="text-left px-6 py-4 text-xs font-bold text-text-tertiary uppercase tracking-wider cursor-pointer hover:bg-bg-elevated/50 transition-colors"
                                >
                                    <div className="flex items-center gap-2">
                                        Users
                                        {sortBy === 'users' && (
                                            <ChevronDown className={`w-3.5 h-3.5 transition-transform text-primary ${sortDirection === 'desc' ? 'rotate-180' : ''}`} />
                                        )}
                                    </div>
                                </th>
                                <th className="text-left px-6 py-4 text-xs font-bold text-text-tertiary uppercase tracking-wider">
                                    API Key
                                </th>
                                <th className="text-left px-6 py-4 text-xs font-bold text-text-tertiary uppercase tracking-wider">
                                    Credentials
                                </th>
                                <th className="text-left px-6 py-4 text-xs font-bold text-text-tertiary uppercase tracking-wider">
                                    Status
                                </th>
                                <th className="text-right px-6 py-4 text-xs font-bold text-text-tertiary uppercase tracking-wider">
                                    Actions
                                </th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-border-subtle/50">
                            {paginatedClients.length === 0 ? (
                                <tr>
                                    <td colSpan={7} className="px-6 py-16 text-center">
                                        <div className="flex flex-col items-center gap-3">
                                            <div className="w-16 h-16 rounded-full bg-bg-elevated border border-border-medium flex items-center justify-center">
                                                <Building className="w-8 h-8 text-text-tertiary opacity-50" />
                                            </div>
                                            <div>
                                                <div className="text-text-primary font-semibold mb-1">No organizations found</div>
                                                <div className="text-sm text-text-tertiary">Try adjusting your search or filters</div>
                                            </div>
                                        </div>
                                    </td>
                                </tr>
                            ) : (
                                paginatedClients.map((client) => (
                                    <tr
                                        key={client.id}
                                        className="hover:bg-gradient-to-r hover:from-bg-elevated/30 hover:to-transparent transition-all duration-200 group"
                                    >
                                        <td className="px-6 py-4">
                                            <div className="flex items-center gap-3">
                                                <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-bg-elevated to-bg-tertiary border border-border-medium flex items-center justify-center flex-shrink-0 shadow-sm group-hover:shadow-md transition-shadow">
                                                    {client.logoUrl ? (
                                                        <img src={client.logoUrl} alt={client.name} className="w-7 h-7 object-contain" />
                                                    ) : (
                                                        <Building className="w-6 h-6 text-primary" />
                                                    )}
                                                </div>
                                                <div className="min-w-0">
                                                    <button
                                                        onClick={() => onView(client)}
                                                        className="font-semibold text-text-primary hover:text-primary transition-colors text-left truncate block"
                                                    >
                                                        {client.name}
                                                    </button>
                                                    <div className="text-xs text-text-tertiary font-mono truncate mt-0.5">{client.slug}</div>
                                                </div>
                                            </div>
                                        </td>
                                        <td className="px-6 py-4">
                                            <div className="text-sm text-text-secondary truncate max-w-[180px]">
                                                {client.contactEmail || '-'}
                                            </div>
                                        </td>
                                        <td className="px-6 py-4">
                                            <div className="flex items-center gap-2">
                                                <div className="text-sm font-semibold text-text-primary">
                                                    {client.users?.length || 0}
                                                </div>
                                                <div className="text-sm text-text-tertiary">
                                                    / {client.maxUsers}
                                                </div>
                                            </div>
                                        </td>
                                        <td className="px-6 py-4" onClick={(e) => e.stopPropagation()}>
                                            <ApiKeyCell client={client} onKeyGenerated={onRefresh} />
                                        </td>
                                        <td className="px-6 py-4" onClick={(e) => e.stopPropagation()}>
                                            <CredentialsEmailCell client={client} onEmailSent={onRefresh} />
                                        </td>
                                        <td className="px-6 py-4">
                                            <div className="flex items-center gap-2">
                                                <label className="relative inline-flex items-center cursor-pointer">
                                                    <input
                                                        type="checkbox"
                                                        checked={client.isActive}
                                                        onChange={() => onToggleStatus(client)}
                                                        className="sr-only peer"
                                                    />
                                                    <div className="w-11 h-6 bg-bg-elevated peer-focus:outline-none peer-focus:ring-2 peer-focus:ring-primary/20 rounded-full peer border border-border-medium peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-border-subtle after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-status-success peer-checked:border-status-success"></div>
                                                </label>
                                                <span className={`text-xs font-semibold ${client.isActive ? 'text-status-success' : 'text-status-critical'}`}>
                                                    {client.isActive ? 'Active' : 'Inactive'}
                                                </span>
                                            </div>
                                        </td>
                                        <td className="px-6 py-4" onClick={(e) => e.stopPropagation()}>
                                            <div className="flex items-center justify-end gap-2">
                                                <button
                                                    onClick={() => onView(client)}
                                                    className="p-2 hover:bg-bg-elevated rounded-lg text-text-secondary hover:text-text-primary transition-all hover:scale-110"
                                                    title="View Details"
                                                >
                                                    <Eye className="w-4 h-4" />
                                                </button>
                                                <button
                                                    onClick={() => onEdit(client)}
                                                    className="p-2 hover:bg-bg-elevated rounded-lg text-text-secondary hover:text-primary transition-all hover:scale-110"
                                                    title="Edit"
                                                >
                                                    <Edit className="w-4 h-4" />
                                                </button>

                                                <div className="relative">
                                                    <button
                                                        onClick={() => setOpenMenuId(openMenuId === client.id ? null : client.id)}
                                                        className="p-2 hover:bg-bg-elevated rounded-lg text-text-secondary hover:text-text-primary transition-all hover:scale-110"
                                                        title="More"
                                                    >
                                                        <MoreVertical className="w-4 h-4" />
                                                    </button>

                                                    {openMenuId === client.id && (
                                                        <div className="absolute right-0 top-full mt-1 bg-bg-secondary border border-border-medium rounded-lg shadow-2xl z-20 py-1 min-w-[160px] animate-fade-in">
                                                            <button
                                                                onClick={() => {
                                                                    onView(client);
                                                                    setOpenMenuId(null);
                                                                }}
                                                                className="w-full px-4 py-2 text-left text-sm text-text-primary hover:bg-bg-elevated transition-colors flex items-center gap-2"
                                                            >
                                                                <Eye className="w-4 h-4" />
                                                                View Full Details
                                                            </button>
                                                            <div className="border-t border-border-subtle my-1"></div>
                                                            <button
                                                                onClick={() => {
                                                                    // TODO: Implement delete
                                                                    setOpenMenuId(null);
                                                                }}
                                                                className="w-full px-4 py-2 text-left text-sm text-status-critical hover:bg-status-critical/10 transition-colors flex items-center gap-2"
                                                            >
                                                                <Trash2 className="w-4 h-4" />
                                                                Delete Organization
                                                            </button>
                                                        </div>
                                                    )}
                                                </div>
                                            </div>
                                        </td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>

                {/* Premium Pagination */}
                {totalPages > 1 && (
                    <div className="border-t border-border-medium px-6 py-4 bg-gradient-to-b from-bg-tertiary/50 to-bg-tertiary backdrop-blur-sm">
                        <div className="flex items-center justify-between">
                            <div className="text-sm text-text-secondary">
                                Page <span className="text-text-primary font-semibold">{currentPage}</span> of <span className="text-text-primary font-semibold">{totalPages}</span>
                            </div>
                            <div className="flex gap-2">
                                <button
                                    onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                                    disabled={currentPage === 1}
                                    className="px-4 py-2 rounded-lg bg-bg-secondary border border-border-subtle text-text-primary hover:bg-bg-elevated disabled:opacity-40 disabled:cursor-not-allowed transition-all hover:scale-105 disabled:hover:scale-100 flex items-center gap-2 font-medium"
                                >
                                    <ChevronLeft className="w-4 h-4" />
                                    Previous
                                </button>
                                <button
                                    onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                                    disabled={currentPage === totalPages}
                                    className="px-4 py-2 rounded-lg bg-bg-secondary border border-border-subtle text-text-primary hover:bg-bg-elevated disabled:opacity-40 disabled:cursor-not-allowed transition-all hover:scale-105 disabled:hover:scale-100 flex items-center gap-2 font-medium"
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
