import { fakeAsync, tick, flushMicrotasks } from '@angular/core/testing';
import { of, Subject, throwError } from 'rxjs';
import { CategorySettingsComponent } from './category-settings/category-settings.component';
import { InvoicesComponent } from './invoices/invoices.component';
import { InternalDocumentsComponent } from './internal-documents/internal-documents.component';
import { DocumentManagerComponent } from './document-manager/document-manager.component';
import { RiepilogoPresenzeEditabileComponent } from './riepilogo-presenze-editabile/riepilogo-presenze-editabile.component';
import { RiepilogoOreClientiComponent } from './riepilogo-ore-clienti/riepilogo-ore-clienti.component';

describe('Concorrenza nelle sezioni MVanager', () => {
  it('cambiando tipo elimina le vecchie categorie e ignora risposte tardive',()=>{
    const responses: Subject<any[]>[]=[];
    const http={get:()=>{const r=new Subject<any[]>();responses.push(r);return r;}};
    const c=new CategorySettingsComponent(http as any,{} as any,{hasPermission:()=>true} as any,{} as any);
    c.ngOnInit();
    responses[0].next([{id:1,name:'Clienti'}]);
    c.refreshRealtimeData();
    c.select('equipment');
    expect(c.categories).toEqual([]);
    responses[2].next([{id:2,name:'Attrezzature'}]);
    responses[1].next([{id:1,name:'Clienti'}]);
    c.edit(c.categories[0]);
    expect(c.editingId).toBe(2);
    expect(c.draft.name).toBe('Attrezzature');
  });
  function invoice() {
    const detail=new Map<number,Subject<any>>();
    const write=new Subject<any>();
    const http:any={post:jasmine.createSpy('post').and.callFake((url:string,body:any)=>{
      if(url.endsWith('/get')){const s=new Subject<any>();detail.set(body.id,s);return s;}
      if(url.endsWith('/events'))return of([]);
      if(url.endsWith('/status-report'))return of({});
      return write;
    })};
    const global:any={url:'/api/',hasPermission:()=>true,hasTenantFeature:()=>false,getRecordValueByRole:()=>undefined};
    const component:any=new InvoicesComponent(http,{} as any,{navigate:()=>Promise.resolve(true)} as any,{detectChanges:()=>{}} as any,global,{} as any);
    return{component,http,detail,write};
  }
  it('riapre la scheda del fornitore dal link senza sovrascrivere una modifica o caricare una risposta precedente',()=>{
    const {component,http}=invoice();
    const responses: Subject<any[]>[]=[];
    http.get=()=>{const r=new Subject<any[]>();responses.push(r);return r;};
    let id=741;
    component.route={snapshot:{queryParamMap:{get:()=>String(id)}}};
    component.activeView='suppliers';
    component.pageMode='detail';
    component.loadSuppliers();
    component.saveSupplier();
    expect(http.post).not.toHaveBeenCalled();
    id=742;
    component.loadSuppliers();
    responses[1].next([{id,name:'Secondo'}]);
    expect(component.selectedSupplier.name).toBe('Secondo');
    component.selectedSupplier.name='Bozza';
    responses[0].next([{id:741,name:'Primo'}]);
    component.loadSuppliers();
    responses[2].next([{id,name:'Secondo'}]);
    expect(component.selectedSupplier.id).toBe(742);
    expect(component.selectedSupplier.name).toBe('Bozza');
  });
  it('mantiene la seconda fattura selezionata quando la prima risposta arriva in ritardo',()=>{
    const x=invoice(); x.component.selectInvoice({id:1,status:'draft'});x.component.selectInvoice({id:2,status:'draft'});
    x.detail.get(2)!.next({id:2,status:'draft',customerName:'Seconda',lines:[]});
    x.detail.get(1)!.next({id:1,status:'draft',customerName:'Prima',lines:[]});
    expect(x.component.selected.id).toBe(2);expect(x.component.selected.customerName).toBe('Seconda');
  });
  it('non salva righe vuote mentre sta ancora caricando il dettaglio fattura',()=>{
    const x=invoice();x.component.selectInvoice({id:1,status:'draft'});x.component.save();
    expect(x.http.post).toHaveBeenCalledTimes(1);
  });
  it('non invia due salvataggi della stessa fattura',()=>{
    const x=invoice();x.component.save();x.component.save();expect(x.http.post).toHaveBeenCalledTimes(1);
  });
  it('non invia due salvataggi dello stesso DDT',()=>{
    const x=invoice();x.component.saveDdt();x.component.saveDdt();expect(x.http.post).toHaveBeenCalledTimes(1);
  });
  function documents(){
    const responses:Subject<any>[]=[];
    const http:any={post:jasmine.createSpy('post').and.callFake(()=>{const s=new Subject<any>();responses.push(s);return s;})};
    const component:any=new DocumentManagerComponent({} as any,{} as any,http,{url:'/api/',headers:{}} as any,{} as any,{} as any);
    component.userId='1';component.prefix='customer';component.isCustomer=true;
    return{component,http,responses};
  }
  it('la risposta di un file precedente non sostituisce il file aperto dopo',fakeAsync(()=>{
    const x=documents();x.component.selectFile('a.txt');x.component.selectFile('b.txt');
    const a=new Blob(['A']),b=new Blob(['B']);// The file type check reads a header asynchronously before setting fileBlob.
    for(const file of [a,b]) spyOn(file,'slice').and.returnValue({arrayBuffer:()=>Promise.resolve(new ArrayBuffer(1))} as Blob);
    x.responses[1].next(b);flushMicrotasks();
    expect(x.component.fileBlob).toBe(b);
    x.responses[0].next(a);flushMicrotasks();
    expect(x.component.currentFilename).toBe('b.txt');expect(x.component.fileBlob).toBe(b);
  }));
  it('ignora un vecchio elenco anche tornando alla stessa cartella',()=>{
    const x=documents();x.component.selectedFolder='A';x.component.loadFolders();
    x.component.selectedFolder='B';x.component.loadFolders();x.component.selectedFolder='A';x.component.loadFolders();
    x.responses[2].next([{name:'Nuovo'}]);x.responses[0].next([{name:'Vecchio'}]);
    expect(x.component.folders[0].name).toBe('Nuovo');
  });
  it('la creazione cartella attende il primo invio prima di accettarne un altro',()=>{
    const x=documents();x.component.newFolderName='Cartella di prova';x.component.createFolder();x.component.createFolder();
    expect(x.http.post).toHaveBeenCalledTimes(1);
  });
  it('una nota del riepilogo resta legata al mese in cui è stata scritta',fakeAsync(()=>{
    const http:any={post:jasmine.createSpy('post').and.returnValue(of({}))};
    const c=new RiepilogoPresenzeEditabileComponent(http,{url:'/api/',hasPermission:()=>true} as any,{} as any);
    c.meseSelezionato='11';c.annoSelezionato=2026;c.onNotaChange({id:1,note:'Nota novembre'});
    c.meseSelezionato='12';tick(701);
    expect(http.post.calls.mostRecent().args[1].mese).toBe('11');
  }));
  it('conserva entrambe le note quando si scrive allo stesso dipendente in due mesi diversi',fakeAsync(()=>{
    const http:any={post:jasmine.createSpy('post').and.returnValue(of({}))};
    const c=new RiepilogoPresenzeEditabileComponent(http,{url:'/api/',hasPermission:()=>true} as any,{} as any);
    c.meseSelezionato='11';c.onNotaChange({id:1,note:'Novembre'});c.meseSelezionato='12';c.onNotaChange({id:1,note:'Dicembre'});tick(701);
    expect(http.post.calls.allArgs().map((args:any[])=>args[1].mese)).toEqual(['11','12']);
  }));
  it('invia la nota pendente prima di distruggere la pagina',fakeAsync(()=>{
    const http:any={post:jasmine.createSpy('post').and.returnValue(of({}))};
    const c=new RiepilogoPresenzeEditabileComponent(http,{url:'/api/',hasPermission:()=>true} as any,{} as any);
    c.onNotaChange({id:1,note:'Ultima nota'});c.ngOnDestroy();tick(701);
    expect(http.post).toHaveBeenCalledTimes(1);expect(http.post.calls.mostRecent().args[1].nota).toBe('Ultima nota');
  }));
  it('mantiene la cella ore clienti in salvataggio fino alla conferma di entrambe le modifiche',()=>{
    const responses=[new Subject<any>(),new Subject<any>()];let call=0;
    const c=new RiepilogoOreClientiComponent({post:()=>responses[call++]} as any,{url:'/api/'} as any,{} as any);
    const row={numeroCliente:'1',orePerGiorno:['1.00'],totale:0,manualDays:[]};
    c.saveCustomerHours(row,0);row.orePerGiorno[0]='2.00';c.saveCustomerHours(row,0);
    responses[0].next({});expect(c.savingCells.has('1:0')).toBeTrue();
    responses[1].next({});expect(c.savingCells.has('1:0')).toBeFalse();
  });
  it('anche nei documenti interni ignora un vecchio elenco tornando alla stessa cartella',()=>{
    const responses:Subject<any>[]=[];
    const c=new InternalDocumentsComponent({} as any,{post:()=>{const s=new Subject<any>();responses.push(s);return s;}} as any,{url:'/api/'} as any,{} as any);
    c.selectedFolder='A';c.loadFiles();c.selectedFolder='B';c.loadFiles();c.selectedFolder='A';c.loadFiles();
    responses[2].next('[{"filename":"Nuovo.pdf"}]');responses[0].next('[{"filename":"Vecchio.pdf"}]');
    expect(c.files[0].filename).toBe('Nuovo.pdf');
  });
  it('nei documenti interni la vecchia anteprima non sostituisce il PDF selezionato dopo',()=>{
    const responses:Subject<any>[]=[];
    const c=new InternalDocumentsComponent({} as any,{post:()=>{const s=new Subject<any>();responses.push(s);return s;}} as any,{url:'/api/'} as any,{} as any);
    c.selectFile('a.pdf');c.selectFile('b.pdf');responses[1].next('PDF-B');responses[0].next('PDF-A');
    expect(c.currentFilename).toBe('b.pdf');expect(c.pdfBase64).toBe('PDF-B');
  });
  it('la rinomina mantiene il blocco per tutta la durata della richiesta',async()=>{
    const x=documents();x.component.appDialog={prompt:async()=> 'Nuovo.txt'};
    const first=x.component.renameFile({filename:'a.txt'});await Promise.resolve();
    void x.component.renameFile({filename:'a.txt'});expect(x.http.post).toHaveBeenCalledTimes(1);expect(x.component.documentBusy).toBeTrue();
    x.responses[0].next({filename:'a.txt',displayName:'Nuovo.txt'});x.responses[0].complete();await first;
    expect(x.component.documentBusy).toBeFalse();
  });

  it('gestisce un errore di caricamento dello storico senza eccezioni non gestite',()=>{
    const x=invoice();x.component.selected.id=1;x.http.post.and.returnValue(throwError(()=>new Error('History unavailable')));
    expect(()=>x.component.loadEvents()).not.toThrow();expect(x.component.eventsError).toContain('storico');
  });

});
