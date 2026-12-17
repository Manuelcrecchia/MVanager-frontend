import { editorFor } from './editors';

describe('Campi condivisi', () => {
  it('trasmette i campi configurati e riutilizza le regole del preventivo', () => {
    const field = {dbColumn:'ragioneSociale',label:'Cliente'};
    const updateField = jasmine.createSpy();
    const page = { sharedEditor:'edit-quote',quoteModelService:{numeroPreventivo:'A/123',offlineRevision:3},
      visibleQuoteFields:[field,{dbColumn:'password'},{dbColumn:'allegato',type:'attachment'},
        {dbColumn:'totale',calculation:{mode:'sum'}},{dbColumn:'secretToken'}],updateField };
    const e = editorFor(page)!;
    expect(e.id).toBe('A/123');
    expect(e.revision).toBe(3);
    expect([...e.fields.keys()]).toEqual(['tipoPreventivo','billingAddressSource','ragioneSociale']);
    e.fields.get('ragioneSociale')!.write('Nuovo');
    expect(updateField).toHaveBeenCalledOnceWith(field,'Nuovo');
    expect(editorFor({...page,draftConflict:{}})).toBeUndefined();
  });

  it('separa tutte le occorrenze e ignora eventi personali e di aziende collegate', () => {
    const page = {sharedEditor:'calendar-home',showPopup:true,editingEventId:4};
    const series = editorFor(page)!;
    const instance = editorFor({...page,editingSingleOccurrence:true,editingOccurrenceStart:new Date()})!;
    expect(instance.key).not.toEqual(series.key);
    expect(editorFor({...page,popupIsPersonal:true})).toBeUndefined();
    expect(editorFor({...page,popupSourceTenantId:'remote'})).toBeUndefined();
    expect(editorFor({...page,isNewEvent:true})).toBeUndefined();
  });

  it('non trasmette credenziali, ruoli o autorizzazioni delle anagrafiche', () => {
    const employeeEdit = {id:7,nome:'A',password:'private',warehousePreparationEnabled:false};
    const e = editorFor({sharedEditor:'settings-employees',editingIndex:0,employeeEdit,employeeExtraFields:[]})!;
    expect(e.fields.has('password')).toBeFalse();
    expect(e.fields.has('warehousePreparationEnabled')).toBeFalse();
    e.fields.get('nome')!.write('B');
    expect(employeeEdit.nome).toBe('B');
  });

  it('aggiorna soltanto il turno persistito identificato dalla chiave condivisa', () => {
    const page = {sharedEditor:'create-shift',selectedDate:new Date(),shiftVersion:'abc',formatDate:()=> '2026-10-10',
      appointments:[{id:55,description:'A'},{id:43,description:'B'}],
      shiftJobKey:(job:any) => job.id === 55 ? 'shift:7' : 'local:43'};
    const e = editorFor(page)!;
    expect(e.fields.has('local:43:description')).toBeFalse();
    e.fields.get('shift:7:description')!.write('Modificata');
    expect(page.appointments.map(item=>item.description)).toEqual(['Modificata','B']);
  });

  it('non propaga immagini o firme e invalida la firma se il contenuto cambia', () => {
    const clearSignature = jasmine.createSpy();
    const e = editorFor({sharedEditor:'customer-quality',showForm:true,editingControl:{id:3,revision:7},
      questions:[],note:'A',clearSignature})!;
    expect(e.fields.has('signature')).toBeFalse();
    expect(e.fields.has('photos')).toBeFalse();
    e.fields.get('note')!.write('B');
    expect(clearSignature).toHaveBeenCalled();
  });

  it('limita le notifiche ai campi del modulo selezionato', () => {
    const draft = {name:'Nome',plate:'AA'};
    const page = {sharedEditor:'vehicles-settings',editingId:7,editForm:draft};
    const e = editorFor(page)!;
    expect(e.kind).toEqual('vehicle');
    e.fields.get('plate')!.write('BB');
    expect(draft.plate).toBe('BB');
    expect(editorFor({...page,editingId:null})).toBeUndefined();
    expect(editorFor({...page,editingId:8})?.key).not.toBe(e.key);
  });
  it('segue il modulo attivo anche con due schede aperte nella stessa pagina',()=>{
    const invoices={sharedEditor:'invoices',activeView:'settings',canManageInvoiceSettings:true,
      selectedServiceItem:{id:1},selectedPaymentTerm:{id:2},activeSettingsEditor:'paymentTerm'};
    expect(editorFor(invoices)?.kind).toBe('paymentTerm');
    invoices.activeSettingsEditor='serviceItem';
    expect(editorFor(invoices)?.kind).toBe('serviceItem');
    const stock={sharedEditor:'internal-warehouse',activeTab:'products',productForm:{id:1},
      categoryForm:{id:2},activeProductEditor:'category'};
    expect(editorFor(stock)?.kind).toBe('stockCategory');
    stock.activeProductEditor='product';
    expect(editorFor(stock)?.kind).toBe('product');
  });
});
