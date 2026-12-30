import {
  AfterViewInit,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import type { PDFDocumentProxy, PDFDocumentLoadingTask, PDFWorker, RenderTask } from 'pdfjs-dist';
import { MaterialsService } from '../../shared/services/materials.service';
import { WorkspaceFile } from '../../shared/models';
import { renderInlineMarkdown } from '../../shared/services/markdown';

export function renderMarkdownPreview(source: string) {
  let code = false;
  return source
    .split(/\r?\n/)
    .map((line) => {
      if (line.startsWith('```')) {
        code = !code;
        return code ? '<pre><code>' : '</code></pre>';
      }
      if (code) return line.replaceAll('&', '&amp;').replaceAll('<', '&lt;') + '\n';
      const heading = line.match(/^(#{1,6})\s+(.+)/);
      if (heading) {
        const level = heading[1].length;
        return '<h' + level + '>' + renderInlineMarkdown(heading[2]) + '</h' + level + '>';
      }
      return renderInlineMarkdown(line.replace(/^[-*+]\s+/, '• ')) + '<br>';
    })
    .join('');
}

@Component({
  selector: 'app-file-preview',
  templateUrl: './file-preview.component.html',
  styleUrl: './file-preview.component.scss',
})
export class FilePreviewComponent implements AfterViewInit {
  readonly file = input.required<WorkspaceFile>();
  readonly downloadError = input('');
  readonly closed = output<void>();
  readonly download = output<void>();
  readonly missing = output<void>();
  readonly busy = signal(true);
  readonly error = signal('');
  readonly text = signal('');
  readonly markdown = signal('');
  readonly fallback = signal(false);
  readonly page = signal(1);
  readonly count = signal(0);
  readonly zoom = signal(100);
  readonly rows = signal<string[][]>([]);
  readonly truncated = signal(false);
  readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private readonly materials = inject(MaterialsService);
  private readonly destroy = inject(DestroyRef);
  private pdf?: PDFDocumentProxy;
  private port?: Worker;
  private pdfWorker?: PDFWorker;
  private task?: PDFDocumentLoadingTask;
  private rendering?: RenderTask;
  private revision = 0;
  private csv: string[][] = [];

  onDialogClick(event: MouseEvent) {
    const dialog = this.dialog().nativeElement;
    if (event.target !== dialog) return;

    const { left, right, top, bottom } = dialog.getBoundingClientRect();
    const { clientX: x, clientY: y } = event;
    if (x < left || x >= right || y < top || y >= bottom) this.closed.emit();
  }

  ngAfterViewInit() {
    const dialog = this.dialog().nativeElement;
    dialog.showModal();
    this.destroy.onDestroy(() => {
      dialog.close();
      this.release();
    });
    void this.load();
  }

  private release() {
    this.revision++;
    this.rendering?.cancel();
    const { task, port, pdfWorker } = this;
    this.port = undefined;
    this.pdfWorker = undefined;
    void Promise.resolve(task?.destroy()).finally(() => {
      pdfWorker?.destroy();
      port?.terminate();
    });
    this.pdf = undefined;
    this.task = undefined;
  }

  async load() {
    this.release();
    this.error.set('');
    this.busy.set(true);
    this.rows.set([]);
    this.markdown.set('');
    this.text.set('');
    this.count.set(0);
    this.page.set(1);
    this.fallback.set(false);
    const { id, kind } = this.file();
    try {
      const blob = await firstValueFrom(
        this.materials.readFile(id, 'preview').pipe(takeUntilDestroyed(this.destroy)),
      );
      if (this.destroy.destroyed) return;
      if (kind === 'DOC' || kind === 'PPT' || kind === 'PDF') {
        const lib = await import('pdfjs-dist');
        const data = await blob.arrayBuffer();
        if (this.destroy.destroyed) return;
        this.port = new Worker(new URL('./pdf.worker', import.meta.url), { type: 'module' });
        this.pdfWorker = lib.PDFWorker.create({ port: this.port });
        this.task = lib.getDocument({ data, worker: this.pdfWorker });
        this.task.onPassword = () => {
          void this.task?.destroy();
          this.error.set('Password-protected file. Download it to open it.');
          this.busy.set(false);
        };
        this.pdf = await this.task.promise;
        this.count.set(this.pdf.numPages);
        await this.draw();
      } else {
        const content = await blob.text();
        if (!content.trim()) throw Error();
        if (kind === 'CSV') {
          const papa = await import('papaparse');
          const result = papa.default.parse<string[]>(content, {
            skipEmptyLines: true,
            preview: 10002,
          });
          if (result.data.some((row) => row.length > 256)) {
            this.text.set(content);
            return;
          }
          this.csv = result.data.slice(0, 10001);
          this.truncated.set(result.data.length > 10001);
          this.count.set(Math.max(1, Math.ceil((this.csv.length - 1) / 50)));
          this.showRows();
        } else if (kind === 'MD' && content.length <= 200000) {
          this.markdown.set(renderMarkdownPreview(content));
        } else this.text.set(content);
      }
    } catch (error) {
      if (this.destroy.destroyed || this.error()) return;
      if (error instanceof HttpErrorResponse && error.status === 404) {
        this.missing.emit();
        return;
      }
      if (kind === 'DOC' || kind === 'PPT') {
        try {
          const text = await firstValueFrom(
            this.materials.getMaterialText(id).pipe(takeUntilDestroyed(this.destroy)),
          );
          this.release();
          this.count.set(0);
          this.fallback.set(true);
          this.text.set(text);
          return;
        } catch {
          /* Keep the original downloadable. */
        }
      }
      this.error.set('Preview unavailable. Try again or download the original file.');
    } finally {
      this.busy.set(false);
    }
  }

  private showRows() {
    const start = 1 + (this.page() - 1) * 50;
    this.rows.set(this.csv.length ? [this.csv[0], ...this.csv.slice(start, start + 50)] : []);
  }
  move(delta: number) {
    const page = this.page() + delta;
    if (page < 1 || page > this.count() || this.busy()) return;
    this.page.set(page);
    if (this.pdf) void this.draw();
    else this.showRows();
  }
  scale(value: number) {
    this.zoom.set(value);
    void this.draw();
  }
  async draw() {
    const pdf = this.pdf;
    if (!pdf) return;
    const rev = ++this.revision;
    this.rendering?.cancel();
    try {
      const page = await pdf.getPage(this.page());
      if (rev !== this.revision) return;
      const canvas = this.canvas().nativeElement;
      const area = canvas.parentElement!;
      const base = page.getViewport({ scale: 1 });
      const width = (Math.max(100, area.clientWidth - 32) * this.zoom()) / 100;
      const scale = Math.min(
        (width / base.width) * Math.min(window.devicePixelRatio || 1, 2),
        Math.sqrt(12000000 / (base.width * base.height)),
        8192 / Math.max(base.width, base.height),
      );
      const viewport = page.getViewport({ scale });
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      canvas.style.width = width + 'px';
      area.scrollTop = 0;
      this.rendering = page.render({ canvas, viewport });
      await this.rendering.promise;
    } catch {
      if (rev === this.revision)
        this.error.set('Cannot display this page. Download the file to open it.');
    }
  }
}
