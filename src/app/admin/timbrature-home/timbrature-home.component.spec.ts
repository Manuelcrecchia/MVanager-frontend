import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router } from '@angular/router';
import { GlobalService } from '../../service/global.service';
import { TimbratureHomeComponent } from './timbrature-home.component';
describe('TimbratureHomeComponent archive selection', () => {
  let fixture: ComponentFixture<TimbratureHomeComponent>, http: HttpTestingController;
  beforeEach(async () => {
    await TestBed.configureTestingModule({ declarations: [TimbratureHomeComponent], imports: [CommonModule, FormsModule], providers: [provideHttpClient(), provideHttpClientTesting(), { provide: Router, useValue: { navigate() {}, navigateByUrl() {} } }, { provide: GlobalService, useValue: { url: '/api/', token: 'session', hasPermission: () => false } }] }).compileComponents();
    fixture=TestBed.createComponent(TimbratureHomeComponent);http=TestBed.inject(HttpTestingController);fixture.detectChanges();
  });
  afterEach(()=>{fixture.destroy();http.verify();});
  const flush=(archived:boolean,name:string)=>{
    const request=http.expectOne(req=>req.url.includes('/stamping/employees?')&&req.url.endsWith('archived='+archived));
    request.flush({employees:[{id:archived?2:1,nome:name,cognome:'Prova'}]});
    http.expectOne('/api/admin/stamping/reviews?archived='+archived).flush([]);fixture.detectChanges();
  };
  const button=()=>fixture.nativeElement.querySelector('button[aria-pressed]') as HTMLButtonElement;
  it('starts with active employees and switches to archived-only and back through the button',()=>{
    flush(false,'Attivo');expect(fixture.nativeElement.textContent).toContain('Attivo');expect(button().textContent).toContain('Mostra archiviati');
    button().click();fixture.detectChanges();flush(true,'Archiviato');
    expect(fixture.nativeElement.textContent).toContain('Archiviato');expect(fixture.nativeElement.textContent).not.toContain('Attivo');expect(button().textContent).toContain('Mostra attivi');
    button().click();fixture.detectChanges();flush(false,'Attivo');expect(fixture.nativeElement.textContent).not.toContain('Archiviato');
  });
  it('preserves the archive scope on date and realtime refreshes',()=>{
    flush(false,'Attivo');button().click();fixture.detectChanges();flush(true,'Archiviato');
    fixture.componentInstance.changeDate(-1);flush(true,'Archiviato');
    fixture.componentInstance.refreshRealtimeData();flush(true,'Archiviato');
  });
  it('cancels the previous scope request when the user switches before it completes',()=>{
    const previous=http.expectOne(req=>req.url.includes('/stamping/employees?'));
    const previousReviews=http.expectOne('/api/admin/stamping/reviews?archived=false');
    fixture.componentInstance.toggleArchived();expect(previous.cancelled).toBeTrue();expect(previousReviews.cancelled).toBeTrue();flush(true,'Archiviato');
  });
});
