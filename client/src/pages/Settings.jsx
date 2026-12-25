import { useState } from 'react';
import { getSettings, saveSettings } from '../api/admin.js';
import { Button, Card, ErrorText, Field } from '../components/ui.jsx';
import { useAuth } from '../context/auth.js';
import { useWaiting } from '../context/waiting.js';
import { useAction } from '../hooks/useAction.js';
import { useLoad } from '../hooks/useLoad.js';
import { LANGUAGES } from '../labels.js';

const number = (min, max) => ({ type: 'number', min, max, step: 1 });
// [setting, label, input, hint]. The limits match the server's.
const FIELDS = [
  ['silentParcelHours', 'Hours without a scan before a parcel counts as late', number(1, 720)],
  ['highValuePence', 'High-value order, in pounds', { type: 'number', min: 0, max: 1_000_000, step: 0.01 }, 'Orders of this amount or more always need approval.'],
  ['incidentMinParcels', 'Late parcels that make a shared incident', number(2, 1000)],
  ['incidentWindowHours', 'Found within this many hours', number(1, 720)],
  ['maxMessagesPerDelivery', 'Most messages for one delivery', number(1, 20), 'The final “delivered” message does not count.'],
  ['approvalTimeoutMinutes', 'Minutes before a holding message is sent', number(1, 10_080), 'If staff have not decided. Never during the pilot.'],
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
        <p className="text-slate-600">{on ? onText : offText}</p>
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

function Languages({ checked, isAdmin, busy, onSave }) {
  function toggle(code) {
    if (checked.includes(code)) onSave(checked.filter((other) => other !== code));
    else if (window.confirm(`Has a fluent ${LANGUAGES[code]} speaker checked the messages? Customers will start to get them in ${LANGUAGES[code]}.`)) onSave([...checked, code]);
  }
  return (
    <Card>
      <h2 className="font-semibold">Languages checked by a fluent speaker</h2>
      <p className="text-slate-600">Customers who use any other language get English.</p>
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
      <h1 className="text-xl font-semibold">Settings</h1>
      {!isAdmin && <p className="text-slate-600">Only admins can change these.</p>}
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
        onText="On. Staff approve every message."
        offText="Off. Routine messages are sent without approval."
        turnOn="Start the pilot"
        turnOff="End the pilot"
        askOn="Turn pilot mode on? Staff will have to approve every new message."
        askOff="End the pilot? The agent will then send routine messages to customers without asking anyone."
        onChange={(pilotMode) => saveNow({ pilotMode })}
      />
      <Limits settings={settings} isAdmin={isAdmin} onSave={save} />
      <Languages checked={settings.checkedLanguages} isAdmin={isAdmin} busy={busy} onSave={(checkedLanguages) => saveNow({ checkedLanguages })} />
    </section>
  );
}
