import { useCallback } from 'react';
import { Link, useParams } from 'react-router';
import { getCase, takeOverCase } from '../api/cases.js';
import ApprovalCard from '../components/ApprovalCard.jsx';
import { Button, Card, Details, ErrorText } from '../components/ui.jsx';
import { useWaiting } from '../context/waiting.js';
import { calendarDate, dateTime, fullName, pounds, words } from '../format.js';
import { useAction } from '../hooks/useAction.js';
import { useLoad } from '../hooks/useLoad.js';
import { CAUSES, DELAYS, LANGUAGES, MESSAGES, PARCELS, caseState } from '../labels.js';

const SENT = { pending: 'Waiting to be sent', sent: 'Sent', cancelled: 'Not sent' };

const Section = ({ title, empty, items, children }) => (
  <>
    <h2 className="mt-8 mb-3 text-lg font-semibold">{title}</h2>
    {items.length ? children : <p className="text-slate-600">{empty}</p>}
  </>
);

export default function Case() {
  const { id } = useParams();
  const load = useCallback(() => getCase(id), [id]);
  const { data, error, setData, reload } = useLoad(load);
  const waiting = useWaiting();
  const { busy, error: actionError, run } = useAction();

  if (!data) return error ? <ErrorText>{error}</ErrorText> : <p>Loading…</p>;
  const { case: delayCase, approvals, runs, actions } = data;
  const { customer, order, shipment, incident, investigation, status, stage } = delayCase;
  const messages = actions.filter((action) => action.action === 'public_reply');
  const events = [...shipment.events].sort((a, b) => new Date(b.occurredAt) - new Date(a.occurredAt));

  function decided() {
    reload();
    waiting.reload();
  }
  const takeOver = () =>
    window.confirm('Take over this case? The agent will send nothing more about this delay, so staff must contact the customer.') &&
    run(async () => {
      setData(await takeOverCase(id));
      waiting.reload();
    });

  return (
    <section>
      <Link to="/cases" className="text-brand underline">All cases</Link>
      <ErrorText>{error}</ErrorText>
      <div className="mt-4 flex flex-wrap items-center gap-4">
        <h1 className="text-xl font-semibold">{order.orderNumber}, {fullName(customer)}</h1>
        <span className="rounded-full bg-slate-200 px-3 py-1 text-sm font-medium">{caseState(delayCase)}</span>
      </div>
      <p className="mb-4 text-slate-600">
        {customer.erasedAt ? 'This customer’s personal data has been deleted.' : `${customer.email}. ${customer.acceptsUpdates ? `Language: ${LANGUAGES[customer.language] ?? customer.language}.` : 'This customer has asked for no updates, so the agent does not write to them.'}`}{' '}
        <Link to={`/customers/${customer._id}`} className="text-brand underline">Customer details</Link>
      </p>

      <Card>
        <Details
          rows={[
            ['Order value', pounds(order.totalPence)],
            ['Tracking', shipment.trackingNumber],
            ['Parcel', PARCELS[shipment.status]],
            ['Promised', calendarDate(shipment.promisedDate)],
            ['Now expected', calendarDate(shipment.etaDate)],
            ['Why it is late', DELAYS[delayCase.delayReason]],
            ['Cause', CAUSES[delayCase.cause]],
            ['Customer told', dateTime(delayCase.firstNotifiedAt)],
          ]}
        />
        {investigation?.summary && <p className="mt-4">What the agent found: {investigation.summary}</p>}
        {incident && <p className="mt-4">Part of a <Link to={`/incidents/${incident._id}`} className="text-brand underline">shared incident in {incident.location}</Link>.</p>}
        <ErrorText>{actionError}</ErrorText>
        <div className="mt-4 flex flex-wrap gap-3">
          {delayCase.ticketId && <Link to={`/tickets/${delayCase.ticketId}`} className="rounded-md bg-brand px-4 py-2 font-medium text-white hover:bg-brand-dark">Open the ticket</Link>}
          {status === 'open' && stage !== 'with_staff' && <Button look="plain" disabled={busy} onClick={takeOver}>Take over from the agent</Button>}
        </div>
        {status === 'open' && delayCase.ticketId && <p className="mt-3 text-sm text-slate-600">To write to the customer or close this case, use the ticket. Marking it as solved closes the case.</p>}
      </Card>

      <Section title="Approvals" empty="None yet." items={approvals}>
        <div className="space-y-4">{approvals.map((approval) => <ApprovalCard key={approval._id} approval={approval} orderNumber={order.orderNumber} onDecided={decided} />)}</div>
      </Section>

      <Section title="Messages from the agent" empty="None yet." items={messages}>
        <ul className="space-y-3">
          {messages.map(({ _id, messageType, status: state, sentAt, sendAfter, reason, payload }) => (
            <li key={_id}>
              <Card>
                <p className="flex flex-wrap justify-between gap-2 text-sm">
                  <span className="font-medium">{MESSAGES[messageType]}: {SENT[state].toLowerCase()}</span>
                  <span className="text-slate-600">{state === 'sent' ? dateTime(sentAt) : state === 'pending' && `From ${dateTime(sendAfter)}`}</span>
                </p>
                {reason && <p className="mt-1 text-sm text-slate-600">{reason}</p>}
                <p className="mt-2 break-words whitespace-pre-wrap">{payload.text}</p>
              </Card>
            </li>
          ))}
        </ul>
      </Section>

      <Section title="Parcel history" empty="The carrier has not scanned it yet." items={events}>
        <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
          {events.map((event) => (
            <li key={event.eventId} className="flex flex-wrap justify-between gap-2 px-4 py-3">
              <span>{event.description ?? PARCELS[event.status]}{event.location && `, ${event.location}`}</span>
              <span className="text-sm text-slate-600">{dateTime(event.occurredAt)}</span>
            </li>
          ))}
        </ul>
      </Section>

      <Section title="Work by the agent" empty="It has not looked at this case yet." items={runs}>
        <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
          {runs.map((run) => (
            <li key={run._id} className="px-4 py-3">
              <p className="flex flex-wrap justify-between gap-2">
                <span>{words(run.status)}, ${run.costUsd.toFixed(3)}</span>
                <span className="text-sm text-slate-600">{dateTime(run.startedAt ?? run.createdAt)}</span>
              </p>
              {run.error && <p className="text-sm text-amber-900">{run.status === 'completed' ? 'Finished without Claude' : 'Problem'}: {run.error}</p>}
              {run.steps.length > 0 && (
                <ul className="mt-1 list-disc pl-5 text-sm text-slate-600">
                  {run.steps.map((step, i) => <li key={i}>{words(step.name)}{step.detail && `: ${step.detail}`}</li>)}
                </ul>
              )}
            </li>
          ))}
        </ul>
      </Section>
    </section>
  );
}
