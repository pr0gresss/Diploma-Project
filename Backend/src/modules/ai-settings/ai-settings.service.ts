import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import { PrismaService } from '../../prisma/prisma.service.js';
import { ApiKeyCipher } from '../../infrastructure/ai/api-key-cipher.js';
import { isTextModel } from '../../infrastructure/ai/model-catalog.js';
import {
  AiUnavailableError,
  ValidationError,
} from '../../common/errors/index.js';

/** Bounded, printable provider model id. The live catalog supplies valid ids. */
export const openAiModelIdSchema = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .regex(/^[A-Za-z0-9][A-Za-z0-9._:-]*$/);
export const saveAiSettingsSchema = z.strictObject({
  apiKey: z.string().trim().min(1).max(512).optional(),
  model: openAiModelIdSchema,
});
export const listAiModelsSchema = z.strictObject({
  apiKey: z.string().trim().min(1).max(512).optional(),
});

@Injectable()
export class AiSettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cipher: ApiKeyCipher,
  ) {}
  async status(userId: string) {
    const row = await this.prisma.userOpenAiSettings.findUnique({
      where: { userId },
      select: { keyLast4: true, model: true, updatedAt: true },
    });
    return {
      configured: !!row,
      keyLast4: row?.keyLast4 ?? null,
      model: row?.model ?? null,
      updatedAt: row?.updatedAt.toISOString() ?? null,
    };
  }
  async save(userId: string, input: unknown) {
    const parsed = saveAiSettingsSchema.safeParse(input);
    if (!parsed.success) throw new ValidationError('Invalid AI settings');
    const { apiKey, model } = parsed.data;
    if (!isTextModel(model))
      throw new ValidationError('Select a supported text model');
    if (apiKey) {
      const encrypted = this.cipher.encrypt(userId, apiKey);
      await this.prisma.userOpenAiSettings.upsert({
        where: { userId },
        create: { userId, ...encrypted, model, keyLast4: apiKey.slice(-4) },
        update: {
          ...encrypted,
          model,
          keyLast4: apiKey.slice(-4),
          credentialVersion: { increment: 1 },
        },
      });
    } else {
      const result = await this.prisma.userOpenAiSettings.updateMany({
        where: { userId },
        data: { model },
      });
      if (!result.count)
        throw new ValidationError('Enter an OpenAI API key first');
    }
    return this.status(userId);
  }
  async remove(userId: string): Promise<void> {
    await this.prisma.userOpenAiSettings.deleteMany({ where: { userId } });
  }
  async getCredential(userId: string, requireTextModel = true) {
    const row = await this.prisma.userOpenAiSettings.findUnique({
      where: { userId },
    });
    if (!row)
      throw new AiUnavailableError(
        'Configure your OpenAI API key in Settings',
        'key_missing',
      );
    if (requireTextModel && !isTextModel(row.model))
      throw new AiUnavailableError(
        'Select a supported text model in Settings',
        'model_access',
      );
    return { apiKey: this.cipher.decrypt(userId, row), model: row.model };
  }
}
