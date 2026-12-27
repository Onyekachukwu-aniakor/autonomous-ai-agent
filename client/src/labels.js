// What the server's codes are called on screen.
export const STAGES = {
  detected: 'Waiting for the agent',
  investigating: 'Being investigated',
  investigated: 'Investigated',
  awaiting_approval: 'Needs approval',
  ready_to_send: 'Message on its way',
  notified: 'Customer told',
  with_staff: 'With staff',
};

export const CAUSES = {
  weather: 'Weather',
  carrier_backlog: 'Carrier backlog',
  customs_hold: 'Customs hold',
  failed_attempt: 'Failed delivery attempt',
  address_problem: 'Address problem',
  lost_or_damaged: 'Lost or damaged',
  unknown: 'Not known',
};

export const DELAYS = {
  late_eta: 'Expected after the promised date',
  silent_parcel: 'No carrier scan for too long',
  promise_passed: 'The promised date has passed',
};

export const REASONS = {
  pilot: 'Pilot: staff approve everything',
  high_value: 'High-value order',
  unclear_cause: 'The cause is not clear',
  refund: 'Mentions a refund',
  not_automatic: 'This kind of delay is not automatic yet',
  daily_limit: 'Today’s limit for automatic messages is reached',
};

export const CLOSED = {
  delivered: 'Delivered',
  delivered_before_contact: 'Delivered before any message',
  back_on_track: 'Back on time',
  cancelled: 'Cancelled',
  returned: 'Returned',
  solved_by_staff: 'Solved by staff',
  data_deleted: 'Customer data deleted',
};

export const MESSAGES = {
  delay_update: 'Delay update',
  holding: 'Holding message',
  back_on_track: 'Back on track',
  delivered: 'Delivered',
};

export const LANGUAGES = { en: 'English', fr: 'French', ig: 'Igbo', ha: 'Hausa', yo: 'Yoruba' };

export const PARCELS = {
  pending: 'Not scanned yet',
  in_transit: 'On its way',
  out_for_delivery: 'Out for delivery',
  exception: 'Carrier reported a problem',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
  returned: 'Returned',
};

// The same names as COURIERS on the server, which reads them back when a parcel is added.
export const COURIERS = {
  royal_mail: 'Royal Mail',
  parcelforce: 'Parcelforce',
  evri: 'Evri',
  dpd: 'DPD',
  yodel: 'Yodel',
  inpost: 'InPost',
  amazon: 'Amazon Shipping',
  dhl_parcel: 'DHL Parcel',
  dhl_express: 'DHL Express',
  ups: 'UPS',
  fedex: 'FedEx',
};

export const AGENT_WORK = {
  found: 'Found a delay on order',
  investigated: 'Investigated order',
  sent: 'Sent a message about order',
  closed: 'Closed the case for order',
};

// [words, colour] for one parcel. Late matters more than where it is.
export const parcelState = ({ late, status }) => (late ? ['Late', 'bad'] : [PARCELS[status], status === 'delivered' ? 'good' : status === 'exception' ? 'warn' : ['in_transit', 'out_for_delivery'].includes(status) ? 'info' : 'plain']);

// The buttons above a list of parcels, with how many are in each once that is known.
export const parcelGroups = (counts) => [['all', 'All'], ['late', 'Late'], ['on_time', 'On time'], ['delivered', 'Delivered']].map(([group, label]) => [group, counts ? `${label} ${counts[group]}` : label]);

export const STAGE_TONES = { awaiting_approval: 'warn', ready_to_send: 'good', notified: 'good', with_staff: 'info' };

export const caseState = ({ status, stage, closedReason }) => (status === 'closed' ? `Closed: ${CLOSED[closedReason]?.toLowerCase()}` : STAGES[stage]);
