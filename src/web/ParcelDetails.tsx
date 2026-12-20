import { useState } from 'react';
import { matchingOwners, ownerQueryLimit } from '../../shared/owner-search';
import { fieldNameLimit, type SavedField } from '../../shared/my-fields';
import { formatEstimatedMapArea, type LiveParcel } from '../../shared/client-api';

export const dateOnly = (date: string | null | undefined) => date?.slice(0, 10) ?? 'Unknown';

export function Action({ title, sub, icon, onClick, disabled }: {
  title: string; sub: string; icon: string; onClick: () => void; disabled?: boolean;
}) {
  return <button type="button" className="action-card" onClick={onClick} disabled={disabled}>
    <span className="action-icon" aria-hidden="true">{icon}</span>
    <span className="action-copy"><strong>{title}</strong><span>{sub}</span></span>
    <span className="chevron" aria-hidden="true">›</span>
  </button>;
}

function InfoRow({ label, value }: { label: string; value: string | number | null | undefined }) {
  return <div className="info-row"><dt>{label}</dt><dd>{value === '' ? 'Not available' : value ?? 'Not available'}</dd></div>;
}

export function ParcelDetails({ parcel, hasKaram, onMap, savedField, saveField, openFields, initialTab }: {
  parcel: LiveParcel; hasKaram: boolean; onMap: (showKaram: boolean) => void;
  savedField: SavedField | undefined;
  saveField: (label: string) => boolean;
  openFields: () => void;
  initialTab: 'details' | 'owners';
}) {
  const tabs = [
    { id: 'details', title: 'Land details' }, { id: 'owners', title: 'Ownership' }, { id: 'more', title: 'More' },
  ] as const;
  const [tab, setTab] = useState<typeof tabs[number]['id']>(initialTab);
  const [ownerName, setOwnerName] = useState('');
  const [naming, setNaming] = useState(false);
  const [label, setLabel] = useState('');
  const [saveFailed, setSaveFailed] = useState(false);
  const mapAreaEstimate = formatEstimatedMapArea(parcel.estimatedMapAreaSqFt);

  return <main className="scroll-page">
    <div className="content-width detail-content">
      <div className="detail-tabs" aria-label="Parcel information">
        {tabs.map(item => <button key={item.id} type="button" aria-pressed={tab === item.id}
          onClick={() => setTab(item.id)}>{item.title}</button>)}
      </div>
      {tab === 'details' && <>
        <section className="details-highlight">
          <p className="section-label">BhuNaksha parcel</p>
          <h2>{parcel.khasra}</h2>
          <p className="muted">Source-reported area: {parcel.areaRaw ?? 'Not available'}</p>
          <p className="small-notice">The source does not independently confirm the unit or legal area.</p>
        </section>
        {savedField ? <Action icon="✓" title="Saved to My Fields" sub="ਮੇਰੇ ਖੇਤ · View saved fields" onClick={openFields} />
          : naming ? <form className="data-card field-form" onSubmit={event => {
            event.preventDefault();
            if (saveField(label)) setNaming(false);
            else setSaveFailed(true);
          }}>
            <label htmlFor="field-label" className="section-label">Field name (optional) · ਖੇਤ ਦਾ ਨਾਮ</label>
            <input id="field-label" className="text-input" value={label} maxLength={fieldNameLimit}
              onChange={event => setLabel(event.target.value)} />
            {saveFailed && <p className="error-text" role="alert">This field could not be saved on this device. Please retry.</p>}
            <button type="submit" className="main-button">Save · ਸੰਭਾਲੋ</button>
            <button type="button" className="secondary-button" onClick={() => setNaming(false)}>Cancel</button>
          </form>
          : <Action icon="▱" title="Save this field · ਖੇਤ ਸੰਭਾਲੋ" sub="Add to My Fields" onClick={() => {
            setLabel(''); setSaveFailed(false); setNaming(true);
          }} />}
        <dl className="data-card">
          <InfoRow label="Khasra number" value={parcel.khasra} />
          <InfoRow label="Map area (BhuNaksha value)" value={parcel.mapAreaRaw} />
          <InfoRow label="Estimated map area" value={mapAreaEstimate} />
          <InfoRow label="Formatted area (source)" value={parcel.formattedAreaRaw} />
          <InfoRow label="Khewat" value={parcel.owners[0]?.khewat} />
          <InfoRow label="Number of ownership entries" value={parcel.owners.length} />
        </dl>
        {mapAreaEstimate && <p className="small-notice">Square-foot estimate from the mapped boundary. Verify the recorded area with the Punjab Revenue Department.</p>}
        <Action title="Original Karam annotations" icon="📏"
          sub={hasKaram ? 'View original BhuNaksha Karam labels on the map' : 'Original Karam markings may not be available for this village'}
          onClick={() => onMap(true)} />
        <button type="button" className="secondary-button" onClick={() => onMap(false)}>← Show parcel on cadastral map</button>
      </>}
      {tab === 'owners' && <>
        <h2>Ownership · Khasra {parcel.khasra}</h2>
        {!parcel.ownershipAvailable ? <section className="data-card">
          <h3>Ownership data unavailable</h3>
          <p className="muted">BhuNaksha did not provide ownership entries for this parcel.</p>
        </section> : <OwnershipEntries parcel={parcel} name={ownerName} onNameChange={setOwnerName} />}
        <p className="small-notice">Shares are shown exactly as supplied. Their scope may be a revenue holding, not the selected parcel. Do not assume they add up to 100%.</p>
      </>}
      {tab === 'more' && <section className="data-card">
        <dl>
          <InfoRow label="Source" value="Punjab BhuNaksha (live)" />
          <InfoRow label="Last checked by Kisaan" value={dateOnly(parcel.checkedAt)} />
          <InfoRow label="Original plot ID" value={parcel.plotId} />
        </dl>
        <p className="small-notice">{parcel.notice}</p>
      </section>}
      <p className="small-notice">Live Punjab BhuNaksha · Retrieved {dateOnly(parcel.checkedAt)}. Confirm current ownership with the Punjab Revenue Department.</p>
    </div>
  </main>;
}

function OwnershipEntries({ parcel, name, onNameChange }: {
  parcel: LiveParcel;
  name: string;
  onNameChange: (value: string) => void;
}) {
  const matches = matchingOwners(parcel.owners, name);
  return <>
    <section className="data-card owner-filter">
      <label htmlFor="owner-name">Search owner or family name</label>
      <input type="search" id="owner-name" className="text-input" value={name}
        maxLength={ownerQueryLimit} placeholder="ਮਾਲਕ ਦਾ ਨਾਮ" autoComplete="off" spellCheck={false}
        onChange={event => onNameChange(event.target.value)} />
      <p className="muted">Use the spelling shown in BhuNaksha.</p>
      {name && <button type="button" className="text-button" onClick={() => onNameChange('')}>Clear name search</button>}
    </section>
    <p className="muted" role="status">{matches.length === 0 ? 'No matching owner name in this parcel’s entries.'
      : `Showing ${matches.length} of ${parcel.owners.length} BhuNaksha entries`}</p>
    {matches.map(({ owner, number }) => <section className="data-card" key={number}>
      <p className="owner-index">Owner entry {number}</p>
      <h3 className="owner-name">{owner.fullName}</h3>
      <dl>
        <InfoRow label="Recorded share" value={owner.share} />
        <InfoRow label="Khewat number" value={owner.khewat} />
        <InfoRow label="Recorded field area" value={owner.fieldArea} />
        <InfoRow label="Land type" value={owner.landType} />
      </dl>
    </section>)}
  </>;
}
