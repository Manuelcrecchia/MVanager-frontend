import { Component, OnInit } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { ActivatedRoute, Router } from '@angular/router';
import { GlobalService } from '../../service/global.service';
import { AttachmentViewerService } from '../../shared/attachment-viewer/attachment-viewer.service';

@Component({
  selector: 'app-permission-detail',
  templateUrl: './permission-detail.component.html',
  styleUrls: ['./permission-detail.component.css'],
})
export class PermissionDetailComponent implements OnInit {

  readonly realtimeResources = ["leave_requests"];
  refreshRealtimeData(): void | boolean | Promise<void | boolean> {
    this.loadDetail();
  }
  request: any | null = null;
  requestId = 0;
  loading = true;
  errorMessage = '';
  private categoryLabels = new Map<string, string>();
  private attachmentSource: unknown;
  private attachmentList: any[] = [];

  constructor(
    private http: HttpClient,
    private route: ActivatedRoute,
    private router: Router,
    public globalService: GlobalService,
    private attachmentViewer: AttachmentViewerService,
  ) {}

  ngOnInit(): void {
    this.loadDetail();
  }

  private loadDetail(): void {
    this.globalService.loadTenantConfig(false, { showError: false }).then(() => {
      for (const category of this.globalService.getLeaveCategories()) {
        this.categoryLabels.set(String(category.key), String(category.label || category.key));
      }
    });

    this.requestId = Number(this.route.snapshot.paramMap.get('id'));
    if (!this.requestId) {
      this.loading = false;
      this.errorMessage = 'Permesso non trovato.';
      return;
    }

    this.http.get<any>(this.globalService.url + `permission/detail/${this.requestId}`).subscribe({
      next: (request) => {
        this.request = request;
        this.loading = false;
      },
      error: (error) => {
        this.loading = false;
        this.errorMessage = error?.error?.error || 'Impossibile caricare la scheda del permesso.';
      },
    });
  }

  get employeeName(): string {
    const name = `${this.request?.employee?.nome || ''} ${this.request?.employee?.cognome || ''}`.trim();
    return name || `Dipendente #${this.request?.employeeId || '-'}`;
  }

  get categoryLabel(): string {
    const key = String(this.request?.categoria || '');
    return this.categoryLabels.get(key) || key || '-';
  }

  get typeLabel(): string {
    if (this.request?.tipoPermesso === 'giornaliero') return 'Giornaliero';
    if (this.request?.tipoPermesso === 'settimanale') return 'Settimanale';
    if (this.request?.tipoPermesso === 'parziale') return 'Parziale';
    return this.request?.tipoPermesso || '-';
  }

  get statusLabel(): string {
    if (this.request?.status === 'in attesa') return 'In attesa';
    if (this.request?.status === 'accettato') return 'Accettato';
    if (this.request?.status === 'rifiutato') return 'Rifiutato';
    if (this.request?.status === 'modificato') return 'Da confermare';
    return this.request?.status || '-';
  }

  get attachments(): any[] {
    const value = this.request?.allegati;
    // Keep the entries stable between change detection cycles: replacing them
    // on every mouse/pointer event destroys the button before its click fires.
    if (value === this.attachmentSource) return this.attachmentList;
    this.attachmentSource = value;
    try {
      const parsed = typeof value === 'string' ? JSON.parse(value) : value;
      this.attachmentList = Array.isArray(parsed) ? parsed : [];
    } catch {
      this.attachmentList = [];
    }
    return this.attachmentList;
  }

  openAttachment(attachment: any, index: number): void {
    if (!this.requestId || index < 0) return;
    this.attachmentViewer.open(
      {
        originalName: attachment?.filename || `allegato-${index + 1}`,
        size: Number(attachment?.size || 0),
      },
      this.http.get(
        this.globalService.url + `permission/${this.requestId}/attachments/${index}`,
        { responseType: 'blob' },
      ),
    );
  }

  back(): void {
    this.router.navigateByUrl('/homeAdmin/gestionepermessi');
  }
}
