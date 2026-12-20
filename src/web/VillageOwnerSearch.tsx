import { useEffect, useState, type FormEvent } from 'react';
import type { LiveParcel } from '../../shared/client-api';
import type { FieldVillage } from '../../shared/my-fields';
import { createVillageOwnerSearch, ownerNameLimit, ownerCoverageMessage, type VillageOwnerSearchState } from '../../shared/village-owner-search';

export function VillageOwnerSearch({ village, changeVillage, onParcel }: {
  village: FieldVillage;
  changeVillage: () => void;
  onParcel: (parcel: LiveParcel) => void;
}) {
  const [name, setName] = useState('');
  const [state, setState] = useState<VillageOwnerSearchState>({ result: null, busy: false, error: '' });
  const [search] = useState(() => createVillageOwnerSearch('', village.id, setState));
  useEffect(() => () => search.cancel(), [search]);
  const result = state.result;
  const page = result?.page;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    search.search(name);
  }

  return <>
    <button type="button" className="selection-box" onClick={changeVillage}>
      {village.name} · {village.tehsil.name} · {village.district.name} <span>Change village</span>
    </button>
    <form onSubmit={submit} className="data-card owner-filter">
      <label htmlFor="village-owner-name">Owner name</label>
      <input id="village-owner-name" type="search" className="text-input" value={name}
        onChange={event => setName(event.target.value)} maxLength={ownerNameLimit}
        placeholder="ਮਾਲਕ ਦਾ ਨਾਮ" autoComplete="off" spellCheck={false} />
      <p className="muted">Use the spelling shown in BhuNaksha.</p>
      <button type="submit" className="main-button" disabled={state.busy}>Search owners</button>
    </form>
    {state.error && <p role="alert" className="error-text">{state.error}</p>}
    {state.busy && <p role="status">Loading owner search…</p>}
    {page?.available === false && <p role="status" className="muted">{ownerCoverageMessage}</p>}
    {result?.mode === 'names' && result.page.available && <section className="results-group">
      <h2>Choose a recorded name</h2>
      {result.page.items.length === 0 && <p role="status">No matching name in the saved BhuNaksha records for this village.</p>}
      {result.page.items.map(owner => <button type="button" className="action-card"
        disabled={state.busy} key={owner.key} onClick={() => search.select(owner)}>
        <span className="action-copy"><strong>{owner.fullName}</strong></span><span aria-hidden="true">›</span>
      </button>)}
    </section>}
    {result?.mode === 'plots' && result.page.available && <section className="results-group">
      <button type="button" className="text-button" disabled={state.busy} onClick={search.back}>← Back to names</button>
      <h2 className="owner-name">{result.owner.fullName}</h2>
      <p className="muted">{village.name} · {village.district.name}</p>
      <p className="small-notice">Saved BhuNaksha records. Dates vary by parcel{page?.available && page.checkedAt
        ? ' from ' + page.checkedAt.slice(0, 10) : ''}. Confirm current ownership with the Punjab Revenue Department.</p>
      {result.page.items.length === 0 && <p role="status">No matching parcels in the saved records.</p>}
      {result.page.items.map(plot => <section className="data-card" key={plot.plotId}>
        <h3>{plot.khasra ? 'Khasra ' + plot.khasra : 'Khasra not supplied'}</h3>
        {plot.records.map((entry, index) => <p key={index}>
          Recorded share {entry.share ?? 'unavailable'}{entry.khewat && ' · Khewat ' + entry.khewat}
        </p>)}
        {plot.khasra && <button type="button" className="secondary-button" disabled={state.busy}
          onClick={() => search.open(plot, onParcel)}>View on map</button>}
      </section>)}
    </section>}
    {page?.available && page.nextOffset !== null && <button type="button" className="secondary-button"
      disabled={state.busy} onClick={search.more}>Show more</button>}
  </>;
}
