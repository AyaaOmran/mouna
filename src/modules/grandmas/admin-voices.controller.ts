import { RequirePermission } from '../../common/decorators/require-permission.decorator.js';
import { Body, Controller, Get, Inject, Param, Post, Put, Req, StreamableFile } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiExtension, ApiForbiddenResponse, ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiProduces, ApiProperty, ApiPropertyOptional, ApiTags, ApiUnauthorizedResponse, ApiUnprocessableEntityResponse } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, IsUrl, Max, MaxLength, Min } from 'class-validator';
import type { Request } from 'express';
import QRCode from 'qrcode';
import type { VoiceMessage } from './entities/voice-message.entity.js';
import { GrandmaActivityWriter } from './admin-grandmas.controller.js';
import { GrandmasService } from './grandmas.service.js';
import { VoicePageUrl } from './voice-page-url.js';
import { VoiceResponse } from './grandmas.responses.js';

class GrandmaIdParam { @Type(() => Number) @IsInt() @Min(1) @Max(2147483647) grandmaId!: number; }
class VoiceIdParam { @Type(() => Number) @IsInt() @Min(1) @Max(2147483647) voiceMessageId!: number; }
class VoiceInputDto {
  @ApiProperty({ format: 'uri' }) @Transform(({ obj, key }) => (obj as Record<string, unknown>)[key]) @IsUrl({ require_tld: false, require_protocol: true }) audio_url!: string;
  @ApiProperty({ enum: ['active', 'inactive'] }) @IsIn(['active', 'inactive']) status!: VoiceMessage['status'];
  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 200 }) @Transform(({ obj, key }) => (obj as Record<string, unknown>)[key]) @IsOptional() @IsString() @MaxLength(200) title?: string | null;
}

@ApiTags('Admin - Grandmas')
@ApiBearerAuth()
@ApiUnauthorizedResponse()
@ApiForbiddenResponse()
@Controller('admin')
export class AdminVoicesController {
  constructor(private readonly grandmas: GrandmasService, @Inject(GrandmaActivityWriter) private readonly activity: GrandmaActivityWriter, @Inject(VoicePageUrl) private readonly urls: VoicePageUrl) {}

  @Get('grandmas/:grandmaId/voice-messages') @ApiOperation({ operationId: 'adminListVoiceMessages' }) @RequirePermission('grandmas.view') @ApiExtension('x-required-permission', 'grandmas.view') @ApiOkResponse({ type: VoiceResponse, isArray: true }) @ApiNotFoundResponse()
  async list(@Param() params: GrandmaIdParam) { return (await this.grandmas.listVoices(params.grandmaId)).map((voice) => this.response(voice)); }

  @Post('grandmas/:grandmaId/voice-messages') @ApiOperation({ operationId: 'adminCreateVoiceMessage' }) @RequirePermission('grandmas.create_edit') @ApiExtension('x-required-permission', 'grandmas.create_edit') @ApiCreatedResponse({ type: VoiceResponse }) @ApiNotFoundResponse() @ApiUnprocessableEntityResponse()
  async create(@Param() params: GrandmaIdParam, @Body() input: VoiceInputDto, @Req() request: Request) {
    return this.response(await this.grandmas.createVoice(params.grandmaId, input, (manager, entity) => this.activity.record(manager, request, entity, 'voice_message.create')));
  }

  @Put('voice-messages/:voiceMessageId') @ApiOperation({ operationId: 'adminUpdateVoiceMessage' }) @RequirePermission('grandmas.create_edit') @ApiExtension('x-required-permission', 'grandmas.create_edit') @ApiOkResponse({ type: VoiceResponse }) @ApiNotFoundResponse() @ApiUnprocessableEntityResponse()
  async update(@Param() params: VoiceIdParam, @Body() input: VoiceInputDto, @Req() request: Request) {
    return this.response(await this.grandmas.updateVoice(params.voiceMessageId, input, (manager, entity) => this.activity.record(manager, request, entity, 'voice_message.update')));
  }

  @Get('voice-messages/:voiceMessageId/qr') @ApiOperation({ operationId: 'adminDownloadVoiceMessageQr' }) @RequirePermission('grandmas.view') @ApiExtension('x-required-permission', 'grandmas.view') @ApiProduces('image/png') @ApiOkResponse({ description: 'Printable PNG QR image.', schema: { type: 'string', format: 'binary' } }) @ApiNotFoundResponse()
  async qr(@Param() params: VoiceIdParam): Promise<StreamableFile> {
    const voice = await this.grandmas.getVoice(params.voiceMessageId);
    const png = await QRCode.toBuffer(this.urls.forUuid(voice.uuid), { type: 'png' });
    return new StreamableFile(png, { type: 'image/png', disposition: `attachment; filename="voice-${voice.id}.png"` });
  }

  private response(voice: VoiceMessage) {
    const { id, uuid, grandma_id, audio_url, title, status, created_at, updated_at } = voice;
    return {
      id: String(id),
      uuid,
      grandma_id: String(grandma_id),
      audio_url,
      title,
      status,
      created_at,
      updated_at,
      public_url: this.urls.forUuid(uuid),
    };
  }
}
