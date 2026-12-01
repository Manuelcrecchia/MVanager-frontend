import { fakeAsync, tick } from '@angular/core/testing';
import { Subject } from 'rxjs';
import { ListCustomerComponent } from './list-customer/list-customer.component';
import { QuotesHomeComponent } from './quotes-home/quotes-home.component';
import { numberingServiceStub } from '../shared/numbering.spec-support';

describe('Elenchi con molti dati', () => {
  const global = () => ({ ...numberingServiceStub(), token:'test-token', url:'/api/', headers:{}, getRecordDisplayName:()=>'', getRecordValueByRole:()=>undefined });
  it('pulisce anche una ricerca ripristinata mentre la prima risposta è ancora in caricamento', () => {
    const responses: Subject<string>[]=[];
    const http={get:jasmine.createSpy('get').and.callFake(()=>{const response=new Subject<string>();responses.push(response);return response;})};
    const component=new ListCustomerComponent(http as any,global() as any,null as any,null as any,null as any,null as any,null as any,null as any,null as any);
    component.customerSearch='09301';component.getCustomers(false,false);
    component.clearCustomerSearch();
    expect(http.get.calls.count()).toBe(2);
    expect(new URL(http.get.calls.mostRecent().args[0],'https://test').searchParams.get('search')).toBe('');
    responses[0].next(JSON.stringify({items:[{numeroCliente:'9301'}],total:10000,filteredTotal:1,page:1}));
    responses[1].next(JSON.stringify({items:[{numeroCliente:'1'}],total:10000,filteredTotal:10000,page:1}));
    expect(component.customerResultCount).toBe(10000);expect(component.visibleCustomers[0].numeroCliente).toBe('1');
    component.ngOnDestroy();
  });
  it('limita anche una risposta legacy, cerca oltre la pagina corrente e torna alla prima pagina', () => {
    const component=new ListCustomerComponent(null as any,global() as any,null as any,null as any,null as any,null as any,null as any,null as any,null as any);
    component.customers=Array.from({length:450},(_,i)=>({numeroCliente:String(i+1)}));
    component.customerSort='numberAsc';component.applyCustomerSearch();
    expect(component.visibleCustomers.length).toBe(100);expect(component.customerResultCount).toBe(450);
    component.changeCustomerPage(3);expect(component.visibleCustomers[0].numeroCliente).toBe('301');
    component.customerSearch='450';component.onCustomerSearchChange();
    expect(component.page).toBe(1);expect(component.visibleCustomers.map(row=>row.numeroCliente)).toEqual(['450']);
    component.ngOnDestroy();
  });

  it('carica una pagina per volta e accorpa la digitazione senza usare risposte obsolete', fakeAsync(() => {
    const responses: Subject<string>[]=[];
    const http={get:jasmine.createSpy('get').and.callFake(()=>{const response=new Subject<string>();responses.push(response);return response;})};
    const component=new ListCustomerComponent(http as any,global() as any,null as any,null as any,null as any,null as any,null as any,null as any,null as any);
    component.getCustomers(false,false);
    responses[0].next(JSON.stringify({items:[{numeroCliente:'1'}],total:10000,filteredTotal:10000,page:1}));
    component.changeCustomerPage(1);
    expect(new URL(http.get.calls.mostRecent().args[0],'https://test').searchParams.get('page')).toBe('2');
    responses[0].next(JSON.stringify({items:[{numeroCliente:'wrong'}],total:1,filteredTotal:1,page:1}));
    responses[1].next(JSON.stringify({items:[{numeroCliente:'101'}],total:10000,filteredTotal:10000,page:2}));
    expect(component.visibleCustomers[0].numeroCliente).toBe('101');
    component.customerSearch='cliente';component.onCustomerSearchChange();tick(100);
    component.customerSearch='cliente lontano';component.onCustomerSearchChange();tick(199);
    expect(http.get.calls.count()).toBe(2);tick(1);
    expect(http.get.calls.count()).toBe(3);
    expect(new URL(http.get.calls.mostRecent().args[0],'https://test').searchParams.get('search')).toBe('cliente lontano');
    responses[2].next(JSON.stringify({items:[{numeroCliente:'9999'}],total:10000,filteredTotal:1,page:1}));
    expect(component.visibleCustomers[0].numeroCliente).toBe('9999');expect(component.page).toBe(1);
    expect(component.customerTotalCount).toBe(10000);expect(component.customerResultCount).toBe(1);
    component.ngOnDestroy();
  }));

  it('il cambio archivio preventivi riparte dalla prima pagina e conserva i totali server', () => {
    const responses: Subject<any>[]=[];
    const http={get:jasmine.createSpy('get').and.callFake(()=>{const response=new Subject<any>();responses.push(response);return response;})};
    const route={snapshot:{queryParamMap:{get:()=>null}}};
    const component=new QuotesHomeComponent(http as any,null as any,global() as any,null as any,route as any,null as any,null as any,null as any,null as any,null as any,null as any,null as any,null as any);
    (component as any).loadQuotes(true);
    responses[0].next({items:[{numeroPreventivo:'100000'}],total:10000,filteredTotal:10000,page:1});
    component.changeQuotePage(1);responses[1].next({items:[{numeroPreventivo:'99900'}],total:10000,filteredTotal:10000,page:2});
    expect(component.page).toBe(2);expect(component.totalQuotesCount).toBe(10000);
    component.toggleShowCompletedQuotes();
    const query=new URL(http.get.calls.mostRecent().args[0],'https://test').searchParams;
    expect(query.get('page')).toBe('1');expect(query.get('completed')).toBe('true');
    responses[2].next({items:[{numeroPreventivo:'99999',complete:'A'}],total:90000,filteredTotal:90000,page:1});
    expect(component.quoteResultCount).toBe(90000);expect(component.visibleQuotes.length).toBe(1);
    component.ngOnDestroy();
  });
});
