import type { KaramAvailability, Village, VillageMap, VillageResults, BrowseResults } from '../shared/villages';

export class ApiError extends Error {
  constructor(message: string, readonly status: number) { super(message); this.name = 'ApiError'; }
}
async function request<T>(path: string, init: RequestInit = {}, timeoutMs = 20_000): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const signal = init.signal ? AbortSignal.any([controller.signal, init.signal]) : controller.signal;
    const response = await fetch(path, { ...init, credentials: 'same-origin', signal });
    if (!response.ok) {
      const body = await response.json().catch(() => null);
      throw new ApiError(typeof body?.error === 'string' ? body.error : 'Khasra could not complete the request.', response.status);
    }
    return await response.json() as T;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (init.signal?.aborted || controller.signal.aborted) throw new ApiError('Request cancelled or timed out. Retry when your connection is stable.', 408);
    throw new ApiError('Khasra could not be reached. Check your connection and retry.', 0);
  } finally { clearTimeout(timer); }
}
export const searchVillages = (q: string, signal?: AbortSignal) => request<VillageResults>('/api/villages?' + new URLSearchParams({ q }), signal ? { signal } : {});
export const browseVillages = (district: string | null, tehsil: string | null, page: number, signal?: AbortSignal) => {
  const p = new URLSearchParams(); if (district) p.set('district', district); if (tehsil) p.set('tehsil', tehsil); if (district) p.set('page', String(page));
  return request<BrowseResults>('/api/villages/browse?' + p, signal ? { signal } : {});
};
export const getVillageMap = (id: string, signal?: AbortSignal) => request<VillageMap>('/api/villages/map?village=' + encodeURIComponent(id), signal ? { signal } : {}, 30_000);
export const getKaramAvailability = (id: string, signal?: AbortSignal) => request<KaramAvailability>('/api/villages/karam?village=' + encodeURIComponent(id), signal ? { signal } : {});
export type KhasraMatch = { plotId: string; khasra: string };
export type KhasraSearch = { source: string; results: KhasraMatch[]; count: number; checkedAt: string; villageId: string };
export type Owner = { fullName: string; share: string | null; khewat: string | null; landType: string | null; fieldArea: string | null };
export type LiveParcel = { source: string; plotId: string; khasra: string; areaRaw: string | null; mapAreaRaw: string | null; formattedAreaRaw: string | null; owners: Owner[]; ownershipAvailable: boolean; ownerShareScopeVerified: false; bounds: [number, number, number, number] | null; checkedAt: string; notice: string; villageId: string };
export const searchKhasra = (id: string, khasra: string, signal?: AbortSignal) => request<KhasraSearch>('/api/punjab/parcel-search?' + new URLSearchParams({ village: id, khasra }), signal ? { signal } : {});
export const parcelDetails = (id: string, match: KhasraMatch, signal?: AbortSignal) => request<LiveParcel>('/api/punjab/parcel-detail?' + new URLSearchParams({ village: id, khasra: match.khasra, plotId: match.plotId }), signal ? { signal } : {});
export const parcelAt = (id: string, lon: number, lat: number, signal?: AbortSignal) => request<LiveParcel | { status: 'no_parcel'; message: string }>('/api/punjab/parcel-at?' + new URLSearchParams({ village: id, lon: lon.toFixed(7), lat: lat.toFixed(7) }), signal ? { signal } : {});
export type AccountUser = { id: string; email: string | null; email_confirmed_at: string | null };
export type SavedVillage = { village_id: string; created_at: string; village_directory: { name_display: string; english_auto: string; village_code: string; district_name_raw: string; tehsil_name_raw: string } };
export const getAccount = (signal?: AbortSignal) => request<{ user: AccountUser | null }>('/api/auth', signal ? { signal } : {});
export const accountAction = <T = Record<string, unknown>>(action: string, data: Record<string, unknown> = {}) => request<T>('/api/auth', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action, ...data }) });
export const getSavedVillages = () => request<{ villages: SavedVillage[] }>('/api/saved-villages');
export const saveVillage = (id: string) => request<{ ok: true }>('/api/saved-villages', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ villageId: id }) });
export const removeSavedVillage = (id: string) => request<{ ok: true }>('/api/saved-villages?village=' + encodeURIComponent(id), { method: 'DELETE' });
export type { Village };
