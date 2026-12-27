import { Link } from 'react-router';
import { calendarDate, fullName } from '../format.js';
import { CAUSES, STAGE_TONES, caseState } from '../labels.js';
import { Pill } from './ui.jsx';

export default function CaseRow({ delayCase }) {
  const { _id, order, customer, shipment, cause } = delayCase;
  return (
    <li>
      <Link to={`/cases/${_id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 hover:bg-soft">
        <span className="min-w-0 flex-1 basis-full sm:basis-0">
          <span className="block truncate font-medium">{order.orderNumber}, {fullName(customer)}</span>
          <span className="block text-sm text-muted">Promised {calendarDate(shipment.promisedDate)}. Now expected: {shipment.etaDate ? calendarDate(shipment.etaDate) : 'no date yet'}</span>
        </span>
        <span className="text-sm text-muted">{CAUSES[cause]}</span>
        <Pill tone={delayCase.status === 'open' ? STAGE_TONES[delayCase.stage] : 'plain'}>{caseState(delayCase)}</Pill>
      </Link>
    </li>
  );
}
