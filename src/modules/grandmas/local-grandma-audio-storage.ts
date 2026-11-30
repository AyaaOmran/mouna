import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { GrandmaAudioStorage } from './grandma-audio-storage.js';
import { validateAudio, type AudioContentType } from './audio-validation.js';

// TODO(shared): replace this development adapter with the shared StorageModule [PENDING-G5]
export class LocalGrandmaAudioStorage extends GrandmaAudioStorage {
  private readonly baseUrl: URL;

  constructor(private readonly directory: string, publicBaseUrl: string) {
    super();
    this.baseUrl = new URL(publicBaseUrl);
    if (!['http:', 'https:'].includes(this.baseUrl.protocol) || this.baseUrl.username || this.baseUrl.password || this.baseUrl.search || this.baseUrl.hash) {
      throw new Error('Invalid media delivery base URL');
    }
    if (!this.baseUrl.pathname.endsWith('/')) this.baseUrl.pathname += '/';
  }

  async putAudio(name: string, content: Buffer, contentType: AudioContentType): Promise<string> {
    const expectedExtension = contentType === 'audio/mpeg' ? 'mp3' : 'm4a';
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(mp3|m4a)$/i.test(name) || !name.endsWith(`.${expectedExtension}`)) {
      throw new Error('Invalid audio storage name');
    }
    await validateAudio(content, contentType);
    await mkdir(this.directory, { recursive: true });
    await writeFile(join(this.directory, name), content, { flag: 'wx' });
    return new URL(name, this.baseUrl).toString();
  }
}
