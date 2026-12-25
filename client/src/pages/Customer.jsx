import { useCallback, useState } from 'react';
import { Link, useParams } from 'react-router';
import { deleteCustomerData, getCustomer, updateCustomer } from '../api/customers.js';
import CaseRow from '../components/CaseRow.jsx';
import TicketRow from '../components/TicketRow.jsx';
import { Button, Card, ErrorText, Field, inputStyle } from '../components/ui.jsx';
import { useAuth } from '../context/auth.js';
import { useWaiting } from '../context/waiting.js';
import { calendarDate, dateTime, fullName, pounds } from '../format.js';
import { useAction } from '../hooks/useAction.js';
import { useLoad } from '../hooks/useLoad.js';
import { LANGUAGES, PARCELS } from '../labels.js';

const TIME_ZONES = Intl.supportedValuesOf('timeZone');
const NAMES = ['firstName', 'lastName', 'email', 'language', 'timeZone'];

function Updates({ customer, onSave }) {
  const { busy, error, run } = useAction();
  const { acceptsUpdates: on, updatesChangedAt, updatesChangedBy } = customer;
  const question = on
    ? `Stop updates to ${fullName(customer)}? The agent will not write to them about any delay. Staff can still reply to them.`
    : `Start updates to ${fullName(customer)} again? Only do this if they asked for it.`;
  const change = () => window.confirm(question) && run(() => onSave({ acceptsUpdates: !on }));
  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0 flex-1 basis-64">
          <h2 className="font-semibold">Delivery updates</h2>
          <p className="text-slate-600">{on ? 'On. The agent may write to this customer about late parcels.' : 'Off. The agent does not write to this customer.'}</p>
          {updatesChangedAt && <p className="text-sm text-slate-600">Last changed {dateTime(updatesChangedAt)}{updatesChangedBy && ` by ${updatesChangedBy.name}`}.</p>}
        </div>
        <Button look={on ? 'danger' : 'plain'} disabled={busy} onClick={change}>{on ? 'Stop updates' : 'Start updates'}</Button>
      </div>
      <ErrorText>{error}</ErrorText>
    </Card>
  );
}

function DetailsForm({ customer, onSave }) {
  const { busy, error, run } = useAction();
  const [saved, setSaved] = useState(false);
  const languages = { ...LANGUAGES, [customer.language]: LANGUAGES[customer.language] ?? customer.language };

  async function submit(event) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    // Only what was changed here, so two people do not undo each other's work.
    const changes = Object.fromEntries(NAMES.map((name) => [name, values[name].trim()]).filter(([name, value]) => value !== customer[name]));
    setSaved(false);
    if (!Object.keys(changes).length || (await run(() => onSave(changes)))) setSaved(true);
  }

  // The value is in the key, so a box shows what someone else has just saved.
  const box = (name) => ({ name, defaultValue: customer[name], required: true, autoComplete: 'off' });
  const key = (name) => `${name}:${customer[name]}`;
  return (
    <Card>
      <form onSubmit={submit} onChange={() => setSaved(false)}>
        <h2 className="mb-4 font-semibold">Details</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field key={key('firstName')} label="First name" maxLength={100} {...box('firstName')} hint="Messages already written keep the old name. You can edit them in Approvals." />
          <Field key={key('lastName')} label="Last name" maxLength={100} {...box('lastName')} />
          <Field key={key('email')} label="Email" type="email" maxLength={254} {...box('email')} hint="Replies on their existing tickets will go to the new address too." />
          <label key={key('language')} className="block">
            Language
            <select name="language" defaultValue={customer.language} className={inputStyle}>
              {Object.entries(languages).map(([code, label]) => <option key={code} value={code}>{label}</option>)}
            </select>
            <span className="mt-1 block text-sm text-slate-600">Used from the next new message, once the language is ticked in Settings.</span>
          </label>
          <Field key={key('timeZone')} label="Time zone" list="time-zones" {...box('timeZone')} hint="Used for quiet hours." />
          <datalist id="time-zones">{TIME_ZONES.map((zone) => <option key={zone} value={zone} />)}</datalist>
        </div>
        <ErrorText>{error}</ErrorText>
        <div className="mt-4 flex items-center gap-4">
          <Button type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save'}</Button>
          <span role="status">{saved && 'Saved'}</span>
        </div>
      </form>
    </Card>
  );
}

