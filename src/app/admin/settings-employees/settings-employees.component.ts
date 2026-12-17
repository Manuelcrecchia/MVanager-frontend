import { Component, EventEmitter, Input, OnChanges, OnInit, Output, SimpleChanges } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { GlobalService, TenantEmployeeFieldConfig } from '../../service/global.service';
import { Router } from '@angular/router';
import { downloadFile as saveAs } from '../../shared/file-download';
import { PopupServiceService } from '../../componenti/popup/popup-service.service';

interface Employee {
  id: number;
  nome: string;
  cognome: string;
  email: string;
  cellulare: string;
  oreGiornaliereDefault?: string | number | null;
  warehousePreparationEnabled: boolean;
  warehouseStockInEnabled: boolean;
  warehouseStockOutEnabled: boolean;
  customerWarehouseInventoryEnabled: boolean;
  customerWarehouseLoadEnabled: boolean;
  customerWarehouseUnloadEnabled: boolean;
  active: boolean;
  anonymizedAt?: string | null;
  [key: string]: any;
}

interface EmployeeForm {
  nome: string;
  cognome: string;
  email: string;
  cellulare: string;
  oreGiornaliereDefault?: string | number | null;
  warehousePreparationEnabled: boolean;
  warehouseStockInEnabled: boolean;
  warehouseStockOutEnabled: boolean;
  customerWarehouseInventoryEnabled: boolean;
  customerWarehouseLoadEnabled: boolean;
  customerWarehouseUnloadEnabled: boolean;
  [key: string]: any;
}

interface CandidateNameMatch {
  id: number;
  label: string;
  statusKey?: string | null;
  discarded?: boolean;
  employeeId?: number | null;
}

interface EmployeeCertification {
  id?: number;
  title: string;
  description?: string;
  remindDays?: number | null;
  folder?: string;
}

interface EmployeeCategory {
  id?: number;
  name: string;
  description?: string;
  certifications: EmployeeCertification[];
}

@Component({
  selector: 'app-settings-employees',
  templateUrl: './settings-employees.component.html',
  styleUrls: ['./settings-employees.component.css'],
})
export class SettingsEmployeesComponent implements OnInit, OnChanges {
  readonly sharedEditor = 'settings-employees';
  @Input() embedded = false;
  @Input() focusAction: 'new' | 'edit' | 'categories' = 'new';
  @Input() focusEmployeeId: number | null = null;
  @Output() employeeCreated = new EventEmitter<void>();
  employeesAdd: EmployeeForm = this.emptyEmployeeAdd();
  employeess: Employee[] = [];
  showArchived = false;
  isLoading = false;
  employeeExtraFields: TenantEmployeeFieldConfig[] = [];
  categories: EmployeeCategory[] = [];
  employeeCategoryMap: { [employeeId: number]: number[] } = {};
  categoryDraft: EmployeeCategory = this.emptyCategoryDraft();
  editingCategoryId: number | null = null;
  selectedEmployeeForCategories: Employee | null = null;
  selectedEmployeeCategoryIds: number[] = [];
  employeeSearch = '';
  categorySearch = '';
  candidateNameMatches: CandidateNameMatch[] = [];
  checkingCandidateDuplicates = false;
  private candidateDuplicateTimer: ReturnType<typeof setTimeout> | null = null;
  private candidateDuplicateRequest = 0;

  editingIndex: number | null = null;
  employeeEdit: any = {};
  resettingPassword = false;
  savingEmployeeEdit = false;
  private employeeEditOriginal: any = {};
  private readonly baseEmployeeFieldKeys = new Set([
    'nome',
    'cognome',
    'email',
    'cellulare',
    'oreGiornaliereDefault',
    'warehousePreparationEnabled',
    'warehouseStockInEnabled',
    'warehouseStockOutEnabled',
    'customerWarehouseInventoryEnabled',
    'customerWarehouseLoadEnabled',
    'customerWarehouseUnloadEnabled',
  ].map((key) => key.toLowerCase()));

