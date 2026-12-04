import { TestBed } from '@angular/core/testing';
import { of, Subject, throwError } from 'rxjs';
import { AiSettingsRepository } from '../../shared/services/repositories/ai-settings.repository';
import { AiSettingsStore } from './ai-settings.store';
import { SettingsDialogComponent } from './settings-dialog.component';

describe('OpenAI settings dialog', () => {
  const unconfigured = {
    configured: false,
    keyLast4: null,
    model: null,
    updatedAt: null,
  };
  const status = {
    configured: true,
    keyLast4: '1234',
    model: 'gpt-4.1-mini',
    updatedAt: null,
  };
  async function setup(
    initial: typeof status | typeof unconfigured = status,
    pendingStatus?: Subject<typeof status>,
  ) {
    const repository = {
      get: vi.fn(() => pendingStatus ?? of(initial)),
      save: vi.fn(() =>
        of({ ...initial, configured: true, keyLast4: '1234', model: 'gpt-4.1-mini' }),
      ),
      test: vi.fn(() => of({ success: true })),
      remove: vi.fn(() => of(undefined)),
      models: vi.fn(() => of({ models: ['gpt-4.1-mini', 'gpt-6.2-astra'] })),
    };
    TestBed.configureTestingModule({
      imports: [SettingsDialogComponent],
      providers: [AiSettingsStore, { provide: AiSettingsRepository, useValue: repository }],
    });
    const fixture = TestBed.createComponent(SettingsDialogComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    // Let the chained status and model-list promises settle.
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
    return { fixture, component: fixture.componentInstance, repository };
  }
  it('saves through the backend, clears raw input and never renders the secret', async () => {
    const { fixture, component, repository } = await setup();
    component.form.controls.apiKey.setValue('synthetic-secret-1234');
    await component.submit();
    fixture.detectChanges();
    expect(repository.save).toHaveBeenCalledWith({
      apiKey: 'synthetic-secret-1234',
      model: 'gpt-4.1-mini',
    });
    expect(component.form.controls.apiKey.value).toBe('');
    expect(component.form.controls.model.value).toBe('gpt-4.1-mini');
    expect(component.modelOptions().length).toBeGreaterThan(0);
    expect(component.hasUnsavedChanges()).toBe(false);
    expect(fixture.nativeElement.textContent).not.toContain('synthetic-secret-1234');
    await component.submit();
    expect(repository.save).toHaveBeenLastCalledWith({ model: 'gpt-4.1-mini' });
  });
  it('prevents duplicate submissions and edits while a save is pending', async () => {
    const { fixture, component, repository } = await setup();
    const pending = new Subject<any>();
    repository.save.mockReturnValue(pending);
    component.form.controls.apiKey.setValue('synthetic-secret-1234');
    await component.loadModels();
    const saving = component.submit();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('input').readOnly).toBe(true);
    expect(fixture.nativeElement.querySelector('select').matches(':disabled')).toBe(true);
    await component.submit();
    expect(repository.save).toHaveBeenCalledTimes(1);
    pending.next({ ...status, configured: true, keyLast4: '1234' });
    pending.complete();
    await saving;
  });
  it('shows safe provider failures and clears input when destroyed', async () => {
    const { fixture, component, repository } = await setup();
    repository.test.mockReturnValue(
      throwError(() => ({
        error: { details: { reason: 'key_invalid' }, message: 'do-not-display-upstream-secret' },
      })),
    );
    await component.testConnection();
    expect(component.feedback()).toBe('Replace your OpenAI API key.');
    component.form.controls.apiKey.setValue('synthetic-secret');
    fixture.destroy();
    expect(component.form.controls.apiKey.value).toBe('');
  });
  it('loads text models for a typed key without saving it', async () => {
    const { fixture, component, repository } = await setup(unconfigured);
    component.form.controls.apiKey.setValue('synthetic-unsaved-key');
    await component.loadModels();
    fixture.detectChanges();

    expect(repository.models).toHaveBeenLastCalledWith('synthetic-unsaved-key');
    expect(component.form.controls.model.value).toBe('gpt-4.1-mini');
    expect(repository.save).not.toHaveBeenCalled();
    expect(component.feedback()).toBe('Models loaded.');
  });
  it('does not reintroduce a stale model when refreshing the catalog fails', async () => {
    const { fixture, component, repository } = await setup();
    repository.models.mockReturnValue(
      throwError(() => ({ error: { details: { reason: 'key_invalid' } } })),
    );
    await component.loadModels();
    fixture.detectChanges();

    expect(component.form.controls.model.value).toBe('gpt-4.1-mini');
    expect(component.feedback()).toBe('Replace your OpenAI API key.');
    expect(component.loadFailed()).toBe(false);
  });
  it('labels the submit button Save and keeps Cancel usable when loading fails', async () => {
    const { fixture, component } = await setup();
    component.loadFailed.set(true);
    fixture.detectChanges();

    const buttons = Array.from(
      fixture.nativeElement.querySelectorAll('button'),
    ) as HTMLButtonElement[];
    const save = buttons.find((button) => button.textContent?.trim() === 'Save');
    const cancel = buttons.find((button) => button.textContent?.trim() === 'Cancel');

    expect(save).toBeDefined();
    expect(save?.disabled).toBe(true);
    expect(cancel).toBeDefined();
    expect(cancel?.disabled).toBe(false);
  });
  it('discards unsaved edits when Cancel closes the dialog', async () => {
    const { component } = await setup();
    let closed = false;
    component.cancel.subscribe(() => (closed = true));

    component.form.controls.apiKey.setValue('synthetic-unsaved-secret');
    component.form.controls.model.setValue('gpt-4.1-mini');
    component.submitted.set(true);
    component.feedback.set('Unsaved feedback');
    component.cancelDialog();

    expect(closed).toBe(true);
    expect(component.form.value).toEqual({ apiKey: '', model: 'gpt-4.1-mini' });
    expect(component.form.pristine).toBe(true);
    expect(component.submitted()).toBe(false);
    expect(component.feedback()).toBe('');
  });
  it('loads settings then the saved-key model list on opening, without a model-load button', async () => {
    const { fixture, component, repository } = await setup();
    expect(repository.get).toHaveBeenCalledOnce();
    expect(repository.models).toHaveBeenCalledWith(undefined);
    expect(component.form.controls.model.value).toBe('gpt-4.1-mini');
    expect(
      Array.from(fixture.nativeElement.querySelectorAll('button')).some((button: any) =>
        /Load models|Refresh models/.test(button.textContent),
      ),
    ).toBe(false);
  });
  it('automatically fetches text models when the API key field loses focus', async () => {
    const { fixture, component, repository } = await setup(unconfigured);
    component.form.controls.apiKey.setValue('synthetic-new-key');
    fixture.nativeElement.querySelector('input').dispatchEvent(new Event('blur'));
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
    expect(repository.models).toHaveBeenCalledWith('synthetic-new-key');
    expect(repository.save).not.toHaveBeenCalled();
    expect(component.modelOptions().map((m) => m.id)).toEqual(['gpt-4.1-mini', 'gpt-6.2-astra']);
  });
  it('shows loading text in the model placeholder and disables Save while fetching', async () => {
    const { fixture, component, repository } = await setup();
    const pending = new Subject<{ models: string[] }>();
    repository.models.mockReturnValue(pending);
    component.form.controls.apiKey.setValue('synthetic-new-key');
    fixture.detectChanges();

    const loading = component.loadModels();
    fixture.detectChanges();
    const select = fixture.nativeElement.querySelector('select');
    const save = fixture.nativeElement.querySelector('button[type="submit"]');
    expect(select.selectedOptions[0].textContent).toContain('Loading text models');
    expect(save.matches(':disabled')).toBe(true);

    pending.next({ models: ['gpt-4.1-mini'] });
    pending.complete();
    await loading;
    fixture.detectChanges();
    expect(select.selectedOptions[0].textContent).not.toContain('Loading text models');
    expect(save.matches(':disabled')).toBe(false);
  });
  it('does not let a closed dialog replace a reopened dialog catalog', async () => {
    const pending = new Subject<typeof status>();
    const { fixture: first, repository } = await setup(status, pending);
    first.destroy();
    repository.get.mockReturnValue(of(unconfigured));
    const reopened = TestBed.createComponent(SettingsDialogComponent);
    reopened.detectChanges();
    await reopened.whenStable();
    await new Promise((resolve) => setTimeout(resolve));
    reopened.componentInstance.form.controls.apiKey.setValue('synthetic-replacement-key');
    await reopened.componentInstance.loadModels();
    repository.models.mockClear();
    pending.next(status);
    pending.complete();
    await new Promise((resolve) => setTimeout(resolve));
    expect(repository.models).not.toHaveBeenCalled();
    expect(reopened.componentInstance.store.configured()).toBe(false);
    reopened.destroy();
  });
  it('distinguishes server encryption setup failures from invalid user keys', async () => {
    const { component, repository } = await setup();
    repository.save.mockReturnValue(
      throwError(() => ({ error: { details: { reason: 'server_configuration' } } })),
    );
    component.form.controls.apiKey.setValue('synthetic-valid-key');
    await component.loadModels();
    await component.submit();
    expect(component.feedback()).toContain('administrator');
    expect(component.feedback()).toContain('encryption');
    expect(component.feedback()).not.toContain('Replace your OpenAI API key');
  });
});
