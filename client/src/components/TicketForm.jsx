import { useRef, useState } from 'react';
import { errorText } from '../api/client.js';
import { addNote, sendReply, setStatus } from '../api/tickets.js';

const buttonStyle = 'cursor-pointer rounded-md px-4 py-2 font-medium disabled:cursor-default disabled:opacity-60';

export default function TicketForm({ ticket, agentActive, onChange }) {
  const [text, setText] = useState('');
  const [isNote, setIsNote] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // The same message keeps its ID when it is sent again, so it cannot go twice.
  const last = useRef({});

  async function run(work) {
    setBusy(true);
    setError('');
    try {
      onChange(await work());
      return true;
    } catch (problem) {
      setError(errorText(problem));
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function submit(event) {
    event.preventDefault();
    const message = text.trim();
    if (last.current.message !== message || last.current.isNote !== isNote) last.current = { message, isNote, requestId: crypto.randomUUID() };
    const body = { text: message, requestId: last.current.requestId };
    if (await run(() => (isNote ? addNote(ticket._id, body) : sendReply(ticket._id, body)))) {
      last.current = {};
      setText('');
    }
  }

  const solved = ticket.status === 'solved';
  return (
    <form onSubmit={submit} className="rounded-lg border border-slate-200 bg-white p-4">
      <fieldset className="flex gap-6">
        <legend className="sr-only">Who sees this</legend>
        <label className="cursor-pointer"><input type="radio" name="kind" checked={!isNote} onChange={() => setIsNote(false)} /> Reply to customer</label>
        <label className="cursor-pointer"><input type="radio" name="kind" checked={isNote} onChange={() => setIsNote(true)} /> Private note</label>
      </fieldset>
      <textarea
        value={text}
        onChange={(event) => setText(event.target.value)}
        aria-label={isNote ? 'Private note' : 'Reply to customer'}
        rows={5}
        maxLength={5000}
        required
        className="mt-3 w-full rounded-md border border-slate-300 px-3 py-2"
      />
      {!isNote && agentActive && <p className="text-sm text-slate-600">After you reply, the agent sends nothing more about this delay.</p>}
      {error && <p role="alert" className="mt-2 text-red-700">{error}</p>}
      <div className="mt-3 flex flex-wrap gap-3">
        <button disabled={busy || !text.trim()} className={`${buttonStyle} bg-brand text-white enabled:hover:bg-brand-dark`}>
          {busy ? 'Please wait…' : isNote ? 'Save note' : 'Send reply'}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => run(() => setStatus(ticket._id, solved ? 'open' : 'solved'))}
          className={`${buttonStyle} border border-slate-300 enabled:hover:border-brand`}
        >
          {solved ? 'Open again' : 'Mark as solved'}
        </button>
      </div>
    </form>
  );
}
