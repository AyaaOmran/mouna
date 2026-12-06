import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { Pool } from 'pg';
import {
  createDataSourceOptions,
  validateDatabaseEnvironment,
} from '../../project/src/database/database.config.js';

import type { SpawnSyncReturns } from 'node:child_process';

type SpawnResult = SpawnSyncReturns<string>;

const syntheticEnvironment = {
  NODE_ENV: 'development',
  DB_HOST: 'localhost',
  DB_PORT: '5432',
  DB_USERNAME: 'mouna',
  DB_PASSWORD: 'not-a-real-secret',
  DB_DATABASE: 'mouna_dev',
};

const testEnvironmentConfigured =
  process.env.NODE_ENV === 'test' &&
  Boolean(process.env.DB_DATABASE?.endsWith('_test')) &&
  Boolean(process.env.DB_HOST) &&
  Boolean(process.env.DB_USERNAME) &&
  process.env.DB_PASSWORD !== undefined;

const requireDatabase = process.env.MONAT_REQUIRE_DB === '1';
const describeDatabase = testEnvironmentConfigured ? describe : describe.skip;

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

/** Applies env values for an in-process import, then restores the original env. */
async function withEnvironment<T>(
  overrides: Record<string, string>,
  callback: () => Promise<T>,
): Promise<T> {
  const saved = new Map<string, string | undefined>();
  for (const key of Object.keys(process.env)) {
    if (key.startsWith('DB_') || key === 'NODE_ENV') {
      saved.set(key, process.env[key]);
    }
  }
  for (const [key, value] of Object.entries(overrides)) {
    if (!saved.has(key)) saved.set(key, process.env[key]);
    process.env[key] = value;
  }
  try {
    return await callback();
  } finally {
    for (const [key, value] of saved) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

function runNode(
  args: string[],
  overrides: Record<string, string | undefined> = {},
): SpawnResult {
  return spawnSync(process.execPath, args, {
    cwd: process.cwd(),
    encoding: 'utf8',
    env: cleanEnvironment(overrides),
    timeout: 90_000,
  });
}

function runCli(
  args: string[],
  overrides: Record<string, string | undefined> = {},
): SpawnResult {
  return runNode(
    ['--import', 'tsx', './node_modules/typeorm/cli.js', ...args],
    overrides,
  );
}

function testCliArgs(args: string[]): string[] {
  return ['--import', 'tsx', './node_modules/typeorm/cli.js', ...args];
}

function runNpm(
  args: string[],
  overrides: Record<string, string | undefined> = {},
): SpawnResult {
  const npmCommand = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const commandArgs = process.platform === 'win32'
    ? args.map((arg) => /\s/.test(arg) ? `"${arg}"` : arg)
    : args;
  return spawnSync(npmCommand, commandArgs, {
    cwd: process.cwd(),
    encoding: 'utf8',
    env: cleanEnvironment(overrides),
    shell: process.platform === 'win32',
    timeout: 90_000,
  });
}

async function resetProbeTables(): Promise<void> {
  if (!testEnvironmentConfigured) return;
  const pool = new Pool({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT ?? 5432),
    user: process.env.DB_USERNAME,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_DATABASE,
    connectionTimeoutMillis: 5000,
  });
  try {
    await pool.query('DROP TABLE IF EXISTS migration_probe');
    await pool.query('DROP TABLE IF EXISTS drift_probe');
    await pool.query(
      "DELETE FROM migrations WHERE name LIKE '%MigrationProbe%'",
    );
  } finally {
    await pool.end();
  }
}

function createFixture(): {
  root: string;
  dataSourcePath: string;
  migrationPath: string;
  timestamp: number;
} {
  const tempRoot = path.join(process.cwd(), 'test', 'temp');
  mkdirSync(tempRoot, { recursive: true });
  const root = mkdtempSync(path.join(tempRoot, 'migration-test-'));
  const migrationsDirectory = path.join(root, 'migrations');
  mkdirSync(migrationsDirectory, { recursive: true });

  const timestamp = Date.now();
  const migrationPath = path.join(
    migrationsDirectory,
    `${timestamp}-MigrationProbe.ts`,
  );
  writeFileSync(
    migrationPath,
    [
      "import { MigrationInterface, QueryRunner } from 'typeorm';",
      `export class MigrationProbe${timestamp} implements MigrationInterface {`,
      `  name = 'MigrationProbe${timestamp}';`,
      '  async up(queryRunner: QueryRunner): Promise<void> {',
      "    await queryRunner.query('CREATE TABLE migration_probe (id serial primary key, marker text not null)');",
      '  }',
      '  async down(queryRunner: QueryRunner): Promise<void> {',
      "    await queryRunner.query('DROP TABLE migration_probe');",
      '  }',
      '}',
      '',
    ].join('\n'),
  );

  const configUrl = pathToFileURL(
    path.resolve('src/database/database.config.ts'),
  ).href;
  const dataSourcePath = path.join(root, 'data-source.ts');
  writeFileSync(
    dataSourcePath,
    [
      "import { DataSource } from 'typeorm';",
      `import { createDataSourceOptions } from '${configUrl}';`,
      'const dataSource = new DataSource({',
      '  ...createDataSourceOptions(undefined, true),',
      `  migrations: [${JSON.stringify(migrationPath.replaceAll('\\', '/'))}],`,
      '});',
      'export default dataSource;',
      '',
    ].join('\n'),
  );

  return { root, dataSourcePath, migrationPath, timestamp };
}

async function tableExists(tableName: string): Promise<boolean> {
  const pool = new Pool({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT ?? 5432),
    user: process.env.DB_USERNAME,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_DATABASE,
    connectionTimeoutMillis: 5000,
  });
  try {
    const result = await pool.query<{ exists: boolean }>(
      'select exists (select 1 from information_schema.tables where table_schema = $1 and table_name = $2) as exists',
      ['public', tableName],
    );
    return result.rows[0]?.exists === true;
  } finally {
    await pool.end();
  }
}

