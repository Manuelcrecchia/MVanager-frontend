import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { Subject } from 'rxjs';
import { BadgePriorityService } from './badge-priority.service';
import { GlobalService } from './global.service';
import { TenantService } from './tenant.service';
import { SocketService } from './soket.service';

describe('Preferenze badge personali', () => {
  let service: BadgePriorityService, http: HttpTestingController;
  let global: any, tenant: any;
  const events = new Subject<any>();
  beforeEach(() => {
    global = { token: 'user-a', url: '/api/', hasTenantFeature: () => true };
    tenant = { tenant: 'company-a' };
    TestBed.configureTestingModule({ imports: [HttpClientTestingModule], providers: [
      BadgePriorityService, { provide: GlobalService, useValue: global }, { provide: TenantService, useValue: tenant }, { provide: SocketService, useValue: { onResourceChanged: () => events } },
    ] });
    service = TestBed.inject(BadgePriorityService); http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => { service.ngOnDestroy(); http.verify(); });
  it('scarta una risposta lenta del precedente utente o tenant', async () => {
    service.start(); const old = http.expectOne('/api/admin/badge-preferences');
    global.token = 'user-b'; tenant.tenant = 'company-b'; service.start();
    const current = http.expectOne('/api/admin/badge-preferences');
    old.flush({ categories: [], priorities: { NOTES: 'low' } });
    await Promise.resolve();
    expect(service.priority([{ category: 'NOTES', count: 1 }])).toBe('high');
    const pending = service.refresh();
    current.flush({ categories: [], priorities: { NOTES: 'medium' } }); await pending;
    expect(service.priority([{ category: 'NOTES', count: 1 }])).toBe('medium');
  });
  it('con modulo disabilitato torna ad alta senza conservare colori di un’altra sessione', async () => {
    const pending = service.refresh(); http.expectOne('/api/admin/badge-preferences').flush({ categories: [], priorities: { NOTES: 'low' } }); await pending;
    expect(service.priority([{ category: 'NOTES', count: 1 }])).toBe('low');
    global.hasTenantFeature = () => false; service.start();
    expect(service.priority([{ category: 'NOTES', count: 1 }])).toBe('high');
    http.expectNone('/api/admin/badge-preferences');
  });
  it('un errore di salvataggio mantiene le preferenze precedenti', async () => {
    const load = service.refresh(); http.expectOne('/api/admin/badge-preferences').flush({ categories: [], priorities: { NOTES: 'low' } }); await load;
    const save = service.save({ NOTES: 'medium' });
    const failure = expectAsync(save).toBeRejected();
    http.expectOne('/api/admin/badge-preferences').flush({ error: 'Errore simulato' }, { status: 500, statusText: 'Error' }); await failure;
    expect(service.priority([{ category: 'NOTES', count: 1 }])).toBe('low');
  });
  it('un caricamento in ritardo non sovrascrive un salvataggio appena completato', async () => {
    const load = service.refresh(); const old = http.expectOne('/api/admin/badge-preferences');
    const save = service.save({ NOTES: 'medium' });
    http.expectOne(req => req.method === 'POST').flush({ priorities: { NOTES: 'medium' } }); await save;
    old.flush({ categories: [], priorities: { NOTES: 'low' } }); await load;
    expect(service.priority([{ category: 'NOTES', count: 1 }])).toBe('medium');
  });
});
