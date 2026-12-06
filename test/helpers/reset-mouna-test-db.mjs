import pg from 'pg';

const host = process.env.DB_HOST;
const port = Number(process.env.DB_PORT ?? 5432);
const user = process.env.DB_USERNAME;
const password = process.env.DB_PASSWORD;
const database = process.env.DB_DATABASE;

if (process.env.NODE_ENV !== 'test' || !database?.endsWith('_test')) {
  throw new Error('Refusing to reset: require NODE_ENV=test and a *_test database name');
}

const pool = new pg.Pool({
  host,
  port,
  user,
  password,
  database: 'postgres',
});

await pool.query(
  `SELECT pg_terminate_backend(pid)
   FROM pg_stat_activity
   WHERE datname = $1 AND pid <> pg_backend_pid()`,
  [database],
);
await pool.query(`DROP DATABASE IF EXISTS "${database.replaceAll('"', '""')}"`);
await pool.query(`CREATE DATABASE "${database.replaceAll('"', '""')}"`);
await pool.end();
console.log(`Recreated ${database}`);
