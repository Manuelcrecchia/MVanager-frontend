/** Recognize only JPEG, PNG and PDF from bytes, without converting
 * the document or changing any stored path/reference. This is not validation. */
export interface DocumentFileFormat { blob: Blob; name: string; mime: string; notice: string; }
export async function documentFileFormat(blob: Blob, name: string): Promise<DocumentFileFormat> {
  const unchanged = { blob, name, mime: blob.type, notice: '' };
  if (!blob.size || /\.p7m$/i.test(name)) return unchanged;
  const head = blob.slice(0, 12);
  let buffer: ArrayBuffer;
  try {
    buffer = typeof head.arrayBuffer === 'function' ? await head.arrayBuffer() : await new Promise<ArrayBuffer>((resolve, reject) => {
      const reader = new FileReader(); reader.onload = () => resolve(reader.result as ArrayBuffer); reader.onerror = reject; reader.readAsArrayBuffer(head);
    });
  } catch { return unchanged; }
  const b = new Uint8Array(buffer);
  let mime = '', extension = '', label = '';
  if (b[0] === 255 && b[1] === 216 && b[2] === 255) { mime = 'image/jpeg'; extension = 'jpg'; label = 'JPEG'; }
  else if ([137,80,78,71,13,10,26,10].every((v,i) => b[i] === v)) { mime = 'image/png'; extension = 'png'; label = 'PNG'; }
  else if (b[0] === 37 && b[1] === 80 && b[2] === 68 && b[3] === 70 && b[4] === 45) { mime = 'application/pdf'; extension = 'pdf'; label = 'PDF'; }
  if (!mime) return unchanged;
  const matches = extension === 'jpg' ? /\.jpe?g$/i.test(name) : name.toLowerCase().endsWith('.' + extension);
  const corrected = matches ? name : name.replace(/\.[^.]+$/, '') + '.' + extension;
  return {
    blob: blob.type === mime ? blob : new Blob([blob], { type: mime }),
    name: corrected,
    mime,
    notice: matches ? '' : `Il contenuto è ${label}, anche se il nome indica un altro formato. Il download userà l’estensione corretta.`,
  };
}
