import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, IsNull, Repository } from 'typeorm';
import { OtpChallenge, OtpPurpose } from '../entities/otp-challenge.entity.js';
import { RefreshToken } from '../entities/refresh-token.entity.js';
import { User, UserRole, UserStatus } from '../entities/user.entity.js';
import { AuthResponse } from './dto/auth-response.dto.js';
import { OtpVerifyRequest } from './dto/otp-verify-request.dto.js';
import { RegisterRequest } from './dto/register-request.dto.js';
import { OtpService } from './otp.service.js';
import { PasswordService } from './password.service.js';
import { SMS_SENDER } from './sms-sender.provider.js';
import type { SmsSender } from './sms-sender.js';
import { TokenService } from './token.service.js';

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

  async register(dto: RegisterRequest): Promise<{ phone: string; expires_at: string }> {
    if (dto.password !== dto.confirm_password) {
      throw new BadRequestException({
        code: 'PASSWORD_MISMATCH',
        message: 'كلمة المرور غير متطابقة',
      });
    }

    const existingUser = await this.userRepository.findOne({ where: { phone: dto.phone } });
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

    await this.otpRepository.save(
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

    await this.smsSender.send(dto.phone, `رمز التحقق الخاص بك: ${code}`);

    return { phone: dto.phone, expires_at: expiresAt.toISOString() };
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
      challenge.attempt_count += 1;
      await this.otpRepository.save(challenge);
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

      challenge.consumed_at = new Date();
      challenge.user_id = user.id;
      await otpRepository.save(challenge);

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

  private invalidOtp(): BadRequestException {
    return new BadRequestException({
      code: 'INVALID_OTP',
      message: 'رمز التحقق غير صالح',
    });
  }
}
