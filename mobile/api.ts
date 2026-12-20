import { readApiAt } from '../shared/client-api';

// Default to Khasra's deployed API for real-device development; local
// LAN testing remains opt-in via an explicitly allowed private IPv4 host.
// Production builds cannot be redirected to arbitrary hosts.
const devHost = process.env.EXPO_PUBLIC_KISAAN_DEV_API_BASE_URL;
const allowedDevHost = typeof devHost === 'string' &&
  /^http:\/\/(?:192\.168\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}):8888$/.test(devHost);
export const apiBase = __DEV__ && allowedDevHost
  ? devHost
  : 'https://khasra.netlify.app';

export function readApi<T>(path: string, signal: AbortSignal) {
  return readApiAt<T>(apiBase, path, signal);
}
