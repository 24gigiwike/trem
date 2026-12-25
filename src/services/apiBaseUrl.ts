const configuredBaseUrl = String(import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');

if (configuredBaseUrl) {
  let parsedBaseUrl: URL;
  try {
    parsedBaseUrl = new URL(configuredBaseUrl);
  } catch {
    throw new Error('VITE_API_BASE_URL must be an absolute HTTP(S) URL.');
  }
  if (!['http:', 'https:'].includes(parsedBaseUrl.protocol) || parsedBaseUrl.pathname !== '/' || parsedBaseUrl.search || parsedBaseUrl.hash) {
    throw new Error('VITE_API_BASE_URL must be an HTTP(S) origin without a path, query, or fragment.');
  }
  if (
    import.meta.env.PROD &&
    parsedBaseUrl.protocol !== 'https:' &&
    !['localhost', '127.0.0.1', '::1'].includes(parsedBaseUrl.hostname)
  ) {
    throw new Error('Production VITE_API_BASE_URL must use HTTPS.');
  }
}

export function apiUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  return `${configuredBaseUrl}${path.startsWith('/') ? path : `/${path}`}`;
}