  constructor(
    private http: HttpClient,
    public globalService: GlobalService,
    private router: Router,
    private appDialog: PopupServiceService,
  ) {}

  readonly realtimeResources = ['employees'];
  refreshRealtimeData(): boolean | void {
    if (this.embedded) return;
    if (this.isLoading || this.editingIndex !== null || this.editingCategoryId !== null ||
        this.selectedEmployeeForCategories || this.savingEmployeeEdit) return false;
    this.fetchEmployees();
    this.fetchCategories();
  }

  ngOnInit() {
    if (this.embedded && this.focusEmployeeId) this.showArchived = true;
    this.loadEmployeeConfig();
    if (!this.embedded || this.focusAction !== 'new') {
      this.fetchEmployees();
      this.fetchCategories();
    }
  }

  ngOnChanges(_changes: SimpleChanges): void {
    this.applyFocusedAction();
  }

  private applyFocusedAction(): void {
    if (!this.embedded || this.focusAction === 'new') return;
    const employee = this.employeess.find((item) => Number(item.id) === Number(this.focusEmployeeId));
    if (!employee) return;
    if (this.focusAction === 'edit') this.startEditEmployee(employee);
    if (this.focusAction === 'categories') this.openEmployeeCategories(employee);
  }

  private emptyEmployeeAdd(): EmployeeForm {
    return {
      nome: '',
      cognome: '',
      email: '',
      cellulare: '',
      oreGiornaliereDefault: null,
      warehousePreparationEnabled: false,
      warehouseStockInEnabled: false,
      warehouseStockOutEnabled: false,
      customerWarehouseInventoryEnabled: false,
      customerWarehouseLoadEnabled: false,
      customerWarehouseUnloadEnabled: false,
    };
  }

  private loadEmployeeConfig(): void {
    this.globalService.loadTenantConfig(false, { showError: false }).then(() => {
      const fields = this.globalService.getTenantEmployeeConfig()?.fields || [];
      this.employeeExtraFields = fields.filter((field) => this.isEditableEmployeeExtraField(field));
      this.hydrateEmployeeExtraDefaults(this.employeesAdd);
    });
  }

  private isEditableEmployeeExtraField(field: TenantEmployeeFieldConfig): boolean {
    const key = String(field.key || '').trim().toLowerCase();
    const dbColumn = String(field.dbColumn || field.key || '').trim().toLowerCase();
    return !!(field.key || field.dbColumn) &&
      field.visible !== false &&
      field.locked !== true &&
      field.system !== true &&
      !this.baseEmployeeFieldKeys.has(key) &&
      !this.baseEmployeeFieldKeys.has(dbColumn);
  }

  getEmployeeFieldKey(field: TenantEmployeeFieldConfig): string {
    return String(field.dbColumn || field.key || '').trim();
  }

  getEmployeeFieldType(field: TenantEmployeeFieldConfig): string {
    const type = String(field.type || 'text').trim().toLowerCase();
    if (type === 'email') return 'email';
    if (type === 'phone') return 'tel';
    if (type === 'number' || type === 'money') return 'number';
    if (type === 'date') return 'date';
    if (type === 'time') return 'time';
    return 'text';
  }

