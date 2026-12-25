import { AUTH_ADAPTER_MODE, type AuthAdapterMode } from './config';
import { handleDemoRequest } from '../demo/demoApiRouter';
import { resetDemoDatabase } from '../demo/demoDb';
import { apiUrl } from '../apiBaseUrl';
import type { PublicAccountRole, SubscriptionRecord, UserAccount, VendorProfile } from '../../shared/types';

export interface RegisterPayload {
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

export interface SessionSnapshot {
  user: UserAccount;
  vendorProfile: VendorProfile | null;
  subscription: SubscriptionRecord | null;
  unreadNotifications: number;
  savedIds: string[];
}

export interface AuthAdapter {
  readonly mode: AuthAdapterMode;
  request: <T = unknown>(url: string, options?: RequestInit, token?: string | null) => Promise<T>;
  getSession: (token?: string | null) => Promise<SessionSnapshot | null>;
  login: (email: string, password: string, rememberMe?: boolean) => Promise<{ token: string | null; user: UserAccount }>;
  register: (input: RegisterPayload) => Promise<{ token: string | null; user: UserAccount; vendorProfile: VendorProfile | null }>;
  logout: (token?: string | null) => Promise<void>;
  resetDemoData?: () => Promise<void>;
}

const localDemoAdapter: AuthAdapter = {
  mode: 'local_demo',
  request: async <T = unknown>(url: string, options: RequestInit = {}, token?: string | null): Promise<T> => {
    const headers = new Headers(options.headers || {});
    if (token && !headers.has('Authorization')) {
      headers.set('Authorization', `Bearer ${token}`);
    }
    return handleDemoRequest<T>(url, { ...options, headers });
  },
  getSession: async (token?: string | null): Promise<SessionSnapshot | null> => {
    try {
      const headers = new Headers();
      if (token) headers.set('Authorization', `Bearer ${token}`);
      return await handleDemoRequest<SessionSnapshot>('/api/auth/me', { method: 'GET', headers });
    } catch {
      return null;
    }
  },
  login: async (email: string, password: string, rememberMe = false) => {
    return handleDemoRequest<{ token: string; user: UserAccount }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: email.trim(), password, rememberMe }),
    });
  },
  register: async (input: RegisterPayload) => {
    return handleDemoRequest<{ token: string; user: UserAccount; vendorProfile: VendorProfile | null }>('/api/auth/register', {
      method: 'POST',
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
  },
  logout: async (token?: string | null) => {
    const headers = new Headers();
    if (token) headers.set('Authorization', `Bearer ${token}`);
    await handleDemoRequest('/api/auth/logout', { method: 'POST', headers }).catch(() => {});
  },
  resetDemoData: async () => {
    await resetDemoDatabase();
  },
};

const apiAuthAdapter: AuthAdapter = {
  mode: 'api',
  request: async <T = unknown>(url: string, options: RequestInit = {}, token?: string | null): Promise<T> => {
    const headers = new Headers(options.headers || {});
    headers.set('X-Requested-With', 'TREMP-Client');
    if (!headers.has('Content-Type') && options.body && typeof options.body === 'string') {
      headers.set('Content-Type', 'application/json');
    }
    if (token && !headers.has('Authorization')) {
      headers.set('Authorization', `Bearer ${token}`);
    }
    const res = await fetch(apiUrl(url), {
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
  getSession: async (token?: string | null): Promise<SessionSnapshot | null> => {
    try {
      return await apiAuthAdapter.request<SessionSnapshot>('/api/auth/me', { method: 'GET' }, token);
    } catch {
      return null;
    }
  },
  login: async (email: string, password: string, rememberMe = false) => {
    const res = await apiAuthAdapter.request<{ token?: string; user: UserAccount }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: email.trim(), password, rememberMe }),
    });
    return { token: res.token || null, user: res.user };
  },
  register: async (input: RegisterPayload) => {
    const res = await apiAuthAdapter.request<{
      token?: string;
      user: UserAccount;
      vendorProfile?: VendorProfile | null;
    }>('/api/auth/register', {
      method: 'POST',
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
    return { token: res.token || null, user: res.user, vendorProfile: res.vendorProfile || null };
  },
  logout: async (token?: string | null) => {
    await apiAuthAdapter.request('/api/auth/logout', { method: 'POST' }, token).catch(() => {});
  },
};

export const authAdapter: AuthAdapter = AUTH_ADAPTER_MODE === 'api' ? apiAuthAdapter : localDemoAdapter;
