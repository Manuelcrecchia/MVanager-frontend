import { decodeListArray } from '../../shared/mapped-list-value';
import { fillMappedCustomerProvince } from '../../shared/italian-municipalities/mapped-customer-province';
import { buildMappedFieldRows, MappedFieldRow, trackByMappedFieldRow, isLinkedFieldRow } from '../mapped-field-layout';
import { Component, HostListener, ViewChild } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { HttpClient } from '@angular/common/http';
import { Location } from '@angular/common';
import { EMPTY, Observable, catchError, finalize } from 'rxjs';
import { CustomerModelService } from '../../service/customer-model.service';
import { GlobalService } from '../../service/global.service';
import { PopupServiceService } from '../../componenti/popup/popup-service.service';
import { TenantFieldMappingFieldConfig } from '../../service/global.service';
import {
  MappedFieldValidationError,
  mappedFieldKey,
  validateMappedFields,
} from '../mapped-field-validation';

@Component({
  selector: 'app-edit-customer',
  templateUrl: './edit-customer.component.html',
  styleUrl: './edit-customer.component.css',
})
export class EditCustomerComponent {
  readonly sharedEditor = 'edit-customer';
  @ViewChild('registerSettings') registerSettings?: import('../customer-work-register-settings.component').CustomerWorkRegisterSettingsComponent;
  saving = false;
  loadingCustomer = false;
  customerLoadError = '';
  customerSaveError = '';
  private relatedSaveFailed = false;
  private pendingDetailLoads = 0;
  private loadGeneration = 0;
  private requestedCustomerId = '';
  private destroyed = false;
  get customerReady(): boolean { return !this.loadingCustomer && !this.pendingDetailLoads && !this.customerLoadError; }
  private trackLoad<T>(request: Observable<T>): Observable<T> {
    this.pendingDetailLoads++;
    return request.pipe(catchError(() => {
      this.customerLoadError = 'Non è stato possibile caricare tutti i dati del cliente. Riprova il caricamento.';
      return EMPTY;
    }), finalize(() => this.pendingDetailLoads--));
  }
  retryCustomerLoad(): void { if (!this.loadingCustomer && !this.pendingDetailLoads) this.ngOnInit(); }
  ngOnDestroy(): void { this.destroyed = true; this.loadGeneration++; }
  workRegisterConfig:any=undefined;
  sendingCredentials = false;
  credentialsMessage = '';
  private portalCustomerId = '';
  get canManageCustomerAccounts(): boolean {
    return !!this.portalCustomerId && this.portalCustomerId === String(this.customerModelService.numeroCliente) &&
      this.globalService.hasTenantFeature('customerAccounts') && this.globalService.hasPermission('CUSTOMER_ACCOUNTS_MANAGE');
  }
  async regeneratePortalPassword(): Promise<void> {
    if (this.sendingCredentials || !this.canManageCustomerAccounts) return;
    this.sendingCredentials = true;
    this.credentialsMessage = '';
    try {
      await this.http.post(this.globalService.url + 'customers/regeneratePassword', {
        numeroCliente: this.portalCustomerId,
      }, { headers: this.globalService.headers }).toPromise();
      this.credentialsMessage = 'Nuove credenziali inviate all’indirizzo email salvato del cliente. Le sessioni precedenti sono state chiuse.';
    } catch (error: any) {
      this.credentialsMessage = error.error?.error || 'Invio non riuscito. Verifica l’indirizzo email salvato del cliente e riprova.';
    } finally { this.sendingCredentials = false; }
  }
  canConfigureVehicleRequirements = false;
  canConfigureEquipmentRequirements = false;
  canConfigureEmployeeRequirements = false;
  canConfigureCustomerDeadlineCategories = false;
  employeeCategories: any[] = [];
  customerDeadlineCategories: any[] = [];
  selectedCustomerDeadlineCategoryIds: number[] = [];
  vehicleCategories: any[] = [];
  equipmentCategories: any[] = [];
  equipmentTargets: any[] = [];
  employeeTargets: any[] = [];
  vehicleTargets: any[] = [];
  employeeRequirementMode: 'category' | 'specific' = 'category';
  vehicleRequirementMode: 'category' | 'specific' = 'category';
  equipmentRequirementMode: 'category' | 'specific' = 'category';
  selectedEmployeeIds: { [id: number]: boolean } = {};
  selectedVehicleIds: { [id: number]: boolean } = {};
  requirementCounts: { [categoryId: number]: number } = {};
  vehicleRequirementCounts: { [categoryId: number]: number } = {};
  equipmentCategoryRequirementCounts: { [categoryId: number]: number } = {};
  equipmentRequirementCounts: { [targetKey: string]: number } = {};
  employeeCategoriesLoaded = false;
  equipmentTargetsLoaded = false;
  visibleCustomerFields: TenantFieldMappingFieldConfig[] = [];
  customerFieldRows: MappedFieldRow<TenantFieldMappingFieldConfig>[] = [];
  readonly readLinkedRows = (field: TenantFieldMappingFieldConfig) => this.getRepeatableTextRows(field);
  readonly linkedOptions = (field: TenantFieldMappingFieldConfig) => this.globalService.getEnumOptions(field);
  readonly isLinkedRow = (row: MappedFieldRow<TenantFieldMappingFieldConfig>) =>
    isLinkedFieldRow(row, field => field.type === 'list');
  readonly linkedError = (field: TenantFieldMappingFieldConfig) => this.getFieldError(field);
  updateLinkedRows(changes: {field: TenantFieldMappingFieldConfig; values: string[]}[]): void {
    const target = this.customerModelService as unknown as Record<string, any>;
    for (const {field, values} of changes) {
      delete this.validationErrors[mappedFieldKey(field)];
      target[field.dbColumn] = values;
      if (field.key && field.key !== field.dbColumn) target[field.key] = values;
    }
    this.globalService.applyCalculatedFields('customer', target);
    this.syncCustomerFieldRules();
  }
  trackByFieldRow = trackByMappedFieldRow;
  accessWorkFields: TenantFieldMappingFieldConfig[] = [];
  validationErrors: Record<string, string> = {};
  readonly accessWeekDays = [
    { key: 'Lunedi', label: 'Lunedi', normalized: 'lunedi', startKey: 'accessoLunediDa', endKey: 'accessoLunediA' },
    { key: 'Martedi', label: 'Martedi', normalized: 'martedi', startKey: 'accessoMartediDa', endKey: 'accessoMartediA' },
    { key: 'Mercoledi', label: 'Mercoledi', normalized: 'mercoledi', startKey: 'accessoMercolediDa', endKey: 'accessoMercolediA' },
    { key: 'Giovedi', label: 'Giovedi', normalized: 'giovedi', startKey: 'accessoGiovediDa', endKey: 'accessoGiovediA' },
    { key: 'Venerdi', label: 'Venerdi', normalized: 'venerdi', startKey: 'accessoVenerdiDa', endKey: 'accessoVenerdiA' },
    { key: 'Sabato', label: 'Sabato', normalized: 'sabato', startKey: 'accessoSabatoDa', endKey: 'accessoSabatoA' },
    { key: 'Domenica', label: 'Domenica', normalized: 'domenica', startKey: 'accessoDomenicaDa', endKey: 'accessoDomenicaA' },
  ];

