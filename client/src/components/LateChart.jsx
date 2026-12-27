import { useState } from 'react';
import { shortDate } from '../format.js';
import { Button, Card } from './ui.jsx';

const parcels = (count) => `${count} late ${count === 1 ? 'parcel' : 'parcels'}`;

export default function LateChart({ days }) {
  const [asTable, setAsTable] = useState(false);
  const total = days.reduce((sum, { count }) => sum + count, 0);
  const most = Math.max(...days.map(({ count }) => count));
  const step = Math.max(1, Math.ceil(most / 3));
  const lines = [3, 2, 1, 0].map((i) => i * step);
  const top = 3 * step;
  const shown = days.filter(({ count }) => count);
  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Late parcels found each day</h2>
          <p className="text-sm text-muted">{total} in the last 14 days</p>
        </div>
        <Button look="plain" onClick={() => setAsTable(!asTable)}>{asTable ? 'Show chart' : 'Show table'}</Button>
      </div>
      {asTable ? (
        <table className="mt-4 w-full text-[15px]">
          <thead><tr className="text-left text-sm text-muted"><th className="pb-2 font-medium">Day</th><th className="pb-2 text-right font-medium">Late parcels</th></tr></thead>
          <tbody>{days.map(({ day, count }) => <tr key={day} className="border-t border-line"><td className="py-1.5">{shortDate(day)}</td><td className="text-right">{count}</td></tr>)}</tbody>
        </table>
      ) : (
        <div role="img" aria-label={`Late parcels found each day. ${shown.length ? shown.map(({ day, count }) => `${shortDate(day)}: ${count}`).join(', ') : 'None in the last 14 days'}.`} className="mt-6 flex h-60 gap-2 text-xs text-muted sm:h-64">
          <div className="relative w-5 shrink-0">
            <div className="absolute inset-x-0 top-0 bottom-6">{lines.map((line) => <span key={line} className="absolute translate-y-1/2" style={{ bottom: `${(line / top) * 100}%` }}>{line}</span>)}</div>
          </div>
          <div className="relative min-w-0 flex-1">
            <div className="absolute inset-x-0 top-0 bottom-6">{lines.map((line) => <span key={line} className="absolute inset-x-0 border-t border-grid" style={{ bottom: `${(line / top) * 100}%` }} />)}</div>
            <div className="absolute inset-0 flex">
              {days.map(({ day, count }, i) => (
                <div key={day} className="group relative flex min-w-0 flex-1 flex-col">
                  <div className="flex min-h-0 flex-1 flex-col items-center justify-end">
                    {count > 0 && count === most && <span className="mb-1 font-semibold text-ink">{count}</span>}
                    {count > 0 && <span className="w-3/5 max-w-6 shrink-0 rounded-t bg-chart group-hover:opacity-75" style={{ height: `${(count / top) * 100}%` }} />}
                  </div>
                  <span className={`flex h-6 items-end justify-center whitespace-nowrap ${i % 3 ? 'invisible' : ''}`}><span className="w-0 text-center"><span className="inline-block -translate-x-1/2">{shortDate(day)}</span></span></span>
                  <span className={`pointer-events-none absolute top-0 z-10 hidden rounded-lg bg-ink px-2 py-1 font-medium whitespace-nowrap text-card group-hover:block ${i < 7 ? 'left-0' : 'right-0'}`}>{shortDate(day)}: {parcels(count)}</span>
                </div>
              ))}
            </div>
            {total === 0 && <p className="absolute inset-x-0 top-1/3 text-center text-sm">No parcels were found late.</p>}
          </div>
        </div>
      )}
    </Card>
  );
}
