import { replyAllRecipients, prepareMessageHtml, inspectMailLink } from './email-message-utils';
import { AttachmentViewerService } from '../../shared/attachment-viewer/attachment-viewer.service';
import { downloadFile } from '../../shared/file-download';
import { Component, OnDestroy, OnInit } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { ActivatedRoute, Router } from '@angular/router';
import { GlobalService } from '../../service/global.service';
import { SocketService } from '../../service/soket.service';
import { Subscription, map } from 'rxjs';

type MailFolder = 'all' | 'unread' | 'inbox' | 'outbox' | 'drafts' | 'sent' | 'trash';

interface EmailAccount {
  id: number;
  label: string;
  email: string;
  lastSyncAt?: string | null;
  unreadCount?: number;
  smtpStatus?: string;
  smtpLastError?: string | null;
  smtpLastCheckAt?: string | null;
  imapStatus?: string;
  imapLastError?: string | null;
  imapLastCheckAt?: string | null;
  connectionStatus?: string;
  connectionError?: string | null;
}

interface EmailMessage {
  id: number;
  accountId: number;
  accountEmail: string;
  accountLabel: string;
  folder: MailFolder;
  fromName: string;
  fromEmail: string;
  to: Array<{ name: string; email: string }>;
  cc: Array<{ name: string; email: string }>;
  subject: string;
  preview: string;
  textBody: string;
  htmlBody: string;
  sentAt?: string | null;
  receivedAt?: string | null;
  failedAt?: string | null;
  updatedAt?: string | null;
  read: boolean;
  sendStatus?: 'synced' | 'sent' | 'draft' | 'failed' | string;
  sendError?: string | null;
  attachments: EmailAttachment[];
}

interface EmailAttachment {
  id: number;
  filename: string;
  contentType: string;
  size: number;
}

interface EmailMessagesResponse {
  items: EmailMessage[];
  total: number;
  limit: number;
  offset: number;
  hasMore: boolean;
}

interface InternalEmailDocument {
  source?: 'internal' | 'employee' | 'customer';
  sourceLabel?: string;
  ownerId?: string;
  ownerLabel?: string;
  filename: string;
  folder: string;
  size: number;
  updatedAt?: string;
}

@Component({
  selector: 'app-email-home',
  templateUrl: './email-home.component.html',
  styleUrls: ['./email-home.component.css'],
})
export class EmailHomeComponent implements OnInit, OnDestroy {

  readonly realtimeResources = ["email"];
  trackMessage(_index: number, message: EmailMessage): number { return message.id; }
  readonly realtimeHandledLocally = true;
  refreshRealtimeData(): void | boolean | Promise<void | boolean> {
    this.refreshAccountsPreservingSelection(); this.loadMessages(true);
  }
  accounts: EmailAccount[] = [];
  messages: EmailMessage[] = [];
  selectedMessage: EmailMessage | null = null;
  messageDetailsOpen = false;
  selectedAccountId: number | null = null;
  selectedFolder: MailFolder = 'inbox';
  messageSearchQuery = '';
  loading = false;
  loadingMore = false;
  messagePageSize = 20;
  messageTotal = 0;
  hasMoreMessages = false;
  private messageLoadToken = 0;
  private emailRealtimeSubscription?: Subscription;
  sending = false;
  composeOpen = false;
  composeDraftId: number | null = null;
  composeFromFolder: MailFolder | null = null;
  safeHtml = '';
  blockedImages = 0;
  inspectedLink: string | null = null;
  linkCopyFeedback = '';
  readonly maxEmailUploads = 15;
  private readonly maxEmailFileBytes = 25 * 1024 * 1024;
  selectedFiles: File[] = [];
  selectedExistingAttachments: EmailAttachment[] = [];
  internalFolder = '';
  internalFolders: string[] = [];
  internalFiles: InternalEmailDocument[] = [];
  selectedInternalAttachments: InternalEmailDocument[] = [];
  attachmentSearchQuery = '';
  attachmentSearchResults: InternalEmailDocument[] = [];
  attachmentSearchSources: string[] = [];

  compose = {
    accountId: 0,
    to: '',
    cc: '',
    bcc: '',
    subject: '',
    body: '',
  };

