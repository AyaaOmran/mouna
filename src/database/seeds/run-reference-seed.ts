import dataSource from '../data-source.js';
import { applyReferenceSeed } from './reference-data.js';

async function main(): Promise<void> {
  await dataSource.initialize();
  try {
    await dataSource.transaction((manager) => applyReferenceSeed(manager));
  } finally {
    await dataSource.destroy();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});