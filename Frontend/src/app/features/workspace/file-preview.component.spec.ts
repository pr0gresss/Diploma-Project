import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { toWorkspaceFile } from '../../shared/services/adapters';
import { MaterialsService } from '../../shared/services/materials.service';
import { FilePreviewComponent, renderMarkdownPreview } from './file-preview.component';
import type { Material } from '../../shared/services/api.models';

function file(ext: string) {
  return toWorkspaceFile({
    id: 'm',
    originalFilename: 'Original.' + ext,
    displayName: 'Lecture',
    sizeBytes: 12,
    createdAt: '2026-01-01',
    processingStatus: 'FAILED',
  } as Material);
}
describe('Workspace file preview', () => {
  it.each([
    ['pdf', 'PDF'],
    ['DOC', 'DOC'],
    ['docx', 'DOC'],
    ['ppt', 'PPT'],
    ['PPTX', 'PPT'],
    ['txt', 'TXT'],
    ['md', 'MD'],
    ['csv', 'CSV'],
  ])('recognizes %s', (ext, kind) => {
    expect(file(ext)).toMatchObject({ kind, name: 'Lecture', originalFilename: 'Original.' + ext });
  });
  it('escapes markup and preserves headings and code', () => {
    const html = renderMarkdownPreview(
      '# Topic\n<script>alert(1)</script>\n\x60\x60\x60\n<b>\n\x60\x60\x60',
    );
    expect(html).toContain('<h1>Topic</h1>');
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;b>');
  });
  async function open(ext: string, content?: string) {
    TestBed.configureTestingModule({
      providers: [
        {
          provide: MaterialsService,
          useValue: {
            readFile: () =>
              content ? of({ text: async () => content }) : throwError(() => new Error()),
            getMaterialText: () => of('Extracted text'),
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(FilePreviewComponent);
    fixture.componentRef.setInput('file', file(ext));
    const dialog = fixture.nativeElement.querySelector('dialog');
    Object.defineProperties(dialog, { showModal: { value: vi.fn() }, close: { value: vi.fn() } });
    fixture.detectChanges();
    await fixture.whenStable();
    return fixture;
  }
  it('closes on a backdrop click and stays open for clicks inside the dialog', async () => {
    const fixture = await open('txt', 'Preview');
    const dialog = fixture.componentInstance.dialog().nativeElement;
    const closed = vi.fn();
    fixture.componentInstance.closed.subscribe(closed);
    vi.spyOn(dialog, 'getBoundingClientRect').mockReturnValue(new DOMRect(100, 50, 600, 400));

    dialog.querySelector('header')!.click();
    dialog.dispatchEvent(new MouseEvent('click', { clientX: 120, clientY: 80 }));
    expect(closed).not.toHaveBeenCalled();

    dialog.dispatchEvent(new MouseEvent('click', { clientX: 80, clientY: 100 }));
    expect(closed).toHaveBeenCalledOnce();
  });

  it('offers extracted text for unavailable slide previews', async () => {
    const fixture = await open('pptx');
    await vi.waitFor(() => expect(fixture.componentInstance.text()).toBe('Extracted text'));
    expect(fixture.componentInstance.fallback()).toBe(true);
  });
  it('paginates CSV and preserves quoted fields', async () => {
    const fixture = await open('csv', 'name,value\n' + 'a,"1,2"\n'.repeat(51));
    const viewer = fixture.componentInstance;
    await vi.waitFor(() => expect(viewer.count()).toBe(2));
    expect(viewer.rows()[1]).toEqual(['a', '1,2']);
    viewer.move(1);
    expect(viewer.rows().length).toBe(2);
  });
});
