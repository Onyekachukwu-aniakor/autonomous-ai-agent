const format = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
export const dateTime = (value) => format.format(new Date(value));

const day = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
export const calendarDate = (value) => (value ? day.format(new Date(`${value}T00:00:00Z`)) : 'Not given');

// "with_staff" becomes "With staff".
export const words = (value = '') => value.charAt(0).toUpperCase() + value.slice(1).replaceAll('_', ' ');
