import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SUBJECTS, TEMPLATES } from '../controllers/agent/templateText.js';
import { fillIn, formatDate } from '../controllers/agent/templates.js';
import { approvalReasons } from '../controllers/policies/approvalRules.js';
import { inCheckedLanguage, quietUntil } from '../controllers/policies/contactRules.js';
import { checkFinalText } from '../controllers/policies/factCheck.js';
import { checkMessage } from '../controllers/policies/sendGate.js';

describe('approval rules', () => {
  const routine = { settings: { pilotMode: false, autoCauses: ['weather'], highValuePence: 5000 }, totalPence: 4999, cause: 'weather', english: 'Late because of snow.' };

  it.each([
    ['a routine update', {}, []],
    ['exactly £50', { totalPence: 5000 }, ['high_value']],
    ['an unknown cause', { cause: 'unknown' }, ['unclear_cause']],
    ['a damaged parcel', { cause: 'lost_or_damaged' }, ['unclear_cause']],
    ['a refund', { english: 'We will refund you.' }, ['refund']],
    ['the pilot', { settings: { pilotMode: true, autoCauses: ['weather'], highValuePence: 5000 } }, ['pilot']],
    ['a kind of delay not switched on yet', { cause: 'customs_hold' }, ['not_automatic']],
    ['several at once', { totalPence: 9000, cause: 'unknown' }, ['high_value', 'unclear_cause']],
  ])('%s', (name, change, expected) => {
    expect(approvalReasons({ ...routine, ...change })).toEqual(expected);
  });
});

describe('quiet hours', () => {
  const night = { quietHoursStart: '21:00', quietHoursEnd: '08:00' };
  const at = (time, zone = 'Europe/London', hours = night) => quietUntil(new Date(time), zone, hours)?.toISOString() ?? null;

  it.each([
    ['2027-01-10T20:59:00Z', null],
    ['2027-01-10T21:00:30Z', '2027-01-11T08:00:00.000Z'],
    ['2027-01-11T00:00:00Z', '2027-01-11T08:00:00.000Z'],
    ['2027-01-11T07:59:00Z', '2027-01-11T08:00:00.000Z'],
    ['2027-01-11T08:00:00Z', null],
  ])('London at %s', (time, expected) => expect(at(time)).toBe(expected));

  it('uses the customer’s own clock', () => {
    expect(at('2027-01-10T20:30:00Z', 'Africa/Lagos')).toBe('2027-01-11T07:00:00.000Z');
    expect(at('2027-01-10T14:00:00Z', 'Asia/Tokyo')).toBe('2027-01-10T23:00:00.000Z');
  });

  it('handles daytime quiet hours, and none at all', () => {
    expect(at('2027-01-10T13:00:00Z', 'Europe/London', { quietHoursStart: '12:00', quietHoursEnd: '14:00' })).toBe('2027-01-10T14:00:00.000Z');
    expect(at('2027-01-10T03:00:00Z', 'Europe/London', { quietHoursStart: '08:00', quietHoursEnd: '08:00' })).toBeNull();
  });
});

describe('language', () => {
  const draft = { text: 'Bonjour', english: 'Hello', language: 'fr' };
  it('uses English until the language has been checked', () => {
    expect(inCheckedLanguage(draft, { checkedLanguages: ['yo'] })).toMatchObject({ text: 'Hello', language: 'en' });
    expect(inCheckedLanguage(draft, { checkedLanguages: ['fr'] })).toMatchObject({ text: 'Bonjour', language: 'fr' });
  });
});

