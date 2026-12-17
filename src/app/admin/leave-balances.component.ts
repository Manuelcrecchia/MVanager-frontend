import {Component,Input} from '@angular/core';
import {CommonModule} from '@angular/common';
import {FormsModule} from '@angular/forms';
import {HttpClient} from '@angular/common/http';
import {GlobalService} from '../service/global.service';

@Component({selector:'app-leave-rule-editor',standalone:true,imports:[CommonModule,FormsModule],template:`
<div class="row g-3"><fieldset class="col-12 col-lg-6" *ngFor="let key of keys"><legend>{{names[key]}}</legend>
<label class="d-block">Quota da maturare <input class="form-control" type="number" min="0" step="0.000001" [attr.aria-label]="names[key]+' - quota'" [(ngModel)]="config[key].rate"></label>
<label class="d-block">Unità <select class="form-select" [attr.aria-label]="names[key]+' - unità'" [(ngModel)]="config[key].unit"><option value="hours">Ore</option><option value="days">Giorni</option></select></label>
<label class="d-block">Periodicità <select class="form-select" [attr.aria-label]="names[key]+' - periodicità'" [(ngModel)]="config[key].cadence"><option value="monthly">Mensile, a fine mese</option><option value="weekly">Settimanale, la domenica</option></select></label>
<label class="d-block">Ore equivalenti a una giornata <input class="form-control" type="number" min="0.01" max="24" step="0.01" [attr.aria-label]="names[key]+' - ore per giornata'" [(ngModel)]="config[key].hoursPerDay"></label>
<label class="d-block">Mese o settimana iniziati a metà <select class="form-select" [attr.aria-label]="names[key]+' - periodi parziali'" [(ngModel)]="config[key].partial"><option value="proportional">Quota proporzionale ai giorni di calendario</option><option value="complete">Solo periodi completi</option></select></label>
<label class="d-block">Categorie del riepilogo da scalare <input class="form-control" [attr.aria-label]="names[key]+' - categorie'" [ngModel]="config[key].categories.join(', ')" (ngModelChange)="categories(key,$event)"></label>
<small>Categorie disponibili: {{availableCategories}}. Usa i codici del riepilogo, separati da virgola. Maiuscole e minuscole sono equivalenti. Le ore sono decimali: 1,50 ore corrispondono a 1 ora e 30 minuti.</small>
</fieldset></div>`})
export class LeaveRuleEditorComponent {
 constructor(public global:GlobalService){}
 get availableCategories(){return this.global.getLeaveCategories().map(c=>c.key+' ('+c.label+')').join(', ');}
 @Input()config:any;keys=['vacation','permits'];names:any={vacation:'Ferie',permits:'Permessi'};
 categories(key:string,value:string){this.config[key].categories=value.split(',').map(s=>s.trim()).filter(Boolean);}
}
const defaults=()=>({vacation:{rate:0,unit:'hours',cadence:'monthly',partial:'proportional',hoursPerDay:8,categories:['Ferie']},permits:{rate:0,unit:'hours',cadence:'monthly',partial:'proportional',hoursPerDay:8,categories:['Permessi']},endOn:null});
@Component({selector:'app-leave-balances',standalone:true,imports:[CommonModule,FormsModule,LeaveRuleEditorComponent],templateUrl:'./leave-balances.component.html',styleUrls:['./leave-balances.component.css']})
export class LeaveBalancesComponent {
 readonly realtimeResources = ['leave_balances', 'attendance', 'employees', 'leave_requests'];
 refreshRealtimeData(resources?: ReadonlySet<string>): boolean | void {
   if (this.busy) return false;
   if (!resources || resources.has('employees') || resources.has('application')) this.loadEmployees();
   // Update history and computed figures, never replace editable policy fields.
   if (!resources || resources.has('leave_balances') || resources.has('application')) {
     this.http.get<any[]>(this.url('policies')).subscribe(rows => this.globalHistory = rows);
     const id = this.employeeId;
     if (id) this.http.get<any[]>(this.url('policies?employeeId=' + id)).subscribe(rows => {
       if (id === this.employeeId) this.policies = rows;
     });
   }
   this.refresh(true);
 }
 globalLoaded=false;personalLoaded=false;
 employees:any[]=[];employeeId:any='';data:any;message='';error='';busy=false;policies:any[]=[];globalHistory:any[]=[];
 globalConfig:any=defaults();personalConfig:any=defaults();useGlobal=true;
 globalDate=this.day();personalDate=this.day();asOf=this.day();adjustDate=this.day();globalReason='';personalReason='';endOn='';
 account='vacation';mode='opening';unit='hours';amount:any=0;reason='';requestKey=this.key();
 private balanceRequest=0;
 keys=['vacation','permits'];names:any={vacation:'Ferie',permits:'Permessi'};
 types:any={accrual:'Maturazione',usage:'Utilizzo dal riepilogo',opening:'Saldo iniziale',delta:'Rettifica',target:'Residuo verificato'};
 constructor(private http:HttpClient,public global:GlobalService){}
 day(){return new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Rome'}).format(new Date());}
 key(){return 'balance_'+Date.now()+'_'+Math.random().toString(36).slice(2);}
 ngOnInit(){this.loadEmployees();this.loadGlobal();}
 loadEmployees(){this.http.get<any[]>(this.url('employees')).subscribe({next:r=>this.employees=r,error:e=>this.failed(e)});}
 url(path:string){return this.global.url+'admin/leave-balances/'+path;}
 can(permission:string){return this.global.hasPermission(permission);}
 failed(e:any){this.error=e.error?.error||'Operazione non riuscita. Riprova.';this.busy=false;}
 loadGlobal(){this.globalLoaded=false;this.http.get<any[]>(this.url('policies')).subscribe({next:r=>{this.globalLoaded=true;this.globalHistory=r;if(r.length){this.globalConfig=JSON.parse(JSON.stringify(r[0].config));this.globalDate=r[0].effectiveFrom;}},error:e=>this.failed(e)});}
 selectEmployee(){this.personalLoaded=false;this.balanceRequest++;this.data=null;this.policies=[];if(!this.employeeId)return;this.refresh();const selected=String(this.employeeId);this.http.get<any[]>(this.url('policies?employeeId='+this.employeeId)).subscribe({next:r=>{if(String(this.employeeId)!==selected)return;this.personalLoaded=true;this.policies=r;const latest=r[0];this.useGlobal=!latest||latest.config.inherit;this.personalDate=latest?.effectiveFrom||this.globalDate;this.endOn=latest?.config.endOn||'';this.personalConfig=JSON.parse(JSON.stringify(!latest||latest.config.inherit?this.globalConfig:latest.config));},error:e=>this.failed(e)});}
 refresh(silent=false){if(!this.employeeId)return;const request=++this.balanceRequest;if(!silent)this.data=null;this.error='';this.http.get<any>(this.url('employees/'+this.employeeId+'?asOf='+this.asOf)).subscribe({next:r=>{if(request===this.balanceRequest)this.data=r;},error:e=>{if(request===this.balanceRequest)this.failed(e);}});}
 savePolicy(personal:boolean){if(this.busy)return;this.busy=true;this.error='';this.message='';const config=personal?(this.useGlobal?{inherit:true,endOn:this.endOn||null}:{...this.personalConfig,endOn:this.endOn||null}):this.globalConfig;this.http.post(this.url('policies'),{employeeId:personal?Number(this.employeeId):0,effectiveFrom:personal?this.personalDate:this.globalDate,config,reason:personal?this.personalReason:this.globalReason}).subscribe({next:()=>{this.busy=false;this.message='Impostazioni salvate con decorrenza e storico.';this.loadGlobal();if(personal)this.selectEmployee();else this.refresh();},error:e=>this.failed(e)});}
 adjust(){if(this.busy)return;this.busy=true;this.error='';this.message='';this.http.post(this.url('adjustments'),{employeeId:Number(this.employeeId),account:this.account,effectiveOn:this.adjustDate,amount:this.amount,unit:this.unit,mode:this.mode,reason:this.reason,requestKey:this.requestKey}).subscribe({next:()=>{this.busy=false;this.message='Movimento registrato nello storico.';this.requestKey=this.key();this.reason='';this.refresh();},error:e=>this.failed(e)});}
}
