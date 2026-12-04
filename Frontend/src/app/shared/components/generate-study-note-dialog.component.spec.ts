import { HttpErrorResponse } from '@angular/common/http';
import { PlatformState } from '../layout/platform-state.service';
import { TestBed } from '@angular/core/testing';
import { of, Subject, throwError } from 'rxjs';
import { vi } from 'vitest';
import { GenerateStudyNoteDialogComponent } from './generate-study-note-dialog.component';
import { StudyGuidesService } from '../services/study-guides.service';
import { Material, StudyGuide } from '../services/api.models';

describe('Study note generation dialog', () => {
  const materials = [
    { id: 'a', displayName: 'First', processingStatus: 'READY' },
    { id: 'b', displayName: 'Second', processingStatus: 'READY' },
    { id: 'c', displayName: 'Processing', processingStatus: 'PROCESSING' },
  ] as Material[];
  async function setup() {
    Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
      configurable: true,
      value: vi.fn(),
    });
    const generateStudyGuide = vi.fn().mockReturnValue(of({ id: 'guide' }));
    await TestBed.configureTestingModule({
      imports: [GenerateStudyNoteDialogComponent],
      providers: [
        { provide: StudyGuidesService, useValue: { generateStudyGuide } },
        { provide: PlatformState, useValue: { openSettings: vi.fn() } },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(GenerateStudyNoteDialogComponent);
    fixture.componentRef.setInput('materials', materials);
    fixture.detectChanges();
    return { fixture, component: fixture.componentInstance, generateStudyGuide };
  }
  it('requires explicit selection and excludes unprocessed documents', async () => {
    const { component, generateStudyGuide } = await setup();
    await component.submit(new Event('submit'));
    expect(generateStudyGuide).not.toHaveBeenCalled();
    component.selected.set(['b', 'c']);
    await component.submit(new Event('submit'));
    expect(generateStudyGuide).toHaveBeenCalledExactlyOnceWith('b');
  });
  it('retries only remaining documents after partial success', async () => {
    const { component, generateStudyGuide } = await setup();
    component.selected.set(['a', 'b']);
    generateStudyGuide
      .mockReturnValueOnce(of({ id: 'one' }))
      .mockReturnValueOnce(throwError(() => new Error('Unavailable')))
      .mockReturnValueOnce(of({ id: 'two' }));
    await component.submit(new Event('submit'));
    expect(component.completedIds()).toEqual(['a']);
    expect(component.error()).toContain('Completed notes are saved');
    await component.submit(new Event('submit'));
    expect(generateStudyGuide.mock.calls.map((call) => call[0])).toEqual(['a', 'b', 'b']);
  });
  it('offers Settings recovery when the user has no API key', async () => {
    const { fixture, component, generateStudyGuide } = await setup();
    generateStudyGuide.mockReturnValue(
      throwError(
        () => new HttpErrorResponse({ status: 503, error: { details: { reason: 'key_missing' } } }),
      ),
    );
    component.selected.set(['a']);
    await component.submit(new Event('submit'));
    fixture.detectChanges();
    expect(component.needsAiSettings()).toBe(true);
    component.openAiSettings();
    expect(TestBed.inject(PlatformState).openSettings).toHaveBeenCalledOnce();
  });
  it('prevents duplicate requests while generation is pending', async () => {
    const { component, generateStudyGuide } = await setup();
    component.selected.set(['a']);
    const pending = new Subject<StudyGuide>();
    generateStudyGuide.mockReturnValue(pending);
    const first = component.submit(new Event('submit'));
    await component.submit(new Event('submit'));
    expect(generateStudyGuide).toHaveBeenCalledTimes(1);
    pending.next({ id: 'guide' } as StudyGuide);
    pending.complete();
    await first;
  });
});
