/**
 * Explicit Authentication & Data Adapter Configuration.
 *
 * Production deployments must explicitly set VITE_AUTH_ADAPTER=api.
 *
 * Default is 'local_demo' so the application works immediately for investor
 * demonstrations across any hosting environment using persistent IndexedDB
 * storage and Web Crypto PBKDF2 password hashing — with ZERO external auth
 * dependencies and ZERO hardcoded demo user accounts.
 */
export type AuthAdapterMode = 'local_demo' | 'api';

function resolveAuthAdapterMode(): AuthAdapterMode {
  const configured =
    typeof import.meta !== 'undefined' && import.meta.env
      ? String(import.meta.env.VITE_AUTH_ADAPTER || '').trim().toLowerCase()
      : '';
  if (configured === 'api' || configured === 'production') {
    return 'api';
  }
  if (configured === 'local_demo') {
    return 'local_demo';
  }
  if (import.meta.env.PROD) {
    throw new Error('Production builds must explicitly set VITE_AUTH_ADAPTER=api.');
  }
  return 'local_demo';
}

export const AUTH_ADAPTER_MODE: AuthAdapterMode = resolveAuthAdapterMode();

export function isLocalDemoMode(): boolean {
  return AUTH_ADAPTER_MODE === 'local_demo';
}

export const DEMO_SESSION_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours default
export const DEMO_REMEMBER_ME_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days when "Keep me signed in" is checked
export const DEMO_SESSION_STORAGE_KEY = 'tremp_demo_session_ref_v1';
export const DEMO_DB_NAME = 'tremp_demo_db_v1';
export const DEMO_DB_VERSION = 2;
