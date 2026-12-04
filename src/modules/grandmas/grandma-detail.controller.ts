import { Controller, Get, Inject, NotFoundException, Param } from '@nestjs/common';
import { ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, Max, Min } from 'class-validator';
import type { Grandma } from './entities/grandma.entity.js';
import type { VoiceMessage } from './entities/voice-message.entity.js';
import { GrandmasService } from './grandmas.service.js';
import { VoicePageUrl } from './voice-page-url.js';
import { GrandmaDetailResponse, PublicVoiceResponse } from './grandmas.responses.js';
import { Public } from '../../common/decorators/public.decorator.js';

class GrandmaIdParam { @Type(() => Number) @IsInt() @Min(1) @Max(2147483647) grandmaId!: number; }

@ApiTags('Catalog')
@Public()
@Controller()
export class GrandmaDetailController {
  constructor(private readonly grandmas: GrandmasService, @Inject(VoicePageUrl) private readonly urls: VoicePageUrl) {}

  @Get('grandmas/:grandmaId')
  @ApiOperation({ operationId: 'getGrandma' })
  @ApiOkResponse({ type: GrandmaDetailResponse })
  @ApiNotFoundResponse()
  async detail(@Param() params: GrandmaIdParam) {
    const grandma = await this.grandmas.get(params.grandmaId);
    if (grandma.status === 'pending') throw new NotFoundException({ code: 'NOT_FOUND', message: 'العنصر غير موجود' });
    const [recipes, voices] = await Promise.all([
      this.grandmas.listRecipes(grandma.id),
      this.grandmas.listVoices(grandma.id),
    ]);
    const { id, name, image_url, story, bio, status, is_grandma_of_month } = grandma;
    return {
      id: String(id), name, image_url, story, bio, status, is_grandma_of_month,
      recipes: recipes.map(({ id: recipeId, grandma_id, title, content, created_at, updated_at }) => ({
        id: String(recipeId),
        grandma_id: String(grandma_id),
        title,
        content,
        created_at,
        updated_at,
      })),
      voice_messages: voices.filter((voice) => voice.status === 'active').map((voice) => this.voiceResponse(voice, grandma)),
    };
  }

  @Get('voice-messages/:voiceMessageUuid')
  @ApiOperation({ operationId: 'getVoiceMessageByUuid' })
  @ApiOkResponse({ type: PublicVoiceResponse })
  @ApiNotFoundResponse()
  async voice(@Param('voiceMessageUuid') uuid: string) {
    const voice = await this.grandmas.getActiveVoice(uuid);
    return this.voiceResponse(voice, voice.grandma);
  }

  private voiceResponse(voice: VoiceMessage, grandma: Grandma) {
    return {
      uuid: voice.uuid,
      audio_url: voice.audio_url,
      public_url: this.urls.forUuid(voice.uuid),
      title: voice.title,
      grandma: { id: String(grandma.id), name: grandma.name },
    };
  }
}
