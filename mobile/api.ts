// Default to Khasra's deployed API for real-device development; local
// LAN testing remains opt-in via an explicitly allowed private IPv4 host.
// Production builds cannot be redirected to arbitrary hosts.
const devHost = process.env.EXPO_PUBLIC_KISAAN_DEV_API_BASE_URL;
const allowedDevHost = typeof devHost === 'string' &&
  /^http:\/\/(?:192\.168\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}):8888$/.test(devHost);
export const apiBase = __DEV__ && allowedDevHost
  ? devHost
  : 'https://khasra.netlify.app';

export async function readApi<T>(path: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(`${apiBase}${path}`, { signal });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(body?.error || 'Khasra is temporarily unavailable.');
  }
  return response.json();
}
