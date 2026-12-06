import { documentSelection, droppedDocuments, relativeDocumentPath } from './document-upload-selection';
describe('Document folder selection', () => {
  const file = (name: string) => new File(['fixture'], name);
  const entry = (name: string) => ({ name, isFile: true, isDirectory: false, file: (ok: (file: File) => void) => ok(file(name)) });
  const directory = (name: string, batches: any[][]) => ({ name, isFile: false, isDirectory: true, createReader: () => { let n = 0; return { readEntries: (ok: (entries: any[]) => void) => ok(batches[n++] || []) }; } });
  it('preserves empty folders and reads every batch of directory entries', async () => {
    const root = directory('ISO 9001', [Array.from({ length: 100 }, (_, i) => entry(i + '.txt')), [directory('SAMI', [[entry('prova.txt')]]), directory('Vuota', [])]]);
    const selected = await droppedDocuments({ items: [{ webkitGetAsEntry: () => root }], files: [] } as any);
    expect(selected.files.length).toBe(101);
    expect(selected.files[100].relativePath).toBe('ISO 9001/SAMI/prova.txt');
    expect(selected.directories).toEqual(['ISO 9001', 'ISO 9001/SAMI', 'ISO 9001/Vuota']);
  });
  it('preserves folder-picker paths and creates all parent directories', () => {
    const f = file('Documento.pdf'); Object.defineProperty(f, 'webkitRelativePath', { value: 'ISO 9001/SAMI/Documento.pdf' });
    expect(documentSelection([f]).directories).toEqual(['ISO 9001', 'ISO 9001/SAMI']);
  });
  it('falls back to ordinary files when directory APIs are unavailable', async () => {
    const f = file('file.txt');
    expect((await droppedDocuments({ files: [f] } as any)).files[0].file).toBe(f);
  });
  it('keeps ordinary files in a mixed selection when only the folder has an entry handle', async () => {
    const f = file('separato.txt');
    const selected = await droppedDocuments({ items: [{ getAsEntry: () => directory('Vuota', []) }, { kind: 'file', getAsFile: () => f }] } as any);
    expect(selected.directories).toEqual(['Vuota']); expect(selected.files[0].file).toBe(f);
  });
  it('rejects traversal, reserved temporary names and absolute paths', () => {
    for (const value of ['../file.pdf', '/file.pdf', 'a/../b', 'a\\b', '.mv-upload-x/file', 'a//b']) expect(() => relativeDocumentPath(value)).toThrow();
  });
});
