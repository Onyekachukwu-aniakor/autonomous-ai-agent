import { CAUSE_WORDS, CLEAR_CAUSES } from './causeRules.js';

const MAX_WORDS = 150; // the aim is 120; a little over is not worth rejecting

const FORBIDDEN = [
  ['a refund, discount or compensation', /refund|compensat|reimburs|money back|voucher|discount|gift card|rembours|dédommag|indemnis|bon d['’]achat|réduction/iu],
  ['a guarantee or promise', /guarantee|\bwe promise\b|garanti|promettons/iu],
  ['a link or email address', /https?:|www\.|@/iu],
];

// "May" is left out because it is also an ordinary word.
const ENGLISH_TIMES =
  /\b((mon|tues|wednes|thurs|fri|satur|sun)day|january|february|march|april|june|july|august|september|october|november|december|today|tonight|tomorrow|yesterday|(next|this) week(end)?|(within|in) (a|an|one|two|three|four|five|a few|a couple of|several|the next)( few| couple of)? (hours?|days?|weeks?))\b/i;

const words = (text) => text.split(/\s+/).filter(Boolean);
const placeholders = (text) => (text.match(/\{[^}]*\}?/g) ?? []).sort().join(' ');

function dateNames(language) {
  const name = (part, date) => new Intl.DateTimeFormat(language, { ...part, timeZone: 'UTC' }).format(date).toLowerCase();
  return [
    ...Array.from({ length: 12 }, (_, i) => name({ month: 'long' }, new Date(Date.UTC(2027, i, 1)))),
    ...Array.from({ length: 7 }, (_, i) => name({ weekday: 'long' }, new Date(Date.UTC(2027, 0, i + 4)))),
  ];
}

function mentionsDateName(text, language) {
  const padded = ` ${text.toLowerCase().replace(/[^\p{L}\p{M}]+/gu, ' ')} `;
  return dateNames(language).some((name) => padded.includes(` ${name} `));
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
    for (const [what, pattern] of FORBIDDEN) if (pattern.test(version)) add(`mentions ${what}`);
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
