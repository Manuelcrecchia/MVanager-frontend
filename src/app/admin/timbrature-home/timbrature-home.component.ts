import { Subscription } from 'rxjs';
import { Component, OnInit, OnDestroy } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { GlobalService } from '../../service/global.service';

@Component({
  selector: 'app-timbrature-home',
  templateUrl: './timbrature-home.component.html',
  styleUrls: ['./timbrature-home.component.css'],
})
export class TimbratureHomeComponent implements OnInit, OnDestroy {
  showArchived = false;
  private employeeRequest?: Subscription;
  private employeeRequestId = 0;
  private reviewsRequest?: Subscription;
  private destroyed = false;

  toggleArchived(): void { this.showArchived = !this.showArchived; this.employeeSearch = ''; this.employees = []; this.reviews = []; this.activeReview = null; this.loadEmployees(); this.loadReviews(); }
  ngOnDestroy(): void { this.destroyed = true; this.employeeRequestId++; this.employeeRequest?.unsubscribe(); this.reviewsRequest?.unsubscribe(); }

  readonly realtimeResources = ["stamping","employees","attendance"];
  refreshRealtimeData(): void | boolean | Promise<void | boolean> {
    this.loadEmployees(true);
    this.loadReviews();
  }
  employees: any[] = [];
  selectedDate: string = '';
  loading: boolean = false;
  stampingConfig: any = {
    mode: 'customer_tag',
    warehouseLabel: 'Magazzino',
    warehouseLocations: [{ tagId: 'MAGAZZINO', locationId: '__warehouse__', label: 'Magazzino' }],
  };
  reviews: any[] = [];
  reviewError = '';
  activeReview: any = null;
  reviewStamps: any[] = [];
  reviewStampId: number | null = null;
  reviewNote = '';
  reviewKind = '';
  reviewTime = '';
  reviewSite = '';
  reviewSaving = false;
  loadReviews(): void {
    if (this.destroyed) return;
    this.reviewsRequest?.unsubscribe();
    this.reviewsRequest = this.http.get<any[]>(`${this.global.url}admin/stamping/reviews?archived=${this.showArchived}`).subscribe({next: rows => { this.reviews = rows; this.reviewError = ''; }, error: () => this.reviewError = 'Impossibile caricare le timbrature da verificare. Riprova.'});
  }
  prepareReview(row: any): void {
    this.reviewKind = ''; this.reviewSite = row.customerId || '';
    const local = new Date(row.capturedAt); this.reviewTime = new Date(+local - local.getTimezoneOffset() * 60000).toISOString().slice(0,16);
    this.activeReview = row; this.reviewStampId = null; this.reviewNote = ''; this.reviewStamps = [];
    const day = new Intl.DateTimeFormat('en-CA', {timeZone: 'Europe/Rome'}).format(new Date(row.capturedAt));
    this.http.get<any>(`${this.global.url}admin/stamping/${row.employeeId}/${day}`).subscribe({ next: data => this.reviewStamps = (data.works || []).flatMap((work: any) => (work.stamps || []).map((stamp: any) => ({...stamp, site: work.label || work.customerId}))), error: () => this.reviewError = 'Impossibile caricare le presenze da collegare.' });
  }
  openManualReview(row: any): void {
    const day = new Intl.DateTimeFormat('en-CA', {timeZone: 'Europe/Rome'}).format(new Date(row.capturedAt));
    this.router.navigate(['/homeAdmin/timbratureDettaglio', row.employeeId, day]);
  }
  createReviewStamp(): void {
    if (!this.activeReview || this.reviewSaving || !this.reviewKind || !this.reviewNote.trim() || !this.reviewSite.trim() || !this.reviewTime) return;
    this.reviewSaving = true;
    this.http.post<any>(`${this.global.url}admin/stamping/reviews/${this.activeReview.id}/resolve`, {action:'approve', customerId:this.reviewSite.trim(), tipo:this.reviewKind, timestamp:new Date(this.reviewTime).toISOString(), note:this.reviewNote}).subscribe({next: () => {
      this.reviewSaving = false; this.activeReview = null; this.loadReviews(); this.loadEmployees(true);
    },error: err => {this.reviewSaving=false;this.reviewError=err.error?.error || 'Impossibile inserire la presenza verificata.';}});
  }

