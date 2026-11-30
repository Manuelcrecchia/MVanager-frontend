import { of, Subject } from 'rxjs';
import { StampingSettingsComponent } from './stamping-settings.component';
describe('Impostazioni tag e posizione', () => {
  it('loads and saves per-tag policy separately from the attendance list', () => {
    const http = { get: jasmine.createSpy().and.returnValue(of({ mode: 'warehouse', locationRequired: true, warehouseLocations: [{ tagId: 'VAN', locationId: 'van', label: 'Mezzo', locationPolicy: 'disabled', latitude: null, longitude: null }] })), post: jasmine.createSpy().and.returnValue(of({ message: 'Salvato' })) };
    const page = new StampingSettingsComponent(http as any, {} as any, { hasPermission: () => true } as any);
    page.ngOnInit(); expect(page.loading).toBeFalse(); expect(page.effectiveGps('disabled')).toBeFalse();
    page.saveStampingSettings();
    const body = http.post.calls.mostRecent().args[1] as any;
    expect(body.warehouseLocations[0].locationPolicy).toBe('disabled'); expect(body.locationRequired).toBeTrue();
    expect(http.get.calls.count()).toBe(1);
  });
  it('cannot overwrite configuration before loading or while saving', () => {
    const http = { get: () => new Subject(), post: jasmine.createSpy() };
    const page = new StampingSettingsComponent(http as any, {} as any, {} as any);
    page.ngOnInit(); page.saveStampingSettings(); expect(http.post).not.toHaveBeenCalled();
  });
  it('cancels a slow customer search so it cannot replace the newest result', () => {
    const requests: Subject<any>[] = [];
    const http = { get: () => { const request = new Subject(); requests.push(request); return request; } };
    const page = new StampingSettingsComponent(http as any, {} as any, { hasPermission: () => true, hasTenantFeature: () => true } as any);
    page.customerSearch = 'Vecchio'; page.loadCustomers(); page.customerSearch = 'Nuovo'; page.loadCustomers();
    requests[1].next({ customers: [{ id: '2', name: 'Nuovo' }], total: 1 });
    requests[0].next({ customers: [{ id: '1', name: 'Vecchio' }], total: 1 });
    expect(page.customers[0].name).toBe('Nuovo'); expect(page.customersLoading).toBeFalse(); page.ngOnDestroy();
  });
  it('saves customer rules independently and keeps a failed edit available to retry', () => {
    const request = new Subject();
    const http = { post: jasmine.createSpy().and.returnValue(request) };
    const page = new StampingSettingsComponent(http as any, {} as any, { url: '/api/' } as any);
    const row: any = { id: '1001', number: '1/2027', locationPolicy: 'disabled' };
    page.saveCustomerPolicy(row); page.saveCustomerPolicy(row);
    expect(http.post.calls.count()).toBe(1); expect(http.post.calls.mostRecent().args[0]).toBe('/api/admin/settings/stamping/customers/1001');
    request.error({ error: { error: 'Connessione interrotta' } });
    expect(row.locationPolicy).toBe('disabled'); expect(row.error).toBe('Connessione interrotta'); expect(row.saving).toBeFalse();
  });
  it('leaves new codes pending for server allocation and preserves disabled tags', () => {
    const page = new StampingSettingsComponent({} as any, {} as any, {} as any);
    page.stampingSettingsForm.standaloneTags = [{ tagId: 'TAG1', locationId: '__tag_abc__', label: 'Storico', active: false }];
    page.addStandaloneTag(); expect(page.stampingSettingsForm.standaloneTags[1].tagId).toBe('');
    page.discardNewTag(0); expect(page.stampingSettingsForm.standaloneTags.length).toBe(2);
    page.discardNewTag(1); expect(page.stampingSettingsForm.standaloneTags.length).toBe(1);
  });

});
