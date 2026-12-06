import {HttpHeaders} from '@angular/common/http';
import {of,Subject} from 'rxjs';
import {CustomerWorkRegistersComponent} from './customer-work-registers.component';
describe('Richieste di compilazione registro',()=>{
  it('blocca i doppi clic e riusa la chiave dopo un errore di rete',()=>{
    const response=new Subject<any>();const post=jasmine.createSpy('post').and.returnValue(response);
    const page=new CustomerWorkRegistersComponent({post,get:()=>of([])} as any,{} as any,{url:'/',headers:{},hasPermission:()=>true} as any);
    page.customerId='1';page.employeeId=2;page.workDate='2026-11-29';
    page.request();const key=post.calls.mostRecent().args[1].requestKey;page.request();expect(post).toHaveBeenCalledTimes(1);
    response.error({status:0});post.and.returnValue(of({created:true,record:{id:5,status:'pending'}}));
    page.request();expect(post.calls.mostRecent().args[1].requestKey).toBe(key);expect(page.message).toContain('Richiesta inviata');
    page.workDate='2026-11-28';page.request();expect(post.calls.mostRecent().args[1].requestKey).not.toBe(key);
  });
  it('non invia richieste senza il permesso dedicato e la visibilità dipendenti',()=>{
    const post=jasmine.createSpy('post');
    const page=new CustomerWorkRegistersComponent({post} as any,{} as any,{hasPermission:()=>false} as any);
    page.employeeId=2;page.request();expect(post).not.toHaveBeenCalled();
  });
});

describe('Annullamento delle richieste di registro',()=>{
 it('consente il ritiro solo con il permesso dedicato e per richieste manuali pendenti',()=>{
  const global={hasPermission:(key:string)=>key==='WORK_REGISTER_CANCEL'};
  const page=new CustomerWorkRegistersComponent({} as any,{} as any,global as any);
  expect(page.canCancel({source:'manual',status:'pending'})).toBeTrue();
  expect(page.canCancel({source:'stamping',status:'pending'})).toBeFalse();expect(page.canCancel({source:'manual',status:'completed'})).toBeFalse();
  global.hasPermission=()=>false;expect(page.canCancel({source:'manual',status:'pending'})).toBeFalse();
 });
 it('non invia due annullamenti mentre attende la conferma del server',()=>{
  const result=new Subject<any>();const post=jasmine.createSpy('post').and.returnValue(result);
  const page=new CustomerWorkRegistersComponent({post,get:()=>of([])} as any,{} as any,{url:'/',headers:new HttpHeaders(),hasPermission:()=>true} as any);
  page.customerId='1';const row={id:5,source:'manual',status:'pending'};page.cancel(row);page.cancel(row);expect(post).toHaveBeenCalledTimes(1);result.next({status:'cancelled'});expect(page.cancelling).toBeFalse();expect(page.message).toContain('annullata');
 });
 it('genera una nuova chiave se si reinvia per la stessa data dopo l’annullamento',()=>{
  const post=jasmine.createSpy('post').and.returnValue(of({created:true,record:{id:5,status:'pending'}}));
  const page=new CustomerWorkRegistersComponent({post,get:()=>of([])} as any,{} as any,{url:'/',headers:new HttpHeaders(),hasPermission:()=>true} as any);
  page.customerId='1';page.employeeId=1;page.workDate='2026-12-06';page.request();const key=post.calls.mostRecent().args[1].requestKey;
  page.cancel({id:5,source:'manual',status:'pending'});page.request();expect(post.calls.mostRecent().args[1].requestKey).not.toBe(key);
 });
});
