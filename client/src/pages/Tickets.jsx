import { listTickets } from '../api/tickets.js';
import Search from '../components/Search.jsx';
import TicketRow from '../components/TicketRow.jsx';
import { List, Pager, Pills } from '../components/ui.jsx';
import { useList } from '../hooks/useList.js';

const DEFAULTS = { status: '', search: '' };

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
      <Search value={filters.search} hint="Order number, tracking number, name, email or subject" onSearch={(search) => show({ search, status: '' })} />
      <Pills options={options} value={filters.status} onChange={(status) => show({ status })} />
      <List data={data} error={error} empty="There are no tickets here.">
        {(ticket) => <TicketRow key={ticket._id} ticket={ticket} />}
      </List>
      <Pager page={page} pages={pages} onPage={(next) => show({ page: next })} />
    </section>
  );
}