describe('database configuration', () => {
  it('validates required DB_* variables without revealing values', () => {
    expect(() =>
      validateDatabaseEnvironment((key) => {
        if (key === 'DB_HOST') return undefined;
        return syntheticEnvironment[key as keyof typeof syntheticEnvironment];
      }),
    ).toThrow(/DB_HOST any\.required/);

    const valid = validateDatabaseEnvironment(
      (key) => syntheticEnvironment[key as keyof typeof syntheticEnvironment],
    );
    expect(valid.DB_DATABASE).toBe('mouna_dev');
    expect(valid.DB_PORT).toBe(5432);
  });

  it('enforces the _test database guard and production SSL guard', () => {
    expect(() =>
      validateDatabaseEnvironment((key) => {
        const values: Record<string, unknown> = {
          ...syntheticEnvironment,
          NODE_ENV: 'test',
          DB_DATABASE: 'mouna',
        };
        return values[key];
      }),
    ).toThrow(/DB_DATABASE must end with _test/);

    expect(() =>
      validateDatabaseEnvironment((key) => {
        const values: Record<string, unknown> = {
          ...syntheticEnvironment,
          NODE_ENV: 'production',
          DB_SSL: false,
        };
        return values[key];
      }),
    ).toThrow(/DB_SSL=true is required/);
  });

  it('keeps synchronize and automatic migrations disabled', () => {
    const options = createDataSourceOptions(
      (key) => syntheticEnvironment[key as keyof typeof syntheticEnvironment],
      true,
    );
    expect(options.type).toBe('postgres');
    expect(options.synchronize).toBe(false);
    expect(options.migrationsRun).toBe(false);
    expect(options.dropSchema).toBe(false);
    expect(options.migrationsTransactionMode).toBe('each');
    expect(options.migrationsTableName).toBe('migrations');
    expect(options.logging).toBe(true);
  });

  it('enables logging in development only', () => {
    const productionOptions = createDataSourceOptions((key) => {
      const values: Record<string, unknown> = {
        ...syntheticEnvironment,
        NODE_ENV: 'production',
        DB_SSL: true,
      };
      return values[key];
    }, true);
    expect(productionOptions.logging).toBe(false);
  });

  it('discovers only one extension and no brace globs', () => {
    const options = createDataSourceOptions(
      (key) => syntheticEnvironment[key as keyof typeof syntheticEnvironment],
      true,
    );
    const entities = options.entities as string[];
    const migrations = options.migrations as string[];
    expect(entities).toHaveLength(1);
    expect(entities[0]).toMatch(/\*\.entity\.ts$/);
    expect(migrations).toHaveLength(1);
    expect(migrations[0]).toMatch(/migrations[/\\]\*\.ts$/);
    expect(
      [...entities, ...migrations].some((value) => value.includes('{')),
    ).toBe(false);
  });

  it('exports a single DataSource from the CLI entry point', async () => {
    await withEnvironment(syntheticEnvironment, async () => {
      const module = await import('../../project/src/database/data-source.js');
      expect(module.default).toBeDefined();
      expect(typeof module.default.initialize).toBe('function');
      expect(Object.keys(module)).toEqual(['default']);
    });
  });
});

