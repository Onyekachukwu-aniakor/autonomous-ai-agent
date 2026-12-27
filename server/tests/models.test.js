import mongoose from 'mongoose';
import { describe, expect, it } from 'vitest';
import AgentRun from '../models/AgentRun.js';
import Approval from '../models/Approval.js';
import Customer from '../models/Customer.js';
import DelayCase from '../models/DelayCase.js';
import Incident from '../models/Incident.js';
import Order from '../models/Order.js';
import Outbox from '../models/Outbox.js';
import Settings from '../models/Settings.js';
import Shipment from '../models/Shipment.js';
import User from '../models/User.js';
import WebhookEvent from '../models/WebhookEvent.js';
import { useDatabase } from './helpers/useDatabase.js';

useDatabase();

const id = () => new mongoose.Types.ObjectId();
const duplicate = { code: 11000 };

const newCase = (values) =>
  DelayCase.create({ shipment: id(), order: id(), customer: id(), delayReason: 'late_eta', ...values });

describe('duplicate protection', () => {
  it('allows one open case per shipment, even when created at the same moment', async () => {
    const shipment = id();
    const results = await Promise.allSettled(Array.from({ length: 5 }, () => newCase({ shipment })));

    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(await DelayCase.countDocuments({ shipment })).toBe(1);
  });

  it('allows a new case once the old one is closed', async () => {
    const shipment = id();
    await newCase({ shipment, status: 'closed' });
    await newCase({ shipment, status: 'closed' });

    await expect(newCase({ shipment })).resolves.toBeTruthy();
  });

  it('stores a webhook event once per source', async () => {
    const event = { source: 'fake-carrier', eventId: 'e1', payload: { a: 1 } };
    await WebhookEvent.create(event);

    await expect(WebhookEvent.create(event)).rejects.toMatchObject(duplicate);
    await expect(WebhookEvent.create({ ...event, source: '17track' })).resolves.toBeTruthy();
  });

  it('stores an outgoing action once per idempotency key', async () => {
    const action = { delayCase: id(), action: 'solve_ticket', idempotencyKey: 'k1', payload: { a: 1 } };
    await Outbox.create(action);

    await expect(Outbox.create(action)).rejects.toMatchObject(duplicate);
  });

  it('allows one pending approval per case', async () => {
    const approval = { delayCase: id(), agentRun: id(), reasons: ['pilot'], draft: 'Hello', factsKey: 'k', etaVersion: 1 };
    await Approval.create({ ...approval, status: 'rejected' });
    await Approval.create(approval);

    await expect(Approval.create(approval)).rejects.toMatchObject(duplicate);
  });

  it('allows one open incident per carrier, location and cause', async () => {
    const incident = { carrier: 'fake-carrier', location: 'Birmingham', cause: 'weather' };
    await Incident.create(incident);

    await expect(Incident.create(incident)).rejects.toMatchObject(duplicate);
    await expect(Incident.create({ ...incident, location: 'Leeds' })).resolves.toBeTruthy();
  });

  it('keeps emails, order numbers, tracking numbers and run threads unique', async () => {
    const records = [
      [User, { name: 'A', email: 'a@example.com', passwordHash: 'x' }],
      [Customer, { firstName: 'A', lastName: 'B', email: 'a@example.com' }],
      [Order, { orderNumber: 'O1', customer: id(), totalPence: 100, placedAt: new Date() }],
      [Shipment, { order: id(), carrier: 'c', trackingNumber: 'T1', promisedDate: '2027-01-10' }],
      [AgentRun, { delayCase: id(), threadId: 't1' }],
    ];
    for (const [Model, values] of records) {
      await Model.create(values);
      await expect(Model.create(values), Model.modelName).rejects.toMatchObject(duplicate);
    }
  });
});

describe('validation', () => {
  it('rejects dates that do not exist', async () => {
    const shipment = { order: id(), carrier: 'c', trackingNumber: 'T1' };

    for (const promisedDate of ['2027-02-30', '10/01/2027', 'soon']) {
      await expect(Shipment.create({ ...shipment, promisedDate })).rejects.toThrow('YYYY-MM-DD');
    }
  });

  it('rejects part pennies and unknown time zones', async () => {
    const order = { orderNumber: 'O1', customer: id(), placedAt: new Date() };
    await expect(Order.create({ ...order, totalPence: 49.99 })).rejects.toThrow('pence');

    const customer = { firstName: 'A', lastName: 'B', email: 'a@example.com' };
    await expect(Customer.create({ ...customer, timeZone: 'Mars/Base' })).rejects.toThrow('time zone');
  });

  it('requires a message type on public replies only', async () => {
    const action = { delayCase: id(), payload: { body: 'Hi' } };

    await expect(
      Outbox.create({ ...action, action: 'public_reply', idempotencyKey: 'a' }),
    ).rejects.toThrow('messageType');
    await expect(
      Outbox.create({ ...action, action: 'private_note', idempotencyKey: 'b' }),
    ).resolves.toBeTruthy();
  });

  it('does not return password hashes by default', async () => {
    await User.create({ name: 'A', email: 'a@example.com', passwordHash: 'x' });

    expect((await User.findOne()).passwordHash).toBeUndefined();
  });
});

describe('settings', () => {
  it('starts with the agreed business rules', async () => {
    expect(await Settings.load()).toMatchObject({
      silentParcelHours: 48,
      highValuePence: 5000,
      incidentMinParcels: 5,
      incidentWindowHours: 24,
      approvalTimeoutMinutes: 60,
      quietHoursStart: '21:00',
      quietHoursEnd: '08:00',
      maxMessagesPerDelivery: 3,
      pilotMode: true,
      autoCauses: [],
      autoDailyLimit: 5,
      holdingMessages: false,
      offSwitch: false,
    });
  });

  it('keeps saved changes and stays a single document', async () => {
    const settings = await Settings.load();
    settings.highValuePence = 15000;
    await settings.save();

    expect((await Settings.load()).highValuePence).toBe(15000);
    expect(await Settings.countDocuments()).toBe(1);
  });
});
