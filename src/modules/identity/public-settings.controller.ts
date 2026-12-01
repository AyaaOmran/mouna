import { Controller, Get } from '@nestjs/common';
import { Public } from '../../common/decorators/index.js';
import { PublicSettingsService } from './public-settings.service.js';

@Controller('settings')
export class PublicSettingsController {
  constructor(private readonly settings: PublicSettingsService) {}

  @Public()
  @Get('public')
  getPublicSettings(): Promise<{ platform_name: string; currency: string }> {
    return this.settings.getPublicSettings();
  }
}
