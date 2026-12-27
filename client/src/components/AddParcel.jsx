import { useState } from 'react';
import { Link } from 'react-router';
import { uploadOrders } from '../api/orders.js';
import { useAction } from '../hooks/useAction.js';
import { COURIERS, LANGUAGES } from '../labels.js';
import { Button, ErrorText, Field, inputStyle } from './ui.jsx';

const Choice = ({ label, name, options }) => (
  <label className="block">
    {label}
    <select name={name} className={inputStyle}>
      {options.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
    </select>
  </label>
);

// Saved the same way as one row of a spreadsheet, so the server applies the same rules.
export default function AddParcel({ onAdded, firstBox }) {
  const { busy, error, run } = useAction();
  const [problems, setProblems] = useState([]);
  const [done, setDone] = useState('');

  async function submit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = Object.fromEntries([...new FormData(form)].map(([name, value]) => [name, value.trim()]));
    setProblems([]);
    setDone('');
    await run(async () => {
      const { rows: [result] } = await uploadOrders([{ row: 1, ...values }], true);
      if (result.status === 'problem') return setProblems(result.problems);
      setDone(result.status === 'known' ? `Parcel ${result.orderNumber} was already added.` : `Parcel ${result.orderNumber} added. ${result.note ? `${result.note}.` : 'The agent is now following it.'}`);
      form.reset();
      firstBox?.current?.focus({ preventScroll: true });
      return onAdded?.();
    });
  }

  const box = { required: true, autoComplete: 'off', maxLength: 200 };
  return (
    <>
      <form onSubmit={submit}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field ref={firstBox} label="Order number" name="orderNumber" {...box} maxLength={50} />
          <Field label="Tracking number" name="trackingNumber" {...box} />
          <Field label="First name" name="firstName" {...box} maxLength={100} />
          <Field label="Last name" name="lastName" {...box} maxLength={100} />
          <Field label="Customer’s email" name="email" type="email" {...box} />
          <Choice label="Language" name="language" options={Object.values(LANGUAGES).map((name) => [name, name])} />
          <Field label="Item" name="item" {...box} />
          <Field label="Amount in pounds" name="amount" inputMode="decimal" placeholder="20.50" {...box} />
          <Choice label="Courier" name="courier" options={[['', 'Not sure'], ...Object.values(COURIERS).map((name) => [name, name])]} />
          <Field label="Promised date" name="promisedDate" type="date" required />
        </div>
        <ErrorText>{error}</ErrorText>
        {problems.length > 0 && <ul role="alert" className="mt-3 text-bad">{problems.map((problem) => <li key={problem}>{problem}.</li>)}</ul>}
        <p role="status" className={done && 'mt-3 rounded-xl bg-good-soft px-4 py-2 text-good'}>{done}</p>
        <Button type="submit" disabled={busy} className="mt-4">{busy ? 'Adding…' : 'Add parcel'}</Button>
      </form>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-soft px-4 py-3">
        <span className="text-sm">Up to 200 parcels in one spreadsheet</span>
        <Link to="/add-orders" className="rounded-xl border border-line bg-card px-4 py-2 text-sm font-medium hover:border-brand">Want to add more?</Link>
      </div>
    </>
  );
}
