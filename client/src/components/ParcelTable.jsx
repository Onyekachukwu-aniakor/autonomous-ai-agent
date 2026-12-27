import { Link } from 'react-router';
import { calendarDate, fullName } from '../format.js';
import { COURIERS, LANGUAGES, parcelState } from '../labels.js';
import { Pill } from './ui.jsx';

const cell = 'sm:border-t sm:border-line sm:px-3 sm:py-3';
const wide = `hidden lg:table-cell ${cell}`;

// A table, or on a phone one short block for each parcel.
export default function ParcelTable({ parcels }) {
  return (
    <table className="w-full text-[15px] max-sm:block">
      <thead className="max-sm:hidden">
        <tr className="text-left text-sm text-muted">
          {['Order', 'Customer', 'Courier', 'Promised', 'Now expected', 'Status'].map((title, i) => <th key={title} className={`px-3 pb-2 font-medium ${i > 1 && i < 5 ? 'hidden lg:table-cell' : ''}`}>{title}</th>)}
        </tr>
      </thead>
      <tbody className="max-sm:block">
        {parcels.map((parcel) => {
          const { _id, order, courier, lastLocation, promisedDate, etaDate } = parcel;
          const [text, tone] = parcelState(parcel);
          return (
            <tr key={_id} className="relative hover:bg-soft max-sm:grid max-sm:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_auto] max-sm:items-center max-sm:gap-2 max-sm:border-t max-sm:border-line max-sm:py-3 max-sm:first:border-0">
              <td className={cell}>
                <Link to={`/parcels/${_id}`} className="font-semibold after:absolute after:inset-0">{order.orderNumber}</Link>
                <span className="block text-sm text-muted">{order.items[0]?.name}</span>
              </td>
              <td className={cell}>{fullName(order.customer)}<span className="block text-sm text-muted">{LANGUAGES[order.customer.language] ?? order.customer.language}</span></td>
              <td className={wide}>{COURIERS[courier] ?? 'Not given'}<span className="block text-sm text-muted">{lastLocation ?? 'Not scanned yet'}</span></td>
              <td className={wide}>{calendarDate(promisedDate)}</td>
              <td className={wide}>{etaDate ? calendarDate(etaDate) : 'No date yet'}</td>
              <td className={cell}><Pill tone={tone}>{text}</Pill></td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