describe('backup messages', () => {
  const rules = readFileSync(new URL('../../business-rules.md', import.meta.url), 'utf8');
  const all = Object.entries(TEMPLATES).flatMap(([language, texts]) => Object.entries(texts).map(([kind, text]) => [language, kind, text]));

  it('have subject lines that match business-rules.md', () => {
    for (const subject of Object.values(SUBJECTS)) expect(rules).toContain(`> ${subject}`);
  });

  it('exist in all five languages', () => expect(all).toHaveLength(20));

  it.each(all)('%s %s matches business-rules.md and passes the final check', (language, kind, text) => {
    expect(rules).toContain(`> ${text}`);
    const eta = text.includes('{newEta}') ? '2027-03-04' : null;
    const filled = fillIn(text, { firstName: 'Ada', orderNumber: 'DEMO-1001', newEta: eta && formatDate(eta, language) });
    expect(checkFinalText({ text: filled, language, orderNumber: 'DEMO-1001', firstName: 'Ada', eta })).toEqual([]);
  });
});

describe('the final text check', () => {
  const check = (text, change) => checkFinalText({ text, language: 'en', orderNumber: 'O-12', firstName: 'Ada', eta: '2027-03-04', ...change });

  it.each([
    ['Hi Ada, O-12 is due on Thursday 4 March.'],
    ['Hi Ada, O-12 is due on 4 March. It may be earlier.'],
  ])('accepts: %s', (text) => expect(check(text)).toEqual([]));

  it.each([
    ['no order number', 'It is due on 4 March.', /order number/],
    ['no date', 'O-12 is late.', /carrier's date/],
    ['another date as well', 'O-12 is due on 4 March, or 6 March.', /not the carrier's/],
    ['another day name', 'O-12 is due on 4 March, maybe Friday.', /not the carrier's/],
    ['a numeric date', 'O-12 is due on 4 March (05/03/2027).', /not the carrier's/],
    ['a refund', 'O-12 is due on 4 March. We will refund you.', /refund/],
    ['a link', 'O-12 is due on 4 March. See https://x.test', /link/],
    ['an unfilled placeholder', 'Hi {firstName}, O-12 is due on 4 March.', /placeholder/],
  ])('rejects %s', (name, text, problem) => expect(check(text).join()).toMatch(problem));

  it('allows no date when the carrier gives none', () => {
    expect(check('O-12 is late.', { eta: null })).toEqual([]);
    expect(check('O-12 is due on 4 March.', { eta: null })).toHaveLength(1);
  });

  it('knows that some first names are also days', () => {
    expect(check('Sannu Laraba, O-12 ta yi jinkiri.', { language: 'ha', firstName: 'Laraba', eta: null })).toEqual([]);
  });
});

describe('the send gate', () => {
  const NOON = new Date('2027-03-01T12:00:00Z');
  const base = {
    message: { messageType: 'delay_update', payload: { text: 'O-1 is due on 4 March.', english: 'O-1 is due on 4 March.', language: 'en', factsKey: 'k' } },
    delayCase: { status: 'open', stage: 'ready_to_send', factsKey: 'k' },
    shipment: { status: 'in_transit', promisedDate: '2027-02-28', etaDate: '2027-03-04' },
    customer: { firstName: 'Ada', timeZone: 'Europe/London', acceptsUpdates: true },
    order: { orderNumber: 'O-1' },
    settings: { offSwitch: false, pilotMode: false, autoCauses: ['weather'], highValuePence: 5000, holdingMessages: true, maxMessagesPerDelivery: 3, quietHoursStart: '21:00', quietHoursEnd: '08:00', silentParcelHours: 48, checkedLanguages: [] },
    sentCount: 2,
    now: NOON,
  };
  const gate = (change = {}) =>
    checkMessage(Object.fromEntries(Object.entries(base).map(([k, v]) => [k, change[k] && Object.getPrototypeOf(v) === Object.prototype ? { ...v, ...change[k] } : (change[k] ?? v)])));

  it('sends when everything is right', () => expect(gate()).toEqual({ action: 'send', text: base.message.payload.text }));

  it.each([
    ['the off switch', { settings: { offSwitch: true } }, { action: 'hold' }],
    ['a closed case', { delayCase: { status: 'closed' } }, { action: 'cancel' }],
    ['a changed parcel', { delayCase: { factsKey: 'new' } }, { action: 'cancel' }],
    ['staff having the case', { delayCase: { stage: 'with_staff' } }, { action: 'cancel' }],
    ['a case not ready yet', { delayCase: { stage: 'investigated' } }, { action: 'hold' }],
    ['a finished case', { delayCase: { stage: 'notified' } }, { action: 'cancel' }],
    ['a parcel that has arrived', { shipment: { status: 'delivered' } }, { action: 'cancel' }],
    ['an ETA that has gone by', { now: new Date('2027-03-05T12:00:00Z') }, { action: 'cancel', nextStage: 'with_staff' }],
    ['an opted-out customer', { customer: { acceptsUpdates: false } }, { action: 'cancel', nextStage: 'investigated' }],
    ['the message limit', { sentCount: 3 }, { action: 'cancel', nextStage: 'notified' }],
    ['quiet hours', { now: new Date('2027-03-01T23:00:00Z') }, { action: 'wait', until: new Date('2027-03-02T08:00:00Z') }],
  ])('stops for %s', (name, change, expected) => expect(gate(change)).toMatchObject(expected));

  it.each([
    ['the pilot is back on', { settings: { pilotMode: true } }],
    ['that kind of delay is no longer automatic', { settings: { autoCauses: [] } }],
    ['the order now counts as high-value', { settings: { highValuePence: 1000 } }],
  ])('asks staff after all when %s, but only if nobody approved it', (name, change) => {
    const about = { ...change, delayCase: { cause: 'weather' }, order: { totalPence: 2000 } };
    expect(gate({ ...about, message: { automatic: true } })).toMatchObject({ action: 'cancel', nextStage: 'investigated' });
    expect(gate(about).action).toBe('send');
  });

  const final = (messageType, text, shipment) => ({ message: { messageType, payload: { text, language: 'en', factsKey: 'k', etaVersion: 2 } }, delayCase: { stage: 'notified' }, shipment: { etaVersion: 2, ...shipment } });
  const arrived = final('delivered', 'O-1 has been delivered.', { status: 'delivered' });
  const onTime = final('back_on_track', 'O-1 is expected on 4 March.', { promisedDate: '2027-03-05' });

  it('sends final messages, and "delivered" even at the message limit', () => {
    expect(gate({ ...arrived, sentCount: 3 }).action).toBe('send');
    expect(gate(onTime).action).toBe('send');
  });

  it.each([
    ['late again', { ...onTime, shipment: { etaVersion: 2 } }, { action: 'cancel' }],
    ['delivered meanwhile', { ...onTime, shipment: { ...onTime.shipment, status: 'delivered' } }, { action: 'cancel' }],
    ['given a new date', { ...onTime, shipment: { ...onTime.shipment, etaVersion: 3 } }, { action: 'cancel' }],
    ['at the message limit', { ...onTime, sentCount: 3 }, { action: 'cancel', close: true }],
    ['opted out', { ...arrived, customer: { acceptsUpdates: false } }, { action: 'cancel', close: true }],
    ['with staff', { ...arrived, delayCase: { stage: 'with_staff' } }, { action: 'cancel' }],
  ])('stops a final message for a case that is %s', (name, change, expected) => {
    expect(gate(change)).toMatchObject(expected);
  });

  it('sends a holding message only while staff have not answered, and never in the pilot', () => {
    const holding = { message: { messageType: 'holding', payload: { text: 'O-1 is late.', language: 'en', factsKey: 'k' } } };
    expect(gate({ ...holding, delayCase: { stage: 'awaiting_approval' } }).action).toBe('send');
    expect(gate({ ...holding, delayCase: { stage: 'ready_to_send' } }).action).toBe('cancel');
    expect(gate({ ...holding, delayCase: { stage: 'awaiting_approval' }, settings: { pilotMode: true } }).action).toBe('cancel');
    expect(gate({ ...holding, delayCase: { stage: 'awaiting_approval' }, settings: { holdingMessages: false } }).action).toBe('cancel');
  });
});
