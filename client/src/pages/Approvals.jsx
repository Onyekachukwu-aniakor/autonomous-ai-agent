import { useState } from 'react';
import { listApprovals } from '../api/cases.js';
import ApprovalCard from '../components/ApprovalCard.jsx';
import { ErrorText, Pager, Pills } from '../components/ui.jsx';
import { useWaiting } from '../context/waiting.js';
import { useList } from '../hooks/useList.js';

const DEFAULTS = { status: 'pending' };
const FILTERS = [
  ['pending', 'Waiting'],
  ['approved', 'Approved'],
  ['rejected', 'Rejected'],
  ['withdrawn', 'Out of date'],
];

export default function Approvals() {
  const { data, error, filters, page, pages, show, reload } = useList(listApprovals, DEFAULTS);
  const waiting = useWaiting();
  const [done, setDone] = useState('');

  function decided(message) {
    setDone(message);
    reload();
    waiting.reload();
  }

  return (
    <section>
      <h1 className="text-xl font-semibold">Approvals</h1>
      <p className="mt-1 mb-4 text-slate-600">Messages the agent has written that need a decision before they are sent.</p>
      <Pills options={FILTERS} value={filters.status} onChange={(status) => show({ status })} />
      <p role="status" className={done && 'mt-4 rounded-lg border border-emerald-300 bg-emerald-50 px-4 py-2 text-emerald-900'}>{done}</p>
      <ErrorText>{error}</ErrorText>
      {!data && !error && <p className="mt-6">Loading…</p>}
      {data?.items.length === 0 && <p className="mt-6 text-slate-600">{filters.status === 'pending' ? 'Nothing is waiting for approval.' : 'There are none here.'}</p>}
      <div className="mt-4 space-y-4">
        {data?.items.map((approval) => (
          <ApprovalCard key={approval._id} approval={approval} delayCase={approval.delayCase} orderNumber={approval.delayCase.order.orderNumber} onDecided={decided} />
        ))}
      </div>
      <Pager page={page} pages={pages} onPage={(next) => show({ page: next })} />
    </section>
  );
}
