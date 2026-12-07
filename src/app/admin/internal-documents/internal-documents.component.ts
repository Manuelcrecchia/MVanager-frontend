import { DocumentUploadSelection, documentSelection } from '../../shared/document-upload-selection';
import { uploadDocumentBatch, documentUploadSummary } from '../../shared/document-upload-batch';
import { DocumentExplorerEntry, DocumentExplorerAction, DocumentFolder, documentFolderEntry } from '../../shared/document-explorer/document-explorer.component';
import { oversizedDocumentMessage, documentUploadError } from '../../shared/document-upload-limits';
import { downloadFile } from '../../shared/file-download';
import { Component, OnInit, OnDestroy } from '@angular/core';
import { PopupServiceService } from '../../componenti/popup/popup-service.service';
import { Router } from '@angular/router';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom, finalize } from 'rxjs';
import { GlobalService } from '../../service/global.service';

@Component({
  selector: 'app-internal-documents',
  templateUrl: './internal-documents.component.html',
  styleUrls: ['./internal-documents.component.css'],
})
export class InternalDocumentsComponent implements OnInit, OnDestroy {

  readonly realtimeResources = ["internal_documents"];
  refreshRealtimeData(): void | boolean | Promise<void | boolean> {
    this.loadFolders(); this.loadFiles();
  }
  folders: DocumentFolder[] = [];
  selectedFolder: string = '';
  files: any[] = [];
  pdfBase64: string = '';
  imageUrl: string = '';
  wordBlob: Blob | null = null;
  wordError = '';
  newFolderName: string = '';
  documentSearch: string = '';
  isFileDragActive = false;
  isUploading = false;
  private documentMutation = false;
  private destroyed = false;
  private folderRequest = 0;
  private fileRequest = 0;
  private previewRequest = 0;
  get documentBusy(): boolean { return this.isUploading || this.documentMutation; }
  ngOnDestroy(): void { this.destroyed = true; this.folderRequest++; this.fileRequest++; this.previewRequest++; this.clearImageUrl(); }

  currentFilename: string = '';
  fileType: 'pdf' | 'image' | 'signed' | 'docx' | 'other' = 'other';

  constructor(
    private router: Router,
    private http: HttpClient,
    public globalService: GlobalService,
    private appDialog: PopupServiceService,
  ) {}

  ngOnInit(): void {
    this.refreshDirectory();
  }

  get canPrintDocuments(): boolean {
    return !this.globalService.consultationOnly;
  }

  private explorerCacheFolders?: DocumentFolder[];
  private explorerCacheFiles?: any[];
  private explorerCachePath = '';
  private explorerCache: DocumentExplorerEntry[] = [];

  get explorerEntries(): DocumentExplorerEntry[] {
    if (this.explorerCacheFolders === this.folders && this.explorerCacheFiles === this.files && this.explorerCachePath === this.selectedFolder) return this.explorerCache;
    this.explorerCacheFolders = this.folders;
    this.explorerCacheFiles = this.files;
    this.explorerCachePath = this.selectedFolder;
    this.explorerCache = [
      ...this.folders.map(documentFolderEntry),
      ...this.files.map(file => ({ id: 'file:' + file.filename, name: this.displayFileName(file), kind: 'file' as const, data: file, size: file.size, modifiedAt: file.uploadedAt || file.updatedAt, locked: false, detail: '' })),
    ];
    return this.explorerCache;
  }

  navigateExplorer(path: string): void {
    if (this.documentBusy || this.destroyed) return;
    this.selectedFolder = path;
    this.documentSearch = '';
    this.folders = [];
    this.files = [];
    this.refreshDirectory();
  }

  createExplorerFolder(name: string): void {
    this.newFolderName = name;
    this.createFolder();
  }

  uploadExplorerFiles(files: File[] | DocumentUploadSelection): void {
    void this.uploadFiles(files);
  }

