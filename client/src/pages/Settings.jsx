import { useState } from 'react';
import { getAutomation, getSettings, saveSettings } from '../api/admin.js';
import { Button, Card, ErrorText, Field } from '../components/ui.jsx';
import { useAuth } from '../context/auth.js';
import { useWaiting } from '../context/waiting.js';
import { useAction } from '../hooks/useAction.js';
import { useLoad } from '../hooks/useLoad.js';
import { CAUSES, LANGUAGES } from '../labels.js';
import { REVIEW, add, meetsTarget } from '../review.js';

const number = (min, max) => ({ type: 'number', min, max, step: 1 });
// [setting, label, input, hint]. The limits match the server's.
const FIELDS = [
  ['silentParcelHours', 'Hours without a scan before a parcel counts as late', number(1, 720)],
  ['highValuePence', 'High-value order, in pounds', { type: 'number', min: 0, max: 1_000_000, step: 0.01 }, 'Orders of this amount or more always need approval.'],
  ['incidentMinParcels', 'Late parcels that make a shared incident', number(2, 1000)],
  ['incidentWindowHours', 'Found within this many hours', number(1, 720)],
  ['maxMessagesPerDelivery', 'Most messages for one delivery', number(1, 20), 'The final “delivered” message does not count.'],
  ['approvalTimeoutMinutes', 'Minutes before a holding message is sent', number(1, 10_080), 'If staff have not decided. Only while holding messages are ticked, and never during the pilot.'],
  ['autoDailyLimit', 'Most delay updates sent without approval in a day', number(1, 1000), 'After that, the rest of the day’s wait for approval.'],
  ['quietHoursStart', 'Quiet hours start', { type: 'time' }, 'In the customer’s time zone.'],
  ['quietHoursEnd', 'Quiet hours end', { type: 'time' }],
];
const toInput = (name, value) => (name === 'highValuePence' ? value / 100 : value);
function fromInput(name, value) {
  if (name.startsWith('quietHours')) return value;
  return name === 'highValuePence' ? Math.round(Number(value) * 100) : Number(value);
}

function Switch({ title, on, onText, offText, turnOn, turnOff, askOn, askOff, disabled, onChange }) {
  const change = () => window.confirm(on ? askOff : askOn) && onChange(!on);
  return (
    <Card className="flex flex-wrap items-center justify-between gap-4">
      <div className="min-w-0 flex-1 basis-64">
        <h2 className="font-semibold">{title}</h2>
        <p className="text-muted">{on ? onText : offText}</p>
      </div>
      {!disabled && <Button look="plain" onClick={change}>{on ? turnOff : turnOn}</Button>}
    </Card>
  );
}

function Limits({ settings, isAdmin, onSave }) {
  const { busy, error, run } = useAction();
  const [saved, setSaved] = useState(false);

  async function submit(event) {
    event.preventDefault();
    const { elements } = event.currentTarget;
    // Only what was changed here, so two admins do not undo each other's work.
    const changed = FIELDS.map(([name]) => elements[name]).filter((input) => input.value !== input.defaultValue);
    const changes = Object.fromEntries(changed.map(({ name, value }) => [name, fromInput(name, value)]));
    setSaved(false);
    if (!Object.keys(changes).length || (await run(() => onSave(changes)))) setSaved(true);
  }

  return (
    <Card>
      <form onSubmit={submit} onChange={() => setSaved(false)}>
        <h2 className="mb-4 font-semibold">Limits and times</h2>
        {/* The value is in the key, so a box shows what another admin has just saved. */}
        <fieldset disabled={!isAdmin || busy} className="grid gap-4 sm:grid-cols-2">
          {FIELDS.map(([name, label, input, hint]) => <Field key={`${name}:${settings[name]}`} name={name} label={label} hint={hint} required defaultValue={toInput(name, settings[name])} {...input} />)}
        </fieldset>
        <ErrorText>{error}</ErrorText>
        {isAdmin && (
          <div className="mt-4 flex items-center gap-4">
            <Button type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save'}</Button>
            <span role="status">{saved && 'Saved'}</span>
          </div>
        )}
      </form>
    </Card>
  );
}

const progress = (decisions) => `${add(decisions)} decided, ${decisions.unchanged} approved unchanged`;

function endPilotText({ autoCauses, holdingMessages }, record) {
  const kinds = autoCauses.map((cause) => CAUSES[cause]).join(', ');
  return [
    'End the pilot?',
    kinds ? `The agent will send messages about these delays without asking anyone: ${kinds}.` : 'Every delay update will still need approval, because no kind of delay is ticked under “Sent without approval”.',
    holdingMessages && 'It will also send holding messages by itself.',
    !(record && meetsTarget(record.decisions)) && 'The target of 100 decided messages, with 95% approved unchanged, is not met yet. It is safer to wait.',
  ].filter(Boolean).join(' ');
}

