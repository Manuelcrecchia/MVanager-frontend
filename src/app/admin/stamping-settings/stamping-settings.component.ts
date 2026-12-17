import { Component, OnInit, OnDestroy } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Subscription } from 'rxjs';
import { Router } from '@angular/router';
import { GlobalService } from '../../service/global.service';
interface StandaloneTag extends WarehouseStampingLocation { active: boolean; }
interface CustomerTagRow { id: string; number: string; tagCode: string; name: string; active: boolean; locationPolicy: string; saving?: boolean; message?: string; error?: string; }
interface WarehouseStampingLocation { tagId: string; locationId: string; label: string; latitude?: number | null; longitude?: number | null; locationPolicy?: string; }
@Component({ selector: 'app-stamping-settings', templateUrl: './stamping-settings.component.html', styleUrls: ['./stamping-settings.component.css'], standalone: false })
export class StampingSettingsComponent implements OnInit, OnDestroy {
  readonly sharedEditor = 'stamping-settings';
  stampingConfig: any = {};
  stampingSettingsForm: { locationRequired: boolean; locationRadiusMeters: number; standaloneTags: StandaloneTag[]; warehouseLocations: WarehouseStampingLocation[]; customerTagPolicies: Array<{ tagId: string; locationPolicy: string }>; allowCustomerTagFallback: boolean; compareWithShifts: boolean; splitWarehouseStampings: boolean } = { locationRequired: true, locationRadiusMeters: 500, warehouseLocations: [], standaloneTags: [], customerTagPolicies: [], allowCustomerTagFallback: false, compareWithShifts: true, splitWarehouseStampings: false };
  customers: CustomerTagRow[] = []; customerTotal = 0; customerOffset = 0; readonly customerLimit = 50;
  customerSearch = ''; customersLoading = false; customerError = '';
  private customerLoad?: Subscription; private searchTimer?: ReturnType<typeof setTimeout>; private destroyed = false;
  private subscriptions = new Subscription();
  ngOnDestroy(): void { this.destroyed = true; clearTimeout(this.searchTimer); this.customerLoad?.unsubscribe(); this.subscriptions.unsubscribe(); }
  showsCustomers(): boolean { return !this.isWarehouseMode() || this.stampingSettingsForm.allowCustomerTagFallback; }
  canViewCustomers(): boolean { return this.global.hasPermission('CUSTOMERS_VIEW') && this.global.hasTenantFeature('customers'); }
  loadCustomers(offset = 0): void {
    if (!this.showsCustomers() || !this.canViewCustomers()) return;
    this.customerLoad?.unsubscribe(); this.customerOffset = offset; this.customersLoading = true; this.customerError = '';
    this.customerLoad = this.http.get<{customers: CustomerTagRow[];total:number}>(this.global.url + 'admin/settings/stamping/customers', { params: { q: this.customerSearch, offset, limit: this.customerLimit } }).subscribe({
      next: result => { this.customers = result.customers; this.policies = new Map(this.customers.map(row => [row.id, row.locationPolicy])); this.customerTotal = result.total; this.customersLoading = false; },
      error: error => { this.customersLoading = false; this.customerError = error?.error?.error || 'Impossibile caricare i clienti. Riprova.'; },
    });
  }
  searchCustomers(): void { clearTimeout(this.searchTimer); this.searchTimer = setTimeout(() => this.loadCustomers(), 250); }
  saveCustomerPolicy(row: CustomerTagRow): void {
    if (row.saving || this.destroyed) return;
    row.saving = true; row.message = ''; row.error = '';
    this.subscriptions.add(this.http.post<any>(this.global.url + 'admin/settings/stamping/customers/' + encodeURIComponent(row.id), { locationPolicy: row.locationPolicy }).subscribe({
      next: result => { row.saving = false; row.locationPolicy = result.locationPolicy; this.policies.set(row.id, row.locationPolicy); row.message = 'Salvato'; },
      error: error => { row.saving = false; row.error = error?.error?.error || 'Regola non salvata. Riprova.'; },
    }));
  }
  addStandaloneTag(): void {
    this.stampingSettingsForm.standaloneTags.push({ tagId: '', locationId: '', label: '', active: true, locationPolicy: 'inherit', latitude: null, longitude: null });
  }
  discardNewTag(index: number): void { if (!this.stampingSettingsForm.standaloneTags[index].locationId) this.stampingSettingsForm.standaloneTags.splice(index, 1); }
  loading = true; settingsSaving = false; settingsMessage = ''; settingsError = '';
  constructor(private http: HttpClient, private router: Router, public global: GlobalService) {}
  readonly realtimeResources = ['settings', 'customers'];
  private savedForm = '';
  private policies = new Map<string, string>();
  refreshRealtimeData(resources?: ReadonlySet<string>): boolean | void {
    if (this.loading || this.settingsSaving || this.customersLoading ||
        this.customers.some(row => row.saving || this.policies.get(row.id) !== row.locationPolicy)) return false;
    if (resources?.size === 1 && resources.has('customers')) this.loadCustomers(this.customerOffset);
    else {
      if (this.savedForm !== JSON.stringify(this.stampingSettingsForm)) return false;
      this.load();
    }
  }
  ngOnInit(): void { this.load(); }
  load(): void {
    if (this.settingsSaving) return;
    this.loading = true; this.settingsError = '';
    this.http.get<any>(this.global.url + 'admin/settings/stamping').subscribe({
      next: config => { this.applyStampingConfig(config); this.loading = false; this.loadCustomers(this.customerOffset); },
      error: err => { this.settingsError = err?.error?.error || 'Impossibile caricare le impostazioni. Riprova.'; this.loading = false; },
    });
  }
  back(): void { this.router.navigateByUrl('/homeAdmin'); }
  effectiveGps(policy?: string): boolean { return policy === 'required' || (policy !== 'disabled' && this.stampingSettingsForm.locationRequired); }
  addCustomerPolicy(): void { this.stampingSettingsForm.customerTagPolicies.push({ tagId: '', locationPolicy: 'disabled' }); }
  removeCustomerPolicy(index: number): void { this.stampingSettingsForm.customerTagPolicies.splice(index, 1); }
  isWarehouseMode(): boolean {
    return this.stampingConfig?.mode === 'warehouse';
  }

