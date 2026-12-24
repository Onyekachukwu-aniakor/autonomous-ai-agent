import { MongoMemoryServer } from 'mongodb-memory-server';

// Vitest global setup: one temporary database server for the whole test run.
export default async function setup(project) {
  const server = await MongoMemoryServer.create();
  project.provide('mongoUri', server.getUri());
  return () => server.stop();
}
