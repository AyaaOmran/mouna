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

@Module({
  imports: [ConfigModule, TypeOrmModule.forFeature([Grandma, Recipe, VoiceMessage])],
  controllers: [GrandmasController, GrandmaDetailController],
  providers: [GrandmasService, { provide: VoicePageUrl, useClass: ConfiguredVoicePageUrl }],
  exports: [GrandmasService],
})
export class GrandmasModule {}
