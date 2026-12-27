import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { list, open, refuse } from './server.jsx';

const admin = { _id: 'u1', name: 'Ada Admin', role: 'admin' };
const staff = { _id: 'u2', name: 'Sam Staff', role: 'agent' };
const counts = { all: 3, late: 1, on_time: 1, delivered: 1 };
const parcel = {
  _id: 's1', late: true, status: 'in_transit', trackingNumber: 'AB1GB', courier: 'evri', promisedDate: '2027-01-04', etaDate: '2027-01-08', lastLocation: 'Leeds', events: [],
  order: { orderNumber: 'O1', totalPence: 2000, items: [{ name: 'Lamp' }], customer: { _id: 'k1', firstName: 'Tom', lastName: 'Reed', language: 'en' } },
};
const days = Array.from({ length: 14 }, (_, i) => ({ day: `2027-01-${String(i + 1).padStart(2, '0')}`, count: i === 4 ? 2 : 0 }));
const numbers = {
  lastCheckAt: '2027-01-14T15:00:00Z', parcels: counts, days, causes: [{ cause: 'weather', count: 2 }],
  cases: { toldFirst: 9, contactedFirst: 1, neverTold: 0, waiting: 1, notNeeded: 0 },
  today: [{ type: 'sent', at: '2027-01-14T14:30:00Z', caseId: 'c1', orderNumber: 'O1' }],
};
const approval = { _id: 'a1', reasons: ['pilot', 'high_value'], delayCase: { _id: 'c1', customer: { firstName: 'Tom', lastName: 'Reed' }, order: { orderNumber: 'O1' } } };
const ticket = { _id: 't1', subject: 'Your order O2', status: 'open', requester: { name: 'Grace Hill' } };
const routes = {
  'GET /metrics/dashboard': numbers,
  'GET /shipments': { ...list(parcel), counts },
  'GET /approvals': list(approval),
  'GET /tickets': { ...list(ticket), waiting: 1 },
};
const sent = (requests, key) => requests.filter((request) => request.key === key);

beforeEach(() => localStorage.clear());

describe('the dashboard', () => {
  it('is the first page, with numbers that open the right lists', async () => {
    open('/', { user: admin, routes });
    expect(await screen.findByRole('heading', { name: '2 messages waiting for your approval' })).toBeVisible();
    const cards = within(screen.getByRole('region', { name: 'Numbers' })).getAllByRole('link');
    expect(cards.map((card) => card.getAttribute('href'))).toEqual(['/approvals', '/tickets?status=open', '/parcels?group=late', '/results']);
    expect(cards.map((card) => within(card).getByText(/^\d+%?$/).textContent)).toEqual(['2', '1', '1', '90%']);
    expect(await screen.findByRole('link', { name: /O1, Tom Reed.*High-value message/ })).toHaveAttribute('href', '/approvals');
    expect(screen.getByRole('link', { name: /Your order O2.*Grace Hill/ })).toHaveAttribute('href', '/tickets/t1');
    expect(screen.getByRole('link', { name: 'Sent a message about order O1' })).toHaveAttribute('href', '/cases/c1');
    expect(screen.getByRole('link', { name: 'Want to add more?' })).toHaveAttribute('href', '/add-orders');
    expect(screen.getByRole('img', { name: /5 Jan: 2/ })).toBeVisible();
  });

  it('shows the chart as a table too', async () => {
    open('/', { user: admin, routes });
    await userEvent.click(await screen.findByRole('button', { name: 'Show table' }));
    expect(screen.getByRole('row', { name: '5 Jan 2' })).toBeVisible();
  });

  it('filters the parcels', async () => {
    const requests = open('/', { user: admin, routes });
    await userEvent.click(await screen.findByRole('button', { name: 'On time 1' }));
    await waitFor(() => expect(sent(requests, 'GET /shipments').at(-1).params).toMatchObject({ group: 'on_time' }));
  });

  it('works for ordinary staff, without the form', async () => {
    open('/', { user: staff, routes });
    await screen.findByRole('heading', { name: 'Parcels we’re following' });
    expect(screen.queryByRole('button', { name: /Add/ })).toBeNull();
    expect(screen.queryByLabelText('Tracking number')).toBeNull();
  });

  it('says so when it cannot load', async () => {
    open('/', { user: staff, routes: { ...routes, 'GET /metrics/dashboard': () => refuse(503, 'The database is not available') } });
    expect(await screen.findByRole('alert')).toHaveTextContent('The database is not available');
  });
});

