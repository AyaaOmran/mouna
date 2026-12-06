import { UnprocessableEntityException, ValidationPipe } from '@nestjs/common';
import type { ValidationError } from 'class-validator';

const validationMessages: Record<string, string> = {
  whitelistValidation: 'الحقل غير مسموح به',
  isDefined: 'الحقل مطلوب',
  isNotEmpty: 'الحقل مطلوب',
  isString: 'يجب أن تكون القيمة نصاً',
  isBoolean: 'يجب أن تكون القيمة صحيحة أو خاطئة',
  isInt: 'يجب أن تكون القيمة عدداً صحيحاً',
  isNumber: 'يجب أن تكون القيمة عدداً',
  isPositive: 'يجب أن تكون القيمة أكبر من صفر',
  min: 'القيمة أقل من الحد المسموح',
  max: 'القيمة أكبر من الحد المسموح',
  minLength: 'النص أقصر من الحد المسموح',
  maxLength: 'النص أطول من الحد المسموح',
  isIn: 'القيمة غير مسموح بها',
  isUrl: 'الرابط غير صالح',
  isEmail: 'البريد الإلكتروني غير صالح',
  isArray: 'يجب أن تكون القيمة قائمة',
  isObject: 'يجب أن تكون القيمة كائناً',
  arrayMaxSize: 'عدد العناصر أكبر من الحد المسموح',
  arrayMinSize: 'عدد العناصر أقل من الحد المسموح',
  nestedValidation: 'القيمة غير صالحة',
};

function formatValidationErrors(
  errors: ValidationError[],
  parent = '',
): { field: string; code: string; message: string }[] {
  return errors.flatMap((error) => {
    const field = parent ? `${parent}.${error.property}` : error.property;
    const ownErrors = Object.entries(error.constraints ?? {}).map(([constraint, message]) => ({
      field,
      code: constraint.toUpperCase(),
      message: /\p{Script=Arabic}/u.test(message) ? message : validationMessages[constraint] ?? 'قيمة الحقل غير صالحة',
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
      message: 'فشل التحقق من البيانات',
      details: formatValidationErrors(errors),
    }),
  });
}
