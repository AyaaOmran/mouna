import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export abstract class VoicePageUrl {
  abstract forUuid(uuid: string): string;
}

@Injectable()
export class ConfiguredVoicePageUrl extends VoicePageUrl {
  private readonly origin: string;

  constructor(config: ConfigService) {
    super();
    const value = config.get<string>('PUBLIC_WEB_ORIGIN');
    if (!value) throw new Error('PUBLIC_WEB_ORIGIN is required');
    let url: URL;
    try { url = new URL(value); } catch { throw new Error('PUBLIC_WEB_ORIGIN must be an HTTP(S) origin'); }
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
      throw new Error('PUBLIC_WEB_ORIGIN must be an HTTP(S) origin');
    }
    this.origin = url.origin;
  }

  forUuid(uuid: string): string {
    return new URL(`/voice/${encodeURIComponent(uuid)}`, this.origin).toString();
  }
}
