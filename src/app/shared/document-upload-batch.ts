import { operationId } from '../offline/offline-codec';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { PopupServiceService } from '../componenti/popup/popup-service.service';
import { DocumentConflictChoice } from './document-conflict-dialog.component';
import { DocumentUploadSelection, relativeDocumentPath } from './document-upload-selection';
import { documentUploadError } from './document-upload-limits';
export interface DocumentUploadResult { uploaded: number; skipped: number; failed: string[]; directories: number; }
export async function uploadDocumentBatch(http: HttpClient, popup: PopupServiceService, endpoint: string, fields: Record<string, string>, selection: DocumentUploadSelection): Promise<DocumentUploadResult> {
  const result: DocumentUploadResult = { uploaded: 0, skipped: 0, failed: [], directories: 0 };
  const join = (relative: string) => [fields['folder'], relative].filter(Boolean).join('/');
  const blocked: string[] = [];
  const batchId = operationId(); let ordinal = 0;
  let policy: DocumentConflictChoice | undefined;
  for (const directory of [...new Set(selection.directories)].sort((a, b) => a.split('/').length - b.split('/').length)) {
    try {
      relativeDocumentPath(directory);
      await firstValueFrom(http.post(endpoint.replace(/\/upload$/, '/createFolder'), { ...fields, folder: join(directory), merge: true, uploadAttemptId: batchId }, { headers: new HttpHeaders({ 'X-Skip-Global-Error-Popup': '1' }) }));
      result.directories++;
    } catch (error) { blocked.push(directory); result.failed.push(`${directory}: ${documentUploadError(error, 'Impossibile creare la cartella')}`); }
  }
  for (const item of selection.files) {
    const attemptId = batchId + ':' + ordinal++;
    let action: DocumentConflictChoice['action'] | undefined, conflictToken = '', retries = 0;
    try {
      const relative = relativeDocumentPath(item.relativePath);
      if (relative.split('/').pop() !== item.file.name) throw Error('Nome file e percorso non corrispondenti.');
      if (blocked.some(dir => relative.startsWith(dir + '/'))) throw Error('Cartella non disponibile.');
      const folder = join(relative.split('/').slice(0, -1).join('/'));
      for (;;) {
        const form = new FormData();
        for (const [key, value] of Object.entries({ ...fields, folder })) form.append(key, value);
        form.append('document', item.file);
        form.append('documentName', item.file.name);
        form.append('uploadAttemptId', attemptId);
        if (action) form.append('conflictAction', action);
        if (conflictToken) form.append('conflictToken', conflictToken);
        try {
          const response = await firstValueFrom(http.post<{ skipped?: boolean }>(endpoint, form, { headers: new HttpHeaders({ 'X-Skip-Global-Error-Popup': '1' }) }));
          if (response?.skipped) result.skipped++; else result.uploaded++;
          break;
        } catch (error: any) {
          if (error.status !== 409 || error.error?.code !== 'DOCUMENT_NAME_CONFLICT') throw error;
          if (++retries > 5) throw Error('Il documento continua a cambiare. Riprova il caricamento.');
          const changedSinceChoice = action === 'replace';
          const choice = !changedSinceChoice && policy && (policy.action !== 'replace' || error.error.canReplace) ? policy : await popup.documentConflict({ name: item.file.name, folder, canReplace: error.error.canReplace === true });
          action = choice.action;
          if (choice.applyToAll) policy = choice;
          if (action === 'skip') { result.skipped++; break; }
          conflictToken = error.error.conflictToken;
        }
      }
    } catch (error: any) { result.failed.push(`${item.relativePath}: ${documentUploadError(error, error.message || 'Caricamento non riuscito')}`); }
  }
  return result;
}
export function documentUploadSummary(result: DocumentUploadResult): string {
  if (result.failed.length) return `${result.uploaded} documento/i caricati, ${result.failed.length} non caricati.${result.skipped ? ` ${result.skipped} saltati.` : ''}\n${result.failed.join('\n')}`;
  if (result.skipped) return `${result.uploaded} documento/i caricati, ${result.skipped} saltati.`;
  if (!result.uploaded && result.directories) return `${result.directories} cartelle importate.`;
  return result.uploaded === 1 ? 'Documento caricato!' : `${result.uploaded} documenti caricati!`;
}