function Automation({ settings, record, isAdmin, busy, onSave }) {
  const { autoCauses, holdingMessages, pilotMode, autoDailyLimit } = settings;
  const live = !pilotMode;
  const decided = record ? add(record.decisions) : 0;

  function toggle(cause) {
    if (autoCauses.includes(cause)) onSave({ autoCauses: autoCauses.filter((other) => other !== cause) });
    else if (!live || window.confirm(`Send messages about this without approval from now on: ${CAUSES[cause]}?`)) onSave({ autoCauses: [...autoCauses, cause] });
  }
  function toggleHolding() {
    if (holdingMessages || !live || window.confirm('Send holding messages without approval from now on?')) onSave({ holdingMessages: !holdingMessages });
  }

  const tick = (key, checked, onChange, title, about) => (
    <label key={key} className={`flex items-start gap-3 py-3 ${isAdmin ? 'cursor-pointer' : ''}`}>
      <input type="checkbox" className="mt-1.5" checked={checked} disabled={!isAdmin || busy} onChange={onChange} />
      <span className="min-w-0">{title}<span className="block text-sm text-muted">{about}</span></span>
    </label>
  );
  return (
    <Card>
      <h2 className="font-semibold">Sent without approval</h2>
      <p className="text-muted">
        {live ? 'The pilot has ended, so the kinds of delay ticked here go out by themselves.' : 'Nothing here takes effect while pilot mode is on. After the pilot, tick one kind of delay at a time.'}
        {' '}High-value orders, refunds and unclear causes always need approval.
      </p>
      {record && (
        <div className="mt-4">
          <p className="font-medium">{meetsTarget(record.decisions) ? 'Ready: the target is met' : 'Not ready yet'}</p>
          <progress aria-label="Messages decided" className="my-2 h-2 w-full accent-(--brand)" max={REVIEW.decisions} value={Math.min(decided, REVIEW.decisions)} />
          <p className="text-sm text-muted">{progress(record.decisions)}. The target is {REVIEW.decisions} decided, with {REVIEW.unchanged * 100}% approved unchanged.</p>
          {live && <p className="mt-1 text-sm text-muted">Released without approval today: {record.today} of {autoDailyLimit}.</p>}
        </div>
      )}
      <div className="mt-3 divide-y divide-line">
        {/* The server never sends the other causes without approval. */}
        {Object.keys(CAUSES).filter((cause) => !['lost_or_damaged', 'unknown'].includes(cause)).map((cause) => tick(cause, autoCauses.includes(cause), () => toggle(cause), CAUSES[cause], record && progress(record.causes[cause])))}
        {tick('holding', holdingMessages, toggleHolding, 'Holding messages', 'Tells the customer we are looking into it, if staff have not decided in time.')}
      </div>
    </Card>
  );
}

function Languages({ checked, isAdmin, busy, onSave }) {
  function toggle(code) {
    if (checked.includes(code)) onSave(checked.filter((other) => other !== code));
    else if (window.confirm(`Has a fluent ${LANGUAGES[code]} speaker checked the messages? Customers will start to get them in ${LANGUAGES[code]}.`)) onSave([...checked, code]);
  }
  return (
    <Card>
      <h2 className="font-semibold">Languages checked by a fluent speaker</h2>
      <p className="text-muted">Customers who use any other language get English.</p>
      <div className="mt-3 flex flex-wrap gap-6">
        {Object.entries(LANGUAGES).filter(([code]) => code !== 'en').map(([code, name]) => (
          <label key={code} className={isAdmin ? 'cursor-pointer' : ''}>
            <input type="checkbox" checked={checked.includes(code)} disabled={!isAdmin || busy} onChange={() => toggle(code)} /> {name}
          </label>
        ))}
      </div>
    </Card>
  );
}

export default function Settings() {
  const { data: settings, error, setData } = useLoad(getSettings);
  const { data: record } = useLoad(getAutomation);
  const isAdmin = useAuth().user.role === 'admin';
  const waiting = useWaiting();
  const { busy, error: saveError, run } = useAction();

  async function save(changes) {
    setData(await saveSettings(changes));
    waiting.reload();
  }
  const saveNow = (changes) => run(() => save(changes));

  if (!settings) return error ? <ErrorText>{error}</ErrorText> : <p>Loading…</p>;
  return (
    <section className="space-y-4">
      <h1 className="title">Settings</h1>
      {!isAdmin && <p className="text-muted">Only admins can change these.</p>}
      <ErrorText>{saveError || error}</ErrorText>
      <Switch
        title="Messages from the agent"
        on={!settings.offSwitch}
        disabled={!isAdmin || busy}
        onText="On. The agent can send messages to customers."
        offText="Off. The agent sends nothing. It still investigates, and staff can still reply to customers."
        turnOn="Switch on"
        turnOff="Switch off"
        askOn="Switch the agent on? Messages that are waiting will be checked again and then sent."
        askOff="Switch the agent off? It will send nothing to customers until it is switched on again."
        onChange={(on) => saveNow({ offSwitch: !on })}
      />
      <Switch
        title="Pilot mode"
        on={settings.pilotMode}
        disabled={!isAdmin || busy}
        onText="On. Staff approve every delay update."
        offText="Off. The kinds of delay ticked below are sent without approval."
        turnOn="Start the pilot"
        turnOff="End the pilot"
        askOn="Turn pilot mode on? Staff will have to approve every delay update that has not gone out yet."
        askOff={endPilotText(settings, record)}
        onChange={(pilotMode) => saveNow({ pilotMode })}
      />
      <Automation settings={settings} record={record} isAdmin={isAdmin} busy={busy} onSave={saveNow} />
      <Limits settings={settings} isAdmin={isAdmin} onSave={save} />
      <Languages checked={settings.checkedLanguages} isAdmin={isAdmin} busy={busy} onSave={(checkedLanguages) => saveNow({ checkedLanguages })} />
    </section>
  );
}