  folders: Array<{ id: MailFolder; label: string; icon: string }> = [
    { id: 'all', label: 'Tutte le email', icon: 'fas fa-envelopes-bulk' },
    { id: 'unread', label: 'Non lette', icon: 'fas fa-circle' },
    { id: 'inbox', label: 'In arrivo', icon: 'fas fa-inbox' },
    { id: 'outbox', label: 'In uscita', icon: 'fas fa-clock' },
    { id: 'drafts', label: 'Bozze', icon: 'fas fa-file-alt' },
    { id: 'sent', label: 'Inviate', icon: 'fas fa-paper-plane' },
    { id: 'trash', label: 'Cestino', icon: 'fas fa-trash' },
  ];

  get selectedFolderLabel(): string {
    return (
      this.folders.find((folder) => folder.id === this.selectedFolder)?.label ||
      'Email'
    );
  }

  get selectedAccountLabel(): string {
    const account = this.accounts.find((item) => item.id === this.selectedAccountId);
    return account ? this.accountName(account) : 'Tutte le caselle';
  }

  get detailOpen(): boolean {
    return !!this.selectedMessage || this.composeOpen;
  }

  get composeTitle(): string {
    if (this.composeFromFolder === 'outbox') return 'Modifica email in uscita';
    return this.composeDraftId ? 'Modifica bozza' : 'Nuova email';
  }

  get sendButtonLabel(): string {
    if (this.sending) return 'Invio...';
    return this.composeDraftId ? 'Reinvia' : 'Invia';
  }

  constructor(
    private http: HttpClient,
    private attachmentViewer: AttachmentViewerService,
    private router: Router,
    private route: ActivatedRoute,
    public globalService: GlobalService,
    private socketService: SocketService,
  ) {}

  ngOnInit(): void {
    this.loadAccounts();
    this.emailRealtimeSubscription = this.socketService
      .onResourceChanges('email')
      .subscribe(() => {
        this.refreshAccountsPreservingSelection();
        this.loadMessages(true);
      });
  }

  ngOnDestroy(): void {
    this.messageLoadToken++;
    this.emailRealtimeSubscription?.unsubscribe();
  }

  back() {
    this.router.navigateByUrl('/homeAdmin');
  }

  loadAccounts() {
    this.http.get<EmailAccount[]>(this.globalService.url + 'admin/email/accounts/accessible').subscribe({
      next: (accounts) => {
        this.accounts = accounts || [];
        if (this.accounts.length > 0) {
          this.compose.accountId = this.accounts[0].id;
          this.selectedAccountId = null;
        }
        this.applyComposeQueryParams();
        this.loadMessages();
      },
      error: (err) => {
        console.error('Errore caricamento account email:', err);
        alert(err?.error?.error || 'Errore caricamento account email');
      },
    });
  }

  private refreshAccountsPreservingSelection(): void {
    this.http.get<EmailAccount[]>(this.globalService.url + 'admin/email/accounts/accessible').subscribe({
      next: (accounts) => {
        this.accounts = accounts || [];
      },
      error: (err) => console.error('Errore aggiornamento account email:', err),
    });
  }

  loadMessages(silent = false) {
    this.messageLoadToken += 1;
    if (!silent) {
      this.loading = true;
      this.loadingMore = false;
      this.messages = [];
      this.messageTotal = 0;
      this.hasMoreMessages = false;
    }
    this.fetchMessagePage(0, this.messageLoadToken, silent, []);
  }

  private fetchMessagePage(offset: number, token: number, silent = false, buffered: EmailMessage[] = []) {
    const append = offset > 0;
    if (append && !silent) this.loadingMore = true;

    const params: string[] = [`folder=${this.selectedFolder}`];
    if (this.selectedAccountId) params.push(`accountId=${this.selectedAccountId}`);
    params.push(`limit=${this.messagePageSize}`);
    params.push(`offset=${offset}`);
    if (this.messageSearchQuery.trim()) {
      params.push(`search=${encodeURIComponent(this.messageSearchQuery.trim())}`);
    }

    this.http
      .get<EmailMessage[] | EmailMessagesResponse>(
        this.globalService.url + `admin/email/messages?${params.join('&')}`,
      )
      .subscribe({
        next: (res) => {
          if (token !== this.messageLoadToken) return;

          const page = Array.isArray(res)
            ? {
                items: res || [],
                total: res?.length || 0,
                hasMore: false,
              }
            : {
                items: res?.items || [],
                total: res?.total || 0,
                hasMore: !!res?.hasMore,
              };

          const combined = [...buffered, ...page.items];
          if (!silent || !page.hasMore) this.messages = combined;
          this.messageTotal = page.total;
          this.hasMoreMessages = page.hasMore;
          this.loading = false;
          this.loadingMore = false;

          if (page.hasMore) {
            window.setTimeout(() => {
              if (token === this.messageLoadToken) {
                this.fetchMessagePage(combined.length, token, silent, combined);
              }
            }, 80);
          }

          // The reading pane is a separate snapshot: pagination or a changed
          // search must never close a message the user is currently reading.
        },
        error: (err) => {
          if (token !== this.messageLoadToken) return;
          console.error('Errore caricamento email:', err);
          if (!silent) alert(err?.error?.error || 'Errore caricamento email');
          this.loading = false;
          this.loadingMore = false;
        },
      });
  }

