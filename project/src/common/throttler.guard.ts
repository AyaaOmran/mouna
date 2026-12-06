import {
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import { ThrottlerGuard, ThrottlerLimitDetail } from '@nestjs/throttler';

@Injectable()
export class AppThrottlerGuard extends ThrottlerGuard {
  protected override async getTracker(
    req: Record<string, any>,
  ): Promise<string> {
    const phone =
      typeof req.body?.phone === 'string' ? req.body.phone.trim() : '';

    return phone ? `phone:${phone}` : `ip:${req.ip ?? 'unknown'}`;
  }

  protected override async throwThrottlingException(
    _context: ExecutionContext,
    _throttlerLimitDetail: ThrottlerLimitDetail,
  ): Promise<void> {
    throw new HttpException(
      {
        code: 'TOO_MANY_REQUESTS',
        message: 'طلبات كثيرة جداً، حاول مرة أخرى لاحقاً',
      },
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }
}
