import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, readdir, rename, rm } from 'node:fs/promises';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createGunzip, createGzip } from 'node:zlib';
import mongoose from 'mongoose';
import { buildIndexes } from '../models/index.js';

// A backup is a gzipped text file: one line about it, one per document, and a last
// line with the totals, which shows that the file is complete.
const { EJSON } = mongoose.mongo.BSON;
const KEEP = 30;
const BATCH = 500;
const ENDING = '.jsonl.gz';

const collectionNames = async (db) =>
  (await db.listCollections({ type: 'collection' }, { nameOnly: true }).toArray())
    .map(({ name }) => name)
    .filter((name) => !name.startsWith('system.'))
    .sort();

async function* lines(connection, takenAt, counts) {
  yield { version: 1, database: connection.name, takenAt };
  // Atlas can show every collection as it was at one moment. A single server cannot.
  const { setName } = await connection.db.admin().command({ hello: 1 });
  const session = await connection.startSession({ snapshot: Boolean(setName) });
  try {
    for (const name of await collectionNames(connection.db)) {
      counts[name] = 0;
      for await (const doc of connection.db.collection(name).find({}, { session })) {
        counts[name] += 1;
        yield { c: name, d: doc };
      }
    }
  } finally {
    await session.endSession();
  }
  yield { counts };
}

async function* readLines(file) {
  const input = createReadStream(file).pipe(createGunzip());
  for await (const line of createInterface({ input, crlfDelay: Infinity })) yield EJSON.parse(line, { relaxed: false });
}

// Reads the whole file, so a damaged one is found before it is needed.
export async function checkBackup(file) {
  let about;
  let end;
  const counts = {};
  try {
    // Readline does not pass on errors from the file, so check that it unzips first.
    await pipeline(createReadStream(file), createGunzip(), async (source) => {
      for await (const chunk of source) void chunk;
    });
    for await (const line of readLines(file)) {
      if (!about) about = line;
      else if (line.counts) end = line.counts;
      else counts[line.c] = (counts[line.c] ?? 0) + 1;
    }
  } catch (error) {
    throw new Error(`This backup cannot be read: ${error.message}`, { cause: error });
  }
  const same = end && Object.entries(end).every(([name, count]) => Number(count) === (counts[name] ?? 0));
  if (Number(about?.version) !== 1 || !same) throw new Error('This backup is not complete');
  return { database: about.database, takenAt: about.takenAt, counts };
}

export async function saveBackup(connection, folder, now = new Date()) {
  await mkdir(folder, { recursive: true });
  const start = `${connection.name}-`;
  const file = path.join(folder, `${start}${now.toISOString().slice(0, 19).replaceAll(':', '-')}${ENDING}`);
  const unfinished = `${file}.unfinished`;
  try {
    const source = Readable.from(
      (async function* () {
        for await (const line of lines(connection, now, {})) yield `${EJSON.stringify(line, { relaxed: false })}\n`;
      })(),
    );
    await pipeline(source, createGzip(), createWriteStream(unfinished, { mode: 0o600 }));
    const { counts } = await checkBackup(unfinished);
    await rename(unfinished, file);

    const stamp = /^\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d\.jsonl\.gz$/;
    const mine = (await readdir(folder)).filter((name) => name.startsWith(start) && stamp.test(name.slice(start.length))).sort();
    await Promise.all(mine.slice(0, -KEEP).map((name) => rm(path.join(folder, name))));
    return { file, counts };
  } catch (error) {
    await rm(unfinished, { force: true });
    throw error;
  }
}

// Only ever fills an empty database, so it cannot overwrite anything.
export async function restoreBackup(connection, file) {
  const about = await checkBackup(file);
  for (const name of await collectionNames(connection.db)) {
    if (await connection.db.collection(name).findOne()) {
      throw new Error(`"${connection.name}" is not empty, so nothing was changed. Restore into a new database name`);
    }
  }
  await buildIndexes();

  let batch = [];
  let current;
  const flush = async () => {
    if (batch.length) await connection.db.collection(current).insertMany(batch);
    batch = [];
  };
  for await (const { c, d } of readLines(file)) {
    if (!c) continue;
    if (c !== current || batch.length === BATCH) await flush();
    current = c;
    // Messages sent after the backup look unsent in it. Staff must check them first.
    batch.push(c === 'settings' ? { ...d, offSwitch: true } : d);
  }
  await flush();
  return about;
}
