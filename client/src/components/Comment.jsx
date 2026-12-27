import { dateTime } from '../format.js';

const EMAIL = {
  sending: ['Sending, or not confirmed yet', 'text-warn'],
  sent: ['Sent', 'text-muted'],
  failed: ['Not sent', 'text-bad'],
  bounced: ['Did not arrive', 'text-bad'],
};

function heading({ author, public: isPublic, staff }, customer) {
  if (author === 'customer') return isPublic ? customer : `${customer} (automatic reply)`;
  const name = author === 'agent' ? 'AI agent' : (staff?.name ?? 'Staff');
  return isPublic ? `${name} to the customer` : `${name}, private note`;
}

export default function Comment({ comment, customer }) {
  const { author, public: isPublic, body, createdAt, attachments, email } = comment;
  const style = isPublic ? 'border-line bg-card' : 'border-warn bg-warn-soft';
  const [emailText, emailStyle] = EMAIL[email?.status] ?? [];
  return (
    <li className={`rounded-2xl border p-4 ${style} ${author === 'customer' ? 'sm:mr-12' : 'sm:ml-12'}`}>
      <p className="flex flex-wrap justify-between gap-2 text-sm">
        <span className="font-medium">{heading(comment, customer)}</span>
        <span className="text-muted">{dateTime(createdAt)}</span>
      </p>
      <p className="mt-2 break-words whitespace-pre-wrap">{body}</p>
      {attachments?.length > 0 && <p className="mt-2 text-sm text-muted">Attached, but not saved here: {attachments.join(', ')}</p>}
      {emailText && <p className={`mt-2 text-sm ${emailStyle}`}>{emailText}{email.reason && email.status === 'bounced' ? `: ${email.reason}` : ''}</p>}
    </li>
  );
}
