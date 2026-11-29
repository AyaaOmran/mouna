import { DataSource } from 'typeorm';
import { createCliDataSourceOptions } from './database.config.js';

const dataSource = new DataSource(createCliDataSourceOptions());

export default dataSource;
