import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, IsNull, QueryFailedError, Repository } from 'typeorm';
import { SMS_SENDER } from '../auth/sms-sender.provider.js';
import type { SmsSender } from '../auth/sms-sender.js';
import { OtpService } from '../auth/otp.service.js';
import { PasswordService } from '../auth/password.service.js';
import type { OtpVerifyRequest } from '../auth/dto/otp-verify-request.dto.js';
import type { PhoneRequest } from '../auth/dto/phone-request.dto.js';
import { OtpChallenge, OtpPurpose } from '../entities/otp-challenge.entity.js';
import { RefreshToken } from '../entities/refresh-token.entity.js';
import { User, UserRole } from '../entities/user.entity.js';
import { UserPermission } from '../entities/user-permission.entity.js';
import type { UpdateProfileDto } from './update-profile.dto.js';
import type { ChangePasswordDto } from './change-password.dto.js';
import type { OtpSentResponse } from '../auth/dto/auth-response.dto.js';

export interface UserResponseDto {
  id: string;
  role: UserRole;
  first_name: string;
  last_name: string;
  phone: string;
  status: string;
  created_at: string;
  updated_at: string;
}

export interface MyProfileResponseDto extends UserResponseDto {
  permissions?: string[];
}

@Injectable()
export class AccountService {
  constructor(
    @InjectRepository(User)
    private readonly users: Repository<User>,
    @InjectRepository(OtpChallenge)
    private readonly challenges: Repository<OtpChallenge>,
    @InjectRepository(RefreshToken)
    private readonly refreshTokens: Repository<RefreshToken>,
    @InjectRepository(UserPermission)
    private readonly userPermissions: Repository<UserPermission>,
    private readonly passwordService: PasswordService,
    private readonly otpService: OtpService,
    @Inject(SMS_SENDER)
    private readonly smsSender: SmsSender,
    private readonly dataSource: DataSource,
  ) {}

  async getProfile(userId: number): Promise<MyProfileResponseDto> {
    const user = await this.users.findOne({ where: { id: userId } });
    if (!user) throw new UnauthorizedException({ code: 'UNAUTHORIZED', message: 'تسجيل الدخول مطلوب' });

    const response = this.mapUser(user);
    if (user.role === UserRole.ADMIN) {
      const assignments = await this.userPermissions.find({
        where: { user_id: userId },
        relations: { permission: true },
      });
      return {
        ...response,
        permissions: assignments
          .map((assignment) => assignment.permission?.key)
          .filter((key): key is string => Boolean(key))
          .sort((a, b) => a.localeCompare(b)),
      };
    }
    return response;
  }

  async updateProfile(userId: number, dto: UpdateProfileDto): Promise<UserResponseDto> {
    const user = await this.users.findOne({ where: { id: userId } });
    if (!user) throw new UnauthorizedException({ code: 'UNAUTHORIZED', message: 'تسجيل الدخول مطلوب' });
    user.first_name = dto.first_name;
    user.last_name = dto.last_name;
    return this.mapUser(await this.users.save(user));
  }

  async requestPhoneChange(userId: number, dto: PhoneRequest): Promise<OtpSentResponse> {
    const user = await this.users.findOne({ where: { id: userId } });
    if (!user) throw new UnauthorizedException({ code: 'UNAUTHORIZED', message: 'تسجيل الدخول مطلوب' });
    if (dto.phone === user.phone) {
      throw new ConflictException({ code: 'CONFLICT', message: 'رقم الهاتف الجديد مطابق للرقم الحالي' });
    }

    const owner = await this.users.findOne({ where: { phone: dto.phone } });
    if (owner && owner.id !== userId) {
      throw new ConflictException({ code: 'CONFLICT', message: 'رقم الهاتف مستخدم بالفعل' });
    }

    const code = this.otpService.generateCode();
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000);

    const challenge = await this.dataSource.transaction(async (manager) => {
      const repository = manager.getRepository(OtpChallenge);
      await repository.delete({
        user_id: userId,
        purpose: OtpPurpose.PHONE_CHANGE,
        consumed_at: IsNull(),
      });
      return repository.save(repository.create({
        purpose: OtpPurpose.PHONE_CHANGE,
        phone: user.phone,
        new_phone: dto.phone,
        user_id: userId,
        code_hash: this.otpService.hashCode(code),
        expires_at: expiresAt,
        attempt_count: 0,
        consumed_at: null,
      }));
    });

