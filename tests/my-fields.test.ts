import { afterEach, expect, it, vi } from 'vitest';
import type { LiveParcel } from '../shared/client-api';
import { loadFields, makeSavedField, readSavedFieldAt, updateFields, type FieldStorage } from '../shared/my-fields';

const village = {
  id: '565eb9e2-e822-4a13-826a-fdac55f6a2d5', name: 'Uggi',
  district: { code: '04', name: 'Jalandhar' }, tehsil: { code: '005', name: 'Nakodar' },
};
const parcel: LiveParcel = {
  villageId: village.id, plotId: '00123', khasra: '10//21', source: 'Punjab BhuNaksha (live)',
  areaRaw: null, mapAreaRaw: null, formattedAreaRaw: null, owners: [],
  ownershipAvailable: false, ownerShareScopeVerified: false, bounds: null,
  checkedAt: '2026-11-24', notice: '',
};

afterEach(() => vi.unstubAllGlobals());

it('stores one bookmark per village and plot, even when khasra numbers repeat', () => {
  let data: string | null = null;
  const storage: FieldStorage = { read: () => data, write: value => { data = value; } };
  const main = makeSavedField(village, parcel, '  ਘਰ ਵਾਲਾ ਖੇਤ  ');
  const sameKhasra = makeSavedField(village, { ...parcel, plotId: '00124' }, '');
  const nextVillage = { ...village, id: '565eb9e2-e822-4a13-826a-fdac55f6a2d6' };
  const samePlotId = makeSavedField(nextVillage, { ...parcel, villageId: nextVillage.id }, '');

  updateFields(storage, main, 'save');
  updateFields(storage, sameKhasra, 'save');
  updateFields(storage, samePlotId, 'save');
  updateFields(storage, main, 'save');
  expect(loadFields(storage)).toEqual({ fields: [main, samePlotId, sameKhasra], error: '' });
  expect(main.label).toBe('ਘਰ ਵਾਲਾ ਖੇਤ');
  expect(Object.keys(main)).toEqual(['village', 'plotId', 'khasra', 'label']);
  expect(updateFields(storage, main, 'remove')).toEqual([samePlotId, sameKhasra]);
});

it('keeps unreadable saved data intact when a write is attempted', () => {
  const write = vi.fn();
  const storage = { read: () => '{"version":2,"fields":[]}', write };
  expect(loadFields(storage)).toEqual({ fields: [], error: 'My Fields could not be read on this device.' });
  expect(() => updateFields(storage, makeSavedField(village, parcel, ''), 'save')).toThrow();
  expect(write).not.toHaveBeenCalled();
});

it('asks the live source for the exact saved plot and rejects a substituted parcel', async () => {
  const fetcher = vi.fn()
    .mockResolvedValueOnce(Response.json(parcel))
    .mockResolvedValueOnce(Response.json({ ...parcel, plotId: '00124' }));
  vi.stubGlobal('fetch', fetcher);
  const field = makeSavedField(village, parcel, '');
  const { signal } = new AbortController();
  await expect(readSavedFieldAt('https://khasra.test', field, signal)).resolves.toEqual(parcel);
  const requested = new URL(fetcher.mock.calls[0][0]);
  expect(Object.fromEntries(requested.searchParams)).toEqual({
    village: village.id, khasra: '10//21', plotId: '00123',
  });
  await expect(readSavedFieldAt('https://khasra.test', field, signal)).rejects.toThrow('did not return the saved parcel');
});
