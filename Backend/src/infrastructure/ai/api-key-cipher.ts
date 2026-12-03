import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AiUnavailableError } from '../../common/errors/index.js';

export interface EncryptedApiKey {
  ciphertext: string;
  nonce: string;
  tag: string;
  keyVersion: string;
}

export function parseKeyring(raw?: string): Record<string, string> {
  if (!raw) return {};
  const parsed: unknown = JSON.parse(raw);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
    throw new Error('Invalid keyring');
  for (const [id, key] of Object.entries(parsed)) {
    if (
      !/^[a-zA-Z0-9_-]{1,40}$/.test(id) ||
      typeof key !== 'string' ||
      !/^[A-Za-z0-9+/]{43}=$/.test(key) ||
      Buffer.from(key, 'base64').length !== 32
    )
      throw new Error('Invalid keyring');
  }
  return parsed as Record<string, string>;
}

@Injectable()
export class ApiKeyCipher {
  constructor(private readonly config: ConfigService) {}
  private key(id: string): Buffer {
    try {
      const key = parseKeyring(this.config.get<string>('AI_KEYRING'))[id];
      if (!key) throw new Error();
      return Buffer.from(key, 'base64');
    } catch {
      throw new AiUnavailableError(
        'AI credential encryption is not configured',
        'server_configuration',
      );
    }
  }
  encrypt(userId: string, value: string): EncryptedApiKey {
    const keyVersion = this.config.get<string>('AI_ACTIVE_KEY_ID', '');
    const nonce = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key(keyVersion), nonce);
    cipher.setAAD(Buffer.from(JSON.stringify([userId, 'openai', keyVersion])));
    const ciphertext = Buffer.concat([
      cipher.update(value, 'utf8'),
      cipher.final(),
    ]);
    return {
      ciphertext: ciphertext.toString('base64'),
      nonce: nonce.toString('base64'),
      tag: cipher.getAuthTag().toString('base64'),
      keyVersion,
    };
  }
  decrypt(userId: string, record: EncryptedApiKey): string {
    try {
      const decipher = createDecipheriv(
        'aes-256-gcm',
        this.key(record.keyVersion),
        Buffer.from(record.nonce, 'base64'),
      );
      decipher.setAAD(
        Buffer.from(JSON.stringify([userId, 'openai', record.keyVersion])),
      );
      decipher.setAuthTag(Buffer.from(record.tag, 'base64'));
      return Buffer.concat([
        decipher.update(Buffer.from(record.ciphertext, 'base64')),
        decipher.final(),
      ]).toString('utf8');
    } catch (error) {
      if (error instanceof AiUnavailableError) throw error;
      throw new AiUnavailableError('AI credential could not be decrypted');
    }
  }
}