  canManageStampingSettings(): boolean {
    return this.global.hasPermission('STAMPING_WAREHOUSES_MANAGE');
  }

  addWarehouseLocation(): void {
    this.stampingSettingsForm.warehouseLocations.push({
      tagId: '',
      locationId: `__warehouse_${this.stampingSettingsForm.warehouseLocations.length + 1}__`,
      label: '',
      locationPolicy: 'inherit',
      latitude: null,
      longitude: null,
    });
  }

  removeWarehouseLocation(index: number): void {
    if (this.stampingSettingsForm.warehouseLocations.length <= 1) return;
    this.stampingSettingsForm.warehouseLocations =
      this.stampingSettingsForm.warehouseLocations.filter((_, i) => i !== index);
  }

  saveStampingSettings(): void {
    if (this.loading || this.settingsSaving) return;
    this.settingsMessage = '';
    this.settingsError = '';

    const warehouseLocations = this.stampingSettingsForm.warehouseLocations
      .map((location) => ({
        tagId: String(location.tagId || '').trim(),
        locationId: String(location.locationId || '').trim(),
        label: String(location.label || '').trim(),
        locationPolicy: location.locationPolicy || 'inherit',
        latitude: location.latitude,
        longitude: location.longitude,
      }))
      .filter((location) => location.tagId || location.locationId || location.label);

    if (!warehouseLocations.length) {
      this.settingsError = 'Inserisci almeno una sede.';
      return;
    }

    const missing = warehouseLocations.find((location) =>
      !location.tagId || !location.locationId || !location.label
    );
    if (missing) {
      this.settingsError = 'Ogni sede deve avere tag NFC, ID interno ed etichetta.';
      return;
    }

    const duplicatedTag = this.hasDuplicate(warehouseLocations.map((location) => location.tagId));
    if (duplicatedTag) {
      this.settingsError = 'Ci sono tag NFC duplicati.';
      return;
    }

    const duplicatedLocation = this.hasDuplicate(warehouseLocations.map((location) => location.locationId));
    if (duplicatedLocation) {
      this.settingsError = 'Ci sono ID sede interni duplicati.';
      return;
    }

    for (const tag of this.stampingSettingsForm.standaloneTags) {
      if (!tag.label.trim()) { this.settingsError = 'Inserisci un nome per ogni tag indipendente. Il codice NFC sarà assegnato al salvataggio.'; return; }
    }
    this.settingsSaving = true;
    this.http
      .post<any>(`${this.global.url}admin/settings/stamping`, {
        standaloneTags: this.stampingSettingsForm.standaloneTags.map(row => ({ ...row })),
        locationRequired: this.stampingSettingsForm.locationRequired,
        customerTagPolicies: this.stampingSettingsForm.customerTagPolicies,
        locationRadiusMeters: this.stampingSettingsForm.locationRadiusMeters,
        warehouseLocations,
        allowCustomerTagFallback: this.stampingSettingsForm.allowCustomerTagFallback,
        compareWithShifts: this.stampingSettingsForm.compareWithShifts,
        splitWarehouseStampings: this.stampingSettingsForm.splitWarehouseStampings,
      })
      .subscribe({
        next: (res) => {
          this.settingsSaving = false;
          this.settingsMessage = res?.message || 'Impostazioni timbrature salvate.';
          if (res?.stampingConfig) {
            this.applyStampingConfig(res.stampingConfig);
          }

        },
        error: (err) => {
          this.settingsSaving = false;
          this.settingsError = err?.error?.error || 'Errore durante il salvataggio.';
        },
      });
  }

