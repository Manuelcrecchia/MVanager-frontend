describe('PDF pages inside responsive application content', () => {
  it('preserves both dimensions while allowing PDF overflow, without unbounding other media', () => {
    const frame = document.createElement('iframe');
    frame.style.cssText = 'width:390px;height:900px;border:0';
    document.body.appendChild(frame);
    const doc = frame.contentDocument!;
    const style = doc.createElement('style');
    style.textContent = Array.from(document.styleSheets).flatMap(sheet => {
      try { return Array.from(sheet.cssRules, rule => rule.cssText); } catch { return []; }
    }).join('\n');
    doc.head.appendChild(style);
    try {
      for (const tag of ['ngx-extended-pdf-viewer', 'app-mobile-pdf-viewer']) {
        doc.body.innerHTML = `<app-root style="display:block;width:360px">
          <div class="viewport" style="width:360px;height:500px;overflow:auto">
            <${tag} style="display:block;width:100%;height:100%">
              <div class="pdfViewer"><div class="page"><div class="canvasWrapper"><canvas></canvas></div></div></div>
            </${tag}>
          </div>
          <img width="900" height="600" alt="Responsive application media" />
        </app-root>`;
        const canvas = doc.querySelector('canvas')!;
        const page = doc.querySelector<HTMLElement>('.page')!;
        const wrapper = doc.querySelector<HTMLElement>('.canvasWrapper')!;
        for (const zoom of [1, 2]) {
          const width = 350 * zoom, height = 495 * zoom;
          for (const element of [page, wrapper, canvas]) {
            element.style.width = `${width}px`;
            element.style.height = `${height}px`;
          }
          canvas.width = width;
          canvas.height = height;
          const rect = canvas.getBoundingClientRect();
          expect(rect.width).withContext(`${tag} canvas width at ${zoom}x`).toBeCloseTo(width, 0);
          expect(rect.height).withContext(`${tag} canvas height at ${zoom}x`).toBeCloseTo(height, 0);
          expect(rect.width / rect.height).toBeCloseTo(canvas.width / canvas.height, 3);
        }
        expect(doc.querySelector('.viewport')!.scrollWidth).toBeGreaterThan(360);
        expect(doc.querySelector('img')!.getBoundingClientRect().width).toBeLessThanOrEqual(360);
      }
    } finally { frame.remove(); }
  });
});
