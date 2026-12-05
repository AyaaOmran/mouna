import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, IsNull, Repository, type EntityManager } from 'typeorm';
import { OtpChallenge, OtpPurpose } from '../entities/otp-challenge.entity.js';
import { RefreshToken } from '../entities/refresh-token.entity.js';
import { User, UserRole, UserStatus } from '../entities/user.entity.js';
import { UserPermission } from '../entities/user-permission.entity.js';
import { AuthResponse, type OtpSentResponse } from './dto/auth-response.dto.js';
import { OtpVerifyRequest } from './dto/otp-verify-request.dto.js';
import { RegisterRequest } from './dto/register-request.dto.js';
import { LoginRequest } from './dto/login-request.dto.js';
import { RefreshTokenRequest } from './dto/refresh-token-request.dto.js';
import { PhoneRequest } from './dto/phone-request.dto.js';
import { ResetPasswordRequest } from './dto/reset-password-request.dto.js';
import { OtpService } from './otp.service.js';
import { PasswordService } from './password.service.js';
import { SMS_SENDER } from './sms-sender.provider.js';
import type { OtpDeliveryMode, OtpSendResult, SmsSender } from './sms-sender.js';
import { TokenService } from './token.service.js';

export const REFRESH_ROTATION_GRACE_MS = 60_000;

export interface RealtimeSession {
  userId: number;
  expiresAt: number;
}

@Injectable()
export class AuthService {
  constructor(
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    @InjectRepository(OtpChallenge)
    private readonly otpRepository: Repository<OtpChallenge>,
    @InjectRepository(RefreshToken)
    private readonly refreshRepository: Repository<RefreshToken>,
    private readonly passwordService: PasswordService,
    private readonly otpService: OtpService,
    private readonly tokenService: TokenService,
    @Inject(SMS_SENDER)
    private readonly smsSender: SmsSender,
    private readonly dataSource: DataSource,
  ) {}

  async authenticateRealtimeSession(
    token: string,
  ): Promise<RealtimeSession | null> {
    let payload: ReturnType<TokenService['verifyAccessToken']>;
    try {
      payload = this.tokenService.verifyAccessToken(token);
    } catch {
      return null;
    }

    if (typeof payload.sub !== 'number' && typeof payload.sub !== 'string') return null;
    const userId = Number(payload.sub);
    if (!Number.isInteger(userId) || userId < 1 || userId > 2147483647 || !Number.isFinite(payload.exp)) {
      return null;
    }

    const expiresAt = Number(payload.exp) * 1000;
    const isActive = await this.userRepository.existsBy({ id: userId, status: UserStatus.ACTIVE });
    return isActive && expiresAt > Date.now() ? { userId, expiresAt } : null;
  }

  async findActiveResourceReaders(
    userIds: number[],
    customerId: number,
    adminPermission: string,
  ): Promise<Set<number>> {
    if (!userIds.length) return new Set();

    const users = this.userRepository.createQueryBuilder('account');
    const assigned = users.subQuery()
      .select('1')
      .from(UserPermission, 'assignment')
      .innerJoin('assignment.permission', 'permission')
      .where('assignment.user_id = account.id')
      .andWhere('permission.key = :adminPermission')
      .getQuery();
    const readers = await users
      .select(['account.id'])
      .where('account.id IN (:...userIds)', { userIds })
      .andWhere('account.status = :active', { active: UserStatus.ACTIVE })
      .andWhere(
        `((account.role = :customer AND account.id = :customerId)
          OR account.role = :superAdmin
          OR (account.role = :admin AND EXISTS ${assigned}))`,
        {
          customer: UserRole.CUSTOMER,
          customerId,
          superAdmin: UserRole.SUPER_ADMIN,
          admin: UserRole.ADMIN,
          adminPermission,
        },
      )
      .getMany();
    return new Set(readers.map(({ id }) => id));
  }

  async register(
    dto: RegisterRequest,
  ): Promise<OtpSentResponse> {
    if (dto.password !== dto.confirm_password) {
      throw new BadRequestException({
        code: 'PASSWORD_MISMATCH',
        message: 'كلمة المرور غير متطابقة',
      });
    }

    const existingUser = await this.userRepository.findOne({
      where: { phone: dto.phone },
    });
    if (existingUser) {
      throw new ConflictException({
        code: 'CONFLICT',
        message: 'رقم الهاتف مستخدم بالفعل',
      });
    }

    await this.otpRepository.delete({
      phone: dto.phone,
      purpose: OtpPurpose.REGISTER,
      consumed_at: IsNull(),
    });

    const code = this.otpService.generateCode();
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000);
    const passwordHash = await this.passwordService.hash(dto.password);

