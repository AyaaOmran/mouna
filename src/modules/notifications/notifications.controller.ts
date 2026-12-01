import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Query,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import { adminActor } from '../identity/activity-log.service.js';
import { ListNotificationsQuery } from './dto/list-notifications.query.js';
import { UpdateNotificationDto } from './dto/update-notification.dto.js';
import { NotificationsService } from './notifications.service.js';

@Controller('me/notifications')
export class NotificationsController {
  constructor(private readonly service: NotificationsService) {}

  @Get()
  list(@Req() req: Request, @Query() query: ListNotificationsQuery) {
    return this.service.list(adminActor(req).id, query);
  }

  @Patch(':notificationId')
  markRead(
    @Req() req: Request,
    @Param('notificationId', ParseIntPipe) id: number,
    @Body() _dto: UpdateNotificationDto,
  ) {
    return this.service.markRead(adminActor(req).id, id);
  }
}
