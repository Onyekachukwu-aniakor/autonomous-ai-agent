import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { list, open, refuse } from './server.jsx';

const admin = { _id: 'u1', name: 'Ada Admin', role: 'admin' };
const staff = { _id: 'u2', name: 'Sam Staff', role: 'agent' };
const press = (name) => userEvent.click(screen.getByRole('button', { name }));
const sent = (requests, key) => requests.filter((request) => request.key === key);

describe('logging in', () => {
  it('asks a stranger to log in, then opens the page they wanted', async () => {
    const requests = open('/cases', { routes: { 'POST /auth/login': { user: staff }, 'GET /cases': list() } });
    await userEvent.type(await screen.findByLabelText('Email'), 'sam@example.com');
    await userEvent.type(screen.getByLabelText('Password'), 'a long password');
    await press('Log in');
    expect(await screen.findByRole('heading', { name: 'Late parcels' })).toBeVisible();
    expect(sent(requests, 'POST /auth/login')[0].body).toEqual({ email: 'sam@example.com', password: 'a long password' });
  });

  it('shows why it failed', async () => {
    open('/login', { routes: { 'POST /auth/login': () => refuse(401, 'Email or password is incorrect') } });
    await userEvent.type(await screen.findByLabelText('Email'), 'sam@example.com');
    await userEvent.type(screen.getByLabelText('Password'), 'wrong');
    await press('Log in');
    expect(await screen.findByRole('alert')).toHaveTextContent('Email or password is incorrect');
  });

  it('returns to the login page when the login has ended', async () => {
    open('/cases', { user: staff, routes: { 'GET /cases': () => refuse(401, 'Please log in') } });
    expect(await screen.findByRole('heading', { name: 'Staff login' })).toBeVisible();
  });
});

describe('the menu', () => {
  it('opens and closes, and counts what is waiting', async () => {
    open('/cases', { user: admin, routes: { 'GET /cases': list() } });
    const button = await screen.findByRole('button', { name: 'Menu, 3 waiting' });
    expect(button).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    await userEvent.keyboard('{Escape}');
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(button).toHaveFocus();
  });

  it('offers Staff to admins only, and the page stays shut for others', async () => {
    open('/staff', { user: staff });
    expect(await screen.findByText('Only admins can open this page.')).toBeVisible();
    expect(within(screen.getByRole('navigation')).queryByRole('link', { name: 'Staff' })).toBeNull();
  });
});

describe('approvals', () => {
  const approval = {
    _id: 'a1', status: 'pending', reasons: ['pilot'], language: 'en', createdAt: '2027-01-04T10:00:00Z',
    draft: 'Hi Ada, order O1 is late.',
    delayCase: {
      _id: 'c1', cause: 'weather', customer: { firstName: 'Ada', lastName: 'Obi' }, order: { orderNumber: 'O1', totalPence: 1000 },
      shipment: { promisedDate: '2027-01-04', etaDate: '2027-01-08' },
    },
  };
  const openPage = (decision = {}) => open('/approvals', { user: staff, routes: { 'GET /approvals': list(approval), 'POST /approvals/a1/decision': decision } });

  it('approves the message as it is', async () => {
    const requests = openPage();
    await screen.findByText('Hi Ada, order O1 is late.');
    await press('Approve and send');
    expect(await screen.findByText('The message about O1 was approved and will be sent.')).toBeVisible();
    expect(sent(requests, 'POST /approvals/a1/decision')[0].body).toEqual({ decision: 'approved' });
  });

  it('sends the edited text, and shows what is wrong with it', async () => {
    const requests = openPage(() => refuse(400, 'This message cannot be sent', ['The message mentions a refund']));
    await screen.findByText('Hi Ada, order O1 is late.');
    await press('Edit');
    await userEvent.type(screen.getByRole('textbox'), ' Refund!');
    await press('Approve and send');
    expect(await screen.findByRole('alert')).toHaveTextContent('This message cannot be sent: The message mentions a refund');
    expect(sent(requests, 'POST /approvals/a1/decision')[0].body).toEqual({ decision: 'approved', editedText: 'Hi Ada, order O1 is late. Refund!' });
    expect(screen.getByRole('textbox')).toHaveValue('Hi Ada, order O1 is late. Refund!'); // nothing is lost
  });

  it('asks before rejecting', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
    const requests = openPage();
    await screen.findByText('Hi Ada, order O1 is late.');
    await press('Reject');
    expect(sent(requests, 'POST /approvals/a1/decision')).toEqual([]);
    await press('Reject');
    await waitFor(() => expect(sent(requests, 'POST /approvals/a1/decision')).toHaveLength(1));
    expect(confirm).toHaveBeenCalledTimes(2);
  });
});