  selectFolder(folder: MailFolder) {
    this.selectedFolder = folder;
    this.selectedMessage = null;
    this.loadMessages();
  }

  selectAccount(accountId: number | null) {
    this.selectedAccountId = accountId;
    this.selectedMessage = null;
    this.loadMessages();
  }

  searchMessages() {
    this.selectedMessage = null;
    this.loadMessages();
  }

  clearMessageSearch() {
    this.messageSearchQuery = '';
    this.searchMessages();
  }

  get canCompose(): boolean {
    return this.globalService.hasPermission('EMAIL_COMPOSE');
  }

  get canOrganize(): boolean {
    return this.globalService.hasPermission('EMAIL_ORGANIZE');
  }

  openMessage(message: EmailMessage) {
    this.http.get<EmailMessage>(this.globalService.url + `admin/email/messages/${message.id}`).subscribe({
      next: (detail) => {
        this.messageDetailsOpen = false;
        this.selectedMessage = detail;
        this.inspectedLink = null;
        this.renderMessageBody(detail);
        if (!message.read && detail.read) {
          message.read = true;
          this.updateAccountUnreadCount(message.accountId, -1);
          this.notifyUnreadChanged();
        }
      },
      error: (err) => {
        console.error('Errore apertura email:', err);
        alert(err?.error?.error || 'Errore apertura email');
      },
    });
  }

  newEmail(to = '', subject = '') {
    if (!this.canCompose) return;
    this.composeOpen = true;
    this.composeDraftId = null;
    this.composeFromFolder = null;
    this.selectedMessage = null;
    this.safeHtml = '';
    this.compose = {
      accountId: this.accounts[0]?.id || 0,
      to,
      cc: '',
      bcc: '',
      subject,
      body: '',
    };
    this.selectedFiles = [];
    this.selectedExistingAttachments = [];
    this.selectedInternalAttachments = [];
    this.attachmentSearchQuery = '';
    this.attachmentSearchResults = [];
    if (this.canUseInternalDocuments) {
      this.searchAppAttachments();
    }
  }

  reply(message: EmailMessage) {
    if (!this.canCompose) return;
    const sender = message.fromEmail || '';
    this.composeOpen = true;
    this.composeDraftId = null;
    this.composeFromFolder = null;
    this.compose = {
      accountId: message.accountId || this.accounts[0]?.id || 0,
      to: sender,
      cc: '',
      bcc: '',
      subject: this.prefixedSubject(message.subject, 'Re:'),
      body: this.quotedBody(message),
    };
    this.resetComposeAttachments();
  }

  private allReplyRecipients(message: EmailMessage) {
    const ownEmail = this.accounts.find(account => account.id === message.accountId)?.email || message.accountEmail || '';
    return replyAllRecipients(message.fromEmail || '', message.to || [], message.cc || [], ownEmail);
  }

  canReplyAll(message: EmailMessage): boolean {
    const recipients = this.allReplyRecipients(message);
    return recipients.to.length + recipients.cc.length > 1;
  }

  replyAll(message: EmailMessage): void {
    if (!this.canCompose) return;
    const recipients = this.allReplyRecipients(message);
    this.reply(message);
    this.compose.to = recipients.to.join(', ');
    this.compose.cc = recipients.cc.join(', ');
  }

  private renderMessageBody(message: EmailMessage, showExternalImages = false): void {
    const prepared = prepareMessageHtml(message.htmlBody || this.textToHtml(message.textBody), showExternalImages);
    this.safeHtml = prepared.html;
    this.blockedImages = prepared.blockedImages;
  }

  showMessageImages(): void {
    if (this.selectedMessage) this.renderMessageBody(this.selectedMessage, true);
  }

  inspectMessageLink(event: Event): void {
    const anchor = (event.target as Element).closest('a');
    if (!anchor) return;
    event.preventDefault();
    event.stopPropagation();
    this.linkCopyFeedback = '';
    this.inspectedLink = inspectMailLink(anchor.getAttribute('title') || '');
    if (!this.inspectedLink) this.inspectedLink = '';
    window.setTimeout(() => document.querySelector('.message-link-preview')?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 0);
  }

