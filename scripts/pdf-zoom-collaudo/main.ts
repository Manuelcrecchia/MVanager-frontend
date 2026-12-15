// Local-only harness: actual production viewers with synthetic PDF/API responses.
import { Component, NgModule } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { PopupComponentComponent } from '../../src/app/componenti/popup/popup-component/popup-component.component';
import { BrowserModule } from '@angular/platform-browser';
import { platformBrowserDynamic } from '@angular/platform-browser-dynamic';
import { BrowserAnimationsModule } from '@angular/platform-browser/animations';
import { HttpClientModule, HttpHeaders } from '@angular/common/http';
import { ActivatedRoute, Router } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { NgxExtendedPdfViewerModule } from 'ngx-extended-pdf-viewer';
import { of } from 'rxjs';
import { ViewPdfComponent } from '../../src/app/admin/view-pdf/view-pdf.component';
import { MobilePdfViewerComponent } from '../../src/app/shared/mobile-pdf-viewer.component';
import { GlobalService } from '../../src/app/service/global.service';
import { CustomerModelService } from '../../src/app/service/customer-model.service';

if (location.hostname !== '127.0.0.1') throw Error('Local test only');
@Component({
  selector:'app-root',
  template:`<app-view-pdf *ngIf="!extended"></app-view-pdf>
    <main *ngIf="extended" class="pdf-page">
      <h1>Controllo qualità — PDF sintetico</h1>
      <button (click)="zoom='page-width'">Adatta PDF di prova</button>
      <button (click)="zoom='200%'">Zoom PDF di prova 200%</button>
      <div class="pdf-shell"><ngx-extended-pdf-viewer src="/sample.pdf" [zoom]="zoom" height="100%" [showOpenFileButton]="false"></ngx-extended-pdf-viewer></div>
    </main>`,
  styleUrls:['../../src/app/admin/view-pdf/view-pdf.component.css'],
})
class PdfZoomHarness {
  extended=new URLSearchParams(location.search).get('viewer')==='extended';
  zoom:string|number='page-width';
}
@NgModule({
  declarations:[PdfZoomHarness,ViewPdfComponent,PopupComponentComponent],
  imports:[FormsModule,MatIconModule,BrowserModule,BrowserAnimationsModule,HttpClientModule,MatButtonModule,NgxExtendedPdfViewerModule,MobilePdfViewerComponent],
  providers:[
    {provide:GlobalService,useValue:{url:'/api/',headers:new HttpHeaders(),loadTenantConfig:()=>Promise.resolve({}),getRecordDisplayName:()=> 'Controllo qualità sintetico'}},
    {provide:ActivatedRoute,useValue:{queryParams:of({numeroPreventivo:'test'}),snapshot:{queryParamMap:{get:()=>null}}}},
    {provide:Router,useValue:{navigate:()=>Promise.resolve(true)}},
    {provide:CustomerModelService,useValue:{}},
  ],
  bootstrap:[PdfZoomHarness],
})
class PdfZoomHarnessModule {}
platformBrowserDynamic().bootstrapModule(PdfZoomHarnessModule).catch(console.error);
