import { connectDB } from '../../config/db.js';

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