describe('adding one parcel', () => {
  const fill = async () => {
    const values = { 'Order number': 'O9', 'Tracking number': 'AB9GB', 'First name': 'Ngozi', 'Last name': 'Eze', 'Customer’s email': 'n@example.org', Item: 'Mug', 'Amount in pounds': '12.50' };
    await screen.findByLabelText('Order number');
    for (const [label, value] of Object.entries(values)) await userEvent.type(screen.getByLabelText(label), value);
    await userEvent.type(screen.getByLabelText('Promised date'), '2027-01-31');
    await userEvent.selectOptions(screen.getByLabelText('Language'), 'Igbo');
    await userEvent.selectOptions(screen.getByLabelText('Courier'), 'Royal Mail');
    await userEvent.click(screen.getByRole('button', { name: 'Add parcel' }));
  };

  it('saves it, empties the form and refreshes the numbers', async () => {
    const requests = open('/', { user: admin, routes: { ...routes, 'POST /orders/upload': { rows: [{ row: 1, status: 'added', problems: [], orderNumber: 'O9' }] } } });
    await fill();
    expect(await screen.findByText('Parcel O9 added. The agent is now following it.')).toBeVisible();
    expect(sent(requests, 'POST /orders/upload')[0].body).toEqual({
      save: true,
      rows: [{ row: 1, orderNumber: 'O9', trackingNumber: 'AB9GB', firstName: 'Ngozi', lastName: 'Eze', email: 'n@example.org', language: 'Igbo', item: 'Mug', amount: '12.50', courier: 'Royal Mail', promisedDate: '2027-01-31' }],
    });
    expect(screen.getByLabelText('Order number')).toHaveValue('');
    await waitFor(() => expect(sent(requests, 'GET /metrics/dashboard').length).toBeGreaterThan(1));
  });

  it('keeps what was typed when the server finds a problem', async () => {
    open('/', { user: admin, routes: { ...routes, 'POST /orders/upload': { rows: [{ row: 1, status: 'problem', problems: ['This tracking number belongs to another order'], orderNumber: 'O9' }] } } });
    await fill();
    expect(await screen.findByRole('alert')).toHaveTextContent('This tracking number belongs to another order.');
    expect(screen.getByLabelText('Order number')).toHaveValue('O9');
  });
});

describe('the parcel pages', () => {
  it('search from the top of any page', async () => {
    const requests = open('/', { user: staff, routes });
    await userEvent.type(await screen.findByRole('searchbox', { name: 'Find a parcel' }), 'tom{Enter}');
    expect(await screen.findByText('Every parcel, late or on time.')).toBeVisible();
    await waitFor(() => expect(sent(requests, 'GET /shipments').at(-1).params).toMatchObject({ search: 'tom', group: 'all' }));
  });

  it('show one parcel, with links to its delay and customer', async () => {
    open('/parcels/s1', { user: staff, routes: { 'GET /shipments/s1': { shipment: parcel, case: { _id: 'c1', status: 'open', stage: 'notified', cause: 'weather', ticketId: 't1' } } } });
    expect(await screen.findByRole('heading', { name: 'Order O1' })).toBeVisible();
    expect(screen.getByText('Customer told. Cause: weather.')).toBeVisible();
    expect(screen.getByRole('link', { name: 'See the delay' })).toHaveAttribute('href', '/cases/c1');
    expect(screen.getByRole('link', { name: 'Open the customer' })).toHaveAttribute('href', '/customers/k1');
  });
});

describe('the look', () => {
  it('changes at once and is remembered', async () => {
    open('/login', { user: null });
    expect(await screen.findByRole('button', { name: 'Dark' })).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(screen.getByRole('button', { name: 'Sunset' }));
    expect(document.documentElement.dataset.look).toBe('sunset');
    expect(localStorage.getItem('look')).toBe('sunset');
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Theme' }), 'White'); // on a phone
    expect(document.documentElement.dataset.look).toBe('white');
  });
});

describe('choosing someone’s role', () => {
  const people = { users: [{ ...admin, email: 'ada@example.org', active: true }, { ...staff, email: 'sam@example.org', active: true }] };

  it('makes them an admin after asking, and never changes your own', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
    const requests = open('/staff', { user: admin, routes: { 'GET /users': people, 'PATCH /users/u2': {} } });
    const role = await screen.findByRole('combobox', { name: 'Role of Sam Staff' });
    expect(screen.queryByRole('combobox', { name: 'Role of Ada Admin' })).toBeNull();
    await userEvent.selectOptions(role, 'Admin');
    expect(role).toHaveValue('agent');
    expect(sent(requests, 'PATCH /users/u2')).toEqual([]);
    await userEvent.selectOptions(role, 'Admin');
    expect(await screen.findByText('Sam Staff is now an admin.')).toBeVisible();
    expect(sent(requests, 'PATCH /users/u2')[0].body).toEqual({ role: 'admin' });
    expect(confirm).toHaveBeenCalledTimes(2);
  });
});