  onExplorerAction(event: DocumentExplorerAction): void {
    const { type, entry } = event;
    if (this.documentBusy || this.destroyed) return;
    if (entry.kind === 'folder') {
      if (type === 'open') this.navigateExplorer([this.selectedFolder, entry.data].filter(Boolean).join('/'));
      if (type === 'delete') void this.deleteFolder(entry.data);
      return;
    }
    switch (type) {
      case 'open': this.selectFile(entry.data); break;
      case 'download': this.downloadCurrentFile(entry.data); break;
      case 'print': this.printFile(entry.data); break;
      case 'delete': void this.deleteFile(entry.data); break;

    }
  }

  // ============ FOLDERS ============

  get currentPathLabel(): string {
    return this.selectedFolder || 'Directory principale';
  }

  get canGoUp(): boolean {
    return !!this.selectedFolder;
  }

  get filteredFolders(): string[] {
    const query = this.normalizeSearch(this.documentSearch);
    const names = this.folders.map(folder => folder.name);
    if (!query) return names;
    return names.filter((name) => this.normalizeSearch(name).includes(query));
  }

  get filteredFiles(): any[] {
    const query = this.normalizeSearch(this.documentSearch);
    if (!query) return this.files;

    return this.files.filter((file) =>
      this.normalizeSearch([
        file?.filename,
        file?.displayName,
        file?.viewed ? 'visualizzato' : 'non visualizzato',
        file?.viewedAt,
      ].join(' ')).includes(query),
    );
  }

  private joinPath(base: string, name: string): string {
    return [base, name]
      .map((part) => String(part || '').trim())
      .filter(Boolean)
      .join('/');
  }

  private parentPath(pathValue: string): string {
    const parts = String(pathValue || '')
      .split('/')
      .map((part) => part.trim())
      .filter(Boolean);
    parts.pop();
    return parts.join('/');
  }

  private refreshDirectory(): void {
    this.previewRequest++;
    this.loadFolders();
    this.loadFiles();
    this.pdfBase64 = '';
    this.clearImageUrl();
    this.currentFilename = '';
    this.wordBlob = null; this.wordError = '';
    this.fileType = 'other';
  }

  loadFolders(): void {
    const request = ++this.folderRequest;
    const requestedFolder = this.selectedFolder;
    this.http
      .post<Array<DocumentFolder | string>>(
        this.globalService.url + 'admin/internal-documents/folders',
        { path: requestedFolder, includeMetadata: true },
        {
          headers: this.globalService.headers,
        },
      )
      .subscribe({
        next: (folders) => {
          if (this.destroyed || request !== this.folderRequest || requestedFolder !== this.selectedFolder) return;
          this.folders = (folders || []).map(folder => typeof folder === 'string' ? { name: folder } : folder);
        },
        error: (err) => {
          if (this.destroyed || request !== this.folderRequest || requestedFolder !== this.selectedFolder) return;
          console.error('FOLDERS ERROR:', err);
          this.folders = [];
        },
      });
  }

  createFolder(): void {
    if (this.documentBusy || this.destroyed) return;
    const requestedFolder = this.selectedFolder;
    const folder = (this.newFolderName || '').trim();
    if (!folder) return alert('Inserisci un nome');

    this.documentMutation = true;
    this.http
      .post(
        this.globalService.url + 'admin/internal-documents/createFolder',
        { folder: this.joinPath(this.selectedFolder, folder) },
        {
          headers: this.globalService.headers,
          responseType: 'text',
        },
      ).pipe(finalize(() => this.documentMutation = false))
      .subscribe({
        next: () => {
          if (this.destroyed || requestedFolder !== this.selectedFolder) return;
          this.newFolderName = '';
          this.loadFolders();
        },
        error: (err) => {
          console.error('CREATE FOLDER ERROR:', err);
          alert('Errore creazione cartella');
        },
      });
  }