  async copyInspectedLink(): Promise<void> {
    if (!this.inspectedLink) return;
    try {
      await navigator.clipboard.writeText(this.inspectedLink);
      this.linkCopyFeedback = 'Link copiato';
    } catch {
      this.linkCopyFeedback = 'Seleziona l’indirizzo per copiarlo.';
    }
  }

  forward(message: EmailMessage) {
    if (!this.canCompose) return;
    this.composeOpen = true;
    this.composeDraftId = null;
    this.composeFromFolder = null;
    this.compose = {
      accountId: message.accountId || this.accounts[0]?.id || 0,
      to: '',
      cc: '',
      bcc: '',
      subject: this.prefixedSubject(message.subject, 'Fwd:'),
      body: this.forwardBody(message),
    };
    this.resetComposeAttachments();
  }

  markUnread(message: EmailMessage) {
    if (!this.canOrganize) return;
    this.http.post(this.globalService.url + `admin/email/messages/${message.id}/unread`, {}).subscribe({
      next: () => {
        message.read = false;
        const listMessage = this.messages.find((item) => item.id === message.id);
        if (listMessage) listMessage.read = false;
        this.updateAccountUnreadCount(message.accountId, 1);
        this.notifyUnreadChanged();
        this.selectedMessage = null;
        this.safeHtml = '';
      },
      error: (err) => {
        console.error('Errore segna non letto:', err);
        alert(err?.error?.error || 'Errore aggiornamento email');
      },
    });
  }

  printMessage(message: EmailMessage): void {
    const printWindow = window.open('', '_blank', 'width=900,height=720');
    if (!printWindow) {
      alert('Pop-up bloccato dal browser. Abilita i pop-up per stampare l’email.');
      return;
    }

    printWindow.opener = null;
    const printDocument = printWindow.document;
    printDocument.title = message.subject || 'Email';

    const style = printDocument.createElement('style');
    style.textContent = `
      @page { margin: 16mm; }
      * { box-sizing: border-box; }
      body {
        margin: 0;
        color: #111827;
        background: #fff;
        font: 14px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif;
      }
      h1 {
        margin: 0 0 18px;
        font-size: 24px;
        line-height: 1.25;
        overflow-wrap: anywhere;
      }
      .mail-meta {
        margin: 0 0 24px;
        padding: 0 0 18px;
        border-bottom: 1px solid #d1d5db;
      }
      .mail-meta-row {
        display: grid;
        grid-template-columns: 82px minmax(0, 1fr);
        gap: 10px;
        margin: 4px 0;
      }
      .mail-meta-label { color: #6b7280; font-weight: 700; }
      .mail-meta-value { overflow-wrap: anywhere; }
      .mail-attachments {
        margin: 0 0 22px;
        padding: 14px 16px;
        border: 1px solid #d1d5db;
        border-radius: 6px;
        break-inside: avoid;
      }
      .mail-attachments strong { display: block; margin-bottom: 6px; }
      .mail-attachments ul { margin: 0; padding-left: 20px; }
      .mail-body { overflow-wrap: anywhere; }
      .mail-body img { max-width: 100% !important; height: auto !important; }
      .mail-body table { max-width: 100% !important; }
      .mail-body pre { white-space: pre-wrap; }
      @media print {
        a { color: inherit; text-decoration: none; }
      }
    `;
    printDocument.head.appendChild(style);

    const title = printDocument.createElement('h1');
    title.textContent = message.subject || '(Senza oggetto)';
    printDocument.body.appendChild(title);

    const meta = printDocument.createElement('section');
    meta.className = 'mail-meta';
    const recipients = (message.to || [])
      .map((item) => item.name ? `${item.name} <${item.email}>` : item.email)
      .filter(Boolean)
      .join(', ');
    const copies = (message.cc || [])
      .map((item) => item.name ? `${item.name} <${item.email}>` : item.email)
      .filter(Boolean)
      .join(', ');
    const sender = message.fromName
      ? `${message.fromName} <${message.fromEmail}>`
      : message.fromEmail;
    const metaRows = [
      ['Account', message.accountLabel || message.accountEmail],
      ['Da', sender],
      ['A', recipients],
      ['Cc', copies],
      ['Data', this.formatMailDate(message)],
    ].filter(([, value]) => Boolean(value));

    for (const [label, value] of metaRows) {
      const row = printDocument.createElement('div');
      row.className = 'mail-meta-row';
      const labelElement = printDocument.createElement('span');
      labelElement.className = 'mail-meta-label';
      labelElement.textContent = label;
      const valueElement = printDocument.createElement('span');
      valueElement.className = 'mail-meta-value';
      valueElement.textContent = value;
      row.append(labelElement, valueElement);
      meta.appendChild(row);
    }
    printDocument.body.appendChild(meta);

    if (message.attachments?.length) {
      const attachments = printDocument.createElement('section');
      attachments.className = 'mail-attachments';
      const heading = printDocument.createElement('strong');
      heading.textContent = 'Allegati';
      const list = printDocument.createElement('ul');
      for (const attachment of message.attachments) {
        const item = printDocument.createElement('li');
        item.textContent = this.attachmentLabel(attachment);
        list.appendChild(item);
      }
      attachments.append(heading, list);
      printDocument.body.appendChild(attachments);
    }

    const renderedBody = document.querySelector('.detail-card .message-body');
    const body = renderedBody
      ? renderedBody.cloneNode(true) as HTMLElement
      : printDocument.createElement('div');
    body.className = 'mail-body';
    if (!renderedBody) body.textContent = message.textBody || '';
    printDocument.body.appendChild(printDocument.adoptNode(body));
    printDocument.close();

    printWindow.addEventListener('afterprint', () => printWindow.close(), {
      once: true,
    });
    window.setTimeout(() => {
      printWindow.focus();
      printWindow.print();
    }, 300);
  }

