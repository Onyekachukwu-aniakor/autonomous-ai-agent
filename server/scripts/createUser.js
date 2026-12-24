import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import mongoose from 'mongoose';
import { connectDB } from '../config/db.js';
import { createUser } from '../controllers/services/user.service.js';
import { buildIndexes } from '../models/index.js';
import { newUserSchema } from '../validators/user.validator.js';

let hidden = false;
const output = new Writable({
  write(chunk, encoding, done) {
    if (!hidden) process.stdout.write(chunk, encoding);
    done();
  },
});
const terminal = createInterface({ input: process.stdin, output, terminal: true });

async function askHidden(question) {
  process.stdout.write(question);
  hidden = true;
  const answer = await terminal.question('');
  hidden = false;
  process.stdout.write('\n');
  return answer;
}

try {
  const name = await terminal.question('Name: ');
  const email = await terminal.question('Email: ');
  const role = (await terminal.question('Role, admin or agent (press Enter for agent): ')).trim() || 'agent';
  const password = await askHidden('Password, at least 12 characters (hidden as you type): ');
  const repeated = await askHidden('Type the password again: ');
  if (password !== repeated) throw new Error('The two passwords are different');

  const result = newUserSchema.safeParse({ name, email, role, password });
  if (!result.success) {
    throw new Error(result.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('\n'));
  }

  await connectDB();
  await buildIndexes();
  const user = await createUser(result.data);
  console.log(`Created ${user.role} ${user.email}`);
} catch (error) {
  console.error('User not created.', error.message);
  process.exitCode = 1;
} finally {
  terminal.close();
  await mongoose.disconnect();
}
