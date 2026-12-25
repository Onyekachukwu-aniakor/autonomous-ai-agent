import { Link } from 'react-router';
import { dateTime } from '../format.js';
import Badge from './Badge.jsx';

export default function TicketRow({ ticket }) {
  return (
    <li>
      <Link to={`/tickets/${ticket._id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 hover:bg-slate-50">
        <span className="min-w-0 flex-1 basis-full sm:basis-0">
          <span className="block truncate font-medium">{ticket.subject}</span>
          {ticket.requester && <span className="block truncate text-sm text-slate-600">{ticket.requester.name}</span>}
        </span>
        <span className="text-sm text-slate-600">{dateTime(ticket.updatedAt)}</span>
        <Badge status={ticket.status} />
      </Link>
    </li>
  );
}