  private async mutateDocument(action: (folder: string) => Promise<void>): Promise<void> {
    if (this.documentBusy || this.destroyed) return;
    const folder = this.selectedFolder;
    this.documentMutation = true;
    try { await action(folder); }
    catch (error) { if (!this.destroyed) this.appDialog.showHttpError(error, 'Operazione sul documento non completata.'); }
    finally { this.documentMutation = false; }
  }

  async deleteFolder(folder: string): Promise<void> {
    await this.mutateDocument(async current => {
      if (!await this.appDialog.confirm(`Eliminare la cartella "${folder}"?`) || this.destroyed || current !== this.selectedFolder) return;
      await firstValueFrom(this.http.post(this.globalService.url + 'admin/internal-documents/deleteFolder', { folder: this.joinPath(current, folder) }, { headers: this.globalService.headers, responseType: 'text' }));
      if (!this.destroyed && current === this.selectedFolder) this.refreshDirectory();
    });
  }

  selectFolder(folder: string): void {
    if (this.documentBusy || this.destroyed) return;
    this.selectedFolder = this.joinPath(this.selectedFolder, folder);
    this.documentSearch = '';
    this.refreshDirectory();
  }

  selectRoot(): void {
    if (this.documentBusy || this.destroyed) return;
    this.selectedFolder = '';
    this.documentSearch = '';
    this.refreshDirectory();
  }

  goUp(): void {
    if (this.documentBusy || this.destroyed) return;
    this.selectedFolder = this.parentPath(this.selectedFolder);
    this.documentSearch = '';
    this.refreshDirectory();
  }

  // ============ FILES ============

  loadFiles(): void {
    const request = ++this.fileRequest;
    const requestedFolder = this.selectedFolder;
    const body = { folder: this.selectedFolder };

    this.http
      .post(this.globalService.url + 'admin/internal-documents/list', body, {
        headers: this.globalService.headers,
        responseType: 'text',
      })
      .subscribe({
        next: (res) => {
          if (this.destroyed || request !== this.fileRequest || requestedFolder !== this.selectedFolder) return;
          try {
            this.files = JSON.parse(res) || [];
          } catch {
            this.files = [];
          }
        },
        error: (err) => {
          if (this.destroyed || request !== this.fileRequest || requestedFolder !== this.selectedFolder) return;
          console.error('LIST ERROR:', err);
          this.files = [];
          alert('Errore caricamento files');
        },
      });
  }

  uploadFile(event: Event): void {
    const input = event.target as HTMLInputElement | null;
    const files = input?.files ? Array.from(input.files) : [];
    this.uploadFiles(files, () => {
      if (input) input.value = '';
    });
  }

  onFileDragOver(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    if (!this.isUploading) {
      this.isFileDragActive = true;
    }
  }

  onFileDragLeave(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    const currentTarget = event.currentTarget as HTMLElement | null;
    const relatedTarget = event.relatedTarget as Node | null;
    if (currentTarget && relatedTarget && currentTarget.contains(relatedTarget)) {
      return;
    }
    this.isFileDragActive = false;
  }

  onFileDrop(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.isFileDragActive = false;

    const files = event.dataTransfer?.files
      ? Array.from(event.dataTransfer.files)
      : [];
    this.uploadFiles(files);
  }

  private async uploadFiles(value: File[] | DocumentUploadSelection, resetInput?: () => void): Promise<void> {
    if (this.documentBusy || this.destroyed) return;
    let selection: DocumentUploadSelection;
    try { selection = documentSelection(value); } catch (error: any) { resetInput?.(); alert(error.message); return; }
    if (!selection.files.length && !selection.directories.length) { resetInput?.(); return; }
    const sizeError = oversizedDocumentMessage(selection.files.map(item => item.file));
    if (sizeError) { resetInput?.(); alert(sizeError); return; }
    this.isUploading = true;
    const fields: Record<string, string> = { folder: this.selectedFolder };
    try {
      const result = await uploadDocumentBatch(this.http, this.appDialog, this.globalService.url + 'admin/internal-documents/upload', fields, selection);
      this.loadFiles(); if (selection.directories.length) this.loadFolders();
      alert(documentUploadSummary(result));
    } finally { this.isUploading = false; resetInput?.(); }
  }

