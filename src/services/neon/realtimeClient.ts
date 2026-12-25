import { createRealtimeClient } from '@neon/realtime/client';
import type { SealedLiveQuery } from '@neon/realtime/client';
import { apiUrl } from '../apiBaseUrl';

export interface NeonHealthRow {
  connected: boolean;
}

let client: ReturnType<typeof createRealtimeClient> | undefined;

export function getNeonRealtimeClient() {
  const url = import.meta.env.VITE_NEON_REALTIME_URL;
  if (!url) {
    throw new Error('VITE_NEON_REALTIME_URL is required to subscribe to Neon Realtime.');
  }
  client ??= createRealtimeClient({ url });
  return client;
}

export async function getNeonHealthQuery(): Promise<SealedLiveQuery<NeonHealthRow>> {
  const response = await fetch(apiUrl('/api/neon/realtime/health-query'), { credentials: 'include' });
  if (!response.ok) {
    throw new Error(`Could not load the Neon Realtime health query (${response.status}).`);
  }
  const result: { query: SealedLiveQuery<NeonHealthRow> } = await response.json();
  return result.query;
}
