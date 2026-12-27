import { Link } from 'react-router';
import { listShipments } from '../api/shipments.js';
import ParcelTable from '../components/ParcelTable.jsx';
import Search from '../components/Search.jsx';
import { Card, ErrorText, Pager, Pills } from '../components/ui.jsx';
import { useAuth } from '../context/auth.js';
import { useList } from '../hooks/useList.js';
import { parcelGroups } from '../labels.js';

const DEFAULTS = { group: 'all', search: '' };

export default function Parcels() {
  const isAdmin = useAuth().user.role === 'admin';
  const { data, error, filters, page, pages, show } = useList(listShipments, DEFAULTS);
  return (
    <section>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="title">Parcels we’re following</h1>
          <p className="mt-1 text-muted">Every parcel, late or on time.</p>
        </div>
        {isAdmin && <Link to="/add-orders" className="rounded-xl bg-brand px-4 py-2 font-medium text-on-brand hover:bg-brand-dark">Add parcels</Link>}
      </div>
      <Search value={filters.search} hint="Order number, tracking number, name or email" onSearch={(search) => show({ ...DEFAULTS, search })} />
      <Pills options={parcelGroups(filters.search ? null : data?.counts)} value={filters.group} onChange={(group) => show({ group })} />
      <ErrorText>{error}</ErrorText>
      {!data && !error && <p className="mt-6">Loading…</p>}
      {data && <Card className="mt-4">{data.items.length ? <ParcelTable parcels={data.items} /> : <p className="py-6 text-center text-muted">No parcels here.</p>}</Card>}
      <Pager page={page} pages={pages} onPage={(next) => show({ page: next })} />
    </section>
  );
}
