import { DataSource } from 'typeorm';
import { createDataSourceOptions } from '../database.config.js';
import { seedCategories } from '../../modules/catalog/seed-categories.js';

async function run(): Promise<void> {
  const dataSource = new DataSource({ ...createDataSourceOptions(), entities: [] });
  await dataSource.initialize();
  try {
    await dataSource.transaction(seedCategories);
  } finally {
    await dataSource.destroy();
  }
}

run().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
