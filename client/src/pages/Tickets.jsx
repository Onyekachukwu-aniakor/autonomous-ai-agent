import { Link } from 'react-router';
import { listTickets } from '../api/tickets.js';
import Badge from '../components/Badge.jsx';
import { List, Pager, Pills } from '../components/ui.jsx';
import { dateTime } from '../format.js';
import { useList } from '../hooks/useList.js';

const DEFAULTS = { status: '' };

export default function Tickets() {
  const { data, error, filters, page, pages, show } = useList(listTickets, DEFAULTS);
  const options = [
    ['open', `Needs a reply${data ? ` (${data.waiting})` : ''}`],
    ['pending', 'Waiting for customer'],
    ['new', 'New'],
    ['solved', 'Solved'],
    ['', 'All'],
  ];

  return (
    <section>
      <h1 className="mb-4 text-xl font-semibold">Tickets</h1>
      <Pills options={options} value={filters.status} onChange={(status) => show({ status })} />
      <List data={data} error={error} empty="There are no tickets here.">
        {(ticket) => (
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
        )}
      </List>
      <Pager page={page} pages={pages} onPage={(next) => show({ page: next })} />
    </section>
  );
}
