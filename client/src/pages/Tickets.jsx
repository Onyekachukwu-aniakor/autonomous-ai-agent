import { useCallback } from 'react';
import { Link, useSearchParams } from 'react-router';
import { listTickets } from '../api/tickets.js';
import Badge from '../components/Badge.jsx';
import EmailNotice from '../components/EmailNotice.jsx';
import { useLoad } from '../hooks/useLoad.js';
import { dateTime } from '../format.js';

const LIMIT = 20;
const FILTERS = [
  ['open', 'Needs a reply'],
  ['pending', 'Waiting for customer'],
  ['new', 'New'],
  ['solved', 'Solved'],
  ['', 'All'],
];

export default function Tickets() {
  const [params, setParams] = useSearchParams();
  const status = params.get('status') ?? '';
  const page = Math.max(1, Number.parseInt(params.get('page'), 10) || 1);
  const load = useCallback(() => listTickets({ page, limit: LIMIT, ...(status && { status }) }), [page, status]);
  const { data, error } = useLoad(load);
  const show = (next) => setParams(Object.fromEntries(Object.entries({ status, page: 1, ...next }).filter(([, value]) => value && value !== 1)));
  const pages = data ? Math.max(1, Math.ceil(data.total / LIMIT)) : 1;

  return (
    <section>
      <EmailNotice mode={data?.emailMode} />
      <h1 className="text-xl font-semibold">Tickets</h1>
      <div className="mt-4 flex flex-wrap gap-2">
        {FILTERS.map(([value, label]) => (
          <button
            key={value}
            type="button"
            aria-pressed={status === value}
            onClick={() => show({ status: value })}
            className={`cursor-pointer rounded-full border px-3 py-1 text-sm ${status === value ? 'border-brand bg-brand text-white' : 'border-slate-300 bg-white hover:border-brand'}`}
          >
            {label}
            {value === 'open' && data ? ` (${data.waiting})` : ''}
          </button>
        ))}
      </div>
      {error && <p role="alert" className="mt-4 text-red-700">{error}</p>}
      {!data && !error && <p className="mt-6">Loading…</p>}
      {data?.items.length === 0 && <p className="mt-6 text-slate-600">There are no tickets here.</p>}
      {data?.items.length > 0 && (
        <ul className="mt-4 divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
          {data.items.map((ticket) => (
            <li key={ticket._id}>
              <Link to={`/tickets/${ticket._id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 hover:bg-slate-50">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{ticket.subject}</span>
                  <span className="block truncate text-sm text-slate-600">{ticket.requester.name}</span>
                </span>
                <span className="text-sm text-slate-600">{dateTime(ticket.updatedAt)}</span>
                <Badge status={ticket.status} />
              </Link>
            </li>
          ))}
        </ul>
      )}
      {(pages > 1 || page > 1) && (
        <div className="mt-4 flex items-center gap-4">
          <button type="button" disabled={page <= 1} onClick={() => show({ page: page - 1 })} className="cursor-pointer text-brand underline disabled:cursor-default disabled:text-slate-400">Previous</button>
          <span className="text-sm">Page {page} of {pages}</span>
          <button type="button" disabled={page >= pages} onClick={() => show({ page: page + 1 })} className="cursor-pointer text-brand underline disabled:cursor-default disabled:text-slate-400">Next</button>
        </div>
      )}
    </section>
  );
}
