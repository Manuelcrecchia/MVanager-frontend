import { decodeListArray } from './mapped-list-value';
import { AddCustomerComponent } from '../admin/add-customer/add-customer.component';
import { EditCustomerComponent } from '../admin/edit-customer/edit-customer.component';
import { AddQuoteComponent } from '../admin/add-quote/add-quote.component';
import { EditQuoteComponent } from '../admin/edit-quote/edit-quote.component';
import { GlobalService } from '../service/global.service';

describe('Campi elenco storici', () => {
  const rows = ['Gestione e coordinamento', 'n. 2 operatori, 12 ore; lun-ven', '', 'Verifica "qualità"\\ingresso\nseconda riga', ''];
  const field = { key: 'attivita', dbColumn: 'servizi', type: 'list' as const };
  it('legge array e JSON codificato più volte, mantenendo righe e caratteri', () => {
    let value: unknown = rows;
    for (let depth = 0; depth <= 3; depth++) {
      expect(decodeListArray(value)).toEqual(rows);
      value = JSON.stringify(value);
    }
    expect(decodeListArray('Pulizia, controllo; verifica\nIngresso')).toBeNull();
    expect(decodeListArray('[incompleto')).toBeNull();
    expect(decodeListArray('["[\\"voce letterale\\"]"]')).toEqual(['["voce letterale"]']);
  });
  for (const Form of [AddCustomerComponent, EditCustomerComponent, AddQuoteComponent, EditQuoteComponent]) {
    it(`mostra righe separate nella maschera ${Form.name}`, () => {
      const instance: any = Object.create(Form.prototype);
      const source = { servizi: JSON.stringify(JSON.stringify(rows)) };
      instance.customerModelService = source;
      instance.quoteModelService = source;
      instance.globalService = { applyCalculatedFields: () => undefined, clearHiddenFieldValues: () => undefined };
      expect(instance.getRepeatableTextRows(field)).toEqual(rows);
    });
  }
  it('mostra la lista nella scheda e invia un array nel salvataggio senza modificare i campi testo', () => {
    const service: any = Object.create(GlobalService.prototype);
    service.isCalculatedField = () => false;
    service.isAnonymizedRecord = () => false;
    const source = { servizi: JSON.stringify(JSON.stringify(rows)), descrizione: '["testo letterale"]' };
    expect(service.getRecordDisplayValueForField(source, field)).toEqual(rows);
    service.getFieldMappingFields = () => [field, { key: 'descrizione', dbColumn: 'descrizione', type: 'text' }];
    service.applyBillingAddressChoice = () => undefined;
    service.applyCalculatedFields = () => undefined;
    service.isTechnicalField = () => false;
    service.matchesVisibleWhen = () => true;
    expect(service.applyFieldMappingToPayload('customer', {}, source)).toEqual({ servizi: rows, descrizione: source.descrizione });
    expect(source.servizi).toBe(JSON.stringify(JSON.stringify(rows)));
  });
});
