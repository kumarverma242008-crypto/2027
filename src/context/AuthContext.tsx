import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { api } from '../lib/api';
import type { User, Profile } from '../types/nexus';

interface AuthContextValue {
  user: User | null;
  profile: Profile | null;
  loading: boolean;
  refreshSession: () => Promise<void>;
  login: (identifier: string, password: string) => Promise<void>;
  register: (data: {
    username: string;
    password: string;
    fullName?: string;
    email?: string;
    college?: string;
    branch?: string;
  }) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshSession = useCallback(async () => {
    try {
      const data = await api.get<{ user: User; profile: Profile }>('/api/auth/me');
      setUser(data.user);
      setProfile(data.profile);
    } catch {
      setUser(null);
      setProfile(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshSession();
  }, [refreshSession]);

  const login = async (identifier: string, password: string) => {
    await api.post('/api/auth/login', { identifier, password });
    await refreshSession();
  };

  const register = async (data: {
    username: string;
    password: string;
    fullName?: string;
    email?: string;
    college?: string;
    branch?: string;
  }) => {
    await api.post('/api/auth/register', data);
    await refreshSession();
  };

  const logout = async () => {
    await api.post('/api/auth/logout');
    setUser(null);
    setProfile(null);
  };

  return (
    <AuthContext.Provider value={{ user, profile, loading, refreshSession, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