  constructor(
    public customerModelService: CustomerModelService,
    private http: HttpClient,
    public globalService: GlobalService,
    private router: Router,
    private route: ActivatedRoute,
    private location: Location,
    private popup: PopupServiceService,
  ) {}

  ngOnInit(): void {
    this.loadingCustomer = true;
    this.customerLoadError = '';
    this.employeeRequirementMode = this.vehicleRequirementMode = this.equipmentRequirementMode = 'category';
    const numeroCliente =
      this.route.snapshot.paramMap.get('numeroCliente') ||
      this.route.snapshot.queryParamMap.get('numeroCliente') ||
      this.customerModelService.numeroCliente || this.requestedCustomerId;
    this.requestedCustomerId = String(numeroCliente || '');
    const generation = ++this.loadGeneration;
    this.globalService.loadTenantConfig(false, { showError: false }).then(() => {
      if (generation !== this.loadGeneration) return;
      const granted = new Set(this.globalService.permissions);
      const canManageCustomers = granted.has('CUSTOMERS_MANAGE');
      this.canConfigureVehicleRequirements = canManageCustomers && this.globalService.isFeatureAvailableInApp('vehicleDeadlines') && granted.has('VEHICLES_VIEW');
      this.canConfigureEquipmentRequirements = canManageCustomers && this.globalService.isFeatureAvailableInApp('equipmentDeadlines') && granted.has('EQUIPMENT_VIEW');
      this.canConfigureEmployeeRequirements = canManageCustomers && this.globalService.isFeatureAvailableInApp('employees') && granted.has('EMPLOYEE_VIEW');
      this.canConfigureCustomerDeadlineCategories = canManageCustomers && this.globalService.isFeatureAvailableInApp('customerDeadlines') && granted.has('CUSTOMER_DEADLINES_VIEW');
      if (this.canConfigureEmployeeRequirements) { this.loadEmployeeCategories(); this.loadEmployeeTargets(); }
      if (this.canConfigureCustomerDeadlineCategories) this.loadCustomerDeadlineCategories();
      if (this.canConfigureVehicleRequirements) { this.loadResourceCategories('vehicle'); this.loadVehicleTargets(); }
      if (this.canConfigureEquipmentRequirements) { this.loadResourceCategories('equipment'); this.loadEquipmentTargets(); }
      this.refreshVisibleCustomerFields();
      if (numeroCliente) {
        this.caricaClienteFromDb(numeroCliente);
      } else {
        this.loadingCustomer = false;
        this.customerLoadError = 'Seleziona il cliente da modificare.';
      }
    }).catch(() => { if (generation === this.loadGeneration) { this.loadingCustomer = false; this.customerLoadError = 'Impossibile caricare la configurazione. Riprova.'; } });
  }

