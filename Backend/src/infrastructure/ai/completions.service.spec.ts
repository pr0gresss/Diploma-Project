import { AiSettingsService } from '../../modules/ai-settings/ai-settings.service.js';
import { ConfigService } from '@nestjs/config';
import { z } from 'zod';
import {
  CompletionsService,
  type OpenAiClientFactory,
} from './completions.service.js';
import { isTextModel } from './model-catalog.js';
import {
  AiUnavailableError,
  ConflictError,
  ValidationError,
} from '../../common/errors/index.js';

describe('Per-user OpenAI completions', () => {
  const schema = z.strictObject({ title: z.string() });
  function setup(overrides = {}) {
    const settings = {
      getCredential: vi.fn().mockImplementation(async (userId: string) => {
        if ((overrides as { missing?: boolean }).missing)
          throw new AiUnavailableError();
        return { apiKey: 'key-for-' + userId, model: 'gpt-4.1-mini' };
      }),
    };
    const config = new ConfigService({
      LLM_TIMEOUT_MS: 1234,
      LLM_MAX_CONTEXT_CHARS: 60000,
      LLM_MAX_OUTPUT_TOKENS: 4321,
      ...overrides,
    });
    const create = vi.fn().mockResolvedValue({
      choices: [
        { finish_reason: 'stop', message: { content: '{"title":"Study"}' } },
      ],
    });
    const list = vi.fn().mockResolvedValue({
      data: [
        { id: 'dall-e-3', created: 10 },
        { id: 'gpt-6.2-astra', created: 9 },
        { id: 'text-embedding-3-small', created: 8 },
        { id: 'gpt-4.1-mini', created: 7 },
        { id: 'gpt-4o-2024-08-06', created: 6 },
        { id: 'whisper-1', created: 5 },
      ],
    });
    const factory = vi.fn().mockReturnValue({
      chat: { completions: { create } },
      models: { list },
    });
    return {
      service: new CompletionsService(
        config,
        factory as OpenAiClientFactory,
        settings as unknown as AiSettingsService,
      ),
      create,
      factory,
      list,
    };
  }
  it.each([
    ['gpt-6.2-astra', true],
    ['gpt-5.4-nano', true],
    ['chatgpt-4o-latest', true],
    ['o4-mini', false],
    ['gpt-image-1', false],
    ['gpt-4o-audio-preview', false],
    ['gpt-4o-realtime-preview', false],
    ['gpt-4o-mini-tts', false],
    ['gpt-4o-transcribe', false],
    ['gpt-5-codex', false],
    ['gpt-4o-search-preview', false],
    ['text-embedding-3-small', false],
    ['whisper-1', false],
    ['sora-2', false],
    ['dall-e-3', false],
    ['gpt-4o-2024-08-06', false],
  ])('classifies %s as text: %s', (id, expected) => {
    expect(isTextModel(id)).toBe(expected);
  });
  it('lists only text models available to the saved key, newest first', async () => {
    const { service, factory, list } = setup();
    await expect(service.listModels('user')).resolves.toEqual([
      'gpt-6.2-astra',
      'gpt-4.1-mini',
    ]);
    expect(factory).toHaveBeenCalledWith({
      apiKey: 'key-for-user',
      baseURL: 'https://api.openai.com/v1',
      timeout: 10000,
    });
    expect(list).toHaveBeenCalledOnce();
  });
  it('uses a transient key without reading saved credentials', async () => {
    const { service, factory } = setup();
    await service.listModels('user', 'transient-key');
    expect(factory).toHaveBeenCalledWith(
      expect.objectContaining({ apiKey: 'transient-key' }),
    );
  });
  it('maps model listing failures to safe provider errors', async () => {
    const { service, list } = setup();
    list.mockRejectedValue(
      Object.assign(new Error('synthetic-upstream-secret'), { status: 401 }),
    );
    await expect(service.listModels('user')).rejects.toMatchObject({
      details: { reason: 'key_invalid' },
    });
  });
  it('forwards configured connection, model, timeout and output limit', async () => {
    const { service, create, factory } = setup();
    expect(await service.completeJson('user', 'source', schema)).toEqual({
      title: 'Study',
    });
    expect(factory).toHaveBeenCalledWith({
      apiKey: 'key-for-user',
      baseURL: 'https://api.openai.com/v1',
      timeout: 1234,
    });
    expect(create.mock.calls[0][0]).toMatchObject({
      model: 'gpt-4.1-mini',
      max_completion_tokens: 4321,
      response_format: { type: 'json_object' },
    });
    expect(create.mock.calls[0][1].signal).toBeInstanceOf(AbortSignal);
  });
  it.each([{ missing: true }])(
    'requires explicit configuration',
    async (overrides) => {
      const { service, factory } = setup(overrides);
      await expect(
        service.completeJson('user', 'source', schema),
      ).rejects.toBeInstanceOf(AiUnavailableError);
      expect(factory).not.toHaveBeenCalled();
    },
  );
  it('counts schema and instructions in the context budget', async () => {
    await expect(
      setup({ LLM_MAX_CONTEXT_CHARS: 10 }).service.completeJson(
        'u',
        'source',
        schema,
      ),
    ).rejects.toBeInstanceOf(ValidationError);
  });
  it.each([
    [401, undefined, 'key_invalid'],
    [403, undefined, 'model_access'],
    [429, 'insufficient_quota', 'quota_exhausted'],
    [429, undefined, 'rate_limited'],
  ])(
    'sanitizes provider status %s without exposing upstream text',
    async (status, code, reason) => {
      const { service, create } = setup();
      create.mockRejectedValue(
        Object.assign(new Error('synthetic-upstream-secret'), { status, code }),
      );
      try {
        await service.completeJson('user', 'source', schema);
        throw new Error('Expected failure');
      } catch (error) {
        expect(error).toBeInstanceOf(AiUnavailableError);
        expect((error as AiUnavailableError).details).toEqual({ reason });
        expect((error as Error).message).not.toContain(
          'synthetic-upstream-secret',
        );
      }
    },
  );
  it.each([
    { finish_reason: 'length', message: { content: '{"title":"Study"}' } },
    { finish_reason: 'stop', message: { content: 'invalid' } },
    { finish_reason: 'stop', message: { content: '{"wrong":true}' } },
    { finish_reason: 'stop', message: { content: '{}', refusal: 'refused' } },
    { finish_reason: 'stop', message: { content: null } },
    {
      finish_reason: 'stop',
      message: { content: 'a'.repeat(1024 * 1024 + 1) },
    },
  ])('rejects incomplete, refused or invalid output', async (choice) => {
    const { service, create } = setup();
    create.mockResolvedValue({ choices: [choice] });
    await expect(
      service.completeJson('u', 'source', schema),
    ).rejects.toBeInstanceOf(AiUnavailableError);
  });
  it('sanitizes upstream failures and releases the concurrency slot', async () => {
    const { service, create } = setup();
    create.mockRejectedValueOnce(new Error('secret upstream payload'));
    await expect(service.completeJson('u', 'source', schema)).rejects.toThrow(
      'OpenAI request failed; check connection and retry',
    );
    await expect(service.completeJson('u', 'source', schema)).resolves.toEqual({
      title: 'Study',
    });
  });
  it('rejects simultaneous completions', async () => {
    const { service, create, factory } = setup();
    let release!: (value: unknown) => void;
    create.mockReturnValueOnce(
      new Promise((resolve) => {
        release = resolve;
      }),
    );
    const first = service.completeJson('u', 'source', schema);
    await expect(
      service.completeJson('u', 'source', schema),
    ).rejects.toBeInstanceOf(ConflictError);
    await service.completeJson('other-user', 'source', schema);
    expect(factory).toHaveBeenLastCalledWith(
      expect.objectContaining({ apiKey: 'key-for-other-user' }),
    );
    release({ choices: [] });
    await expect(first).rejects.toBeInstanceOf(AiUnavailableError);
  });
});
