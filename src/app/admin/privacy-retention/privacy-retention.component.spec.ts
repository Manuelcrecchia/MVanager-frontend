import {TestBed} from '@angular/core/testing';
import {HttpClientTestingModule,HttpTestingController} from '@angular/common/http/testing';
import {Router} from '@angular/router';
import {PrivacyRetentionComponent} from './privacy-retention.component';
import {GlobalService} from '../../service/global.service';
import {PopupServiceService} from '../../componenti/popup/popup-service.service';
describe('Privacy e conservazione',()=>{
 let http:HttpTestingController,edit=true,dialogs:any;
 const rule=()=>({approved:false,years:null,days:null,start:'documentDate',basis:''});
 const policy=()=>({version:1,anagrafica:{employeeYears:null,customerYears:null},categories:{unclassified:rule(),communications:rule()}});
 beforeEach(async()=>{edit=true;dialogs={confirm:jasmine.createSpy('confirm').and.resolveTo(false)};
  await TestBed.configureTestingModule({imports:[PrivacyRetentionComponent,HttpClientTestingModule],providers:[{provide:Router,useValue:{navigateByUrl:jasmine.createSpy()}},{provide:GlobalService,useValue:{url:'/api/',headers:{},consultationOnly:false,hasTenantFeature:()=>true,hasPermission:(key:string)=>key==='PRIVACY_RETENTION_VIEW'||edit}},{provide:PopupServiceService,useValue:dialogs}]}).compileComponents();http=TestBed.inject(HttpTestingController);
 });
 afterEach(()=>http.verify());
 async function open(){const f=TestBed.createComponent(PrivacyRetentionComponent);f.detectChanges();http.expectOne('/api/admin/privacy-retention/policy').flush({policy:policy(),version:'v1',categories:{unclassified:'Da classificare',communications:'Comunicazioni'}});await Promise.resolve();http.expectOne('/api/admin/privacy-retention/subjects?type=customer&active=false').flush({subjects:[{id:'12',label:'12/2026'}]});await f.whenStable();f.detectChanges();return f;}
 it('consente consultazione e anteprima senza autorizzare la modifica',async()=>{edit=false;const f=await open();expect(f.nativeElement.textContent).toContain('Privacy e conservazione');expect(f.componentInstance.canEdit).toBeFalse();await f.componentInstance.savePolicy();http.expectNone('/api/admin/privacy-retention/policy');});
 it('conserva la bozza quando il server rifiuta una versione obsoleta',async()=>{const f=await open(),c=f.componentInstance;c.policy.categories.communications.basis='Motivo in compilazione';const saving=c.savePolicy();http.expectOne('/api/admin/privacy-retention/policy').flush({error:'La politica è cambiata. Ricarica prima di salvare.'},{status:409,statusText:'Conflict'});await saving;expect(c.error).toContain('Ricarica');expect(c.notice).toBe('');expect(c.policy.categories.communications.basis).toBe('Motivo in compilazione');});
 it('salva e riapre termini e categorie della sola azienda corrente',async()=>{const f=await open(),c=f.componentInstance;c.policy.anagrafica.employeeYears=8;const saving=c.savePolicy(),request=http.expectOne('/api/admin/privacy-retention/policy');expect(request.request.body.version).toBe('v1');expect(request.request.body.policy.anagrafica.employeeYears).toBe(8);const saved=structuredClone(request.request.body.policy);request.flush({policy:saved,version:'v2'});await saving;expect(c.version).toBe('v2');expect(c.policy.anagrafica.employeeYears).toBe(8);});
 it('non esegue un piano se cambia anagrafica mentre è aperta la conferma',async()=>{const f=await open(),c=f.componentInstance;c.id='12';c.plan={token:'p1',items:[{id:'documento',action:'delete'}]};c.selected={documento:true};let finish!:(value:boolean)=>void;dialogs.confirm.and.returnValue(new Promise<boolean>(resolve=>finish=resolve));const operation=c.execute();c.id='13';finish(true);await operation;expect(dialogs.confirm).toHaveBeenCalled();http.expectNone('/api/admin/privacy-retention/execute');});
});
