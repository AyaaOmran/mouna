import {
  Body,
  Controller,
  Get,
  HttpCode,
  Patch,
  Post,
  Put,
  Req,
} from '@nestjs/common';
import {
  ApiOkResponse,
  ApiOperation,
} from '@nestjs/swagger';
import type { Request } from 'express';
import { adminActor } from '../activity-log.service.js';
import { OtpVerifyRequest } from '../auth/dto/otp-verify-request.dto.js';
import { PhoneRequest } from '../auth/dto/phone-request.dto.js';
import { AccountService } from './account.service.js';
import { ChangePasswordDto } from './change-password.dto.js';
import { UpdateProfileDto } from './update-profile.dto.js';

@Controller('me')
export class AccountController {
  constructor(private readonly account: AccountService) {}

  @Get()
  @ApiOperation({ operationId: 'getMyProfile' })
  @ApiOkResponse()
  getProfile(@Req() request: Request) {
    return this.account.getProfile(adminActor(request).id);
  }

  @Patch()
  @ApiOperation({ operationId: 'updateMyProfile' })
  @ApiOkResponse()
  updateProfile(@Req() request: Request, @Body() dto: UpdateProfileDto) {
    return this.account.updateProfile(adminActor(request).id, dto);
  }

  @Post('phone/change-request')
  @HttpCode(202)
  @ApiOperation({ operationId: 'requestPhoneChange' })
  requestPhoneChange(@Req() request: Request, @Body() dto: PhoneRequest) {
    return this.account.requestPhoneChange(adminActor(request).id, dto);
  }

  @Post('phone/verify-otp')
  @HttpCode(200)
  @ApiOperation({ operationId: 'verifyPhoneChange' })
  verifyPhoneChange(@Req() request: Request, @Body() dto: OtpVerifyRequest) {
    return this.account.verifyPhoneChange(adminActor(request).id, dto);
  }

  @Put('password')
  @HttpCode(204)
  @ApiOperation({ operationId: 'changeMyPassword' })
  async changePassword(@Req() request: Request, @Body() dto: ChangePasswordDto): Promise<void> {
    await this.account.changePassword(adminActor(request).id, dto);
  }
}
