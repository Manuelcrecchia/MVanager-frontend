import {numberingServiceStub} from './shared/numbering.spec-support';
import { HttpBackend, HttpErrorResponse, HttpHeaders, HttpParams, HttpRequest, HttpResponse } from '@angular/common/http';
import { Injector } from '@angular/core';
import { firstValueFrom, of, throwError } from 'rxjs';
import { AuthInterceptorService } from './auth-interceptor.service';
import { OfflineService, OfflineSession } from './offline/offline.service';

describe('AuthInterceptorService online saves', () => {
  let offline: OfflineService;
  let interceptor: AuthInterceptorService;
  let global: any;
  let popup: any;
  const baseUrl = 'https://auth-save.test/';
  const req = () => new HttpRequest('POST', baseUrl + 'customers/save', { name: 'Cliente' });
  beforeEach(async () => {
    global = { ...numberingServiceStub(), token: 'e30.' + btoa(JSON.stringify({ id: 9, tenantId: 'test', exp: Math.floor(Date.now() / 1000) + 3600 })) + '.test', logout: jasmine.createSpy('logout') };
    const session = (): OfflineSession => ({ baseUrl, tenant: 'test', token: global.token, role: 'admin' });
    offline = new OfflineService({ get: () => session } as unknown as Injector, { handle: () => of(new HttpResponse({ body: { protocol: 1 } })) } as HttpBackend);
    for (const row of await offline.store.all('queue')) await offline.store.remove('queue', row.id);
    popup = { showHttpError: jasmine.createSpy(), scheduleHttpError: jasmine.createSpy() };
    interceptor = new AuthInterceptorService(global, { tenant: 'test' } as any, popup, offline);
    spyOnProperty(navigator, 'onLine', 'get').and.returnValue(true);
  });
  it('delivers successful online responses without warning popups or residual queue entries', async () => {
    const result = await firstValueFrom(interceptor.intercept(req(), { handle: () => of(new HttpResponse({ body: { id: 7 } })) }));
    expect((result as HttpResponse<any>).body).toEqual({ id: 7 });
    expect(offline.operations.value).toEqual([]);
    expect(popup.scheduleHttpError).not.toHaveBeenCalled();
    expect(global.logout).not.toHaveBeenCalled();
  });
  it('requests a fresh login on 401 while preserving the submitted data', async () => {
    const error = new HttpErrorResponse({ status: 401, error: { error: 'Sessione scaduta' } });
    await expectAsync(firstValueFrom(interceptor.intercept(req(), { handle: () => throwError(() => error) }))).toBeRejectedWith(error);
    expect(global.logout).toHaveBeenCalledTimes(1);
    expect(popup.showHttpError).toHaveBeenCalledWith(error, jasmine.any(String), 'Sessione scaduta');
    expect(offline.operations.value[0].state).toBe('waiting');
  });
  it('lascia gestire la conferma delle fatture precedenti senza un popup di errore generico', async () => {
    const error = new HttpErrorResponse({ status: 409, error: {
      code: 'PREVIOUS_INVOICES_UNSENT', sequenceWarning: { documents: [{ id: 2 }], fingerprint: 'test' },
    } });
    const request = new HttpRequest('POST', baseUrl + 'invoices/send', { id: 3 });
    await expectAsync(firstValueFrom(interceptor.intercept(request, { handle: () => throwError(() => error) }))).toBeRejectedWith(error);
    expect(popup.scheduleHttpError).not.toHaveBeenCalled();
    expect(popup.showHttpError).not.toHaveBeenCalled();
  });
  it('returns validation details to the form and respects local error handling', async () => {
    const error = new HttpErrorResponse({ status: 422, error: { error: 'Cliente incompleto', fields: ['name'] } });
    const request = req().clone({ setHeaders: { 'X-Skip-Global-Error-Popup': 'true' } });
    await expectAsync(firstValueFrom(interceptor.intercept(request, { handle: () => throwError(() => error) }))).toBeRejectedWith(error);
    expect(offline.operations.value).toEqual([]);
    expect(popup.scheduleHttpError).not.toHaveBeenCalled();
    expect(global.logout).not.toHaveBeenCalled();
  });
  it('shows pending delivery in the save panel without a generic connection popup', async () => {
    await expectAsync(firstValueFrom(interceptor.intercept(req(), { handle: () => throwError(() => new HttpErrorResponse({ status: 0 })) }))).toBeRejectedWith(jasmine.objectContaining({ error: jasmine.objectContaining({ code: 'OFFLINE_PENDING' }) }));
    expect(offline.operations.value[0].state).toBe('waiting');
    expect(popup.scheduleHttpError).not.toHaveBeenCalled();
    expect(popup.showHttpError).not.toHaveBeenCalled();
  });
});