it('fails clearly when DB tests are required but not configured', () => {
  if (requireDatabase && !testEnvironmentConfigured) {
    throw new Error(
      'DB tests require NODE_ENV=test and DB_* values with a _test database name',
    );
  }
  expect(true).toBe(true);
});

describe('compiled production DataSource', () => {
  it('resolves dist/database/data-source.js without connecting', () => {
    const dataSourcePath = path.resolve('dist/database/data-source.js');
    if (!existsSync(dataSourcePath)) {
      throw new Error('Run npm run build before the migration tests');
    }

    const result = runNode(
      [
        '--input-type=module',
        '-e',
        "import ds from './dist/database/data-source.js'; console.log(JSON.stringify({name: ds.options.migrationsTableName, transaction: ds.options.migrationsTransactionMode, migrations: ds.options.migrations, ssl: ds.options.ssl.rejectUnauthorized}));",
      ],
      {
        NODE_ENV: 'production',
        DB_HOST: 'localhost',
        DB_PORT: '5432',
        DB_USERNAME: 'mouna',
        DB_PASSWORD: 'not-a-real-secret',
        DB_DATABASE: 'mouna_production_check',
        DB_SSL: 'true',
      },
    );
    expect(result.status).toBe(0);
    const output = result.stdout as string;
    expect(output).toContain('"name":"migrations"');
    expect(output).toContain('"transaction":"each"');
    expect(output).toContain('*.js');
    expect(output).toContain('"ssl":true');
  });

  it('rejects a production process without SSL before connecting', () => {
    const result = runNode(['-e', 'process.exit(0)'], {
      NODE_ENV: 'production',
      DB_HOST: 'localhost',
      DB_PORT: '5432',
      DB_USERNAME: 'mouna',
      DB_PASSWORD: 'not-a-real-secret',
      DB_DATABASE: 'mouna_production_check',
      DB_SSL: 'false',
    });
    expect(result.status).toBe(0);

    const loaded = runNode(
      [
        '--input-type=module',
        '-e',
        "await import('./dist/database/data-source.js');",
      ],
      {
        NODE_ENV: 'production',
        DB_HOST: 'localhost',
        DB_PORT: '5432',
        DB_USERNAME: 'mouna',
        DB_PASSWORD: 'not-a-real-secret',
        DB_DATABASE: 'mouna_production_check',
        DB_SSL: 'false',
      },
    );
    expect(loaded.status).not.toBe(0);
    expect(loaded.stderr).toContain('DB_SSL=true is required');
  });
});

