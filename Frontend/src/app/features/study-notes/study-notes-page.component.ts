import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { Router } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subscription } from 'rxjs';

import { CreateStudyNoteDialogComponent } from './create-study-note-dialog.component';
import type { CreateStudyNoteValue } from './create-study-note-dialog.component';
import { studyGuideToNote } from '../../shared/services/adapters';
import { Material, StudyGuide, StudyGuideContent } from '../../shared/services/api.models';
import { HeaderSearchService } from '../../shared/services/header-search.service';
import { StudyGuidesService } from '../../shared/services/study-guides.service';
import { WorkspaceOverviewService } from '../../shared/services/workspace-overview.service';
import { PlatformState } from '../../shared/layout/platform-state.service';
import { StudyNote } from '../../shared/models';
import { IconComponent } from '../../shared/icon/icon.component';
import { WorkspaceTabsComponent } from '../../shared/components/workspace-tabs.component';
import { LoaderComponent } from '../../shared/components/loader.component';
import { NoteEditorComponent } from '../../shared/components/note-editor.component';
import type { NoteOutlineItem } from '../../shared/components/note-editor.component';

const AI_SUGGESTION =
  'In short, a cell works like a coordinated system: each structure has its own job, and together they keep the cell alive.';

function emptyNote(): StudyNote {
  return {
    id: '',
    title: 'Study notes',
    eyebrow: 'YOUR MATERIALS',
    subtitle: 'Select a guide to begin',
    updated: '',
    sourceFiles: [],
    sections: [
      {
        id: 'empty',
        number: '1.',
        title: 'Start here',
        paragraphs: ['Upload a file and create a study guide to see it here.'],
      },
    ],
    wordCount: 0,
  };
}

@Component({
  selector: 'app-study-notes-page',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    IconComponent,
    CreateStudyNoteDialogComponent,
    WorkspaceTabsComponent,
    LoaderComponent,
    NoteEditorComponent,
  ],
  templateUrl: './study-notes-page.component.html',
  styleUrl: './study-notes-page.component.scss',
})
export class StudyNotesPageComponent {
  readonly guide = input('');
  readonly workspaceId = input('');

  private readonly document = inject(DOCUMENT);
  private readonly router = inject(Router);
  private readonly layout = inject(PlatformState);
  private readonly overview = inject(WorkspaceOverviewService);
  private readonly studyGuides = inject(StudyGuidesService);
  private readonly headerSearch = inject(HeaderSearchService);
  private readonly destroyRef = inject(DestroyRef);
  private loadSubscription?: Subscription;
  private guideSubscription?: Subscription;
  private createSubscription?: Subscription;
  private saveSubscription?: Subscription;
  private renameSubscription?: Subscription;

  private readonly editor = viewChild(NoteEditorComponent);
  private readonly renameInputRef = viewChild<ElementRef<HTMLInputElement>>('renameInput');

  readonly isWorkspaceScoped = computed(() => !!this.workspaceId());
  readonly workspaces = computed(() => this.layout.workspaces());
  readonly fileOptions = computed(() =>
    this.materials().map((material) => ({
      id: material.id,
      workspaceId: material.workspaceId,
      name: material.displayName,
    })),
  );
  readonly initialWorkspaceId = computed(
    () => this.workspaceId() || this.layout.selectedWorkspace().id,
  );
  readonly listHeading = computed(() =>
    this.isWorkspaceScoped() ? 'Study notes' : 'All study notes',
  );
  readonly listSubtitle = computed(() =>
    this.isWorkspaceScoped()
      ? 'Study guides created from the files in this workspace.'
      : 'Study guides from every workspace and material.',
  );

  readonly materials = signal<Material[]>([]);
  readonly guides = signal<StudyGuide[]>([]);
  readonly quizzesCount = signal(0);
  readonly guideQuery = signal('');
  readonly filteredGuides = computed(() => {
    const query = this.guideQuery().trim().toLowerCase();
    if (!query) return this.guides();
    return this.guides().filter((guide) =>
      `${guide.displayName} ${this.sourceName(guide)}`.toLowerCase().includes(query),
    );
  });

  private readonly activeMaterialId = signal<string | null>(null);

