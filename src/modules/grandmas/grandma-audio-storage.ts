import type { AudioContentType } from './audio-validation.js';

// TODO(shared): replace this feature-local port with the agreed storage interface [PENDING-G5]
export abstract class GrandmaAudioStorage {
  abstract putAudio(name: string, content: Buffer, contentType: AudioContentType): Promise<string>;
}
