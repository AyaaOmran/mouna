import { ConfigService } from '@nestjs/config';
import { describe, expect, it } from 'vitest';
import { ConfiguredVoicePageUrl } from './voice-page-url.js';

describe('ConfiguredVoicePageUrl', () => {
  it('uses the configured origin and approved voice path', () => {
    const urls = new ConfiguredVoicePageUrl(new ConfigService({ PUBLIC_WEB_ORIGIN: 'https://example.test:8443/' }));
    expect(urls.forUuid('12345678-1234-4234-8234-123456789abc')).toBe('https://example.test:8443/voice/12345678-1234-4234-8234-123456789abc');
  });

  it('rejects missing or invalid origins on startup', () => {
    for (const value of ['', 'not-a-url', 'file:///tmp', 'https://user:pass@example.test', 'https://example.test/path', 'https://example.test/?token=x']) {
      expect(() => new ConfiguredVoicePageUrl(new ConfigService({ PUBLIC_WEB_ORIGIN: value }))).toThrow('PUBLIC_WEB_ORIGIN');
    }
  });
});
