import { Platform } from 'react-native';

// A private-LAN override helps physical Android testing. The production build
// always uses the fixed Kisaan origin and cannot be pointed to arbitrary hosts.
const devHost = process.env.EXPO_PUBLIC_KISAAN_DEV_API_BASE_URL;
const allowedDevHost = typeof devHost === 'string' &&
  /^http:\/\/(?:192\.168\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}):8888$/.test(devHost);
export const apiBase = __DEV__
  ? allowedDevHost ? devHost : Platform.OS === 'android' ? 'http://10.0.2.2:8888' : 'http://localhost:8888'
  : 'https://khasra.netlify.app';

export async function readApi<T>(path: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(`${apiBase}${path}`, { signal });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(body?.error || 'Khasra is temporarily unavailable.');
  }
  return response.json();
}
