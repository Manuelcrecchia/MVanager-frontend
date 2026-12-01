import { HttpErrorResponse, HttpRequest, HttpResponse } from '@angular/common/http';
import { Injector } from '@angular/core';
import { firstValueFrom, of, Subject, throwError } from 'rxjs';
import { OfflineService } from './offline.service';
import { OfflineStore } from './offline-store';
import { COMPLETION_PREFIX } from './offline-completion';

describe('Read performance and receipt isolation', () => {
  const session = { baseUrl: 'https://performance.test/', tenant: 'test', role: 'admin' as const,
    token: 'e30.' + btoa(JSON.stringify({id:1,tenantId:'test',exp:4102444800})) + '.signature' };
  let service: OfflineService;
  beforeEach(async () => {
    service = new OfflineService({get: () => () => session} as unknown as Injector, {handle: () => of(new HttpResponse())} as any);
    for (const name of ['queue','cache','drafts']) for (const row of await service.store.all(name)) await service.store.remove(name,row.id);
  });
  it('does not delay a successful customer response behind blocked cache storage', async () => {
    let release!: () => void;
    const pending = new Promise<void>(resolve => release = resolve);
    spyOn(service.store,'put').and.returnValue(pending);
    spyOn(service.store,'pruneReadCache').and.returnValue(Promise.resolve());
    const response = new HttpResponse({body:[{numeroCliente:'1'}]});
    try {
      const received = await firstValueFrom(service.intercept(new HttpRequest('GET',session.baseUrl+'customers/getAll'), () => of(response)));
      expect(received).toBe(response);
      expect(service.store.put).toHaveBeenCalled();
    } finally { release(); }
  });
  it('waits only for its pending read cache on offline fallback', async () => {
    const put = service.store.put.bind(service.store);
    let release!: () => void;
    const pending = new Promise<void>(resolve => release = resolve);
    spyOn(service.store,'put').and.callFake(async (store,value) => {await pending;await put(store,value);});
    const req = new HttpRequest('GET',session.baseUrl+'customers/getAll');
    await firstValueFrom(service.intercept(req, () => of(new HttpResponse({body:[{numeroCliente:'1'}]}))));
    const fallback = firstValueFrom(service.intercept(req, () => throwError(() => new HttpErrorResponse({status:0}))));
    release();
    expect((await fallback as HttpResponse<any>).body).toEqual([{numeroCliente:'1'}]);
  });
  for (const responseType of ['blob','json'] as const) it('allows a '+responseType+' read to complete after 20 seconds', async () => {
    const response = new Subject<any>(); let started!: () => void;
    const ready = new Promise<void>(resolve => started=resolve);
    const req = new HttpRequest('GET',session.baseUrl+'quotes/getPdfBlob', {responseType});
    const expected = new HttpResponse({body:responseType==='blob' ? new Blob(['%PDF-1.7']) : {ok:true}});
    jasmine.clock().install();
    try {
      const received = firstValueFrom(service.intercept(req, () => {started();return response;}));
      await ready;
      jasmine.clock().tick(25000);
      response.next(expected);response.complete();
      expect(await received).toBe(expected);
    } finally { jasmine.clock().uninstall(); }
  });
  it('reads only receipt keys during polling and preserves cached PDFs and other owners', async () => {
    const now=Date.now();
    const receipt=(id:string,owner:string,path:string)=>({id:COMPLETION_PREFIX+id,owner,savedAt:now,operation:{id,owner,path,state:'done',body:{type:'json',value:null},page:'closed'}});
    await service.store.put('cache',{id:'pdf-cache',savedAt:now,body:new Blob([new Uint8Array(4*1024*1024)])});
    await service.store.put('cache',{id:'old-cache',savedAt:0,body:'expired'});
    await service.store.put('cache',receipt('mine','owner-a','/customers/edit'));
    await service.store.put('cache',receipt('other','owner-b','/customers/edit'));
    await service.store.put('cache',receipt('shift','owner-a','/shifts/saveMultiple'));
    const getAll=IDBObjectStore.prototype.getAll, ranges: any[]=[];
    spyOn(IDBObjectStore.prototype,'getAll').and.callFake(function(this:IDBObjectStore,...args:any[]) {
      if(this.name==='cache')ranges.push(args[0]);
      return getAll.apply(this,args as any);
    });
    expect((await service.store.allOperations()).map(row=>row.id).sort()).toEqual(['mine','other','shift']);
    await service.store.pruneCompletions('owner-a',[]);
    expect((await service.store.allOperations()).map(row=>row.id).sort()).toEqual(['other','shift']);
    expect(ranges.every(range=>range instanceof IDBKeyRange && !range.includes('pdf-cache'))).toBeTrue();
    await service.store.pruneReadCache(now-7*86400000);
    expect(await service.store.get('cache','old-cache')).toBeUndefined();
    expect((await service.store.get('cache','pdf-cache')).body.size).toBe(4*1024*1024);
    expect(await service.store.get('cache',COMPLETION_PREFIX+'other')).toBeDefined();
  });
});
