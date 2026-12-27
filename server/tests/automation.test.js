import { beforeEach, describe, expect, it, vi } from 'vitest';
import { STOP_AFTER, countToday, recordFailure, takeSlot } from '../controllers/services/automation.service.js';
import { decideNextStep } from '../controllers/services/approval.service.js';
import { getAutomation, getMetrics } from '../controllers/services/metrics.service.js';
import { updateSettings } from '../controllers/services/settings.service.js';
import Alert from '../models/Alert.js';
import Approval from '../models/Approval.js';
import AutomationDay from '../models/AutomationDay.js';
import Outbox from '../models/Outbox.js';
import Settings from '../models/Settings.js';
import { AUTOMATIC, HOUR, STAFF, approve, emails, lateCase, load, message, send, setSettings } from './helpers/lateCase.js';
import { useDatabase } from './helpers/useDatabase.js';

vi.mock('../controllers/integrations/qstash/index.js', () => ({ publishJob: vi.fn() }));
useDatabase();

beforeEach(async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  await setSettings(AUTOMATIC);
});

const reasons = async () => (await Approval.findOne({ status: 'pending' }).lean())?.reasons;
const NIGHT = { quietHoursStart: '00:00', quietHoursEnd: '23:59' };

describe('switching on gradually', () => {
  it('sends nothing by itself when the pilot ends, until a kind of delay is ticked', async () => {
    await setSettings({ autoCauses: [], holdingMessages: false });
    const { id } = await lateCase();
    expect(await decideNextStep(id)).toBe('awaiting_approval');
    expect(await reasons()).toEqual(['not_automatic']);
    expect(await Outbox.countDocuments()).toBe(0);
  });

  it('sends only the kinds that are ticked', async () => {
    await setSettings({ autoCauses: ['customs_hold'] });
    const { id } = await lateCase({ cause: 'customs_hold' });
    expect(await decideNextStep(id)).toBe('ready_to_send');
    expect(await message()).toMatchObject({ automatic: true });
    expect((await getMetrics({})).automatic).toBe(0);
    await send();
    expect(await getMetrics({})).toMatchObject({ messages: 1, automatic: 1 });
  });

  it('shows staff decisions for each kind of delay', async () => {
    await setSettings({ pilotMode: true });
    await decideNextStep((await lateCase()).id);
    await approve();
    const { decisions, causes } = await getAutomation();
    expect(decisions.unchanged).toBe(1);
    expect(causes.weather.unchanged).toBe(1);
    expect(causes.customs_hold.unchanged).toBe(0);
  });
});

describe('the daily limit', () => {
  it('holds when messages are released together, and counts each one once', async () => {
    const taken = await Promise.all(Array.from({ length: 20 }, (_, i) => takeSlot(`case${i}`, 5)));
    expect(taken.filter(Boolean)).toHaveLength(5);
    const [first] = (await AutomationDay.findOne()).keys;
    expect(await takeSlot(first, 5)).toBe(true);
    expect(await countToday()).toBe(5);
  });

  it('gives the rest to staff', async () => {
    await setSettings({ autoDailyLimit: 1 });
    await takeSlot('another case', 1);
    const { id } = await lateCase();
    expect(await decideNextStep(id)).toBe('awaiting_approval');
    expect(await reasons()).toEqual(['daily_limit']);
    await approve();
    expect(await message()).toMatchObject({ automatic: false });
    expect(await send()).toBe('sent');
  });
});

describe('a message still waiting when the pilot comes back on', () => {
  it('goes to staff instead, and is sent once they approve', async () => {
    await setSettings(NIGHT);
    const { id } = await lateCase();
    await decideNextStep(id);
    expect(await send()).toBe('wait');
    await setSettings({ pilotMode: true, quietHoursStart: '00:00', quietHoursEnd: '00:00' });
    await Outbox.updateMany({}, { sendAfter: new Date(0) });

    expect(await send()).toBe('cancel');
    expect((await load(id)).stage).toBe('awaiting_approval');
    expect(await reasons()).toEqual(['pilot']);
    expect(await emails()).toEqual([]);
    await approve();
    expect(await send()).toBe('sent');
    expect(await emails()).toHaveLength(1);
  });
});

describe('the automatic stop', () => {
  const addMessage = (values = {}) =>
    Outbox.create({ delayCase: STAFF, action: 'public_reply', messageType: 'delay_update', idempotencyKey: `k${Math.random()}`, payload: {}, status: 'sent', automatic: true, ...values });
  const fail = async (values) => recordFailure((await addMessage(values))._id);
  const pilot = async () => (await Settings.load()).pilotMode;

  it('brings the pilot back after 3 failures in a day, and tells staff once', async () => {
    const same = await addMessage();
    for (let i = 0; i < 5; i++) await recordFailure(same._id); // the same report again
    await fail();
    expect(await pilot()).toBe(false);
    await fail();
    expect(await pilot()).toBe(true);
    await fail();
    expect(await Alert.find({ type: 'automation_stopped' }).lean()).toMatchObject([{ status: 'open', count: 1 }]);
  });

  it('ignores approved messages and old failures', async () => {
    for (let i = 0; i < STOP_AFTER; i++) await fail({ automatic: false });
    for (let i = 0; i < STOP_AFTER; i++) await addMessage({ failedAt: new Date(Date.now() - 25 * HOUR) });
    await fail();
    expect(await pilot()).toBe(false);
  });

  it('starts counting again when an admin ends the pilot again', async () => {
    for (let i = 0; i < STOP_AFTER; i++) await fail();
    await updateSettings({ pilotMode: false }, STAFF);
    expect(await Alert.countDocuments({ status: 'open' })).toBe(0);
    await fail();
    expect(await pilot()).toBe(false);
  });
});
