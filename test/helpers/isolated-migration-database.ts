import { spawnSync } from 'node:child_process';
import { describe } from 'vitest';
import { Pool } from 'pg';
import { DataSource, type EntitySchema } from 'typeorm';
import { createDataSourceOptions } from '../../project/src/database/database.config.js';

type SpawnResult = ReturnType<typeof spawnSync>;

function testDatabaseConfigured(): boolean {
  return (
    process.env.NODE_ENV === 'test' &&
    Boolean(process.env.DB_DATABASE?.endsWith('_test')) &&
    Boolean(process.env.DB_HOST) &&
    Boolean(process.env.DB_USERNAME) &&
    process.env.DB_PASSWORD !== undefined
  );
}

function cleanEnvironment(
  overrides: Record<string, string | undefined>,
): NodeJS.ProcessEnv {
  const cleaned: NodeJS.ProcessEnv = { ...process.env };
  for (const key of Object.keys(cleaned)) {
    if (key.startsWith('DB_') || key === 'NODE_ENV') {
      delete cleaned[key];
    }
  }
  return { ...cleaned, ...overrides };
}

function runNode(
  args: string[],
  overrides: Record<string, string | undefined> = {},
): SpawnResult {
  return spawnSync(process.execPath, args, {
    cwd: process.cwd(),
    encoding: 'utf8',
    env: cleanEnvironment(overrides),
    timeout: 120_000,
  });
}

function databaseEnv(databaseName: string): Record<string, string | undefined> {
  return {
    NODE_ENV: 'test',
    DB_HOST: process.env.DB_HOST,
    DB_PORT: process.env.DB_PORT,
    DB_USERNAME: process.env.DB_USERNAME,
    DB_PASSWORD: process.env.DB_PASSWORD,
    DB_DATABASE: databaseName,
  };
}

function isolatedDatabaseName(label: string): string {
  const safeLabel = label.replace(/[^a-z0-9]+/gi, '_').slice(0, 24).toLowerCase();
  return `mouna_iso_${safeLabel}_${process.pid}_${Date.now()}_test`;
}

function adminPool(): Pool {
  return new Pool({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT ?? 5432),
    user: process.env.DB_USERNAME,
    password: process.env.DB_PASSWORD,
    database: 'postgres',
    connectionTimeoutMillis: 10_000,
  });
}

async function createDatabase(pool: Pool, databaseName: string): Promise<void> {
  const escaped = databaseName.replace(/"/g, '""');
  await pool.query(`CREATE DATABASE "${escaped}"`);
}

async function terminateConnections(pool: Pool, databaseName: string): Promise<void> {
  await pool.query(
    `SELECT pg_terminate_backend(pid)
     FROM pg_stat_activity
     WHERE datname = $1 AND pid <> pg_backend_pid()`,
    [databaseName],
  );
}

async function dropDatabase(pool: Pool, databaseName: string): Promise<void> {
  await terminateConnections(pool, databaseName);
  const escaped = databaseName.replace(/"/g, '""');
  await pool.query(`DROP DATABASE IF EXISTS "${escaped}"`);
}

function runAllMigrations(databaseName: string): void {
  const result = runNode(
    [
      '--import',
      'tsx',
      './node_modules/typeorm/cli.js',
      'migration:run',
      '-d',
      'src/database/data-source.ts',
    ],
    databaseEnv(databaseName),
  );
  if (result.status !== 0) {
    throw new Error(
      `migration:run failed on ${databaseName}: ${String(result.stdout ?? '')}${String(result.stderr ?? '')}`,
    );
  }
}

type EntityTarget = string | (new () => unknown) | EntitySchema;

export function createIsolatedDataSource(
  databaseName: string,
  entities: EntityTarget[],
): DataSource {
  return new DataSource({
    ...createDataSourceOptions((key) => {
      if (key === 'DB_DATABASE') {
        return databaseName;
      }
      return process.env[key];
    }, false),
    entities,
  });
}

/**
 * Creates a disposable `_test` database, applies the full migration chain, runs
 * the callback against it, then terminates connections and drops the database
 * even when the callback throws.
 */
export async function withIsolatedMigrationDatabase<T>(
  label: string,
  entities: EntityTarget[],
  callback: (db: DataSource) => Promise<T>,
): Promise<T> {
  if (!testDatabaseConfigured()) {
    throw new Error('Isolated migration tests require a configured _test PostgreSQL database');
  }

  const databaseName = isolatedDatabaseName(label);
  const pool = adminPool();
  let dataSource: DataSource | undefined;

  await createDatabase(pool, databaseName);
  try {
    runAllMigrations(databaseName);
    dataSource = createIsolatedDataSource(databaseName, entities);
    await dataSource.initialize();
    return await callback(dataSource);
  } finally {
    if (dataSource?.isInitialized) {
      await dataSource.destroy();
    }
    await dropDatabase(pool, databaseName);
    await pool.end();
  }
}

export const describeIsolatedReversibility = testDatabaseConfigured()
  ? describe.sequential
  : describe.skip;