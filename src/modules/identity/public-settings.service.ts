import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { SystemSetting } from './entities/system-setting.entity.js';

@Injectable()
export class PublicSettingsService {
  constructor(
    @InjectRepository(SystemSetting)
    private readonly settings: Repository<SystemSetting>,
  ) {}

  async getPublicSettings(): Promise<{ platform_name: string; currency: string }> {
    const settings = await this.settings.findOneBy({ id: 1 });
    if (!settings) {
      throw new InternalServerErrorException('إعدادات المنصة غير متوفرة');
    }
    return { platform_name: settings.platform_name, currency: settings.currency };
  }
}
