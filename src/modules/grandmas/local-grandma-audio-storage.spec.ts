import { randomUUID } from 'node:crypto';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LocalGrandmaAudioStorage } from './local-grandma-audio-storage.js';

describe('LocalGrandmaAudioStorage', () => {
  let directory: string;
  let storage: LocalGrandmaAudioStorage;
  const mp3 = Buffer.concat([Buffer.from('fffb9064', 'hex'), Buffer.alloc(8192)]);

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'monat-audio-'));
    storage = new LocalGrandmaAudioStorage(directory, 'https://media.example.test/audio');
  });

  afterEach(async () => { await rm(directory, { recursive: true, force: true }); });

  it('writes validated audio under its generated name and returns a stable URL', async () => {
    const name = `${randomUUID()}.mp3`;
    await expect(storage.putAudio(name, mp3, 'audio/mpeg')).resolves.toBe(`https://media.example.test/audio/${name}`);
    expect(await readFile(join(directory, name))).toEqual(mp3);
    await expect(storage.putAudio(name, mp3, 'audio/mpeg')).rejects.toThrow();
    expect(await readFile(join(directory, name))).toEqual(mp3);
  });

  it('rejects traversal, mismatched extensions, invalid content, and oversize files', async () => {
    await expect(storage.putAudio('../escape.mp3', mp3, 'audio/mpeg')).rejects.toThrow();
    await expect(storage.putAudio(`${randomUUID()}.m4a`, mp3, 'audio/mpeg')).rejects.toThrow();
    await expect(storage.putAudio(`${randomUUID()}.mp3`, Buffer.from('not audio'), 'audio/mpeg')).rejects.toThrow();
    await expect(storage.putAudio(`${randomUUID()}.mp3`, Buffer.alloc(20 * 1024 * 1024 + 1), 'audio/mpeg')).rejects.toThrow();
    expect(await readdir(directory)).toEqual([]);
  });

  it('rejects a media base URL containing credentials, query, or non-HTTP schemes', () => {
    for (const url of ['https://user:password@example.test/', 'https://example.test/?token=temporary', 'file:///tmp/audio']) {
      expect(() => new LocalGrandmaAudioStorage(directory, url)).toThrow();
    }
  });
});
