import {CommonModule} from '@angular/common';
import {Component,OnInit,OnDestroy} from '@angular/core';
import {FormsModule} from '@angular/forms';
import {Subscription} from 'rxjs';
import {HttpClient} from '@angular/common/http';
import {ActivatedRoute,RouterLink} from '@angular/router';
import {GlobalService} from '../service/global.service';
@Component({selector:'app-customer-work-registers',standalone:true,imports:[CommonModule,FormsModule,RouterLink],
  template:`<section class="mv-page-container">
    <header class="mv-entity-toolbar"><h1>Registri del lavoro</h1><a routerLink="/homeAdmin/listCustomer" class="mv-toolbar-back mv-back-button"><span class="mv-back-button__icon" aria-hidden="true">←</span> <span>Torna ai clienti</span></a></header>
    <section class="mv-card request-card" *ngIf="canRequest()"><h2>Richiedi compilazione</h2>
      <p>Assegna il registro a un dipendente anche senza una timbratura di uscita. Verranno usate le domande configurate per questo cliente.</p>
      <form (ngSubmit)="request()"><fieldset [disabled]="sending">
        <div class="recipient-search"><label>Cerca dipendente<input name="employeeSearch" [(ngModel)]="employeeSearch" placeholder="Nome, cognome o ID"></label><button type="button" class="btn btn-outline-primary" (click)="loadRecipients()">Cerca dipendente</button></div>
        <div class="request-fields"><label>Dipendente<select name="employeeId" [(ngModel)]="employeeId" required><option [ngValue]="null">Seleziona un dipendente</option><option *ngFor="let employee of recipients" [ngValue]="employee.id">{{employee.cognome}} {{employee.nome}} · ID {{employee.id}}</option></select></label>
        <label>Data del lavoro<input type="date" name="workDate" [(ngModel)]="workDate" required></label></div>
        <p *ngIf="recipientError" role="alert" class="alert alert-danger">{{recipientError}}</p><p *ngIf="!recipients.length&&!recipientLoading&&!recipientError">Nessun dipendente attivo trovato. Puoi cambiare la ricerca.</p>
        <button type="submit" class="btn btn-primary" [disabled]="sending||recipientLoading||!employeeId||!workDate">{{sending?'Invio…':'Invia richiesta di compilazione'}}</button>
      </fieldset></form><p *ngIf="requestError" role="alert" class="alert alert-danger">{{requestError}}</p><p *ngIf="message" role="status" class="alert alert-success">{{message}}</p>
    </section>
    <p *ngIf="loading">Caricamento…</p><p role="alert" *ngIf="error" class="alert alert-danger">{{error}}</p><p *ngIf="!loading&&!records.length&&!error">Nessun registro del lavoro disponibile per questo cliente.</p>
    <article class="mv-card" *ngFor="let row of records"><h2>{{row.customerName}}</h2><p *ngIf="row.source==='manual'">Data del lavoro: {{workDateLabel(row.workDate)}} · Richiesto dall’amministrazione</p><p *ngIf="row.source!=='manual'">Uscita: {{dateLabel(row.exitAt)}}</p><p>Dipendente: {{row.employeeName}} · ID {{row.employeeId}}</p><p>{{row.status==='completed'?'Compilato il '+dateLabel(row.completedAt):row.status==='cancelled'?'Richiesta annullata il '+dateLabel(row.cancelledAt)+' da '+(row.cancelledBy||'ufficio'):'Da compilare'}}</p><button type="button" class="btn btn-outline-danger" *ngIf="canCancel(row)" [disabled]="sending||cancelling" (click)="confirmCancellation=row.id;cancelError=''">Annulla richiesta</button><section *ngIf="confirmCancellation===row.id" class="alert alert-warning"><p>Annullare la richiesta per {{row.employeeName}} del {{workDateLabel(row.workDate)}}? Il dipendente non dovrà più compilare questo registro. La richiesta resterà nello storico.</p><button type="button" class="btn btn-danger" [disabled]="cancelling" (click)="cancel(row)">{{cancelling?'Annullamento…':'Conferma annullamento'}}</button> <button type="button" class="btn btn-outline-secondary" [disabled]="cancelling" (click)="confirmCancellation=null">Mantieni richiesta</button><p *ngIf="cancelError" role="alert">{{cancelError}}</p></section><button class="btn btn-outline-primary" type="button" *ngIf="row.hasPdf" (click)="download(row)">Scarica PDF</button></article>
  </section>`,
  styles:[`article,.request-card{padding:24px;margin:18px 0}h2{font-size:1.15rem}.request-card>p{max-width:900px}fieldset{border:0;padding:0;min-width:0}.request-fields,.recipient-search{display:flex;align-items:end;flex-wrap:wrap;gap:16px;margin:18px 0}label{display:grid;gap:8px;min-width:210px;flex:1;font-weight:600}input,select{width:100%;padding:12px;border:1px solid #b9cddd;border-radius:10px;background:var(--surface,#fff);color:inherit;font:inherit;box-sizing:border-box}button{min-height:44px}.alert{margin-top:16px}@media(max-width:600px){.request-fields,.recipient-search{display:grid}label{min-width:0}}`]
})
export class CustomerWorkRegistersComponent implements OnInit,OnDestroy{
  readonly realtimeResources=['work_registers'];
  records:any[]=[];loading=true;error='';customerId='';recipients:any[]=[];employeeSearch='';employeeId:number|null=null;
  workDate=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Rome'}).format(new Date());
  cancelling=false;confirmCancellation:number|null=null;cancelError='';sending=false;message='';requestError='';recipientError='';recipientLoading=false;
  private key='';private signature='';private sub=new Subscription();private recipientSub?:Subscription;private recordsSub?:Subscription;private requestSub?:Subscription;private cancelSub?:Subscription;
  constructor(private http:HttpClient,private route:ActivatedRoute,public global:GlobalService){}
  canCancel(row:any){return this.global.hasPermission('WORK_REGISTER_CANCEL')&&row.source==='manual'&&row.status==='pending';}
  cancel(row:any){if(this.cancelling||!this.canCancel(row))return;this.cancelling=true;this.cancelError='';this.cancelSub=this.http.post<any>(this.base()+'/'+row.id+'/cancel',{}, {headers:this.global.headers.set('X-Skip-Global-Error-Popup','true')}).subscribe({next:()=>{this.cancelling=false;this.confirmCancellation=null;this.key='';this.signature='';this.message='Richiesta annullata. Il dipendente non deve più compilarla.';this.load(false);},error:e=>{this.cancelling=false;this.cancelError=e.error?.error||'Annullamento non riuscito. Riprova.';if(e.status===409)this.load(false);}});}
  canRequest(){return this.global.hasPermission('WORK_REGISTER_REQUEST')&&this.global.hasPermission('EMPLOYEE_VIEW');}
  ngOnInit(){this.sub.add(this.route.paramMap.subscribe(params=>{
    const id=params.get('numeroCliente')||'';if(id===this.customerId)return;
    this.cancelSub?.unsubscribe();this.confirmCancellation=null;this.cancelling=false;this.requestSub?.unsubscribe();this.recipientSub?.unsubscribe();this.recordsSub?.unsubscribe();
    this.customerId=id;this.records=[];this.recipients=[];this.key='';this.signature='';this.message='';this.requestError='';this.sending=false;
    const employee=Number(this.route.snapshot.queryParamMap.get('employeeId'));
    this.employeeId=Number.isSafeInteger(employee)&&employee>0?employee:null;this.employeeSearch=this.employeeId?String(this.employeeId):'';
    this.workDate=this.route.snapshot.queryParamMap.get('workDate')||new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Rome'}).format(new Date());
    this.load();if(this.canRequest())this.loadRecipients();
  }));}
  refreshRealtimeData(){this.load(false);}
  load(spinner=true){this.recordsSub?.unsubscribe();if(spinner)this.loading=true;this.recordsSub=this.http.get<any[]>(this.base(),{headers:this.global.headers}).subscribe({next:rows=>{this.records=rows;this.loading=false;this.error='';},error:e=>{this.error=e.error?.error||'Impossibile caricare i registri';this.loading=false;}});}
  loadRecipients(){this.recipientSub?.unsubscribe();this.recipientLoading=true;this.recipientError='';this.recipientSub=this.http.get<any[]>(this.base()+'/recipients',{headers:this.global.headers,params:{q:this.employeeSearch}}).subscribe({next:rows=>{this.recipients=rows;this.recipientLoading=false;if(!rows.some(row=>row.id===this.employeeId))this.employeeId=null;},error:e=>{this.recipientLoading=false;this.recipientError=e.error?.error||'Impossibile caricare i dipendenti';}});}
  request(){
    if(this.sending||this.cancelling||!this.canRequest()||!this.employeeId||!this.workDate)return;
    const signature=JSON.stringify([this.employeeId,this.workDate]);
    if(!this.key||this.signature!==signature){this.signature=signature;this.key=Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');}
    this.sending=true;this.requestError='';this.message='';
    this.requestSub=this.http.post<any>(this.base()+'/requests',{employeeId:this.employeeId,workDate:this.workDate,requestKey:this.key},{headers:this.global.headers}).subscribe({next:result=>{this.sending=false;this.message=result.created?'Richiesta inviata. Il registro è disponibile nell’app del dipendente.':result.record.status==='cancelled'?'Questa richiesta è stata annullata. Premi nuovamente Invia per creare una nuova richiesta.':result.record.status==='completed'?'Questa richiesta è già stata compilata.':'Il dipendente ha già un registro da compilare per questo cliente e questa data.';if(result.record.status==='cancelled'){this.key='';this.signature='';}this.load(false);},error:e=>{this.sending=false;this.requestError=e.error?.error||'Invio non riuscito. Riprova: la richiesta non verrà duplicata.';}});
  }
  dateLabel(value:string){return new Date(value).toLocaleString('it-IT',{timeZone:'Europe/Rome'});}
  workDateLabel(value:string){return value?new Date(value+'T12:00:00Z').toLocaleDateString('it-IT',{timeZone:'Europe/Rome'}):'';}
  base(){return this.global.url+`customers/${encodeURIComponent(this.customerId)}/work-registers`;}
  download(row:any){this.sub.add(this.http.get(this.base()+`/${row.id}/pdf`,{headers:this.global.headers,responseType:'blob'}).subscribe({next:blob=>{const url=URL.createObjectURL(blob);const link=document.createElement('a');link.href=url;link.download=`${new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Rome'}).format(new Date(row.completedAt))}_Registro-${row.id}.pdf`;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);},error:()=>this.error='Impossibile scaricare il PDF'}));}
  ngOnDestroy(){this.sub.unsubscribe();this.recipientSub?.unsubscribe();this.recordsSub?.unsubscribe();this.requestSub?.unsubscribe();this.cancelSub?.unsubscribe();}
}
