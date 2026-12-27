import { Pill } from './ui.jsx';

const LABELS = { new: ['New', 'plain'], open: ['Needs a reply', 'warn'], pending: ['Waiting for customer', 'info'], solved: ['Solved', 'good'] };

export default function Badge({ status }) {
  const [label, tone] = LABELS[status];
  return <Pill tone={tone}>{label}</Pill>;
}
