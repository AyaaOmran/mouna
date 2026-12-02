import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfigModule } from '@nestjs/config';
import { Grandma } from './entities/grandma.entity.js';
import { Recipe } from './entities/recipe.entity.js';
import { VoiceMessage } from './entities/voice-message.entity.js';
import { GrandmasService } from './grandmas.service.js';
import { GrandmasController } from './grandmas.controller.js';
import { GrandmaDetailController } from './grandma-detail.controller.js';
import { ConfiguredVoicePageUrl, VoicePageUrl } from './voice-page-url.js';
import { StorageModule } from '../../common/storage/storage.module.js';
import { ActivityLogModule } from '../identity/activity-log.module.js';
import { ActivityLogService, adminActor } from '../identity/activity-log.service.js';
import { AdminGrandmasController, GrandmaActivityWriter } from './admin-grandmas.controller.js';
import { AdminVoicesController } from './admin-voices.controller.js';
import { AdminAudioController } from './admin-audio.controller.js';

@Module({
  imports: [ConfigModule, StorageModule, ActivityLogModule, TypeOrmModule.forFeature([Grandma, Recipe, VoiceMessage])],
  controllers: [GrandmasController, GrandmaDetailController, AdminGrandmasController, AdminVoicesController, AdminAudioController],
  providers: [GrandmasService, { provide: VoicePageUrl, useClass: ConfiguredVoicePageUrl }, {
    provide: GrandmaActivityWriter,
    inject: [ActivityLogService],
    useFactory: (activity: ActivityLogService): GrandmaActivityWriter => ({
      record: (manager, request, entity, action) =>
        activity.record(manager, adminActor(request).id, action, action.split('.')[0], entity.id),
    }),
  }],
  exports: [GrandmasService, VoicePageUrl],
})
export class GrandmasModule {}
