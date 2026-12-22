import { DEMO_DB_NAME, DEMO_DB_VERSION, DEMO_SESSION_STORAGE_KEY } from '../auth/config';
import type {
  AuditLogEntry,
  EnquiryRecord,
  NotificationItem,
  PaymentOrder,
  PropertyListing,
  PromotionRecord,
  SupportEnquiry,
  SubscriptionRecord,
  UserAccount,
  VendorProfile,
} from '../../shared/types';

export interface DemoUserRecord extends UserAccount {
  passwordHash: string;
}

export interface DemoSessionRecord {
  tokenHash: string;
  userId: string;
  rememberMe: boolean;
  expiresAt: string;
  createdAt: string;
}

export interface DemoResetTokenRecord {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: string;
  usedAt: string | null;
  createdAt: string;
}

export interface DemoPropertyRecord extends PropertyListing {
  ownerId: string;
}

export interface DemoSavedRecord {
  id: string; // `${userId}::${propertyId}`
  userId: string;
  propertyId: string;
  createdAt: string;
}

export interface DemoKycDocRecord {
  id: string;
  vendorId: string;
  userId: string;
  docType: string;
  docLabel: string;
  fileName: string;
  mimeType: string;
  dataUrl: string;
  status: 'uploaded' | 'approved' | 'rejected';
  uploadedAt: string;
}

export interface DemoPropertyLegalDocRecord {
  id: string;
  propertyId: string;
  vendorId: string;
  userId: string;
  docType: string;
  docLabel: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  dataUrl: string;
  status: string;
  reviewerNote: string;
  createdAt: string;
}

export interface DemoVerificationAppRecord {
  id: string;
  vendorId: string;
  userId: string;
  status: string;
  rcNumber: string;
  addressDocType: string;
  notes: string;
  submittedAt: string;
  updatedAt: string;
}

export interface DemoSubscriptionRecord extends SubscriptionRecord {
  userId: string;
  demoMode: true;
}

export interface DemoOrderRecord extends PaymentOrder {
  idempotencyKey?: string;
  propertyIds?: string[];
  billingMonths?: number;
  demoMode: true;
}

export interface DemoMetaRecord {
  key: string;
  value: unknown;
}

export const DEMO_STORES = {
  users: 'users',
  profiles: 'profiles',
  sessions: 'sessions',
  resetTokens: 'reset_tokens',
  properties: 'properties',
  subscriptions: 'subscriptions',
  promotions: 'promotions',
  paymentOrders: 'payment_orders',
  verificationApplications: 'verification_applications',
  kycDocuments: 'kyc_documents',
  propertyLegalDocs: 'property_legal_docs',
  enquiries: 'enquiries',
  savedProperties: 'saved_properties',
  notifications: 'notifications',
  supportEnquiries: 'support_enquiries',
  auditLogs: 'audit_logs',
  meta: 'meta',
} as const;

export type DemoStoreName = (typeof DEMO_STORES)[keyof typeof DEMO_STORES];

let dbPromise: Promise<IDBDatabase> | null = null;

function createStores(db: IDBDatabase) {
  if (!db.objectStoreNames.contains(DEMO_STORES.users)) {
    const s = db.createObjectStore(DEMO_STORES.users, { keyPath: 'id' });
    s.createIndex('email', 'email', { unique: true });
  }
  if (!db.objectStoreNames.contains(DEMO_STORES.profiles)) {
    const s = db.createObjectStore(DEMO_STORES.profiles, { keyPath: 'id' });
    s.createIndex('userId', 'userId', { unique: true });
    s.createIndex('slug', 'slug', { unique: true });
  }
  if (!db.objectStoreNames.contains(DEMO_STORES.sessions)) {
    const s = db.createObjectStore(DEMO_STORES.sessions, { keyPath: 'tokenHash' });
    s.createIndex('userId', 'userId', { unique: false });
  }
  if (!db.objectStoreNames.contains(DEMO_STORES.resetTokens)) {
    const s = db.createObjectStore(DEMO_STORES.resetTokens, { keyPath: 'id' });
    s.createIndex('tokenHash', 'tokenHash', { unique: true });
    s.createIndex('userId', 'userId', { unique: false });
  }
  if (!db.objectStoreNames.contains(DEMO_STORES.properties)) {
    const s = db.createObjectStore(DEMO_STORES.properties, { keyPath: 'id' });
    s.createIndex('ownerId', 'ownerId', { unique: false });
    s.createIndex('vendorId', 'vendorId', { unique: false });
    s.createIndex('refCode', 'refCode', { unique: true });
    s.createIndex('status', 'status', { unique: false });
  }
  if (!db.objectStoreNames.contains(DEMO_STORES.subscriptions)) {
    const s = db.createObjectStore(DEMO_STORES.subscriptions, { keyPath: 'id' });
    s.createIndex('vendorId', 'vendorId', { unique: false });
    s.createIndex('userId', 'userId', { unique: false });
  }
  if (!db.objectStoreNames.contains(DEMO_STORES.promotions)) {
    const s = db.createObjectStore(DEMO_STORES.promotions, { keyPath: 'id' });
    s.createIndex('vendorId', 'vendorId', { unique: false });
    s.createIndex('propertyId', 'propertyId', { unique: false });
  }
  if (!db.objectStoreNames.contains(DEMO_STORES.paymentOrders)) {
    const s = db.createObjectStore(DEMO_STORES.paymentOrders, { keyPath: 'id' });
    s.createIndex('vendorId', 'vendorId', { unique: false });
    s.createIndex('reference', 'reference', { unique: true });
    s.createIndex('idempotencyKey', 'idempotencyKey', { unique: false });
  }
  if (!db.objectStoreNames.contains(DEMO_STORES.verificationApplications)) {
    const s = db.createObjectStore(DEMO_STORES.verificationApplications, { keyPath: 'id' });
    s.createIndex('vendorId', 'vendorId', { unique: false });
    s.createIndex('userId', 'userId', { unique: false });
  }
  if (!db.objectStoreNames.contains(DEMO_STORES.kycDocuments)) {
    const s = db.createObjectStore(DEMO_STORES.kycDocuments, { keyPath: 'id' });
    s.createIndex('vendorId', 'vendorId', { unique: false });
    s.createIndex('userId', 'userId', { unique: false });
  }
  if (!db.objectStoreNames.contains(DEMO_STORES.propertyLegalDocs)) {
    const s = db.createObjectStore(DEMO_STORES.propertyLegalDocs, { keyPath: 'id' });
    s.createIndex('propertyId', 'propertyId', { unique: false });
    s.createIndex('vendorId', 'vendorId', { unique: false });
    s.createIndex('userId', 'userId', { unique: false });
  }
  if (!db.objectStoreNames.contains(DEMO_STORES.enquiries)) {
    const s = db.createObjectStore(DEMO_STORES.enquiries, { keyPath: 'id' });
    s.createIndex('vendorId', 'vendorId', { unique: false });
    s.createIndex('seekerId', 'seekerId', { unique: false });
    s.createIndex('propertyId', 'propertyId', { unique: false });
  }
  if (!db.objectStoreNames.contains(DEMO_STORES.savedProperties)) {
    const s = db.createObjectStore(DEMO_STORES.savedProperties, { keyPath: 'id' });
    s.createIndex('userId', 'userId', { unique: false });
  }
  if (!db.objectStoreNames.contains(DEMO_STORES.notifications)) {
    const s = db.createObjectStore(DEMO_STORES.notifications, { keyPath: 'id' });
    s.createIndex('userId', 'userId', { unique: false });
  }
  if (!db.objectStoreNames.contains(DEMO_STORES.supportEnquiries)) {
    const s = db.createObjectStore(DEMO_STORES.supportEnquiries, { keyPath: 'id' });
    s.createIndex('userId', 'userId', { unique: false });
  }
  if (!db.objectStoreNames.contains(DEMO_STORES.auditLogs)) {
    db.createObjectStore(DEMO_STORES.auditLogs, { keyPath: 'id' });
  }
  if (!db.objectStoreNames.contains(DEMO_STORES.meta)) {
    db.createObjectStore(DEMO_STORES.meta, { keyPath: 'key' });
  }
}

