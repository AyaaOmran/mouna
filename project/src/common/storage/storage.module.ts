import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ConfiguredMediaStorage, MediaStorage } from './media-storage.js';

@Module({
  imports: [ConfigModule],
  providers: [{ provide: MediaStorage, useClass: ConfiguredMediaStorage }],
  exports: [MediaStorage],
})
export class StorageModule {}
