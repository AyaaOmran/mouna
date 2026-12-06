import Joi from 'joi';
import { databaseJoiSchema } from '../database/database.config.js';

export const environmentSchema = databaseJoiSchema
  .append({
    PORT: Joi.number().default(3000),
    CORS_ORIGIN: Joi.string().default('http://localhost:5173'),
    CHATBOT_HISTORY_LIMIT: Joi.number().integer().min(1).max(50).default(10),
    CHATBOT_RATE_LIMIT_PER_MINUTE: Joi.number().integer().positive().default(10),
    CHATBOT_RATE_LIMIT_PER_DAY: Joi.number().integer().positive().default(50),
    CHATBOT_GLOBAL_PER_MINUTE: Joi.number().integer().positive().default(15),
    CHATBOT_GLOBAL_PER_DAY: Joi.number().integer().min(0).default(0),
    CHATBOT_FLOOD_PER_MINUTE: Joi.number().integer().positive().default(30),
    CHATBOT_MAX_SOCKETS_PER_IP: Joi.number().integer().positive().default(5),
    CHATBOT_MAX_CONVERSATIONS_PER_IP: Joi.number().integer().positive().default(10),
    CHATBOT_TRUST_PROXY_HOPS: Joi.number().integer().min(0).default(0),
    CHATBOT_IP_HASH_SECRET: Joi.string().trim().allow('').optional(),
    // Absolute or cwd-relative path to docs/chatbot-knowledge (optional override).
    CHATBOT_KNOWLEDGE_DIR: Joi.string().trim().min(1).optional(),
    JWT_ACCESS_SECRET: Joi.string().min(32).required(),
    REDIS_URL: Joi.string().uri().required(),
    SMS_PROVIDER: Joi.string().valid('console', 'ultramsg', 'mock').required(),
    SMS_FALLBACK: Joi.string().valid('mock').allow('').optional(),
    OTP_DEMO_CODE: Joi.string().pattern(/^\d{6}$/).allow('').optional(),
    SMS_TIMEOUT_MS: Joi.number().integer().min(1).allow('').optional(),

    PAYMENT_PROVIDER: Joi.string().valid('unconfigured', 'mock').default('unconfigured'),
    PAYMENT_RETURN_URL: Joi.string().uri({ scheme: ['https'] }).optional(),
    MOCK_PAYMENT_SECRET: Joi.string().min(32).when('PAYMENT_PROVIDER', {
      is: 'mock',
      // oxlint-disable-next-line unicorn/no-thenable -- Joi API
      then: Joi.required(),
      otherwise: Joi.optional(),
    }),
    ULTRAMSG_TOKEN: Joi.string().when('SMS_PROVIDER', {
      is: 'ultramsg',
      // oxlint-disable-next-line unicorn/no-thenable -- Joi API
      then: Joi.required(),
    }),
    STORAGE_PROVIDER: Joi.string().valid('local', 's3').when('NODE_ENV', {
      is: 'production',
      // oxlint-disable-next-line unicorn/no-thenable -- Joi API
      then: Joi.required(),
      otherwise: Joi.string().default('local'),
    }),
    LOCAL_MEDIA_DIRECTORY: Joi.string().default('var/media'),
    MEDIA_DELIVERY_ORIGIN: Joi.string()
      .uri({ scheme: ['http', 'https'] })
      .default('http://localhost:3000/media/'),
    S3_BUCKET: Joi.string().optional(),
    S3_REGION: Joi.string().optional(),
  })
  .custom((environment, helpers) => {
    if (
      environment.STORAGE_PROVIDER === 's3' &&
      (!environment.S3_BUCKET || !environment.S3_REGION)
    ) {
      return helpers.error('any.invalid');
    }
    if (environment.NODE_ENV === 'production') {
      if (environment.SMS_PROVIDER === 'mock') return helpers.error('any.invalid');
      if (environment.SMS_FALLBACK) return helpers.error('any.invalid');
      if (environment.OTP_DEMO_CODE) return helpers.error('any.invalid');
      const mediaUrl = new URL(environment.MEDIA_DELIVERY_ORIGIN);
      if (
        ['localhost', '127.0.0.1', '[::1]'].includes(mediaUrl.hostname) ||
        (environment.STORAGE_PROVIDER === 'local' && mediaUrl.protocol !== 'https:')
      ) {
        return helpers.error('any.invalid');
      }
    }
    return environment;
  });
