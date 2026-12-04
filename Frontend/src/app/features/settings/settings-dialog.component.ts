import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  DestroyRef,
  inject,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';

import { IconComponent } from '../../shared/icon/icon.component';
import { AiSettingsStore } from './ai-settings.store';

@Component({
  selector: 'app-settings-dialog',
  standalone: true,
  imports: [ReactiveFormsModule, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './settings-dialog.component.html',
  styleUrl: './settings-dialog.component.scss',
})
export class SettingsDialogComponent {
  private readonly formBuilder = inject(FormBuilder);
  readonly store = inject(AiSettingsStore);

  readonly cancel = output<void>();
  readonly saved = output<void>();

  readonly submitted = signal(false);
  readonly modelOptions = this.store.models;
  readonly busy = signal(true);
  readonly loadingModels = signal(false);
  readonly feedback = signal('');
  readonly loadFailed = signal(false);
  private keyRevision = 0;
  private catalogRevision = -1;
  private destroyed = false;

  private readonly dialog = viewChild.required<ElementRef<HTMLDivElement>>('settingsDialog');

  readonly form = this.formBuilder.nonNullable.group({
    apiKey: ['', [Validators.maxLength(512)]],
    model: [this.store.model(), [Validators.required]],
  });

  constructor() {
    this.form.controls.apiKey.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      this.keyRevision++;
      this.store.clearModels();
      this.form.controls.model.setValue('');
    });
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      this.store.cancelLoads();
      this.form.controls.apiKey.reset('', { emitEvent: false });
    });
    afterNextRender(() => {
      this.dialog().nativeElement.focus();
      void this.load();
    });
  }

  private async load(): Promise<void> {
    try {
      await this.store.load();
      if (this.destroyed) return;
      if (this.store.configured()) {
        this.loadingModels.set(true);
        this.form.controls.model.setValue('');
        try {
          await this.store.loadModels();
          if (this.destroyed) return;
          this.catalogRevision = this.keyRevision;
        } catch {
          this.feedback.set(
            'Could not load text models. Check your key or reopen Settings to retry.',
          );
        } finally {
          this.loadingModels.set(false);
        }
      }
      this.form.controls.model.setValue(
        this.modelOptions().find((option) => option.id === this.store.model())?.id ?? '',
      );
    } catch {
      this.loadFailed.set(true);
      this.feedback.set('Could not load AI settings. Close and reopen to retry.');
    } finally {
      this.busy.set(false);
    }
  }
  /** Load models for a typed key before it is saved, or refresh with the saved key. */
  async loadModels(): Promise<void> {
    if (this.busy() || this.loadFailed() || this.form.controls.apiKey.invalid) return;
    const typedKey = this.form.controls.apiKey.value.trim();
    if (!typedKey && !this.store.configured()) {
      this.submitted.set(true);
      return;
    }
    this.busy.set(true);
    this.loadingModels.set(true);
    this.form.controls.model.setValue('');
    this.feedback.set('');
    try {
      await this.store.loadModels(typedKey || undefined);
      if (this.destroyed) return;
      this.catalogRevision = this.keyRevision;
      const current = this.form.controls.model.value;
      if (!this.store.models().some((option) => option.id === current)) {
        this.form.controls.model.setValue(this.modelOptions()[0]?.id ?? '');
      }
      this.feedback.set(
        this.store.models().length ? 'Models loaded.' : 'No text models are available to this key.',
      );
    } catch (error) {
      this.form.controls.model.setValue(this.store.model());
      this.feedback.set(
        this.errorMessage(error, 'Could not load models. Check the key and try again.'),
      );
    } finally {
      this.loadingModels.set(false);
      this.busy.set(false);
    }
  }
  hasUnsavedChanges(): boolean {
    return (
      this.form.dirty ||
      !!this.form.controls.apiKey.value.trim() ||
      this.form.controls.model.value !== this.store.model()
    );
  }
  async testConnection(): Promise<void> {
    if (this.busy() || this.hasUnsavedChanges()) return;
    await this.perform(() => this.store.test(), 'Connection test passed.');
  }
  async remove(): Promise<void> {
    if (
      this.busy() ||
      !globalThis.confirm('Remove this saved key? This does not revoke it at OpenAI.')
    )
      return;
    if (await this.perform(() => this.store.remove(), 'Saved API key removed.')) {
      this.form.controls.apiKey.reset('', { emitEvent: false });
      this.form.controls.model.setValue(this.store.model());
      this.form.markAsPristine();
    }
  }
  private async perform(action: () => Promise<void>, success: string): Promise<boolean> {
    this.busy.set(true);
    this.feedback.set('');
    try {
      await action();
      if (this.destroyed) return false;
      this.feedback.set(success);
      return true;
    } catch (error) {
      this.feedback.set(
        this.errorMessage(
          error,
          'Request failed. Check your API key, model permissions, API billing, or connection.',
        ),
      );
      return false;
    } finally {
      this.busy.set(false);
    }
  }
  private errorMessage(error: unknown, fallback: string): string {
    const reason = (error as { error?: { details?: { reason?: string } } })?.error?.details?.reason;
    const messages: Record<string, string> = {
      server_configuration:
        'The server is not configured to store API keys securely. Ask the administrator to configure encryption and restart the backend.',
      key_missing: 'Save an OpenAI API key first.',
      key_invalid: 'Replace your OpenAI API key.',
      model_access: 'Check key permissions or select another model.',
      quota_exhausted: 'Check your OpenAI API billing and quota.',
      rate_limited: 'OpenAI rate limit reached. Try again later.',
    };
    return messages[reason ?? ''] ?? fallback;
  }
  async submit(): Promise<void> {
    if (this.busy() || this.loadFailed()) return;
    this.submitted.set(true);
    if (this.catalogRevision !== this.keyRevision) await this.loadModels();

    const key = this.form.controls.apiKey.value.trim();
    const model = this.form.controls.model.value;

    if (this.form.controls.apiKey.invalid) {
      return;
    }
    if (!key && !this.store.configured()) {
      return;
    }
    if (!this.modelOptions().some((option) => option.id === model)) {
      return;
    }

    if (await this.perform(() => this.store.save(key || null, model), 'Settings saved.')) {
      this.form.controls.apiKey.reset('', { emitEvent: false });
      this.form.markAsPristine();
    }
  }

  cancelDialog(): void {
    this.clearDraft();
    this.cancel.emit();
  }

  close(): void {
    this.cancelDialog();
  }

  private clearDraft(): void {
    this.form.reset({ apiKey: '', model: this.store.model() }, { emitEvent: false });
    this.submitted.set(false);
    this.feedback.set('');
  }

  modelError(): string {
    if (!this.submitted()) return '';
    if (!this.form.controls.model.value.trim()) {
      return 'Enter a valid API key to load text models, then select one.';
    }
    return '';
  }

  keyError(): string {
    const control = this.form.controls.apiKey;

    if (!control.touched && !this.submitted()) {
      return '';
    }
    if (control.hasError('maxlength')) {
      return 'Use 512 characters or fewer.';
    }
    if (!control.value.trim() && !this.store.configured()) {
      return 'Enter your OpenAI API key.';
    }

    return '';
  }
}
