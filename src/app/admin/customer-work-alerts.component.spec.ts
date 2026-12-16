import {TestBed} from '@angular/core/testing';
import {HttpClientTestingModule,HttpTestingController} from '@angular/common/http/testing';
import {ActivatedRoute,RouterModule} from '@angular/router';
import {CustomerWorkAlertsComponent} from './customer-work-alerts.component';
import {GlobalService} from '../service/global.service';
describe('Customer work alerts editor',()=>{
 beforeEach(async()=>{await TestBed.configureTestingModule({imports:[CustomerWorkAlertsComponent,HttpClientTestingModule,RouterModule.forRoot([])],providers:[{provide:ActivatedRoute,useValue:{snapshot:{paramMap:new Map([['numeroCliente','1']])}}},{provide:GlobalService,useValue:{url:'/api/',hasPermission:()=>true}}]}).compileComponents();});
 afterEach(()=>TestBed.inject(HttpTestingController).verify());
 it('uses the shared back button and only renders the categories returned for the customer',()=>{
  const f=TestBed.createComponent(CustomerWorkAlertsComponent);f.detectChanges();TestBed.inject(HttpTestingController).expectOne('/api/customers/1/work-alerts').flush({alerts:[],categories:[{key:'ordinary',label:'Ordinario'}],customerName:'Cliente'});f.detectChanges();
  expect(f.nativeElement.querySelector('a.mv-toolbar-back.mv-back-button')?.getAttribute('aria-label')).toBe('Torna ai clienti');
  f.componentInstance.newAlert();f.detectChanges();expect(f.nativeElement.querySelector('input[name="category-ordinary"]')).toBeTruthy();expect(f.nativeElement.querySelector('input[name="category-extra"]')).toBeNull();
 });
 it('requires an available category before creating an alert and explains an empty scope',()=>{
  const f=TestBed.createComponent(CustomerWorkAlertsComponent);f.detectChanges();TestBed.inject(HttpTestingController).expectOne('/api/customers/1/work-alerts').flush({alerts:[],categories:[],customerName:'Cliente'});f.detectChanges();
  const button=Array.from(f.nativeElement.querySelectorAll('button')).find((b:any)=>b.textContent.trim()==='Nuovo avviso') as HTMLButtonElement;
  expect(button.disabled).toBeTrue();expect(f.nativeElement.textContent).toContain('Nessuna categoria di lavoro disponibile per questo cliente.');
 });
 it('keeps the original alert intact while removing unavailable categories from an explicit edit',()=>{
  const f=TestBed.createComponent(CustomerWorkAlertsComponent);const c=f.componentInstance;c.categories=[{key:'ordinary',label:'Ordinario'}];const original={id:1,enabled:true,config:{categories:['ordinary','extra'],messages:[]}};
  c.edit(original);expect(c.draft.categories).toEqual(['ordinary']);expect(original.config.categories).toEqual(['ordinary','extra']);expect(c.message).toContain('storico');
 });
});
