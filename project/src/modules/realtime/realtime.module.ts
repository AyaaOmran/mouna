import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/identity.module.js';
import { RealtimeServer } from './realtime.server.js';

@Module({
  imports: [IdentityModule],
  providers: [RealtimeServer],
  exports: [RealtimeServer],
})
export class RealtimeModule {}
