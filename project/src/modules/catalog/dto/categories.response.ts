import { ApiProperty } from '@nestjs/swagger';

export class CategoryResponse {
  @ApiProperty({ type: String })
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ enum: ['active', 'hidden'] })
  status!: 'active' | 'hidden';

  @ApiProperty({ format: 'date-time' })
  created_at!: Date;

  @ApiProperty({ format: 'date-time' })
  updated_at!: Date;
}
