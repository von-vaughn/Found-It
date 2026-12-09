import { Pool } from 'pg';
import { env } from './env';

const useSsl =
  process.env.DATABASE_SSL?.toLowerCase() === 'false'
    ? false
    : env.DATABASE_SSL ||
      /[?&]sslmode=(require|verify-ca|verify-full)/i.test(env.DATABASE_URL) ||
      /[?&]ssl=true/i.test(env.DATABASE_URL);

export const pool = new Pool({
  connectionString: env.DATABASE_URL,
  ...(useSsl ? { ssl: { rejectUnauthorized: false } } : {}),
  max: 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000,
  statement_timeout: 15000,
  query_timeout: 20000,
});

pool.on('error', (err) => {
  console.error('Unexpected pg pool error:', err);
});

export async function checkDbConnection(): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('SELECT 1');
  } finally {
    client.release();
  }
}
