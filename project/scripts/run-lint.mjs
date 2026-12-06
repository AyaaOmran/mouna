import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const testRoot = path.resolve(projectRoot, '../test');
const oxlintCli = path.join(projectRoot, 'node_modules/oxlint/bin/oxlint');

const result = spawnSync(
  process.execPath,
  [oxlintCli, '--type-aware', path.join(projectRoot, 'src'), testRoot],
  { stdio: 'inherit', cwd: projectRoot },
);

process.exit(result.status ?? 1);
