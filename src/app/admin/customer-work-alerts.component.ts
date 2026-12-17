import {CommonModule} from '@angular/common';
import {Component,OnInit,ElementRef,ViewChild} from '@angular/core';
import {FormsModule} from '@angular/forms';
import {ActivatedRoute,RouterLink} from '@angular/router';
import {HttpClient} from '@angular/common/http';
import {GlobalService} from '../service/global.service';
@Component({standalone:true,selector:'app-customer-work-alerts',imports:[CommonModule,FormsModule,RouterLink],templateUrl:'./customer-work-alerts.component.html',styleUrls:['./customer-work-alerts.component.scss']})
export class CustomerWorkAlertsComponent implements OnInit{
  readonly sharedEditor = 'customer-work-alerts';
 readonly realtimeResources = ['work_alerts', 'customers'];
 refreshRealtimeData(): boolean | void {
   if (this.saving || this.loading || Object.values(this.histories).some(history => history.loading)) return false;
   this.refresh();
 }
 alerts:any[]=[];categories:any[]=[];draft:any=null;editing:number|null=null;enabled=true;saving=false;loading=false;error='';message='';id='';customerName='';
 histories:Record<number,{items:any[];nextBefore:number|null;loading:boolean;error:string}>={};
 openGroups=new Set<number>();openReaders=new Set<number>();pendingGroups=new Set<number>();
 @ViewChild('editor') editor?:ElementRef<HTMLFormElement>;
 constructor(private http:HttpClient,private route:ActivatedRoute,public global:GlobalService){}
 ngOnInit(){this.id=this.route.snapshot.paramMap.get('numeroCliente')||'';this.load();}
 base(){return this.global.url+'customers/'+encodeURIComponent(this.id)+'/work-alerts';}
 canManage(){return this.global.hasPermission('WORK_ALERTS_MANAGE');}
 load(){this.loading=true;this.error='';this.http.get<any>(this.base(),{headers:{'X-Skip-Global-Error-Popup':'true'}}).subscribe({next:r=>{this.alerts=r.alerts;this.categories=r.categories;this.customerName=r.customerName;this.loading=false;},error:e=>{this.loading=false;this.error=e.error?.error||'Caricamento non riuscito';if([401,403,404].includes(e.status)){this.alerts=[];this.categories=[];this.histories={};this.openGroups.clear();}}});}
 refresh(){this.load();for(const row of this.alerts)if(this.isOpen(row.id))this.loadHistory(row);}
 newAlert(){this.editing=null;this.enabled=true;this.draft={title:'',categories:[],audience:'all',mode:'once',interval:1,firstTurn:1,unit:'months',startDate:new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Rome'}).format(new Date()),endDate:null,messages:[{title:'',text:''}]};this.focusEditor();}
 edit(row:any){this.editing=row.id;this.enabled=!!row.enabled;this.draft=JSON.parse(JSON.stringify(row.config));const previous=this.draft.categories.length;this.draft.categories=this.draft.categories.filter((key:string)=>this.categories.some(category=>category.key===key));this.message=this.draft.categories.length<previous?'Le categorie non più disponibili per questo cliente sono escluse dalla modifica. Gli avvisi già assegnati restano nello storico.':'';this.focusEditor();}
 toggle(key:string){this.draft.categories=this.draft.categories.includes(key)?this.draft.categories.filter((k:string)=>k!==key):[...this.draft.categories,key];}
 move(i:number,d:number){const a=this.draft.messages;[a[i],a[i+d]]=[a[i+d],a[i]];}
 save(){if(this.saving)return;this.error='';if(!this.draft.categories.length){this.error='Seleziona almeno una categoria.';return;}this.saving=true;const body={config:this.draft,enabled:this.enabled};(this.editing?this.http.put(this.base()+'/'+this.editing,body):this.http.post(this.base(),body)).subscribe({next:()=>{this.saving=false;this.draft=null;this.message='Avviso salvato';this.load();},error:e=>{this.saving=false;this.error=e.error?.error||'Salvataggio non riuscito';}});}
 focusEditor(){setTimeout(()=>{this.editor?.nativeElement.scrollIntoView({behavior:'smooth',block:'start'});this.editor?.nativeElement.querySelector<HTMLInputElement>('input[name=title]')?.focus({preventScroll:true});});}
 trackAlert(_index:number,row:any){return row.id;}
 trackRun(_index:number,row:any){return row.id;}
 isOpen(id:number){return this.openGroups.has(id);}
 toggleHistory(row:any){if(this.isOpen(row.id)){this.openGroups.delete(row.id);return;}this.openGroups.add(row.id);if(!this.histories[row.id])this.loadHistory(row);}
 showPending(row:any){this.openGroups.add(row.id);this.pendingGroups.add(row.id);this.loadHistory(row);}
 loadHistory(row:any,append=false){
  const previous=this.histories[row.id];if(previous?.loading)return;
  const state:{items:any[];nextBefore:number|null;loading:boolean;error:string}=this.histories[row.id]={items:append?previous.items:[],nextBefore:append?previous.nextBefore:null,loading:true,error:''};
  this.http.get<any>(this.base()+'/'+row.id+'/history',{params:append&&state.nextBefore?{before:String(state.nextBefore)}:{},headers:{'X-Skip-Global-Error-Popup':'true'}}).subscribe({next:r=>{state.items=[...state.items,...r.items];state.nextBefore=r.nextBefore;state.loading=false;if(this.pendingGroups.delete(row.id)){const latest=state.items.find((item:any)=>item.pendingCount);if(latest)this.openReaders.add(latest.id);}},error:e=>{state.loading=false;state.error=e.error?.error||'Storico non disponibile';if([401,403,404].includes(e.status))state.items=[];}});
 }
 readersToggled(id:number,event:Event){if((event.target as HTMLDetailsElement).open)this.openReaders.add(id);else this.openReaders.delete(id);}
 formatDates(dates:string[]){return dates.map(d=>d.split('-').reverse().join('/')).join(', ');}
 categoryNames(keys:string[]){return keys.map(k=>this.categories.find(c=>c.key===k)?.label||k).join(', ');}
 scheduleName(config:any){if(config.mode==='rotation')return 'Rotazione · ogni '+config.interval+(config.interval===1?' turno':' turni');if(config.mode==='turns')return 'Ogni '+config.interval+' turni';if(config.mode==='time')return 'Ogni '+config.interval+' '+({days:'giorni',weeks:'settimane',months:'mesi'} as any)[config.unit];return config.mode==='once'?'Una sola volta':'Ogni turno';}
}
