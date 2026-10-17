import { Platform } from 'react-native';

export const apiBase = __DEV__
  ? Platform.OS === 'android' ? 'http://10.0.2.2:8888' : 'http://localhost:8888'
  : 'https://khasra.netlify.app';

export async function readApi<T>(path: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(`${apiBase}${path}`, { signal });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(body?.error || 'Khasra is temporarily unavailable.');
  }
  return response.json();
}
