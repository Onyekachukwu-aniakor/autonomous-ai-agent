import { SUBJECTS, TEMPLATES } from './templateText.js';

// The languages customers can be written to in. Any other gets English.
export const LANGUAGES = { en: 'English', fr: 'French', ig: 'Igbo', ha: 'Hausa', yo: 'Yoruba' };

export function supportedLanguage(language) {
  const base = language?.toLowerCase().split('-')[0];
  return Object.hasOwn(LANGUAGES, base) ? base : 'en';
}

export const backupTemplate = (language, hasNewEta) => TEMPLATES[language][hasNewEta ? 'withEta' : 'withoutEta'];

// English until the customer's language has been checked and its subject translated.
export function emailSubject(language, orderNumber, { checkedLanguages }) {
  const base = supportedLanguage(language);
  return fillIn((checkedLanguages.includes(base) && SUBJECTS[base]) || SUBJECTS.en, { orderNumber });
}

// Weekday order is unreliable in the software's Igbo, Hausa and Yoruba data, so
// those show the day and month only.
export function formatDate(date, language) {
  return new Intl.DateTimeFormat(language === 'en' ? 'en-GB' : language, {
    ...(['en', 'fr'].includes(language) && { weekday: 'long' }),
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }).format(new Date(`${date}T00:00:00Z`));
}

// Claude never sees or writes these values, so it cannot get them wrong.
export const fillIn = (text, values) => text.replace(/\{(\w+)\}/g, (whole, name) => values[name] ?? whole);
