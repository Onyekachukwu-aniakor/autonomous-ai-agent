const MINUTE = 60_000;
const DAY = 24 * 60;

const toMinutes = (clock) => {
  const [hours, minutes] = clock.split(':').map(Number);
  return hours * 60 + minutes;
};

const localClock = (now, timeZone) =>
  new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(now);

// If it is quiet hours where the customer lives, returns when they end; otherwise
// null. When the clocks change overnight this can be an hour out, which is safe:
// the send gate checks again before anything goes.
export function quietUntil(now, timeZone, { quietHoursStart, quietHoursEnd }) {
  const time = toMinutes(localClock(now, timeZone));
  const start = toMinutes(quietHoursStart);
  const end = toMinutes(quietHoursEnd);
  const quiet = start <= end ? time >= start && time < end : time >= start || time < end;
  if (!quiet) return null;
  const thisMinute = Math.floor(now.getTime() / MINUTE) * MINUTE;
  return new Date(thisMinute + ((end - time + DAY) % DAY) * MINUTE);
}

// Customers get English until a fluent speaker has checked their language.
export function inCheckedLanguage({ text, english, language }, { checkedLanguages }) {
  const useEnglish = language !== 'en' && english && !checkedLanguages.includes(language);
  return useEnglish ? { text: english, english, language: 'en' } : { text, english, language };
}
