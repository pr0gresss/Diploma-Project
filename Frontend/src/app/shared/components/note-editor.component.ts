import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  effect,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';

import { IconComponent } from '../icon/icon.component';
import { StudyNote, StudyNoteSection } from '../models';
import {
  createMarkdownNodes,
  renderInlineMarkdown,
  renderParagraph as renderParagraphHtml,
  serializeNoteEditor,
  stripSectionNumber,
} from '../services/markdown';

export interface NoteOutlineItem {
  id: string;
  number: string;
  title: string;
}

@Component({
  selector: 'app-note-editor',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent],
  host: { '(window:scroll)': 'onScroll()' },
  templateUrl: './note-editor.component.html',
  styleUrl: './note-editor.component.scss',
})
export class NoteEditorComponent {
  readonly note = input.required<StudyNote>();

  readonly outlineChange = output<NoteOutlineItem[]>();
  readonly activeSectionChange = output<string>();
  readonly wordCountChange = output<number>();

  private readonly document = inject(DOCUMENT);
  private readonly editorRef = viewChild<ElementRef<HTMLDivElement>>('editorBody');

  private savedRange: Range | null = null;
  private activeSection = '';
  private lastNoteId: string | null = null;

  readonly bold = signal(false);
  readonly italic = signal(false);
  readonly list = signal(false);
  readonly link = signal(false);
  readonly undoReady = signal(false);
  readonly format = signal('Normal text');
  readonly formatOpen = signal(false);

  constructor() {
    effect(() => {
      const note = this.note();
      if (note.id !== this.lastNoteId) {
        this.lastNoteId = note.id;
        this.resetToolbar();
        this.savedRange = null;
        this.activeSection = '';
      }
      setTimeout(() => this.syncOutline(), 0);
    });
  }

  renderInline(value: string): string {
    return renderInlineMarkdown(value ?? '');
  }

  renderParagraph(value: string): string {
    return renderParagraphHtml(value ?? '');
  }

  renderSectionHeading(section: StudyNoteSection): string {
    return `${section.number}&nbsp;${renderInlineMarkdown(section.title ?? '')}`;
  }

  syncOutline(): void {
    const editor = this.editorRef()?.nativeElement;
    if (!editor) return;

    const sections = this.outlineNodes(editor).map((node, index) => {
      if (!node.id) node.id = `note-heading-${index + 1}`;
      const titleNode = node.classList.contains('note-section')
        ? node.querySelector<HTMLElement>('.section-heading')
        : node;
      return {
        id: node.id,
        number: `${index + 1}.`,
        title: stripSectionNumber(titleNode?.textContent ?? ''),
      };
    });

    this.outlineChange.emit(sections);
    if (!sections.some((section) => section.id === this.activeSection)) {
      this.setActiveSection(sections[0]?.id ?? '');
    }
  }

  onScroll(): void {
    const editor = this.editorRef()?.nativeElement;
    if (!editor) return;

    const editorTop = editor.getBoundingClientRect().top;
    let active = '';
    for (const node of this.outlineNodes(editor)) {
      if (!node.id) continue;
      if (node.getBoundingClientRect().top - editorTop <= 32) {
        active = node.id;
      }
    }
    if (active) this.setActiveSection(active);
  }

  onEditorInput(): void {
    const text = this.editorRef()?.nativeElement.innerText ?? '';
    const words = text.trim();
    this.wordCountChange.emit(words ? words.split(/\s+/).length : 0);
    this.undoReady.set(true);
    this.syncOutline();
  }