    let deliveryMode = this.otpService.getPrimaryDeliveryMode();
    try {
      const delivery = await this.smsSender.sendOtp(dto.phone, `رمز التحقق الخاص بك: ${code}`);
      deliveryMode = delivery.delivery_mode;
      const demoCode = this.otpService.getConfiguredDemoCode();
      if (delivery.delivery_mode === 'mock'
        && this.otpService.getSmsProvider() !== 'mock'
        && demoCode) {
        challenge.code_hash = this.otpService.hashCode(demoCode);
        await this.challenges.save(challenge);
      }
    } catch {
      // SMS delivery is isolated from the OTP HTTP contract.
    }

    return {
      phone: dto.phone,
      expires_at: expiresAt.toISOString(),
      delivery_mode: deliveryMode,
    };
  }

  async verifyPhoneChange(userId: number, dto: OtpVerifyRequest): Promise<UserResponseDto> {
    try {
      const challenge = await this.challenges.findOne({
        where: {
          user_id: userId,
          purpose: OtpPurpose.PHONE_CHANGE,
          new_phone: dto.phone,
          consumed_at: IsNull(),
        },
        order: { created_at: 'DESC' },
      });

      if (!challenge || challenge.expires_at <= new Date() || challenge.attempt_count >= 5) {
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

      return await this.dataSource.transaction(async (manager) => {
        const userRepository = manager.getRepository(User);

        const consumed = await manager.query(
          `UPDATE otp_challenges
           SET consumed_at = NOW()
           WHERE id = $1 AND consumed_at IS NULL AND attempt_count < 5
           RETURNING id`,
          [challenge.id],
        );
        if (!consumed?.length) throw this.invalidOtp();

        const user = await userRepository.findOne({
          where: { id: userId },
          lock: { mode: 'pessimistic_write' },
        });
        if (!user) throw new UnauthorizedException({ code: 'UNAUTHORIZED', message: 'تسجيل الدخول مطلوب' });

        const duplicate = await userRepository.findOne({ where: { phone: dto.phone } });
        if (duplicate && duplicate.id !== userId) {
          throw new ConflictException({ code: 'CONFLICT', message: 'رقم الهاتف مستخدم بالفعل' });
        }

        user.phone = dto.phone;
        const saved = await userRepository.save(user);
        return this.mapUser(saved);
      });
    } catch (error) {
      if (error instanceof QueryFailedError && (error as QueryFailedError & { driverError?: { code?: string } }).driverError?.code === '23505') {
        throw new ConflictException({ code: 'CONFLICT', message: 'رقم الهاتف مستخدم بالفعل' });
      }
      throw error;
    }
  }

  async changePassword(userId: number, dto: ChangePasswordDto): Promise<void> {
    if (dto.password !== dto.confirm_password) {
      throw new BadRequestException({ code: 'PASSWORD_MISMATCH', message: 'كلمة المرور الجديدة غير متطابقة' });
    }

    const user = await this.users.findOne({ where: { id: userId } });
    if (!user) throw new UnauthorizedException({ code: 'UNAUTHORIZED', message: 'تسجيل الدخول مطلوب' });

    const matches = await this.passwordService.verify(user.password_hash, dto.current_password);
    if (!matches) {
      throw new BadRequestException({ code: 'BAD_REQUEST', message: 'كلمة المرور الحالية غير صحيحة' });
    }

    const passwordHash = await this.passwordService.hash(dto.password);
    await this.dataSource.transaction(async (manager) => {
      const userRepository = manager.getRepository(User);
      const refreshRepository = manager.getRepository(RefreshToken);
      const lockedUser = await userRepository.findOne({
        where: { id: userId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!lockedUser) throw new UnauthorizedException({ code: 'UNAUTHORIZED', message: 'تسجيل الدخول مطلوب' });
      lockedUser.password_hash = passwordHash;
      await userRepository.save(lockedUser);
      await refreshRepository.update({ user_id: userId }, { revoked_at: new Date() });
    });
  }

  private invalidOtp(): BadRequestException {
    return new BadRequestException({
      code: 'INVALID_OTP',
      message: 'رمز التحقق غير صالح',
    });
  }

  private mapUser(user: User): UserResponseDto {
    return {
      id: String(user.id),
      role: user.role,
      first_name: user.first_name,
      last_name: user.last_name,
      phone: user.phone,
      status: user.status,
      created_at: user.created_at.toISOString(),
      updated_at: user.updated_at.toISOString(),
    };
  }
}
