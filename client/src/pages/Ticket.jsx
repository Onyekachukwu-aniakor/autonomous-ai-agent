import { useCallback } from 'react';
import { Link, useParams } from 'react-router';
import { getTicket } from '../api/tickets.js';
import Badge from '../components/Badge.jsx';
import Comment from '../components/Comment.jsx';
import TicketForm from '../components/TicketForm.jsx';
import { Card, Details, ErrorText } from '../components/ui.jsx';
import { useWaiting } from '../context/waiting.js';
import { calendarDate, pounds } from '../format.js';
import { useLoad } from '../hooks/useLoad.js';
import { CAUSES, PARCELS, caseState } from '../labels.js';

function OrderDetails({ details }) {
  const { _id, order, shipment, cause } = details;
  return (
    <Card className="mt-4">
      <Details
        rows={[
          ['Order', order.orderNumber],
          ['Value', pounds(order.totalPence)],
          ['Tracking', shipment.trackingNumber],
          ['Parcel', PARCELS[shipment.status]],
          ['Promised', calendarDate(shipment.promisedDate)],
          ['Now expected', calendarDate(shipment.etaDate)],
          ['Cause', CAUSES[cause]],
          ['Case', caseState(details)],
        ]}
      />
      <Link to={`/cases/${_id}`} className="mt-4 inline-block text-brand underline">See the whole case</Link>
    </Card>
  );
}

export default function Ticket() {
  const { id } = useParams();
  const load = useCallback(() => getTicket(id), [id]);
  const { data, error, setData } = useLoad(load);
  const waiting = useWaiting();
  function changed(next) {
    setData(next);
    waiting.reload();
  }

  return (
    <section>
      <Link to="/tickets" className="text-brand underline">All tickets</Link>
      <ErrorText>{error}</ErrorText>
      {!data && !error && <p className="mt-4">Loading…</p>}
      {data && (
        <>
          <div className="mt-4 flex flex-wrap items-center gap-4">
            <h1 className="text-xl font-semibold">{data.ticket.subject}</h1>
            <Badge status={data.ticket.status} />
          </div>
          <p className="text-slate-600">{data.ticket.requester.name} ({data.ticket.requester.email}){data.ticket.customer && <>. <Link to={`/customers/${data.ticket.customer}`} className="text-brand underline">Customer details</Link></>}</p>
          {data.case && <OrderDetails details={data.case} />}
          <ol className="my-6 space-y-3">
            {data.ticket.comments.map((comment) => <Comment key={comment._id} comment={comment} customer={data.ticket.requester.name} />)}
          </ol>
          <TicketForm key={id} ticket={data.ticket} agentActive={data.case?.status === 'open' && data.case.stage !== 'with_staff'} onChange={changed} />
        </>
      )}
    </section>
  );
}
