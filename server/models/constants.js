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

// Clear enough to tell a customer. The others need staff to look first.
export const CLEAR_CAUSES = ['weather', 'carrier_backlog', 'customs_hold', 'failed_attempt', 'address_problem'];

export const MESSAGE_TYPES = ['delay_update', 'holding', 'back_on_track', 'delivered'];

export const CASE_STATUSES = ['open', 'closed']; // also used for incidents

export const CASE_STAGES = [
  'detected',
  'investigating',
  'investigated', // stays here if there is nothing to send, such as for an opted-out customer
  'awaiting_approval',
  'ready_to_send', // approved or routine; the message is in the outbox
  'notified',
  'with_staff',
];

export const APPROVAL_STATUSES = ['pending', 'approved', 'rejected', 'withdrawn'];

// Besides English. Used only after a fluent speaker has checked the wording.
export const TRANSLATED_LANGUAGES = ['fr', 'ig', 'ha', 'yo'];

export const ALERT_TYPES = ['schedule_stopped', 'job_failed', 'helpdesk_down', 'email_down', 'carrier_down', 'claude_unavailable', 'automation_stopped'];

// new: nobody has written to the customer. open: waiting for us. pending: waiting for them.
export const TICKET_STATUSES = ['new', 'open', 'pending', 'solved'];
