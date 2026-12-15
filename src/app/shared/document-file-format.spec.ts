import { documentFileFormat } from './document-file-format';

describe('Document content and extension', () => {
  const jpeg = new Uint8Array([255,216,255,224,0,1,2,3]);
  it('opens JPEG bytes labelled PDF as an image and downloads with the correct suffix', async () => {
    const source = new Blob([jpeg], { type: 'application/pdf' });
    const result = await documentFileFormat(source, 'Scansione.pdf');
    expect(result.mime).toBe('image/jpeg');expect(result.name).toBe('Scansione.jpg');
    expect(result.notice).toContain('JPEG');expect(result.blob.type).toBe('image/jpeg');
    expect(new Uint8Array(await result.blob.arrayBuffer())).toEqual(jpeg);
  });
  it('retains a valid JPEG filename including uppercase and accents', async () => {
    const result = await documentFileFormat(new Blob([jpeg], { type: 'application/octet-stream' }), 'foto città.JPEG');
    expect(result.name).toBe('foto città.JPEG');expect(result.notice).toBe('');expect(result.mime).toBe('image/jpeg');
  });
  it('does not turn a filename or declared MIME into proof of image content', async () => {
    const blob = new Blob(['not an image'], { type: 'application/pdf' });
    const result = await documentFileFormat(blob, 'Sconosciuto.pdf');
    expect(result.blob).toBe(blob);expect(result.name).toBe('Sconosciuto.pdf');expect(result.notice).toBe('');
  });
  it('preserves signed containers and empty files', async () => {
    const source = new Blob([jpeg], { type: 'application/pkcs7-mime' });
    expect((await documentFileFormat(source, 'firmato.p7m')).blob).toBe(source);
    expect((await documentFileFormat(new Blob(), 'vuoto.pdf')).name).toBe('vuoto.pdf');
  });
  it('handles a PDF with an image extension without converting its bytes', async () => {
    const result = await documentFileFormat(new Blob(['%PDF-1.7\n'],{type:'image/jpeg'}),'verbale.jpeg');
    expect(result.name).toBe('verbale.pdf');expect(result.mime).toBe('application/pdf');
  });
  it('uses FileReader on older WebViews without Blob.arrayBuffer', async () => {
    const original = Blob.prototype.arrayBuffer;
    try {
      (Blob.prototype as any).arrayBuffer = undefined;
      expect((await documentFileFormat(new Blob([jpeg]), 'scan.pdf')).mime).toBe('image/jpeg');
    } finally { Blob.prototype.arrayBuffer = original; }
  });
});
