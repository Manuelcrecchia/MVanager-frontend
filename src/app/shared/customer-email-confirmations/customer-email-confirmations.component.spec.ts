import { CustomerPortalEmailsComponent } from '../../admin/customer-portal/customer-portal-emails.component';
import { HttpHeaders } from '@angular/common/http';
import { of, Subject, throwError } from 'rxjs';
import { CustomerEmailConfirmationsComponent, CustomerEmailRequest } from './customer-email-confirmations.component';
import { CustomerEmailEventsService } from '../../service/customer-email-events.service';
import { CalendarHomeComponent } from '../../admin/calendar/calendar-home/calendar-home.component';
import { isOfflineRead, isProtectedWrite, canReplayAutomatically } from '../../offline/offline-policy';

describe('Conferma email clienti', () => {
  const row: CustomerEmailRequest = { id: 1, subject: 'Copia firmata', recipient: 'cliente@example.test', numeroCliente: '1', status: 'pending' };
  function setup() {
    const global = { url: '/api/', token: 'admin-a', headers: new HttpHeaders(), consultationOnly: false };
    const http = { get: jasmine.createSpy('get').and.returnValue(of([row])), post: jasmine.createSpy('post').and.returnValue(of({ status: 'skipped' })) };
    const popup = { confirm: jasmine.createSpy('confirm').and.resolveTo(false) };
    const component = new CustomerEmailConfirmationsComponent(http as any, global as any, new CustomerEmailEventsService(), popup as any);
    return { component, http, popup, global };
  }
  it('leggere e riaprire le richieste non esegue invii; No registra solo la rinuncia', async () => {
    const { component, http } = setup();
    await component.load(); await component.load(); expect(http.post).not.toHaveBeenCalled();
    await component.decide(row, false);
    expect(http.post.calls.count()).toBe(1);
    expect(http.post.calls.mostRecent().args[1]).toEqual({ decision: 'skip', confirmed: true, recipient: row.recipient });
    const popup = { confirm: jasmine.createSpy('confirm').and.resolveTo(false) };
    const portal = new CustomerPortalEmailsComponent(http as any, {url:'/api/',headers:new HttpHeaders()} as any, null as any, popup as any);
    await portal.retry(2);
    expect(http.post.calls.mostRecent().args[0]).toBe('/api/admin/customer-email-approvals/2/decision');
    expect(http.post.calls.mostRecent().args[1]).toEqual({decision:'skip',confirmed:true});

  });
  it('Sì autorizza solo la singola email mostrata', async () => {
    const { component, http } = setup();
    await component.decide(row, true);
    expect(http.post.calls.count()).toBe(1);
    expect(http.post.calls.mostRecent().args[0]).toBe('/api/admin/customer-email-approvals/1/decision');
    expect(http.post.calls.mostRecent().args[1].decision).toBe('send');
  });
  it('un errore non riprogramma invii e il nuovo tentativo richiede un altro Sì', async () => {
    const { component, http, popup } = setup();
    await component.load();
    http.post.and.returnValue(throwError(() => ({ error: { error: 'Consegna non confermata' } })));
    await component.decide(row, true); await component.load();
    expect(component.error).toBe('Consegna non confermata'); expect(http.post.calls.count()).toBe(1);
    await component.decide({ ...row, status: 'failed' }, true);
    expect(popup.confirm).toHaveBeenCalled(); expect(http.post.calls.count()).toBe(1);
  });
  it('non conserva le approvazioni offline e non le ripete automaticamente', () => {
    const path = '/admin/customer-email-approvals/1/decision';
    expect(isOfflineRead('GET', '/admin/customer-email-approvals')).toBeFalse();
    expect(isProtectedWrite('POST', path)).toBeFalse();
    expect(canReplayAutomatically('POST', path)).toBeFalse();
  });
  it('ignora le risposte della sessione precedente', async () => {
    const { component, http, global } = setup(); const response = new Subject<CustomerEmailRequest[]>();
    http.get.and.returnValue(response); const loaded = component.load(); global.token = 'admin-b'; response.next([row]); response.complete(); await loaded;
    expect(component.rows).toEqual([]);
  });
  it('il sopralluogo resta salvabile con No e chiama la mail soltanto dopo Sì', async () => {
    const http = { post: jasmine.createSpy('post').and.returnValue(of('OK')) };
    const popup = { confirm: jasmine.createSpy('confirm').and.resolveTo(false) };
    const component = new CalendarHomeComponent(http as any, { url: '/api/', headers: new HttpHeaders() } as any, null as any, null as any, null as any, popup as any, null as any, null as any);
    await component.sendInspectionConfirmation({ title: '1 - Cliente' }); expect(http.post).not.toHaveBeenCalled();
    popup.confirm.and.resolveTo(true); await component.sendInspectionConfirmation({ title: '1 - Cliente' });
    expect(http.post.calls.count()).toBe(1); expect(http.post.calls.mostRecent().args[1].confirmCustomerEmail).toBeTrue();
  });
});