  loadResourceCategories(resourceType: 'vehicle' | 'equipment'): void {
    this.trackLoad(this.http.get<any[]>(this.globalService.url + `admin/resource-categories/${resourceType}`, { headers: this.globalService.headers })).subscribe({
      next: (categories) => { if (resourceType === 'vehicle') this.vehicleCategories = Array.isArray(categories) ? categories : []; else this.equipmentCategories = Array.isArray(categories) ? categories : []; },
      error: () => { if (resourceType === 'vehicle') this.vehicleCategories = []; else this.equipmentCategories = []; },
    });
  }

  loadEmployeeCategories(): void {
    this.trackLoad(this.http
      .get<any[]>(this.globalService.url + 'admin/employee-categories', {
        headers: this.globalService.headers,
      }))
      .subscribe({
        next: (categories) => {
          this.employeeCategories = Array.isArray(categories) ? categories : [];
          this.employeeCategoriesLoaded = true;
        },
        error: () => {
          this.employeeCategories = [];
          this.employeeCategoriesLoaded = true;
        },
      });
  }

  loadCustomerDeadlineCategories(): void {
    this.trackLoad(this.http.get<any[]>(this.globalService.url + 'admin/customer-deadline-categories', { headers: this.globalService.headers })).subscribe({
      next: (categories) => this.customerDeadlineCategories = Array.isArray(categories) ? categories : [],
      error: () => this.customerDeadlineCategories = [],
    });
  }

  loadCustomerDeadlineCategoryAssignments(numeroCliente: string): void {
    this.trackLoad(this.http.get<number[]>(this.globalService.url + `admin/customer-deadline-categories/customer/${encodeURIComponent(numeroCliente)}`, { headers: this.globalService.headers })).subscribe({
      next: (ids) => this.selectedCustomerDeadlineCategoryIds = Array.isArray(ids) ? ids.map(Number) : [],
      error: () => this.selectedCustomerDeadlineCategoryIds = [],
    });
  }

  private saveCustomerDeadlineCategories(numeroCliente: string): Promise<any> {
    if (!this.canConfigureCustomerDeadlineCategories) return Promise.resolve();
    return this.http.post(this.globalService.url + `admin/customer-deadline-categories/customer/${encodeURIComponent(numeroCliente)}`, {
      categoryIds: this.selectedCustomerDeadlineCategoryIds,
    }, { headers: this.globalService.headers }).toPromise();
  }

  toggleCustomerDeadlineCategory(id: number, checked: boolean): void {
    this.selectedCustomerDeadlineCategoryIds = checked
      ? [...new Set([...this.selectedCustomerDeadlineCategoryIds, Number(id)])]
      : this.selectedCustomerDeadlineCategoryIds.filter((value) => value !== Number(id));
  }

  loadEquipmentTargets(): void {
    this.trackLoad(this.http
      .get<any[]>(this.globalService.url + 'equipment/getAll', {
        headers: this.globalService.headers,
      }))
      .subscribe({
        next: (targets) => {
          this.equipmentTargets = Array.isArray(targets) ? targets : [];
          this.equipmentTargetsLoaded = true;
        },
        error: () => {
          this.equipmentTargets = [];
          this.equipmentTargetsLoaded = true;
        },
      });
  }

  loadEmployeeTargets(): void {
    this.trackLoad(this.http.get<any[]>(this.globalService.url + 'employees/getAll', { headers: this.globalService.headers })).subscribe({ next: (rows) => this.employeeTargets = Array.isArray(rows) ? rows : [], error: () => this.employeeTargets = [] });
  }

  loadVehicleTargets(): void {
    this.trackLoad(this.http.get<any[]>(this.globalService.url + 'vehicles/getAll', { headers: this.globalService.headers })).subscribe({ next: (rows) => this.vehicleTargets = Array.isArray(rows) ? rows : [], error: () => this.vehicleTargets = [] });
  }

  loadSpecificRequirements(resourceType: 'employee' | 'vehicle', numeroCliente: string): void {
    this.trackLoad(this.http.get<any[]>(this.globalService.url + `admin/customer-specific-resources/${resourceType}/customer/${numeroCliente}`, { headers: this.globalService.headers })).subscribe({
      next: (rows) => {
        const selection: { [id: number]: boolean } = {};
        for (const row of rows || []) selection[Number(row.resourceId)] = true;
        if (resourceType === 'employee') { this.selectedEmployeeIds = selection; if (Object.keys(selection).length) this.employeeRequirementMode = 'specific'; }
        else { this.selectedVehicleIds = selection; if (Object.keys(selection).length) this.vehicleRequirementMode = 'specific'; }
      },
    });
  }

  private selectedIds(selection: { [id: number]: boolean }): number[] { return Object.keys(selection).map(Number).filter((id) => selection[id]); }