    const challenge = await this.otpRepository.save(
      this.otpRepository.create({
        purpose: OtpPurpose.REGISTER,
        phone: dto.phone,
        code_hash: this.otpService.hashCode(code),
        expires_at: expiresAt,
        attempt_count: 0,
        consumed_at: null,
        first_name: dto.first_name,
        last_name: dto.last_name,
        password_hash: passwordHash,
        user_id: null,
      }),
    );

    const delivery = await this.sendOtpSafely(dto.phone, `رمز التحقق الخاص بك: ${code}`);
    const demoCode = this.otpService.getConfiguredDemoCode();
    if (delivery.delivery_mode === 'mock'
      && this.otpService.getSmsProvider() !== 'mock'
      && demoCode) {
      challenge.code_hash = this.otpService.hashCode(demoCode);
      await this.otpRepository.save(challenge);
    }

    return {
      phone: dto.phone,
      expires_at: expiresAt.toISOString(),
      delivery_mode: delivery.delivery_mode,
    };
  }

  async verifyRegistrationOtp(dto: OtpVerifyRequest): Promise<AuthResponse> {
    const challenge = await this.otpRepository.findOne({
      where: {
        phone: dto.phone,
        purpose: OtpPurpose.REGISTER,
        consumed_at: IsNull(),
      },
      order: { created_at: 'DESC' },
    });

    if (!challenge || challenge.expires_at <= new Date()) {
      throw this.invalidOtp();
    }

    if (challenge.attempt_count >= 5) {
      throw this.invalidOtp();
    }

    if (!this.otpService.verifyCode(dto.code, challenge.code_hash)) {
      await this.dataSource.query(
        `UPDATE otp_challenges
         SET attempt_count = attempt_count + 1
         WHERE id = $1 AND consumed_at IS NULL AND attempt_count < 5
         RETURNING attempt_count`,
        [challenge.id],
      );
      throw this.invalidOtp();
    }

    return this.dataSource.transaction(async (manager) => {
      const userRepository = manager.getRepository(User);
      const refreshRepository = manager.getRepository(RefreshToken);
      const otpRepository = manager.getRepository(OtpChallenge);

      const user = await userRepository.save(
        userRepository.create({
          role: UserRole.CUSTOMER,
          status: UserStatus.ACTIVE,
          first_name: challenge.first_name ?? '',
          last_name: challenge.last_name ?? '',
          phone: challenge.phone,
          password_hash: challenge.password_hash ?? '',
        }),
      );

      const consumed = await manager.query(
        `UPDATE otp_challenges
         SET consumed_at = NOW()
         WHERE id = $1 AND consumed_at IS NULL AND attempt_count < 5
         RETURNING id`,
        [challenge.id],
      );
      if (!consumed?.length) throw this.invalidOtp();

      challenge.consumed_at = new Date();
      challenge.user_id = user.id;

      const refreshToken = this.tokenService.generateRefreshToken();
      await refreshRepository.save(
        refreshRepository.create({
          user_id: user.id,
          token_hash: this.tokenService.hashRefreshToken(refreshToken),
          expires_at: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
          revoked_at: null,
          replaced_by_id: null,
        }),
      );

      const accessToken = this.tokenService.signAccessToken({
        sub: user.id,
        role: user.role,
      });

      return {
        access_token: accessToken,
        refresh_token: refreshToken,
        token_type: 'Bearer',
        user: {
          id: String(user.id),
          role: user.role,
          first_name: user.first_name,
          last_name: user.last_name,
          phone: user.phone,
          status: user.status,
          created_at: user.created_at.toISOString(),
          updated_at: user.updated_at.toISOString(),
        },
      };
    });
  }

  async login(dto: LoginRequest): Promise<AuthResponse> {
    const user = await this.userRepository.findOne({
      where: { phone: dto.phone },
    });
    const passwordMatches = user
      ? await this.passwordService.verify(user.password_hash, dto.password)
      : false;

    if (!user || !passwordMatches) {
      throw this.invalidCredentials();
    }

    if (user.status === UserStatus.DISABLED) {
      throw new ForbiddenException({
        code: 'ACCOUNT_DISABLED',
        message: 'الحساب معطل',
      });
    }

    return this.issueAuthForUser(user);
  }

  async refresh(dto: RefreshTokenRequest): Promise<AuthResponse> {
    const tokenHash = this.tokenService.hashRefreshToken(dto.refresh_token);
    const fallbackSubmitted = typeof (this.refreshRepository as Repository<RefreshToken>).createQueryBuilder !== 'function'
      ? await this.refreshRepository.findOne({
          where: { token_hash: tokenHash },
          relations: { user: true },
        })
      : null;

    const response = await this.dataSource.transaction(async (manager): Promise<AuthResponse | null> => {
      const refreshRepository = manager.getRepository(RefreshToken);
      const submitted = fallbackSubmitted ?? await refreshRepository
        .createQueryBuilder('refresh')
        .setLock('pessimistic_write')
        .where('refresh.token_hash = :tokenHash', { tokenHash })
        .getOne();

      if (!submitted || submitted.expires_at <= new Date()) {
        throw this.invalidRefreshToken();
      }

      if (!submitted.revoked_at) {
        const transactionUserRepository = manager.getRepository(User);
        const user = typeof transactionUserRepository.findOne === 'function'
          ? await transactionUserRepository.findOne({ where: { id: submitted.user_id } })
          : await this.userRepository.findOne({ where: { id: submitted.user_id } });
        if (!user || user.status === UserStatus.DISABLED) {
          throw this.invalidRefreshToken();
        }
        return this.rotateRefreshToken(refreshRepository, submitted, user);
      }

      if (submitted.replaced_by_id === null) {
        throw this.invalidRefreshToken();
      }

      const reusedAt = Date.now() - submitted.revoked_at.getTime();
      if (reusedAt > REFRESH_ROTATION_GRACE_MS) {
        await manager.query(
          `WITH RECURSIVE token_chain(id, replaced_by_id) AS (
             SELECT id, replaced_by_id FROM refresh_tokens WHERE id = $1
             UNION ALL
             SELECT refresh.id, refresh.replaced_by_id
             FROM refresh_tokens refresh
             JOIN token_chain chain ON refresh.id = chain.replaced_by_id
           )
           UPDATE refresh_tokens
           SET revoked_at = NOW()
           WHERE id IN (SELECT id FROM token_chain) AND revoked_at IS NULL`,
          [submitted.id],
        );
        return null;
      }

      const chain = await manager.query<Array<{ id: number }>>( 
        `WITH RECURSIVE token_chain(id, replaced_by_id, depth) AS (
           SELECT id, replaced_by_id, 0 FROM refresh_tokens WHERE id = $1
           UNION ALL
           SELECT refresh.id, refresh.replaced_by_id, chain.depth + 1
           FROM refresh_tokens refresh
           JOIN token_chain chain ON refresh.id = chain.replaced_by_id
           WHERE chain.depth < 100
         )
         SELECT id FROM token_chain ORDER BY depth DESC LIMIT 1`,
        [submitted.id],
      );
      const latestId = chain[0]?.id;
      if (!latestId) throw this.invalidRefreshToken();

      const lockedRows = await manager.query<Array<{
        id: number;
        user_id: number;
        expires_at: Date;
        revoked_at: Date | null;
        replaced_by_id: number | null;
      }>>(
        `SELECT id, user_id, expires_at, revoked_at, replaced_by_id
         FROM refresh_tokens
         WHERE id = $1
         FOR UPDATE`,
        [latestId],
      );
      const latest = lockedRows[0];
      if (
        !latest ||
        latest.revoked_at !== null ||
        new Date(latest.expires_at).getTime() <= Date.now()
      ) {
        throw this.invalidRefreshToken();
      }

      const transactionUserRepository = manager.getRepository(User);
      const user = typeof transactionUserRepository.findOne === 'function'
        ? await transactionUserRepository.findOne({ where: { id: latest.user_id } })
        : await this.userRepository.findOne({ where: { id: latest.user_id } });
      if (!user || user.status === UserStatus.DISABLED) {
        throw this.invalidRefreshToken();
      }

      const latestEntity = refreshRepository.create(latest);
      return this.rotateRefreshToken(refreshRepository, latestEntity, user);
    });

    if (!response) throw this.invalidRefreshToken();
    return response;
  }

  private async rotateRefreshToken(
    refreshRepository: Repository<RefreshToken>,
    oldToken: RefreshToken,
    user: User,
  ): Promise<AuthResponse> {
    const refreshToken = this.tokenService.generateRefreshToken();
    const newToken = await refreshRepository.save(
      refreshRepository.create({
        user_id: user.id,
        token_hash: this.tokenService.hashRefreshToken(refreshToken),
        expires_at: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        revoked_at: null,
        replaced_by_id: null,
      }),
    );

    oldToken.revoked_at = new Date();
    oldToken.replaced_by_id = newToken.id;
    await refreshRepository.save(oldToken);

    return this.buildAuthResponse(user, refreshToken);
  }

  async logout(
    dto: RefreshTokenRequest,
    authenticatedUserId: number,
  ): Promise<void> {
    const tokenHash = this.tokenService.hashRefreshToken(dto.refresh_token);
    const token = await this.refreshRepository.findOne({
      where: { token_hash: tokenHash },
    });

    if (token && token.user_id === authenticatedUserId && !token.revoked_at) {
      token.revoked_at = new Date();
      await this.refreshRepository.save(token);
    }
  }

  private async issueAuthForUser(user: User): Promise<AuthResponse> {
    const refreshToken = this.tokenService.generateRefreshToken();

    await this.refreshRepository.save(
      this.refreshRepository.create({
        user_id: user.id,
        token_hash: this.tokenService.hashRefreshToken(refreshToken),
        expires_at: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        revoked_at: null,
        replaced_by_id: null,
      }),
    );

    return this.buildAuthResponse(user, refreshToken);
  }

  private buildAuthResponse(user: User, refreshToken: string): AuthResponse {
    return {
      access_token: this.tokenService.signAccessToken({
        sub: user.id,
        role: user.role,
      }),
      refresh_token: refreshToken,
      token_type: 'Bearer',
      user: {
        id: String(user.id),
        role: user.role,
        first_name: user.first_name,
        last_name: user.last_name,
        phone: user.phone,
        status: user.status,
        created_at: user.created_at.toISOString(),
        updated_at: user.updated_at.toISOString(),
      },
    };
  }

  private async sendOtpSafely(phone: string, message: string): Promise<OtpSendResult> {
    try {
      return await this.smsSender.sendOtp(phone, message);
    } catch {
      return { delivery_mode: this.otpService.getPrimaryDeliveryMode() };
    }
  }

  private invalidCredentials(): UnauthorizedException {
    return new UnauthorizedException({
      code: 'UNAUTHORIZED',
      message: 'بيانات الدخول غير صحيحة',
    });
  }

  private invalidRefreshToken(): UnauthorizedException {
    return new UnauthorizedException({
      code: 'UNAUTHORIZED',
      message: 'جلسة الدخول غير صالحة',
    });
  }

  async forgotPassword(
    dto: PhoneRequest,
  ): Promise<OtpSentResponse> {
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000);
    const user = await this.userRepository.findOne({
      where: { phone: dto.phone },
    });

    if (user) {
      await this.otpRepository.delete({
        phone: dto.phone,
        purpose: OtpPurpose.PASSWORD_RESET,
        consumed_at: IsNull(),
      });

      const code = this.otpService.generateCode();
      const challenge = await this.otpRepository.save(
        this.otpRepository.create({
          purpose: OtpPurpose.PASSWORD_RESET,
          phone: dto.phone,
          user_id: user.id,
          code_hash: this.otpService.hashCode(code),
          expires_at: expiresAt,
          attempt_count: 0,
          consumed_at: null,
        }),
      );

      const delivery = await this.sendOtpSafely(dto.phone, `رمز التحقق الخاص بك: ${code}`);
      const demoCode = this.otpService.getConfiguredDemoCode();
      if (delivery.delivery_mode === 'mock'
        && this.otpService.getSmsProvider() !== 'mock'
        && demoCode) {
        challenge.code_hash = this.otpService.hashCode(demoCode);
        await this.otpRepository.save(challenge);
      }
      return {
        phone: dto.phone,
        expires_at: expiresAt.toISOString(),
        delivery_mode: delivery.delivery_mode,
      };
    }

    return {
      phone: dto.phone,
      expires_at: expiresAt.toISOString(),
      delivery_mode: this.otpService.getPrimaryDeliveryMode(),
    };
  }

  async verifyPasswordResetOtp(
    dto: OtpVerifyRequest,
  ): Promise<{ reset_token: string }> {
    const challenge = await this.otpRepository.findOne({
      where: {
        phone: dto.phone,
        purpose: OtpPurpose.PASSWORD_RESET,
        consumed_at: IsNull(),
      },
      order: { created_at: 'DESC' },
    });

    if (!challenge || challenge.expires_at <= new Date()) {
      throw this.invalidOtp();
    }

    if (challenge.attempt_count >= 5) {
      throw this.invalidOtp();
    }

    if (!this.otpService.verifyCode(dto.code, challenge.code_hash)) {
      await this.dataSource.query(
        `UPDATE otp_challenges
         SET attempt_count = attempt_count + 1
         WHERE id = $1 AND consumed_at IS NULL AND attempt_count < 5
         RETURNING attempt_count`,
        [challenge.id],
      );
      throw this.invalidOtp();
    }

    const resetToken = this.tokenService.generateResetToken();

    await this.dataSource.transaction(async (manager) => {
      const otpRepository = manager.getRepository(OtpChallenge);

      const consumed = await manager.query(
        `UPDATE otp_challenges
         SET consumed_at = NOW()
         WHERE id = $1 AND consumed_at IS NULL AND attempt_count < 5
         RETURNING id`,
        [challenge.id],
      );
      if (!consumed?.length) throw this.invalidOtp();

      // Reuse OtpChallenge without a new table: this row stores only the SHA-256 reset-token hash,
      // expires in 10 minutes, and becomes used when consumed_at is set.
      await otpRepository.save(
        otpRepository.create({
          purpose: OtpPurpose.PASSWORD_RESET,
          phone: challenge.phone,
          user_id: challenge.user_id,
          code_hash: this.tokenService.hashRefreshToken(resetToken),
          expires_at: new Date(Date.now() + 10 * 60 * 1000),
          attempt_count: 0,
          consumed_at: null,
        }),
      );
    });

    return { reset_token: resetToken };
  }

  async resetPassword(dto: ResetPasswordRequest): Promise<void> {
    if (dto.password !== dto.confirm_password) {
      throw new BadRequestException({
        code: 'BAD_REQUEST',
        message: 'كلمة المرور غير متطابقة',
      });
    }

    const resetTokenHash = this.tokenService.hashRefreshToken(dto.reset_token);
    const resetChallenge = await this.otpRepository.findOne({
      where: {
        purpose: OtpPurpose.PASSWORD_RESET,
        code_hash: resetTokenHash,
        consumed_at: IsNull(),
      },
    });

    if (
      !resetChallenge ||
      resetChallenge.expires_at <= new Date() ||
      !resetChallenge.user_id
    ) {
      throw new BadRequestException({
        code: 'BAD_REQUEST',
        message: 'رمز إعادة تعيين كلمة المرور غير صالح',
      });
    }

    const passwordHash = await this.passwordService.hash(dto.password);

    await this.dataSource.transaction(async (manager) => {
      const userRepository = manager.getRepository(User);
      const refreshRepository = manager.getRepository(RefreshToken);
      const otpRepository = manager.getRepository(OtpChallenge);

      const user = await userRepository.findOne({
        where: { id: resetChallenge.user_id as number },
      });
      if (!user) {
        throw new BadRequestException({
          code: 'BAD_REQUEST',
          message: 'رمز إعادة تعيين كلمة المرور غير صالح',
        });
      }

      user.password_hash = passwordHash;
      await userRepository.save(user);

      resetChallenge.consumed_at = new Date();
      await otpRepository.save(resetChallenge);

      await refreshRepository.update(
        { user_id: user.id },
        { revoked_at: new Date() },
      );
    });
  }

  private invalidOtp(): BadRequestException {
    return new BadRequestException({
      code: 'INVALID_OTP',
      message: 'رمز التحقق غير صالح',
    });
  }
}