  selectFile(fileOrName: any): void {
    const filename = this.storedFileName(fileOrName);
    if (!filename) return;

    const request = ++this.previewRequest;
    this.currentFilename = filename;
    this.fileType = this.getFileType(this.displayFileName(fileOrName) || filename);
    this.wordBlob = null; this.wordError = '';
    this.pdfBase64 = '';
    this.clearImageUrl();

    if (this.fileType === 'signed') {
      return;
    }

    const body = { folder: this.selectedFolder, filename };
    if (this.fileType === 'docx') {
      this.http.post(this.globalService.url + 'admin/internal-documents/downloadSecure', body, {
        headers: this.globalService.headers, responseType: 'blob',
      }).subscribe({
        next: blob => { if (!this.destroyed && request === this.previewRequest) this.wordBlob = blob; },
        error: () => { if (!this.destroyed && request === this.previewRequest) this.wordError = 'Impossibile caricare il documento Word.'; },
      });
      return;
    }

    if (this.fileType === 'image') {
      this.http
        .post(
          this.globalService.url + 'admin/internal-documents/downloadSecure',
          body,
          {
            headers: this.globalService.headers,
            responseType: 'blob',
          },
        )
        .subscribe({
          next: (blob) => {
            if (this.destroyed || request !== this.previewRequest) return;
            this.imageUrl = URL.createObjectURL(blob);
          },
          error: (err) => {
            if (this.destroyed || request !== this.previewRequest) return;
            console.error('IMAGE PREVIEW ERROR:', err);
            alert('Errore apertura immagine');
          },
        });
      return;
    }

    if (this.fileType !== 'pdf') return;

    this.http
      .post(this.globalService.url + 'admin/internal-documents/getPdf', body, {
        headers: this.globalService.headers,
        responseType: 'text',
      })
      .subscribe({
        next: (base64) => { if (!this.destroyed && request === this.previewRequest) this.pdfBase64 = base64 || ''; },
        error: (err) => {
          if (this.destroyed || request !== this.previewRequest) return;
          console.error('GETPDF ERROR:', err);
          alert('Errore apertura PDF');
        },
      });
  }

  downloadCurrentFile(fileOrName: any): void {
    const filename = this.storedFileName(fileOrName);
    if (!filename) return;

    const body = { folder: this.selectedFolder, filename };

    this.http
      .post(
        this.globalService.url + 'admin/internal-documents/downloadSecure',
        body,
        {
          headers: this.globalService.headers,
          responseType: 'blob',
        },
      )
      .subscribe({
        next: (blob) => {
          void downloadFile(blob, this.displayFileName(fileOrName));
        },
        error: (err) => {
          console.error('DOWNLOAD ERROR:', err);
          alert('Errore download');
        },
      });
  }

  printFile(fileOrName: any): void {
    if (!this.canPrintDocuments) return;
    const filename = this.storedFileName(fileOrName);
    if (!filename) return;

    if (filename.toLowerCase().endsWith('.p7m')) {
      alert('I file .p7m non possono essere stampati direttamente. Scaricali e aprili con un verificatore di firma digitale.');
      return;
    }

    const body = { folder: this.selectedFolder, filename };

    this.http
      .post(
        this.globalService.url + 'admin/internal-documents/downloadSecure',
        body,
        {
          headers: this.globalService.headers,
          responseType: 'blob',
          observe: 'response',
        },
      )
      .subscribe({
        next: async (resp) => {
          const ct = resp.headers.get('content-type') || '';
          const blob = resp.body as Blob;

          // Se NON è un pdf, quasi sicuramente è un testo di errore (ERR/Unauthorized ecc.)
          if (!ct.includes('pdf')) {
            try {
              const txt = await blob.text();
              console.error('PRINT returned non-pdf:', ct, txt);
              alert(
                'Stampa fallita: il server non ha restituito un PDF.\nControlla console (PRINT returned non-pdf).',
              );
            } catch {
              alert('Stampa fallita: risposta non valida dal server.');
            }
            return;
          }

          // Forza tipo PDF
          const pdfBlob = new Blob([blob], { type: 'application/pdf' });
          const pdfUrl = URL.createObjectURL(pdfBlob);
          const newWindow = window.open(pdfUrl);

          if (!newWindow) {
            alert(
              '⚠️ Popup bloccato dal browser. Consenti i popup per la stampa.',
            );
            return;
          }

          newWindow.onload = () => {
            newWindow.focus();
            const tryPrint = setInterval(() => {
              try {
                newWindow.print();
                clearInterval(tryPrint);
              } catch {}
            }, 300);
          };
        },
        error: (err) => {
          console.error('PRINT ERROR:', err);
          alert('Errore stampa');
        },
      });
  }

