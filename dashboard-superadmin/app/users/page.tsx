'use client';

import { useEffect, useState, useMemo } from 'react';
import { Users as UsersIcon, Plus, Building, UserPlus, FileSpreadsheet } from 'lucide-react';
import { usersService, clientsService } from '@/lib/api-services';
import UsersTable from './users-table';
import ClientsGrid from './clients-grid';
import EditUserModal from './edit-user-modal';
import CreateClientModal from './create-client-modal';
import CreateUserModal from './create-user-modal';
import EditClientModal from './edit-client-modal';
import ActivityModal from './activity-modal';
import ClientDetailsModal from './client-details-modal';

export interface User {
    id: string;
    email: string;
    fullName: string;
    isActive: boolean;
    createdAt: string;
    client: { id: string; name: string };
}

export default function UsersPage() {
    const [users, setUsers] = useState<User[]>([]);
    const [clients, setClients] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);

    // Tab State
    const [activeTab, setActiveTab] = useState<'users' | 'clients'>('users');

    // Modal State
    const [isEditModalOpen, setIsEditModalOpen] = useState(false);
    const [selectedUser, setSelectedUser] = useState<User | null>(null);
    const [isCreateClientModalOpen, setIsCreateClientModalOpen] = useState(false);
    const [isCreateUserModalOpen, setIsCreateUserModalOpen] = useState(false);
    const [preSelectedClientId, setPreSelectedClientId] = useState<string | undefined>(undefined);
    const [isEditClientModalOpen, setIsEditClientModalOpen] = useState(false);
    const [selectedClient, setSelectedClient] = useState<any | null>(null);
    const [isActivityModalOpen, setIsActivityModalOpen] = useState(false);
    const [activityTarget, setActivityTarget] = useState({ title: '', name: '' });
    const [isClientDetailsModalOpen, setIsClientDetailsModalOpen] = useState(false);

    useEffect(() => {
        fetchData();
    }, []);

    const fetchData = async () => {
        try {
            const [usersData, clientsData] = await Promise.all([
                usersService.getAll(),
                clientsService.getAll(),
            ]);
            setUsers(usersData);
            setClients(clientsData);
        } catch (error) {
            console.error('Failed to fetch data:', error);
        } finally {
            setLoading(false);
        }
    };

    // --- User Actions ---
    const handleToggleStatus = async (userId: number, isActive: boolean) => {
        try {
            if (isActive) {
                await usersService.deactivate(userId);
            } else {
                await usersService.activate(userId);
            }
            fetchData();
        } catch (error) {
            console.error('Failed to update user status:', error);
        }
    };

    const handleEditUser = (user: User) => {
        setSelectedUser(user);
        setIsEditModalOpen(true);
    };

    const handleUpdateUser = async (userId: number, data: any) => {
        await usersService.update(userId, data);
        if (data.password) {
            try {
                await usersService.resetPassword(userId, data.password);
            } catch (err) {
                console.error("Failed to reset password during update", err);
            }
        }
        fetchData();
    };

    const handleCreateUser = async (data: any) => {
        await usersService.create(data);
        fetchData();
    };


    // --- Client Actions ---
    const handleCreateClient = async (data: any) => {
        await clientsService.create(data);
        fetchData();
    };

    const handleEditClient = (client: any) => {
        setSelectedClient(client);
        setIsEditClientModalOpen(true);
    };

    const handleUpdateClient = async (id: string, data: any) => {
        await clientsService.update(id, data);
        fetchData();
    };

    const handleViewClientSubscription = (client: any) => {
        setSelectedClient(client);
        setIsClientDetailsModalOpen(true);
    };

    const handleToggleClientActive = async (client: any) => {
        try {
            await clientsService.update(client.id, { isActive: !client.isActive });
            fetchData();
        } catch (error) {
            console.error("Failed to toggle client status", error);
        }
    };

    const handleViewActivity = (name: string, type: 'User' | 'Client') => {
        setActivityTarget({ title: `${type} Activity`, name: name });
        setIsActivityModalOpen(true);
    };


    if (loading) {
        return (
            <div className="flex items-center justify-center h-full">
                <div className="text-lg text-text-secondary animate-pulse">Loading management dashboard...</div>
            </div>
        );
    }

    return (
        <div className="space-y-6 h-full flex flex-col">
            <div className="flex justify-between items-start">
                <div>
                    <h1 className="text-3xl font-bold text-text-primary">System Management</h1>
                    <p className="text-text-secondary mt-1">Manage global users, client organizations, and subscriptions.</p>
                </div>
                <div className="flex gap-3">
                    {activeTab === 'users' ? (
                        <button
                            className="btn btn-primary"
                            onClick={() => setIsCreateUserModalOpen(true)}
                        >
                            <UserPlus className="w-4 h-4" />
                            Create User
                        </button>
                    ) : (
                        <button
                            className="btn btn-primary"
                            onClick={() => setIsCreateClientModalOpen(true)}
                        >
                            <Plus className="w-4 h-4" />
                            Add Organization
                        </button>
                    )}
                </div>
            </div>

            {/* Tabs */}
            <div className="border-b border-border-medium">
                <div className="flex gap-6">
                    <button
                        onClick={() => setActiveTab('users')}
                        className={`flex items-center gap-2 pb-3 px-1 text-sm font-medium transition-colors relative ${activeTab === 'users'
                                ? 'text-primary'
                                : 'text-text-tertiary hover:text-text-primary'
                            }`}
                    >
                        <UsersIcon className="w-4 h-4" />
                        Users Directory
                        {activeTab === 'users' && (
                            <span className="absolute bottom-0 left-0 w-full h-0.5 bg-primary rounded-t-full"></span>
                        )}
                    </button>
                    <button
                        onClick={() => setActiveTab('clients')}
                        className={`flex items-center gap-2 pb-3 px-1 text-sm font-medium transition-colors relative ${activeTab === 'clients'
                                ? 'text-primary'
                                : 'text-text-tertiary hover:text-text-primary'
                            }`}
                    >
                        <Building className="w-4 h-4" />
                        Organizations
                        {activeTab === 'clients' && (
                            <span className="absolute bottom-0 left-0 w-full h-0.5 bg-primary rounded-t-full"></span>
                        )}
                    </button>
                </div>
            </div>

            {/* Content Area */}
            <div className="flex-1 min-h-0">
                {activeTab === 'users' ? (
                    <UsersTable
                        users={users}
                        loading={loading}
                        onEdit={handleEditUser}
                        onToggleStatus={handleToggleStatus}
                        onViewActivity={(name) => handleViewActivity(name, 'User')}
                    />
                ) : (
                    <ClientsGrid
                        clients={clients}
                        loading={loading}
                        onEdit={handleEditClient}
                        onView={handleViewClientSubscription}
                        onToggleStatus={handleToggleClientActive}
                    />
                )}
            </div>

            {/* Modals */}
            <EditUserModal
                isOpen={isEditModalOpen}
                onClose={() => setIsEditModalOpen(false)}
                onSave={handleUpdateUser}
                user={selectedUser}
            />

            <CreateClientModal
                isOpen={isCreateClientModalOpen}
                onClose={() => setIsCreateClientModalOpen(false)}
                onSave={handleCreateClient}
            />

            <CreateUserModal
                isOpen={isCreateUserModalOpen}
                onClose={() => setIsCreateUserModalOpen(false)}
                onSave={handleCreateUser}
                clients={clients}
                preSelectedClientId={preSelectedClientId}
            />

            <EditClientModal
                isOpen={isEditClientModalOpen}
                onClose={() => setIsEditClientModalOpen(false)}
                onSave={handleUpdateClient}
                client={selectedClient}
            />

            <ActivityModal
                isOpen={isActivityModalOpen}
                onClose={() => setIsActivityModalOpen(false)}
                title={activityTarget.title}
                targetName={activityTarget.name}
            />

            <ClientDetailsModal
                isOpen={isClientDetailsModalOpen}
                onClose={() => setIsClientDetailsModalOpen(false)}
                client={selectedClient}
            />
        </div>
    );
}
