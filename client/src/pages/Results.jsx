import { useCallback, useState } from 'react';
import { getMetrics } from '../api/admin.js';
import { Card, ErrorText, Pills } from '../components/ui.jsx';
import { useLoad } from '../hooks/useLoad.js';

const PERIODS = [[7, 'Last 7 days'], [30, 'Last 30 days'], [90, 'Last 90 days'], [0, 'Everything']];
const REVIEW = { decisions: 100, unchanged: 0.95 };

const add = (counts) => Object.values(counts).reduce((sum, count) => sum + count, 0);
// Rounded down, so 94.9% never looks like the 95% target.
const percent = (part, whole) => (whole ? `${Math.floor((part / whole) * 100)}%` : 'None yet');
const dollars = (amount) => `$${amount.toFixed(amount > 0 && amount < 1 ? 3 : 2)}`;

const Figure = ({ title, value, about, rows }) => (
  <Card>
    <h2 className="text-slate-600">{title}</h2>
    <p className="mt-1 text-3xl font-semibold">{value}</p>
    <p className="mt-1 text-sm text-slate-600">{about}</p>
    <dl className="mt-4 divide-y divide-slate-200 border-t border-slate-200 text-sm">
      {rows.map(([label, count]) => (
        <div key={label} className="flex justify-between gap-4 py-2">
          <dt>{label}</dt>
          <dd className="font-medium">{count}</dd>
        </div>
      ))}
    </dl>
  </Card>
);

function reviewText(decisions) {
  const total = add(decisions);
  const target = `To consider raising the high-value amount to £150, staff should have decided at least ${REVIEW.decisions} messages and approved at least ${REVIEW.unchanged * 100}% unchanged.`;
  const ready = total >= REVIEW.decisions && decisions.unchanged / total >= REVIEW.unchanged;
  return `${target} So far: ${total} decided, ${decisions.unchanged} approved unchanged. ${ready ? 'This target is met, so an admin can decide after the pilot.' : 'This target is not met yet.'}`;
}

export default function Results() {
  const [days, setDays] = useState(30);
  const load = useCallback(() => getMetrics(days ? { days } : {}), [days]);
  const { data, error } = useLoad(load);

  return (
    <section>
      <h1 className="mb-4 text-xl font-semibold">Results and costs</h1>
      <Pills options={PERIODS} value={days} onChange={setDays} />
      <ErrorText>{error}</ErrorText>
      {!data && !error && <p className="mt-6">Loading…</p>}
      {data && (
        <>
          <div className="mt-4 grid gap-4 md:grid-cols-3">
            <Figure
              title="Told before they contacted us"
              value={percent(data.cases.toldFirst, data.cases.toldFirst + data.cases.contactedFirst + data.cases.neverTold)}
              about="The main goal. Only cases with a known outcome count."
              rows={[
                ['Told first', data.cases.toldFirst],
                ['Contacted us first', data.cases.contactedFirst],
                ['Closed without being told', data.cases.neverTold],
                ['Not counted: still waiting', data.cases.waiting],
                ['Not counted: cancelled, returned or data deleted', data.cases.notNeeded],
              ]}
            />
            <Figure
              title="Approved unchanged"
              value={percent(data.decisions.unchanged, add(data.decisions))}
              about="How often the agent’s wording was right first time."
              rows={[
                ['Approved unchanged', data.decisions.unchanged],
                ['Approved after editing', data.decisions.edited],
                ['Rejected', data.decisions.rejected],
                ['Messages sent by the agent', data.messages],
              ]}
            />
            <Figure
              title="Cost of Claude"
              value={dollars(data.agent.costUsd)}
              about="Estimated in US dollars from the work saved here. Your Claude bill is the exact figure."
              rows={[
                ['Average for each case', data.agent.cases ? dollars(data.agent.costUsd / data.agent.cases) : 'None yet'],
                ['Cases investigated', data.agent.cases],
                ['Investigations', data.agent.runs],
                ['Finished without Claude', data.agent.backup],
                ['Failed', data.agent.failed],
              ]}
            />
          </div>
          <p className="mt-6 text-sm text-slate-600">{reviewText(data.allDecisions)}</p>
        </>
      )}
    </section>
  );
}