  async deleteFile(fileOrName: any): Promise<void> {
    await this.mutateDocument(async folder => {
      const filename = this.storedFileName(fileOrName);
      if (!filename || !await this.appDialog.confirm(`Eliminare il file "${this.displayFileName(fileOrName)}"?`) || this.destroyed || folder !== this.selectedFolder) return;
      await firstValueFrom(this.http.post(this.globalService.url + 'admin/internal-documents/delete', { folder, filename }, { headers: this.globalService.headers, responseType: 'text' }));
      if (this.destroyed || folder !== this.selectedFolder) return;
      this.files = this.files.filter((f: any) => f.filename !== filename);
      if (this.currentFilename === filename) { this.previewRequest++; this.currentFilename = ''; this.pdfBase64 = ''; this.clearImageUrl(); this.fileType = 'other'; }
    });
  }

  // ============ UI UTILS ============

  prettySize(bytes: number): string {
    if (bytes === null || bytes === undefined) return '';
    const units = ['B', 'KB', 'MB', 'GB'];
    let v = bytes;
    let i = 0;
    while (v >= 1024 && i < units.length - 1) {
      v /= 1024;
      i++;
    }
    return `${v.toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
  }

  private getFileType(filename: string): 'pdf' | 'image' | 'signed' | 'docx' | 'other' {
    const lower = String(filename || '').toLowerCase();
    if (/\.(png|jpe?g|gif|webp|bmp|svg)$/i.test(lower)) return 'image';
    if (lower.endsWith('.pdf')) return 'pdf';
    if (lower.endsWith('.docx')) return 'docx';
    if (lower.endsWith('.p7m')) return 'signed';
    return 'other';
  }

  private fileRecord(fileOrName: any): any {
    if (fileOrName && typeof fileOrName === 'object') return fileOrName;
    return this.files.find((file) => file?.filename === fileOrName) || null;
  }

  private storedFileName(fileOrName: any): string {
    return String(
      typeof fileOrName === 'string'
        ? fileOrName
        : fileOrName?.filename || '',
    );
  }

  private stripInternalFilePrefix(value: string): string {
    return String(value || '')
      .replace(/^\d{13,}-[a-f0-9]{16}-/i, '')
      .replace(/^\d{13,}-/, '');
  }

  displayFileName(fileOrName: any): string {
    const record = this.fileRecord(fileOrName);
    if (record?.displayName) return String(record.displayName);

    const value = typeof fileOrName === 'string' ? fileOrName : fileOrName?.filename;
    return this.stripInternalFilePrefix(String(value || ''));
  }

  private clearImageUrl(): void {
    if (this.imageUrl) URL.revokeObjectURL(this.imageUrl);
    this.imageUrl = '';
  }

  private normalizeSearch(value: unknown): string {
    return String(value || '')
      .normalize('NFD')
      .replace(/\p{Diacritic}/gu, '')
      .toLowerCase()
      .trim();
  }

  back(): void {
    this.router.navigateByUrl('/homeAdmin');
  }
}
