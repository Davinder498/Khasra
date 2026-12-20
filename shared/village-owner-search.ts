import { readApiAt, type LiveParcel } from './client-api';

export interface OwnerCandidate { key: string; fullName: string }
export interface OwnerPlot {
  plotId: string;
  khasra: string;
  records: { share: string | null; khewat: string | null }[];
}
export type OwnerCriteria = { name: string } | { ownerKey: string };
export type OwnerPage<T> = { available: false } | {
  available: true;
  checkedAt: string | null;
  items: T[];
  nextOffset: number | null;
};

export const ownerNameLimit = 120;
export const ownerKeyPattern = /^[0-9a-f]{64}$/;
export const ownerCoverageMessage = 'Owner search is not available yet for this village. You can still open a parcel’s Ownership tab from the map.';

export function ownerSearchName(value: string) {
  const name = value.normalize('NFC').trim().replace(/\s+/gu, ' ');
  return name.length >= 2 && name.length <= ownerNameLimit &&
    /^[\p{L}\p{M}\p{N} .’'()\-/\u200c\u200d]+$/u.test(name) && /\p{L}/u.test(name) ? name : null;
}

export async function readVillageOwners<T extends OwnerCandidate | OwnerPlot>(
  base: string, village: string, criteria: OwnerCriteria, offset: number, signal: AbortSignal,
): Promise<OwnerPage<T>> {
  const response = await fetch(base + '/api/punjab/village-owners', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ village, ...criteria, offset }),
    signal,
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data?.error || 'Owner search is temporarily unavailable.');
  return data;
}

export async function readOwnerPlot(base: string, village: string, plot: OwnerPlot, signal: AbortSignal) {
  const found = await readApiAt<LiveParcel>(base, '/api/punjab/parcel-detail?village=' + encodeURIComponent(village) +
    '&khasra=' + encodeURIComponent(plot.khasra) + '&plotId=' + encodeURIComponent(plot.plotId), signal);
  if (found?.villageId !== village || found.plotId !== plot.plotId || found.khasra !== plot.khasra) {
    throw new Error('BhuNaksha did not return the selected parcel.');
  }
  return found;
}

type NamesResult = { mode: 'names'; query: string; page: OwnerPage<OwnerCandidate> };
type PlotsResult = { mode: 'plots'; owner: OwnerCandidate; page: OwnerPage<OwnerPlot> };
export interface VillageOwnerSearchState {
  result: NamesResult | PlotsResult | null;
  busy: boolean;
  error: string;
}

export function createVillageOwnerSearch(
  base: string, village: string, setState: (state: VillageOwnerSearchState) => void,
) {
  let state: VillageOwnerSearchState = { result: null, busy: false, error: '' };
  let previousNames: NamesResult | null = null;
  let controller: AbortController | null = null;

  function update(patch: Partial<VillageOwnerSearchState>) {
    state = { ...state, ...patch };
    setState(state);
  }

  async function run(task: (signal: AbortSignal) => Promise<void>) {
    if (state.busy) return;
    const request = new AbortController();
    controller = request;
    const timer = setTimeout(() => {
      if (request.signal.aborted) return;
      request.abort();
      update({ busy: false, error: 'The request timed out. Please try again.' });
    }, 15000);
    update({ busy: true, error: '' });
    try {
      await task(request.signal);
    } catch (cause) {
      if (!request.signal.aborted) update({
        error: cause instanceof Error ? cause.message : 'Owner search is temporarily unavailable.',
      });
    } finally {
      clearTimeout(timer);
      if (!request.signal.aborted) update({ busy: false });
    }
  }

  async function names(query: string, offset = 0) {
    const prior = offset && state.result?.mode === 'names' ? state.result.page : null;
    if (!offset) update({ result: null });
    await run(async signal => {
      const page = await readVillageOwners<OwnerCandidate>(base, village, { name: query }, offset, signal);
      if (signal.aborted) return;
      if (page.available && prior?.available) page.items = [...prior.items, ...page.items];
      update({ result: { mode: 'names', query, page } });
    });
  }

  async function plots(owner: OwnerCandidate, offset = 0) {
    const prior = offset && state.result?.mode === 'plots' ? state.result.page : null;
    await run(async signal => {
      const page = await readVillageOwners<OwnerPlot>(base, village, { ownerKey: owner.key }, offset, signal);
      if (signal.aborted) return;
      if (page.available && prior?.available) page.items = [...prior.items, ...page.items];
      update({ result: { mode: 'plots', owner, page } });
    });
  }

  return {
    search(text: string) {
      if (state.busy) return;
      previousNames = null;
      const query = ownerSearchName(text);
      if (!query) {
        update({ result: null, error: 'Enter at least two characters from a name.' });
        return;
      }
      void names(query);
    },
    select(owner: OwnerCandidate) {
      if (state.busy || state.result?.mode !== 'names') return;
      previousNames = state.result;
      void plots(owner);
    },
    more() {
      const result = state.result;
      if (!result?.page.available || result.page.nextOffset === null) return;
      if (result.mode === 'names') void names(result.query, result.page.nextOffset);
      else void plots(result.owner, result.page.nextOffset);
    },
    back() {
      if (!state.busy) update({ result: previousNames, error: '' });
    },
    open(plot: OwnerPlot, onParcel: (parcel: LiveParcel) => void) {
      void run(async signal => {
        const parcel = await readOwnerPlot(base, village, plot, signal);
        if (!signal.aborted) onParcel(parcel);
      });
    },
    cancel() { controller?.abort(); },
  };
}
