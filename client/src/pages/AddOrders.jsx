import { useState } from 'react';
import { errorText } from '../api/client.js';
import { uploadOrders } from '../api/orders.js';
import { Button, Card, ErrorText } from '../components/ui.jsx';
import { calendarDate, pounds } from '../format.js';
import { LANGUAGES } from '../labels.js';
import { readOrders } from '../readOrders.js';

const STATUSES = {
  new: ['Ready to add', 'bg-teal-50 text-brand'],
  added: ['Added', 'bg-teal-50 text-brand'],
  known: ['Already added', 'bg-slate-100 text-slate-700'],
  problem: ['Needs fixing', 'bg-red-50 text-red-800'],
};

const parcels = (count) => `${count} ${count === 1 ? 'parcel' : 'parcels'}`;

function Row({ item }) {
  const [label, colour] = STATUSES[item.status];
  return (
    <li className="px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="min-w-0 font-medium">Row {item.row}: {[item.orderNumber, item.name].filter(Boolean).join(', ') || 'no order number'}</p>
        <span className={`rounded-full px-3 py-1 text-sm font-medium ${colour}`}>{label}</span>
      </div>
      {item.trackingNumber && (
        <p className="text-sm text-slate-600">
          {item.email}. {LANGUAGES[item.language]}. {pounds(item.totalPence)}. {item.courier ?? 'Courier not given'} {item.trackingNumber}. Promised {calendarDate(item.promisedDate)} {item.promisedDate.slice(0, 4)}.
        </p>
      )}
      {item.problems.map((problem) => <p key={problem} className="text-sm text-red-700">{problem}.</p>)}
      {item.note && <p className="text-sm text-amber-900">{item.note}.</p>}
    </li>
  );
}

export default function AddOrders() {
  const [file, setFile] = useState(null); // { name, rows, checked, saved }
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  async function run(doing, work) {
    setBusy(doing);
    setError('');
    try {
      await work();
    } catch (problem) {
      setError(problem.isAxiosError ? errorText(problem) : problem.message);
    } finally {
      setBusy('');
    }
  }

  function choose(event) {
    const chosen = event.target.files[0];
    event.target.value = ''; // so the same file can be chosen again once corrected
    if (!chosen) return;
    setFile(null);
    run('Checking the file…', async () => {
      const rows = await readOrders(chosen);
      const { rows: checked } = await uploadOrders(rows, false);
      setFile({ name: chosen.name, rows, checked });
    });
  }

  const save = () =>
    run('Adding…', async () => {
      const { rows: checked } = await uploadOrders(file.rows, true);
      setFile({ ...file, checked, saved: true });
    });

  const count = (status) => file.checked.filter((item) => item.status === status).length;
  return (
    <section>
      <h1 className="text-xl font-semibold">Add orders</h1>
      <p className="mt-1 mb-4 text-slate-600">Upload a spreadsheet with one parcel in each row. You see what was found before anything is saved.</p>
      <Card>
        <ol className="list-decimal space-y-2 pl-5">
          <li><a href="/order-template.xlsx" download className="text-brand underline">Download the template</a> and fill it in. Its second sheet shows an example.</li>
          <li>Write dates day first, such as 31/01/2027. Amount is the total of the order, in pounds.</li>
          <li>Choose the file. Uploading it again later is safe, because parcels already added are skipped.</li>
        </ol>
        <label className="mt-4 block font-medium">
          Spreadsheet (.xlsx or .csv, up to 200 parcels)
          <input type="file" accept=".xlsx,.csv" onChange={choose} disabled={Boolean(busy)} className="mt-2 block w-full cursor-pointer text-sm font-normal file:mr-3 file:cursor-pointer file:rounded-md file:border-0 file:bg-brand file:px-4 file:py-2 file:text-white" />
        </label>
        <p role="status">{busy && <span className="mt-3 block">{busy}</span>}</p>
        <ErrorText>{error}</ErrorText>
      </Card>
      {file && (
        <>
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold">{file.name}</h2>
              <p className="text-slate-600">
                {file.saved ? `${parcels(count('added'))} added` : `${parcels(count('new'))} ready to add`}
                {count('known') > 0 && `, ${count('known')} already added`}
                {count('problem') > 0 && `, ${count('problem')} to fix`}.
              </p>
            </div>
            {!file.saved && count('new') > 0 && <Button disabled={Boolean(busy)} onClick={save}>Add {parcels(count('new'))}</Button>}
          </div>
          {count('problem') > 0 && <p className="mt-2 text-slate-600">Rows that need fixing are not saved. Correct them in the spreadsheet and upload it again.</p>}
          <ul className="mt-3 divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">{file.checked.map((item) => <Row key={item.row} item={item} />)}</ul>
        </>
      )}
    </section>
  );
}
