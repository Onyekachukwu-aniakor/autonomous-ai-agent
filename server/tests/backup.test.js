import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import mongoose from 'mongoose';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import Customer from '../models/Customer.js';
import Settings from '../models/Settings.js';
import User from '../models/User.js';
import { checkBackup, restoreBackup, saveBackup } from '../scripts/backupFile.js';
import { useDatabase } from './helpers/useDatabase.js';

useDatabase();

let folder;
beforeEach(async () => {
  folder = await mkdtemp(path.join(tmpdir(), 'backup-test-'));
});
afterEach(() => rm(folder, { recursive: true }));

const everything = async () => {
  const all = {};
  for (const [name, model] of Object.entries(mongoose.models)) all[name] = await model.collection.find().sort({ _id: 1 }).toArray();
  return all;
};
const empty = () => Promise.all(Object.values(mongoose.models).map((model) => model.collection.deleteMany({})));
const save = (now) => saveBackup(mongoose.connection, folder, now);

async function fill(customers = 2) {
  await Settings.create({ highValuePence: 7000, liveData: true, offSwitch: true });
  await User.create({ name: 'Ada', email: 'ada@example.org', role: 'admin', passwordHash: 'secret-hash' });
  await Customer.insertMany(Array.from({ length: customers }, (_, i) => ({ firstName: 'Ọlá\nn', lastName: `No ${i}`, email: `c${i}@example.org` })));
}

describe('a backup', () => {
  it('brings back every record exactly, across several batches', async () => {
    await fill(1201);
    const before = await everything();
    const { file, counts } = await save();
    expect(counts).toMatchObject({ customers: 1201, users: 1, settings: 1 });
    await empty();
    await restoreBackup(mongoose.connection, file);
    expect(await everything()).toEqual(before);
  });

  it('brings back the unique indexes, which prevent duplicates', async () => {
    await fill();
    const { file } = await save();
    await empty();
    await Customer.collection.dropIndexes();
    await restoreBackup(mongoose.connection, file);
    await expect(Customer.collection.insertOne({ email: 'c0@example.org' })).rejects.toThrow('duplicate key');
  });

  it('comes back switched off, so nothing is emailed twice', async () => {
    await fill();
    await Settings.updateOne({}, { offSwitch: false });
    const { file } = await save();
    await empty();
    await restoreBackup(mongoose.connection, file);
    expect(await Settings.load()).toMatchObject({ offSwitch: true, highValuePence: 7000 });
  });

  it('never goes into a database that holds anything', async () => {
    await fill();
    const { file } = await save();
    const before = await everything();
    await expect(restoreBackup(mongoose.connection, file)).rejects.toThrow('not empty');
    expect(await everything()).toEqual(before);
  });

  it('is refused when the file is cut short or is something else', async () => {
    await fill(50);
    const { file } = await save();
    const whole = await readFile(file);
    await writeFile(file, whole.subarray(0, whole.length / 2));
    await empty();
    await expect(checkBackup(file)).rejects.toThrow('cannot be read');
    await expect(restoreBackup(mongoose.connection, file)).rejects.toThrow('cannot be read');
    expect(await Customer.countDocuments()).toBe(0);
    await writeFile(file, 'hello');
    await expect(checkBackup(file)).rejects.toThrow('cannot be read');
  });

  it('keeps the newest 30 and touches no other file', async () => {
    await fill();
    const names = Array.from({ length: 31 }, (_, i) => `${mongoose.connection.name}-2027-01-${String(i + 1).padStart(2, '0')}T09-00-00.jsonl.gz`);
    const others = ['notes.txt', 'other-2020-01-01T09-00-00.jsonl.gz', `${mongoose.connection.name}-copy.jsonl.gz`];
    await Promise.all([...names, ...others].map((name) => writeFile(path.join(folder, name), '')));
    const { file } = await save(new Date('2027-02-01T09:00:00Z'));
    expect((await readdir(folder)).sort()).toEqual([...names.slice(2), path.basename(file), ...others].sort());
  });

  it('leaves no half-made file behind when it fails', async () => {
    await fill();
    const broken = Object.create(mongoose.connection, { startSession: { value: async () => { throw new Error('lost connection'); } } });
    await expect(saveBackup(broken, folder)).rejects.toThrow('lost connection');
    expect(await readdir(folder)).toEqual([]);
  });
});
