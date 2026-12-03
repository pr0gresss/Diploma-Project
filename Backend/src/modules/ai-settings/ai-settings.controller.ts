import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { AiSettingsThrottleGuard } from './ai-settings-throttle.guard.js';
import { ApiEndpoint } from '../../openapi/api-endpoint.decorator.js';
import { CompletionsService } from '../../infrastructure/ai/completions.service.js';
import { ValidationError } from '../../common/errors/index.js';
import {
  AiSettingsService,
  listAiModelsSchema,
  saveAiSettingsSchema,
} from './ai-settings.service.js';

@ApiTags('AI Settings')
@ApiBearerAuth('bearerAuth')
@UseGuards(AiSettingsThrottleGuard)
@Controller('me/ai-settings')
export class AiSettingsController {
  constructor(
    private readonly settings: AiSettingsService,
    private readonly completions: CompletionsService,
  ) {}
  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiEndpoint({
    id: 'getAiSettings',
    summary: 'Read masked OpenAI settings',
    response: 'AiSettings',
  })
  status(@CurrentUser('id') userId: string) {
    return this.settings.status(userId);
  }
  @Get('models')
  @Header('Cache-Control', 'no-store')
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @ApiEndpoint({
    id: 'listAiModels',
    summary: 'List text models available to the saved OpenAI key',
    response: 'AiModels',
    errors: [503],
  })
  async models(@CurrentUser('id') userId: string) {
    return { models: await this.completions.listModels(userId) };
  }
  @Post('models')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @ApiEndpoint({
    id: 'listAiModelsForKey',
    summary: 'List text models available to an unsaved OpenAI key',
    body: listAiModelsSchema,
    response: 'AiModels',
    errors: [400, 503],
  })
  async modelsForKey(
    @CurrentUser('id') userId: string,
    @Body() input: unknown,
  ) {
    const parsed = listAiModelsSchema.safeParse(input);
    if (!parsed.success) throw new ValidationError('Invalid AI settings');
    return {
      models: await this.completions.listModels(userId, parsed.data.apiKey),
    };
  }
  @Put()
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @ApiEndpoint({
    id: 'saveAiSettings',
    summary: 'Save an encrypted per-user OpenAI API key and model',
    body: saveAiSettingsSchema,
    response: 'AiSettings',
    errors: [400, 503],
  })
  save(@CurrentUser('id') userId: string, @Body() input: unknown) {
    return this.settings.save(userId, input);
  }
  @Delete()
  @HttpCode(204)
  @ApiEndpoint({
    id: 'removeAiSettings',
    summary: 'Remove the saved OpenAI key without revoking it at OpenAI',
    status: 204,
  })
  remove(@CurrentUser('id') userId: string) {
    return this.settings.remove(userId);
  }
  @Post('test')
  @HttpCode(200)
  @Throttle({ default: { limit: 3, ttl: 60000 } })
  @ApiEndpoint({
    id: 'testAiSettings',
    summary: 'Test saved OpenAI settings with a small billable request',
    response: 'AiTest',
    errors: [503],
  })
  async test(@CurrentUser('id') userId: string) {
    await this.completions.testConnection(userId);
    return { success: true };
  }
}
