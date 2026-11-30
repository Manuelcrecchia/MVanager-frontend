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
