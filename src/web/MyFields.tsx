import { fieldKey, fieldLocation, fieldTitle, type FieldStorage, type SavedField } from '../../shared/my-fields';
import { Action } from './ParcelDetails';

const storageKey = 'kisaan-my-fields';
export const fieldStorage: FieldStorage = {
  read: () => localStorage.getItem(storageKey),
  write: data => localStorage.setItem(storageKey, data),
};

export function MyFields({ fields, error, opening, open, remove, find }: {
  fields: SavedField[];
  error: string;
  opening: boolean;
  open: (field: SavedField) => void;
  remove: (field: SavedField) => void;
  find: () => void;
}) {
  return <main className="scroll-page">
    <div className="content-width search-content">
      {error && <p className="error-text" role="alert">{error}</p>}
      {opening && <p role="status">Opening field from BhuNaksha…</p>}
      {fields.length === 0 && !error && <section className="data-card">
        <h2>No saved fields yet</h2>
        <p className="muted">Open a parcel’s land details and choose Save this field.</p>
        <button type="button" className="main-button" onClick={find}>Find a field</button>
      </section>}
      {fields.map(field => <div key={fieldKey(field.village.id, field.plotId)} className="saved-field">
        <Action icon="▱" title={fieldTitle(field)}
          sub={fieldLocation(field) + (field.label ? ' · Khasra ' + field.khasra : '')}
          onClick={() => open(field)} disabled={opening} />
        <button type="button" className="text-button field-remove" disabled={opening}
          aria-label={'Remove ' + fieldTitle(field)} onClick={() => remove(field)}>Remove</button>
      </div>)}
    </div>
  </main>;
}
