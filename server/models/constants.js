export const SHIPMENT_STATUSES = [
  'pending', // ordered, but no carrier scan yet
  'in_transit',
  'out_for_delivery',
  'exception', // the carrier reported a problem
  'delivered',
  'cancelled',
  'returned',
];

export const CAUSES = [
  'weather',
  'carrier_backlog',
  'customs_hold',
  'failed_attempt',
  'address_problem',
  'lost_or_damaged',
  'unknown',
];

export const MESSAGE_TYPES = ['delay_update', 'holding', 'back_on_track', 'delivered'];

export const CASE_STATUSES = ['open', 'closed']; // also used for incidents

export const CASE_STAGES = ['detected', 'investigating', 'investigated', 'awaiting_approval', 'notified', 'with_staff'];

export const APPROVAL_STATUSES = ['pending', 'approved', 'rejected'];
