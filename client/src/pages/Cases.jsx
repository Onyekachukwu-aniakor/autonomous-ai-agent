import { listCases } from '../api/cases.js';
import CaseRow from '../components/CaseRow.jsx';
import { List, Pager, Pills, Select } from '../components/ui.jsx';
import { useList } from '../hooks/useList.js';
import { CAUSES, STAGES } from '../labels.js';

const DEFAULTS = { status: 'open', stage: '', cause: '' };
const STATUSES = [['open', 'Open'], ['closed', 'Closed']];
const ANY = ['', 'Any'];

export default function Cases() {
  const { data, error, filters, page, pages, show } = useList(listCases, DEFAULTS);
  return (
    <section>
      <h1 className="text-xl font-semibold">Cases</h1>
      <p className="mt-1 mb-4 text-slate-600">One for each late delivery.</p>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <Pills options={STATUSES} value={filters.status} onChange={(status) => show({ status, stage: '' })} />
        {filters.status === 'open' && <Select label="Stage" options={[ANY, ...Object.entries(STAGES)]} value={filters.stage} onChange={(stage) => show({ stage })} />}
        <Select label="Cause" options={[ANY, ...Object.entries(CAUSES)]} value={filters.cause} onChange={(cause) => show({ cause })} />
      </div>
      <List data={data} error={error} empty="There are no cases here.">{(item) => <CaseRow key={item._id} delayCase={item} />}</List>
      <Pager page={page} pages={pages} onPage={(next) => show({ page: next })} />
    </section>
  );
}
