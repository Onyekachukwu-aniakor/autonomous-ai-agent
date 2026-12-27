import { formatDate } from '../agent/templates.js';
import { CLEAR_CAUSES } from '../../models/constants.js';
import { CAUSE_WORDS } from './causeRules.js';

const MAX_WORDS = 150; // the aim is 120; a little over is not worth rejecting

const REFUND =
  /refund|compensat|reimburs|money back|voucher|discount|gift card|rembours|dédommag|indemnis|bon d['’]achat|réduction/iu;

export const mentionsRefund = (text) => REFUND.test(text);

const FORBIDDEN = [
  ['a refund, discount or compensation', REFUND],
  ['a guarantee or promise', /guarantee|\bwe promise\b|garanti|promettons/iu],
  ['a link or email address', /https?:|www\.|@/iu],
];

// A draft never needs these. They would mean that text planted in a carrier's note
// had talked Claude into a scam. Staff may still write them.
const SCAM = [
  ['money or private details', /\b(pay(ing|ments?)?|paid|fees?|charges?|bank\w*|cards?|passwords?|passcodes?|pin|security code|account (number|details)|cartes?|mots? de passe|paiements?|payer|frais|virement)\b/iu],
  ['a phone call or text message', /\b(phone|telephone|call (us|me|this|the|now)|text (us|me)|whatsapp|téléphon\w*|appele[rz])\b/iu],
];

// "May" is left out because it is also an ordinary word.
const ENGLISH_TIMES =
  /\b((mon|tues|wednes|thurs|fri|satur|sun)day|january|february|march|april|june|july|august|september|october|november|december|today|tonight|tomorrow|yesterday|(next|this) week(end)?|(within|in) (a|an|one|two|three|four|five|a few|a couple of|several|the next)( few| couple of)? (hours?|days?|weeks?))\b/i;

const words = (text) => text.split(/\s+/).filter(Boolean);
const placeholders = (text) => (text.match(/\{[^}]*\}?/g) ?? []).sort().join(' ');

const nameIn = (language, part, date) =>
  new Intl.DateTimeFormat(language, { ...part, timeZone: 'UTC' }).format(date).toLowerCase();
const monthNames = (language) =>
  Array.from({ length: 12 }, (_, i) => nameIn(language, { month: 'long' }, new Date(Date.UTC(2027, i, 1))));
const dayNames = (language) =>
  Array.from({ length: 7 }, (_, i) => nameIn(language, { weekday: 'long' }, new Date(Date.UTC(2027, 0, i + 4))));

function mentionsDateName(text, language) {
  const padded = ` ${text.toLowerCase().replace(/[^\p{L}\p{M}]+/gu, ' ')} `;
  return [...monthNames(language), ...dayNames(language)].some((name) => padded.includes(` ${name} `));
}

// Checks a draft before its placeholders are filled in. Returns what is wrong
// with it, in words Claude and staff can both use. Cause and time wording is
// checked in the English version, which staff also read before approving.
export function checkDraft({ text, english, language, hasNewEta, cause }) {
  const problems = [];
  const expected = ['{firstName}', '{orderNumber}', ...(hasNewEta ? ['{newEta}'] : [])].sort().join(' ');

  for (const [label, version] of language === 'en' ? [['message', text]] : [['message', text], ['English version', english]]) {
    const add = (problem) => problems.push(`The ${label} ${problem}`);
    if (placeholders(version) !== expected) add(`must use each of these once and no others: ${expected}`);
    if (/\p{N}/u.test(version)) add('contains a digit');
    if (words(version).length > MAX_WORDS) add('is too long');
    for (const [what, pattern] of [...FORBIDDEN, ...SCAM]) if (pattern.test(version)) add(`mentions ${what}`);
  }

  if (language !== 'en' && mentionsDateName(text, language)) problems.push('The message names a day or month');
  const time = english.match(ENGLISH_TIMES);
  if (time) problems.push(`The message gives a date or time of its own: "${time[0]}"`);

  for (const [name, pattern] of Object.entries(CAUSE_WORDS)) {
    if (name === cause && CLEAR_CAUSES.includes(cause)) continue;
    const found = english.match(pattern);
    if (found) problems.push(`The message suggests a cause that is not confirmed: "${found[0]}"`);
  }
  return problems;
}

const dayAndMonth = (date, language) =>
  new Intl.DateTimeFormat(language === 'en' ? 'en-GB' : language, { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(
    new Date(`${date}T00:00:00Z`),
  );

// Checks a finished message, including one that staff edited: the right order, no
// promises, and no delivery date except the carrier's. Staff may write in English
// whatever the customer's language, so dates are accepted in either.
export function checkFinalText({ text, language, orderNumber, firstName, eta }) {
  const problems = [];
  const languages = [...new Set([language, 'en'])];

  if (!text.includes(orderNumber)) problems.push(`The message must include the order number ${orderNumber}`);
  if (/\{\w*\}/.test(text)) problems.push('The message has an unfilled placeholder');
  for (const [what, pattern] of FORBIDDEN) if (pattern.test(text)) problems.push(`The message mentions ${what}`);

  // Remove what is allowed. Any date left over is not the carrier's.
  let rest = text.replaceAll(orderNumber, ' ').replace(firstName, ' ').toLowerCase(); // Talata and Laraba are names and days
  if (eta) {
    const forms = languages.flatMap((l) => [formatDate(eta, l), dayAndMonth(eta, l)]).map((form) => form.toLowerCase());
    // Not part of a longer number, so "11 January" is not taken for the 1st, and
    // not followed by another year.
    const allowed = new RegExp(`(?<!\\d)(${forms.join('|')})(?!\\d)(,?\\s+${eta.slice(0, 4)}(?!\\d)|(?!,?\\s+\\d{4}(?!\\d)))`, 'gu');
    const withoutEta = rest.replace(allowed, ' ');
    if (withoutEta === rest) problems.push(`The message must give the carrier's date as "${formatDate(eta, language)}"`);
    rest = withoutEta;
  }
  const months = languages.flatMap(monthNames).join('|');
  const days = languages.flatMap(dayNames).join('|');
  const otherDate = rest.match(
    new RegExp(
      `\\d{1,2}\\S{0,2}\\s+(of\\s+)?(${months})|(${months})\\s+\\d{1,2}|\\d{1,4}[/.-]\\d{1,2}[/.-]\\d{1,4}|(?<!\\p{L})(${days})(?!\\p{L})`,
      'u',
    ),
  );
  if (otherDate) problems.push(`The message gives a date that is not the carrier's: "${otherDate[0].trim()}"`);
  return problems;
}
