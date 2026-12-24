import { connectDB } from '../../config/db.js';
import { openProblems } from '../services/alert.service.js';

export async function getHealth(req, res) {
  try {
    const connection = await connectDB();
    await connection.db.admin().ping();
    res.json({ status: 'ok', database: 'connected' });
  } catch (error) {
    console.error('Database health check failed:', error.name);
    res.status(503).json({ status: 'degraded', database: 'disconnected' });
  }
}

// Read by .github/workflows/monitor.yml, which emails the owner on a failure.
export async function getMonitor(req, res) {
  const problems = await openProblems();
  res.status(problems.length ? 503 : 200).json({ status: problems.length ? 'attention' : 'ok', problems });
}