  closeCompose() {
    this.composeOpen = false;
  }

  closeDetail() {
    this.selectedMessage = null;
    this.composeOpen = false;
    this.composeDraftId = null;
    this.composeFromFolder = null;
    this.safeHtml = '';
  }

  send() {
    if (!this.canCompose) return;
    if (!this.compose.accountId || !this.compose.to || !this.compose.subject || !this.compose.body) {
      alert('Mittente, destinatario, oggetto e testo sono obbligatori');
      return;
    }

    if (!this.validateEmailUploads()) return;
    this.sending = true;
    this.http.post<{sentCopy?: {status: string; warning?: string}}>(this.globalService.url + 'admin/email/messages/send', this.buildComposeFormData()).subscribe({
      next: (result) => {
        if (result.sentCopy?.status === 'pending') alert(result.sentCopy.warning || 'Email spedita; copia in Posta inviata in attesa di recupero. Non ripetere l’invio.');
        this.sending = false;
        this.composeOpen = false;
        this.composeDraftId = null;
        this.composeFromFolder = null;
        this.selectedFolder = 'sent';
        this.loadMessages();
      },
      error: (err) => {
        console.error('Errore invio email:', err);
        const failedDraft = err?.error?.draft as EmailMessage | undefined;
        if (failedDraft?.id) {
          this.composeDraftId = failedDraft.id;
          this.composeFromFolder = failedDraft.folder || 'outbox';
          this.selectedExistingAttachments = failedDraft.attachments || [];
          this.composeOpen = false;
          this.selectedMessage = null;
          this.safeHtml = '';
          this.selectedFolder = 'outbox';
          this.loadMessages();
          alert(`Invio non riuscito. La mail è stata salvata in Bozze.\n\nErrore: ${err?.error?.error || failedDraft.sendError || 'Errore invio email'}`);
        } else {
          alert(err?.error?.error || 'Errore invio email');
        }
        this.sending = false;
      },
    });
  }

  saveDraft() {
    if (!this.canCompose) return;
    if (!this.compose.accountId) {
      alert('Mittente obbligatorio');
      return;
    }

    if (!this.validateEmailUploads()) return;
    this.sending = true;
    this.http.post<{ ok: boolean; message: EmailMessage }>(
      this.globalService.url + 'admin/email/messages/draft',
      this.buildComposeFormData(),
    ).subscribe({
      next: (res) => {
        this.sending = false;
        this.composeDraftId = null;
        this.composeFromFolder = null;
        this.composeOpen = false;
        this.selectedMessage = null;
        this.safeHtml = '';
        this.selectedFolder = 'drafts';
        this.loadMessages();
        if (res?.message) {
          this.selectedExistingAttachments = res.message.attachments || [];
        }
      },
      error: (err) => {
        console.error('Errore salvataggio bozza:', err);
        alert(err?.error?.error || 'Errore salvataggio bozza');
        this.sending = false;
      },
    });
  }

