import { useState } from 'react';
import { Link } from 'react-router';
import { decideApproval } from '../api/cases.js';
import { calendarDate, dateTime, fullName, pounds } from '../format.js';
import { useAction } from '../hooks/useAction.js';
import { CAUSES, LANGUAGES, REASONS } from '../labels.js';
import { Button, Card, Details, ErrorText, inputStyle } from './ui.jsx';

const RESULT = { approved: 'Approved', rejected: 'Rejected', withdrawn: 'Out of date: the parcel changed, staff took over or the customer’s updates were stopped' };

function Decision({ approval, orderNumber, onDecided }) {
  const [text, setText] = useState(null); // null until staff choose to edit
  const { busy, error, run } = useAction();
  const { draft, language } = approval;

  const decide = (decision) => {
    const edited = decision === 'approved' && text !== null && text.trim() !== draft.trim();
    return run(async () => {
      await decideApproval(approval._id, { decision, ...(edited && { editedText: text }) });
      onDecided(decision === 'approved' ? `The message about ${orderNumber} was approved and will be sent.` : `The message about ${orderNumber} was rejected. This case is now with staff.`);
    });
  };
  const reject = () => window.confirm('Reject this message? The agent will send nothing more about this delay, so staff must contact the customer.') && decide('rejected');

  return (
    <>
      {text !== null && (
        <label className="mt-4 block">
          Your version{language !== 'en' && ` (in ${LANGUAGES[language]} or English)`}
          <textarea value={text} onChange={(event) => setText(event.target.value)} rows={6} maxLength={5000} className={inputStyle} />
          <span className="text-sm text-muted">Keep the order number and the carrier’s date. Do not mention refunds.</span>
        </label>
      )}
      <ErrorText>{error}</ErrorText>
      <div className="mt-4 flex flex-wrap gap-3">
        <Button disabled={busy || text?.trim() === ''} onClick={() => decide('approved')}>{busy ? 'Please wait…' : 'Approve and send'}</Button>
        <Button look="plain" disabled={busy} onClick={() => setText(text === null ? draft : null)}>{text === null ? 'Edit' : 'Undo my changes'}</Button>
        <Button look="danger" disabled={busy} onClick={reject}>Reject</Button>
      </div>
    </>
  );
}

const Message = ({ title, children }) => (
  <div className="mt-4">
    <p className="text-sm text-muted">{title}</p>
    <p className="mt-1 rounded-xl bg-soft p-3 break-words whitespace-pre-wrap">{children}</p>
  </div>
);

// delayCase is only needed where the page does not already show the case.
export default function ApprovalCard({ approval, delayCase, orderNumber, onDecided }) {
  const { status, reasons, draft, english, editedText, language, decidedBy, decidedAt, createdAt, holdingMessageDueAt } = approval;
  return (
    <Card>
      {delayCase && (
        <>
          <p className="flex flex-wrap justify-between gap-2">
            <Link to={`/cases/${delayCase._id}`} className="font-medium text-link underline">{orderNumber}, {fullName(delayCase.customer)}</Link>
            <span className="text-sm text-muted">Written {dateTime(createdAt)}</span>
          </p>
          <div className="mt-3">
            <Details
              rows={[
                ['Order value', pounds(delayCase.order.totalPence)],
                ['Cause', CAUSES[delayCase.cause]],
                ['Promised', calendarDate(delayCase.shipment.promisedDate)],
                ['Now expected', calendarDate(delayCase.shipment.etaDate)],
              ]}
            />
          </div>
          {delayCase.investigation?.summary && <p className="mt-3">What the agent found: {delayCase.investigation.summary}</p>}
        </>
      )}
      <p className="mt-3 text-sm text-muted">Why it needs approval: {reasons.map((reason) => REASONS[reason].toLowerCase()).join('; ')}</p>
      <div className={language !== 'en' && english ? 'grid grid-cols-1 gap-x-5 xl:grid-cols-2' : ''}>
        <Message title={language === 'en' ? 'Message to the customer' : `Message to the customer, in ${LANGUAGES[language]}`}>{draft}</Message>
        {language !== 'en' && english && <Message title="The same message in English">{english}</Message>}
      </div>
      {editedText && <Message title="Changed by staff to">{editedText}</Message>}
      {status === 'pending' ? (
        <>
          {holdingMessageDueAt && <p className="mt-3 text-sm text-muted">If nobody decides, a holding message goes out after {dateTime(holdingMessageDueAt)}.</p>}
          <Decision approval={approval} orderNumber={orderNumber} onDecided={onDecided} />
        </>
      ) : (
        <p className="mt-3 text-sm font-medium">{RESULT[status]}{decidedBy && ` by ${decidedBy.name}, ${dateTime(decidedAt)}`}</p>
      )}
    </Card>
  );
}
