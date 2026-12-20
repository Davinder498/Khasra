import { readApiAt } from '../../shared/client-api';

export function readApi<T>(path: string, signal: AbortSignal) {
  return readApiAt<T>('', path, signal);
}

export function apiPath(path: string, params: Record<string, string>) {
  return path + '?' + new URLSearchParams(params);
}

export function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}
