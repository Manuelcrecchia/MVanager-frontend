import { of, throwError } from 'rxjs';
import { uploadDocumentBatch } from './document-upload-batch';
import { documentSelection } from './document-upload-selection';
describe('Document upload conflicts', () => {
  const conflict = (token = 'version-a', canReplace = true) => throwError(() => ({ status: 409, error: { code: 'DOCUMENT_NAME_CONFLICT', conflictToken: token, canReplace } }));
  const files = () => documentSelection(['a.pdf', 'b.pdf', 'c.pdf'].map(n => new File([n], n)));
  it('applies keep-both to all conflicts while still uploading nonconflicting files', async () => {
    const responses = [conflict(), of({}), conflict(), of({}), of({})];
    const http = { post: jasmine.createSpy().and.callFake(() => responses.shift()) };
    const popup = { documentConflict: jasmine.createSpy().and.resolveTo({ action: 'keep-both', applyToAll: true }) };
    const result = await uploadDocumentBatch(http as any, popup as any, '/documents/upload', { folder: 'Contratti' }, files());
    expect(result.uploaded).toBe(3); expect(popup.documentConflict).toHaveBeenCalledTimes(1);
    expect(http.post.calls.argsFor(1)[1].get('conflictAction')).toBe('keep-both');
    expect(http.post.calls.argsFor(3)[1].get('conflictToken')).toBe('version-a');
    expect(http.post.calls.argsFor(0)[1].get('uploadAttemptId')).toBe(http.post.calls.argsFor(1)[1].get('uploadAttemptId'));
    expect(http.post.calls.argsFor(0)[1].get('uploadAttemptId')).not.toBe(http.post.calls.argsFor(2)[1].get('uploadAttemptId'));
  });
  it('asks again if another writer changed the file after the replacement choice', async () => {
    const responses = [conflict(), conflict('version-b'), of({})];
    const http = { post: jasmine.createSpy().and.callFake(() => responses.shift()) };
    const popup = { documentConflict: jasmine.createSpy().and.resolveTo({ action: 'replace', applyToAll: true }) };
    await uploadDocumentBatch(http as any, popup as any, '/documents/upload', {}, documentSelection([new File(['x'], 'a.pdf')]));
    expect(popup.documentConflict).toHaveBeenCalledTimes(2);
    expect(http.post.calls.argsFor(2)[1].get('conflictToken')).toBe('version-b');
  });
  it('skips only conflicting files and preserves folder destinations', async () => {
    const http = { post: jasmine.createSpy().and.returnValues(of({}), conflict(), of({})) };
    const popup = { documentConflict: jasmine.createSpy().and.resolveTo({ action: 'skip', applyToAll: true }) };
    const batch = { files: [{ file: new File(['a'], 'a.pdf'), relativePath: 'ISO 9001/a.pdf' }, { file: new File(['b'], 'b.pdf'), relativePath: 'ISO 9001/b.pdf' }], directories: ['ISO 9001'] };
    const result = await uploadDocumentBatch(http as any, popup as any, '/documents/upload', { folder: 'Archivio' }, batch);
    expect(result.skipped).toBe(1); expect(result.uploaded).toBe(1);
    expect(http.post.calls.argsFor(0)[1]).toEqual(jasmine.objectContaining({ folder: 'Archivio/ISO 9001', merge: true }));
    expect(http.post.calls.argsFor(2)[1].get('folder')).toBe('Archivio/ISO 9001');
  });
  it('does not reuse a replace-all choice on a protected file', async () => {
    const responses = [conflict(), of({}), conflict('protected', false), of({}), of({})];
    const http = { post: jasmine.createSpy().and.callFake(() => responses.shift()) };
    const popup = { documentConflict: jasmine.createSpy().and.returnValues(Promise.resolve({ action: 'replace', applyToAll: true }), Promise.resolve({ action: 'keep-both', applyToAll: false })) };
    await uploadDocumentBatch(http as any, popup as any, '/documents/upload', {}, files());
    expect(popup.documentConflict).toHaveBeenCalledTimes(2);
  });
});