  private saveSpecificRequirements(resourceType: 'employee' | 'vehicle', numeroCliente: string): Promise<any> {
    const resourceIds = resourceType === 'employee' ? this.selectedIds(this.selectedEmployeeIds) : this.selectedIds(this.selectedVehicleIds);
    return this.http.post(this.globalService.url + `admin/customer-specific-resources/${resourceType}/customer/${numeroCliente}`, { resourceIds }, { headers: this.globalService.headers }).toPromise();
  }

  loadStaffRequirements(numeroCliente: string): void {
    this.trackLoad(this.http
      .get<any[]>(this.globalService.url + `admin/employee-categories/customer/${numeroCliente}`, {
        headers: this.globalService.headers,
      }))
      .subscribe({
        next: (rows) => {
          const counts: { [categoryId: number]: number } = {};
          for (const row of rows || []) {
            counts[Number(row.categoryId)] = Number(row.requiredCount) || 0;
          }
          this.requirementCounts = counts;
        },
        error: () => {
          this.requirementCounts = {};
        },
      });
  }

  loadEquipmentRequirements(numeroCliente: string): void {
    this.trackLoad(this.http
      .get<any[]>(this.globalService.url + `equipment/customer/${numeroCliente}`, {
        headers: this.globalService.headers,
      }))
      .subscribe({
        next: (rows) => {
          const counts: { [targetKey: string]: number } = {};
          for (const row of rows || []) {
            const targetKey = String(row.targetKey || '').trim();
          if (targetKey) counts[targetKey] = Number(row.requiredCount) || 0;
          }
          this.equipmentRequirementCounts = counts;
          if (Object.keys(counts).length) this.equipmentRequirementMode = 'specific';
        },
        error: () => {
          this.equipmentRequirementCounts = {};
        },
      });
  }

  loadResourceRequirements(resourceType: 'vehicle' | 'equipment', numeroCliente: string): void {
    this.trackLoad(this.http.get<any[]>(this.globalService.url + `admin/resource-categories/${resourceType}/customer/${numeroCliente}`, { headers: this.globalService.headers })).subscribe({
      next: (rows) => {
        const counts: { [categoryId: number]: number } = {};
        for (const row of rows || []) counts[Number(row.categoryId)] = Number(row.requiredCount) || 0;
        if (resourceType === 'vehicle') this.vehicleRequirementCounts = counts; else this.equipmentCategoryRequirementCounts = counts;
      },
    });
  }

  private buildStaffRequirements(): any[] {
    return this.employeeCategories
      .map((category) => ({
        categoryId: category.id,
        requiredCount: Number(this.requirementCounts[Number(category.id)] || 0),
      }))
      .filter((item) => item.categoryId && item.requiredCount > 0);
  }

  private buildEquipmentRequirements(): any[] {
    return this.equipmentTargets
      .map((target) => ({
        targetKey: String(target.targetKey || '').trim(),
        requiredCount: Number(this.equipmentRequirementCounts[String(target.targetKey || '').trim()] || 0),
      }))
      .filter((item) => item.targetKey && item.requiredCount > 0);
  }

  private buildCategoryRequirements(categories: any[], counts: { [categoryId: number]: number }): any[] {
    return categories.map((category) => ({ categoryId: category.id, requiredCount: Number(counts[Number(category.id)] || 0) })).filter((item) => item.categoryId && item.requiredCount > 0);
  }

  private saveStaffRequirements(numeroCliente: string, done: () => void): void {
    if (!this.canConfigureEmployeeRequirements) { done(); return; }
    const requirements = this.employeeRequirementMode === 'category' ? this.buildStaffRequirements() : [];
    this.http
      .post(
        this.globalService.url + `admin/employee-categories/customer/${numeroCliente}`,
        { requirements },
        { headers: this.globalService.headers },
      )
      .subscribe({
        next: () => this.saveSpecificRequirements('employee', numeroCliente).then(done).catch(() => { this.relatedSaveFailed = true; done(); }),
        error: () => { this.relatedSaveFailed = true; this.saveSpecificRequirements('employee', numeroCliente).then(done).catch(() => { this.relatedSaveFailed = true; done(); }); },
      });
  }

  private saveEquipmentRequirements(numeroCliente: string, done: () => void): void {
    if (!this.canConfigureEquipmentRequirements) { done(); return; }
    const requirements = this.equipmentRequirementMode === 'specific' ? this.buildEquipmentRequirements() : [];
    this.http
      .post(
        this.globalService.url + `equipment/customer/${numeroCliente}`,
        { requirements },
        { headers: this.globalService.headers },
      )
      .subscribe({
        next: () => done(),
        error: () => { this.relatedSaveFailed = true; done(); },
      });
  }

