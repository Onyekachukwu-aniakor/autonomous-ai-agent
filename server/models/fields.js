// Delivery dates are plain calendar days, not moments in time. Storing them as
// YYYY-MM-DD text avoids a day shifting between time zones, and still sorts.
export const calendarDate = {
  type: String,
  validate: {
    validator: (value) => {
      if (value == null) return true;
      const date = new Date(`${value}T00:00:00Z`);
      return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
    },
    message: '{VALUE} is not a real YYYY-MM-DD date',
  },
};

// Money is stored in whole pence, because decimals such as 0.1 + 0.2 are inexact.
export const pence = {
  type: Number,
  min: 0,
  validate: { validator: Number.isInteger, message: '{VALUE} is not a whole number of pence' },
};
