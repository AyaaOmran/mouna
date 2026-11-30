import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class GrandmaResponse {
  @ApiProperty() id!: number;
  @ApiProperty() name!: string;
  @ApiPropertyOptional({ type: String, nullable: true, format: 'uri' }) image_url?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) story?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) bio?: string | null;
  @ApiProperty({ enum: ['pending', 'active', 'unavailable'] }) status!: string;
  @ApiProperty() is_grandma_of_month!: boolean;
  @ApiPropertyOptional({ nullable: true, readOnly: true, type: Number }) avg_rating?: number | null;
}

export class GrandmaAdminResponse extends GrandmaResponse {
  @ApiPropertyOptional({ type: String, nullable: true }) admin_phone?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) order_hours_from?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) order_hours_to?: string | null;
  @ApiPropertyOptional({ readOnly: true }) products_count?: number;
  @ApiPropertyOptional({ format: 'date-time' }) created_at?: Date;
  @ApiPropertyOptional({ format: 'date-time' }) updated_at?: Date;
}

export class RecipeResponse {
  @ApiProperty() id!: number;
  @ApiProperty() grandma_id!: number;
  @ApiProperty() title!: string;
  @ApiPropertyOptional({ type: String, nullable: true }) content?: string | null;
  @ApiPropertyOptional({ format: 'date-time' }) created_at?: Date;
  @ApiPropertyOptional({ format: 'date-time' }) updated_at?: Date;
}

class GrandmaRefResponse {
  @ApiProperty() id!: number;
  @ApiProperty() name!: string;
}

export class PublicVoiceResponse {
  @ApiProperty({ format: 'uuid' }) uuid!: string;
  @ApiProperty({ format: 'uri' }) audio_url!: string;
  @ApiProperty({ format: 'uri', readOnly: true }) public_url!: string;
  @ApiPropertyOptional({ type: String, nullable: true }) title?: string | null;
  @ApiProperty({ type: GrandmaRefResponse }) grandma!: GrandmaRefResponse;
}

export class VoiceResponse {
  @ApiProperty() id!: number;
  @ApiProperty({ format: 'uuid', readOnly: true }) uuid!: string;
  @ApiProperty() grandma_id!: number;
  @ApiProperty({ format: 'uri' }) audio_url!: string;
  @ApiProperty({ format: 'uri', readOnly: true }) public_url!: string;
  @ApiPropertyOptional({ type: String, nullable: true }) title?: string | null;
  @ApiProperty({ enum: ['active', 'inactive'] }) status!: string;
  @ApiPropertyOptional({ format: 'date-time' }) created_at?: Date;
  @ApiPropertyOptional({ format: 'date-time' }) updated_at?: Date;
}

export class GrandmaDetailResponse extends GrandmaResponse {
  @ApiProperty({ type: [RecipeResponse] }) recipes!: RecipeResponse[];
  @ApiProperty({ type: [PublicVoiceResponse] }) voice_messages!: PublicVoiceResponse[];
}

export class PageMetaResponse {
  @ApiProperty() page!: number;
  @ApiProperty() limit!: number;
  @ApiProperty() total!: number;
  @ApiProperty() total_pages!: number;
}

export class GrandmaAdminPageResponse {
  @ApiProperty({ type: [GrandmaAdminResponse] }) data!: GrandmaAdminResponse[];
  @ApiProperty({ type: PageMetaResponse }) meta!: PageMetaResponse;
}
