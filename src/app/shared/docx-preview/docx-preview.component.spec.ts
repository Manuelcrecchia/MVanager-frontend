import JSZip from 'jszip';
import { DOCX_MIME, prepareDocxPreview } from './docx-preview.component';

describe('Local DOCX preview preparation', () => {
  it('removes external relationships while preserving document contents and internal images', async () => {
    const zip = new JSZip();
    zip.file('word/document.xml', '<document>Documento di prova</document>');
    zip.file('word/_rels/document.xml.rels', '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="remote" Target="https://external.invalid/private" TargetMode="External"/><Relationship Id="internal" Target="media/image.png"/></Relationships>');
    const original = await zip.generateAsync({ type: 'blob', mimeType: DOCX_MIME });
    const preview = await JSZip.loadAsync(await (await prepareDocxPreview(original)).arrayBuffer());
    const rels = await preview.file('word/_rels/document.xml.rels')!.async('string');
    expect(rels).not.toContain('external.invalid');
    expect(rels).toContain('media/image.png');
    expect(await preview.file('word/document.xml')!.async('string')).toContain('Documento di prova');
    const unchanged = await JSZip.loadAsync(await original.arrayBuffer());
    expect(await unchanged.file('word/_rels/document.xml.rels')!.async('string')).toContain('external.invalid');
  });
  it('refuses XML entities and compressed documents exceeding the expanded limit', async () => {
    const zip = new JSZip();
    zip.file('word/document.xml', '<!DOCTYPE x [<!ENTITY x "x">]><document/>');
    await expectAsync(prepareDocxPreview(await zip.generateAsync({ type: 'blob' }))).toBeRejected();
    const large = new JSZip();
    large.file('word/document.xml', '<document/>');
    large.file('word/media/too-large.bin', new Uint8Array(51 * 1024 * 1024));
    await expectAsync(prepareDocxPreview(await large.generateAsync({ type: 'blob', compression: 'DEFLATE' }))).toBeRejected();
  });
  it('reports an invalid file instead of producing an empty preview', async () => {
    await expectAsync(prepareDocxPreview(new Blob(['not a Word file']))).toBeRejected();
  });
});
