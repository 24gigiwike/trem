import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  isCompanyVerificationEligible,
  isVendorRole,
  type PublicAccountRole,
  type SubscriptionRecord,
  type UserAccount,
  type VendorProfile,
} from '../shared/types';
import { getConfiguredNgnPerUsd, setConfiguredNgnPerUsd } from '../shared/currency';
import { authAdapter, type RegisterPayload, type SessionSnapshot } from '../services/auth/authAdapter';
import { AUTH_ADAPTER_MODE, isLocalDemoMode, type AuthAdapterMode } from '../services/auth/config';

export type { PublicAccountRole };

type RegisterInput = RegisterPayload;

interface AppContextValue {
  authMode: AuthAdapterMode;
  isDemoMode: boolean;
  token: string | null;
  adminUser: UserAccount | null;
  user: UserAccount | null;
  vendorProfile: VendorProfile | null;
  subscription: SubscriptionRecord | null;
  unreadNotifications: number;
  savedIds: string[];
  ngnPerUsd: number | null;
  appReady: boolean;
  loadingSession: boolean;
  isVendor: boolean;
  canApplyCompanyVerification: boolean;
  login: (email: string, password: string, rememberMe?: boolean) => Promise<UserAccount>;
  register: (input: RegisterInput) => Promise<UserAccount>;
  updateProfile: (patch: {
    firstName: string;
    lastName: string;
    phone: string;
    avatarUrl?: string;
    onboardingStep?: number;
    onboardingCompleted?: boolean;
  }) => Promise<UserAccount>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  upgradeAccountType: (role: PublicAccountRole) => Promise<void>;
  setAdminSession: (token: string, admin: UserAccount) => void;
  logoutAdmin: () => Promise<void>;
  refreshSession: () => Promise<UserAccount | null>;
  logout: () => Promise<void>;
  toggleSaved: (propertyId: string) => Promise<boolean>;
  apiFetch: <T = unknown>(url: string, options?: RequestInit) => Promise<T>;
}

const AppContext = createContext<AppContextValue | undefined>(undefined);

const LEGACY_LOCAL_KEYS = ['trem_local_session_v1', 'trem_local_profiles_v1', 'trem_local_workspace_v1'];

