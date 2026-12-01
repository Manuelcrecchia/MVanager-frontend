import { CommonModule } from '@angular/common';
import { Component, OnDestroy, OnInit } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Subscription, debounceTime, firstValueFrom } from 'rxjs';
import { GlobalService } from '../../service/global.service';
import { CustomerEmailEventsService } from '../../service/customer-email-events.service';
import { PopupServiceService } from '../../componenti/popup/popup-service.service';

export interface CustomerEmailRequest {
  id: number; subject: string; recipient: string; numeroCliente: string;
  status: string; lastError?: string; unavailable?: string;
}

@Component({
  selector: 'app-customer-email-confirmations', standalone: true, imports: [CommonModule],
  template: `<section *ngIf="rows[0] as row" class="customer-email-confirmation" role="region" aria-label="Conferma email cliente">
    <strong>Vuoi inviare la mail al cliente?</strong>
    <p>{{ row.subject }}<span *ngIf="row.numeroCliente"> · Cliente {{ global.customerNumber(row.numeroCliente) }}</span></p>
    <p *ngIf="row.recipient" class="recipient">{{ row.recipient }}</p>
    <p *ngIf="row.unavailable" role="alert">{{ row.unavailable }}</p>
    <p *ngIf="row.status === 'failed'">L’ultimo invio non è confermato. Verifica la consegna prima di riprovare.</p>
    <p *ngIf="error" role="alert">{{ error }}</p>
    <small *ngIf="rows.length > 1">Altre richieste da confermare: {{ rows.length - 1 }}{{ rows.length === 30 ? '+' : '' }}</small>
    <div class="actions">
      <button type="button" class="btn btn-outline-secondary" (click)="decide(row, false)" [disabled]="busy">No</button>
      <button type="button" class="btn btn-primary" (click)="decide(row, true)" [disabled]="busy || !!row.unavailable || !row.recipient">Sì</button>
    </div>
  </section>`,
  styles: [`.customer-email-confirmation{position:fixed;right:20px;bottom:96px;z-index:850;width:min(420px,calc(100vw - 32px));max-height:min(70vh,calc(100dvh - 128px));overflow:auto;padding:20px;background:var(--mv-surface,#fff);color:var(--mv-text,#173b63);border:2px solid var(--mv-blue-600,#286da8);border-radius:16px;box-shadow:0 12px 40px #173b6333}.customer-email-confirmation strong{font-size:1.08rem}.customer-email-confirmation p{margin:10px 0;overflow-wrap:anywhere}.recipient{font-weight:600}.actions{display:flex;justify-content:flex-end;gap:12px;margin-top:16px}.actions button{min-width:80px;min-height:44px}@media(max-width:600px){.customer-email-confirmation{right:16px;bottom:calc(88px + env(safe-area-inset-bottom))}}`],
})
export class CustomerEmailConfirmationsComponent implements OnInit, OnDestroy {
  rows: CustomerEmailRequest[] = [];
  busy = false;
  error = '';
  private loading = false;
  private lastToken = '';
  private destroyed = false;
  private subscription?: Subscription;
  private timer?: ReturnType<typeof setInterval>;
  constructor(private http: HttpClient, public global: GlobalService, private events: CustomerEmailEventsService, private popup: PopupServiceService) {}
  private get api(): string { return this.global.url + 'admin/customer-email-approvals'; }
  ngOnInit(): void {
    this.subscription = this.events.changed.pipe(debounceTime(300)).subscribe(() => void this.load());
    this.timer = setInterval(() => void this.load(), 30000);
    void this.load();
  }
  ngOnDestroy(): void { this.destroyed = true; this.subscription?.unsubscribe(); clearInterval(this.timer); this.rows = []; }
  async load(): Promise<void> {
    if (this.loading || this.busy || this.destroyed || !this.global.token || this.global.consultationOnly) return;
    const token = this.global.token;
    if (this.lastToken !== token) { this.rows = []; this.error = ''; this.lastToken = token; }
    this.loading = true;
    try {
      const rows = await firstValueFrom(this.http.get<CustomerEmailRequest[]>(this.api, { headers: this.global.headers.set('X-Skip-Global-Error-Popup', '1') }));
      if (!this.destroyed && token === this.global.token) this.rows = rows;
    } catch { /* No mail is sent if the list cannot be loaded. */ }
    finally { this.loading = false; }
  }
  async decide(row: CustomerEmailRequest, send: boolean): Promise<void> {
    if (this.busy) return;
    if (send && row.status === 'failed' && !await this.popup.confirm('La mail potrebbe essere già stata consegnata. Hai verificato e vuoi autorizzare un nuovo invio?', 'Vuoi inviare la mail al cliente?', { confirmLabel: 'Sì', cancelLabel: 'No' })) return;
    const token = this.global.token;
    this.busy = true; this.error = '';
    try {
      await firstValueFrom(this.http.post(this.api + '/' + row.id + '/decision', { decision: send ? 'send' : 'skip', confirmed: true, recipient: row.recipient }, { headers: this.global.headers.set('X-Skip-Global-Error-Popup', '1') }));
      if (token === this.global.token) this.rows = this.rows.filter(item => item.id !== row.id);
    } catch (error: any) { if (token === this.global.token) this.error = error.error?.error || 'Scelta non completata. Riprova.'; }
    finally { this.busy = false; if (!this.destroyed && token === this.global.token) await this.load(); }
  }
}