  editDraft(message: EmailMessage) {
    if (!this.canCompose) return;
    this.composeOpen = true;
    this.composeDraftId = message.id;
    this.composeFromFolder = message.folder;
    this.selectedMessage = null;
    this.safeHtml = '';
    this.compose = {
      accountId: message.accountId || this.accounts[0]?.id || 0,
      to: (message.to || []).map((item) => item.email).join('; '),
      cc: (message.cc || []).map((item) => item.email).join('; '),
      bcc: '',
      subject: message.subject || '',
      body: message.textBody || this.stripHtml(message.htmlBody),
    };
    this.selectedFiles = [];
    this.selectedExistingAttachments = [...(message.attachments || [])];
    this.selectedInternalAttachments = [];
    this.attachmentSearchQuery = '';
    this.attachmentSearchResults = [];
    if (this.canUseInternalDocuments) {
      this.searchAppAttachments();
    }
  }

  get canUseInternalDocuments(): boolean {
    return (
      this.globalService.hasPermission('INTERNAL_DOCS_VIEW') ||
      this.globalService.hasPermission('EMPLOYEE_DOCS_VIEW') ||
      this.globalService.hasPermission('CUSTOMER_DOCS_VIEW')
    );
  }

  onFilesSelected(event: Event) {
    const input = event.target as HTMLInputElement;
    const files = Array.from(input.files || []);
    input.value = '';
    const combined = [...this.selectedFiles, ...files];
    if (!this.validateEmailUploads(combined)) return;
    this.selectedFiles = combined;
  }

  private validateEmailUploads(files: File[] = this.selectedFiles): boolean {
    if (files.length > this.maxEmailUploads) {
      alert(`Puoi caricare al massimo ${this.maxEmailUploads} nuovi allegati per email. Scegli meno file o rimuovi quelli in eccesso.`);
      return false;
    }
    const oversized = files.find(file => file.size > this.maxEmailFileBytes);
    if (oversized) {
      alert(`L’allegato "${oversized.name}" supera il limite di 25 MB per file. Riduci il file e riprova.`);
      return false;
    }
    return true;
  }

  removeSelectedFile(index: number) {
    this.selectedFiles = this.selectedFiles.filter((_, i) => i !== index);
  }

  removeExistingAttachment(index: number) {
    this.selectedExistingAttachments = this.selectedExistingAttachments.filter((_, i) => i !== index);
  }

  private buildComposeFormData(): FormData {
    const formData = new FormData();
    formData.append('accountId', String(this.compose.accountId));
    formData.append('to', this.compose.to);
    formData.append('cc', this.compose.cc);
    formData.append('bcc', this.compose.bcc);
    formData.append('subject', this.compose.subject);
    formData.append('body', this.compose.body);
    if (this.composeDraftId) {
      formData.append('draftId', String(this.composeDraftId));
    }
    formData.append(
      'existingAttachmentIds',
      JSON.stringify(this.selectedExistingAttachments.map((item) => item.id)),
    );
    formData.append(
      'internalAttachments',
      JSON.stringify(
        this.selectedInternalAttachments.map((item) => ({
          source: item.source || 'internal',
          ownerId: item.ownerId || '',
          folder: item.folder,
          filename: item.filename,
        })),
      ),
    );
    this.selectedFiles.forEach((file) => {
      formData.append('attachments', file, file.name);
    });
    return formData;
  }

  loadInternalDocuments(folder: string) {
    if (!this.canUseInternalDocuments) return;
    this.internalFolder = folder;
    this.http
      .post<{
        folder: string;
        folders: string[];
        files: InternalEmailDocument[];
      }>(this.globalService.url + 'admin/email/internal-documents/browser', {
        folder,
      })
      .subscribe({
        next: (res) => {
          this.internalFolder = res?.folder || folder || '';
          this.internalFolders = res?.folders || [];
          this.internalFiles = res?.files || [];
        },
        error: (err) => {
          console.error('Errore caricamento documenti interni:', err);
          alert(err?.error?.error || 'Errore caricamento documenti interni');
        },
      });
  }

  searchAppAttachments() {
    if (!this.canUseInternalDocuments) return;
    this.http
      .post<{
        sources: string[];
        results: InternalEmailDocument[];
      }>(this.globalService.url + 'admin/email/attachments/search', {
        query: this.attachmentSearchQuery,
        limit: 80,
      })
      .subscribe({
        next: (res) => {
          this.attachmentSearchSources = res?.sources || [];
          this.attachmentSearchResults = res?.results || [];
        },
        error: (err) => {
          console.error('Errore ricerca allegati app:', err);
          alert(err?.error?.error || 'Errore ricerca allegati app');
        },
      });
  }

  openInternalFolder(folder: string) {
    this.loadInternalDocuments(this.joinPath(this.internalFolder, folder));
  }

