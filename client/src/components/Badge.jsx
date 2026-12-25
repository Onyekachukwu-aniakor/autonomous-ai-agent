const STYLES = {
  new: 'bg-slate-100 text-slate-700',
  open: 'bg-amber-100 text-amber-900',
  pending: 'bg-sky-100 text-sky-900',
  solved: 'bg-emerald-100 text-emerald-900',
};
const LABELS = { new: 'New', open: 'Needs a reply', pending: 'Waiting for customer', solved: 'Solved' };

export default function Badge({ status }) {
  return <span className={`rounded-full px-3 py-1 text-sm font-medium whitespace-nowrap ${STYLES[status]}`}>{LABELS[status]}</span>;
}
