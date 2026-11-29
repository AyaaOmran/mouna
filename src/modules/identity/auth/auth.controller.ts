import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { AuthService } from './auth.service.js';
import { AuthResponse } from './dto/auth-response.dto.js';
import { OtpVerifyRequest } from './dto/otp-verify-request.dto.js';
import { RegisterRequest } from './dto/register-request.dto.js';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('register')
  @HttpCode(HttpStatus.ACCEPTED)
  async register(@Body() dto: RegisterRequest): Promise<{ phone: string; expires_at: string }> {
    return this.authService.register(dto);
  }

  @Post('register/verify-otp')
  @HttpCode(HttpStatus.CREATED)
  async verifyRegistrationOtp(@Body() dto: OtpVerifyRequest): Promise<AuthResponse> {
    return this.authService.verifyRegistrationOtp(dto);
  }
}
