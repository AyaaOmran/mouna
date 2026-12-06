
import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Response } from 'express';
import { randomUUID } from 'node:crypto';

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();

    const requestId = randomUUID();

    response.setHeader('X-Request-Id', requestId);

    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;

    const exceptionResponse =
      exception instanceof HttpException
        ? exception.getResponse()
        : null;

    const errorBody =
      typeof exceptionResponse === 'object' &&
      exceptionResponse !== null
        ? exceptionResponse as Record<string, unknown>
        : {};

    const code =
      typeof errorBody.code === 'string'
        ? errorBody.code
        : this.getErrorCode(status);

    const message =
      status < 500 && typeof errorBody.message === 'string' && /\p{Script=Arabic}/u.test(errorBody.message)
        ? errorBody.message
        : this.getErrorMessage(status);

    const details = status < 500 && Array.isArray(errorBody.details)
      ? errorBody.details
      : undefined;

    const preview = errorBody.preview;

    if (status >= 500) {
      this.logger.error(
        exception instanceof Error
          ? exception.stack
          : String(exception),
      );
    }

    response.status(status).json({
      error: {
        code,
        message,
        ...(details && { details }),
        request_id: requestId,
      },
      ...(preview !== undefined && typeof preview === 'object' && { preview }),
    });
  }

  private getErrorCode(status: number): string {
    const errorCodes: Record<number, string> = {
      400: 'BAD_REQUEST',
      401: 'UNAUTHORIZED',
      403: 'FORBIDDEN',
      404: 'NOT_FOUND',
      409: 'CONFLICT',
      422: 'VALIDATION_ERROR',
      429: 'TOO_MANY_REQUESTS',
      500: 'INTERNAL_SERVER_ERROR',
    };

    return errorCodes[status] ?? 'HTTP_ERROR';
  }

  private getErrorMessage(status: number): string {
    const messages: Record<number, string> = {
      400: 'الطلب غير صالح',
      401: 'تسجيل الدخول مطلوب',
      403: 'ليس لديك صلاحية لتنفيذ هذا الإجراء',
      404: 'العنصر غير موجود',
      409: 'يتعارض الطلب مع البيانات الحالية',
      413: 'حجم الملف كبير جداً',
      415: 'نوع الملف غير مدعوم',
      422: 'فشل التحقق من البيانات',
      429: 'طلبات كثيرة جداً، حاول مرة أخرى لاحقاً',
    };
    return messages[status] ?? (status >= 500 ? 'حدث خطأ في الخادم' : 'تعذر تنفيذ الطلب');
  }
}
