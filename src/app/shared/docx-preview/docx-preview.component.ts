import { CommonModule } from '@angular/common';
import { Component, ElementRef, Input, OnChanges, OnDestroy, ViewChild } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import JSZip from 'jszip';

export const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

/** Work only on a preview copy; the original remains downloadable unchanged. */
export async function prepareDocxPreview(blob: Blob): Promise<Blob> {
  if (blob.size > 20 * 1024 * 1024) throw new Error('Il documento è troppo grande per l’anteprima. Puoi scaricare l’originale.');
  const zip = await JSZip.loadAsync(await blob.arrayBuffer());
  const files = Object.values(zip.files).filter(file => !file.dir);
  if (files.length > 2000 || !zip.file('word/document.xml')) throw new Error('Documento Word non valido o troppo complesso.');
  let expanded = 0;
  for (const file of files) {
    const size = Number((file as any)._data?.uncompressedSize);
    if (!Number.isFinite(size) || size < 0) throw new Error('Documento Word non valido.');
    expanded += size;
    if (expanded > 50 * 1024 * 1024) throw new Error('Il documento è troppo grande per l’anteprima. Puoi scaricare l’originale.');
    if (/\.(xml|rels)$/i.test(file.name)) {
      if (size > 10 * 1024 * 1024) throw new Error('Documento Word troppo complesso per l’anteprima.');
      const text = await file.async('string');
      if (/<!DOCTYPE|<!ENTITY/i.test(text)) throw new Error('Il documento contiene elementi non supportati dall’anteprima.');
      if (file.name.endsWith('.rels')) {
        const document = new DOMParser().parseFromString(text, 'application/xml');
        if (document.getElementsByTagName('parsererror').length) throw new Error('Documento Word non valido.');
        for (const relation of Array.from(document.getElementsByTagNameNS('*', 'Relationship'))) {
          if (relation.getAttribute('TargetMode')?.toLowerCase() === 'external') relation.remove();
        }
        zip.file(file.name, new XMLSerializer().serializeToString(document));
      }
    }
  }
  return zip.generateAsync({ type: 'blob', mimeType: DOCX_MIME });
}

@Component({
  selector: 'app-docx-preview',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './docx-preview.component.html',
  styles: [':host{display:block;position:relative;min-width:0;height:70vh;min-height:320px} iframe{width:100%;height:calc(100% - 24px);border:0;background:#eef2f6} small{display:block;padding:4px 10px;color:#526477;background:#fff} .word-status{position:absolute;inset:0;z-index:1;display:grid;place-content:center;margin:0;padding:24px;text-align:center;background:#eef2f6;color:#234d76} .word-error{position:static;color:#982832}'],
})
export class DocxPreviewComponent implements OnChanges, OnDestroy {
  @Input() blob: Blob | null = null;
  @Input() name = '';
  @ViewChild('frame') frame?: ElementRef<HTMLIFrameElement>;
  loading = true;
  error = '';
  private loaded = false;
  private generation = 0;
  readonly shell = this.sanitizer.bypassSecurityTrustHtml(
    '<!doctype html><html><head><meta charset="utf-8">' +
    '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data: blob:; style-src \'unsafe-inline\'; font-src \'none\';">' +
    '<style>html,body{margin:0;min-width:0;background:#eef2f6}.docx-wrapper{padding:10px!important;background:#eef2f6!important}.docx-wrapper>section{width:100%!important;min-width:0!important;max-width:900px;padding:24px!important;box-sizing:border-box}table{max-width:100%}img{max-width:100%;height:auto}</style></head><body></body></html>',
  );
  constructor(private sanitizer: DomSanitizer) {}
  ngOnChanges(): void { this.generation++; this.loading = true; this.error = ''; void this.render(); }
  ready(): void { this.loaded = true; void this.render(); }
  ngOnDestroy(): void { this.generation++; this.loaded = false; }
  private async render(): Promise<void> {
    const document = this.frame?.nativeElement.contentDocument;
    if (!this.loaded || !document || !this.blob) return;
    const current = ++this.generation;
    const content = document.createElement('div'), styles = document.createElement('div');
    styles.hidden = true;
    document.body.replaceChildren(styles, content);
    try {
      const preview = await prepareDocxPreview(this.blob);
      if (current !== this.generation) return;
      const { renderAsync } = await import('docx-preview');
      if (current !== this.generation) return;
      await renderAsync(preview, content, styles, {
        renderAltChunks: false, renderComments: false, ignoreFonts: true,
        useBase64URL: true, ignoreWidth: true, ignoreHeight: true,
      });
      if (current !== this.generation) return;
      for (const element of Array.from(content.querySelectorAll('script,iframe,object,embed,link,meta,form'))) element.remove();
      for (const element of Array.from(content.querySelectorAll('*'))) {
        for (const attribute of Array.from(element.attributes)) {
          if (/^on/i.test(attribute.name) || (attribute.name === 'href' && !attribute.value.startsWith('#'))) element.removeAttribute(attribute.name);
        }
      }
      if (!content.textContent?.trim() && !content.querySelector('img')) throw new Error('Questo documento non contiene elementi visualizzabili.');
      this.loading = false;
    } catch (error: any) {
      if (current !== this.generation) return;
      this.loading = false;
      this.error = error?.message?.startsWith('Il documento') || error?.message?.startsWith('Documento Word') || error?.message?.startsWith('Questo documento')
        ? error.message : 'Impossibile preparare l’anteprima Word.';
      content.replaceChildren(); styles.replaceChildren();
    }
  }
}