  goUpInternalFolder() {
    const parts = this.internalFolder.split('/').filter(Boolean);
    parts.pop();
    this.loadInternalDocuments(parts.join('/'));
  }

  toggleInternalAttachment(file: InternalEmailDocument) {
    const normalizedFile = this.normalizeAttachmentDocument(file);
    const exists = this.isInternalAttachmentSelected(file);
    if (exists) {
      this.selectedInternalAttachments = this.selectedInternalAttachments.filter(
        (item) => !this.sameInternalDocument(item, normalizedFile),
      );
      return;
    }
    this.selectedInternalAttachments = [...this.selectedInternalAttachments, normalizedFile];
  }

  isInternalAttachmentSelected(file: InternalEmailDocument): boolean {
    return this.selectedInternalAttachments.some((item) =>
      this.sameInternalDocument(item, file),
    );
  }

  private sameInternalDocument(
    a: InternalEmailDocument,
    b: InternalEmailDocument,
  ): boolean {
    const left = this.normalizeAttachmentDocument(a);
    const right = this.normalizeAttachmentDocument(b);
    return (
      left.source === right.source &&
      left.ownerId === right.ownerId &&
      left.folder === right.folder &&
      left.filename === right.filename
    );
  }

  private normalizeAttachmentDocument(file: InternalEmailDocument): InternalEmailDocument {
    return {
      ...file,
      source: file.source || 'internal',
      sourceLabel: file.sourceLabel || 'Documenti interni',
      ownerId: file.ownerId || '',
      ownerLabel: file.ownerLabel || 'Documenti interni',
      folder: file.folder || '',
    };
  }

  private joinPath(base: string, part: string): string {
    return [base, part].filter(Boolean).join('/');
  }

  trash(message: EmailMessage, event?: Event) {
    if (!this.canOrganize) return;
    event?.stopPropagation();
    this.http.post(this.globalService.url + `admin/email/messages/${message.id}/trash`, {}).subscribe({
      next: () => {
        if (this.selectedMessage?.id === message.id) this.selectedMessage = null;
        if (!message.read) {
          this.updateAccountUnreadCount(message.accountId, -1);
          this.notifyUnreadChanged();
        }
        this.loadMessages();
      },
      error: (err) => {
        console.error('Errore cestino email:', err);
        alert(err?.error?.error || 'Errore spostamento nel cestino');
      },
    });
  }

  accountName(account: EmailAccount): string {
    return account.label || account.email;
  }

  accountHasUnread(account: EmailAccount): boolean {
    return (account.unreadCount || 0) > 0;
  }

  accountHasConnectionIssue(account: EmailAccount): boolean {
    return account.connectionStatus === 'error' || account.smtpStatus === 'error' || account.imapStatus === 'error';
  }

  accountHealthSummary(account: EmailAccount): string {
    if (this.accountHasConnectionIssue(account)) {
      if (account.smtpStatus === 'error' && account.imapStatus === 'error') return 'SMTP e IMAP in errore';
      if (account.smtpStatus === 'error') return 'SMTP in errore';
      if (account.imapStatus === 'error') return 'IMAP in errore';
      return 'Connessione in errore';
    }
    if (account.connectionStatus === 'ok') return 'Connessione ok';
    return 'Connessione non ancora verificata';
  }

  accountHealthTitle(account: EmailAccount): string {
    return account.connectionError || this.accountHealthSummary(account);
  }

  sender(message: EmailMessage): string {
    if (message.folder === 'sent' || message.folder === 'drafts' || message.folder === 'outbox') {
      const recipients = (message.to || []).map((item) => item.email).filter(Boolean).join(', ');
      if (recipients) return 'A: ' + recipients;
      return message.folder === 'drafts' ? 'Bozza senza destinatario' : 'Nessun destinatario';
    }
    return message.fromName || message.fromEmail || 'Mittente sconosciuto';
  }

  fullSender(message: EmailMessage): string {
    return this.recipientDetails([{ name: message.fromName, email: message.fromEmail }]) || 'Mittente sconosciuto';
  }

  recipientDetails(recipients: Array<{ name: string; email: string }> | null | undefined): string {
    return (recipients || []).map(({ name, email }) =>
      name && email && name !== email ? `${name} <${email}>` : email || name || ''
    ).filter(Boolean).join(', ');
  }

  firstRecipient(message: EmailMessage): string {
    return message.to && message.to.length > 0 ? message.to[0].email : '';
  }