export function openDemoDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('IndexedDB is not available in this browser.'));
  }

  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DEMO_DB_NAME, DEMO_DB_VERSION);
    req.onupgradeneeded = () => {
      createStores(req.result);
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };
    req.onerror = () => {
      dbPromise = null;
      reject(req.error || new Error('Failed to open local demo database.'));
    };
  });

  return dbPromise;
}

function txRequest<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Local demo database error.'));
  });
}

export async function idbGet<T>(store: DemoStoreName, key: IDBValidKey): Promise<T | undefined> {
  const db = await openDemoDb();
  const tx = db.transaction(store, 'readonly');
  return txRequest<T | undefined>(tx.objectStore(store).get(key));
}

export async function idbGetByIndex<T>(
  store: DemoStoreName,
  indexName: string,
  value: IDBValidKey
): Promise<T | undefined> {
  const db = await openDemoDb();
  const tx = db.transaction(store, 'readonly');
  return txRequest<T | undefined>(tx.objectStore(store).index(indexName).get(value));
}

export async function idbGetAll<T>(store: DemoStoreName): Promise<T[]> {
  const db = await openDemoDb();
  const tx = db.transaction(store, 'readonly');
  const result = await txRequest<T[]>(tx.objectStore(store).getAll());
  return Array.isArray(result) ? result : [];
}

export async function idbGetAllByIndex<T>(
  store: DemoStoreName,
  indexName: string,
  value: IDBValidKey
): Promise<T[]> {
  const db = await openDemoDb();
  const tx = db.transaction(store, 'readonly');
  const result = await txRequest<T[]>(tx.objectStore(store).index(indexName).getAll(value));
  return Array.isArray(result) ? result : [];
}

export async function idbPut<T>(store: DemoStoreName, value: T): Promise<void> {
  const db = await openDemoDb();
  const tx = db.transaction(store, 'readwrite');
  await txRequest(tx.objectStore(store).put(value));
}

export async function idbDelete(store: DemoStoreName, key: IDBValidKey): Promise<void> {
  const db = await openDemoDb();
  const tx = db.transaction(store, 'readwrite');
  await txRequest(tx.objectStore(store).delete(key));
}

export async function idbClearAllStores(): Promise<void> {
  const db = await openDemoDb();
  const names = Object.values(DEMO_STORES);
  const tx = db.transaction(names, 'readwrite');
  await Promise.all(names.map((name) => txRequest(tx.objectStore(name).clear())));
}

export function getStoredSessionToken(): string | null {
  try {
    return window.localStorage.getItem(DEMO_SESSION_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setStoredSessionToken(token: string | null): void {
  try {
    if (token) {
      window.localStorage.setItem(DEMO_SESSION_STORAGE_KEY, token);
    } else {
      window.localStorage.removeItem(DEMO_SESSION_STORAGE_KEY);
    }
  } catch {
    // Ignore storage access errors
  }
}

export async function resetDemoDatabase(): Promise<void> {
  await idbClearAllStores();
  setStoredSessionToken(null);
}

// Re-export convenient domain types for demo consumers
export type {
  AuditLogEntry,
  EnquiryRecord,
  NotificationItem,
  PromotionRecord,
  SupportEnquiry,
  UserAccount,
  VendorProfile,
};
