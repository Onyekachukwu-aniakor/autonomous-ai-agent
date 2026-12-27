import { useCallback } from 'react';
import { Link, useParams } from 'react-router';
import { getShipment } from '../api/shipments.js';
import { Card, Details, ErrorText, Pill } from '../components/ui.jsx';
import { calendarDate, dateTime, fullName, pounds } from '../format.js';
import { useLoad } from '../hooks/useLoad.js';
import { CAUSES, COURIERS, LANGUAGES, PARCELS, caseState, parcelState } from '../labels.js';

const link = 'rounded-xl border border-line bg-card px-4 py-2 font-medium hover:border-brand';

export default function Parcel() {
  const { id } = useParams();
  const load = useCallback(() => getShipment(id), [id]);
  const { data, error } = useLoad(load);
  if (!data) return error ? <ErrorText>{error}</ErrorText> : <p>Loading…</p>;

  const { shipment, case: delayCase } = data;
  const { order } = shipment;
  const [text, tone] = parcelState(shipment);
  const events = [...shipment.events].sort((a, b) => new Date(b.occurredAt) - new Date(a.occurredAt));
  return (
    <section>
      <Link to="/parcels" className="text-link underline">All parcels</Link>
      <ErrorText>{error}</ErrorText>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <h1 className="title">Order {order.orderNumber}</h1>
        <Pill tone={tone}>{text}</Pill>
      </div>
      <p className="mb-4 text-muted">{order.items[0]?.name} for {fullName(order.customer)}</p>
      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
        <Card>
          <h2 className="mb-4 text-lg font-semibold">Details</h2>
          <Details
            rows={[
              ['Order value', pounds(order.totalPence)],
              ['Courier', COURIERS[shipment.courier] ?? 'Not given'],
              ['Tracking', shipment.trackingNumber],
              ['Language', LANGUAGES[order.customer.language] ?? order.customer.language],
              ['Promised', calendarDate(shipment.promisedDate)],
              ['Now expected', shipment.etaDate ? calendarDate(shipment.etaDate) : 'No date yet'],
              ['Last seen', shipment.lastLocation ?? 'Not scanned yet'],
            ]}
          />
          {delayCase && <p className="mt-4">{caseState(delayCase)}. Cause: {CAUSES[delayCase.cause].toLowerCase()}.</p>}
          {delayCase?.investigation?.summary && <p className="mt-2">What the agent found: {delayCase.investigation.summary}</p>}
          <div className="mt-4 flex flex-wrap gap-3">
            {delayCase && <Link to={`/cases/${delayCase._id}`} className={link}>See the delay</Link>}
            {delayCase?.ticketId && <Link to={`/tickets/${delayCase.ticketId}`} className={link}>Open the ticket</Link>}
            <Link to={`/customers/${order.customer._id}`} className={link}>Open the customer</Link>
          </div>
        </Card>
        <Card>
          <h2 className="mb-4 text-lg font-semibold">Journey</h2>
          <ul className="space-y-4">
            {events.map((event) => (
              <li key={event.eventId} className="flex gap-3">
                <i aria-hidden="true" className="mt-1.5 size-3 shrink-0 rounded-full bg-chart" />
                <span>{event.description ?? PARCELS[event.status]}{event.location && `, ${event.location}`}<span className="block text-sm text-muted">{dateTime(event.occurredAt)}</span></span>
              </li>
            ))}
            {!events.length && <li className="text-muted">Waiting for the courier’s first scan.</li>}
          </ul>
        </Card>
      </div>
    </section>
  );
}
