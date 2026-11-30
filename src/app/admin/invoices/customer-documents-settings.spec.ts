import { InvoicesComponent } from './invoices.component';
import { Subject, of } from 'rxjs';

describe('Archiviazione PDF fatture nei documenti cliente', () => {
  function setup(allowed = true) {
    const response = new Subject<any>();
    const http: any = { post: jasmine.createSpy('post').and.returnValue(response), get: jasmine.createSpy('get').and.returnValue(of({ customerDocuments: { mode: 'all', available: true } })) };
    const global: any = { url: '/api/', hasPermission: () => allowed, hasTenantFeature: () => true };
    const component = new InvoicesComponent(http, {} as any, {} as any, {} as any, global, {} as any);
    component.invoiceSettingsLoaded = true;
    return { component, http, response };
  }
  it('legge la modalità salvata e mantiene la scelta alla riapertura delle impostazioni', () => {
    const { component } = setup();
    component.activeView = 'settings';
    component.loadInvoiceSettings();
    expect(component.customerDocumentSettings).toEqual({ mode: 'all', available: true });
  });
  it('salva la scelta una sola volta anche con due clic e gestisce la risposta del server', () => {
    const { component, http, response } = setup();
    component.customerDocumentSettings = { mode: 'sent', available: true };
    component.saveCustomerDocumentSettings(); component.saveCustomerDocumentSettings();
    expect(http.post).toHaveBeenCalledOnceWith('/api/invoices/settings/customer-documents/save', { mode: 'sent' });
    response.next({ mode: 'sent', available: true });
    expect(component.savingCustomerDocuments).toBeFalse();
    expect(component.customerDocumentSettings.mode).toBe('sent');
  });
  it('non invia richieste senza permessi o senza il modulo Documenti clienti', () => {
    for (const permitted of [true, false]) {
      const { component, http } = setup(permitted);
      component.customerDocumentSettings = { mode: 'all', available: !permitted };
      component.saveCustomerDocumentSettings();
      expect(http.post).not.toHaveBeenCalled();
    }
  });
  it('riabilita il salvataggio dopo un errore', () => {
    const { component, response } = setup();
    component.customerDocumentSettings = { mode: 'sent', available: true };
    component.saveCustomerDocumentSettings(); response.error({ status: 503, error: { error: 'Servizio non disponibile' } });
    expect(component.savingCustomerDocuments).toBeFalse();
    expect(component.error).toContain('Servizio non disponibile');
  });
  it('ignora impostazioni arrivate in ritardo da una precedente apertura della pagina', () => {
    const { component, http } = setup();
    component.activeView = 'settings';
    const first = new Subject<any>(), latest = new Subject<any>();
    http.get.and.returnValues(first, latest);
    component.loadInvoiceSettings(); component.loadInvoiceSettings();
    latest.next({ customerDocuments: { mode: 'sent', available: true } });
    first.next({ customerDocuments: { mode: 'all', available: true } });
    expect(component.customerDocumentSettings.mode).toBe('sent');
    expect(component.invoiceSettingsLoaded).toBeTrue();
  });
  it('non salva la vecchia modalità durante il caricamento delle impostazioni', () => {
    const { component, http } = setup();
    component.customerDocumentSettings = { mode: 'all', available: true };
    component.invoiceSettingsLoaded = false;
    component.saveCustomerDocumentSettings();
    expect(http.post).not.toHaveBeenCalled();
  });
});
