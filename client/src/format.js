const format = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
export const dateTime = (value) => (value ? format.format(new Date(value)) : 'Not yet');

const day = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
export const calendarDate = (value) => (value ? day.format(new Date(`${value}T00:00:00Z`)) : 'Not given');

const short = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
export const shortDate = (value) => short.format(new Date(`${value}T00:00:00Z`));

const clock = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' });
export const time = (value) => clock.format(new Date(value));

// Rounded down, so 94.9% never looks like the 95% target.
export const percent = (part, whole) => (whole ? `${Math.floor((part / whole) * 100)}%` : 'None yet');

export const initials = (name) => name.split(/\s+/).map((word) => word[0]).slice(0, 2).join('').toUpperCase();

export const pounds = (pence) => `£${(pence / 100).toFixed(2)}`;
export const fullName = ({ firstName, lastName }) => `${firstName} ${lastName}`;

// "with_staff" becomes "With staff".
export const words = (value = '') => value.charAt(0).toUpperCase() + value.slice(1).replaceAll('_', ' ');