  private async saveResourceRequirements(numeroCliente: string, done: () => void): Promise<void> {
    if (this.canConfigureVehicleRequirements) {
      await this.http.post(this.globalService.url + `admin/resource-categories/vehicle/customer/${numeroCliente}`, { requirements: this.vehicleRequirementMode === 'category' ? this.buildCategoryRequirements(this.vehicleCategories, this.vehicleRequirementCounts) : [] }, { headers: this.globalService.headers }).toPromise().catch(() => { this.relatedSaveFailed = true; });
      await this.saveSpecificRequirements('vehicle', numeroCliente).catch(() => { this.relatedSaveFailed = true; });
    }
    if (this.canConfigureEquipmentRequirements) await this.http.post(this.globalService.url + `admin/resource-categories/equipment/customer/${numeroCliente}`, { requirements: this.equipmentRequirementMode === 'category' ? this.buildCategoryRequirements(this.equipmentCategories, this.equipmentCategoryRequirementCounts) : [] }, { headers: this.globalService.headers }).toPromise().catch(() => { this.relatedSaveFailed = true; });
    done();
  }

  private caricaClienteFromDb(numeroCliente: string): void {
    const generation = ++this.loadGeneration;
    this.loadingCustomer = true;
    this.portalCustomerId = '';
    this.http
      .post(this.globalService.url + 'customers/getCustomer', { numeroCliente }, {
        headers: this.globalService.headers,
      })
      .subscribe({
        next: (res: any) => {
          if (generation !== this.loadGeneration) return;
          this.loadingCustomer = false;
          if (res && res[0]) {
            this.customerModelService.reset();
            Object.assign(this.customerModelService as any, res[0]);
            this.syncCustomerFieldRules();
            const customerId = String(res[0].numeroCliente || numeroCliente);
            this.portalCustomerId = customerId;
            if (this.canConfigureEmployeeRequirements) { this.loadStaffRequirements(customerId); this.loadSpecificRequirements('employee', customerId); }
            if (this.canConfigureEquipmentRequirements) { this.loadEquipmentRequirements(customerId); this.loadResourceRequirements('equipment', customerId); }
            if (this.canConfigureVehicleRequirements) { this.loadResourceRequirements('vehicle', customerId); this.loadSpecificRequirements('vehicle', customerId); }
            if (this.canConfigureCustomerDeadlineCategories) this.loadCustomerDeadlineCategoryAssignments(customerId);
          } else {
            this.customerLoadError = 'Cliente non disponibile. Torna all’elenco o riprova il caricamento.';
          }
        },
        error: (err) => {
          if (generation !== this.loadGeneration) return;
          this.loadingCustomer = false;
          this.customerLoadError = 'Impossibile caricare il cliente. Riprova il caricamento.';
          console.error('Errore caricamento cliente:', err);
        },
      });
  }

  onBillingAddressChoice(): void { this.refreshVisibleCustomerFields(); }

  private readonly editedFields = new Set<string>();

  updateField(field: TenantFieldMappingFieldConfig, value: any): void {
    this.editedFields.add(field.dbColumn);
    if (field.key) this.editedFields.add(field.key);
    const target = this.customerModelService as unknown as Record<string, any>;
    target[field.dbColumn] = value;
    if (field.key && field.key !== field.dbColumn) {
      target[field.key] = value;
    }
    delete this.validationErrors[mappedFieldKey(field)];
    for (const key of fillMappedCustomerProvince(this.globalService, target, field)) delete this.validationErrors[key];
    this.syncCustomerFieldRules();
  }

  onCustomerTypeChange(value: string): void {
    const target = this.customerModelService as unknown as Record<string, any>;
    target['tipoCliente'] = String(value || '').trim();
    this.syncCustomerFieldRules();
  }

  getRepeatableTextRows(field: TenantFieldMappingFieldConfig): string[] {
    const source = this.customerModelService as unknown as Record<string, any>;
    const rawValue = source[field.dbColumn] ?? (field.key ? source[field.key] : undefined);
    if (Array.isArray(rawValue)) {
      return rawValue.map((row) => String(row ?? ''));
    }
    if (typeof rawValue === 'string' && rawValue.trim()) {
      try {
        const parsed = decodeListArray(rawValue);
        if (Array.isArray(parsed)) {
          return parsed.map((row) => String(row ?? ''));
        }
      } catch {}
      return [rawValue];
    }
    return [];
  }

  addTextRow(field: TenantFieldMappingFieldConfig): void {
    this.setRepeatableTextRows(field, [...this.getRepeatableTextRows(field), '']);
  }

  removeTextRow(field: TenantFieldMappingFieldConfig, index: number): void {
    this.setRepeatableTextRows(
      field,
      this.getRepeatableTextRows(field).filter((_, rowIndex) => rowIndex !== index),
    );
  }

  updateTextRow(field: TenantFieldMappingFieldConfig, index: number, value: string): void {
    const rows = this.getRepeatableTextRows(field).map((row, rowIndex) => (
      rowIndex === index ? value : row
    ));
    this.setRepeatableTextRows(field, rows);
  }

  trackByTextRowIndex(index: number): number {
    return index;
  }

