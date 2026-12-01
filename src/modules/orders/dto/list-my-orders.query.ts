import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';
import {
  ORDER_LIST_STATUS_GROUPS,
  type OrderListStatusGroup,
} from '../order-status-group.js';

export class ListMyOrdersQuery {
  @IsOptional()
  @IsIn(ORDER_LIST_STATUS_GROUPS)
  status_group: OrderListStatusGroup = 'all';

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 20;
}