import { useCallback, useRef } from 'react';
import { Link } from 'react-router';
import { getDashboard } from '../api/admin.js';
import { listApprovals } from '../api/cases.js';
import { listShipments } from '../api/shipments.js';
import { listTickets } from '../api/tickets.js';
import AddParcel from '../components/AddParcel.jsx';
import Icon from '../components/Icon.jsx';
import LateChart from '../components/LateChart.jsx';
import ParcelTable from '../components/ParcelTable.jsx';
import Scene from '../components/Scene.jsx';
import { Button, Card, ErrorText, Pill, Pills } from '../components/ui.jsx';
import { useAuth } from '../context/auth.js';
import { useWaiting } from '../context/waiting.js';
import { dateTime, fullName, percent, time } from '../format.js';
import { useList } from '../hooks/useList.js';
import { useLoad } from '../hooks/useLoad.js';
import { AGENT_WORK, CAUSES, parcelGroups } from '../labels.js';

const count = (number, word) => `${number} ${word}${number === 1 ? '' : 's'}`;
const loadAttention = async () => {
  const [approvals, tickets] = await Promise.all([listApprovals({ status: 'pending', limit: 3 }), listTickets({ status: 'open', limit: 3 })]);
  return { approvals: approvals.items, tickets: tickets.items };
};
const SHOWN = { group: 'all' };

function Hero({ isAdmin, onAdd, late, lastCheckAt }) {
  const { data: waiting } = useWaiting();
  const off = waiting?.offSwitch;
  const messages = waiting?.approvals ?? 0;
  return (
    <section className="hero max-sm:min-h-[35rem] sm:min-h-82">
      <Scene />
      <div className="relative z-1 max-w-xl p-6 sm:max-w-md sm:p-10 xl:max-w-xl">
        <p className="flex items-center gap-3 text-sm font-medium">
          {waiting && <i aria-hidden="true" className={`size-2.5 rounded-full ring-4 ${off ? 'bg-[#e5484d] ring-[#e5484d]/25' : 'bg-[#2fbf71] ring-[#2fbf71]/25'}`} />}
          {waiting && (off ? 'Agent is off.' : 'Agent is on.')} {lastCheckAt ? `Last checked parcels ${dateTime(lastCheckAt)}` : 'No parcel check yet'}
        </p>
        <h1 className="mt-3 text-[clamp(1.9rem,4vw,2.9rem)] leading-[1.07] font-semibold tracking-tight">{messages ? `${count(messages, 'message')} waiting for your approval` : 'No messages are waiting for you'}</h1>
        <p className="mt-3">{count(late, 'parcel')} late now. {messages ? 'Approve the messages so customers hear from you first.' : 'You are up to date.'}</p>
        <div className="mt-5 flex flex-wrap gap-3">
          <Link to="/approvals" className="rounded-xl bg-brand px-4 py-2.5 font-semibold text-on-brand hover:bg-brand-dark">Review messages</Link>
          {isAdmin && <Button look="plain" onClick={onAdd} className="flex items-center gap-2 text-ink"><Icon name="plus" />Add a parcel</Button>}
        </div>
      </div>
    </section>
  );
}

const Figure = ({ to, icon, title, value, about }) => (
  <Link to={to} className="panel block p-4 transition-[translate] hover:-translate-y-0.5 hover:border-brand sm:p-5">
    <span className="flex items-center justify-between gap-2 text-[15px] font-medium text-muted">{title}<span className="rounded-xl bg-tint p-2 text-link max-sm:hidden"><Icon name={icon} /></span></span>
    <strong className="mt-1 block text-4xl font-semibold tracking-tight sm:text-[2.6rem]">{value}</strong>
    <span className="text-sm text-muted">{about}</span>
  </Link>
);