describeDatabase('CLI and migration execution on disposable PostgreSQL', () => {
  const databaseEnv = {
    NODE_ENV: 'test',
    DB_HOST: process.env.DB_HOST,
    DB_PORT: process.env.DB_PORT,
    DB_USERNAME: process.env.DB_USERNAME,
    DB_PASSWORD: process.env.DB_PASSWORD,
    DB_DATABASE: process.env.DB_DATABASE,
  };

  beforeEach(async () => {
    await resetProbeTables();
  });

  afterAll(async () => {
    await resetProbeTables();
  });

  it('loads the CLI DataSource through the test npm script', () => {
    const result = runNpm(['run', 'db:test:migration:show'], databaseEnv);
    expect(result.status).toBe(0);
  }, 90_000);

  it('passes create and generate arguments through npm scripts', () => {
    const fixtureRoot = path.join(
      process.cwd(),
      'test',
      'temp',
      `migration-create-${process.pid}`,
    );
    mkdirSync(fixtureRoot, { recursive: true });
    try {
      const created = runNpm(
        [
          'run',
          'db:migration:create',
          '--',
          `${fixtureRoot.replaceAll('\\', '/')}/Probe`,
        ],
        databaseEnv,
      );
      expect(created.status).toBe(0);
      const generatedFiles = readdirSync(fixtureRoot).filter((file) =>
        file.endsWith('-Probe.ts'),
      );
      expect(generatedFiles).toHaveLength(1);

      const generated = runNpm(
        [
          'run',
          'db:migration:generate',
          '--',
          `${fixtureRoot.replaceAll('\\', '/')}/Generated`,
        ],
        databaseEnv,
      );
      expect([0, 1]).toContain(generated.status);
      expect((generated.stdout + generated.stderr).trim().length).toBeGreaterThan(0);
    } finally {
      rmSync(fixtureRoot, { recursive: true, force: true });
    }
  }, 90_000);

  it('applies, records, reverts, and reapplies a temporary migration', async () => {
    const fixture = createFixture();
    try {
      const showBefore = runNode(
        [
          ...testCliArgs([
            'migration:show',
            '-d',
            fixture.dataSourcePath.replaceAll('\\', '/'),
          ]),
        ],
        databaseEnv,
      );
      expect(showBefore.status).toBe(0);
      expect(showBefore.stdout + showBefore.stderr).toContain(
        `MigrationProbe${fixture.timestamp}`,
      );

      const runFirst = runNode(
        [...testCliArgs(['migration:run', '-d', fixture.dataSourcePath])],
        databaseEnv,
      );
      expect(runFirst.status).toBe(0);
      expect(await tableExists('migration_probe')).toBe(true);

      const showApplied = runNode(
        [...testCliArgs(['migration:show', '-d', fixture.dataSourcePath])],
        databaseEnv,
      );
      expect(showApplied.status).toBe(0);
      expect(showApplied.stdout + showApplied.stderr).toMatch(/\[X\]/);

      const runAgain = runNode(
        [...testCliArgs(['migration:run', '-d', fixture.dataSourcePath])],
        databaseEnv,
      );
      expect(runAgain.status).toBe(0);
      expect(runAgain.stdout + runAgain.stderr).toContain(
        'No migrations are pending',
      );

      const revert = runNode(
        [...testCliArgs(['migration:revert', '-d', fixture.dataSourcePath])],
        databaseEnv,
      );
      expect(revert.status).toBe(0);
      expect(await tableExists('migration_probe')).toBe(false);

      const runAfterRevert = runNode(
        [...testCliArgs(['migration:run', '-d', fixture.dataSourcePath])],
        databaseEnv,
      );
      expect(runAfterRevert.status).toBe(0);
      expect(await tableExists('migration_probe')).toBe(true);
    } finally {
      rmSync(fixture.root, { recursive: true, force: true });
    }
  }, 90_000);

  it('detects drift with --check without writing a migration file', async () => {
    const fixture = createFixture();
    try {
      const entityPath = path.join(fixture.root, 'ProbeEntity.ts');
      writeFileSync(
        entityPath,
        [
          "import { Entity, PrimaryGeneratedColumn } from 'typeorm';",
          '@Entity({ name: "drift_probe" })',
          'export class ProbeEntity {',
          '  @PrimaryGeneratedColumn()',
          '  id: number;',
          '}',
          '',
        ].join('\n'),
      );
      writeFileSync(
        fixture.dataSourcePath,
        [
          "import { DataSource } from 'typeorm';",
          `import { createDataSourceOptions } from '${pathToFileURL(path.resolve('src/database/database.config.ts')).href}';`,
          'const dataSource = new DataSource({',
          '  ...createDataSourceOptions(undefined, true),',
          `  entities: [${JSON.stringify(entityPath.replaceAll('\\', '/'))}],`,
          `  migrations: [${JSON.stringify(fixture.migrationPath.replaceAll('\\', '/'))}],`,
          '});',
          'export default dataSource;',
          '',
        ].join('\n'),
      );

      const run = runNode(
        [...testCliArgs(['migration:run', '-d', fixture.dataSourcePath])],
        databaseEnv,
      );
      expect(run.status, String(run.stderr) + String(run.stdout)).toBe(0);

      const check = runNode(
        [
          ...testCliArgs([
            'migration:generate',
            `${fixture.root.replaceAll('\\', '/')}/Drift`,
            '-d',
            fixture.dataSourcePath,
            '--check',
          ]),
        ],
        databaseEnv,
      );
      expect(check.status).toBe(1);
      expect(check.stdout + check.stderr).toContain(
        'Unexpected changes in database schema were found',
      );
      expect(existsSync(path.join(fixture.root, 'Drift.ts'))).toBe(false);
    } finally {
      rmSync(fixture.root, { recursive: true, force: true });
    }
  }, 90_000);

  it('refuses a test run against a database without the _test suffix', () => {
    const result = runCli(
      ['migration:show', '-d', 'src/database/data-source.ts'],
      {
        ...databaseEnv,
        DB_DATABASE: 'mouna_dev',
      },
    );
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('DB_DATABASE must end with _test');
  }, 90_000);
});
