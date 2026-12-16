export interface ExchangeRateConfig {
  ngnPerUsd: number | null;
  source: string;
}

const DEFAULT_INDICATIVE_NGN_PER_USD = 1550;

function parseConfiguredRate(raw: unknown): number | null | undefined {
  if (raw === undefined) return undefined;
  if (raw === null) return null;
  const text = String(raw).trim().toLowerCase();
  if (!text || text === 'unavailable' || text === 'none' || text === 'null' || text === 'off') {
    return null;
  }
  const num = Number(text);
  if (!Number.isFinite(num) || num <= 0) return null;
  return num;
}

function resolveInitialNgnPerUsd(): number | null {
  let envValue: unknown = undefined;

  if (typeof import.meta !== 'undefined' && (import.meta as { env?: Record<string, unknown> }).env) {
    const metaEnv = (import.meta as { env: Record<string, unknown> }).env;
    if ('VITE_NGN_PER_USD_RATE' in metaEnv) {
      envValue = metaEnv.VITE_NGN_PER_USD_RATE;
    }
  }

  if (envValue === undefined && typeof process !== 'undefined' && process.env) {
    if ('VITE_NGN_PER_USD_RATE' in process.env) {
      envValue = process.env.VITE_NGN_PER_USD_RATE;
    } else if ('NGN_PER_USD_RATE' in process.env) {
      envValue = process.env.NGN_PER_USD_RATE;
    }
  }

  const parsed = parseConfiguredRate(envValue);
  if (parsed !== undefined) {
    return parsed;
  }

  return DEFAULT_INDICATIVE_NGN_PER_USD;
}

export const EXCHANGE_RATE_CONFIG: ExchangeRateConfig = {
  ngnPerUsd: resolveInitialNgnPerUsd(),
  source: 'TREMP Central Indicative FX Config',
};

const listeners = new Set<() => void>();

export function subscribeExchangeRate(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getConfiguredNgnPerUsd(): number | null {
  const rate = EXCHANGE_RATE_CONFIG.ngnPerUsd;
  if (rate === null || !Number.isFinite(rate) || rate <= 0) {
    return null;
  }
  return rate;
}

export function setConfiguredNgnPerUsd(rate: number | null, source?: string): void {
  if (rate === null || !Number.isFinite(rate) || rate <= 0) {
    EXCHANGE_RATE_CONFIG.ngnPerUsd = null;
  } else {
    EXCHANGE_RATE_CONFIG.ngnPerUsd = rate;
  }
  if (source) {
    EXCHANGE_RATE_CONFIG.source = source;
  }
  listeners.forEach((fn) => fn());
}

export function convertNgnToUsdEstimate(amountNgn: number, ngnPerUsd: number | null = getConfiguredNgnPerUsd()): number | null {
  if (!ngnPerUsd || !Number.isFinite(ngnPerUsd) || ngnPerUsd <= 0) return null;
  if (!Number.isFinite(amountNgn) || amountNgn <= 0) return null;
  return amountNgn / ngnPerUsd;
}

export function formatUsdEstimate(amountNgn: number, ngnPerUsd: number | null = getConfiguredNgnPerUsd()): string | null {
  const usd = convertNgnToUsdEstimate(amountNgn, ngnPerUsd);
  if (usd === null) return null;

  const isSmallFee = usd < 1000;
  const formatted = usd.toLocaleString('en-US', {
    minimumFractionDigits: isSmallFee ? 2 : 0,
    maximumFractionDigits: isSmallFee ? 2 : 0,
  });

  return `≈ $${formatted} USD (est.)`;
}