  private setRepeatableTextRows(field: TenantFieldMappingFieldConfig, rows: string[]): void {
    const target = this.customerModelService as unknown as Record<string, any>;
    target[field.dbColumn] = rows;
    if (field.key && field.key !== field.dbColumn) {
      target[field.key] = rows;
    }
    delete this.validationErrors[mappedFieldKey(field)];
    this.syncCustomerFieldRules();
  }

  private syncCustomerFieldRules(): void {
    const target = this.customerModelService as unknown as Record<string, any>;
    this.globalService.clearHiddenFieldValues('customer', target);
    this.globalService.applyFieldDefaults('customer', target, this.editedFields);
    this.globalService.applyCalculatedFields('customer', target);
    this.refreshVisibleCustomerFields();
  }

  private refreshVisibleCustomerFields(): void {
    const fields = this.globalService.getVisibleFieldMappingFields(
      'customer',
      this.customerModelService as unknown as Record<string, any>,
    );
    this.accessWorkFields = fields.filter((field) => this.isAccessWorkField(field));
    this.visibleCustomerFields = fields.filter((field) => !this.isAccessWorkField(field));
    this.customerFieldRows = buildMappedFieldRows(this.visibleCustomerFields);
  }

  trackByCustomerField(index: number, field: TenantFieldMappingFieldConfig): string {
    return String(field?.dbColumn || field?.key || index);
  }

  getFieldError(field: TenantFieldMappingFieldConfig): string {
    return this.validationErrors[mappedFieldKey(field)] || '';
  }

  hasAccessWorkFields(): boolean {
    return true;
  }

  getAccessFieldByRole(role: string): TenantFieldMappingFieldConfig | null {
    const fallbackKeys: Record<string, string> = {
      customerAccessDays: 'giorniAccesso',
      customerAccessStart: 'orarioAccessoDa',
      customerAccessEnd: 'orarioAccessoA',
      customerWorkDurationMinutes: 'durataLavoroMinuti',
      customerAccessNotes: 'noteAccesso',
    };
    return this.accessWorkFields.find((field) => String(field.displayRole || '').trim() === role) ||
      this.getTechnicalAccessField(fallbackKeys[role] || '', role);
  }

  getAccessFieldByKey(key: string): TenantFieldMappingFieldConfig | null {
    const normalizedKey = this.normalizeAccessLookup(key);
    return this.accessWorkFields.find((field) =>
      [field.key, field.dbColumn].some((value) => this.normalizeAccessLookup(value) === normalizedKey),
    ) || this.getTechnicalAccessField(key);
  }

  private getTechnicalAccessField(key: string, displayRole = ''): TenantFieldMappingFieldConfig | null {
    const allowed = new Set([
      'giorniAccesso', 'orarioAccessoDa', 'orarioAccessoA', 'durataLavoroMinuti', 'noteAccesso',
      ...this.accessWeekDays.flatMap((day) => [day.startKey, day.endKey]),
    ]);
    return allowed.has(key)
      ? { key, dbColumn: key, label: key, displayRole, type: key === 'giorniAccesso' ? 'list' : 'time' }
      : null;
  }

  private getTechnicalAccessPayload(): Record<string, any> {
    const source = this.customerModelService as unknown as Record<string, any>;
    const keys = [
      'giorniAccesso', 'orarioAccessoDa', 'orarioAccessoA', 'durataLavoroMinuti', 'noteAccesso',
      ...this.accessWeekDays.flatMap((day) => [day.startKey, day.endKey]),
    ];
    return Object.fromEntries(keys.map((key) => [key, source[key] ?? '']));
  }

  getAccessFieldValue(field: TenantFieldMappingFieldConfig | null): any {
    if (!field) return '';
    const source = this.customerModelService as unknown as Record<string, any>;
    return source[field.dbColumn] ?? (field.key ? source[field.key] : '') ?? '';
  }

  updateAccessField(field: TenantFieldMappingFieldConfig | null, value: any): void {
    if (!field) return;
    this.updateField(field, value);
  }

  getAccessDurationHours(field: TenantFieldMappingFieldConfig | null): number | string {
    const rawValue = this.getAccessFieldValue(field);
    if (rawValue === null || rawValue === undefined || rawValue === '') return '';
    const timeMatch = /^(\d{1,2}):(\d{2})$/.exec(String(rawValue).trim());
    if (timeMatch) {
      return Math.round((Number(timeMatch[1]) + Number(timeMatch[2]) / 60) * 100) / 100;
    }
    const minutes = Number(String(rawValue).replace(',', '.'));
    if (!Number.isFinite(minutes) || minutes <= 0) return '';
    return minutes <= 24 ? minutes : Math.round((minutes / 60) * 100) / 100;
  }

  updateAccessDurationHours(field: TenantFieldMappingFieldConfig | null, value: any): void {
    if (!field) return;
    const hours = Number(String(value || '').replace(',', '.'));
    this.updateAccessField(field, Number.isFinite(hours) && hours > 0 ? Math.round(hours * 60) : '');
  }

