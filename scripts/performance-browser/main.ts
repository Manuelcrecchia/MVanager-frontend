// Isolated instrumentation only: normal AppModule, guards, routes and HTTP stack.
import { platformBrowserDynamic } from '@angular/platform-browser-dynamic';
import { ApplicationRef, enableProdMode, NgZone } from '@angular/core';
import { FetchBackend, HttpResponse } from '@angular/common/http';
import { tap } from 'rxjs';
import { AppModule } from '../../src/app/app.module';
import { GlobalService } from '../../src/app/service/global.service';
import { OfflineService } from '../../src/app/offline/offline.service';
import { OfflineStore } from '../../src/app/offline/offline-store';
import { legacyHasPermission, legacyAllOperations, legacyPruneCompletions, legacyRead } from './baseline.generated';
if (!['127.0.0.1','localhost'].includes(location.hostname)) throw Error('Local benchmark only');
const variant=new URLSearchParams(location.search).get('performanceVariant') || sessionStorage.getItem('performanceVariant') || 'fixed';
sessionStorage.setItem('performanceVariant',variant);
if(variant==='baseline') {
  GlobalService.prototype.hasPermission=legacyHasPermission;
  OfflineStore.prototype.allOperations=legacyAllOperations;
  OfflineStore.prototype.pruneCompletions=legacyPruneCompletions;
  (OfflineService.prototype as any).read=legacyRead;
}
enableProdMode();
const measurements:any[]=[];
let report=(value:any)=>{measurements.push(value);};
const handle=FetchBackend.prototype.handle;
FetchBackend.prototype.handle=function(req){
  const start=performance.now();
  return handle.call(this,variant==='baseline' ? req.clone({setHeaders:{'X-Performance-Original':'1'}}) : req).pipe(tap(event=>{
    if(event instanceof HttpResponse && /customers\/(getAll|getCustomer)|quotes\/getPdfBlob/.test(req.url))report({kind:'http-complete',path:new URL(req.url,location.href).pathname,status:event.status,bytes:event.body instanceof Blob?event.body.size:typeof event.body==='string'?event.body.length:0,ms:+(performance.now()-start).toFixed(1)});
  }));
};
platformBrowserDynamic().bootstrapModule(AppModule).then(ref=>{
  const zone=ref.injector.get(NgZone),app=ref.injector.get(ApplicationRef),offline=ref.injector.get(OfflineService);
  zone.runOutsideAngular(()=>{
    const panel=document.createElement('aside');panel.style.cssText='position:fixed;bottom:0;left:260px;right:0;z-index:99999;background:#172b44;color:white;padding:8px;font:12px monospace;max-height:160px;overflow:auto';
    panel.innerHTML='<strong>COLLAUDO ISOLATO '+variant+'</strong> <button id="prime-cache">Prepara cache 80 MB</button> <button id="measure-cache">Misura cache 10 cicli</button> <button id="measure-render">Misura rendering 10 cicli</button> <button id="clean-performance">Pulisci dati di collaudo</button> <pre id="performance-results" style="white-space:pre-wrap"></pre>';
    document.body.append(panel);
    const output=panel.querySelector('pre')!;
    const show=report=(value:any)=>{measurements.push(value);output.textContent=JSON.stringify(measurements.slice(-12));console.log('[performance]',JSON.stringify(value));};
    let action:{at:number;label:string}|null=null;
    document.addEventListener('click',event=>{const el=(event.target as Element)?.closest('button,summary');if(!el||panel.contains(el))return;action={at:performance.now(),label:el.getAttribute('aria-label')||el.getAttribute('title')||el.textContent?.trim().slice(0,70)||'click'};},true);
    let timer:number|undefined;
    new MutationObserver(()=>{
      if(!action)return;
      if(timer)cancelAnimationFrame(timer);
      timer=requestAnimationFrame(()=>requestAnimationFrame(()=>{
        const list=document.querySelector('app-list-customer .customer-search-count')?.textContent;
        const edit=document.querySelector('app-edit-customer form input');
        const pdf=document.querySelector('app-view-pdf .page canvas');
        const route=location.pathname;
        if(route.includes('listCustomer')&&!list?.includes('600') || route.includes('editCustomer')&&!edit || route.includes('view-pdf')&&!pdf)return;
        if(!route.includes('listCustomer')&&!route.includes('editCustomer')&&!route.includes('view-pdf'))return;
        if(!action)return;
        show({kind:'click-to-paint',variant,route,label:action.label,ms:+(performance.now()-action.at).toFixed(1),cards:document.querySelectorAll('app-list-customer details').length});action=null;
      }));
    }).observe(document.querySelector('app-root')!,{subtree:true,childList:true,attributes:true,characterData:true});
    panel.querySelector('#clean-performance')!.addEventListener('click',async()=>{
      ref.destroy();
      await Promise.all(Array.from((offline as any).pendingReadCache?.values() || []));
      for(const store of ['queue','cache','drafts'])for(const row of await offline.store.all(store))await offline.store.remove(store,row.id);
      if('serviceWorker' in navigator)for(const reg of await navigator.serviceWorker.getRegistrations())await reg.unregister();
      for(const key of await caches.keys())await caches.delete(key);
      show({kind:'cleanup',remaining:(await offline.store.all('cache')).length});
    });
    panel.querySelector('#prime-cache')!.addEventListener('click',async()=>{
      const start=performance.now(),body='Cache sintetica '+ 'x'.repeat(256*1024);
      for(let i=0;i<320;i++)await offline.store.put('cache',{id:'benchmark-read|'+i,owner:'synthetic-cache',savedAt:Date.now(),body});
      show({kind:'cache-primed',bytes:body.length*320,ms:+(performance.now()-start).toFixed(1)});
    });
    panel.querySelector('#measure-cache')!.addEventListener('click',async()=>{
      const samples=[];
      for(let i=0;i<10;i++){const start=performance.now();await offline.refresh();samples.push(+(performance.now()-start).toFixed(1));}
      show({kind:'cache-poll',variant,samples});
    });
    panel.querySelector('#measure-render')!.addEventListener('click',async()=>{
      const samples=[];
      for(let i=0;i<10;i++){await new Promise(r=>requestAnimationFrame(r));const start=performance.now();app.tick();samples.push(+(performance.now()-start).toFixed(1));}
      show({kind:'change-detection',variant,cards:document.querySelectorAll('app-list-customer details').length,samples});
    });
  });
}).catch(console.error);
