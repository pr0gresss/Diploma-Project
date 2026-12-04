import { computed, inject, Injectable, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import {
  AiSettingsRepository,
  AiSettingsStatus,
} from '../../shared/services/repositories/ai-settings.repository';

const LOWER_TIER_SUFFIXES = new Set(['mini', 'nano', 'pro']);

/** Turn an OpenAI model id into a readable dropdown label, e.g. `gpt-6.2-astra` → `GPT-6.2 Astra`. */
export function modelLabel(id: string): string {
  const match = /^gpt-([0-9]+(?:\.[0-9]+)?[a-z]*)(?:-(.+))?$/i.exec(id);
  if (!match) return id;

  const [, version, tier] = match;
  if (!tier) return `GPT-${version}`;

  const normalized = tier.toLowerCase();
  const tierLabel = LOWER_TIER_SUFFIXES.has(normalized)
    ? normalized
    : normalized.charAt(0).toUpperCase() + normalized.slice(1);
  return `GPT-${version} ${tierLabel}`;
}

/** Shell-scoped masked metadata. Never caches raw keys. */
@Injectable()
export class AiSettingsStore {
  private readonly repository = inject(AiSettingsRepository);
  private readonly state = signal<AiSettingsStatus | null>(null);
  private readonly modelIds = signal<string[]>([]);
  private epoch = 0;
  private catalogRequest = 0;
  private statusRequest = 0;
  readonly keyLast4 = computed(() => this.state()?.keyLast4 ?? null);
  readonly model = computed(() => this.state()?.model ?? this.modelIds()[0] ?? '');
  readonly configured = computed(() => this.state()?.configured ?? false);
  readonly loaded = computed(() => this.state() !== null);
  readonly models = computed(() => this.modelIds().map((id) => ({ id, label: modelLabel(id) })));
  clearModels(): void {
    this.catalogRequest++;
    this.modelIds.set([]);
  }
  cancelLoads(): void {
    this.statusRequest++;
    this.catalogRequest++;
  }
  async load(): Promise<void> {
    const epoch = this.epoch;
    const request = ++this.statusRequest;
    this.clearModels();
    const result = await firstValueFrom(this.repository.get());
    if (epoch === this.epoch && request === this.statusRequest) this.state.set(result);
  }
  /** Fetch text models with the saved key, or a transient key before first save. */
  async loadModels(apiKey?: string): Promise<void> {
    const epoch = this.epoch;
    this.clearModels();
    const request = this.catalogRequest;
    const result = await firstValueFrom(this.repository.models(apiKey));
    if (epoch === this.epoch && request === this.catalogRequest) this.modelIds.set(result.models);
  }
  async save(apiKey: string | null, model: string): Promise<void> {
    const epoch = this.epoch;
    const result = await firstValueFrom(
      this.repository.save({ ...(apiKey ? { apiKey } : {}), model }),
    );
    if (epoch === this.epoch) this.state.set(result);
  }
  async remove(): Promise<void> {
    const epoch = this.epoch;
    await firstValueFrom(this.repository.remove());
    if (epoch === this.epoch) {
      this.clearModels();
      this.state.update((s) =>
        s ? { ...s, configured: false, keyLast4: null, model: null, updatedAt: null } : null,
      );
    }
  }
  async test(): Promise<void> {
    await firstValueFrom(this.repository.test());
  }
  clear(): void {
    this.epoch++;
    this.cancelLoads();
    this.state.set(null);
    this.clearModels();
  }
}
