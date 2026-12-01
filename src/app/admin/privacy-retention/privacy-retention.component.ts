import {CommonModule} from '@angular/common';
import {Component,OnInit} from '@angular/core';
import {FormsModule} from '@angular/forms';
import {HttpClient} from '@angular/common/http';
import {Router} from '@angular/router';
import {firstValueFrom} from 'rxjs';
import {GlobalService} from '../../service/global.service';
import {PopupServiceService} from '../../componenti/popup/popup-service.service';

@Component({selector:'app-privacy-retention',standalone:true,imports:[CommonModule,FormsModule],
 templateUrl:'./privacy-retention.component.html',styleUrls:['./privacy-retention.component.css']})
export class PrivacyRetentionComponent implements OnInit {
 policy:any;version='';categories:Record<string,string>={};keys:string[]=[];subjects:any[]=[];type='customer';id='';includeActive=false;
 plan:any=null;selected:Record<string,boolean>={};busy=false;error='';notice='';holdReason='';holdUntil='';private generation=0;
 constructor(private http:HttpClient,public global:GlobalService,private router:Router,private dialogs:PopupServiceService){}
 get canEdit(){return !this.global.consultationOnly&&this.global.hasPermission('PRIVACY_RETENTION_MANAGE')&&this.global.hasTenantFeature('privacyRetention');}
 get canView(){return this.global.hasPermission('PRIVACY_RETENTION_VIEW')&&this.global.hasTenantFeature('privacyRetention');}
 get selectedIds():string[]{return this.plan?.items.filter((row:any)=>this.selected[row.id]&&row.action==='delete').map((row:any)=>row.id)||[];}
 ngOnInit(){void this.load();}
 back(){void this.router.navigateByUrl('/homeAdmin');}
 private url(path:string){return this.global.url+'admin/privacy-retention/'+path;}
 private options(){return {headers:this.global.headers};}
 private failed(error:any){this.error=error?.error?.error||'Operazione non completata. Ricarica la verifica prima di riprovare.';}
 async load(){
   if(!this.canView||this.busy)return;this.busy=true;this.error='';
   try{const data:any=await firstValueFrom(this.http.get(this.url('policy'),this.options()));this.policy=data.policy;this.version=data.version;this.categories=data.categories;this.keys=Object.keys(data.categories);await this.subjectsRequest();}
   catch(error){this.failed(error);}finally{this.busy=false;}
 }
 private async subjectsRequest(){const result:any=await firstValueFrom(this.http.get(this.url('subjects')+'?type='+this.type+'&active='+this.includeActive,this.options()));this.subjects=result.subjects;if(result.truncated)this.notice='Elenco limitato a 1000 anagrafiche. Completa il censimento con l’assistenza.';}
 async changeSubjects(){this.generation++;this.plan=null;this.id='';this.error='';this.busy=true;try{await this.subjectsRequest();}catch(e){this.failed(e);}finally{this.busy=false;}}
 changeSubject(){this.generation++;this.plan=null;this.selected={};}
 async savePolicy(){if(!this.canEdit||this.busy)return;this.busy=true;this.error='';this.notice='';try{const data:any=await firstValueFrom(this.http.put(this.url('policy'),{policy:this.policy,version:this.version},this.options()));this.policy=data.policy;this.version=data.version;this.notice='Politica salvata. Solo le categorie approvate possono essere rimosse a scadenza.';this.plan=null;}catch(e){this.failed(e);}finally{this.busy=false;}}
 async preview(){if(!this.canView||this.busy||!this.id)return;this.busy=true;this.error='';const gen=++this.generation;try{await this.planRequest(gen);}catch(e){this.failed(e);}finally{this.busy=false;}}
 private async planRequest(gen=this.generation){
   const data:any=await firstValueFrom(this.http.post(this.url('plan'),{type:this.type,id:this.id},this.options()));
   if(gen!==this.generation)return;this.plan=data;this.selected={};this.holdReason=data.hold.holdReason;this.holdUntil=(data.hold.holdUntil||'').slice(0,10);
   for(const item of data.items)item.sourceDate=(item.sourceDate||'').slice(0,10);
 }
 async saveItem(item:any){if(!this.canEdit||this.busy)return;this.busy=true;this.error='';try{await firstValueFrom(this.http.put(this.url('items/'+item.id),{category:item.category,sourceDate:item.sourceDate||null,holdReason:item.holdReason,revision:item.revision},this.options()));await this.planRequest();}catch(e){this.failed(e);}finally{this.busy=false;}}
 async saveHold(){if(!this.canEdit||this.busy)return;this.busy=true;this.error='';try{await firstValueFrom(this.http.put(this.url('hold'),{type:this.type,id:this.id,reason:this.holdReason,until:this.holdUntil||null},this.options()));await this.planRequest();this.notice=this.holdReason?'Sospensione registrata.':'Sospensione rimossa.';}catch(e){this.failed(e);}finally{this.busy=false;}}
 selectExpired(){for(const item of this.plan.items)this.selected[item.id]=item.action==='delete';}
 async execute(){
   if(!this.canEdit||this.busy||!this.selectedIds.length)return;
   const ids=this.selectedIds,token=this.plan.token,type=this.type,id=this.id;
   if(!await this.dialogs.confirm(`Rimuovere definitivamente i dati dei ${ids.length} elementi scaduti selezionati? I documenti in revisione o sospesi restano conservati.`))return;
   if(type!==this.type||id!==this.id||token!==this.plan?.token)return;
   this.busy=true;this.error='';try{const result:any=await firstValueFrom(this.http.post(this.url('execute'),{type,id,ids,token},this.options()));this.notice=result.results.some((row:any)=>row.status==='pending')?'Alcune rimozioni sono da riprovare. Controlla l’esito di ogni elemento.':'Piano eseguito. Gli elementi rimossi non sono recuperabili dal gestionale.';await this.planRequest();}catch(e){this.failed(e);this.plan=null;}finally{this.busy=false;}
 }
 async download(item:any){if(!this.canView||this.busy)return;try{const blob=await firstValueFrom(this.http.get(this.url('items/'+item.id+'/file'),{...this.options(),responseType:'blob'}));const url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download=item.label.split('/').pop()||'Documento';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}catch(e){this.failed(e);}}
 actionLabel(action:string){return ({review:'Da verificare',retain:'Da conservare',delete:'Scaduto',deleted:'Dati rimossi'} as any)[action]||action;}
}
