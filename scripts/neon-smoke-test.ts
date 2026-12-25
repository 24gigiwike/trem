import { createRealtimeClient, type SealedLiveQuery } from '@neon/realtime/client';
import '../src/server/loadEnv.ts';

interface NeonHealthRow {
  connected: boolean;
}

async function main() {
  const appUrl = process.env.APP_URL || 'http://localhost:3000';
  const realtimeUrl = process.env.NEON_REALTIME_URL;
  if (!realtimeUrl) {
    throw new Error('NEON_REALTIME_URL is required to run the Neon smoke test.');
  }

  const postgresResponse = await fetch(`${appUrl}/api/neon/health`);
  if (!postgresResponse.ok) {
    throw new Error(`Neon Postgres health check failed (${postgresResponse.status}).`);
  }
  console.log('Neon Postgres: connected through the app API.');

  const queryResponse = await fetch(`${appUrl}/api/neon/realtime/health-query`);
  if (!queryResponse.ok) {
    throw new Error(`Neon Realtime query sealing failed (${queryResponse.status}).`);
  }
  const { query }: { query: SealedLiveQuery<NeonHealthRow> } = await queryResponse.json();
  const client = createRealtimeClient({ url: realtimeUrl });
  const subscription = client.subscribe(query);

  try {
    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Neon Realtime subscription timed out.')), 20_000);
      subscription.onChange((snapshot) => {
        if (snapshot.status === 'error') {
          clearTimeout(timeout);
          reject(snapshot.error);
        } else if (snapshot.status === 'live') {
          clearTimeout(timeout);
          if (snapshot.data?.[0]?.connected !== true) {
            reject(new Error('Neon Realtime returned an unexpected health result.'));
            return;
          }
          resolve();
        }
      });
    });
    console.log('Neon Realtime: received a live result through the app-sealed query.');
  } finally {
    subscription.unsubscribe();
    client.close();
  }
}

main().catch((error: unknown) => {
  console.error('Neon smoke test failed:', error);
  process.exitCode = 1;
});
