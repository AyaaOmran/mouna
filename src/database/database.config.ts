import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import Joi from 'joi';
import type { DataSourceOptions } from 'typeorm';

export const MIGRATIONS_TABLE_NAME = 'migrations';

type EnvironmentReader = (key: string) => unknown;

interface DatabaseEnvironment {
  NODE_ENV: 'development' | 'test' | 'staging' | 'production';
  DB_HOST: string;
  DB_PORT: number;
  DB_USERNAME: string;
  DB_PASSWORD: string;
  DB_DATABASE: string;
  DB_SSL: boolean;
  DB_SSL_REJECT_UNAUTHORIZED: boolean;
  DB_SSL_CA?: string;
  DB_POOL_MAX: number;
  DB_POOL_IDLE_TIMEOUT_MS: number;
  DB_CONNECTION_TIMEOUT_MS: number;
}

export const databaseJoiSchema = Joi.object({
  NODE_ENV: Joi.string()
    .valid('development', 'test', 'staging', 'production')
    .default('development'),
  DB_HOST: Joi.string().trim().min(1).required(),
  DB_PORT: Joi.number().integer().min(1).max(65535).default(5432),
  DB_USERNAME: Joi.string().trim().min(1).required(),
  DB_PASSWORD: Joi.string().allow('').required(),
  DB_DATABASE: Joi.string().trim().min(1).required(),
  DB_SSL: Joi.boolean().default(false),
  DB_SSL_REJECT_UNAUTHORIZED: Joi.boolean().default(true),
  DB_SSL_CA: Joi.string().trim().min(1).optional(),
  DB_POOL_MAX: Joi.number().integer().min(1).max(100).default(10),
  DB_POOL_IDLE_TIMEOUT_MS: Joi.number().integer().min(0).default(30000),
  DB_CONNECTION_TIMEOUT_MS: Joi.number().integer().min(1000).default(10000),
});

/**
 * Loads dotenv files without overriding values supplied by the process
 * environment. Test runs read `.env.test` before `.env` so a test database is
 * not replaced by a development one.
 */
function loadEnvironmentFiles(): void {
  const files =
    process.env.NODE_ENV === 'test' ? ['.env.test', '.env'] : ['.env'];

  for (const file of files) {
    dotenv.config({ path: path.resolve(process.cwd(), file), quiet: true });
  }
}

export function validateDatabaseEnvironment(
  read: EnvironmentReader = (key) => process.env[key],
): DatabaseEnvironment {
  loadEnvironmentFiles();

  const candidate: Record<string, unknown> = {};
  for (const key of Object.keys(databaseJoiSchema.describe().keys)) {
    candidate[key] = read(key);
  }

  const { error, value } = databaseJoiSchema.validate(candidate, {
    abortEarly: false,
    allowUnknown: true,
    convert: true,
  });

  if (error) {
    const reasons = error.details
      .map((detail) => `${detail.path.join('.')} ${detail.type}`)
      .join('; ');
    throw new Error(`Invalid database environment: ${reasons}`);
  }

  const env = value as DatabaseEnvironment;

  if (env.NODE_ENV === 'test' && !env.DB_DATABASE.endsWith('_test')) {
    throw new Error(
      'Refusing to run tests: DB_DATABASE must end with _test in the test environment',
    );
  }

  if (env.NODE_ENV === 'production' && env.DB_DATABASE.endsWith('_test')) {
    throw new Error('Refusing to run production against a _test database');
  }

  if (env.NODE_ENV === 'production' && env.DB_SSL !== true) {
    throw new Error('DB_SSL=true is required in the production environment');
  }

  return env;
}

function discoveryPaths(): {
  entities: string[];
  migrations: string[];
} {
  const extension = import.meta.filename.endsWith('.js') ? 'js' : 'ts';
  const databaseDirectory = path.dirname(fileURLToPath(import.meta.url));
  const sourceRoot = path.resolve(databaseDirectory, '..');

  return {
    entities: [path.join(sourceRoot, '**', `*.entity.${extension}`)],
    migrations: [path.join(databaseDirectory, 'migrations', `*.${extension}`)],
  };
}

function buildOptions(
  env: DatabaseEnvironment,
  includeMigrations: boolean,
): DataSourceOptions {
  const { entities, migrations } = discoveryPaths();
  const ssl = env.DB_SSL
    ? {
        rejectUnauthorized: env.DB_SSL_REJECT_UNAUTHORIZED,
        ...(env.DB_SSL_CA ? { ca: readFileSync(env.DB_SSL_CA, 'utf8') } : {}),
      }
    : false;

  return {
    type: 'postgres',
    host: env.DB_HOST,
    port: env.DB_PORT,
    username: env.DB_USERNAME,
    password: env.DB_PASSWORD,
    database: env.DB_DATABASE,
    ssl,
    connectTimeoutMS: env.DB_CONNECTION_TIMEOUT_MS,
    extra: {
      max: env.DB_POOL_MAX,
      idleTimeoutMillis: env.DB_POOL_IDLE_TIMEOUT_MS,
      connectionTimeoutMillis: env.DB_CONNECTION_TIMEOUT_MS,
    },
    entities,
    migrations: includeMigrations ? migrations : [],
    migrationsTableName: MIGRATIONS_TABLE_NAME,
    migrationsTransactionMode: 'each',
    synchronize: false,
    migrationsRun: false,
    dropSchema: false,
    logging: env.NODE_ENV === 'development',
  } as DataSourceOptions;
}

/** Shared options for any consumer. Migrations are discovered only on request. */
export function createDataSourceOptions(
  read: EnvironmentReader = (key) => process.env[key],
  includeMigrations = false,
): DataSourceOptions {
  return buildOptions(validateDatabaseEnvironment(read), includeMigrations);
}

/** Options for the TypeORM CLI. Includes migration discovery. */
export function createCliDataSourceOptions(
  overrides: Partial<DataSourceOptions> = {},
): DataSourceOptions {
  return {
    ...createDataSourceOptions(undefined, true),
    ...overrides,
  } as DataSourceOptions;
}
