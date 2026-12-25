import { Link } from 'react-router';
import { listIncidents } from '../api/cases.js';
import { List, Pager, Pills } from '../components/ui.jsx';
import { dateTime } from '../format.js';
import { useList } from '../hooks/useList.js';
import { CAUSES } from '../labels.js';

const DEFAULTS = { status: 'open' };
const STATUSES = [['open', 'Open'], ['closed', 'Closed']];

export default function Incidents() {
  const { data, error, filters, page, pages, show } = useList(listIncidents, DEFAULTS);
  return (
    <section>
      <h1 className="text-xl font-semibold">Incidents</h1>
      <p className="mt-1 mb-4 text-slate-600">Many parcels late in one place for the same reason. The agent investigates them once.</p>
      <Pills options={STATUSES} value={filters.status} onChange={(status) => show({ status })} />
      <List data={data} error={error} empty="There are no incidents here.">
        {({ _id, location, cause, carrier, createdAt }) => (
          <li key={_id}>
            <Link to={`/incidents/${_id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 hover:bg-slate-50">
              <span className="flex-1 basis-full font-medium sm:basis-0">{CAUSES[cause]} in {location}</span>
              <span className="text-sm text-slate-600">{carrier}, found {dateTime(createdAt)}</span>
            </Link>
          </li>
        )}
      </List>
      <Pager page={page} pages={pages} onPage={(next) => show({ page: next })} />
    </section>
  );
}