describe('answering a ticket', () => {
  it('keeps the same ID when a failed reply is sent again, so it cannot go twice', async () => {
    const ticket = { _id: 't1', subject: 'Your order O1', status: 'open', requester: { name: 'Ada', email: 'ada@example.org' }, comments: [] };
    let tries = 0;
    const requests = open('/tickets/t1', {
      user: staff,
      routes: { 'GET /tickets/t1': { ticket, case: null }, 'POST /tickets/t1/replies': () => (tries++ ? { ticket, case: null } : refuse(502, 'We could not confirm that the email was sent')) },
    });
    await userEvent.type(await screen.findByRole('textbox', { name: 'Reply to customer' }), 'Sorry!');
    await press('Send reply');
    expect(await screen.findByRole('alert')).toHaveTextContent('could not confirm');
    await press('Send reply');
    await waitFor(() => expect(screen.getByRole('textbox', { name: 'Reply to customer' })).toHaveValue(''));
    const [first, second] = sent(requests, 'POST /tickets/t1/replies');
    expect(first.body).toEqual(second.body);
    expect(first.body.requestId).toBeTruthy();
  });
});

describe('deleting a customer’s data', () => {
  const customer = { _id: 'k1', firstName: 'Ada', lastName: 'Obi', email: 'ada@example.org', language: 'en', timeZone: 'Europe/London', acceptsUpdates: true };
  const about = (values) => ({ customer: { ...customer, ...values }, orders: [], cases: [], tickets: [] });

  it('needs the email address typed first, then shows what is left to do', async () => {
    const gone = about({ firstName: 'Deleted', lastName: 'customer', erasedAt: '2027-01-04T10:00:00Z', erasedBy: { name: 'Ada Admin' }, erasedEmailIds: ['re_123'] });
    const requests = open('/customers/k1', { user: admin, routes: { 'GET /customers/k1': about(), 'DELETE /customers/k1': gone } });
    await userEvent.click(await screen.findByRole('button', { name: 'Delete personal data' }));
    const button = screen.getByRole('button', { name: 'Delete for good' });
    expect(button).toBeDisabled();
    await userEvent.type(screen.getByLabelText('Type ada@example.org to confirm'), 'ada@example.org');
    await userEvent.click(button);
    expect(await screen.findByText('re_123')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
    expect(sent(requests, 'DELETE /customers/k1')).toHaveLength(1);
  });

  it('is not offered to ordinary staff', async () => {
    open('/customers/k1', { user: staff, routes: { 'GET /customers/k1': about() } });
    await screen.findByRole('heading', { name: 'Ada Obi' });
    expect(screen.queryByRole('button', { name: 'Delete personal data' })).toBeNull();
  });
});

describe('settings', () => {
  const settings = {
    silentParcelHours: 48, highValuePence: 5000, incidentMinParcels: 5, incidentWindowHours: 24, maxMessagesPerDelivery: 3, approvalTimeoutMinutes: 60,
    quietHoursStart: '21:00', quietHoursEnd: '08:00', pilotMode: true, autoCauses: [], autoDailyLimit: 5, holdingMessages: false, offSwitch: false, checkedLanguages: [],
  };

  it('saves only what was changed, and turns pounds into pence', async () => {
    const requests = open('/settings', { user: admin, routes: { 'GET /settings': { settings }, 'PATCH /settings': ({ body }) => ({ settings: { ...settings, ...body } }) } });
    const box = await screen.findByLabelText(/High-value order/);
    await userEvent.clear(box);
    await userEvent.type(box, '149.99');
    await press('Save');
    expect(await screen.findByText('Saved')).toBeVisible();
    expect(sent(requests, 'PATCH /settings')[0].body).toEqual({ highValuePence: 14_999 });
  });

  it('shows how near automatic sending is, and warns before the pilot ends too early', async () => {
    const some = (unchanged) => ({ unchanged, edited: 0, rejected: 0 });
    const record = { decisions: some(12), today: 0, causes: { weather: some(9), carrier_backlog: some(3), customs_hold: some(0), failed_attempt: some(0), address_problem: some(0) } };
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const requests = open('/settings', { user: admin, routes: { 'GET /settings': { settings }, 'GET /metrics/automation': record, 'PATCH /settings': ({ body }) => ({ settings: { ...settings, ...body } }) } });
    expect(await screen.findByText('Not ready yet')).toBeVisible();
    await press('End the pilot');
    expect(confirm.mock.calls[0][0]).toMatch(/still need approval.*not met yet/);
    expect(sent(requests, 'PATCH /settings')).toHaveLength(0);

    await userEvent.click(screen.getByLabelText(/^Weather/));
    expect(await screen.findByLabelText(/^Weather/)).toBeChecked();
    expect(sent(requests, 'PATCH /settings')[0].body).toEqual({ autoCauses: ['weather'] });
    confirm.mockRestore();
  });
});