  updateAccessFieldByKey(key: string, value: any): void {
    const field = this.getAccessFieldByKey(key);
    this.updateAccessField(field, value);
    const day = this.accessWeekDays.find((item) => item.startKey === key || item.endKey === key);
    if (day && String(value || '').trim()) {
      this.setAccessDaySelected(day, true);
    }
  }

  getAccessFieldValueByKey(key: string): any {
    return this.getAccessFieldValue(this.getAccessFieldByKey(key));
  }

  isAccessDayEnabled(day: { normalized: string; startKey: string; endKey: string }): boolean {
    return this.getSelectedAccessDays().includes(day.normalized) ||
      !!String(this.getAccessFieldValueByKey(day.startKey) || '').trim() ||
      !!String(this.getAccessFieldValueByKey(day.endKey) || '').trim();
  }

  setAccessDayEnabled(day: { key: string; normalized: string; startKey: string; endKey: string }, enabled: boolean): void {
    this.setAccessDaySelected(day, enabled);
    if (!enabled) {
      this.updateAccessField(this.getAccessFieldByKey(day.startKey), '');
      this.updateAccessField(this.getAccessFieldByKey(day.endKey), '');
    }
  }

  trackByAccessDay(index: number, day: { key: string }): string {
    return day.key || String(index);
  }

  editCustomer(): void {
    if (this.saving || !this.customerReady) return;
    this.customerSaveError = '';
    this.relatedSaveFailed = false;
    const source = this.customerModelService as unknown as Record<string, any>;
    this.validationErrors = {};
    if (!this.validateAccessHours()) return;
    const missingFields = this.globalService.getMissingRequiredFields('customer', source);
    if (missingFields.length) {
      this.popup.show(
        `Compila i campi obbligatori: ${missingFields.join(', ')}`,
        'Campi obbligatori',
      );
      return;
    }

    const formatErrors = validateMappedFields([...this.visibleCustomerFields, ...this.accessWorkFields], source);
    if (formatErrors.length) {
      this.showValidationErrors(formatErrors);
      return;
    }

    const body = this.globalService.applyFieldMappingToPayload(
      'customer',
      {
        numeroCliente: String(source['numeroCliente'] || '').trim(),
        codiceOperatore: source['codiceOperatore'] || this.globalService.userCode,
        tipoCliente: source['tipoCliente'] || '',
        key: source['key'] === true,
        ...this.getTechnicalAccessPayload(),
        data: source['data'] || '',
      },
      source,
    );
    if (this.workRegisterConfig !== undefined) (body as Record<string, any>)['workRegisterConfig'] = this.workRegisterConfig;

    this.saving = true;
    this.http
      .post(this.globalService.url + 'customers/edit', body, {
        headers: this.globalService.headers,
        responseType: 'text',
      })
      .subscribe({
        next: () => {
          const numeroCliente = String(body.numeroCliente || '').trim();
          this.saveStaffRequirements(numeroCliente, () => {
            this.saveResourceRequirements(numeroCliente, () => this.saveEquipmentRequirements(numeroCliente, () => {
              this.saveCustomerDeadlineCategories(numeroCliente).catch(() => { this.relatedSaveFailed = true; }).then(() => {
                this.saving = false;
                if (this.destroyed) return;
                if (this.relatedSaveFailed) {
                  this.customerSaveError = 'I dati del cliente sono stati aggiornati, ma alcune impostazioni collegate non sono state salvate. Le modifiche sono ancora nel modulo: riprova il salvataggio.';
                  return;
                }
                this.customerModelService.reset(); this.router.navigateByUrl('/homeAdmin/listCustomer');
              });
            }));
          });
        },
        error: (err) => {
          this.saving = false;
          if (this.destroyed) return;
          this.popup.showHttpError(err, this.parseServerError(err));
        },
      });
  }

  back(): void {
    this.customerModelService.reset();
    this.router.navigateByUrl('/homeAdmin/listCustomer');
  }

  private parseServerError(err: any): string {
    try {
      const body = typeof err.error === 'string' ? JSON.parse(err.error) : err.error;
      if (body?.error) return body.error;
    } catch {}
    if (err.status === 0) return 'Impossibile connettersi al server';
    return 'Errore durante il salvataggio. Riprova.';
  }

