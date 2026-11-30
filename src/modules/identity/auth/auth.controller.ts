import { Body, Controller, HttpCode, HttpStatus, Post, Req, UseGuards } from '@nestjs/common';
import { AuthService } from './auth.service.js';
import { AuthResponse } from './dto/auth-response.dto.js';
import { OtpVerifyRequest } from './dto/otp-verify-request.dto.js';
import { RegisterRequest } from './dto/register-request.dto.js';
import { LoginRequest } from './dto/login-request.dto.js';
import { RefreshTokenRequest } from './dto/refresh-token-request.dto.js';
import { PhoneRequest } from './dto/phone-request.dto.js';
import { ResetPasswordRequest } from './dto/reset-password-request.dto.js';
import { Public } from '../../../common/decorators/public.decorator.js';
import { Throttle } from '@nestjs/throttler';
import { AppThrottlerGuard } from '../../../common/throttler.guard.js';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @UseGuards(AppThrottlerGuard)
  @Throttle({ auth: { limit: 5, ttl: 600_000, blockDuration: 600_000 } })
  @Post('register')
  @HttpCode(HttpStatus.ACCEPTED)
  async register(@Body() dto: RegisterRequest): Promise<{ phone: string; expires_at: string }> {
    return this.authService.register(dto);
  }

  @Public()
  @UseGuards(AppThrottlerGuard)
  @Throttle({ auth: { limit: 5, ttl: 600_000, blockDuration: 600_000 } })
  @Post('register/verify-otp')
  @HttpCode(HttpStatus.CREATED)
  async verifyRegistrationOtp(@Body() dto: OtpVerifyRequest): Promise<AuthResponse> {
    return this.authService.verifyRegistrationOtp(dto);
  }

  @Public()
  @UseGuards(AppThrottlerGuard)
  @Throttle({ auth: { limit: 5, ttl: 600_000, blockDuration: 600_000 } })
  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(@Body() dto: LoginRequest): Promise<AuthResponse> {
    return this.authService.login(dto);
  }

  @Public()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  async refresh(@Body() dto: RefreshTokenRequest): Promise<AuthResponse> {
    return this.authService.refresh(dto);
  }

  @Public()
  @UseGuards(AppThrottlerGuard)
  @Throttle({ auth: { limit: 5, ttl: 600_000, blockDuration: 600_000 } })
  @Post('password/forgot')
  @HttpCode(HttpStatus.ACCEPTED)
  async forgotPassword(@Body() dto: PhoneRequest): Promise<{ phone: string; expires_at: string }> {
    return this.authService.forgotPassword(dto);
  }

  @Public()
  @UseGuards(AppThrottlerGuard)
  @Throttle({ auth: { limit: 5, ttl: 600_000, blockDuration: 600_000 } })
  @Post('password/verify-otp')
  @HttpCode(HttpStatus.OK)
  async verifyPasswordResetOtp(@Body() dto: OtpVerifyRequest): Promise<{ reset_token: string }> {
    return this.authService.verifyPasswordResetOtp(dto);
  }

  @Public()
  @Post('password/reset')
  @HttpCode(HttpStatus.NO_CONTENT)
  async resetPassword(@Body() dto: ResetPasswordRequest): Promise<void> {
    await this.authService.resetPassword(dto);
  }

  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  async logout(
    @Body() dto: RefreshTokenRequest,
    @Req() request: { user: { id: number } },
  ): Promise<void> {
    await this.authService.logout(dto, request.user.id);
  }
}