  getEmployeeFieldOptions(field: TenantEmployeeFieldConfig): string[] {
    return String(field.enumValues || '')
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);
  }

  getEmployeeFieldValue(emp: any, field: TenantEmployeeFieldConfig): any {
    const key = this.getEmployeeFieldKey(field);
    return key ? emp?.[key] : '';
  }

  getEmployeeExtraSummary(emp: Employee): Array<{ label: string; value: string }> {
    return this.employeeExtraFields
      .map((field) => {
        const value = this.getEmployeeFieldValue(emp, field);
        if (value === null || value === undefined || value === '') return null;
        const text = String(value);
        return {
          label: String(field.label || field.key || '').trim(),
          value: text,
        };
      })
      .filter((item): item is { label: string; value: string } => !!item);
  }

  private hydrateEmployeeExtraDefaults(target: any): void {
    for (const field of this.employeeExtraFields) {
      const key = this.getEmployeeFieldKey(field);
      if (!key || Object.prototype.hasOwnProperty.call(target, key)) continue;
      if (Object.prototype.hasOwnProperty.call(field, 'defaultValue') && field.defaultValue !== undefined) {
        target[key] = field.defaultValue;
      } else if (String(field.type || '').toLowerCase() === 'boolean') {
        target[key] = false;
      } else {
        target[key] = '';
      }
    }
  }

  private appendEmployeeExtraPayload(body: Record<string, any>, source: any): void {
    for (const field of this.employeeExtraFields) {
      const key = this.getEmployeeFieldKey(field);
      if (!key) continue;
      body[key] = source?.[key];
    }
  }

  private emptyCategoryDraft(): EmployeeCategory {
    return {
      name: '',
      description: '',
      certifications: [
        { title: '', description: '', remindDays: 30, folder: 'Certificazioni categoria' },
      ],
    };
  }

  get employeesInCurrentView(): Employee[] {
    if (this.embedded) return this.employeess;
    return this.employeess.filter((employee) => (employee.active === false) === this.showArchived);
  }

  get filteredEmployees(): Employee[] {
    const employees = this.employeesInCurrentView;
    const query = this.normalizeSearch(this.employeeSearch);
    if (!query) return employees;

    return employees.filter((emp) => {
      const text = this.normalizeSearch([
        emp.nome,
        emp.cognome,
        emp.email,
        emp.cellulare,
        emp.oreGiornaliereDefault,
        ...this.employeeExtraFields.map((field) => this.getEmployeeFieldValue(emp, field)),
        emp.active ? 'attivo' : 'archiviato',
        ...this.getEmployeeCategoryNames(emp),
      ].join(' '));

      return text.includes(query);
    });
  }

  get filteredCategories(): EmployeeCategory[] {
    const query = this.normalizeSearch(this.categorySearch);
    if (!query) return this.categories;

    return this.categories.filter((category) => {
      const text = this.normalizeSearch([
        category.name,
        category.description,
        ...(category.certifications || []).flatMap((cert) => [
          cert.title,
          cert.folder,
          cert.description,
        ]),
      ].join(' '));

      return text.includes(query);
    });
  }

  fetchEmployees() {
    const params = this.showArchived ? '?includeArchived=true' : '';
    this.http
      .get(this.globalService.url + 'employees/getAll' + params, {
        headers: this.globalService.headers,
        responseType: 'text',
      })
      .subscribe({
        next: (response) => {
          this.employeess = JSON.parse(response);
          this.fetchEmployeeCategoryAssignments();
          this.applyFocusedAction();
        },
        error: (error) => {
          console.error('Errore durante il recupero dei dipendenti:', error);
        },
      });
  }

  fetchCategories() {
    this.http
      .get<EmployeeCategory[]>(this.globalService.url + 'admin/employee-categories', {
        headers: this.globalService.headers,
      })
      .subscribe({
        next: (categories) => {
          this.categories = Array.isArray(categories) ? categories : [];
          this.fetchEmployeeCategoryAssignments();
        },
        error: (error) => {
          console.error('Errore caricamento categorie dipendenti:', error);
        },
      });
  }

  fetchEmployeeCategoryAssignments() {
    this.http
      .get<any[]>(this.globalService.url + 'admin/employee-categories/assignments', {
        headers: this.globalService.headers,
      })
      .subscribe({
        next: (rows) => {
          const map: { [employeeId: number]: number[] } = {};
          for (const row of rows || []) {
            const employeeId = Number(row.employeeId);
            const categoryId = Number(row.categoryId);
            if (!employeeId || !categoryId) continue;
            if (!map[employeeId]) map[employeeId] = [];
            map[employeeId].push(categoryId);
          }
          this.employeeCategoryMap = map;
        },
        error: () => {
          this.employeeCategoryMap = {};
        },
      });
  }

  getEmployeeCategoryNames(emp: Employee): string[] {
    const ids = this.employeeCategoryMap[emp.id] || [];
    return ids
      .map((id) => this.categories.find((category) => category.id === id)?.name || '')
      .filter(Boolean);
  }

  addCertificationDraft() {
    this.categoryDraft.certifications.push({
      title: '',
      description: '',
      remindDays: 30,
      folder: this.categoryDraft.name ? `Certificazioni ${this.categoryDraft.name}` : 'Certificazioni categoria',
    });
  }

  removeCertificationDraft(index: number) {
    this.categoryDraft.certifications.splice(index, 1);
    if (!this.categoryDraft.certifications.length) {
      this.addCertificationDraft();
    }
  }

  editCategory(category: EmployeeCategory) {
    this.editingCategoryId = category.id || null;
    this.categoryDraft = {
      id: category.id,
      name: category.name,
      description: category.description || '',
      certifications: (category.certifications || []).length
        ? category.certifications.map((cert) => ({ ...cert }))
        : [{ title: '', description: '', remindDays: 30, folder: `Certificazioni ${category.name}` }],
    };
  }

  resetCategoryDraft() {
    this.editingCategoryId = null;
    this.categoryDraft = this.emptyCategoryDraft();
  }

  saveCategory() {
    if (!this.categoryDraft.name.trim()) {
      alert('Inserisci il nome della categoria');
      return;
    }

    const body = {
      ...this.categoryDraft,
      certifications: this.categoryDraft.certifications.filter((cert) => cert.title.trim()),
    };

    this.http
      .post(this.globalService.url + 'admin/employee-categories/save', body, {
        headers: this.globalService.headers,
      })
      .subscribe({
        next: () => {
          this.resetCategoryDraft();
          this.fetchCategories();
        },
        error: (error) => {
          console.error('Errore salvataggio categoria:', error);
          alert(this.parseServerError(error, 'Errore durante il salvataggio categoria'));
        },
      });
  }

  async deleteCategory(category: EmployeeCategory): Promise<void> {
    if (!category.id) return;
    if (!await this.appDialog.confirm(`Eliminare la categoria "${category.name}"?`)) return;

    this.http
      .post(this.globalService.url + 'admin/employee-categories/delete', { id: category.id }, {
        headers: this.globalService.headers,
      })
      .subscribe({
        next: () => {
          this.fetchCategories();
          if (this.editingCategoryId === category.id) this.resetCategoryDraft();
        },
        error: (error) => {
          console.error('Errore eliminazione categoria:', error);
          alert(this.parseServerError(error, 'Errore durante eliminazione categoria'));
        },
      });
  }

  openEmployeeCategories(emp: Employee) {
    this.selectedEmployeeForCategories = emp;
    this.selectedEmployeeCategoryIds = [];
    this.scrollToCategoryPanel();
    this.http
      .get<number[]>(this.globalService.url + `admin/employee-categories/employee/${emp.id}`, {
        headers: this.globalService.headers,
      })
      .subscribe({
        next: (ids) => {
          this.selectedEmployeeCategoryIds = Array.isArray(ids) ? ids.map(Number) : [];
        },
        error: (error) => {
          console.error('Errore categorie dipendente:', error);
          alert('Errore durante il caricamento categorie dipendente');
        },
      });
  }

  private scrollToCategoryPanel(): void {
    setTimeout(() => {
      document.querySelector('.employee-category-panel')?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
    }, 0);
  }

  toggleEmployeeCategory(categoryId: number | undefined, checked: boolean) {
    if (!categoryId) return;
    if (checked && !this.selectedEmployeeCategoryIds.includes(categoryId)) {
      this.selectedEmployeeCategoryIds.push(categoryId);
    }
    if (!checked) {
      this.selectedEmployeeCategoryIds = this.selectedEmployeeCategoryIds.filter((id) => id !== categoryId);
    }
  }

  saveEmployeeCategories() {
    if (!this.selectedEmployeeForCategories) return;

    this.http
      .post(
        this.globalService.url + `admin/employee-categories/employee/${this.selectedEmployeeForCategories.id}`,
        { categoryIds: this.selectedEmployeeCategoryIds },
        { headers: this.globalService.headers },
      )
      .subscribe({
        next: (res: any) => {
          if (this.selectedEmployeeForCategories) {
            this.employeeCategoryMap[this.selectedEmployeeForCategories.id] = [
              ...this.selectedEmployeeCategoryIds,
            ];
          }
          const created = Number(res?.createdDeadlines || 0);
          alert(
            created > 0
              ? `Categorie salvate. Create ${created} scadenze obbligatorie vuote.`
              : 'Categorie salvate.',
          );
        },
        error: (error) => {
          console.error('Errore salvataggio categorie dipendente:', error);
          alert(this.parseServerError(error, 'Errore durante il salvataggio categorie dipendente'));
        },
      });
  }

  toggleShowArchived() {
    this.showArchived = !this.showArchived;
    this.fetchEmployees();
  }

  startEdit(i: number) {
    if (this.savingEmployeeEdit) return;
    this.editingIndex = i;
    this.employeeEditOriginal = { ...this.employeess[i] };
    this.employeeEdit = { ...this.employeess[i] };
    this.hydrateEmployeeExtraDefaults(this.employeeEdit);
  }

  startEditEmployee(emp: Employee) {
    const index = this.employeess.findIndex((item) => item.id === emp.id);
    if (index === -1) return;
    this.startEdit(index);
  }

  isEditingEmployee(emp: Employee): boolean {
    return (
      this.editingIndex !== null &&
      this.employeess[this.editingIndex]?.id === emp.id
    );
  }

  cancelEdit() {
    if (this.savingEmployeeEdit) return;
    this.editingIndex = null;
    this.employeeEdit = {};
    this.employeeEditOriginal = {};
  }

  async regeneratePassword(): Promise<void> {
    const id = this.employeeEdit.id;
    if (!id || this.resettingPassword) return;
    this.resettingPassword = true;
    try {
      if (!await this.appDialog.confirm('Rigenerare la password e inviarla all’indirizzo email salvato per questo dipendente? Le sessioni attive verranno chiuse.')) return;
      await firstValueFrom(this.http.post(this.globalService.url + 'employees/regeneratePassword', { id }, {
        headers: this.globalService.headers,
      }));
      alert('Nuova password inviata.');
    } catch (error: any) {
      alert(error?.error?.error || 'Rigenerazione password non riuscita.');
    } finally {
      this.resettingPassword = false;
    }
  }

  saveEdit() {
    if (this.editingIndex === null || this.savingEmployeeEdit) return;

    const body: Record<string, any> = {
      id: this.employeeEdit.id,
      nome: this.employeeEdit.nome,
      cognome: this.employeeEdit.cognome,
      email: this.employeeEdit.email,
      cellulare: this.employeeEdit.cellulare,
      oreGiornaliereDefault: this.employeeEdit.oreGiornaliereDefault,
      warehousePreparationEnabled: !!this.employeeEdit.warehousePreparationEnabled,
      warehouseStockInEnabled: !!this.employeeEdit.warehouseStockInEnabled,
      warehouseStockOutEnabled: !!this.employeeEdit.warehouseStockOutEnabled,
      customerWarehouseInventoryEnabled: !!this.employeeEdit.customerWarehouseInventoryEnabled,
      customerWarehouseLoadEnabled: !!this.employeeEdit.customerWarehouseLoadEnabled,
      customerWarehouseUnloadEnabled: !!this.employeeEdit.customerWarehouseUnloadEnabled,
    };
    this.appendEmployeeExtraPayload(body, this.employeeEdit);

    this.savingEmployeeEdit = true;
    this.http
      .post(this.globalService.url + 'employees/edit', body, {
        headers: this.globalService.headers,
        responseType: 'text',
      })
      .subscribe({
        next: () => {
          this.savingEmployeeEdit = false;
          this.cancelEdit();
          if (this.embedded && this.focusAction === 'edit') {
            void this.router.navigate(['/homeAdmin/gestioneemployees']);
            return;
          }
          this.fetchEmployees();
        },
        error: (err) => {
          this.savingEmployeeEdit = false;
          console.error('Errore modifica dipendente:', err);
          this.appDialog.showHttpError(err, 'Errore durante la modifica dipendente');
        },
      });
  }

  scheduleCandidateDuplicateCheck(): void {
    if (this.candidateDuplicateTimer) clearTimeout(this.candidateDuplicateTimer);
    this.candidateDuplicateTimer = setTimeout(() => this.checkCandidateDuplicates(), 400);
  }

  checkCandidateDuplicates(): void {
    const nome = String(this.employeesAdd.nome || '').trim();
    const cognome = String(this.employeesAdd.cognome || '').trim();
    const requestId = ++this.candidateDuplicateRequest;
    if (!nome || !cognome) {
      this.candidateNameMatches = [];
      this.checkingCandidateDuplicates = false;
      return;
    }

    this.checkingCandidateDuplicates = true;
    this.http.post<{ matches: CandidateNameMatch[] }>(
      this.globalService.url + 'employees/candidate-duplicate-check',
      { nome, cognome },
      { headers: this.globalService.headers },
    ).subscribe({
      next: (response) => {
        if (requestId !== this.candidateDuplicateRequest) return;
        this.candidateNameMatches = response.matches || [];
        this.checkingCandidateDuplicates = false;
      },
      error: () => {
        if (requestId !== this.candidateDuplicateRequest) return;
        this.candidateNameMatches = [];
        this.checkingCandidateDuplicates = false;
      },
    });
  }

  openCandidates(): void {
    void this.router.navigate(['/homeAdmin/candidates']);
  }

  addEmployees(forceCandidateDuplicate = false) {
    if (this.isLoading) return;
    const body: Record<string, any> = {
      nome: this.employeesAdd.nome,
      cognome: this.employeesAdd.cognome,
      email: this.employeesAdd.email,
      cellulare: this.employeesAdd.cellulare,
      oreGiornaliereDefault: this.employeesAdd.oreGiornaliereDefault,
      warehousePreparationEnabled: !!this.employeesAdd.warehousePreparationEnabled,
      warehouseStockInEnabled: !!this.employeesAdd.warehouseStockInEnabled,
      warehouseStockOutEnabled: !!this.employeesAdd.warehouseStockOutEnabled,
      customerWarehouseInventoryEnabled: !!this.employeesAdd.customerWarehouseInventoryEnabled,
      customerWarehouseLoadEnabled: !!this.employeesAdd.customerWarehouseLoadEnabled,
      customerWarehouseUnloadEnabled: !!this.employeesAdd.customerWarehouseUnloadEnabled,
      forceCandidateDuplicate,
    };
    this.appendEmployeeExtraPayload(body, this.employeesAdd);

    this.isLoading = true;
    this.http
      .post(this.globalService.url + 'employees/add', body, {
        headers: this.globalService.headers,
        responseType: 'text',
      })
      .subscribe({
        next: () => {
          this.isLoading = false;
          this.employeesAdd = this.emptyEmployeeAdd();
          this.candidateNameMatches = [];
          this.hydrateEmployeeExtraDefaults(this.employeesAdd);
          if (this.embedded) {
            this.employeeCreated.emit();
          } else {
            this.fetchEmployees();
          }
        },
        error: (error) => {
          this.isLoading = false;
          console.error("Errore durante l'aggiunta del dipendente:", error);
          const responseBody = this.parseServerBody(error);
          if (Array.isArray(responseBody?.candidateMatches)) {
            this.candidateNameMatches = responseBody.candidateMatches;
            return;
          }
          this.appDialog.showHttpError(
            error,
            error.status === 409
              ? 'Un dipendente con questa email esiste già'
              : "Errore durante l'aggiunta del dipendente",
          );
        },
      });
  }

  private parseServerBody(error: any): any {
    try {
      return typeof error?.error === 'string' ? JSON.parse(error.error) : error?.error;
    } catch {
      return null;
    }
  }

  private parseServerError(error: any, fallback: string): string {
    return this.parseServerBody(error)?.error || fallback;
  }

  private normalizeSearch(value: unknown): string {
    return String(value || '')
      .normalize('NFD')
      .replace(/\p{Diacritic}/gu, '')
      .toLowerCase()
      .trim();
  }

  async unarchiveEmployee(emp: Employee): Promise<void> {
    if (!await this.appDialog.confirm(`Vuoi riattivare il dipendente "${emp.nome} ${emp.cognome}"?`)) return;

    this.isLoading = true;
    this.http
      .post(this.globalService.url + 'employees/unarchive', { employeeId: emp.id }, {
        headers: this.globalService.headers,
        responseType: 'text',
      })
      .subscribe({
        next: () => {
          this.isLoading = false;
          alert(`Dipendente ${emp.nome} ${emp.cognome} riattivato con successo.`);
          this.fetchEmployees();
        },
        error: (err) => {
          this.isLoading = false;
          console.error('Errore disarchiviazione dipendente:', err);
          try {
            const body = JSON.parse(err.error);
            alert(body.error);
          } catch {
            alert('Errore durante la riattivazione del dipendente');
          }
        },
      });
  }

  async anonymizeEmployee(emp: Employee): Promise<void> {
    if (!await this.appDialog.confirm(
      `Eliminare il fascicolo completo del dipendente "${emp.nome} ${emp.cognome}"? Saranno rimossi dati, documenti, note e storico gestiti, solo se l’intero fascicolo è scaduto e senza sospensioni. L’operazione è irreversibile.`,
    )) return;

    this.isLoading = true;
    this.http.post(this.globalService.url + 'employees/pseudonymize', {
      employeeId: emp.id,
    }, {
      headers: this.globalService.headers,
      responseType: 'text',
    }).subscribe({
      next: () => {
        this.isLoading = false;
        alert(`Dipendente ID ${emp.id} rimosso dagli archivi gestiti.`);
        this.fetchEmployees();
      },
      error: (err) => {
        this.isLoading = false;
        console.error('Errore pseudonimizzazione dipendente:', err);
        this.appDialog.showHttpError(err, 'Errore durante l\'pseudonimizzazione del dipendente.');
      },
    });
  }

  async exportAndArchiveEmployee(emp: any): Promise<void> {
    if (
      !await this.appDialog.confirm(
        `Vuoi esportare e ARCHIVIARE il dipendente "${emp.nome} ${emp.cognome}"?\n\n` +
          `Lo storico (turni, presenze, timbrature) rimarrà nel sistema.`,
      )
    )
      return;

    this.http
      .post(this.globalService.url + 'employees/exportAndDeleteUser', { employeeId: emp.id }, {
        headers: this.globalService.headers,
        responseType: 'blob',
      })
      .subscribe({
        next: (blob) => {
          saveAs(blob, `dipendente_${emp.nome}_${emp.cognome}.zip`);
          alert('Dipendente esportato e archiviato con successo.');
          this.fetchEmployees();
        },
        error: (err) => {
          console.error('Errore:', err);
          alert('Errore durante esportazione/archiviazione dipendente.');
        },
      });
  }

  back() {
    this.router.navigateByUrl('/homeAdmin');
  }
}
