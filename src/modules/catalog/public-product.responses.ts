import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

class PublicGrandmaRef {
  @ApiProperty({ type: String }) id!: string;
  @ApiProperty() name!: string;
}

class PublicCategory {
  @ApiProperty({ type: String }) id!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ enum: ['active', 'hidden'] }) status!: string;
  @ApiPropertyOptional({ format: 'date-time' }) created_at?: Date;
  @ApiPropertyOptional({ format: 'date-time' }) updated_at?: Date;
}

class PublicSeason {
  @ApiProperty({ type: String }) id!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ format: 'date' }) start_date!: string;
  @ApiProperty({ format: 'date' }) end_date!: string;
  @ApiProperty({ enum: ['upcoming', 'active', 'ended'] }) status!: string;
  @ApiPropertyOptional({ format: 'date-time' }) created_at?: Date;
  @ApiPropertyOptional({ format: 'date-time' }) updated_at?: Date;
}

class PublicVoice {
  @ApiProperty({ format: 'uuid' }) uuid!: string;
  @ApiProperty({ format: 'uri' }) audio_url!: string;
  @ApiProperty({ format: 'uri' }) public_url!: string;
  @ApiPropertyOptional({ nullable: true }) title?: string | null;
  @ApiProperty({ type: PublicGrandmaRef }) grandma!: PublicGrandmaRef;
}

class PublicBoxItem {
  @ApiProperty({ type: String }) id!: string;
  @ApiPropertyOptional({ type: String, nullable: true }) product_id?: string | null;
  @ApiPropertyOptional({ nullable: true }) item_name?: string | null;
  @ApiProperty() quantity!: number;
}

class PublicBox {
  @ApiPropertyOptional({ type: String, nullable: true }) voice_message_id?: string | null;
  @ApiPropertyOptional({ type: PublicVoice, nullable: true }) voice_message?: PublicVoice | null;
  @ApiProperty({ type: [PublicBoxItem] }) items!: PublicBoxItem[];
}

class PublicProductImage {
  @ApiProperty({ type: String }) id!: string;
  @ApiProperty({ format: 'uri' }) image_url!: string;
}

class PublicProductChannels {
  @ApiProperty() regular!: boolean;
  @ApiProperty() shipping!: boolean;
  @ApiProperty() event!: boolean;
}

export class PublicProductResponse {
  @ApiProperty({ type: String }) id!: string;
  @ApiProperty({ type: PublicGrandmaRef }) grandma!: PublicGrandmaRef;
  @ApiProperty({ type: PublicCategory }) category!: PublicCategory;
  @ApiPropertyOptional({ type: PublicSeason, nullable: true }) season?: PublicSeason | null;
  @ApiProperty() name!: string;
  @ApiPropertyOptional({ nullable: true }) description?: string | null;
  @ApiProperty() price!: number;
  @ApiProperty() sale_unit!: string;
  @ApiPropertyOptional({ nullable: true }) storage_method?: string | null;
  @ApiProperty({ enum: ['draft', 'active', 'hidden'] }) status!: string;
  @ApiProperty({ enum: ['ready', 'made_to_order'] }) fulfillment_type!: string;
  @ApiPropertyOptional({ nullable: true }) lead_time_days?: number | null;
  @ApiPropertyOptional({ nullable: true }) stock?: number | null;
  @ApiProperty() allow_scheduling!: boolean;
  @ApiProperty({ type: PublicProductChannels }) channels!: PublicProductChannels;
  @ApiProperty({ enum: ['available', 'made_to_order', 'unavailable'] }) availability!: string;
  @ApiPropertyOptional({ nullable: true }) rating_avg?: number | null;
  @ApiProperty({ type: [PublicProductImage] }) images!: PublicProductImage[];
  @ApiProperty() is_box!: boolean;
  @ApiPropertyOptional({ type: PublicBox, nullable: true }) box?: PublicBox | null;
  @ApiPropertyOptional({ format: 'date-time' }) created_at?: Date;
  @ApiPropertyOptional({ format: 'date-time' }) updated_at?: Date;
}

class PublicPageMeta {
  @ApiProperty() page!: number;
  @ApiProperty() limit!: number;
  @ApiProperty() total!: number;
  @ApiProperty() total_pages!: number;
}

export class PublicProductPageResponse {
  @ApiProperty({ type: [PublicProductResponse] }) data!: PublicProductResponse[];
  @ApiProperty({ type: PublicPageMeta }) meta!: PublicPageMeta;
}
