import { AssignDialogComponent } from './assign-dialog.component';
import { TestBed } from '@angular/core/testing';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { MatDialogModule, MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatListModule } from '@angular/material/list';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { GlobalService } from '../../service/global.service';
import { PopupServiceService } from '../../componenti/popup/popup-service.service';

describe('AssignDialogComponent', () => {
  it('should be exported', () => {
    expect(AssignDialogComponent).toBeTruthy();
  });

  it('does not force-confirm an assignment without conflicts', async () => {
    const dialogRef = { close: jasmine.createSpy('close') };
    const component = new AssignDialogComponent(
      { busyDetails: [] },
      dialogRef as any,
      {} as any,
      {} as any,
      {} as any,
    );
    component.selectedEmployees = [10];
    component.employeeDocumentBlocks = { periodic_evaluation: true };

    await component.onSave();

    expect(dialogRef.close).toHaveBeenCalledWith(jasmine.objectContaining({
      employees: [10],
      employeeDocumentBlocks: { periodic_evaluation: true },
      forceConfirmed: false,
    }));
  });
});

describe('AssignDialogComponent document visibility', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [AssignDialogComponent],
      imports: [CommonModule, FormsModule, NoopAnimationsModule, MatDialogModule, MatListModule, MatCheckboxModule, HttpClientTestingModule],
      providers: [
        { provide: MAT_DIALOG_DATA, useValue: { assigned: [10], capisquadra: [10], numeroCliente: 'c1', categories: 'ordinary', selectedDate: '2027-01-20', id: 2, busyDetails: [], employeeDocumentBlocks: { quality_control: true } } },
        { provide: MatDialogRef, useValue: { close: jasmine.createSpy('close') } },
        { provide: GlobalService, useValue: { url: '/api/', hasTenantFeature: () => false } },
        { provide: PopupServiceService, useValue: {} },
      ],
    }).compileComponents();
  });
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  for (const failed of [false, true]) {
    it(failed ? 'hides controls and reports an availability error' : 'renders only the pending document and preserves hidden saved blocks', () => {
      const fixture = TestBed.createComponent(AssignDialogComponent);
      const http = TestBed.inject(HttpTestingController);
      fixture.detectChanges();
      http.expectOne('/api/employees/getAll').flush([{ id: 10, nome: 'Capo', cognome: 'Collaudo' }]);
      http.expectOne('/api/admin/employee-categories/shift-context/c1?date=2027-01-20').flush({});
      const request = http.expectOne(req => req.url === '/api/shifts/employee-document-availability');
      expect(request.request.params.get('date')).toBe('2027-01-20');
      expect(request.request.params.get('categoryKey')).toBe('ordinary');
      if (failed) request.flush({}, { status: 500, statusText: 'Test failure' });
      else request.flush({ work_completion: false, periodic_evaluation: true, quality_control: false });
      fixture.detectChanges();
      const text = fixture.nativeElement.textContent;
      expect(text.includes('Disattiva valutazione periodica')).toBe(!failed);
      expect(text).not.toContain('Disattiva compilazione foglio');
      expect(text).not.toContain('Disattiva controllo qualità');
      expect(text.includes('Impossibile verificare i documenti')).toBe(failed);
      expect(fixture.componentInstance.employeeDocumentBlocks.quality_control).toBeTrue();
    });
  }
});
