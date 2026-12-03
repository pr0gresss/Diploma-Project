import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../prisma/prisma.service.js';
import { ApiKeyCipher } from '../../infrastructure/ai/api-key-cipher.js';
import { AiSettingsService } from './ai-settings.service.js';

describe('Per-user AI settings', () => {
  function setup() {
    const records = new Map<string, Record<string, unknown>>();
    const table = {
      findUnique: vi.fn(async ({ where, select }) => {
        const row = records.get(where.userId);
        return row
          ? select
            ? Object.fromEntries(Object.keys(select).map((k) => [k, row[k]]))
            : row
          : null;
      }),
      upsert: vi.fn(async ({ where, create, update }) => {
        const previous = records.get(where.userId);
        records.set(where.userId, {
          ...(previous ?? create),
          ...(previous ? update : {}),
          updatedAt: new Date(),
        });
      }),
      updateMany: vi.fn(async ({ where, data }) => {
        const row = records.get(where.userId);
        if (row) Object.assign(row, data);
        return { count: row ? 1 : 0 };
      }),
      deleteMany: vi.fn(async ({ where }) => {
        records.delete(where.userId);
      }),
    };
    const cipher = new ApiKeyCipher(
      new ConfigService({
        AI_KEYRING: JSON.stringify({
          v1: Buffer.alloc(32, 3).toString('base64'),
        }),
        AI_ACTIVE_KEY_ID: 'v1',
      }),
    );
    return {
      records,
      service: new AiSettingsService(
        { userOpenAiSettings: table } as unknown as PrismaService,
        cipher,
      ),
    };
  }
  it('encrypts credentials and never includes them in status responses', async () => {
    const { service, records } = setup();
    const result = await service.save('alice', {
      apiKey: 'synthetic-alice-secret',
      model: 'gpt-4.1-mini',
    });
    expect(result).toMatchObject({ configured: true, keyLast4: 'cret' });
    expect(JSON.stringify(result)).not.toContain('synthetic-alice-secret');
    expect(JSON.stringify(records.get('alice'))).not.toContain(
      'synthetic-alice-secret',
    );
    expect(await service.getCredential('alice')).toEqual({
      apiKey: 'synthetic-alice-secret',
      model: 'gpt-4.1-mini',
    });
    expect(await service.status('bob')).toMatchObject({ configured: false });
    await expect(service.getCredential('bob')).rejects.toThrow();
  });
  it('accepts saved text model ids and rejects non-text ids', async () => {
    const { service } = setup();
    expect(await service.status('alice')).toEqual({
      configured: false,
      keyLast4: null,
      model: null,
      updatedAt: null,
    });
    await service.save('alice', {
      apiKey: 'synthetic-secret',
      model: 'gpt-6.2-astra',
    });
    expect(await service.getCredential('alice')).toMatchObject({
      model: 'gpt-6.2-astra',
    });
    await expect(
      service.save('alice', { apiKey: 'synthetic-secret', model: 'dall-e-3' }),
    ).rejects.toThrow('Select a supported text model');
  });
  it('preserves keys on model updates, replaces them and removes only the owner record', async () => {
    const { service } = setup();
    await service.save('alice', { apiKey: 'alice-one', model: 'gpt-4o' });
    await service.save('bob', { apiKey: 'bob-one', model: 'gpt-4o' });
    await service.save('alice', { model: 'gpt-4.1' });
    expect(await service.getCredential('alice')).toEqual({
      apiKey: 'alice-one',
      model: 'gpt-4.1',
    });
    await service.save('alice', { apiKey: 'alice-two', model: 'gpt-4o' });
    expect((await service.getCredential('alice')).apiKey).toBe('alice-two');
    await service.remove('alice');
    await service.remove('alice');
    await expect(service.getCredential('alice')).rejects.toThrow();
    expect((await service.getCredential('bob')).apiKey).toBe('bob-one');
  });
  it.each([
    { model: 'gpt-4o' },
    { apiKey: ' ', model: 'gpt-4o' },
    { apiKey: 'secret', model: 'arbitrary' },
    { apiKey: 'secret', model: 'gpt-4o', userId: 'other' },
  ])(
    'rejects invalid first saves without leaking the request',
    async (input) => {
      const { service } = setup();
      await expect(service.save('alice', input)).rejects.toThrow();
      expect(await service.status('alice')).toMatchObject({
        configured: false,
      });
    },
  );
});
