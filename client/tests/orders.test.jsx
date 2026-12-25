import { readFileSync } from 'node:fs';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { COLUMNS, readOrders } from '../src/readOrders.js';
import { open } from './server.jsx';

const admin = { _id: 'u1', name: 'Ada Admin', role: 'admin' };
const TITLES = COLUMNS.map(([, title]) => title).join(',');
const LINE = 'S1,Ada,Obi,ada@example.org,Igbo,"Scarf, red",20,Royal Mail,AB1GB,31/01/2027,';
const csv = (...lines) => new File([lines.join('\r\n')], 'orders.csv', { type: 'text/csv' });
const template = () => new File([readFileSync('public/order-template.xlsx')], 'order-template.xlsx');

describe('reading a spreadsheet', () => {
  it('finds the columns by title, in any order, and skips empty rows', async () => {
    const [first, ...others] = await readOrders(csv(`\uFEFF${TITLES}`, ',,,,,,,,,,', LINE));
    expect(others).toEqual([]);
    expect(first).toEqual({ row: 3, orderNumber: 'S1', firstName: 'Ada', lastName: 'Obi', email: 'ada@example.org', language: 'Igbo', item: 'Scarf, red', amount: '20', courier: 'Royal Mail', trackingNumber: 'AB1GB', promisedDate: '31/01/2027', orderDate: '' });
  });

  it('says what is wrong with a file', async () => {
    await expect(readOrders(csv('Order number,Email', 'S1,a'))).rejects.toThrow('First name, Last name, Item');
    await expect(readOrders(csv(TITLES))).rejects.toThrow('no orders');
    await expect(readOrders(csv(TITLES, ...Array(201).fill(LINE)))).rejects.toThrow('201 parcels');
    await expect(readOrders(new File(['x'], 'orders.pdf'))).rejects.toThrow('Choose an Excel file');
    await expect(readOrders(new File(['x'], 'orders.xlsx'))).rejects.toThrow('could not be opened');
  });

  it('knows the titles in our own template, which starts empty', async () => {
    await expect(readOrders(template())).rejects.toThrow('no orders');
  });
});

describe('the Add orders page', () => {
  const checked = { row: 2, status: 'new', problems: [], orderNumber: 'S1', name: 'Ada Obi', email: 'ada@example.org', language: 'ig', totalPence: 2000, trackingNumber: 'AB1GB', courier: 'Royal Mail', promisedDate: '2027-01-31' };
  const bad = { row: 3, status: 'problem', problems: ['Email is missing'], orderNumber: 'S2', name: 'Bola Ade' };

  it('shows what was found, and saves only when asked', async () => {
    const requests = open('/add-orders', {
      user: admin,
      routes: { 'POST /orders/upload': ({ body }) => ({ rows: [body.save ? { ...checked, status: 'added' } : checked, bad] }) },
    });
    await userEvent.upload(await screen.findByLabelText(/Spreadsheet/), csv(TITLES, LINE, LINE));
    expect(await screen.findByText('1 parcel ready to add, 1 to fix.')).toBeVisible();
    expect(screen.getByText('Email is missing.')).toBeVisible();
    const uploads = () => requests.filter(({ key }) => key === 'POST /orders/upload').map(({ body }) => body.save);
    expect(uploads()).toEqual([false]);

    await userEvent.click(screen.getByRole('button', { name: 'Add 1 parcel' }));
    expect(await screen.findByText('1 parcel added, 1 to fix.')).toBeVisible();
    expect(uploads()).toEqual([false, true]);
    expect(screen.queryByRole('button', { name: /^Add/ })).toBeNull();
  });

  it('shows why a file was refused', async () => {
    open('/add-orders', { user: admin });
    await userEvent.upload(await screen.findByLabelText(/Spreadsheet/), csv('Wrong', 'x'));
    expect(await screen.findByRole('alert')).toHaveTextContent('must have these column titles');
  });

  it('is for admins only', async () => {
    open('/add-orders', { user: { ...admin, role: 'agent' } });
    expect(await screen.findByText('Only admins can open this page.')).toBeVisible();
  });
});
