import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { AiSettingsStore, modelLabel } from './ai-settings.store';

describe('Server-backed AI settings', () => {
  const status = {
    configured: true,
    keyLast4: '1234',
    model: 'gpt-4.1-mini',
    updatedAt: null,
  };
  let store: AiSettingsStore;
  let http: HttpTestingController;
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), AiSettingsStore],
    });
    store = TestBed.inject(AiSettingsStore);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());
  it('loads masked metadata and persists a new key through the backend', async () => {
    const loading = store.load();
    http.expectOne('/api/me/ai-settings').flush(status);
    await loading;
    expect(store.keyLast4()).toBe('1234');
    expect(store.models()).toEqual([]);
    const saving = store.save('synthetic-new-secret', 'gpt-4.1-mini');
    const request = http.expectOne('/api/me/ai-settings');
    expect(request.request.method).toBe('PUT');
    expect(request.request.body).toEqual({ apiKey: 'synthetic-new-secret', model: 'gpt-4.1-mini' });
    request.flush({ ...status, keyLast4: 'cret' });
    await saving;
    expect(store.keyLast4()).toBe('cret');
    expect(store.model()).toBe('gpt-4.1-mini');
  });
  it('omits apiKey on model-only updates and ignores stale responses after clear', async () => {
    const saving = store.save(null, 'gpt-4.1-mini');
    const request = http.expectOne('/api/me/ai-settings');
    expect(request.request.body).toEqual({ model: 'gpt-4.1-mini' });
    store.clear();
    request.flush(status);
    await saving;
    expect(store.configured()).toBe(false);
  });
  it('tests only saved credentials and removes them without sending raw keys', async () => {
    const loading = store.load();
    http.expectOne('/api/me/ai-settings').flush(status);
    await loading;
    const testing = store.test();
    const test = http.expectOne('/api/me/ai-settings/test');
    expect(test.request.body).toEqual({});
    test.flush({ success: true });
    await testing;
    const removing = store.remove();
    const remove = http.expectOne('/api/me/ai-settings');
    expect(remove.request.method).toBe('DELETE');
    remove.flush(null);
    await removing;
    expect(store.configured()).toBe(false);
  });
  it('loads a live text catalog without injecting an unavailable saved model', async () => {
    const loading = store.load();
    http.expectOne('/api/me/ai-settings').flush({ ...status, model: 'gpt-4.1' });
    await loading;
    const models = store.loadModels('synthetic-transient-key');
    const request = http.expectOne('/api/me/ai-settings/models');
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ apiKey: 'synthetic-transient-key' });
    request.flush({ models: ['gpt-6.2-astra', 'gpt-4.1-mini'] });
    await models;
    expect(store.models().map((option) => option.id)).toEqual(['gpt-6.2-astra', 'gpt-4.1-mini']);
    expect(store.model()).toBe('gpt-4.1');
  });
  it('refreshes models with the saved key and clears them with the credential', async () => {
    const loading = store.load();
    http.expectOne('/api/me/ai-settings').flush(status);
    await loading;
    const models = store.loadModels();
    const request = http.expectOne('/api/me/ai-settings/models');
    expect(request.request.method).toBe('GET');
    request.flush({ models: ['gpt-6.2-astra'] });
    await models;
    expect(store.models().map((option) => option.id)).toEqual(['gpt-6.2-astra']);
    const removing = store.remove();
    http.expectOne('/api/me/ai-settings').flush(null);
    await removing;
    expect(store.models()).toEqual([]);
  });
  it('formats current model ids as readable labels', () => {
    expect(modelLabel('gpt-6.2-astra')).toBe('GPT-6.2 Astra');
    expect(modelLabel('gpt-6-luna')).toBe('GPT-6 Luna');
    expect(modelLabel('gpt-4o-mini')).toBe('GPT-4o mini');
    expect(modelLabel('gpt-5.5')).toBe('GPT-5.5');
    expect(modelLabel('custom-model')).toBe('custom-model');
  });
});
