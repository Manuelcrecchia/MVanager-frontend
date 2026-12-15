import { OfflineService } from './offline/offline.service';
import { Injectable } from '@angular/core';
import { HttpInterceptor, HttpRequest, HttpHandler, HttpEvent, HttpErrorResponse, HttpResponse } from '@angular/common/http';
import { Observable, throwError } from 'rxjs';
import { catchError, tap } from 'rxjs/operators';
import { GlobalService } from './service/global.service';
import { TenantService } from './service/tenant.service';
import { PopupServiceService } from './componenti/popup/popup-service.service';
import { getRealtimeClientId } from './service/realtime-client-id';

@Injectable({
  providedIn: 'root'
})
export class AuthInterceptorService implements HttpInterceptor {
  constructor(
    private globalService: GlobalService,
    private tenantService: TenantService,
    private popup: PopupServiceService,
    private offline: OfflineService,
  ) {}

  intercept(req: HttpRequest<any>, next: HttpHandler): Observable<HttpEvent<any>> {
    const token = this.globalService.token;
    const publicQuoteLink = this.isPublicQuoteLink(req.url);
    let headers = req.headers;
    if (publicQuoteLink) {
      // Bearer links belong to the company in the invitation, independently of
      // any administrator/employee session previously used in this browser.
      headers = headers.delete('Authorization').delete('X-Tenant-Id');
      const tenant = new URL(req.urlWithParams, 'http://localhost').searchParams.get('tenant')?.trim().toLowerCase();
      if (tenant && /^[a-z0-9][a-z0-9_-]{1,79}$/.test(tenant)) headers = headers.set('X-Tenant-Id', tenant);
    } else {
      headers = headers.set('X-Tenant-Id', this.tenantService.tenant)
        .set('X-MV-Realtime-Client', getRealtimeClientId());
    }
    if (token && !publicQuoteLink) {
      headers = headers.set('Authorization', `Bearer ${token}`);
    }
    const cloned = req.clone({ headers });

    const response = publicQuoteLink ? next.handle(cloned) : this.offline.intercept(cloned, request => next.handle(request));
    return response.pipe(
      tap(event => {if (event instanceof HttpResponse) this.globalService.observeEntityNumbers(event.body);}),
      catchError((err: HttpErrorResponse) => {
        if (err.error?.code === 'OFFLINE_PENDING') return throwError(() => err);
        // Login/recovery screens own their errors; a failed login is not an expired session.
        if (publicQuoteLink || this.isPublicAuthRequest(cloned.url)) return throwError(() => err);
        if (err.status === 401) {
          this.popup.showHttpError(err, 'Sessione scaduta. Effettua di nuovo il login.', 'Sessione scaduta');
          this.globalService.logout();
          return throwError(() => err);
        }
        if (err.status === 403) {
          this.popup.showHttpError(err, this.describeForbidden(cloned.url), 'Accesso non consentito');
          return throwError(() => err);
        }

        if (this.shouldShowGlobalHttpError(cloned, err)) {
          this.popup.scheduleHttpError(
            err,
            this.defaultHttpFallback(err),
            'Operazione non riuscita',
          );
        }

        return throwError(() => err);
      })
    );
  }

  private isPublicQuoteLink(url: string): boolean {
    const path = new URL(url, 'http://localhost').pathname;
    return /(?:^|\/)quotes\/accept\/[a-f0-9]{32,64}(?:\/(?:details|pdf|requestOtp|verifyOtp|confirmJson|confirm|withdraw))?\/?$/i.test(path);
  }

  private shouldShowGlobalHttpError(req: HttpRequest<any>, err: HttpErrorResponse): boolean {
    if (!err || req.headers.has('X-Skip-Global-Error-Popup')) {
      return false;
    }

    if (err.status === 409 && err.error?.code === 'PREVIOUS_INVOICES_UNSENT' && err.error?.sequenceWarning) return false;
    return !this.isPublicAuthRequest(req.url);
  }

  private isPublicAuthRequest(url: string): boolean {
    const path = new URL(url, 'http://localhost').pathname.toLowerCase();
    return /(?:^|\/)(?:login|sendcode|verifycode|restorepassword|forgot)(?:\/|$)/.test(path);
  }

  private defaultHttpFallback(err: HttpErrorResponse): string {
    if (err.status === 0) {
      return 'Impossibile connettersi al server. Controlla la connessione e riprova.';
    }

    if (err.status >= 500) {
      return 'Il server ha risposto con un errore. Riprova tra poco o contatta l\'assistenza.';
    }

    if (err.status === 404) {
      return 'La risorsa richiesta non e\' stata trovata. Aggiorna la pagina e riprova.';
    }

    return 'Operazione non completata. Controlla i dati inseriti e riprova.';
  }

  private describeForbidden(url: string): string {
    const value = String(url || '').toLowerCase();
    if (value.includes('/vehicles/')) return 'Non hai i permessi per visualizzare o gestire i mezzi.';
    if (value.includes('/equipment/')) return 'Non hai i permessi per visualizzare o gestire le attrezzature.';
    if (value.includes('/employees/')) return 'Non hai i permessi per visualizzare i dipendenti.';
    if (value.includes('/customers/')) return 'Non hai i permessi necessari per questa operazione sui clienti.';
    if (value.includes('/quotes/')) return 'Non hai i permessi necessari per questa operazione sui preventivi.';
    if (value.includes('/calendar')) return 'Non hai i permessi necessari per il calendario.';
    return 'Non hai i permessi necessari per questa operazione.';
  }

}
