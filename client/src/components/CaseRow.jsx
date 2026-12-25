import { Link } from 'react-router';
import { calendarDate, fullName } from '../format.js';
import { CAUSES, caseState } from '../labels.js';

export default function CaseRow({ delayCase }) {
  const { _id, order, customer, shipment, cause } = delayCase;
  return (
    <li>
      <Link to={`/cases/${_id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 hover:bg-slate-50">
        <span className="min-w-0 flex-1 basis-full sm:basis-0">
          <span className="block truncate font-medium">{order.orderNumber}, {fullName(customer)}</span>
          <span className="block text-sm text-slate-600">Promised {calendarDate(shipment.promisedDate)}. Now expected: {shipment.etaDate ? calendarDate(shipment.etaDate) : 'no date yet'}</span>
        </span>
        <span className="text-sm text-slate-600">{CAUSES[cause]}</span>
        <span className="rounded-full bg-slate-100 px-3 py-1 text-sm font-medium">{caseState(delayCase)}</span>
      </Link>
    </li>
  );
}