  resolveReview(action: string): void {
    if (!this.activeReview || this.reviewSaving || !this.reviewNote.trim()) return;
    this.reviewSaving = true;
    this.http.post(`${this.global.url}admin/stamping/reviews/${this.activeReview.id}/resolve`, {action, stampingId: this.reviewStampId, note: this.reviewNote}).subscribe({next: () => {this.reviewSaving = false; this.activeReview = null; this.loadReviews();}, error: err => {this.reviewSaving = false; this.reviewError = err.error?.error || 'Impossibile concludere la verifica.';}});
  }
  employeeSearch = '';

  constructor(
    private http: HttpClient,
    private router: Router,
    public global: GlobalService,
  ) {}

  ngOnInit(): void {
    const today = new Date();
    this.selectedDate = today.toISOString().split('T')[0];
    this.loadEmployees();
    this.loadReviews();
  }

  get filteredEmployees(): any[] {
    const query = this.normalizeSearch(this.employeeSearch);
    if (!query) return this.employees;

    return this.employees.filter((emp) => {
      const text = this.normalizeSearch([
        emp?.nome,
        emp?.cognome,
        emp?.email,
        emp?.cellulare,
        emp?.hasError ? 'errori errore anomalie' : 'ok corretto',
        emp?.errorsCount,
      ].join(' '));

      return text.includes(query);
    });
  }

  // 🔹 Carica dipendenti e controlla errori
loadEmployees(silent = false): void {
    if (this.destroyed) return;
    this.employeeRequest?.unsubscribe();
    const requestId = ++this.employeeRequestId, token = this.global.token;
    if (!silent) this.loading = true;
    this.employeeRequest = this.http
      .get<any>(
        `${this.global.url}admin/stamping/employees?date=${encodeURIComponent(this.selectedDate)}&archived=${this.showArchived}`
      )
      .subscribe({
        next: (res) => {
          if (this.destroyed || requestId !== this.employeeRequestId || token !== this.global.token) return;
          this.employees = res.employees || [];
          if (!silent) this.applyStampingConfig(res.stampingConfig || this.stampingConfig);
          this.loading = false;
        },
        error: (err) => {
          if (this.destroyed || requestId !== this.employeeRequestId || token !== this.global.token) return;
          console.error('Errore caricamento dipendenti:', err);
          this.loading = false;
          alert('Errore durante il caricamento delle timbrature');
        },
      });
  }

  // 🔹 Naviga nel dettaglio giornaliero
  openDetail(emp: any): void {
    this.router.navigate(['/homeAdmin/timbratureDettaglio', emp.id, this.selectedDate]);
  }

  // 🔹 Cambia giorno
  changeDate(delta: number): void {
    const current = new Date(this.selectedDate);
    current.setDate(current.getDate() + delta);
    this.selectedDate = current.toISOString().split('T')[0];
    this.loadEmployees();
    this.loadReviews();
  }

  back(): void {
    this.router.navigateByUrl('/homeAdmin');
  }

  isWarehouseMode(): boolean {
    return this.stampingConfig?.mode === 'warehouse';
  }

  getWarehouseModeLabel(): string {
    const locations = Array.isArray(this.stampingConfig?.warehouseLocations)
      ? this.stampingConfig.warehouseLocations
      : [];
    const validLocations = locations.filter((location: any) =>
      String(location?.locationId || location?.tagId || location?.label || '').trim()
    );

    if (validLocations.length > 1) {
      return `${validLocations.length} sedi aziendali`;
    }

    return (
      validLocations[0]?.label ||
      this.stampingConfig?.warehouseLabel ||
      'Magazzino'
    );
  }

  private normalizeSearch(value: unknown): string {
    return String(value || '')
      .normalize('NFD')
      .replace(/\p{Diacritic}/gu, '')
      .toLowerCase()
      .trim();
  }

  private applyStampingConfig(config: any): void { this.stampingConfig = config || this.stampingConfig; }
}
