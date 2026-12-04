import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Notification } from '../identity/entities/notification.entity.js';
import { PostgresRealtimeListener } from '../realtime/postgres-realtime.listener.js';
import { RealtimeModule } from '../realtime/realtime.module.js';
import { NotificationsController } from './notifications.controller.js';
import { NotificationsSocket } from './notifications.socket.js';
import { NotificationsService } from './notifications.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([Notification]), RealtimeModule],
  controllers: [NotificationsController],
  providers: [NotificationsService, NotificationsSocket, PostgresRealtimeListener],
  exports: [NotificationsService],
})
export class NotificationsModule {}
