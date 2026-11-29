import Joi from 'joi';
import { databaseJoiSchema } from '../database/database.config.js';

export const validationSchema = databaseJoiSchema.keys({
  PORT: Joi.number().default(3000),
  REDIS_URL: Joi.string().required(),
  JWT_ACCESS_SECRET: Joi.string().required(),
  CORS_ORIGIN: Joi.string().required(),
});
