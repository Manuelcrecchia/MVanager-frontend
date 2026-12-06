export interface DocumentUploadItem { file: File; relativePath: string; }
export interface DocumentUploadSelection { files: DocumentUploadItem[]; directories: string[]; }
export function relativeDocumentPath(value: string): string {
  const parts = value.split('/');
  if (!value || value.length > 1024 || parts.length > 50 || parts.some(p => !p || p === '.' || p === '..' || /[\\\x00-\x1f]/.test(p) || p.startsWith('.mv-upload-'))) throw Error('La selezione contiene un percorso non valido.');
  return value;
}
export function documentSelection(value: File[] | DocumentUploadSelection): DocumentUploadSelection {
  if (!Array.isArray(value)) return value;
  const directories = new Set<string>();
  const files = value.map(file => {
    const relativePath = relativeDocumentPath(file.webkitRelativePath || file.name), parts = relativePath.split('/');
    for (let n = 1; n < parts.length; n++) directories.add(parts.slice(0, n).join('/'));
    return { file, relativePath };
  });
  return { files, directories: [...directories] };
}
interface DropEntry { name: string; isFile: boolean; isDirectory: boolean; file?: (ok: (file: File) => void, fail: (error: unknown) => void) => void; createReader?: () => { readEntries: (ok: (entries: DropEntry[]) => void, fail: (error: unknown) => void) => void }; }
export async function droppedDocuments(data: DataTransfer): Promise<DocumentUploadSelection> {
  // Read entries before awaiting: DataTransfer is protected once the event ends.
  const items = Array.from(data.items || []);
  const nativeEntries = items.map(item => {
    const api = item as unknown as { getAsEntry?: () => DropEntry | null; webkitGetAsEntry?: () => DropEntry | null };
    return { item, entry: (api.getAsEntry || api.webkitGetAsEntry)?.call(item) };
  });
  const roots = nativeEntries.map(value => value.entry).filter((e): e is DropEntry => !!e);
  if (!roots.length) return documentSelection(Array.from(data.files || []));
  const selection: DocumentUploadSelection = { files: [], directories: [] };
  const visit = async (entry: DropEntry, parent: string): Promise<void> => {
    const relativePath = relativeDocumentPath([parent, entry.name].filter(Boolean).join('/'));
    if (selection.files.length + selection.directories.length >= 10000) throw Error('Puoi importare al massimo 10.000 elementi alla volta. Dividi la selezione.');
    if (entry.isFile && entry.file) {
      const file = await new Promise<File>((ok, fail) => entry.file!(ok, fail));
      selection.files.push({ file, relativePath });
    } else if (entry.isDirectory && entry.createReader) {
      selection.directories.push(relativePath);
      const reader = entry.createReader();
      for (;;) {
        const entries = await new Promise<DropEntry[]>((ok, fail) => reader.readEntries(ok, fail));
        if (!entries.length) break;
        for (const child of entries) await visit(child, relativePath);
      }
    } else throw Error('Il browser non riesce a leggere una cartella. Prova il pulsante Carica cartella.');
  };
  for (const entry of roots) await visit(entry, '');
  for (const value of nativeEntries) if (!value.entry && value.item.kind === 'file') {
    const file = value.item.getAsFile();
    if (file) selection.files.push({ file, relativePath: relativeDocumentPath(file.name) });
  }
  return selection;
}
