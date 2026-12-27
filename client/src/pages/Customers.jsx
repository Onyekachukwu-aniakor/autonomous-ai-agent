import { Link } from 'react-router';
import { listCustomers } from '../api/customers.js';
import Search from '../components/Search.jsx';
import { List, Pager } from '../components/ui.jsx';
import { fullName } from '../format.js';
import { useList } from '../hooks/useList.js';

const DEFAULTS = { search: '' };

export default function Customers() {
  const { data, error, filters, page, pages, show } = useList(listCustomers, DEFAULTS);
  return (
    <section>
      <h1 className="title">Customers</h1>
      <p className="mt-1 mb-4 text-muted">Open one to correct their details or stop their updates.</p>
      <Search value={filters.search} hint="Name, email, order or tracking number" onSearch={(search) => show({ search })} />
      <List data={data} error={error} empty="No customers were found.">
        {(customer) => (
          <li key={customer._id}>
            <Link to={`/customers/${customer._id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 hover:bg-soft">
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{fullName(customer)}</span>
                <span className="block truncate text-sm text-muted">{customer.email}</span>
              </span>
              {!customer.acceptsUpdates && <span className="rounded-full bg-warn-soft px-3 py-1 text-sm font-medium text-warn">No updates</span>}
            </Link>
          </li>
        )}
      </List>
      <Pager page={page} pages={pages} onPage={(next) => show({ page: next })} />
    </section>
  );
}