function Causes({ causes }) {
  const most = Math.max(1, ...causes.map(({ count: number }) => number));
  return (
    <Card>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Why parcels were late</h2>
          <p className="text-sm text-muted">In the last 14 days</p>
        </div>
        <Link to="/incidents" className="text-sm font-semibold text-link hover:underline">See incidents</Link>
      </div>
      {causes.length === 0 && <p className="mt-6 text-muted">Nothing to show yet.</p>}
      <ul className="mt-5 space-y-4">
        {causes.map(({ cause, count: number }) => (
          <li key={cause}>
            <p className="mb-1 flex justify-between gap-3 text-[15px]"><span>{CAUSES[cause]}</span><b className="font-semibold">{number}</b></p>
            <div className="h-2.5 rounded-r bg-grid"><i className="block h-full rounded-r bg-chart" style={{ width: `${(number / most) * 100}%` }} /></div>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function Attention() {
  const { data, error } = useLoad(loadAttention);
  const items = [
    ...(data?.approvals ?? []).map(({ _id, delayCase, reasons }) => ({ key: _id, to: '/approvals', icon: 'check', title: `${delayCase.order.orderNumber}, ${fullName(delayCase.customer)}`, about: reasons.includes('high_value') ? 'High-value message to approve' : 'Message to approve', action: 'Approve', tone: 'warn' })),
    ...(data?.tickets ?? []).map(({ _id, subject, requester }) => ({ key: _id, to: `/tickets/${_id}`, icon: 'chat', title: subject, about: `${requester?.name || 'Someone'} wrote to you`, action: 'Reply', tone: 'info' })),
  ];
  return (
    <>
      <h2 className="text-lg font-semibold">Needs your attention</h2>
      <ErrorText>{error}</ErrorText>
      {!data && !error && <p className="mt-3">Loading…</p>}
      {data && !items.length && <p className="mt-3 text-muted">All done. Nothing needs you right now.</p>}
      <ul className="mt-2 divide-y divide-line">
        {items.map(({ key, to, icon, title, about, action, tone }) => (
          <li key={key}>
            <Link to={to} className="-mx-2 flex items-center gap-3 rounded-xl px-2 py-3 hover:bg-soft">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-tint text-link"><Icon name={icon} /></span>
              <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{title}</span><span className="block text-sm text-muted">{about}</span></span>
              <Pill tone={tone}>{action}</Pill>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}

const Today = ({ items }) => (
  <>
    <h2 className="mt-6 text-lg font-semibold">What the agent did today</h2>
    {!items.length && <p className="mt-3 text-muted">Nothing yet today.</p>}
    <ul className="mt-3 space-y-3">
      {items.map(({ type, at, caseId, orderNumber }) => (
        <li key={`${type}${at}${caseId}`} className="flex gap-3">
          <i aria-hidden="true" className="mt-1.5 size-3 shrink-0 rounded-full bg-chart" />
          <span><Link to={`/cases/${caseId}`} className="hover:underline">{AGENT_WORK[type]} {orderNumber}</Link><span className="block text-sm text-muted">{time(at)}</span></span>
        </li>
      ))}
    </ul>
  </>
);

export default function Dashboard() {
  const isAdmin = useAuth().user.role === 'admin';
  const { data, error, reload } = useLoad(getDashboard);
  const { data: shown, error: listError, filters, show, reload: reloadList } = useList(listShipments, SHOWN);
  const addCard = useRef(null);
  const firstBox = useRef(null);
  const waiting = useWaiting();
  const added = useCallback(() => {
    reload();
    reloadList();
  }, [reload, reloadList]);
  function goToForm() {
    addCard.current?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
    firstBox.current?.focus({ preventScroll: true });
  }

  if (!data) return error ? <ErrorText>{error}</ErrorText> : <p>Loading…</p>;
  const { parcels, days, causes, cases, today, lastCheckAt } = data;
  const known = cases.toldFirst + cases.contactedFirst + cases.neverTold;
  return (
    <div className="space-y-4 sm:space-y-5">
      <Hero isAdmin={isAdmin} onAdd={goToForm} late={parcels.late} lastCheckAt={lastCheckAt} />
      <ErrorText>{error}</ErrorText>
      <section aria-label="Numbers" className="grid grid-cols-2 gap-3 sm:gap-5 xl:grid-cols-4">
        <Figure to="/approvals" icon="check" title="Messages to approve" value={waiting.data?.approvals ?? 0} about="Waiting for staff" />
        <Figure to="/tickets?status=open" icon="chat" title="Tickets needing a reply" value={waiting.data?.tickets ?? 0} about="Customers who wrote to you" />
        <Figure to="/parcels?group=late" icon="clock" title="Late parcels now" value={parcels.late} about={`Of ${parcels.late + parcels.on_time} not yet delivered`} />
        <Figure to="/results" icon="chart" title="Customers told first" value={known ? percent(cases.toldFirst, known) : '–'} about={known ? `${cases.toldFirst} of ${known} in the last 30 days` : 'No results in the last 30 days'} />
      </section>
      <div className="grid grid-cols-1 gap-4 sm:gap-5 xl:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
        <LateChart days={days} />
        <Causes causes={causes} />
      </div>
      <div className={`grid grid-cols-1 items-start gap-4 sm:gap-5 ${isAdmin ? 'xl:grid-cols-2' : ''}`}>
        <Card>
          <Attention />
          <Today items={today} />
        </Card>
        {isAdmin && (
          <div ref={addCard}>
            <Card>
              <h2 className="text-lg font-semibold">Add a parcel</h2>
              <p className="mb-4 text-sm text-muted">Expecting one? Add it here and the agent follows it.</p>
              <AddParcel onAdded={added} firstBox={firstBox} />
            </Card>
          </div>
        )}
      </div>
      <Card>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">Parcels we’re following</h2>
          <Link to="/parcels" className="text-sm font-semibold text-link hover:underline">See all parcels</Link>
        </div>
        <Pills options={parcelGroups(shown?.counts ?? parcels)} value={filters.group} onChange={(group) => show({ group })} />
        <ErrorText>{listError}</ErrorText>
        <div className="mt-4">
          {!shown && !listError && <p>Loading…</p>}
          {shown && (shown.items.length ? <ParcelTable parcels={shown.items.slice(0, 8)} /> : <p className="py-6 text-center text-muted">No parcels here.</p>)}
        </div>
      </Card>
    </div>
  );
}
