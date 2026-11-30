import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadEnv } from '../../config/env.js';
import { sniffMime } from './file-type.js';
import { LocalStorageProvider } from './storage.provider.js';

describe('LocalStorageProvider', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ajeita-storage-'));
  const storage = new LocalStorageProvider(loadEnv({ NODE_ENV: 'test', STORAGE_DIR: dir }));

  it('stores and reads private files', async () => {
    await storage.put('kyc/p1/doc.jpg', Buffer.from('abc'));
    expect((await storage.get('kyc/p1/doc.jpg')).toString()).toBe('abc');
    await storage.delete('kyc/p1/doc.jpg');
    await expect(storage.get('kyc/p1/doc.jpg')).rejects.toThrow();
  });

  it('rejects path traversal', async () => {
    for (const key of ['../etc/passwd', 'kyc/../../x', '/abs/path', 'a/..']) {
      await expect(storage.put(key, Buffer.from('x'))).rejects.toThrow(/Invalid storage key/);
    }
  });
});

describe('sniffMime', () => {
  it('identifies by magic bytes, not by name', () => {
    const pad = Buffer.alloc(12);
    expect(sniffMime(Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), pad]))).toBe(
      'image/jpeg',
    );
    expect(
      sniffMime(
        Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), pad]),
      ),
    ).toBe('image/png');
    expect(sniffMime(Buffer.concat([Buffer.from('%PDF-1.7'), pad]))).toBe('application/pdf');
    expect(sniffMime(Buffer.concat([Buffer.from('<?php echo 1;'), pad]))).toBeNull();
    expect(sniffMime(Buffer.from('tiny'))).toBeNull();
  });
});
