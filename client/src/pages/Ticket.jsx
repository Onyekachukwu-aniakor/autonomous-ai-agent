import { useCallback } from 'react';
import { Link, useParams } from 'react-router';
import { getTicket } from '../api/tickets.js';
import Badge from '../components/Badge.jsx';
import Comment from '../components/Comment.jsx';
import EmailNotice from '../components/EmailNotice.jsx';
import TicketForm from '../components/TicketForm.jsx';
import { calendarDate, words } from '../format.js';
import { useLoad } from '../hooks/useLoad.js';

function OrderDetails({ details }) {
  const { order, shipment, stage, status, cause, closedReason } = details;
  const rows = [
    ['Order', order.orderNumber],
    ['Value', `£${(order.totalPence / 100).toFixed(2)}`],
    ['Tracking', shipment.trackingNumber],
    ['Parcel', words(shipment.status)],
    ['Promised', calendarDate(shipment.promisedDate)],
    ['Now expected', calendarDate(shipment.etaDate)],
    ['Cause', words(cause)],
    ['Agent', status === 'closed' ? `Closed: ${words(closedReason).toLowerCase()}` : words(stage)],
  ];
  return (
    <dl className="mt-4 grid grid-cols-2 gap-4 rounded-lg border border-slate-200 bg-white p-4 sm:grid-cols-4">
      {rows.map(([label, value]) => (
        <div key={label}>
          <dt className="text-sm text-slate-600">{label}</dt>
          <dd className="font-medium break-words">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export default function Ticket() {
  const { id } = useParams();
  const load = useCallback(() => getTicket(id), [id]);
  const { data, error, setData } = useLoad(load);

  return (
    <section>
      <Link to="/tickets" className="text-brand underline">All tickets</Link>
      {error && <p role="alert" className="mt-4 text-red-700">{error}</p>}
      {!data && !error && <p className="mt-4">Loading…</p>}
      {data && (
        <>
          <div className="mt-4 flex flex-wrap items-center gap-4">
            <h1 className="text-xl font-semibold">{data.ticket.subject}</h1>
            <Badge status={data.ticket.status} />
          </div>
          <p className="mb-4 text-slate-600">{data.ticket.requester.name} ({data.ticket.requester.email})</p>
          <EmailNotice mode={data.emailMode} />
          {data.case && <OrderDetails details={data.case} />}
          <ol className="my-6 space-y-3">
            {data.ticket.comments.map((comment) => <Comment key={comment._id} comment={comment} customer={data.ticket.requester.name} />)}
          </ol>
          <TicketForm key={id} ticket={data.ticket} agentActive={data.case?.status === 'open' && data.case.stage !== 'with_staff'} onChange={setData} />
        </>
      )}
    </section>
  );
}