  readonly note = signal<StudyNote>(emptyNote());
  readonly wordCount = signal(0);
  readonly saved = signal(true);
  readonly saving = signal(false);
  readonly saveError = signal('');
  readonly activeSection = signal('empty');
  readonly outlineSections = signal<NoteOutlineItem[]>([]);
  readonly statusText = computed(() =>
    this.saving() ? 'Saving…' : this.saved() ? 'All changes saved' : 'Unsaved changes',
  );
  readonly suggestionOpen = signal(false);
  readonly suggestionText = AI_SUGGESTION;
  readonly mobileNoteMenuOpen = signal(false);
  readonly loading = signal(false);
  readonly createNoteOpen = signal(false);
  readonly creatingNote = signal(false);
  readonly createNoteError = signal('');
  readonly renaming = signal(false);
  readonly renameValue = signal('');
  readonly renamingSaving = signal(false);
  readonly renameError = signal('');

  constructor() {
    effect(() => {
      const workspaceId = this.workspaceId();
      const requestedGuideId = this.guide();
      this.loadSubscription?.unsubscribe();
      this.guideSubscription?.unsubscribe();
      this.renameSubscription?.unsubscribe();
      this.materials.set([]);
      this.guides.set([]);
      this.quizzesCount.set(0);
      this.activeMaterialId.set(null);
      this.renaming.set(false);
      this.renameValue.set('');
      this.renameError.set('');
      this.renamingSaving.set(false);
      this.mobileNoteMenuOpen.set(false);
      this.loading.set(true);

      const overview$ = workspaceId ? this.overview.load(workspaceId) : this.overview.loadAll();
      this.loadSubscription = overview$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: (overview) => {
          this.materials.set(overview.materials);
          this.guides.set(overview.guides);
          this.quizzesCount.set(overview.quizzes.length);

          if (!requestedGuideId) {
            this.note.set(emptyNote());
            this.loading.set(false);
            return;
          }

          const selected = overview.guides.find((guide) => guide.id === requestedGuideId);
          if (!selected) {
            this.note.set(emptyNote());
            this.loading.set(false);
            return;
          }

          this.activeMaterialId.set(selected.materialId);
          this.guideSubscription = this.studyGuides
            .getStudyGuide(selected.id)
            .pipe(takeUntilDestroyed(this.destroyRef))
            .subscribe({
              next: (guide) => this.applyGuide(guide, overview.materials),
              error: () => this.loading.set(false),
            });
        },
        error: () => this.loading.set(false),
      });
    });
  }

  onGuideQuery(event: Event): void {
    this.guideQuery.set((event.target as HTMLInputElement).value);
  }

  openGuide(selected: StudyGuide): void {
    this.layout.setTab('notes');
    void this.router.navigate([], { queryParams: { guide: selected.id } });
  }

  backToGuides(): void {
    void this.router.navigate([], { queryParams: { guide: null }, queryParamsHandling: 'merge' });
  }

  toggleMobileNoteMenu(): void {
    this.mobileNoteMenuOpen.update((open) => !open);
  }

  saveNoteFromMenu(): void {
    this.mobileNoteMenuOpen.set(false);
    this.saveNote();
  }

  exportNotesFromMenu(): void {
    this.mobileNoteMenuOpen.set(false);
    this.exportNotes();
  }

  startRename(): void {
    if (!this.guide()) return;
    this.mobileNoteMenuOpen.set(false);
    this.renameValue.set(this.note().title);
    this.renameError.set('');
    this.renaming.set(true);
    setTimeout(() => {
      const input = this.renameInputRef()?.nativeElement;
      input?.focus();
      input?.select();
    }, 0);
  }

  onRenameInput(event: Event): void {
    this.renameValue.set((event.target as HTMLInputElement).value);
    this.renameError.set('');
  }

  cancelRename(): void {
    if (this.renamingSaving()) return;
    this.renaming.set(false);
    this.renameValue.set('');
    this.renameError.set('');
  }

  saveRename(): void {
    const guideId = this.guide();
    const displayName = this.renameValue().trim();
    if (!guideId || this.renamingSaving()) return;

    if (!displayName) {
      this.renameError.set('Enter a name for this note.');
      return;
    }

    if (displayName === this.note().title.trim()) {
      this.cancelRename();
      return;
    }

    this.renameError.set('');
    this.renamingSaving.set(true);
    this.renameSubscription?.unsubscribe();
    this.renameSubscription = this.studyGuides
      .renameStudyGuide(guideId, displayName)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (updated) => {
          this.renamingSaving.set(false);
          this.renaming.set(false);
          this.note.update((note) => ({
            ...note,
            title: updated.displayName,
            updated: new Date(updated.updatedAt).toLocaleDateString(),
          }));
          this.guides.update((list) =>
            list.map((item) =>
              item.id === updated.id
                ? { ...item, displayName: updated.displayName, updatedAt: updated.updatedAt }
                : item,
            ),
          );
          this.headerSearch.reset();
        },
        error: () => {
          this.renamingSaving.set(false);
          this.renameError.set('Could not rename this note. Try again.');
        },
      });
  }

  sourceName(selected: StudyGuide): string {
    return (
      this.materials().find((material) => material.id === selected.materialId)?.displayName ??
      'Uploaded material'
    );
  }

  workspaceFor(selected: StudyGuide): string {
    const workspaceId = this.materials().find(
      (material) => material.id === selected.materialId,
    )?.workspaceId;
    return (
      (workspaceId && this.workspaces().find((workspace) => workspace.id === workspaceId)?.name) ||
      'Unknown workspace'
    );
  }

  guideUpdated(selected: StudyGuide): string {
    return new Date(selected.updatedAt).toLocaleDateString();
  }

  jumpToSection(section: { id: string }): void {
    this.activeSection.set(section.id);
    const target = this.document.getElementById(section.id);
    target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    target?.focus({ preventScroll: true });
  }

  onWordCountChange(count: number): void {
    this.wordCount.set(count);
    this.markSaved();
  }

  toggleSuggestion(): void {
    this.suggestionOpen.update((value) => !value);
  }

  insertSuggestion(): void {
    this.editor()?.insertSuggestion(this.suggestionText);
    this.suggestionOpen.set(false);
  }

  exportNotes(): void {
    const note = this.note();
    const body = this.editor()?.plainText() ?? '';
    const lines = [note.title, '', body];
    if (note.sourceFiles.length) {
      lines.push('', 'Source documents:');
      note.sourceFiles.forEach((file) => lines.push(`• ${file.name} (${file.pages})`));
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = this.document.createElement('a');
    anchor.href = url;
    anchor.download = `${note.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.txt`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  openCreateNote(): void {
    this.createNoteError.set('');
    this.createNoteOpen.set(true);
  }

  closeCreateNote(): void {
    if (this.creatingNote()) return;
    this.createNoteOpen.set(false);
    this.createNoteError.set('');
  }

  confirmCreateNote(value: CreateStudyNoteValue): void {
    if (this.creatingNote()) return;

    const { title, workspaceId, materialId } = value;
    const material = this.materials().find(
      (item) => item.id === materialId && item.workspaceId === workspaceId,
    );
    if (!material) {
      this.createNoteError.set('Choose a file in the selected workspace.');
      return;
    }

    const content = `# ${title}\n\nWrite your first idea here…`;
    this.createNoteError.set('');
    this.creatingNote.set(true);
    this.createSubscription?.unsubscribe();
    this.createSubscription = this.studyGuides
      .createStudyGuide(material.id, { displayName: title, content })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (guide) => {
          this.creatingNote.set(false);
          this.createNoteOpen.set(false);
          this.applyGuide({ ...guide, content }, this.materials());
          void this.router.navigate([], { queryParams: { guide: guide.id } });
        },
        error: () => {
          this.creatingNote.set(false);
          this.createNoteError.set('Could not create the study note. Try again.');
        },
      });
  }

  saveNote(): void {
    const guideId = this.guide();
    if (!guideId || this.saving()) return;

    this.saveError.set('');
    this.saving.set(true);
    this.saveSubscription?.unsubscribe();
    this.saveSubscription = this.studyGuides
      .updateStudyGuideContent(guideId, {
        content: this.editor()?.serialize(this.note().title) ?? '',
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.saved.set(true);
          this.editor()?.syncOutline();
        },
        error: () => {
          this.saving.set(false);
          this.saveError.set('Could not save this note. Try again.');
        },
      });
  }

  private applyGuide(guide: StudyGuideContent, materials: Material[]): void {
    const material = materials.find((item) => item.id === guide.materialId);
    const note = studyGuideToNote(
      guide,
      material ? [{ name: material.displayName, pages: 'Uploaded material' }] : [],
    );
    this.activeMaterialId.set(guide.materialId);
    this.note.set(note);
    this.wordCount.set(note.wordCount);
    this.renaming.set(false);
    this.renameValue.set('');
    this.renameError.set('');
    this.renamingSaving.set(false);
    this.outlineSections.set([]);
    this.activeSection.set('');
    this.saved.set(true);
    this.saving.set(false);
    this.saveError.set('');
    this.suggestionOpen.set(false);
    this.mobileNoteMenuOpen.set(false);
    this.loading.set(false);
  }

  private markSaved(): void {
    this.saved.set(false);
    this.saveError.set('');
  }
}
