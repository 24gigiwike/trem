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

export type { PublicAccountRole };

interface RegisterInput {
  firstName: string;
  lastName: string;
  fullName?: string;
  email: string;
  phone: string;
  password: string;
  role: PublicAccountRole;
  businessName?: string;
  representativeRole?: string;
}

interface AppContextValue {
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
  updateProfile: (patch: { firstName: string; lastName: string; phone: string }) => Promise<UserAccount>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  upgradeAccountType: (role: 'estate_agent' | 'developer') => Promise<void>;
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

interface MeResponse {
  user: UserAccount;
  vendorProfile: VendorProfile | null;
  subscription: SubscriptionRecord | null;
  unreadNotifications: number;
  savedIds?: string[];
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

  const applyServerContext = useCallback((data: MeResponse | null) => {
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
      const headers = new Headers(options.headers || {});
      headers.set('X-Requested-With', 'TREMP-Client');
      if (!headers.has('Content-Type') && options.body && typeof options.body === 'string') {
        headers.set('Content-Type', 'application/json');
      }
      if (token) {
        headers.set('Authorization', `Bearer ${token}`);
      }
      const res = await fetch(url, {
        ...options,
        headers,
        credentials: 'include',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
      }
      return data as T;
    },
    [token]
  );

  const refreshSession = useCallback(async (): Promise<UserAccount | null> => {
    try {
      const res = await fetch('/api/auth/me', {
        credentials: 'include',
        headers: {
          'X-Requested-With': 'TREMP-Client',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      });
      if (!res.ok) {
        applyServerContext(null);
        return null;
      }
      const data = (await res.json()) as MeResponse;
      applyServerContext(data);
      return data.user;
    } catch {
      applyServerContext(null);
      return null;
    }
  }, [applyServerContext, token]);

  useEffect(() => {
    let active = true;
    purgeLegacyDemoStorage();

    const fallbackTimer = window.setTimeout(() => {
      if (active) setAppReady(true);
    }, 600);

    const loadRate = fetch('/api/public/exchange-rate')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { ngnPerUsd?: number | null; source?: string } | null) => {
        if (!active || !data || !('ngnPerUsd' in data)) return;
        setConfiguredNgnPerUsd(data.ngnPerUsd ?? null, data.source);
        setNgnPerUsd(getConfiguredNgnPerUsd());
      })
      .catch(() => {});

    const loadMe = fetch('/api/auth/me', {
      credentials: 'include',
      headers: { 'X-Requested-With': 'TREMP-Client' },
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: MeResponse | null) => {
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
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'TREMP-Client',
        },
        body: JSON.stringify({ email: email.trim(), password, rememberMe }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        token?: string;
        user?: UserAccount;
        error?: string;
      };
      if (!res.ok || !data.user) {
        throw new Error(data.error || 'Invalid email or password.');
      }
      if (data.token && data.user.role === 'admin') {
        setToken(data.token);
        setAdminUser(data.user);
      } else {
        setToken(null);
        setAdminUser(null);
      }
      const meRes = await fetch('/api/auth/me', {
        credentials: 'include',
        headers: {
          'X-Requested-With': 'TREMP-Client',
          ...(data.token ? { Authorization: `Bearer ${data.token}` } : {}),
        },
      });
      if (meRes.ok) {
        const me = (await meRes.json()) as MeResponse;
        applyServerContext(me);
        return me.user;
      }
      setUser(data.user);
      return data.user;
    },
    [applyServerContext]
  );

  const register = useCallback(
    async (input: RegisterInput): Promise<UserAccount> => {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'TREMP-Client',
        },
        body: JSON.stringify({
          firstName: input.firstName.trim(),
          lastName: input.lastName.trim(),
          fullName: input.fullName?.trim() || `${input.firstName.trim()} ${input.lastName.trim()}`,
          email: input.email.trim(),
          phone: input.phone.trim(),
          password: input.password,
          role: input.role,
          businessName: input.businessName?.trim() || undefined,
          representativeRole: input.representativeRole?.trim() || undefined,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        token?: string;
        user?: UserAccount;
        vendorProfile?: VendorProfile | null;
        error?: string;
      };
      if (!res.ok || !data.user) {
        throw new Error(data.error || 'Unable to create account.');
      }
      setToken(null);
      setAdminUser(null);
      const meRes = await fetch('/api/auth/me', {
        credentials: 'include',
        headers: {
          'X-Requested-With': 'TREMP-Client',
          ...(data.token ? { Authorization: `Bearer ${data.token}` } : {}),
        },
      });
      if (meRes.ok) {
        const me = (await meRes.json()) as MeResponse;
        applyServerContext(me);
        return me.user;
      }
      applyServerContext({
        user: data.user,
        vendorProfile: data.vendorProfile || null,
        subscription: null,
        unreadNotifications: 1,
        savedIds: [],
      });
      return data.user;
    },
    [applyServerContext]
  );

  const updateProfile = useCallback(
    async (patch: { firstName: string; lastName: string; phone: string }): Promise<UserAccount> => {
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
    async (role: 'estate_agent' | 'developer'): Promise<void> => {
      await apiFetch('/api/auth/account-type', {
        method: 'PATCH',
        body: JSON.stringify({ role }),
      });
      await refreshSession();
    },
    [apiFetch, refreshSession]
  );

  const logout = useCallback(async () => {
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'X-Requested-With': 'TREMP-Client',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      });
    } catch {
      // Clear local state regardless
    }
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
