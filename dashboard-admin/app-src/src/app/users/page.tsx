'use client';

import { useState, useEffect, useCallback } from 'react';
import { Users, UserPlus, Edit2, Trash2, X, Check, AlertCircle } from 'lucide-react';
import { usersService } from '@/lib/api-services';
import { User } from '@/lib/types';
import Badge from '@/components/ui/Badge';
import styles from './users.module.css';

type ModalMode = 'create' | 'edit' | null;

export default function UsersPage() {
    const [users, setUsers] = useState<User[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [modalMode, setModalMode] = useState<ModalMode>(null);
    const [editingUser, setEditingUser] = useState<User | null>(null);
    const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null);
    const [actionLoading, setActionLoading] = useState(false);

    // Form state
    const [formEmail, setFormEmail] = useState('');
    const [formPassword, setFormPassword] = useState('');
    const [formFullName, setFormFullName] = useState('');
    const [formRole, setFormRole] = useState('admin');
    const [formError, setFormError] = useState('');

    const fetchUsers = useCallback(async () => {
        setIsLoading(true);
        setError(null);
        try {
            const data = await usersService.getUsers();
            setUsers(data);
        } catch (err: any) {
            setError(err.response?.data?.message || 'Failed to load users');
        } finally {
            setIsLoading(false);
        }
    }, []);

    useEffect(() => {
        fetchUsers();
    }, [fetchUsers]);

    const openCreate = () => {
        setFormEmail('');
        setFormPassword('');
        setFormFullName('');
        setFormRole('admin');
        setFormError('');
        setEditingUser(null);
        setModalMode('create');
    };

    const openEdit = (user: User) => {
        setFormEmail(user.email);
        setFormPassword('');
        setFormFullName(user.username || '');
        setFormRole(user.role);
        setFormError('');
        setEditingUser(user);
        setModalMode('edit');
    };

    const closeModal = () => {
        setModalMode(null);
        setEditingUser(null);
        setFormError('');
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setFormError('');
        setActionLoading(true);

        try {
            if (modalMode === 'create') {
                if (!formEmail || !formPassword) {
                    setFormError('Email and password are required');
                    return;
                }
                const newUser = await usersService.createUser({
                    email: formEmail,
                    password: formPassword,
                    fullName: formFullName || undefined,
                    role: formRole,
                });
                setUsers(prev => [newUser, ...prev]);
            } else if (modalMode === 'edit' && editingUser) {
                const updated = await usersService.updateUser(editingUser.id, {
                    fullName: formFullName || undefined,
                    role: formRole,
                    email: formEmail !== editingUser.email ? formEmail : undefined,
                });
                setUsers(prev => prev.map(u => u.id === updated.id ? updated : u));
            }
            closeModal();
        } catch (err: any) {
            setFormError(err.response?.data?.message || 'Operation failed');
        } finally {
            setActionLoading(false);
        }
    };

    const handleDelete = async (userId: string) => {
        setActionLoading(true);
        try {
            await usersService.deleteUser(userId);
            setUsers(prev => prev.filter(u => u.id !== userId));
            setDeleteConfirm(null);
        } catch (err: any) {
            setError(err.response?.data?.message || 'Failed to delete user');
        } finally {
            setActionLoading(false);
        }
    };

    const getRoleBadgeVariant = (role: string) => {
        if (role === 'superadmin') return 'critical';
        if (role === 'admin') return 'high';
        return 'default';
    };

    return (
        <div className={styles.page}>
            <div className={styles.header}>
                <div>
                    <h1 className={styles.title}>User Management</h1>
                    <p className={styles.subtitle}>Manage users for your organization</p>
                </div>
                <button className={styles.addBtn} onClick={openCreate}>
                    <UserPlus size={16} />
                    Add User
                </button>
            </div>

            {error && (
                <div className={styles.errorBanner}>
                    <AlertCircle size={16} />
                    {error}
                </div>
            )}

            {isLoading ? (
                <div className={styles.loadingState}>Loading users...</div>
            ) : users.length === 0 ? (
                <div className={styles.emptyState}>
                    <Users size={48} />
                    <p>No users found. Add your first user to get started.</p>
                </div>
            ) : (
                <div className={styles.tableWrapper}>
                    <table className={styles.table}>
                        <thead>
                            <tr>
                                <th>User</th>
                                <th>Email</th>
                                <th>Role</th>
                                <th>Last Login</th>
                                <th>Created</th>
                                <th>Actions</th>
                            </tr>
                        </thead>
                        <tbody>
                            {users.map((user) => (
                                <tr key={user.id} className={styles.row}>
                                    <td>
                                        <div className={styles.userCell}>
                                            <div className={styles.avatar}>
                                                {(user.username || user.email).charAt(0).toUpperCase()}
                                            </div>
                                            <span className={styles.userName}>{user.username || '—'}</span>
                                        </div>
                                    </td>
                                    <td className={styles.email}>{user.email}</td>
                                    <td>
                                        <Badge variant={getRoleBadgeVariant(user.role)}>
                                            {user.role}
                                        </Badge>
                                    </td>
                                    <td className={styles.date}>
                                        {user.lastLogin ? new Date(user.lastLogin).toLocaleDateString() : '—'}
                                    </td>
                                    <td className={styles.date}>
                                        {user.createdAt ? new Date(user.createdAt).toLocaleDateString() : '—'}
                                    </td>
                                    <td>
                                        <div className={styles.actions}>
                                            <button
                                                className={styles.actionBtn}
                                                onClick={() => openEdit(user)}
                                                title="Edit user"
                                            >
                                                <Edit2 size={14} />
                                            </button>
                                            {deleteConfirm === user.id ? (
                                                <div className={styles.confirmDelete}>
                                                    <span>Delete?</span>
                                                    <button
                                                        className={styles.confirmYes}
                                                        onClick={() => handleDelete(user.id)}
                                                        disabled={actionLoading}
                                                    >
                                                        <Check size={12} />
                                                    </button>
                                                    <button
                                                        className={styles.confirmNo}
                                                        onClick={() => setDeleteConfirm(null)}
                                                    >
                                                        <X size={12} />
                                                    </button>
                                                </div>
                                            ) : (
                                                <button
                                                    className={`${styles.actionBtn} ${styles.deleteBtn}`}
                                                    onClick={() => setDeleteConfirm(user.id)}
                                                    title="Delete user"
                                                >
                                                    <Trash2 size={14} />
                                                </button>
                                            )}
                                        </div>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}

            {/* Create / Edit Modal */}
            {modalMode && (
                <div className={styles.overlay} onClick={closeModal}>
                    <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
                        <div className={styles.modalHeader}>
                            <h2 className={styles.modalTitle}>
                                {modalMode === 'create' ? 'Add New User' : 'Edit User'}
                            </h2>
                            <button className={styles.closeBtn} onClick={closeModal}>
                                <X size={20} />
                            </button>
                        </div>

                        <form onSubmit={handleSubmit} className={styles.form}>
                            {formError && (
                                <div className={styles.formError}>
                                    <AlertCircle size={14} />
                                    {formError}
                                </div>
                            )}

                            <div className={styles.formGroup}>
                                <label className={styles.label}>Full Name</label>
                                <input
                                    type="text"
                                    className={styles.input}
                                    value={formFullName}
                                    onChange={(e) => setFormFullName(e.target.value)}
                                    placeholder="John Doe"
                                />
                            </div>

                            <div className={styles.formGroup}>
                                <label className={styles.label}>Email *</label>
                                <input
                                    type="email"
                                    className={styles.input}
                                    value={formEmail}
                                    onChange={(e) => setFormEmail(e.target.value)}
                                    placeholder="user@company.com"
                                    required
                                />
                            </div>

                            {modalMode === 'create' && (
                                <div className={styles.formGroup}>
                                    <label className={styles.label}>Password *</label>
                                    <input
                                        type="password"
                                        className={styles.input}
                                        value={formPassword}
                                        onChange={(e) => setFormPassword(e.target.value)}
                                        placeholder="Min 8 characters"
                                        minLength={8}
                                        required
                                    />
                                </div>
                            )}

                            <div className={styles.formGroup}>
                                <label className={styles.label}>Role</label>
                                <select
                                    className={styles.select}
                                    value={formRole}
                                    onChange={(e) => setFormRole(e.target.value)}
                                >
                                    <option value="admin">Admin</option>
                                    <option value="viewer">Viewer</option>
                                </select>
                            </div>

                            <div className={styles.formActions}>
                                <button type="button" className={styles.cancelBtn} onClick={closeModal}>
                                    Cancel
                                </button>
                                <button type="submit" className={styles.submitBtn} disabled={actionLoading}>
                                    {actionLoading ? 'Saving...' : modalMode === 'create' ? 'Create User' : 'Save Changes'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
}