  messageDate(message: EmailMessage): string | null {
    return message.failedAt || message.receivedAt || message.sentAt || message.updatedAt || null;
  }

  isDraftMessage(message: EmailMessage): boolean {
    return message.folder === 'drafts' || message.folder === 'outbox' || message.sendStatus === 'draft' || message.sendStatus === 'failed';
  }

  isFailedMessage(message: EmailMessage): boolean {
    return message.sendStatus === 'failed';
  }

  messageStatusLabel(message: EmailMessage): string {
    if (this.isFailedMessage(message)) return 'Errore invio';
    if (message.folder === 'outbox') return 'In uscita';
    if (this.isDraftMessage(message)) return 'Bozza';
    return '';
  }

  editActionLabel(message: EmailMessage): string {
    return message.folder === 'drafts' && !this.isFailedMessage(message)
      ? 'Modifica bozza'
      : 'Modifica e reinvia';
  }

  attachmentLabel(attachment: EmailAttachment): string {
    const kb = attachment.size ? Math.ceil(attachment.size / 1024) : 0;
    return kb ? `${attachment.filename} · ${kb} KB` : attachment.filename;
  }

  private resetComposeAttachments() {
    this.selectedFiles = [];
    this.selectedExistingAttachments = [];
    this.selectedInternalAttachments = [];
    this.attachmentSearchQuery = '';
    this.attachmentSearchResults = [];
    if (this.canUseInternalDocuments) {
      this.searchAppAttachments();
    }
  }

  private applyComposeQueryParams(): void {
    const composeTo = String(this.route.snapshot.queryParamMap.get('composeTo') || '').trim();
    const composeSubject = String(
      this.route.snapshot.queryParamMap.get('composeSubject') || '',
    ).trim();

    if (composeTo) {
      this.newEmail(composeTo, composeSubject);
    }
  }

  private prefixedSubject(subject: string, prefix: string): string {
    const clean = String(subject || '').trim() || '(Senza oggetto)';
    return clean.toLowerCase().startsWith(prefix.toLowerCase())
      ? clean
      : `${prefix} ${clean}`;
  }

  private quotedBody(message: EmailMessage): string {
    return `\n\n--- Messaggio originale ---\nDa: ${this.fullSender(message)}\nData: ${this.formatMailDate(message)}\nOggetto: ${message.subject || '(Senza oggetto)'}\n\n${message.textBody || this.stripHtml(message.htmlBody)}`;
  }

  private forwardBody(message: EmailMessage): string {
    const recipients = (message.to || []).map((item) => item.email).join(', ');
    return `\n\n--- Messaggio inoltrato ---\nDa: ${this.fullSender(message)}\nA: ${recipients}\nData: ${this.formatMailDate(message)}\nOggetto: ${message.subject || '(Senza oggetto)'}\n\n${message.textBody || this.stripHtml(message.htmlBody)}`;
  }

  private formatMailDate(message: EmailMessage): string {
    const date = this.messageDate(message);
    return date ? new Date(date).toLocaleString('it-IT') : '';
  }

  private stripHtml(html: string): string {
    return String(html || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  }

  previewAttachment(attachment: EmailAttachment) {
    this.attachmentViewer.open(
      { originalName: attachment.filename || 'allegato' },
      this.fetchAttachmentBlob(attachment).pipe(map(blob => blob.type ? blob : new Blob([blob], {
        type: attachment.contentType || 'application/octet-stream',
      }))),
    );
  }

  downloadAttachment(attachment: EmailAttachment) {
    this.fetchAttachmentBlob(attachment).subscribe({
      next: (blob) => {
        void downloadFile(blob, attachment.filename || 'allegato');
      },
      error: (err) => {
        console.error('Errore download allegato:', err);
        alert(err?.error?.error || 'Errore download allegato');
      },
    });
  }

  private fetchAttachmentBlob(attachment: EmailAttachment) {
    return this.http
      .get(
        this.globalService.url + `admin/email/attachments/${attachment.id}/download`,
        { responseType: 'blob' },
      );
  }

  private textToHtml(text: string): string {
    return String(text || '')
      .split(/\n{2,}/)
      .map((p) => `<p>${p.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n/g, '<br>')}</p>`)
      .join('');
  }

  private updateAccountUnreadCount(accountId: number, delta: number) {
    const account = this.accounts.find((item) => item.id === accountId);
    if (!account) return;
    account.unreadCount = Math.max(0, (account.unreadCount || 0) + delta);
  }

  private notifyUnreadChanged() {
    window.dispatchEvent(new CustomEvent('emailUnreadChanged'));
  }
}
