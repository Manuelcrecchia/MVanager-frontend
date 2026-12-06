import {EntityNumberCatalog} from './entity-number-catalog';
import {RiepilogoOreClientiComponent} from '../admin/riepilogo-ore-clienti/riepilogo-ore-clienti.component';
import {CustomerAssetsComponent} from '../admin/customer-assets/customer-assets.component';
import {AddServiceOrderComponent} from '../admin/add-service-order/add-service-order.component';

describe('ricerche clienti con numerazione annuale',()=>{
 const old={numeroCliente:'10',numeroClienteDisplay:'10/2026',customerName:'Cliente precedente',label:'Cliente precedente'};
 const recent={numeroCliente:'900',numeroClienteDisplay:'10/2027',customerName:'Cliente nuovo',label:'Cliente nuovo'};
 const global=()=>{const catalog=new EntityNumberCatalog();catalog.observe([old,recent],'collaudo');return {customerNumber:(value:any)=>catalog.format('customer',value,'collaudo'),getRecordDisplayName:(_scope:string,value:any)=>value.customerName};};
 it('il riepilogo ore trova soltanto l’anno richiesto e conserva gli ID dei salvataggi',()=>{
  const page=new RiepilogoOreClientiComponent({} as any,global() as any,{} as any);page.clienti=[old,recent];page.search='10/2027';
  expect(page.filteredClienti).toEqual([recent]);expect(page.filteredClienti[0].numeroCliente).toBe('900');
  page.search='10/2026';expect(page.filteredClienti).toEqual([old]);
  page.search='10/2028';expect(page.filteredClienti).toEqual([]);
 });
 it('il selettore dei presidi cerca e mostra il numero pubblico ma invia l’ID interno',()=>{
  const page=new CustomerAssetsComponent({} as any,global() as any,{} as any,{} as any,{} as any);page.customers=[old,recent];page.customerSearch='10/2027';
  expect(page.filteredCustomers).toEqual([recent]);
  spyOn(page as any,'applyInterventionSuggestions').and.stub();
  page.selectCustomer(recent);expect(page.form.numeroCliente).toBe('900');expect(page.customerSearch).toBe('Cliente nuovo · 10/2027');
  page.customerSearch='10/2028';expect(page.filteredCustomers).toEqual([]);
 });
 it('gli ordini di servizio mostrano il numero annuale dopo la selezione',()=>{
  const page=new AddServiceOrderComponent({} as any,{} as any,{} as any,global() as any);
  page.selectCustomer(recent);
  expect(page.selectedCustomer.numeroCliente).toBe('900');
  expect(page.customerQuery).toContain('10/2027');
 });
});
