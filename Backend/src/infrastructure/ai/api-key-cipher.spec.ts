import { ConfigService } from '@nestjs/config';
import { ApiKeyCipher } from './api-key-cipher.js';

describe('API key encryption', () => {
  const key = Buffer.alloc(32, 7).toString('base64');
  const cipher = () =>
    new ApiKeyCipher(
      new ConfigService({
        AI_KEYRING: JSON.stringify({ v1: key }),
        AI_ACTIVE_KEY_ID: 'v1',
      }),
    );
  it('encrypts with fresh nonces and binds ciphertext to its user', () => {
    const c = cipher();
    const first = c.encrypt('alice', 'synthetic-secret');
    expect(first.ciphertext).not.toContain('synthetic-secret');
    expect(c.encrypt('alice', 'synthetic-secret')).not.toEqual(first);
    expect(c.decrypt('alice', first)).toBe('synthetic-secret');
    expect(() => c.decrypt('bob', first)).toThrow();
    expect(() =>
      c.decrypt('alice', {
        ...first,
        tag: Buffer.alloc(16).toString('base64'),
      }),
    ).toThrow();
    expect(() =>
      c.decrypt('alice', { ...first, keyVersion: 'unknown' }),
    ).toThrow();
  });
  it('fails closed without configuration and can read old keys after rotation', () => {
    expect(() =>
      new ApiKeyCipher(
        new ConfigService({ AI_KEYRING: '', AI_ACTIVE_KEY_ID: '' }),
      ).encrypt('u', 'secret'),
    ).toThrow();
    const record = cipher().encrypt('alice', 'synthetic-secret');
    const rotated = new ApiKeyCipher(
      new ConfigService({
        AI_KEYRING: JSON.stringify({
          v1: key,
          v2: Buffer.alloc(32, 8).toString('base64'),
        }),
        AI_ACTIVE_KEY_ID: 'v2',
      }),
    );
    expect(rotated.decrypt('alice', record)).toBe('synthetic-secret');
    expect(rotated.encrypt('alice', 'new').keyVersion).toBe('v2');
  });
  it('identifies missing server encryption configuration without blaming the API key', () => {
    try {
      new ApiKeyCipher(
        new ConfigService({ AI_KEYRING: '', AI_ACTIVE_KEY_ID: '' }),
      ).encrypt('user', 'synthetic-valid-api-key');
      throw new Error('Expected missing configuration');
    } catch (error) {
      expect(error).toMatchObject({
        code: 'ai_unavailable',
        details: { reason: 'server_configuration' },
      });
      expect((error as Error).message).not.toContain('synthetic-valid-api-key');
    }
  });
});
