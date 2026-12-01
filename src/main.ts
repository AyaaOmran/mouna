import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import helmet from 'helmet';
import { HttpExceptionFilter } from './common/filters/http-exception.filter.js';
import { createValidationPipe } from './common/create-validation-pipe.js';
import type { ValidationError } from 'class-validator';
import express from 'express';
import { resolve } from 'node:path';
import { AppModule } from './app.module.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { rawBody: true });

  app.enableShutdownHooks();

  const configService = app.get(ConfigService);

  if (configService.get<string>('STORAGE_PROVIDER') === 'local') {
    app.use('/media', express.static(resolve(configService.get<string>('LOCAL_MEDIA_DIRECTORY') ?? 'var/media'), { fallthrough: false, index: false }));
  }

  // Global API Prefix
  app.setGlobalPrefix('api/v1');

  // Security Headers
  app.use(helmet());

  // CORS Configuration
  const corsOrigins =
    configService
      .get<string>('CORS_ORIGIN')
      ?.split(',')
      .map((origin) => origin.trim()) ?? [];

  app.enableCors({
    origin: corsOrigins,
    credentials: true,
  });


  app.useGlobalPipes(createValidationPipe());

  app.useGlobalFilters(
    new HttpExceptionFilter(),
  );

  // Swagger Configuration
  const swaggerConfig = new DocumentBuilder()
    .setTitle('Mouna API')
    .setDescription('API documentation for Mouna platform')
    .setVersion('1.0')
    .addBearerAuth()
    .build();

  const document = SwaggerModule.createDocument(
    app,
    swaggerConfig,
  );

  SwaggerModule.setup('docs', app, document, {
    useGlobalPrefix: true,
  });

  const port = configService.get<number>('PORT') ?? 3000;

  await app.listen(port);

  console.log(`Application running on: http://localhost:${port}/api`);
  console.log(`Swagger documentation: http://localhost:${port}/api/docs`);
}

void bootstrap();
