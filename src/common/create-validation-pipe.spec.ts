import { HttpException, Logger, type ArgumentsHost } from '@nestjs/common';
import { IsInt, IsString, Validate, ValidatorConstraint, type ValidatorConstraintInterface } from 'class-validator';
import { describe, expect, it, vi } from 'vitest';
import { createValidationPipe } from './create-validation-pipe.js';
import { HttpExceptionFilter } from './filters/http-exception.filter.js';

@ValidatorConstraint({ name: 'customConstraint', async: false })
class CustomConstraint implements ValidatorConstraintInterface {
  validate(): boolean { return false; }
}

class ValidationFixture {
  @IsString()
  name!: string;

  @IsInt()
  count!: number;

  @Validate(CustomConstraint)
  custom!: string;
}

function filterResponse(exception: unknown) {
  const response = {
    setHeader: vi.fn(),
    status: vi.fn().mockReturnThis(),
    json: vi.fn(),
  };
  const host = {
    switchToHttp: () => ({ getResponse: () => response }),
  } as unknown as ArgumentsHost;
  new HttpExceptionFilter().catch(exception, host);
  return { response, body: response.json.mock.calls[0]?.[0] as { error: Record<string, unknown> } };
}

describe('Arabic validation and fallback errors', () => {
  it('returns Arabic top-level and field messages with stable validation codes', async () => {
    const pipe = createValidationPipe();
    await expect(pipe.transform({ count: 'not-an-integer' }, {
      type: 'body', metatype: ValidationFixture,
    })).rejects.toMatchObject({
      response: {
        code: 'VALIDATION_ERROR',
        message: expect.stringMatching(/\p{Script=Arabic}/u),
        details: expect.arrayContaining([
          expect.objectContaining({ field: 'name', code: 'ISSTRING', message: expect.stringMatching(/\p{Script=Arabic}/u) }),
          expect.objectContaining({ field: 'count', code: 'ISINT', message: expect.stringMatching(/\p{Script=Arabic}/u) }),
          expect.objectContaining({ field: 'custom', code: 'CUSTOMCONSTRAINT', message: expect.stringMatching(/\p{Script=Arabic}/u) }),
        ]),
      },
    });
  });

  it('maps an unknown whitelist constraint to an Arabic field message', async () => {
    const pipe = createValidationPipe();
    try {
      await pipe.transform({ unexpected: true }, { type: 'body', metatype: ValidationFixture });
      throw new Error('Expected validation to fail');
    } catch (error) {
      const exception = error as HttpException;
      const body = exception.getResponse() as { code: string; details: Array<{ field: string; code: string; message: string }> };
      expect(body.code).toBe('VALIDATION_ERROR');
      expect(body.details).toEqual(expect.arrayContaining([
        expect.objectContaining({ field: 'unexpected', code: 'WHITELISTVALIDATION', message: expect.stringMatching(/\p{Script=Arabic}/u) }),
      ]));
    }
  });

  it('preserves custom Arabic messages and codes from HttpException payloads', () => {
    const { body } = filterResponse(new HttpException({
      code: 'CUSTOM_RULE', message: 'هذه رسالة مخصصة', details: [{ field: 'status', code: 'CUSTOM', message: 'حالة غير مقبولة' }],
    }, 422));
    expect(body.error).toMatchObject({
      code: 'CUSTOM_RULE', message: 'هذه رسالة مخصصة',
      details: [{ field: 'status', code: 'CUSTOM', message: 'حالة غير مقبولة' }],
    });
  });

  it('returns a generic Arabic 500 without exposing exception details', () => {
    const logger = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    try {
      const { response, body } = filterResponse(new Error('secret database connection detail'));
      expect(response.status).toHaveBeenCalledWith(500);
      expect(body.error).toMatchObject({
        code: 'INTERNAL_SERVER_ERROR', message: expect.stringMatching(/\p{Script=Arabic}/u),
      });
      expect(JSON.stringify(body)).not.toContain('secret database connection detail');
      expect(body.error).not.toHaveProperty('details');
    } finally {
      logger.mockRestore();
    }
  });

  it('omits private message and details from an HttpException with a 500 status', () => {
    const logger = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    try {
      const { body } = filterResponse(new HttpException({
        code: 'PRIVATE_ERROR', message: 'secret exception message', details: ['private detail'],
      }, 500));
      expect(body.error).toMatchObject({
        code: 'PRIVATE_ERROR', message: expect.stringMatching(/\p{Script=Arabic}/u),
      });
      expect(JSON.stringify(body)).not.toContain('secret exception message');
      expect(JSON.stringify(body)).not.toContain('private detail');
      expect(body.error).not.toHaveProperty('details');
    } finally {
      logger.mockRestore();
    }
  });
});
