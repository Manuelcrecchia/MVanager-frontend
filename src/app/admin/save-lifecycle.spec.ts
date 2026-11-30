import { Subject } from 'rxjs';
import { EditCustomerComponent } from './edit-customer/edit-customer.component';
import { AddCustomerComponent } from './add-customer/add-customer.component';
import { EditQuoteComponent } from './edit-quote/edit-quote.component';
import { SettingsEmployeesComponent } from './settings-employees/settings-employees.component';

describe('Salvataggi e caricamenti lenti', () => {
  function customer() {
    const loading = new Subject<any>(), saving = new Subject<any>();
    const model: any = { numeroCliente: '1', nomeCliente: 'Nome locale', reset: jasmine.createSpy('reset') };
    const http: any = { post: jasmine.createSpy('post').and.callFake((url: string) => url.endsWith('/getCustomer') ? loading : saving) };
    const global: any = { url: '/api/', headers: {}, userCode: 'TEST', getMissingRequiredFields: () => [], applyFieldMappingToPayload: (_scope: string, base: any) => base };
    const router: any = { navigateByUrl: jasmine.createSpy('navigate') };
    const component: any = new EditCustomerComponent(model, http, global, router, {} as any, {} as any, { showError: () => {} } as any);
    spyOn(component, 'validateAccessHours').and.returnValue(true);
    spyOn(component, 'getTechnicalAccessPayload').and.returnValue({});
    spyOn(component, 'syncCustomerFieldRules');
    return { component, model, http, global, router, loading, saving };
  }
  it('attende il cliente aggiornato prima di consentire un salvataggio', () => {
    const c = customer();
    c.component.caricaClienteFromDb('1'); c.component.editCustomer();
    expect(c.http.post).toHaveBeenCalledTimes(1);
    c.loading.next([{ numeroCliente: '1', nomeCliente: 'Nome dal server' }]);
    c.component.editCustomer();
    expect(c.http.post).toHaveBeenCalledTimes(2);
    expect(c.model.nomeCliente).toBe('Nome dal server');
  });
  it('attende anche categorie e requisiti del cliente prima del salvataggio', () => {
    const c = customer(), detail = new Subject<any>();
    c.component.trackLoad(detail).subscribe();
    c.component.editCustomer(); expect(c.http.post).not.toHaveBeenCalled();
    detail.next([]); detail.complete();
    c.component.editCustomer(); expect(c.http.post).toHaveBeenCalledTimes(1);
  });
  it('non sovrascrive requisiti se un loro caricamento fallisce', () => {
    const c = customer(), detail = new Subject<any>();
    c.component.trackLoad(detail).subscribe(); detail.error({ status: 503 });
    c.component.editCustomer();
    expect(c.component.customerLoadError).toContain('Riprova');
    expect(c.http.post).not.toHaveBeenCalled(); expect(c.model.nomeCliente).toBe('Nome locale');
  });
  it('ignora una lettura cliente arrivata dopo aver lasciato la pagina', () => {
    const c = customer(); c.component.caricaClienteFromDb('1'); c.component.ngOnDestroy();
    c.model.numeroCliente = '99'; c.model.nomeCliente = 'Nuova pagina';
    c.loading.next([{ numeroCliente: '1', nomeCliente: 'Risposta vecchia' }]);
    expect(c.model.nomeCliente).toBe('Nuova pagina'); expect(c.model.reset).not.toHaveBeenCalled();
  });
  it('una conferma tardiva non cancella il cliente aperto in un’altra pagina', async () => {
    const c = customer();
    c.component.editCustomer(); c.component.ngOnDestroy();
    c.model.numeroCliente = '99'; c.model.nomeCliente = 'Nuova pagina';
    c.saving.next('ok');
    for (let i = 0; i < 8; i++) await Promise.resolve();
    expect(c.model.reset).not.toHaveBeenCalled(); expect(c.router.navigateByUrl).not.toHaveBeenCalled();
  });
  function quote() {
    const loading = new Subject<any>(), saving = new Subject<any>();
    const model: any = { numeroPreventivo: '1', offlineRevision: 2, resetQuoteModel: () => {} };
    const http: any = { post: jasmine.createSpy('post').and.callFake((url: string) => url.endsWith('/getQuote') ? loading : saving) };
    const global: any = { url: '/api/', headers: {}, getMissingRequiredFields: () => [], getDefaultQuoteType: () => 'A', applyCalculatedFields: () => {}, applyFieldMappingToPayload: (_scope: string, base: any) => base };
    const component: any = new EditQuoteComponent(model, global, http, {} as any, {} as any, {} as any, {} as any, {} as any);
    for (const method of ['ensureQuoteTypeSelection', 'refreshVisibleQuoteFields', 'protectDraft']) spyOn(component, method);
    return { component, model, http, loading };
  }
  it('conserva il modulo se il cliente viene aggiornato ma un requisito non viene salvato', async () => {
    const c=customer(), requirements=new Subject<any>();
    c.component.canConfigureEmployeeRequirements=true;
    spyOn(c.component,'saveSpecificRequirements').and.resolveTo(undefined);
    c.http.post.and.callFake((url:string)=>url.endsWith('/customers/edit')?c.saving:requirements);
    c.component.editCustomer(); c.saving.next('ok'); c.saving.complete(); requirements.error({status:503});
    for(let i=0;i<12;i++)await Promise.resolve();
    expect(c.component.saving).toBeFalse(); expect(c.component.customerSaveError).toContain('alcune impostazioni');
    expect(c.model.reset).not.toHaveBeenCalled(); expect(c.router.navigateByUrl).not.toHaveBeenCalled();
  });
  it('salva il preventivo con la revisione appena caricata, senza inviare la precedente', () => {
    const q = quote(); q.component.caricaPreventivoFromDb('1'); q.component.editQuote();
    expect(q.http.post).toHaveBeenCalledTimes(1);
    q.loading.next(JSON.stringify([{ numeroPreventivo: '1', offlineRevision: 3 }]));
    q.component.editQuote();
    expect(q.http.post).toHaveBeenCalledTimes(2);
    expect(q.http.post.calls.mostRecent().args[1].expectedRevision).toBe(3);
  });
  it('non salva il preventivo se il caricamento è fallito', () => {
    const q = quote(); q.component.caricaPreventivoFromDb('1'); q.loading.error({ status: 503 });
    q.component.editQuote(); expect(q.http.post).toHaveBeenCalledTimes(1);
    expect(q.component.loadError).toContain('Riprova'); expect(q.model.offlineRevision).toBe(2);
  });
  it('non crea due clienti mentre il primo invio è ancora in corso e consente di riprovare dopo un errore', () => {
    const response = new Subject<any>(), http: any = { post: jasmine.createSpy('post').and.returnValue(response) };
    const model: any = { nomeCliente: 'Nuovo cliente' };
    const global: any = { url: '/api/', headers: {}, userCode: 'TEST', getDefaultQuoteType: () => 'A', getMissingRequiredFields: () => [], applyFieldMappingToPayload: (_scope: string, base: any) => base };
    const component: any = new AddCustomerComponent(global, model, http, {} as any, { showError: () => {} } as any, {} as any);
    global.getRecordDisplayName = () => 'Nuovo cliente'; global.getRecordValueByRole = () => '';
    spyOn(component, 'validateAccessHours').and.returnValue(true); spyOn(component, 'getTechnicalAccessPayload').and.returnValue({});
    component.addCustomer(); component.addCustomer(); expect(http.post).toHaveBeenCalledTimes(1);
    response.error({ status: 503 }); expect(component.saving).toBeFalse(); expect(model.nomeCliente).toBe('Nuovo cliente');
  });
  for (const edit of [false, true]) it(`non invia due volte ${edit ? 'la modifica' : 'la creazione'} del dipendente`, () => {
    spyOn(window, 'alert');
    const response = new Subject<any>(), http: any = { post: jasmine.createSpy('post').and.returnValue(response) };
    const component: any = new SettingsEmployeesComponent(http, { url: '/api/', headers: {} } as any, {} as any, { showHttpError: () => {} } as any);
    spyOn(component, 'appendEmployeeExtraPayload');
    component.editingIndex = 0; component.employeeEdit = { id: 1, nome: 'Nome da conservare' };
    const save = () => edit ? component.saveEdit() : component.addEmployees();
    save(); save(); expect(http.post).toHaveBeenCalledTimes(1);
    response.error({ status: 503 });
    expect(edit ? component.savingEmployeeEdit : component.isLoading).toBeFalse();
    expect(component.employeeEdit.nome).toBe('Nome da conservare');
    http.post.and.returnValue(new Subject()); save(); expect(http.post).toHaveBeenCalledTimes(2);
  });
});
