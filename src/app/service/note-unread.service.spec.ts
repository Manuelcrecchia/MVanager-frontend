import { discardPeriodicTasks, fakeAsync, tick } from '@angular/core/testing';
import { of, Subject } from 'rxjs';
import { NoteUnreadService } from './note-unread.service';
import { RealtimeConnectionState, ResourceChange } from './soket.service';

describe('NoteUnreadService realtime recovery', () => {
  it('ignores stale summaries after a later request or a tenant change', () => {
    const results = [new Subject<any>(), new Subject<any>(), new Subject<any>()];
    const tenant = { tenant: 'first' };
    let i = 0;
    const service = new NoteUnreadService({ get: () => results[i++] } as any,
      { token: 'token' } as any, {} as any, tenant as any);
    service.refresh();
    service.refresh();
    const counts = (total: number) => ({ total, byType: { customer: { total, entities: {} } } });
    results[1].next(counts(2));
    results[0].next(counts(4));
    expect(service.typeTotal('customer')).toBe(2);
    service.refresh();
    tenant.tenant = 'second';
    results[2].next(counts(9));
    expect(service.typeTotal('customer')).toBe(0);
  });
  it('refreshes after note events, reconnects and the safety interval', fakeAsync(() => {
    const resourceChanges = new Subject<ResourceChange>();
    const connectionStates = new Subject<RealtimeConnectionState>();
    const http = {
      get: jasmine.createSpy('get').and.returnValue(of({ total: 0, byType: {} })),
      post: jasmine.createSpy('post').and.returnValue(of({ ok: true })),
    };
    const socket = {
      onResourceChanged: () => resourceChanges,
      onConnectionState: () => connectionStates,
    };
    const service = new NoteUnreadService(
      http as any,
      { token: 'token', url: 'http://api/', headers: {} } as any,
      socket as any,
      { tenant: 'sami' } as any,
    );

    service.start();
    expect(http.get).toHaveBeenCalledTimes(1);

    resourceChanges.next({ tenantId: 'sami', resource: 'customer_notes', action: 'created' });
    tick(150);
    expect(http.get).toHaveBeenCalledTimes(2);

    connectionStates.next({
      connected: true,
      reconnected: true,
      recovered: false,
      changedAt: new Date().toISOString(),
    });
    tick(0);
    expect(http.get).toHaveBeenCalledTimes(3);

    tick(60_000);
    expect(http.get).toHaveBeenCalledTimes(4);
    discardPeriodicTasks();
  }));
});
