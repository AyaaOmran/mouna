import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiProperty, ApiTags } from '@nestjs/swagger';
import { Public } from '../../common/decorators/index.js';
import { PublicSettingsService } from './public-settings.service.js';

class PublicSettingsResponse {
  @ApiProperty() platform_name!: string;
  @ApiProperty() currency!: string;
}

@ApiTags('Catalog')
@Controller('settings')
export class PublicSettingsController {
  constructor(private readonly settings: PublicSettingsService) {}

  @Public()
  @Get('public')
  @ApiOperation({ operationId: 'getPublicSettings', summary: 'Public platform settings' })
  @ApiOkResponse({ type: PublicSettingsResponse })
  getPublicSettings(): Promise<{ platform_name: string; currency: string }> {
    return this.settings.getPublicSettings();
  }
}
