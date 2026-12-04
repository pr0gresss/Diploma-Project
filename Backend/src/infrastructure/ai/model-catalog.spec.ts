import { isTextModel, textModelIds } from './model-catalog.js';

describe('Text generation model catalog', () => {
  it.each([
    'gpt-4o',
    'gpt-4o-mini',
    'gpt-4.1',
    'gpt-4.1-mini',
    'gpt-5.2',
    'gpt-6.2-astra',
    'gpt-6-sol',
    'chatgpt-4o-latest',
  ])('accepts text chat aliases: %s', (id) => {
    expect(isTextModel(id)).toBe(true);
  });
  it.each([
    'gpt-image-1',
    'gpt-4o-audio-preview',
    'gpt-4o-realtime-preview',
    'gpt-4o-mini-transcribe',
    'gpt-4o-search-preview',
    'tts-1',
    'whisper-1',
    'text-embedding-3-small',
    'omni-moderation-latest',
    'sora-2',
    'gpt-5-pro',
    'gpt-5-codex',
    'arbitrary',
    'gpt-6.2-astra-image',
    'gpt-4.1-2025-04-14',
    'o3',
    'o4-mini',
  ])('excludes specialized and unsupported endpoints: %s', (id) => {
    expect(isTextModel(id)).toBe(false);
  });
  it('filters a mixed provider response, deduplicates and sorts version numbers', () => {
    expect(
      textModelIds([
        'gpt-4.1-mini',
        'gpt-image-1',
        'gpt-6.2-astra',
        'gpt-4.1-mini',
        'text-embedding-3-small',
      ]),
    ).toEqual(['gpt-6.2-astra', 'gpt-4.1-mini']);
  });
});
