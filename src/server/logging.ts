function safeErrorDetails(error: unknown): { name: string; code?: string } {
  if (typeof error !== 'object' || error === null) return { name: 'UnknownError' };

  const record = error as { name?: unknown; code?: unknown };
  const name =
    typeof record.name === 'string' && /^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(record.name)
      ? record.name
      : 'Error';
  const code =
    typeof record.code === 'string' && /^[A-Z0-9_]{2,20}$/.test(record.code)
      ? record.code
      : undefined;

  return code ? { name, code } : { name };
}

export function logSafeError(message: string, error: unknown): void {
  console.error(message, safeErrorDetails(error));
}
