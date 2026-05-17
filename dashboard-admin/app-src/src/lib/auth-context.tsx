/**
 * VetraGuard Authentication Context
 * React context for managing authentication state across the application
 */

'use client';

import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { authService } from './api-services';
import { User, UserRole } from './types';
import { setToken, clearAuth, getToken, getUser, setUser as saveUser } from './api-client';

interface AuthContextType {
    user: User | null;
    isAuthenticated: boolean;
    isLoading: boolean;
    login: (email: string, password: string) => Promise<void>;
    logout: () => void;
    refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

interface AuthProviderProps {
    children: ReactNode;
}

export function AuthProvider({ children }: AuthProviderProps) {
    const [user, setUser] = useState<User | null>(null);
    const [isLoading, setIsLoading] = useState(true);

    // Initialize auth state from local storage
    useEffect(() => {
        const initAuth = () => {
            const token = getToken();
            const savedUser = getUser();

            if (token && savedUser) {
                setUser(savedUser);
            }

            setIsLoading(false);
        };

        initAuth();
    }, []);

    const login = async (email: string, password: string) => {
        try {
            const response = await authService.login(email, password);

            // Store token
            setToken(response.access_token);

            // Map response to User type (backend returns different field names)
            const userData: User = {
                id: (response.user as any).id?.toString() || (response.user as any).userId?.toString(),
                username: (response.user as any).username || (response.user as any).fullName,
                email: response.user.email,
                role: ((response.user as any).role === 'admin' || (response.user as any).role === 'superadmin')
                    ? (response.user as any).role as UserRole
                    : 'admin',
                lastLogin: (response.user as any).lastLogin || new Date().toISOString(),
                createdAt: (response.user as any).createdAt || new Date().toISOString(),
                // Multi-tenant fields from backend
                clientId: (response.user as any).clientId,
                clientName: (response.user as any).clientName,
            };

            saveUser(userData);
            setUser(userData);
        } catch (error) {
            console.error('Login failed:', error);
            throw error;
        }
    };

    const logout = () => {
        clearAuth();
        setUser(null);
    };

    const refreshUser = async () => {
        try {
            const profile = await authService.getProfile();
            // Map profile response to User type
            const userData: User = {
                id: (profile as any).userId?.toString() || (profile as any).id?.toString(),
                username: (profile as any).fullName || (profile as any).username,
                email: profile.email,
                role: 'admin',
                lastLogin: new Date().toISOString(),
                createdAt: new Date().toISOString(),
                clientId: (profile as any).clientId,
                clientName: (profile as any).clientName,
            };
            saveUser(userData);
            setUser(userData);
        } catch (error) {
            console.error('Failed to refresh user:', error);
            logout();
        }
    };

    const value: AuthContextType = {
        user,
        isAuthenticated: !!user,
        isLoading,
        login,
        logout,
        refreshUser,
    };

    return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

/**
 * Hook to use auth context
 */
export function useAuth(): AuthContextType {
    const context = useContext(AuthContext);
    if (context === undefined) {
        throw new Error('useAuth must be used within an AuthProvider');
    }
    return context;
}
