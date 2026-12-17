import {CommonModule} from '@angular/common';
import {Component,OnInit} from '@angular/core';
import {FormsModule} from '@angular/forms';
import {HttpClient} from '@angular/common/http';
import {Router} from '@angular/router';
import {firstValueFrom} from 'rxjs';
import {PopupServiceService} from '../../componenti/popup/popup-service.service';
import {GlobalService} from '../../service/global.service';
@Component({
  selector:'app-customer-portal-emails',
  standalone:true,
  imports:[CommonModule,FormsModule],
  templateUrl:'./customer-portal-emails.component.html',
  styleUrls:['./customer-portal-emails.component.css']
})
export class CustomerPortalEmailsComponent implements OnInit {
  readonly realtimeResources=['customer_portal_emails'];refreshRealtimeData(): boolean | void { if (this.busy || this.loading) return false; void this.load(); }
  rows:any[]=[];status='';busy=false;loading=false;error='';notice='';constructor(private http:HttpClient,public global:GlobalService,private router:Router,private popup:PopupServiceService){}
  private get api(){return this.global.url+'admin/customer-portal/emails';}ngOnInit(){void this.load();}back(){this.router.navigateByUrl('/homeAdmin');}
  statusLabel(v:string){return({pending:'Da confermare',sending:'Invio in corso',sent:'Inviato',failed:'Non riuscito',skipped:'Non inviato'} as any)[v]||v;}
  typeLabel(v:string){return({document:'Nuovo documento',communication:'Nuova comunicazione','ticket-reply':'Risposta al ticket','ticket-closed':'Chiusura ticket'} as any)[v]||v;}
  trackById(_index:number,row:any){return row.id;}
  async load(){
    if(this.loading)return;
    this.loading=true;this.error='';
    try{this.rows=await firstValueFrom(this.http.get<any[]>(this.api,{headers:this.global.headers,params:this.status?{status:this.status}:{}}));}
    catch(e:any){this.notice='';this.error=e.error?.error||'Impossibile caricare gli invii.';}
    finally{this.loading=false;}
  }
  async retry(id:number){
    if(this.busy||this.loading)return;
    this.busy=true;this.error='';this.notice='';
    try{
      const send=await this.popup.confirm('Vuoi inviare la mail al cliente? Se un precedente tentativo ha avuto esito incerto, verifica prima la consegna.', 'Conferma invio email', {confirmLabel:'Sì',cancelLabel:'No'});
      await firstValueFrom(this.http.post(this.global.url+'admin/customer-email-approvals/'+id+'/decision',{confirmed:true,decision:send?'send':'skip'}, {headers:this.global.headers}));
      this.notice='Scelta elaborata. Consulta lo stato dell’invio.';
      await this.load();
    }catch(e:any){this.error=e.error?.error||'Impossibile riprogrammare l’invio.';}
    finally{this.busy=false;}
  }
}
