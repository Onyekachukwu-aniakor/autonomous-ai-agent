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

export const caseState = ({ status, stage, closedReason }) => (status === 'closed' ? `Closed: ${CLOSED[closedReason]?.toLowerCase()}` : STAGES[stage]);