  private applyStampingConfig(config: any): void {
    this.stampingConfig = config || this.stampingConfig;
    const locations = Array.isArray(this.stampingConfig?.warehouseLocations)
      ? this.stampingConfig.warehouseLocations
      : [];
    const fallback = {
      tagId: this.stampingConfig?.warehouseTagId || 'MAGAZZINO',
      locationId: this.stampingConfig?.warehouseLocationId || '__warehouse__',
      label: this.stampingConfig?.warehouseLabel || 'Magazzino',
      latitude: null as number | null,
      longitude: null as number | null,
    };
    const warehouseLocations = locations
      .map((location: any) => ({
        tagId: String(location?.tagId || '').trim(),
        locationId: String(location?.locationId || '').trim(),
        label: String(location?.label || '').trim(),
        locationPolicy: location.locationPolicy || 'inherit',
        latitude: location.latitude ?? null,
        longitude: location.longitude ?? null,
      }))
      .filter((location: WarehouseStampingLocation) =>
        location.tagId || location.locationId || location.label
      );

    this.stampingSettingsForm = {
      standaloneTags: (this.stampingConfig.standaloneTags || []).map((row: StandaloneTag) => ({ ...row })),
      locationRequired: this.stampingConfig.locationRequired !== false,
      customerTagPolicies: (this.stampingConfig.customerTagPolicies || []).map((row: any) => ({ ...row })),
      locationRadiusMeters: this.stampingConfig.locationRadiusMeters || 500,
      warehouseLocations: warehouseLocations.length ? warehouseLocations : [fallback],
      allowCustomerTagFallback: this.stampingConfig?.allowCustomerTagFallback === true,
      compareWithShifts: this.stampingConfig?.compareWithShifts !== false,
      splitWarehouseStampings: this.stampingConfig?.splitWarehouseStampings === true,
    };
    this.savedForm = JSON.stringify(this.stampingSettingsForm);
  }

  private hasDuplicate(values: string[]): boolean {
    const seen = new Set<string>();
    for (const value of values) {
      const key = String(value || '').trim().toLowerCase();
      if (!key) continue;
      if (seen.has(key)) return true;
      seen.add(key);
    }
    return false;
  }
}
