import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { API_BASE_URL } from '../api.config';
export interface AiSettingsStatus {
  configured: boolean;
  keyLast4: string | null;
  model: string | null;
  updatedAt: string | null;
}
export interface AiModels {
  models: string[];
}
@Injectable({ providedIn: 'root' })
export class AiSettingsRepository {
  private readonly http = inject(HttpClient);
  private readonly url = inject(API_BASE_URL) + '/me/ai-settings';
  get() {
    return this.http.get<AiSettingsStatus>(this.url);
  }
  save(input: { apiKey?: string; model: string }) {
    return this.http.put<AiSettingsStatus>(this.url, input);
  }
  remove() {
    return this.http.delete<void>(this.url);
  }
  /** A transient key is used for this request only and never persisted here. */
  models(apiKey?: string) {
    return apiKey
      ? this.http.post<AiModels>(this.url + '/models', { apiKey })
      : this.http.get<AiModels>(this.url + '/models');
  }
  test() {
    return this.http.post<{ success: boolean }>(this.url + '/test', {});
  }
}
