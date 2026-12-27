import { describe, expect, it } from 'vitest';
import Customer from '../models/Customer.js';
import Settings from '../models/Settings.js';
import User from '../models/User.js';
import { checkLiveAddress, readSetup, refuseOnLive, writeSetup } from '../scripts/liveDatabase.js';
import { useDatabase } from './helpers/useDatabase.js';

useDatabase();

const TEST = 'mongodb+srv://a:b@test.abc.mongodb.net/agent';
const admin = { name: 'Ada', email: 'ada@example.org', role: 'admin', passwordHash: 'secret-hash' };

describe('the live database', () => {
  it.each([
    [undefined, 'Add LIVE_MONGODB_URI'],
    ['hello', 'not a MongoDB'],
    ['mongodb+srv://a:<db_password>@live.abc.mongodb.net/live', 'placeholder'],
    ['mongodb+srv://a:b@live.abc.mongodb.net/?appName=x', 'database name'],
    ['mongodb+srv://c:d@TEST.abc.mongodb.net/live', 'same cluster'],
  ])('refuses the address %s', (uri, reason) => {
    expect(() => checkLiveAddress(uri, TEST)).toThrow(reason);
  });

  it('accepts a different cluster', () => {
    expect(checkLiveAddress('mongodb+srv://a:p%40ss@live.abc.mongodb.net/live?w=majority', TEST).name).toBe('live');
  });

  it('copies the settings and active admins only', async () => {
    await Settings.create({ highValuePence: 7000, checkedLanguages: ['ig'] });
    await User.create([admin, { ...admin, email: 'old@example.org', active: false }, { ...admin, email: 'staff@example.org', role: 'agent' }]);
    await Customer.create({ firstName: 'Test', lastName: 'Person', email: 'test@example.org' });
    const setup = await readSetup();
    await Promise.all([Settings, User, Customer].map((model) => model.deleteMany({}))); // now the new, empty one

    expect(await writeSetup(setup)).toEqual({ adminsAdded: 1 });
    expect(await Settings.load()).toMatchObject({ highValuePence: 7000, checkedLanguages: ['ig'], pilotMode: true, liveData: true });
    expect(await User.find().select('+passwordHash').lean()).toMatchObject([{ email: 'ada@example.org', passwordHash: 'secret-hash', active: true }]);
    expect(await Customer.countDocuments()).toBe(0);
  });

  it('copies an admin whose login is older than the "active" and session fields', async () => {
    await User.collection.insertOne({ ...admin });
    const setup = await readSetup();
    await User.deleteMany({});
    expect(await writeSetup(setup)).toEqual({ adminsAdded: 1 });
    expect(await User.findOne()).toMatchObject({ email: 'ada@example.org', active: true, sessionVersion: 0 });
  });

  it('changes nothing already there when run again', async () => {
    await writeSetup({ settings: {}, admins: [admin] });
    await Settings.updateOne({}, { offSwitch: true });
    await User.updateOne({}, { passwordHash: 'newer-hash' });
    await Customer.create({ firstName: 'Real', lastName: 'Person', email: 'real@example.org' });
    expect(await writeSetup({ settings: { offSwitch: false }, admins: [admin] })).toEqual({ adminsAdded: 0 });
    expect(await Settings.load()).toMatchObject({ offSwitch: true, liveData: true });
    expect((await User.findOne().select('+passwordHash')).passwordHash).toBe('newer-hash');
  });

  it('refuses a database that already has other customers', async () => {
    await Customer.create({ firstName: 'Test', lastName: 'Person', email: 'test@example.org' });
    await expect(writeSetup({ settings: {}, admins: [admin] })).rejects.toThrow('nothing was changed');
    expect(await User.countDocuments()).toBe(0);
  });

  it('keeps scripts that make up data out', async () => {
    await expect(refuseOnLive()).resolves.toBeUndefined();
    await writeSetup({ settings: {}, admins: [admin] });
    await expect(refuseOnLive()).rejects.toThrow('real customers');
  });
});
