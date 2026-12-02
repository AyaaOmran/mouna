import { createDataSourceOptions } from '../database.config.js';
import { DataSource } from 'typeorm';
import { seedArabicDevelopmentData } from './arabic-development-data.js';

async function main(): Promise<void> {
  const options = createDataSourceOptions();
  if (process.env.NODE_ENV !== 'development' || options.database !== 'mouna_dev') {
    throw new Error('Arabic sample seed requires NODE_ENV=development and DB_DATABASE=mouna_dev');
  }
  const dataSource = new DataSource({ ...options, entities: [] });
  await dataSource.initialize();
  try {
    await dataSource.transaction(seedArabicDevelopmentData);
    console.log('Arabic development catalog seed completed.');
  } finally {
    await dataSource.destroy();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