function purgeLegacyDemoStorage() {
  try {
    for (const key of LEGACY_LOCAL_KEYS) {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage access issues
  }
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [token, setToken] = useState<string | null>(null);
  const [adminUser, setAdminUser] = useState<UserAccount | null>(null);

  const [user, setUser] = useState<UserAccount | null>(null);
  const [vendorProfile, setVendorProfile] = useState<VendorProfile | null>(null);
  const [subscription, setSubscription] = useState<SubscriptionRecord | null>(null);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [savedIds, setSavedIds] = useState<string[]>([]);
  const [ngnPerUsd, setNgnPerUsd] = useState<number | null>(() => getConfiguredNgnPerUsd());
  const [appReady, setAppReady] = useState(false);
  const [loadingSession, setLoadingSession] = useState(true);

  const applyServerContext = useCallback((data: SessionSnapshot | null) => {
    if (!data || !data.user) {
      setUser(null);
      setVendorProfile(null);
      setSubscription(null);
      setUnreadNotifications(0);
      setSavedIds([]);
      return;
    }
    setUser(data.user);
    setVendorProfile(data.vendorProfile || null);
    setSubscription(data.subscription || null);
    setUnreadNotifications(data.unreadNotifications || 0);
    setSavedIds(Array.isArray(data.savedIds) ? data.savedIds : []);
    if (data.user.role === 'admin') {
      setAdminUser(data.user);
    }
  }, []);

  const apiFetch = useCallback(
    async <T = unknown>(url: string, options: RequestInit = {}): Promise<T> => {
      return authAdapter.request<T>(url, options, token);
    },
    [token]
  );

  const refreshSession = useCallback(async (): Promise<UserAccount | null> => {
    const me = await authAdapter.getSession(token);
    applyServerContext(me);
    return me?.user || null;
  }, [applyServerContext, token]);

  useEffect(() => {
    let active = true;
    purgeLegacyDemoStorage();

    const fallbackTimer = window.setTimeout(() => {
      if (active) setAppReady(true);
    }, 600);

    const loadRate = authAdapter
      .request<{ ngnPerUsd?: number | null; source?: string }>('/api/public/exchange-rate')
      .then((data) => {
        if (!active || !data || !('ngnPerUsd' in data)) return;
        setConfiguredNgnPerUsd(data.ngnPerUsd ?? null, data.source);
        setNgnPerUsd(getConfiguredNgnPerUsd());
      })
      .catch(() => {});

    const loadMe = authAdapter
      .getSession(null)
      .then((data) => {
        if (!active) return;
        applyServerContext(data);
      })
      .catch(() => {
        if (active) applyServerContext(null);
      })
      .finally(() => {
        if (active) setLoadingSession(false);
      });

    Promise.allSettled([loadRate, loadMe]).finally(() => {
      window.clearTimeout(fallbackTimer);
      if (active) setAppReady(true);
    });

    return () => {
      active = false;
      window.clearTimeout(fallbackTimer);
    };
  }, [applyServerContext]);

  const login = useCallback(
    async (email: string, password: string, rememberMe = false): Promise<UserAccount> => {
      const res = await authAdapter.login(email, password, rememberMe);
      const nextToken = res.token || null;
      setToken(nextToken);
      if (res.user.role === 'admin') {
        setAdminUser(res.user);
      } else {
        setAdminUser(null);
      }
      const me = await authAdapter.getSession(nextToken);
      if (me) {
        applyServerContext(me);
        return me.user;
      }
      setUser(res.user);
      return res.user;
    },
    [applyServerContext]
  );

  const register = useCallback(
    async (input: RegisterInput): Promise<UserAccount> => {
      const res = await authAdapter.register(input);
      const nextToken = res.token || null;
      setToken(nextToken);
      setAdminUser(null);
      const me = await authAdapter.getSession(nextToken);
      if (me) {
        applyServerContext(me);
        return me.user;
      }
      applyServerContext({
        user: res.user,
        vendorProfile: res.vendorProfile || null,
        subscription: null,
        unreadNotifications: 1,
        savedIds: [],
      });
      return res.user;
    },
    [applyServerContext]
  );

  const updateProfile = useCallback(
    async (patch: {
      firstName: string;
      lastName: string;
      phone: string;
      avatarUrl?: string;
      onboardingStep?: number;
      onboardingCompleted?: boolean;
    }): Promise<UserAccount> => {
      const res = await apiFetch<{ updated: boolean; user: UserAccount }>('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      setUser(res.user);
      return res.user;
    },
    [apiFetch]
  );

  const changePassword = useCallback(
    async (currentPassword: string, newPassword: string): Promise<void> => {
      await apiFetch('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
    },
    [apiFetch]
  );

  const upgradeAccountType = useCallback(
    async (role: PublicAccountRole): Promise<void> => {
      await apiFetch('/api/auth/account-type', {
        method: 'PATCH',
        body: JSON.stringify({ role }),
      });
      await refreshSession();
    },
    [apiFetch, refreshSession]
  );

  const logout = useCallback(async () => {
    await authAdapter.logout(token);
    setToken(null);
    setAdminUser(null);
    applyServerContext(null);
  }, [applyServerContext, token]);

  const setAdminSession = useCallback((newToken: string, admin: UserAccount) => {
    setToken(newToken);
    setAdminUser(admin);
    setUser(admin);
  }, []);

  const logoutAdmin = useCallback(async () => {
    await logout();
  }, [logout]);

  const toggleSaved = useCallback(
    async (propertyId: string): Promise<boolean> => {
      if (!user) return false;
      const res = await apiFetch<{ saved: boolean }>(`/api/seeker/saved/${encodeURIComponent(propertyId)}`, {
        method: 'POST',
      });
      setSavedIds((prev) =>
        res.saved ? Array.from(new Set([...prev, propertyId])) : prev.filter((id) => id !== propertyId)
      );
      return res.saved;
    },
    [apiFetch, user]
  );

  return (
    <AppContext.Provider
      value={{
        authMode: AUTH_ADAPTER_MODE,
        isDemoMode: isLocalDemoMode(),
        token,
        adminUser,
        user,
        vendorProfile,
        subscription,
        unreadNotifications,
        savedIds,
        ngnPerUsd,
        appReady,
        loadingSession,
        isVendor: isVendorRole(user?.role),
        canApplyCompanyVerification: isCompanyVerificationEligible(user?.role),
        login,
        register,
        updateProfile,
        changePassword,
        upgradeAccountType,
        setAdminSession,
        logoutAdmin,
        refreshSession,
        logout,
        toggleSaved,
        apiFetch,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