  onEditorPaste(event: ClipboardEvent): void {
    const editor = this.editorRef()?.nativeElement;
    if (!editor) return;

    event.preventDefault();
    const selection = this.document.getSelection();
    if (!selection?.rangeCount || !editor.contains(selection.anchorNode)) return;

    const text = event.clipboardData?.getData('text/plain');
    if (!text) return;

    const markdown = text.replace(/\r\n?/g, '\n');
    const blockPattern =
      /^\s*(?:#{1,6}\s+|>|[-*]\s+\[[ xX]\]\s+|[-*]\s+\*\*.+\*\*\s*[:—-]\s+|[-*]\s+|\d+[.)]\s+)/m;
    const isBlockPaste = /\n/.test(markdown.trimEnd()) || blockPattern.test(markdown);

    editor.focus();

    if (!isBlockPaste) {
      const inserted = this.document.execCommand(
        'insertHTML',
        false,
        renderInlineMarkdown(markdown),
      );
      if (!inserted) this.insertPlainText(editor, selection, markdown);
      this.onEditorInput();
      return;
    }

    const range = selection.getRangeAt(0);
    const paper = editor.querySelector<HTMLElement>('.note-paper') ?? editor;
    const blockSelector =
      'p, div.body-copy, h1, h2, h3, h4, h5, h6, ul, ol, dl, section.note-section';
    const section = this.closestElement(range.startContainer, '.note-section', editor);
    const reference = this.closestElement(range.startContainer, blockSelector, editor);

    range.deleteContents();

    const nodes = createMarkdownNodes(this.document, markdown);
    let activeSection = section;
    let topLevelReference = section;
    let blockReference = reference;
    let insertedSection = false;
    let lastInserted: Node | null = null;

    for (const node of nodes) {
      if (node.classList.contains('note-section')) {
        lastInserted = this.insertElementAfter(
          paper,
          node,
          topLevelReference ??
            Array.from(paper.querySelectorAll<HTMLElement>('.note-section')).at(-1) ??
            null,
        );
        topLevelReference = node;
        activeSection = node;
        insertedSection = true;
        continue;
      }

      if (insertedSection && activeSection) {
        activeSection.appendChild(node);
        lastInserted = node;
        continue;
      }

      const parent = activeSection ?? paper;
      const after =
        blockReference && blockReference !== parent && blockReference.parentElement === parent
          ? blockReference
          : null;
      lastInserted = this.insertElementAfter(parent, node, after);
      blockReference = node;
    }

    for (const checkbox of editor.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')) {
      if (checkbox.dataset['noteBound']) continue;
      checkbox.dataset['noteBound'] = 'true';
      checkbox.addEventListener('change', () => this.onEditorInput());
    }

    if (lastInserted) {
      const caret = this.document.createRange();
      caret.setStartAfter(lastInserted);
      caret.collapse(true);
      selection.removeAllRanges();
      selection.addRange(caret);
    }

    this.onEditorInput();
  }

  onEditorInteract(): void {
    const selection = this.document.getSelection();
    const editor = this.editorRef()?.nativeElement;
    if (selection?.rangeCount && editor?.contains(selection.anchorNode)) {
      this.savedRange = selection.getRangeAt(0).cloneRange();
    }
    this.syncToolbarState();
  }

  toggleBold(): void {
    this.bold.update((value) => !value);
    this.exec('bold');
  }

  toggleItalic(): void {
    this.italic.update((value) => !value);
    this.exec('italic');
  }

  toggleList(): void {
    this.list.update((value) => !value);
    this.exec('insertUnorderedList');
  }

  toggleLink(): void {
    if (this.link()) {
      this.link.set(false);
      this.exec('unlink');
      return;
    }
    const url = window.prompt('Link URL', 'https://');
    if (url) {
      this.link.set(true);
      this.exec('createLink', url);
    }
  }

  undo(): void {
    this.exec('undo');
    this.undoReady.set(false);
    this.syncToolbarState();
  }

  applyFormat(command: string, label: string): void {
    this.format.set(label);
    this.formatOpen.set(false);
    this.exec('formatBlock', command);
  }

  toggleFormatMenu(): void {
    this.formatOpen.update((open) => !open);
  }

  toggleCheck(): void {
    this.onEditorInput();
  }

  insertSuggestion(text: string): void {
    const editor = this.editorRef()?.nativeElement;
    if (!editor) return;

    editor.focus();
    const range =
      this.savedRange && editor.contains(this.savedRange.commonAncestorContainer)
        ? this.savedRange.cloneRange()
        : this.document.createRange();
    if (!this.savedRange || !editor.contains(range.commonAncestorContainer)) {
      range.selectNodeContents(editor);
      range.collapse(false);
    }
    const selection = this.document.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    if (range.toString().trim()) {
      range.deleteContents();
    }
    this.document.execCommand('insertText', false, text);
    this.savedRange = null;
    this.onEditorInput();
  }

  serialize(title: string): string {
    const editor = this.editorRef()?.nativeElement;
    return editor ? serializeNoteEditor(editor, title) : '';
  }

  plainText(): string {
    return this.editorRef()?.nativeElement.innerText.trim() ?? '';
  }

  private insertElementAfter(
    parent: HTMLElement,
    element: HTMLElement,
    after: HTMLElement | null,
  ): HTMLElement {
    const reference = after && after.parentElement === parent ? after.nextSibling : null;
    parent.insertBefore(element, reference);
    return element;
  }

  private closestElement(start: Node, selector: string, root: HTMLElement): HTMLElement | null {
    let current: Node | null = start;
    while (current && current !== root) {
      if (current.nodeType === 1 && (current as HTMLElement).matches(selector)) {
        return current as HTMLElement;
      }
      current = current.parentNode;
    }
    return null;
  }

  private insertPlainText(editor: HTMLElement, selection: Selection, text: string): void {
    const inserted = this.document.execCommand('insertText', false, text);
    if (inserted) return;

    const range = selection.rangeCount ? selection.getRangeAt(0) : this.document.createRange();
    if (!editor.contains(range.commonAncestorContainer)) {
      range.selectNodeContents(editor);
      range.collapse(false);
    }
    range.deleteContents();
    const fragment = this.document.createDocumentFragment();
    text.split('\n').forEach((line, index) => {
      if (index) fragment.appendChild(this.document.createElement('br'));
      fragment.appendChild(this.document.createTextNode(line));
    });
    const lastNode = fragment.lastChild;
    range.insertNode(fragment);
    if (lastNode) {
      range.setStartAfter(lastNode);
      range.collapse(true);
      selection.removeAllRanges();
      selection.addRange(range);
    }
  }

  private outlineNodes(editor: HTMLElement): HTMLElement[] {
    return Array.from(
      editor.querySelectorAll<HTMLElement>('.note-section, h1, h2, h3, h4, h5, h6'),
    ).filter(
      (node) =>
        !node.classList.contains('section-heading') && !node.classList.contains('doc-title'),
    );
  }

  private exec(command: string, value?: string): void {
    const editor = this.editorRef()?.nativeElement;
    if (!editor) return;

    editor.focus();
    this.document.execCommand(command, false, value);
    this.onEditorInput();
  }

  private syncToolbarState(): void {
    const query = (command: string): boolean => {
      try {
        return this.document.queryCommandState(command);
      } catch {
        return false;
      }
    };
    this.bold.set(query('bold'));
    this.italic.set(query('italic'));
    this.list.set(query('insertUnorderedList'));
  }

  private resetToolbar(): void {
    this.bold.set(false);
    this.italic.set(false);
    this.list.set(false);
    this.link.set(false);
    this.undoReady.set(false);
    this.format.set('Normal text');
  }

  private setActiveSection(id: string): void {
    if (this.activeSection === id) return;
    this.activeSection = id;
    this.activeSectionChange.emit(id);
  }
}
