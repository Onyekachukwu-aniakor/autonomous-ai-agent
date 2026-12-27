import { listAlerts, resolveAlert } from '../api/admin.js';
import { useWaiting } from '../context/waiting.js';
import { dateTime } from '../format.js';
import { useAction } from '../hooks/useAction.js';
import { useLoad } from '../hooks/useLoad.js';
import { Button, ErrorText, List } from './ui.jsx';

const TITLES = {
  automation_stopped: 'Automatic messages were stopped',
  schedule_stopped: 'The 30-minute parcel check has stopped',
  job_failed: 'A background job failed',
  helpdesk_down: 'Tickets are not working',
  email_down: 'Customer emails are not working',
  carrier_down: 'Parcel tracking is not working',
  claude_unavailable: 'Claude is not available',
};

export default function Problems() {
  const { data, error, reload } = useLoad(listAlerts);
  const waiting = useWaiting();
  const { busy, error: actionError, run } = useAction();
  const resolve = (id) =>
    run(async () => {
      await resolveAlert(id);
      reload();
      waiting.reload();
    });

  return (
    <section className="mt-8">
      <h2 className="text-lg font-semibold">Problems</h2>
      <p className="text-muted">Most clear by themselves when they are fixed.</p>
      <ErrorText>{actionError}</ErrorText>
      <List data={data} error={error} empty="No problems.">
        {({ _id, type, message, count, lastSeenAt }) => (
          <li key={_id} className="flex flex-wrap items-center gap-4 px-4 py-3">
            <div className="min-w-0 flex-1 basis-64">
              <p className="font-medium">{TITLES[type]}</p>
              <p className="text-sm break-words">{message}</p>
              <p className="text-sm text-muted">Last seen {dateTime(lastSeenAt)}{count > 1 && `, ${count} times`}</p>
            </div>
            <Button look="plain" disabled={busy} onClick={() => resolve(_id)}>Mark as dealt with</Button>
          </li>
        )}
      </List>
    </section>
  );
}
