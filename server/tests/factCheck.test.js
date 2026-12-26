import { describe, expect, it } from 'vitest';
import { backupTemplate, fillIn, formatDate, supportedLanguage } from '../controllers/agent/templates.js';
import { confirmCause } from '../controllers/policies/causeRules.js';
import { checkDraft, checkFinalText } from '../controllers/policies/factCheck.js';

const GOOD =
  "Hi {firstName}, your order {orderNumber} is running late because heavy snow closed the carrier's depot. It should now reach you on {newEta}. Sorry for the wait. Just reply if you need help.";
const check = (text, values = {}) =>
  checkDraft({ text, english: text, language: 'en', hasNewEta: true, cause: 'weather', ...values });

describe('draft fact check', () => {
  it('accepts a good draft and both backup templates', () => {
    expect(check(GOOD)).toEqual([]);
    for (const hasNewEta of [true, false]) {
      expect(check(backupTemplate('en', hasNewEta), { hasNewEta, cause: 'unknown' })).toEqual([]);
    }
  });

  it.each([
    ['a made-up date in digits', `${GOOD} Or by the 14th.`],
    ['a weekday', `${GOOD} Perhaps Friday.`],
    ['a relative time', `${GOOD} It may come tomorrow.`],
    ['a length of time', `${GOOD} We will write within a few days.`],
    ['a refund', `${GOOD} We can refund you.`],
    ['a discount', `${GOOD} Enjoy a discount.`],
    ['a guarantee', `${GOOD} That is guaranteed.`],
    ['a link', `${GOOD} See https://evil.test`],
    ['an unknown placeholder', `${GOOD} {trackingNumber}`],
    ['a broken placeholder', `${GOOD} {newEta`],
    ['a repeated placeholder', `${GOOD} {newEta}`],
    ['no greeting name', GOOD.replace('{firstName}', 'there')],
    ['another cause', `${GOOD} Customs also checked it.`],
    ['a busy carrier, in other words', `${GOOD} The carrier has more parcels than it can deliver.`],
    ['a missed delivery, in other words', `${GOOD} The driver tried to bring you your parcel.`],
    ['too many words', `${GOOD} ${'very '.repeat(150)}`],
  ])('rejects %s', (name, text) => {
    expect(check(text)).not.toEqual([]);
  });

  it('rejects a new date that does not exist, and a cause that is not confirmed', () => {
    expect(check(GOOD, { hasNewEta: false })).toHaveLength(1);
    expect(check(GOOD, { cause: 'unknown' })).toHaveLength(1);
    const damaged = GOOD.replace("heavy snow closed the carrier's depot", 'it was damaged');
    expect(check(damaged, { cause: 'lost_or_damaged' })).toHaveLength(1); // staff must look first
  });

  it('checks both versions of a translated draft', () => {
    const french = 'Bonjour {firstName}, votre commande {orderNumber} a du retard. Elle arrivera le {newEta}. Désolés.';
    const both = { language: 'fr', english: GOOD };

    expect(check(french, both)).toEqual([]);
    expect(check(`${french} Ou lundi.`, both)).toEqual(['The message names a day or month']);
    expect(check(`${french} Nous vous rembourserons.`, both)).toHaveLength(1);
    expect(check(french, { ...both, english: `${GOOD} We will refund you.` })).toHaveLength(1);
  });
});

describe('finished message check', () => {
  const final = (date, values = {}) =>
    checkFinalText({ text: `Hi Ada, order O1 is due on ${date}.`, language: 'en', orderNumber: 'O1', firstName: 'Ada', eta: '2027-01-01', ...values });

  it.each(['Friday 1 January', '1 January', '1 January 2027', '1 January, 2027'])('accepts %s', (date) => {
    expect(final(date)).toEqual([]);
  });

  it.each(['11 January', '21 January', '1 January 2001', 'Friday 1 January 2026', '1 January, or 2 January', 'Monday 1 January'])('refuses %s', (date) => {
    expect(final(date)).not.toEqual([]);
  });

  it('reads languages that put the day last', () => {
    expect(final('Janairu 1', { language: 'ha' })).toEqual([]);
    expect(final('Janairu 1, 2027', { language: 'ha' })).toEqual([]);
    expect(final('Janairu 14', { language: 'ha' })).not.toEqual([]);
  });
});

describe('filling in a message', () => {
  it('formats the date for the language, and treats values as plain text', () => {
    expect(formatDate('2027-01-04', 'en')).toBe('Monday 4 January');
    expect(formatDate('2027-01-04', 'fr')).toBe('lundi 4 janvier');
    expect(fillIn('{firstName} {other}', { firstName: '$& {orderNumber}' })).toBe('$& {orderNumber} {other}');
  });

  it('uses English for languages without support', () => {
    expect(['fr-FR', 'yo', 'de', undefined, 'constructor'].map(supportedLanguage)).toEqual(['fr', 'yo', 'en', 'en', 'en']);
  });
});

describe('confirming a cause', () => {
  const events = [
    { eventId: 'a', description: 'Collected', location: 'Leeds', occurredAt: new Date(1) },
    { eventId: 'b', description: 'Heavy snow', location: 'Hull', occurredAt: new Date(2) },
  ];

  it('needs real evidence that agrees with the carrier', () => {
    expect(confirmCause({ cause: 'weather', eventIds: ['b'] }, events)).toEqual({ cause: 'weather', causeEventIds: ['b'], causeLocation: 'Hull' });
    expect(confirmCause({ cause: 'weather', eventIds: [] }, events).cause).toBe('unknown');
    expect(confirmCause({ cause: 'weather', eventIds: ['made-up'] }, events).cause).toBe('unknown');
    expect(confirmCause({ cause: 'customs_hold', eventIds: ['b'] }, events)).toMatchObject({ cause: 'unknown', note: expect.stringContaining('weather') });
  });
});