  private validateAccessHours(): boolean {
    if (!this.globalService.hasTenantFeature('customerAccessRules')) return true;
    if (this.customerModelService.key) return true;
    if (!this.hasAccessWorkFields()) {
      this.popup.showError('Configura i campi “Accesso lavori” in MVControl prima di salvare un cliente senza chiavi.');
      return false;
    }
    const enabledDays = this.accessWeekDays.filter((day) => this.isAccessDayEnabled(day));
    if (!enabledDays.length) {
      const hasPartialHours = [
        this.getAccessFieldValue(this.getAccessFieldByRole('customerAccessStart')),
        this.getAccessFieldValue(this.getAccessFieldByRole('customerAccessEnd')),
        ...this.accessWeekDays.flatMap((day) => [
          this.getAccessFieldValueByKey(day.startKey),
          this.getAccessFieldValueByKey(day.endKey),
        ]),
      ].some((value) => String(value || '').trim());
      if (!hasPartialHours) return true;
      this.popup.show('Inserisci almeno un giorno e un orario di apertura.', 'Orari cliente', 'warning');
      return false;
    }
    const incomplete = enabledDays.find((day) =>
      !String(this.getAccessFieldValueByKey(day.startKey) || '').trim() ||
      !String(this.getAccessFieldValueByKey(day.endKey) || '').trim(),
    );
    if (incomplete) {
      this.popup.show(`Completa l'orario di ${incomplete.label}.`, 'Orari cliente', 'warning');
      return false;
    }
    return true;
  }

  private showValidationErrors(errors: MappedFieldValidationError[]): void {
    this.validationErrors = errors.reduce<Record<string, string>>((acc, error) => {
      acc[error.fieldKey] = error.message;
      return acc;
    }, {});
    this.popup.show(
      errors.map((error) => `${error.label}: ${error.message}`).join('\n'),
      'Correggi i campi',
      'warning',
    );
  }

  private isAccessWorkField(field: TenantFieldMappingFieldConfig): boolean {
    const role = String(field.displayRole || '').trim();
    const section = this.normalizeAccessLookup(field.section);
    const key = this.normalizeAccessLookup(field.key || field.dbColumn);
    const accessRoles = new Set([
      'customerAccessDays',
      'customerAccessStart',
      'customerAccessEnd',
      'customerWorkDurationMinutes',
      'customerAccessNotes',
    ]);
    return accessRoles.has(role) ||
      section === 'accessolavori' ||
      key === 'giorniaccesso' ||
      key === 'orarioaccessoda' ||
      key === 'orarioaccessoa' ||
      key === 'duratalavorominuti' ||
      key === 'noteaccesso' ||
      /^accesso(lunedi|martedi|mercoledi|giovedi|venerdi|sabato|domenica)(da|a)$/.test(key);
  }

  private getSelectedAccessDays(): string[] {
    const field = this.getAccessFieldByRole('customerAccessDays') || this.getAccessFieldByKey('giorniAccesso');
    const rawValue = this.getAccessFieldValue(field);
    let values: any[] = [];
    if (Array.isArray(rawValue)) {
      values = rawValue;
    } else if (typeof rawValue === 'string' && rawValue.trim()) {
      try {
        const parsed = JSON.parse(rawValue);
        values = Array.isArray(parsed) ? parsed : rawValue.split(/[;,|]/);
      } catch {
        values = rawValue.split(/[;,|]/);
      }
    }
    return values.map((value) => this.normalizeWeekdayName(value)).filter(Boolean);
  }

  private setAccessDaySelected(day: { key: string; normalized: string }, enabled: boolean): void {
    const field = this.getAccessFieldByRole('customerAccessDays') || this.getAccessFieldByKey('giorniAccesso');
    if (!field) return;
    const selected = new Set(this.getSelectedAccessDays());
    if (enabled) {
      selected.add(day.normalized);
    } else {
      selected.delete(day.normalized);
    }
    const values = this.accessWeekDays
      .filter((item) => selected.has(item.normalized))
      .map((item) => item.key);
    this.setRepeatableTextRows(field, values);
  }

  private normalizeWeekdayName(value: any): string {
    const normalized = this.normalizeAccessLookup(value);
    const aliases: Record<string, string> = {
      lun: 'lunedi',
      lunedi: 'lunedi',
      monday: 'lunedi',
      mon: 'lunedi',
      mar: 'martedi',
      martedi: 'martedi',
      tuesday: 'martedi',
      tue: 'martedi',
      mer: 'mercoledi',
      mercoledi: 'mercoledi',
      wednesday: 'mercoledi',
      wed: 'mercoledi',
      gio: 'giovedi',
      giovedi: 'giovedi',
      thursday: 'giovedi',
      thu: 'giovedi',
      ven: 'venerdi',
      venerdi: 'venerdi',
      friday: 'venerdi',
      fri: 'venerdi',
      sab: 'sabato',
      sabato: 'sabato',
      saturday: 'sabato',
      sat: 'sabato',
      dom: 'domenica',
      domenica: 'domenica',
      sunday: 'domenica',
      sun: 'domenica',
    };
    return aliases[normalized] || '';
  }

  private normalizeAccessLookup(value: any): string {
    return String(value || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');
  }

  @HostListener('window:popstate', ['$event'])
  onBrowserBackBtnClose(event: Event): void {
    event.preventDefault();
    this.customerModelService.reset();
    this.location.replaceState('/homeAdmin/listCustomer');
    this.router.navigateByUrl('/homeAdmin/listCustomer');
  }
}
