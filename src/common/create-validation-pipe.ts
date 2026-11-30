import { UnprocessableEntityException, ValidationPipe } from '@nestjs/common';
import type { ValidationError } from 'class-validator';

function formatValidationErrors(
  errors: ValidationError[],
  parent = '',
): { field: string; code: string; message: string }[] {
  return errors.flatMap((error) => {
    const field = parent ? `${parent}.${error.property}` : error.property;
    const ownErrors = Object.entries(error.constraints ?? {}).map(([constraint, message]) => ({
      field,
      code: constraint.toUpperCase(),
      message,
    }));
    return [...ownErrors, ...formatValidationErrors(error.children ?? [], field)];
  });
}

export function createValidationPipe(): ValidationPipe {
  return new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    transformOptions: { enableImplicitConversion: true },
    exceptionFactory: (errors) => new UnprocessableEntityException({
      code: 'VALIDATION_ERROR',
      message: 'Validation failed',
      details: formatValidationErrors(errors),
    }),
  });
}
