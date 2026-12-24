import { afterEach, expect, it, vi } from 'vitest';
import { publishJob, scheduleJob } from '../controllers/integrations/qstash/index.js';

afterEach(() => vi.unstubAllGlobals());

function catchRequest(answer) {
  const fetchMock = vi.fn(async () => Response.json(answer));
  vi.stubGlobal('fetch', fetchMock);
  return () => new Headers(fetchMock.mock.calls[0][1].headers);
}

it('asks QStash to wait, retry, and report a job that keeps failing', async () => {
  const headers = catchRequest({ messageId: 'm' });
  const notBefore = new Date(Date.now() + 3_600_000);
  await publishJob('send-message', { messageId: 'x' }, { notBefore, deduplicationId: 'd', flowControl: { key: 'send', parallelism: 5 } });

  expect(headers().get('upstash-not-before')).toBe(String(Math.ceil(notBefore / 1000)));
  expect(headers().get('upstash-failure-callback')).toBe('https://server.test/api/jobs/failed');
  expect(headers().get('upstash-retries')).toBe('3');
});

it('sends straight away when the time has already come', async () => {
  const headers = catchRequest({ messageId: 'm' });
  await publishJob('send-message', {}, { notBefore: new Date(0) });
  expect(headers().get('upstash-not-before')).toBeNull();
});

it('reports failures of the schedule to the server it runs on', async () => {
  const headers = catchRequest({ scheduleId: 's' });
  await scheduleJob('check-shipments', '*/30 * * * *', 'https://live.test');
  expect(headers().get('upstash-failure-callback')).toBe('https://live.test/api/jobs/failed');
});
