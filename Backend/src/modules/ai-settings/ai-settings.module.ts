import { Module } from '@nestjs/common';
import { ApiKeyCipher } from '../../infrastructure/ai/api-key-cipher.js';
import { AiSettingsService } from './ai-settings.service.js';

@Module({
  providers: [ApiKeyCipher, AiSettingsService],
  exports: [AiSettingsService],
})
export class AiSettingsModule {}
