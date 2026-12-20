import { readApiAt, type LiveParcel } from './client-api';
import type { Village } from './villages';

export type FieldVillage = Pick<Village, 'id' | 'name' | 'district' | 'tehsil'>;

export interface SavedField {
  village: FieldVillage;
  plotId: string;
  khasra: string;
  label: string;
}

export const fieldNameLimit = 60;

export function fieldKey(villageId: string, plotId: string) {
  return villageId + ':' + plotId;
}

export function fieldTitle(field: SavedField) {
  return field.label || 'Khasra ' + field.khasra;
}

export function fieldLocation(field: SavedField) {
  return [field.village.name, field.village.tehsil.name, field.village.district.name].join(' · ');
}

export function makeSavedField(village: FieldVillage, parcel: LiveParcel, label: string): SavedField {
  if (village.id !== parcel.villageId) throw new Error('The parcel does not match this village.');
  return {
    village: {
      id: village.id, name: village.name,
      district: { code: village.district.code, name: village.district.name },
      tehsil: { code: village.tehsil.code, name: village.tehsil.name },
    },
    plotId: parcel.plotId,
    khasra: parcel.khasra,
    label: label.trim().slice(0, fieldNameLimit),
  };
}

function validRegion(value: unknown): value is FieldVillage['district'] {
  return typeof value === 'object' && value !== null && 'code' in value && 'name' in value &&
    typeof value.code === 'string' && typeof value.name === 'string';
}

function validField(value: unknown): value is SavedField {
  if (typeof value !== 'object' || value === null) return false;
  const { village, plotId, khasra, label } = value as Partial<SavedField>;
  return typeof village?.id === 'string' && typeof village.name === 'string' &&
    validRegion(village.district) && validRegion(village.tehsil) &&
    typeof plotId === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(plotId) &&
    typeof khasra === 'string' && khasra.length > 0 && khasra.length <= 100 &&
    typeof label === 'string' && label.length <= fieldNameLimit;
}

export interface FieldStorage {
  read: () => string | null;
  write: (data: string) => void;
}

function readFields(storage: FieldStorage): SavedField[] {
  const raw = storage.read();
  if (raw === null) return [];
  const data = JSON.parse(raw);
  if (data?.version !== 1 || !Array.isArray(data.fields) || !data.fields.every(validField)) {
    throw new Error('Could not read saved fields.');
  }
  return data.fields;
}

export function loadFields(storage: FieldStorage): { fields: SavedField[]; error: string } {
  try {
    return { fields: readFields(storage), error: '' };
  } catch {
    return { fields: [], error: 'My Fields could not be read on this device.' };
  }
}

export function updateFields(storage: FieldStorage, field: SavedField, action: 'save' | 'remove') {
  const fields = readFields(storage).filter(item =>
    fieldKey(item.village.id, item.plotId) !== fieldKey(field.village.id, field.plotId));
  if (action === 'save') fields.unshift(field);
  storage.write(JSON.stringify({ version: 1, fields }));
  return fields;
}

export async function readSavedFieldAt(base: string, field: SavedField, signal: AbortSignal) {
  const parcel = await readApiAt<LiveParcel>(base,
    '/api/punjab/parcel-detail?village=' + encodeURIComponent(field.village.id) +
    '&khasra=' + encodeURIComponent(field.khasra) + '&plotId=' + encodeURIComponent(field.plotId), signal);
  if (!parcel || parcel.villageId !== field.village.id || parcel.plotId !== field.plotId ||
      parcel.khasra !== field.khasra) {
    throw new Error('BhuNaksha did not return the saved parcel.');
  }
  return parcel;
}