// Cannot be undone, so the email address has to be typed first.
function DeleteData({ customer, onDelete }) {
  const { busy, error, run } = useAction();
  const [typed, setTyped] = useState(null); // null until the button is pressed
  function submit(event) {
    event.preventDefault();
    run(onDelete);
  }
  return (
    <Card>
      <h2 className="font-semibold">Delete personal data</h2>
      <p className="text-slate-600">
        For a customer who asks for it. This removes their name, email, tickets and messages for good, and closes their open cases. Order numbers, amounts and results stay for your records.
      </p>
      {typed === null ? (
        <Button look="danger" className="mt-4" onClick={() => setTyped('')}>Delete personal data</Button>
      ) : (
        <form onSubmit={submit} className="mt-4">
          <Field label={`Type ${customer.email} to confirm`} value={typed} onChange={(event) => setTyped(event.target.value)} autoComplete="off" />
          <div className="mt-4 flex flex-wrap gap-3">
            <Button type="submit" look="danger" disabled={busy || typed.trim().toLowerCase() !== customer.email}>{busy ? 'Deleting…' : 'Delete for good'}</Button>
            <Button look="plain" disabled={busy} onClick={() => setTyped(null)}>Cancel</Button>
          </div>
        </form>
      )}
      <ErrorText>{error}</ErrorText>
    </Card>
  );
}

function Deleted({ customer: { erasedAt, erasedBy, erasedEmailIds } }) {
  return (
    <Card>
      <p>This customer’s personal data was removed on {dateTime(erasedAt)}{erasedBy ? ` by ${erasedBy.name}` : ', because it was over 12 months old'}.</p>
      {erasedBy && erasedEmailIds?.length > 0 && (
        <>
          <p className="mt-3">Resend deletes its own copies within 30 days. If the customer wants them gone sooner, ask Resend’s support team for a legal erasure and give them these email IDs:</p>
          <ul className="mt-2 text-sm text-slate-600">{erasedEmailIds.map((id) => <li key={id}>{id}</li>)}</ul>
        </>
      )}
    </Card>
  );
}

const Rows = ({ title, empty, items, children }) => (
  <>
    <h2 className="mt-8 mb-3 text-lg font-semibold">{title}</h2>
    {items.length ? <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">{items.map(children)}</ul> : <p className="text-slate-600">{empty}</p>}
  </>
);

export default function Customer() {
  const { id } = useParams();
  const load = useCallback(() => getCustomer(id), [id]);
  const { data, error, setData } = useLoad(load);
  const waiting = useWaiting();
  const { user } = useAuth();
  async function save(changes) {
    setData(await updateCustomer(id, changes));
    waiting.reload(); // stopping updates can withdraw approvals
  }
  async function deleteData() {
    setData(await deleteCustomerData(id));
    waiting.reload();
  }

  if (!data) return error ? <ErrorText>{error}</ErrorText> : <p>Loading…</p>;
  const { customer, orders, cases, tickets } = data;
  return (
    <section>
      <Link to="/customers" className="text-brand underline">All customers</Link>
      <ErrorText>{error}</ErrorText>
      <h1 className="my-4 text-xl font-semibold break-words">{fullName(customer)}</h1>
      <div className="space-y-4">
        {customer.erasedAt ? (
          <Deleted customer={customer} />
        ) : (
          <>
            <Updates customer={customer} onSave={save} />
            <DetailsForm key={id} customer={customer} onSave={save} />
            {user.role === 'admin' && <DeleteData customer={customer} onDelete={deleteData} />}
          </>
        )}
      </div>
      <Rows title="Late deliveries" empty="None." items={cases}>{(item) => <CaseRow key={item._id} delayCase={item} />}</Rows>
      <Rows title="Tickets" empty="None." items={tickets}>{(ticket) => <TicketRow key={ticket._id} ticket={ticket} />}</Rows>
      <Rows title="Latest orders" empty="None." items={orders}>
        {(order) => (
          <li key={order._id} className="px-4 py-3">
            <p className="flex flex-wrap justify-between gap-2"><span className="font-medium">{order.orderNumber}</span><span>{pounds(order.totalPence)}</span></p>
            {order.parcels.map((parcel) => (
              <p key={parcel._id} className="text-sm break-words text-slate-600">{parcel.trackingNumber}: {PARCELS[parcel.status].toLowerCase()}. Promised {calendarDate(parcel.promisedDate)}.</p>
            ))}
          </li>
        )}
      </Rows>
    </section>
  );
}