describe('AuthInterceptorService errori di accesso', () => {
  let global: any;
  let popup: any;
  let interceptor: AuthInterceptorService;
  beforeEach(() => {
    global = { ...numberingServiceStub(), token: 'previous-session', logout: jasmine.createSpy('logout') };
    popup = { showHttpError: jasmine.createSpy('showHttpError'), scheduleHttpError: jasmine.createSpy('scheduleHttpError') };
    interceptor = new AuthInterceptorService(global, { tenant: 'test' } as any, popup,
      { intercept: (request: any, send: any) => send(request) } as any);
  });

  for (const status of [0, 401, 403, 429, 500]) {
    it(`lascia alla pagina login il solo messaggio di errore HTTP ${status}`, async () => {
      const error = new HttpErrorResponse({ status, error: { response: 'Credenziali non valide' } });
      const request = new HttpRequest('POST', 'http://mvanager.localhost:5001/login/admin', { email: 'test@example.test', password: 'wrong-test' });
      await expectAsync(firstValueFrom(interceptor.intercept(request, { handle: () => throwError(() => error) }))).toBeRejectedWith(error);
      expect(popup.showHttpError).not.toHaveBeenCalled();
      expect(popup.scheduleHttpError).not.toHaveBeenCalled();
      expect(global.logout).not.toHaveBeenCalled();
    });
  }

  for (const path of ['/api/LOGIN/admin/', '/admin/sendCode', '/admin/verifyCode', '/admin/restorePassword']) {
    it(`gestisce localmente anche il percorso pubblico ${path}`, async () => {
      const error = new HttpErrorResponse({ status: 401 });
      await expectAsync(firstValueFrom(interceptor.intercept(new HttpRequest('POST', path, {}), { handle: () => throwError(() => error) }))).toBeRejectedWith(error);
      expect(popup.showHttpError).not.toHaveBeenCalled();
      expect(popup.scheduleHttpError).not.toHaveBeenCalled();
      expect(global.logout).not.toHaveBeenCalled();
    });
  }

  it('mantiene la scadenza sessione per le richieste protette con login nella query', async () => {
    const error = new HttpErrorResponse({ status: 401 });
    await expectAsync(firstValueFrom(interceptor.intercept(new HttpRequest('GET', '/customers/getAll?returnTo=/login/admin'), { handle: () => throwError(() => error) }))).toBeRejectedWith(error);
    expect(global.logout).toHaveBeenCalledTimes(1);
    expect(popup.showHttpError).toHaveBeenCalledTimes(1);
  });
});

describe('AuthInterceptorService link pubblici dei preventivi', () => {
  let interceptor: AuthInterceptorService;
  let global: any;
  let popup: any;
  const url = 'https://api.example.test/quotes/accept/' + 'a'.repeat(48) + '/details';
  beforeEach(() => {
    global = { ...numberingServiceStub(), token: 'expired-private-session', logout: jasmine.createSpy('logout') };
    popup = { showHttpError: jasmine.createSpy(), scheduleHttpError: jasmine.createSpy() };
    interceptor = new AuthInterceptorService(global, { tenant: 'remembered-other-company' } as any, popup,
      { intercept: (request: any, send: any) => send(request) } as any);
  });

  it('usa l’azienda del link e non l’account privato ricordato nel browser', async () => {
    const request = new HttpRequest('GET', url, {
      params: new HttpParams().set('tenant', 'link-company'),
      headers: new HttpHeaders({ Authorization: 'Bearer another-private-session', 'X-Tenant-Id': 'remembered-other-company' }),
    });
    let sent: HttpRequest<any> | undefined;
    await firstValueFrom(interceptor.intercept(request, { handle: value => { sent = value; return of(new HttpResponse({ body: {} })); } }));
    expect(sent?.headers.get('X-Tenant-Id')).toBe('link-company');
    expect(sent?.headers.has('Authorization')).toBeFalse();
  });

  it('mantiene autenticazione e controllo sessione sugli invii riservati agli amministratori', async () => {
    let sent: HttpRequest<any> | undefined;
    const error = new HttpErrorResponse({ status: 401 });
    const request = new HttpRequest('POST', 'https://api.example.test/quotes/sendAcceptanceRequest?returnTo=' + encodeURIComponent(url), {});
    await expectAsync(firstValueFrom(interceptor.intercept(request, { handle: value => { sent = value; return throwError(() => error); } }))).toBeRejectedWith(error);
    expect(sent?.headers.get('Authorization')).toBe('Bearer expired-private-session');
    expect(sent?.headers.get('X-Tenant-Id')).toBe('remembered-other-company');
    expect(global.logout).toHaveBeenCalled();
  });

  it('senza azienda nel link lascia al server la risoluzione dall’host', async () => {
    let sent: HttpRequest<any> | undefined;
    await firstValueFrom(interceptor.intercept(new HttpRequest('GET', url), { handle: value => { sent = value; return of(new HttpResponse({ body: {} })); } }));
    expect(sent?.headers.has('X-Tenant-Id')).toBeFalse();
    expect(sent?.headers.has('Authorization')).toBeFalse();
  });

  for (const status of [401, 403, 410, 429]) {
    it(`lascia alla pagina pubblica l’errore ${status} senza logout o messaggi sulla sessione privata`, async () => {
      const error = new HttpErrorResponse({ status, error: { error: 'Errore del link' } });
      await expectAsync(firstValueFrom(interceptor.intercept(new HttpRequest('GET', url), { handle: () => throwError(() => error) }))).toBeRejectedWith(error);
      expect(global.logout).not.toHaveBeenCalled();
      expect(popup.showHttpError).not.toHaveBeenCalled();
      expect(popup.scheduleHttpError).not.toHaveBeenCalled();
    });
  }
});
