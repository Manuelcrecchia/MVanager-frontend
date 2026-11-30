import { Component, OnInit } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { GlobalService } from '../../service/global.service';

@Component({
  selector: 'app-timbrature-home',
  templateUrl: './timbrature-home.component.html',
  styleUrls: ['./timbrature-home.component.css'],
})
export class TimbratureHomeComponent implements OnInit {

  readonly realtimeResources = ["stamping","employees","attendance"];
  refreshRealtimeData(): void | boolean | Promise<void | boolean> {
    this.loadEmployees(true);
  }
  employees: any[] = [];
  selectedDate: string = '';
  loading: boolean = false;
  stampingConfig: any = {
    mode: 'customer_tag',
    warehouseLabel: 'Magazzino',
    warehouseLocations: [{ tagId: 'MAGAZZINO', locationId: '__warehouse__', label: 'Magazzino' }],
  };
  employeeSearch = '';

  constructor(
    private http: HttpClient,
    private router: Router,
    public global: GlobalService,
  ) {}

  ngOnInit(): void {
    const today = new Date();
    this.selectedDate = today.toISOString().split('T')[0];
    this.loadEmployees();
  }

  get filteredEmployees(): any[] {
    const query = this.normalizeSearch(this.employeeSearch);
    if (!query) return this.employees;

    return this.employees.filter((emp) => {
      const text = this.normalizeSearch([
        emp?.nome,
        emp?.cognome,
        emp?.email,
        emp?.cellulare,
        emp?.hasError ? 'errori errore anomalie' : 'ok corretto',
        emp?.errorsCount,
      ].join(' '));

      return text.includes(query);
    });
  }

  // 🔹 Carica dipendenti e controlla errori
loadEmployees(silent = false): void {
    if (!silent) this.loading = true;
    this.http
      .get<any>(
        `${this.global.url}admin/stamping/employees?date=${this.selectedDate}`
      )
      .subscribe({
        next: (res) => {
          this.employees = res.employees || [];
          if (!silent) this.applyStampingConfig(res.stampingConfig || this.stampingConfig);
          this.loading = false;
        },
        error: (err) => {
          console.error('Errore caricamento dipendenti:', err);
          this.loading = false;
          alert('Errore durante il caricamento delle timbrature');
        },
      });
  }

  // 🔹 Naviga nel dettaglio giornaliero
  openDetail(emp: any): void {
    this.router.navigate(['/homeAdmin/timbratureDettaglio', emp.id, this.selectedDate]);
  }

  // 🔹 Cambia giorno
  changeDate(delta: number): void {
    const current = new Date(this.selectedDate);
    current.setDate(current.getDate() + delta);
    this.selectedDate = current.toISOString().split('T')[0];
    this.loadEmployees();
  }

  back(): void {
    this.router.navigateByUrl('/homeAdmin');
  }

  isWarehouseMode(): boolean {
    return this.stampingConfig?.mode === 'warehouse';
  }

  getWarehouseModeLabel(): string {
    const locations = Array.isArray(this.stampingConfig?.warehouseLocations)
      ? this.stampingConfig.warehouseLocations
      : [];
    const validLocations = locations.filter((location: any) =>
      String(location?.locationId || location?.tagId || location?.label || '').trim()
    );

    if (validLocations.length > 1) {
      return `${validLocations.length} sedi aziendali`;
    }

    return (
      validLocations[0]?.label ||
      this.stampingConfig?.warehouseLabel ||
      'Magazzino'
    );
  }

  private normalizeSearch(value: unknown): string {
    return String(value || '')
      .normalize('NFD')
      .replace(/\p{Diacritic}/gu, '')
      .toLowerCase()
      .trim();
  }

  private applyStampingConfig(config: any): void { this.stampingConfig = config || this.stampingConfig; }
}
