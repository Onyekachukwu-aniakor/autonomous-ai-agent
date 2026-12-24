// The languages customers can be written to in. Any other gets English.
export const LANGUAGES = { en: 'English', fr: 'French', ig: 'Igbo', ha: 'Hausa', yo: 'Yoruba' };

export function supportedLanguage(language) {
  const base = language?.toLowerCase().split('-')[0];
  return Object.hasOwn(LANGUAGES, base) ? base : 'en';
}

// Backup wording from section 5 of business-rules.md, in English only until
// fluent speakers have checked the others.
const WITH_ETA =
  "Hi {firstName}, your order {orderNumber} is running late. The carrier now expects to deliver it on {newEta}. We're sorry for the wait. We're keeping an eye on it and will let you know if anything changes. You can reply to this email if you need help.";
const WITHOUT_ETA =
  "Hi {firstName}, your order {orderNumber} is running late and we're looking into it. We're sorry for the wait. We'll update you as soon as we know more. You can reply to this email if you need help.";

export const backupTemplate = (hasNewEta) => (hasNewEta ? WITH_ETA : WITHOUT_ETA);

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
