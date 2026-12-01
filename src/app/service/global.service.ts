import { decodeListArray } from '../shared/mapped-list-value';
import {
  BillingAddressLinkConfig,
  applyBillingAddressLink,
} from '../shared/billing-address-link/billing-address-link';
import {
  EntityNumberCatalog,
  invoiceNumber,
  compareBusinessNumbers,
  numberCatalogStorage,
} from '../shared/entity-number-catalog';
import { fetchCompleteResponse } from '../offline/http-response-deadline';
import { fetchOperationalConfig } from '../offline/offline-config-fetch';
import {
  MAPPED_DECIMALS,
  formatMappedDecimal,
  isMappedAmountField,
  parseMappedNumericText,
} from '../shared/mapped-amount';
import { Injectable } from '@angular/core';
import { HttpHeaders } from '@angular/common/http';
import { Capacitor } from '@capacitor/core';
import { AppLauncher } from '@capacitor/app-launcher';
import { AuthServiceService } from '../auth-service.service';
import { TenantService } from './tenant.service';
import { environment } from '../../environments/environment';
import { PopupServiceService } from '../componenti/popup/popup-service.service';
import { Subject } from 'rxjs';

interface TenantBackendConfig {
  id: string;
  companyName: string;
  appointments?: TenantAppointmentsConfig;
  features?: string[];
  employeeFeatures?: Record<string, boolean>;
  permissions?: {
    available?: string[];
    permissions?: string[];
    disabled?: string[];
    disabledPermissions?: string[];
    permissionDependencies?: Record<string, { permissions?: string[] }>;
    permissionReplacements?: Record<string, string[]>;
  };
  leaveConfig?: {
    categories?: TenantLeaveCategoryConfig[];
  };
  attendanceConfig?: {
    workCategoryLabel?: string;
  };
  stampingConfig?: TenantStampingConfig;
  internalWarehouseConfig?: TenantInternalWarehouseConfig;
  serviceOrderConfig?: TenantServiceOrderConfig;
  customerAssetsConfig?: TenantCustomerAssetsConfig;
  quoteConfig?: TenantQuoteConfig;
  addressConfig?: TenantCustomerAddressConfig;
  contractConfig?: TenantContractConfig;
  employeeConfig?: TenantEmployeeConfig;
  routePlanningConfig?: TenantRoutePlanningConfig;
  invoiceConfig?: TenantInvoiceConfig;
  mapsConfig?: TenantMapsConfig;
  billingAccess?: TenantBillingAccess;
  workCompletionConfig?: TenantWorkCompletionConfig;
}

export interface TenantWorkCompletionConfig {
  title?: string;
  introText?: string;
  noteLabel?: string;
  noteEnabled?: boolean;
  signatureRequired?: boolean;
  questions?: Array<{
    key: string;
    label: string;
    type: 'rating' | 'choice';
    required?: boolean;
    options: Array<{ value: string; label: string; score?: number }>;
  }>;
}

export interface TenantBillingAccess {
  blocked?: boolean;
  reason?: string;
  dueDate?: string;
  suspensionDate?: string;
  reminderDays?: number[];
}

export interface TenantCustomerAssetsConfig {
  moduleLabel?: string;
  singularLabel?: string;
  codeLabel?: string;
  nameLabel?: string;
  serialNumberLabel?: string;
  locationLabel?: string;
  descriptionLabel?: string;
  types?: Array<{
    key: string;
    label: string;
    fields: Array<{
      key: string;
      label: string;
      type: string;
      required?: boolean;
      attachmentMultiple?: boolean;
      unique?: boolean;
      uniqueScope?: 'type' | 'customer';
      isDeadline?: boolean;
      options?: string[];
      bulkUpdateMode?: 'none' | 'prompt' | 'today' | 'date_offset';
      bulkUpdateSourceField?: string;
      bulkUpdateOffsetValue?: number;
      bulkUpdateOffsetUnit?: 'days' | 'months';
      defaultRemindDays?: number | null;
    }>;
  }>;
}

export interface TenantAppointmentCategoryConfig {
  key: string;
  label: string;
  color?: string;
  source?: 'none' | 'customers' | 'quotes';
  customerType?: string;
  quoteType?: string;
  forShifts?: boolean;
  withCustomerLink?: boolean;
  inspection?: boolean;
  serviceOrder?: boolean;
  customerWarehouse?: {
    enabled: boolean;
    allowedOperations: Array<'load' | 'unload' | 'load_unload'>;
    defaultOperation: 'none' | 'load' | 'unload' | 'load_unload';
  };
  defaultForTenant?: boolean;
  keyRequired?: boolean;
}

export interface TenantAppointmentsConfig {
  categories?: string[];
  categoryDetails?: TenantAppointmentCategoryConfig[];
  categoriesForShifts?: string[];
  categoriesWithCustomerLink?: string[];
  keyRequiredCategories?: string[];
  keyRequiredFromCustomer?: boolean;
  defaultCategory?: string;
}

export interface TenantLeaveCategoryConfig {
  key: string;
  label: string;
  requiresAttachment?: boolean;
  usesAdvanceLimit?: boolean;
}

export interface TenantStampingConfig {
  locationRadiusMeters?: number;
  mode?: 'customer_tag' | 'warehouse';
  warehouseTagId?: string;
  warehouseLocationId?: string;
  warehouseLabel?: string;
  warehouseLocations?: TenantWarehouseStampingLocation[];
  allowCustomerTagFallback?: boolean;
  compareWithShifts?: boolean;
  splitWarehouseStampings?: boolean;
}

export interface TenantWarehouseStampingLocation {
  latitude?: number | null;
  longitude?: number | null;
  tagId: string;
  locationId: string;
  label: string;
}

export interface TenantInternalWarehouseConfig {
  mobileMode?: 'simple' | 'advanced';
  barcodeMode?: 'barcode_required' | 'auto_internal_code';
  internalCodePrefix?: string;
  materialOrderFlow?: {
    enabled?: boolean;
    employeeRequestsEnabled?: boolean;
    schedulingEnabled?: boolean;
    calendarCategoryKey?: string;
    preparationDocumentEnabled?: boolean;
    preparationDocumentTitle?: string;
    preparationDocumentStyle?: 'classic' | 'modern' | 'minimal';
    preparationPrimaryColor?: string;
    preparationShowLogo?: boolean;
    preparationShowBarcode?: boolean;
    preparationShowInternalChecks?: boolean;
    preparationFooterText?: string;
    documentEnabled?: boolean;
    documentLabel?: string;
    pdfTemplateKey?: string;
    customerSignatureEnabled?: boolean;
    employeeAppSignatureEnabled?: boolean;
    signatureEmailSource?: string;
    fields?: any[];
  };
}

export interface TenantConfigurableDocumentField {
  key: string;
  label: string;
  type?:
    | 'text'
    | 'textarea'
    | 'number'
    | 'date'
    | 'datetime-local'
    | 'email'
    | 'phone'
    | 'select'
    | 'boolean';
  required?: boolean;
  sourceField?: string;
  defaultValue?: string;
  enumValues?: string;
}

export interface TenantServiceOrderConfig {
  fields?: TenantConfigurableDocumentField[];
  signatureEmailSource?: string;
}

export interface TenantQuoteTypeConfig {
  key: string;
  label: string;
  templateKey?: string;
  default?: boolean;
}

export interface TenantFieldCalculationConfig {
  terms?: Array<{
    field: string;
    quantityField?: string;
    whenField?: string;
    whenValue?: string;
  }>;
  mode?: string;
  sourceFields?: string | string[];
  vatField?: string;
  vatRate?: number | string | null;
  vatValueRates?: Record<string, number> | string | null;
  vatRatesByValue?: Record<string, number> | string | null;
  decimals?: number | string | null;
}

export interface TenantFieldMappingFieldConfig {
  billingAliasOf?: string;
  rowGroup?: string;
  rowLayout?: string;
  key: string;
  label: string;
  dbColumn: string;
  type?: string;
  section?: string;
  enumValues?: string;
  validationRule?: string;
  defaultValue?: string;
  pdfFieldKey?: string;
  displayRole?: string;
  visibleWhen?: {
    field?: string;
    value?: string;
  };
  required?: boolean;
  visible?: boolean;
  calculation?: TenantFieldCalculationConfig;
}

export interface TenantFieldMappingConfig {
  quote?: {
    fields?: TenantFieldMappingFieldConfig[];
  };
  customer?: {
    fields?: TenantFieldMappingFieldConfig[];
  };
  quoteToCustomer?: Array<{
    from: string;
    to: string;
    quoteType?: string;
  }>;
}

export interface TenantQuoteConfig {
  validationProfile?: string;
  defaultType?: string;
  types?: TenantQuoteTypeConfig[];
  fieldMapping?: TenantFieldMappingConfig;
  addressConfig?: TenantCustomerAddressConfig;
}

export interface TenantCustomerAddressFieldSet {
  prefix?: string;
  number?: string;
  address?: string;
  city?: string;
  province?: string;
  zip?: string;
  country?: string;
  latitude?: string;
  longitude?: string;
}

export interface TenantCustomerAddressConfig {
  billingLink?: BillingAddressLinkConfig;
  workSameAsBilling?: boolean;
  billing?: TenantCustomerAddressFieldSet;
  work?: TenantCustomerAddressFieldSet;
}

export interface TenantContractConfig {
  templateKey?: string;
  acceptance?: {
    expiryDays?: number | null;
    publicBaseUrl?: string;
    publicAppBaseUrl?: string;
  };
  fieldMapping?: {
    fields?: TenantFieldMappingFieldConfig[];
  };
  employeeMapping?: Array<{
    from: string;
    to: string;
  }>;
}

export interface TenantEmployeeFieldConfig {
  key: string;
  label: string;
  dbColumn?: string;
  type?: string;
  section?: string;
  enumValues?: string;
  validationRule?: string;
  defaultValue?: string;
  displayRole?: string;
  visibleWhen?: {
    field?: string;
    value?: string;
  };
  required?: boolean;
  visible?: boolean;
  locked?: boolean;
  system?: boolean;
}

export interface TenantEmployeeConfig {
  fields?: TenantEmployeeFieldConfig[];
}

export interface TenantRoutePlanningConfig {
  minimizeSplitRejoins?: boolean;
  splitPenaltyMinutes?: number | string | null;
  rejoinPenaltyMinutes?: number | string | null;
}

export interface TenantInvoiceConfig {
  enabled?: boolean;
  issuer?: {
    country?: string;
    vatNumber?: string;
    fiscalCode?: string;
    name?: string;
    taxRegime?: string;
    address?: string;
    zip?: string;
    city?: string;
    province?: string;
  };
  provider?: {
    type?: string;
    environment?: string;
  };
}

export interface TenantMapsConfig {
  googleMapsApiKey?: string;
  googleMapsMapId?: string;
}

@Injectable({
  providedIn: 'root',
})
export class GlobalService {
  private entityNumbers = new EntityNumberCatalog(numberCatalogStorage());
  observeEntityNumbers(body: unknown): void {
    this.entityNumbers.observe(body, this.tenantService.tenant);
  }
  customerNumber(value: any): string {
    return this.entityNumbers.format(
      'customer',
      value,
      this.tenantService.tenant,
    );
  }
  quoteNumber(value: any): string {
    return this.entityNumbers.format('quote', value, this.tenantService.tenant);
  }
  invoiceNumber(value: any): string {
    return invoiceNumber(value);
  }
  compareBusinessNumbers(left: string, right: string): number {
    return compareBusinessNumbers(left, right);
  }
  /** Segnale locale: dopo una modifica il menu ricarica subito i conteggi delle scadenze. */
  readonly deadlineSummaryChanged$ = new Subject<void>();

  notifyDeadlineSummaryChanged(): void {
    this.deadlineSummaryChanged$.next();
  }
  version = '8.1.4';
  private tenantConfig: TenantBackendConfig | null = null;
  private tenantConfigPromise: Promise<TenantBackendConfig | null> | null =
    null;

  constructor(
    private authService: AuthServiceService,
    private tenantService: TenantService,
    private popup: PopupServiceService,
  ) {}

  get forMobile(): boolean {
    return Capacitor.getPlatform() !== 'web';
  }

  get url(): string {
    return environment.apiUrl || environment.mobileDevApiUrl;
  }

  async checkVersion(): Promise<boolean> {
    const platform = this.versionPlatform;

    while (true) {
      const url =
        this.url +
        `api/version?app=MVanager&platform=${platform}&version=${encodeURIComponent(this.version)}`;

      try {
        const res = await fetchCompleteResponse(url, {
          headers: {
            'X-Tenant-Id': this.tenantService.tenant,
          },
        });
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }

        const data = await res.json();
        const supported =
          typeof data.supported === 'boolean'
            ? data.supported
            : data.version === this.version;

        if (supported) {
          return true;
        }

        const storeUrl =
          typeof data.storeUrl === 'string' ? data.storeUrl.trim() : '';
        const message = this.buildUnsupportedVersionMessage(
          data.allowedVersions || data.version,
          platform !== 'web' && !storeUrl,
        );

        if (platform === 'web') {
          await this.popup.action(message, 'Versione app non supportata', {
            type: 'error',
            actionLabel: 'Ricarica ora',
          });
          this.hardReloadBrowser();
          return false;
        }

        if (storeUrl) {
          await this.popup.action(message, 'Versione app non supportata', {
            type: 'error',
            actionLabel: 'Aggiorna ora',
          });
          await this.openStoreUrl(storeUrl, platform);
          return false;
        }

        await this.popup.action(message, 'Versione app non supportata', {
          type: 'error',
          actionLabel: 'Riprova',
        });
      } catch (error) {
        console.error('Errore verifica versione server', url, error);
        this.popup.showError(
          this.buildVersionCheckFailedMessage(),
          'Versione app',
        );
        return false;
      }
    }
  }

  private get versionPlatform(): 'web' | 'android' | 'ios' {
    const platform = Capacitor.getPlatform();
    return platform === 'android' || platform === 'ios' ? platform : 'web';
  }

  private hardReloadBrowser(): void {
    const url = new URL(window.location.href);
    url.searchParams.set('_refresh', Date.now().toString());
    window.location.replace(url.toString());
  }

  private async openStoreUrl(
    storeUrl: string,
    platform: 'android' | 'ios',
  ): Promise<void> {
    const nativeUrl = this.toNativeStoreUrl(storeUrl, platform);

    try {
      const result = await AppLauncher.openUrl({ url: nativeUrl });
      if (result.completed || nativeUrl === storeUrl) {
        return;
      }
      await AppLauncher.openUrl({ url: storeUrl });
    } catch (error) {
      console.error('Impossibile aprire lo store', nativeUrl, error);
      window.open(storeUrl, '_blank', 'noopener');
    }
  }

  private toNativeStoreUrl(
    storeUrl: string,
    platform: 'android' | 'ios',
  ): string {
    if (platform === 'ios' && /^https:\/\/apps\.apple\.com\//i.test(storeUrl)) {
      return storeUrl.replace(/^https:\/\//i, 'itms-apps://');
    }

    if (platform === 'android') {
      try {
        const url = new URL(storeUrl);
        const appId = url.searchParams.get('id');
        if (url.hostname === 'play.google.com' && appId) {
          return `market://details?id=${encodeURIComponent(appId)}`;
        }
      } catch {
        return storeUrl;
      }
    }

    return storeUrl;
  }

  private buildUnsupportedVersionMessage(
    allowedVersions: unknown,
    storeUrlMissing = false,
  ): string {
    return [
      'AGGIORNAMENTO NECESSARIO',
      `Versione app in uso: ${this.version}`,
      `Versioni disponibili: ${this.formatAllowedVersions(allowedVersions)}`,
      ...(storeUrlMissing
        ? [
            'Il collegamento allo store non è ancora disponibile.',
            "Contatta l'assistenza.",
          ]
        : []),
    ].join('\n');
  }

  private buildVersionCheckFailedMessage(): string {
    return [
      "IMPOSSIBILE VERIFICARE LA VERSIONE DELL'APP",
      `Versione app in uso: ${this.version}`,
      'Versioni disponibili: non verificabili',
      "Controlla la connessione o contatta l'assistenza.",
    ].join('\n');
  }

  private formatAllowedVersions(allowedVersions: unknown): string {
    if (Array.isArray(allowedVersions)) {
      return allowedVersions.length
        ? allowedVersions.join(', ')
        : 'non indicate';
    }

    const value = String(allowedVersions || '').trim();
    return value || 'non indicate';
  }

  get token(): string {
    return this.authService.token || '';
  }

  get userCode(): string {
    return this.authService.userCode || '';
  }

  get permissions(): string[] {
    return this.authService.permissions || [];
  }

  get consultationOnly(): boolean {
    return this.authService.consultationOnly;
  }

  updateSessionPermissions(token: string, permissions: string[]): void {
    if (token && token === this.token)
      this.authService.permissions = permissions;
  }

  // Published catalogues and session grants are replaced on refresh/login.
  // Keep the expansion per service/session, rather than rebuilding it for every
  // binding of every customer card on each Angular change detection pass.
  private permissionCache?: {
    catalog: TenantBackendConfig['permissions'];
    token: string;
    grants: string[];
    effective: Set<string>;
  };

  hasPermission(key: string): boolean {
    const tenantPermissions = this.tenantConfig?.permissions;
    const grants = this.permissions;
    const cached = this.permissionCache;
    if (
      cached &&
      cached.catalog === tenantPermissions &&
      cached.token === this.token &&
      cached.grants.length === grants.length &&
      cached.grants.every((grant, index) => grant === grants[index])
    ) {
      return cached.effective.has(key);
    }
    const available = new Set(
      tenantPermissions?.available || tenantPermissions?.permissions || [],
    );
    const disabled = new Set(
      tenantPermissions?.disabled ||
        tenantPermissions?.disabledPermissions ||
        [],
    );
    const dependencies = tenantPermissions?.permissionDependencies || {};
    const replacements = tenantPermissions?.permissionReplacements || {};
    const hasCatalog =
      Array.isArray(tenantPermissions?.available) ||
      Array.isArray(tenantPermissions?.permissions);

    const canGrant = (
      permission: string,
      visiting = new Set<string>(),
    ): boolean => {
      if (
        disabled.has(permission) ||
        (hasCatalog && !available.has(permission)) ||
        visiting.has(permission)
      ) {
        return false;
      }
      visiting.add(permission);
      const allowed = (dependencies[permission]?.permissions || []).every(
        (parent) => canGrant(parent, visiting),
      );
      visiting.delete(permission);
      return allowed;
    };

    const granted = new Set<string>();
    const add = (permission: string) => {
      if (granted.has(permission)) return;
      granted.add(permission);
      for (const dependency of dependencies[permission]?.permissions || [])
        add(dependency);
    };
    for (const grant of grants) {
      for (const permission of Object.hasOwn(replacements, grant)
        ? replacements[grant]
        : [grant]) {
        if (canGrant(permission)) add(permission);
      }
    }
    this.permissionCache = {
      catalog: tenantPermissions,
      token: this.token,
      grants: [...grants],
      effective: granted,
    };
    return granted.has(key);
  }

  loadTenantConfig(
    force = false,
    options: { showError?: boolean } = {},
  ): Promise<TenantBackendConfig | null> {
    const showError = options.showError !== false;

    if (!force && this.tenantConfig) {
      return Promise.resolve(this.tenantConfig);
    }

    if (!force && this.tenantConfigPromise) {
      return this.tenantConfigPromise;
    }

    const url = this.url + `tenant/config${force ? '?refresh=true' : ''}`;
    const configToken = this.token;
    const configTenant = this.tenantService.tenant;
    this.tenantConfigPromise = fetchOperationalConfig(
      url,
      {
        headers: {
          Authorization: `Bearer ${this.token}`,
          'X-Tenant-Id': this.tenantService.tenant,
        },
      },
      'admin',
    )
      .then((res) => {
        if (!res.ok) {
          const error = new Error(
            `Configurazione azienda non disponibile (HTTP ${res.status}).`,
          ) as Error & { status?: number };
          error.status = res.status;
          throw error;
        }
        return res.json();
      })
      .then((config: TenantBackendConfig) => {
        if (
          this.token !== configToken ||
          this.tenantService.tenant !== configTenant
        )
          return this.tenantConfig;
        this.tenantConfig = config || null;
        return this.tenantConfig;
      })
      .catch((error) => {
        console.error('[GlobalService] Errore tenant/config:', error);
        const status = Number((error as { status?: number })?.status || 0);
        if (force && !this.tenantConfig && [401, 403, 404].includes(status)) {
          this.tenantConfig = null;
        }
        if (showError) {
          this.popup.showError(
            this.popup.parseServerError(
              error,
              'Impossibile caricare la configurazione azienda. Riprova più tardi.',
            ),
            'Configurazione azienda',
          );
        }
        return this.tenantConfig;
      })
      .finally(() => {
        this.tenantConfigPromise = null;
      });

    return this.tenantConfigPromise;
  }

  clearTenantConfig(): void {
    this.tenantConfig = null;
    this.tenantConfigPromise = null;
  }

  isTenantFeatureEnabled(feature: string): boolean {
    return this.hasTenantFeature(feature);
  }

  isFeatureAvailableInApp(feature: string): boolean {
    // La configurazione tenant è l'unica sorgente di verità dei moduli.
    // Un vecchio flag di build nascondeva Fatture e Contabilità soltanto nei
    // profili locali/IP, anche quando feature e permessi runtime erano validi.
    return this.hasTenantFeature(feature);
  }

  hasTenantFeature(feature: string): boolean {
    const purchasedFeatures = this.tenantConfig?.features;
    if (Array.isArray(purchasedFeatures)) {
      if (purchasedFeatures.includes(feature)) return true;
      if (
        [
          'employeeDeadlines',
          'vehicleDeadlines',
          'equipmentDeadlines',
          'customerDeadlines',
          'internalDeadlines',
        ].includes(feature)
      ) {
        return purchasedFeatures.includes('deadlines');
      }
      if (feature === 'deadlines') {
        return purchasedFeatures.some((item) =>
          [
            'deadlines',
            'employeeDeadlines',
            'vehicleDeadlines',
            'equipmentDeadlines',
            'customerDeadlines',
            'internalDeadlines',
          ].includes(item),
        );
      }
      if (feature === 'documents') {
        return purchasedFeatures.some((item) =>
          [
            'documents',
            'internalDocuments',
            'employeeDocuments',
            'customerDocuments',
          ].includes(item),
        );
      }
      if (feature === 'internalDocuments') {
        return purchasedFeatures.includes('documents');
      }
      if (feature === 'employeeDocuments') {
        return (
          purchasedFeatures.includes('documents') &&
          purchasedFeatures.includes('employees')
        );
      }
      if (feature === 'customerDocuments') {
        return (
          purchasedFeatures.includes('documents') &&
          purchasedFeatures.includes('customers')
        );
      }
      return false;
    }

    const employeeFeatures = this.tenantConfig?.employeeFeatures;
    if (
      employeeFeatures &&
      Object.prototype.hasOwnProperty.call(employeeFeatures, feature)
    ) {
      return employeeFeatures[feature] !== false;
    }

    return true;
  }

  hasFeature(feature: string): boolean {
    return this.hasTenantFeature(feature);
  }

  canCreateCustomers(): boolean {
    return (
      this.hasTenantFeature('customers') &&
      this.hasPermission('CUSTOMERS_MANAGE')
    );
  }

  canCreateCalendarEvents(): boolean {
    return (
      this.hasTenantFeature('calendar') &&
      this.hasPermission('CALENDAR_EVENT_MANAGE')
    );
  }

  get tenantCompanyName(): string {
    return this.tenantConfig?.companyName || this.tenantService.tenantLabel;
  }

  get billingAccess(): TenantBillingAccess | null {
    return this.tenantConfig?.billingAccess || null;
  }

  getTenantQuoteConfig(): TenantQuoteConfig | null {
    return this.tenantConfig?.quoteConfig || null;
  }

  getTenantContractConfig(): TenantContractConfig | null {
    return this.tenantConfig?.contractConfig || null;
  }

  getTenantEmployeeConfig(): TenantEmployeeConfig | null {
    return this.tenantConfig?.employeeConfig || null;
  }

  getTenantRoutePlanningConfig(): TenantRoutePlanningConfig | null {
    return this.tenantConfig?.routePlanningConfig || null;
  }

  getTenantCustomerAssetsConfig(): TenantCustomerAssetsConfig {
    return this.tenantConfig?.customerAssetsConfig || {};
  }

  getWorkCompletionConfig(): TenantWorkCompletionConfig {
    return this.tenantConfig?.workCompletionConfig || {};
  }

  getWorkCompletionQuestions(): NonNullable<
    TenantWorkCompletionConfig['questions']
  > {
    const questions = this.getWorkCompletionConfig().questions;
    return Array.isArray(questions) ? questions : [];
  }

  getContractFields(): TenantFieldMappingFieldConfig[] {
    const fields = this.getTenantContractConfig()?.fieldMapping?.fields;
    return Array.isArray(fields)
      ? fields.filter((field) => field?.visible !== false)
      : [];
  }

  getTenantAppointmentsConfig(): TenantAppointmentsConfig | null {
    return this.tenantConfig?.appointments || null;
  }

  getAppointmentCategoryDetails(): TenantAppointmentCategoryConfig[] {
    const appointments = this.getTenantAppointmentsConfig();
    if (
      Array.isArray(appointments?.categoryDetails) &&
      appointments.categoryDetails.length
    ) {
      return appointments.categoryDetails;
    }

    return (appointments?.categories || []).map((key) => ({
      key,
      label: key,
    }));
  }

  getDefaultAppointmentCategory(fallback = ''): string {
    const appointments = this.getTenantAppointmentsConfig();
    return (
      appointments?.defaultCategory ||
      appointments?.categoryDetails?.find(
        (category) => category.defaultForTenant,
      )?.key ||
      appointments?.categories?.[0] ||
      fallback
    );
  }

  getCustomerLinkedAppointmentCategory(
    customerType = '',
    fallback = '',
  ): string {
    const appointments = this.getTenantAppointmentsConfig();
    const details = Array.isArray(appointments?.categoryDetails)
      ? appointments.categoryDetails
      : [];
    const linkedDetails = details.filter(
      (category) =>
        category?.withCustomerLink === true ||
        category?.source === 'customers' ||
        category?.serviceOrder === true,
    );
    const normalizedCustomerType = String(customerType || '')
      .trim()
      .toLowerCase();

    if (normalizedCustomerType) {
      const exactMatch = linkedDetails.find(
        (category) =>
          String(category?.customerType || '')
            .trim()
            .toLowerCase() === normalizedCustomerType,
      );
      if (exactMatch?.key) return exactMatch.key;
    }

    const genericCustomerCategory = linkedDetails.find(
      (category) => !String(category?.customerType || '').trim(),
    );
    if (genericCustomerCategory?.key) return genericCustomerCategory.key;

    return appointments?.categoriesWithCustomerLink?.[0] || fallback;
  }

  getLeaveCategories(): TenantLeaveCategoryConfig[] {
    const categories = this.tenantConfig?.leaveConfig?.categories;
    if (!Array.isArray(categories)) return [];
    return categories
      .map((category) => {
        const key = String(category?.key || category?.label || '').trim();
        return {
          key,
          label: String(category?.label || key).trim(),
          requiresAttachment: category?.requiresAttachment === true,
          usesAdvanceLimit: category?.usesAdvanceLimit === true,
        };
      })
      .filter((category) => category.key);
  }

  getAttendanceWorkCategoryLabel(fallback = 'Lavoro'): string {
    const label = String(
      this.tenantConfig?.attendanceConfig?.workCategoryLabel ||
        fallback ||
        'Lavoro',
    ).trim();
    return label || 'Lavoro';
  }

  getTenantStampingConfig(): TenantStampingConfig {
    const rawConfig = this.tenantConfig?.stampingConfig || {};
    const legacyLocation: TenantWarehouseStampingLocation = {
      tagId:
        String(rawConfig.warehouseTagId || 'MAGAZZINO').trim() || 'MAGAZZINO',
      locationId:
        String(rawConfig.warehouseLocationId || '__warehouse__').trim() ||
        '__warehouse__',
      label:
        String(rawConfig.warehouseLabel || 'Magazzino').trim() || 'Magazzino',
    };
    const configuredLocations = Array.isArray(rawConfig.warehouseLocations)
      ? rawConfig.warehouseLocations
          .map((location: any) => ({
            tagId: String(
              location?.tagId || location?.warehouseTagId || '',
            ).trim(),
            locationId: String(
              location?.locationId || location?.warehouseLocationId || '',
            ).trim(),
            label: String(
              location?.label || location?.warehouseLabel || '',
            ).trim(),
            latitude:
              location.latitude == null ? null : Number(location.latitude),
            longitude:
              location.longitude == null ? null : Number(location.longitude),
          }))
          .filter(
            (location: TenantWarehouseStampingLocation) =>
              location.tagId || location.locationId || location.label,
          )
      : [];
    const warehouseLocations = configuredLocations.length
      ? configuredLocations
      : [legacyLocation];
    const primaryLocation = warehouseLocations[0] || legacyLocation;

    return {
      mode: rawConfig.mode === 'warehouse' ? 'warehouse' : 'customer_tag',
      locationRadiusMeters: rawConfig.locationRadiusMeters ?? 500,
      warehouseTagId: primaryLocation.tagId,
      warehouseLocationId: primaryLocation.locationId,
      warehouseLabel: primaryLocation.label,
      warehouseLocations,
      allowCustomerTagFallback: rawConfig.allowCustomerTagFallback === true,
      compareWithShifts: rawConfig.compareWithShifts !== false,
      splitWarehouseStampings: rawConfig.splitWarehouseStampings === true,
    };
  }

  isCustomerTagStampingMode(): boolean {
    return this.getTenantStampingConfig().mode !== 'warehouse';
  }

  getTenantInternalWarehouseConfig(): TenantInternalWarehouseConfig {
    const rawConfig = this.tenantConfig?.internalWarehouseConfig || {};
    const flow = rawConfig.materialOrderFlow || {};
    return {
      mobileMode: rawConfig.mobileMode === 'advanced' ? 'advanced' : 'simple',
      barcodeMode:
        rawConfig.barcodeMode === 'auto_internal_code'
          ? 'auto_internal_code'
          : 'barcode_required',
      internalCodePrefix:
        String(rawConfig.internalCodePrefix || 'MAG').trim() || 'MAG',
      materialOrderFlow: {
        enabled: flow.enabled !== false,
        employeeRequestsEnabled: flow.employeeRequestsEnabled !== false,
        schedulingEnabled: flow.schedulingEnabled !== false,
        calendarCategoryKey: String(flow.calendarCategoryKey || '').trim(),
        preparationDocumentEnabled: flow.preparationDocumentEnabled !== false,
        preparationDocumentTitle:
          String(
            flow.preparationDocumentTitle || 'Ordine di preparazione materiali',
          ).trim() || 'Ordine di preparazione materiali',
        preparationDocumentStyle:
          flow.preparationDocumentStyle === 'classic' ||
          flow.preparationDocumentStyle === 'minimal'
            ? flow.preparationDocumentStyle
            : 'modern',
        preparationPrimaryColor: String(
          flow.preparationPrimaryColor || '',
        ).trim(),
        preparationShowLogo: flow.preparationShowLogo !== false,
        preparationShowBarcode: flow.preparationShowBarcode !== false,
        preparationShowInternalChecks:
          flow.preparationShowInternalChecks !== false,
        preparationFooterText: String(flow.preparationFooterText || '').trim(),
        documentEnabled: true,
        documentLabel:
          String(flow.documentLabel || 'Materiale consegnato').trim() ||
          'Materiale consegnato',
        pdfTemplateKey:
          String(flow.pdfTemplateKey || 'warehouse_delivery_default').trim() ||
          'warehouse_delivery_default',
        customerSignatureEnabled: flow.customerSignatureEnabled !== false,
        employeeAppSignatureEnabled: flow.employeeAppSignatureEnabled !== false,
        signatureEmailSource: String(flow.signatureEmailSource || '').trim(),
        fields: Array.isArray(flow.fields) ? flow.fields : [],
      },
    };
  }

  getTenantServiceOrderConfig(): TenantServiceOrderConfig {
    const config = this.tenantConfig?.serviceOrderConfig || {};
    return {
      fields: Array.isArray(config.fields) ? config.fields : [],
      signatureEmailSource: String(config.signatureEmailSource || '').trim(),
    };
  }

  getGoogleMapsConfig(): TenantMapsConfig {
    const config = this.tenantConfig?.mapsConfig || {};
    const envConfig = environment as {
      googleMapsApiKey?: string;
      googleMapsMapId?: string;
    };
    return {
      googleMapsApiKey: String(
        config.googleMapsApiKey || envConfig.googleMapsApiKey || '',
      ).trim(),
      googleMapsMapId: String(
        config.googleMapsMapId || envConfig.googleMapsMapId || '',
      ).trim(),
    };
  }

  getTenantCustomerAddressConfig(): TenantCustomerAddressConfig {
    const explicitConfig =
      this.tenantConfig?.addressConfig ||
      this.getTenantQuoteConfig()?.addressConfig ||
      {};
    const fallbackBilling = this.inferBillingAddressFieldsFromRoles();
    const fallbackWork = this.inferWorkAddressFieldsFromRoles();
    return this.normalizeCustomerAddressConfig(
      explicitConfig,
      fallbackBilling,
      fallbackWork,
    );
  }

  getBillingAddressLinkConfig(): BillingAddressLinkConfig | undefined {
    return (
      this.tenantConfig?.addressConfig?.billingLink ||
      this.getTenantQuoteConfig()?.addressConfig?.billingLink
    );
  }
  applyBillingAddressChoice(
    scope: 'customer' | 'quote',
    record: Record<string, any>,
  ): void {
    const config = this.getBillingAddressLinkConfig();
    if (config)
      applyBillingAddressLink(
        config,
        scope,
        record,
        this.getFieldMappingFields(scope),
      );
  }
  copyBillingAddressFromQuote(
    quote: Record<string, any>,
    customer: Record<string, any>,
  ): void {
    const config = this.getBillingAddressLinkConfig();
    if (!config?.enabled) return;
    for (const group of [config.billing, ...config.sources]) {
      for (const part of Object.keys(group.quote) as Array<
        keyof typeof group.quote
      >) {
        const from = group.quote[part],
          to = group.customer[part];
        if (!from || !to) continue;
        const value = this.getRecordValueByFieldKey('quote', quote, from);
        const field = this.getFieldConfig('customer', to);
        if (value !== undefined) {
          customer[field?.dbColumn || to] = value;
          customer[field?.key || to] = value;
        }
      }
    }
    const selectedSource = quote['billingAddressSource'];
    customer['billingAddressSource'] = config.sources.some(
      (source) =>
        source.id === selectedSource && source.scopes?.customer !== false,
    )
      ? selectedSource
      : 'independent';
    this.applyBillingAddressChoice('customer', customer);
  }
  private isLinkedBillingField(
    scope: 'customer' | 'quote',
    field: TenantFieldMappingFieldConfig,
    record?: Record<string, any>,
  ): boolean {
    const config = this.getBillingAddressLinkConfig();
    if (config?.enabled && config.version === 2) {
      return (
        !!field.billingAliasOf ||
        Object.values(config.billing[scope]).some(
          (key) => key && (key === field.key || key === field.dbColumn),
        )
      );
    }
    if (
      !config?.enabled ||
      !record ||
      !config.sources.some(
        (source) => source.id === record['billingAddressSource'],
      )
    )
      return false;
    return Object.values(config.billing[scope]).some(
      (key) => key && (key === field.key || key === field.dbColumn),
    );
  }

  getEffectiveCustomerAddressFields(
    kind: 'work' | 'billing' = 'work',
  ): TenantCustomerAddressFieldSet {
    const config = this.getTenantCustomerAddressConfig();
    if (kind === 'billing') {
      return config.billing || {};
    }
    return config.workSameAsBilling === true
      ? config.billing || {}
      : config.work || {};
  }

  buildCustomerAddress(
    record: Record<string, any>,
    kind: 'work' | 'billing' = 'work',
  ): string {
    if (!record) return '';

    const addressFields = this.getEffectiveCustomerAddressFields(kind);
    const configuredAddress = this.composeCustomerAddressFromFieldSet(
      record,
      addressFields,
    );
    if (
      configuredAddress ||
      [
        addressFields.address,
        addressFields.city,
        addressFields.zip,
        addressFields.province,
      ].some(Boolean)
    )
      return configuredAddress;

    const roleAddress = [
      this.getRecordValueByRole('customer', record, 'customerAddress'),
      this.getRecordValueByRole('customer', record, 'customerZip'),
      this.getRecordValueByRole('customer', record, 'customerCity'),
      this.getRecordValueByRole('customer', record, 'customerProvince'),
      this.getRecordValueByRole('customer', record, 'customerCountry'),
    ]
      .map((value) => String(value || '').trim())
      .filter(Boolean)
      .join(', ');
    if (roleAddress) return roleAddress;

    return this.composeCustomerAddressFromLikelyKeys(record);
  }

  buildCalendarWorkAddress(
    record: Record<string, any>,
    scope: 'customer' | 'quote' = 'customer',
  ): string {
    if (!record || this.isAnonymizedRecord(record)) return '';
    const explicitConfig =
      this.tenantConfig?.addressConfig ||
      this.getTenantQuoteConfig()?.addressConfig ||
      {};
    const config = this.getTenantCustomerAddressConfig();
    const sharedAddress = explicitConfig.workSameAsBilling === true;
    const fields = sharedAddress
      ? config.billing || {}
      : this.normalizeCustomerAddressFieldSet(
          explicitConfig.work || {},
          this.inferWorkAddressFieldsFromRoles(),
        );
    // Never guess using generic customer roles or billing-looking field names.
    // The generic customerAddress role can itself refer to the billing address.
    if (
      !fields.address ||
      (!sharedAddress && fields.address === config.billing?.address)
    )
      return '';

    const read = (key?: string): string => {
      if (!key) return '';
      // Address configuration can name a customer DB column; quote columns may
      // differ, so translate through the configured logical field key.
      const ownField = this.getFieldConfig(scope, key);
      const logicalKey =
        ownField?.key || this.getFieldConfig('customer', key)?.key || key;
      return String(
        this.getRecordValueByFieldKey(scope, record, logicalKey) || '',
      ).trim();
    };
    const street = read(fields.address);
    // A city or country alone is not a usable intervention address.
    if (!street) return '';

    const streetKey =
      this.getFieldConfig(scope, fields.address)?.key ||
      this.getFieldConfig('customer', fields.address)?.key ||
      fields.address;
    const prefixKey =
      streetKey === 'via'
        ? 'selettorePrefissoVia'
        : streetKey === 'viaDiFatturazione' && sharedAddress
          ? 'selettorePrefissoViaDiFatturazione'
          : '';
    const prefix = read(prefixKey);
    const address =
      prefix &&
      !street.toLocaleLowerCase().startsWith(prefix.toLocaleLowerCase())
        ? `${prefix} ${street}`
        : street;
    return [
      address,
      [read(fields.zip), read(fields.city), read(fields.province)]
        .filter(Boolean)
        .join(' '),
      read(fields.country),
    ]
      .filter(Boolean)
      .join(', ');
  }

  private normalizeCustomerAddressConfig(
    config: TenantCustomerAddressConfig,
    fallbackBilling: TenantCustomerAddressFieldSet,
    fallbackWork: TenantCustomerAddressFieldSet = {},
  ): TenantCustomerAddressConfig {
    const billing = this.normalizeCustomerAddressFieldSet(
      config.billing || {},
      fallbackBilling,
    );
    const hasExplicitWorkMode = Object.prototype.hasOwnProperty.call(
      config || {},
      'workSameAsBilling',
    );
    const hasFallbackWork = Object.entries(fallbackWork || {}).some(
      ([part, key]) => !['prefix', 'number'].includes(part) && key,
    );
    const workSameAsBilling = hasExplicitWorkMode
      ? config.workSameAsBilling !== false
      : !hasFallbackWork;
    return {
      billingLink: config.billingLink,
      workSameAsBilling,
      billing: config.billingLink?.enabled
        ? config.billingLink.billing.customer
        : billing,
      work: this.normalizeCustomerAddressFieldSet(
        config.work || {},
        workSameAsBilling ? billing : fallbackWork,
      ),
    };
  }

  private normalizeCustomerAddressFieldSet(
    fieldSet: TenantCustomerAddressFieldSet,
    fallback: TenantCustomerAddressFieldSet = {},
  ): TenantCustomerAddressFieldSet {
    const keys: Array<keyof TenantCustomerAddressFieldSet> = [
      'prefix',
      'number',
      'address',
      'city',
      'province',
      'zip',
      'country',
      'latitude',
      'longitude',
    ];
    return keys.reduce((acc, key) => {
      acc[key] = String(fieldSet?.[key] || fallback?.[key] || '').trim();
      return acc;
    }, {} as TenantCustomerAddressFieldSet);
  }

  private inferBillingAddressFieldsFromRoles(): TenantCustomerAddressFieldSet {
    const fieldKey = (role: string) => {
      const field = this.getFieldMappingFields('customer').find(
        (item) => String(item.displayRole || '').trim() === role,
      );
      return String(field?.dbColumn || field?.key || '').trim();
    };
    return {
      prefix: fieldKey('customerBillingPrefix') || fieldKey('customerPrefix'),
      number: fieldKey('customerBillingNumber') || fieldKey('customerNumber'),
      address:
        fieldKey('customerBillingAddress') || fieldKey('customerAddress'),
      city: fieldKey('customerBillingCity') || fieldKey('customerCity'),
      province:
        fieldKey('customerBillingProvince') || fieldKey('customerProvince'),
      zip: fieldKey('customerBillingZip') || fieldKey('customerZip'),
      country:
        fieldKey('customerBillingCountry') || fieldKey('customerCountry'),
      latitude: fieldKey('customerLatitude'),
      longitude: fieldKey('customerLongitude'),
    };
  }

  private inferWorkAddressFieldsFromRoles(): TenantCustomerAddressFieldSet {
    const fieldKey = (role: string) => {
      const field = this.getFieldMappingFields('customer').find(
        (item) => String(item.displayRole || '').trim() === role,
      );
      return String(field?.dbColumn || field?.key || '').trim();
    };
    return {
      prefix: fieldKey('customerWorkPrefix'),
      number: fieldKey('customerWorkNumber'),
      address: fieldKey('customerWorkAddress'),
      city: fieldKey('customerWorkCity'),
      province: fieldKey('customerWorkProvince'),
      zip: fieldKey('customerWorkZip'),
      country: fieldKey('customerWorkCountry'),
      latitude: fieldKey('customerWorkLatitude'),
      longitude: fieldKey('customerWorkLongitude'),
    };
  }

  private composeCustomerAddressFromFieldSet(
    record: Record<string, any>,
    fieldSet: TenantCustomerAddressFieldSet,
  ): string {
    const street = this.readCustomerAddressField(record, fieldSet.address);
    if (
      ![
        street,
        ...[fieldSet.zip, fieldSet.city, fieldSet.province].map((key) =>
          this.readCustomerAddressField(record, key),
        ),
      ].some(Boolean)
    )
      return '';
    const address = (
      street ? [fieldSet.prefix, fieldSet.address, fieldSet.number] : []
    )
      .map((key) => this.readCustomerAddressField(record, key))
      .filter(Boolean)
      .join(' ');
    const zip = this.readCustomerAddressField(record, fieldSet.zip);
    const city = this.readCustomerAddressField(record, fieldSet.city);
    const province = this.readCustomerAddressField(record, fieldSet.province);
    const country = this.readCustomerAddressField(record, fieldSet.country);
    const cityLine = [zip, city, province].filter(Boolean).join(' ');
    return [address, cityLine, country]
      .map((value) => String(value || '').trim())
      .filter(Boolean)
      .join(', ');
  }

  private readCustomerAddressField(
    record: Record<string, any>,
    fieldKey: string | undefined,
  ): string {
    const key = String(fieldKey || '').trim();
    if (!key || !record) return '';
    const field = this.getFieldConfig('customer', key);
    const value = field
      ? this.readMappedValue(record, field)
      : Object.prototype.hasOwnProperty.call(record, key)
        ? record[key]
        : undefined;
    return String(value || '').trim();
  }

  private composeCustomerAddressFromLikelyKeys(
    record: Record<string, any>,
  ): string {
    const keys = Object.keys(record || {}).filter((key) => {
      const normalized = key.toLowerCase().replace(/[^a-z0-9]/g, '');
      if (/prefisso|prefix|tipovia|numerocivico|civico/.test(normalized))
        return false;
      return (
        normalized.includes('indirizzo') ||
        normalized.includes('address') ||
        normalized.includes('via') ||
        normalized.includes('citta') ||
        normalized.includes('city') ||
        normalized.includes('cap') ||
        normalized.includes('zip') ||
        normalized.includes('partenza') ||
        normalized.includes('arrivo')
      );
    });
    const departureKeys = keys.filter((key) =>
      key.toLowerCase().includes('partenza'),
    );
    const sourceKeys = departureKeys.length ? departureKeys : keys;
    return [
      ...new Set(
        sourceKeys
          .map((key) => String(record[key] || '').trim())
          .filter((value) => value && value.length > 2),
      ),
    ]
      .slice(0, 5)
      .join(', ');
  }

  getQuoteTypes(): TenantQuoteTypeConfig[] {
    return this.getTenantQuoteConfig()?.types || [];
  }

  getDefaultQuoteType(fallback = ''): string {
    const quoteConfig = this.getTenantQuoteConfig();
    return (
      quoteConfig?.defaultType ||
      quoteConfig?.types?.find((type) => type.default)?.key ||
      quoteConfig?.types?.[0]?.key ||
      fallback
    );
  }

  getFieldMappingFields(
    scope: 'quote' | 'customer',
  ): TenantFieldMappingFieldConfig[] {
    const fields = this.getTenantQuoteConfig()?.fieldMapping?.[scope]?.fields;
    return Array.isArray(fields) ? fields : [];
  }

  isTechnicalField(
    scope: 'quote' | 'customer',
    fieldOrKey: TenantFieldMappingFieldConfig | string,
  ): boolean {
    const value =
      typeof fieldOrKey === 'string'
        ? fieldOrKey
        : fieldOrKey?.dbColumn || fieldOrKey?.key || '';
    const key = String(value || '').trim();
    const technicalFields =
      scope === 'quote'
        ? ['numeroPreventivo', 'codiceOperatore', 'data', 'complete']
        : ['numeroCliente', 'codiceOperatore', 'data', 'password'];
    return technicalFields.includes(key);
  }

  getVisibleFieldMappingFields(
    scope: 'quote' | 'customer',
    source?: Record<string, any>,
  ): TenantFieldMappingFieldConfig[] {
    if (source) this.applyBillingAddressChoice(scope, source);
    return this.getFieldMappingFields(scope).filter(
      (field) =>
        !this.isLinkedBillingField(scope, field, source) &&
        !!field?.dbColumn &&
        !this.isTechnicalField(scope, field) &&
        !this.isLegacyCustomerOperatorField(scope, field) &&
        field.visible !== false &&
        (!source || this.matchesVisibleWhen(scope, field, source)),
    );
  }

  private isLegacyCustomerOperatorField(
    scope: 'quote' | 'customer',
    field: TenantFieldMappingFieldConfig | null | undefined,
  ): boolean {
    if (scope !== 'customer' || !field) return false;

    const normalizedParts = [
      field.key,
      field.dbColumn,
      field.label,
      field.displayRole,
    ]
      .map((value) =>
        String(value || '')
          .normalize('NFD')
          .replace(/\p{Diacritic}/gu, '')
          .toLowerCase()
          .replace(/[^a-z0-9]/g, ''),
      )
      .filter(Boolean);

    return normalizedParts.some(
      (value) =>
        value === 'noperatori' ||
        value === 'numerooperatori' ||
        value === 'operatori',
    );
  }

  hasConfiguredFieldMapping(scope: 'quote' | 'customer'): boolean {
    return this.getVisibleFieldMappingFields(scope).length > 0;
  }

  getDynamicInputType(field: TenantFieldMappingFieldConfig): string {
    const type = String(field?.type || '')
      .trim()
      .toLowerCase();
    if (type === 'phone') {
      return 'tel';
    }
    if (['number', 'date', 'time', 'email', 'tel'].includes(type)) {
      return type;
    }
    return 'text';
  }

  getEnumOptions(field: TenantFieldMappingFieldConfig): string[] {
    return String(field?.enumValues || '')
      .split(',')
      .map((value) => value.trim())
      .filter(Boolean);
  }

  isCalculatedField(field: TenantFieldMappingFieldConfig): boolean {
    return ['sum', 'sum_minus', 'sum_with_vat', 'vat_amount'].includes(
      String(field?.calculation?.mode || '')
        .trim()
        .toLowerCase(),
    );
  }

  applyCalculatedFields(
    scope: 'quote' | 'customer',
    target: Record<string, any>,
  ): void {
    const fields = this.getFieldMappingFields(scope);
    fields.forEach((field) => {
      if (
        !field.dbColumn ||
        this.isTechnicalField(scope, field) ||
        field.visible === false
      ) {
        return;
      }
      if (!this.matchesVisibleWhen(scope, field, target)) {
        return;
      }
      const calculatedValue = this.calculateMappedFieldValue(
        field,
        fields,
        target,
      );
      if (calculatedValue === undefined) return;

      target[field.dbColumn] = calculatedValue;
      if (field.key && field.key !== field.dbColumn) {
        target[field.key] = calculatedValue;
      }
    });
  }

  getFieldConfig(
    scope: 'quote' | 'customer',
    keyOrDbColumn: string,
  ): TenantFieldMappingFieldConfig | null {
    const normalized = String(keyOrDbColumn || '').trim();
    if (!normalized) return null;

    return (
      this.getFieldMappingFields(scope).find(
        (field) => field.key === normalized || field.dbColumn === normalized,
      ) || null
    );
  }

  isFieldVisible(scope: 'quote' | 'customer', keyOrDbColumn: string): boolean {
    const fields = this.getFieldMappingFields(scope);
    const field = this.getFieldConfig(scope, keyOrDbColumn);
    if (fields.length > 0 && !field) {
      return false;
    }
    if (this.isTechnicalField(scope, field || keyOrDbColumn)) {
      return false;
    }
    return field ? field.visible !== false : true;
  }

  hasAnyFieldVisible(
    scope: 'quote' | 'customer',
    keysOrDbColumns: string[],
  ): boolean {
    return keysOrDbColumns.some((key) => this.isFieldVisible(scope, key));
  }

  isFieldRequired(scope: 'quote' | 'customer', keyOrDbColumn: string): boolean {
    const field = this.getFieldConfig(scope, keyOrDbColumn);
    if (
      String(field?.type || '')
        .trim()
        .toLowerCase() === 'boolean'
    )
      return false;
    if (field && this.isCalculatedField(field)) return false;
    return field?.required === true;
  }

  getFieldLabel(
    scope: 'quote' | 'customer',
    keyOrDbColumn: string,
    fallback: string,
  ): string {
    return this.getFieldConfig(scope, keyOrDbColumn)?.label || fallback;
  }

  getRecordDisplayName(
    scope: 'quote' | 'customer',
    record: Record<string, any>,
  ): string {
    if (!record || this.isAnonymizedRecord(record)) return '';

    const roleField = this.getVisibleFieldMappingFields(scope).find((field) => {
      const role = String(field.displayRole || '').trim();
      return scope === 'quote'
        ? role === 'quoteTitle'
        : role === 'customerTitle';
    });
    const roleValue = roleField
      ? this.readMappedValue(record, roleField)
      : undefined;
    if (!this.isEmptyFieldValue(roleValue)) {
      return String(roleValue).trim();
    }

    const visibleFields = this.getVisibleFieldMappingFields(scope);
    for (const field of visibleFields) {
      const value = this.readMappedValue(record, field);
      if (!this.isEmptyFieldValue(value)) {
        return String(value).trim();
      }
    }

    return '';
  }

  getRecordValueByRole(
    scope: 'quote' | 'customer',
    record: Record<string, any>,
    displayRole: string,
  ): any {
    const role = String(displayRole || '').trim();
    if (!record || !role || this.isAnonymizedRecord(record)) return undefined;
    const roleFields = this.getFieldMappingFields(scope).filter(
      (field) => String(field.displayRole || '').trim() === role,
    );
    const roleField =
      role === 'quoteTotal'
        ? roleFields.find((field) => this.isCalculatedField(field)) ||
          roleFields[0]
        : roleFields[0];
    if (roleField && this.isCalculatedField(roleField)) {
      const calculatedValue = this.calculateMappedFieldValue(
        roleField,
        this.getFieldMappingFields(scope),
        record,
      );
      if (calculatedValue !== undefined) return calculatedValue;
    }
    return roleField ? this.readMappedValue(record, roleField) : undefined;
  }

  getRecordValueByFieldKey(
    scope: 'quote' | 'customer',
    record: Record<string, any>,
    fieldKey: string,
  ): any {
    const key = String(fieldKey || '').trim();
    if (!record || !key) return undefined;
    const field = this.getFieldConfig(scope, key);
    if (field && this.isCalculatedField(field)) {
      const calculated = this.calculateMappedFieldValue(
        field,
        this.getFieldMappingFields(scope),
        record,
      );
      if (calculated !== undefined) return calculated;
    }
    return field
      ? this.readMappedValue(record, field)
      : Object.prototype.hasOwnProperty.call(record, key)
        ? record[key]
        : undefined;
  }

  getMissingRequiredFields(
    scope: 'quote' | 'customer',
    source: Record<string, any>,
  ): string[] {
    this.applyBillingAddressChoice(scope, source);
    return this.getFieldMappingFields(scope)
      .filter(
        (field) =>
          !this.isTechnicalField(scope, field) &&
          !this.isLegacyCustomerOperatorField(scope, field) &&
          !field.billingAliasOf &&
          field.visible !== false &&
          !this.isCalculatedField(field) &&
          field.required === true &&
          String(field.type || '')
            .trim()
            .toLowerCase() !== 'boolean' &&
          this.matchesVisibleWhen(scope, field, source),
      )
      .filter((field) =>
        this.isEmptyFieldValue(this.readMappedValue(source, field)),
      )
      .map((field) => field.label || field.dbColumn || field.key);
  }

  applyFieldDefaults(
    scope: 'quote' | 'customer',
    target: Record<string, any>,
  ): void {
    this.getFieldMappingFields(scope).forEach((field) => {
      if (
        !field.dbColumn ||
        this.isTechnicalField(scope, field) ||
        field.visible === false ||
        this.isCalculatedField(field)
      ) {
        return;
      }
      if (!this.matchesVisibleWhen(scope, field, target)) {
        return;
      }

      const defaultValue = field.defaultValue;
      if (
        defaultValue === undefined ||
        defaultValue === null ||
        defaultValue === ''
      ) {
        return;
      }

      const currentValue = this.readMappedValue(target, field);
      if (!this.isEmptyFieldValue(currentValue)) {
        return;
      }

      target[field.dbColumn] = this.castDefaultValue(defaultValue, field);
      if (field.key && field.key !== field.dbColumn) {
        target[field.key] = target[field.dbColumn];
      }
    });
  }

  clearHiddenFieldValues(
    scope: 'quote' | 'customer',
    target: Record<string, any>,
  ): void {
    this.getFieldMappingFields(scope).forEach((field) => {
      if (
        !field.dbColumn ||
        this.isTechnicalField(scope, field) ||
        field.visible === false
      )
        return;
      if (this.matchesVisibleWhen(scope, field, target)) return;

      // A customer is unique even when it has data from more than one quote
      // type. Switching the visible customer section must not erase data that
      // belongs to a different type.
      if (
        scope === 'customer' &&
        String(field.visibleWhen?.field || '')
          .trim()
          .toLowerCase() === 'tipocliente'
      )
        return;

      target[field.dbColumn] = '';
      if (field.key && field.key !== field.dbColumn) {
        target[field.key] = '';
      }
    });
  }

  applyFieldMappingToPayload<T extends Record<string, any>>(
    scope: 'quote' | 'customer',
    payload: T,
    source: Record<string, any>,
  ): T {
    this.applyBillingAddressChoice(scope, source);
    const fields = this.getFieldMappingFields(scope);
    if (!fields.length) {
      return payload;
    }
    this.applyCalculatedFields(scope, source);

    const mappedPayload: Record<string, any> = {};
    [
      'numeroPreventivo',
      'numeroCliente',
      'codiceOperatore',
      'data',
      'complete',
      'tipoPreventivo',
      'tipoCliente',
      'stato',
    ].forEach((key) => {
      if (Object.prototype.hasOwnProperty.call(payload, key)) {
        mappedPayload[key] = payload[key];
      }
    });

    if (source['billingAddressSource'] !== undefined)
      mappedPayload['billingAddressSource'] = source['billingAddressSource'];
    if (source['billingAddressMigrationVersion'] !== undefined)
      mappedPayload['billingAddressMigrationVersion'] =
        source['billingAddressMigrationVersion'];
    fields.forEach((field) => {
      if (
        field.billingAliasOf ||
        !field.dbColumn ||
        this.isTechnicalField(scope, field) ||
        field.visible === false
      ) {
        return;
      }
      if (!this.matchesVisibleWhen(scope, field, source)) {
        return;
      }

      const value = this.readMappedValue(source, field);
      if (value !== undefined) {
        mappedPayload[field.dbColumn] = ['list', 'repeatable'].includes(
          field.type || '',
        )
          ? (decodeListArray(value) ?? value)
          : value;
      }
    });

    return mappedPayload as T;
  }

  getRecordValueForField(
    source: Record<string, any>,
    field: TenantFieldMappingFieldConfig,
  ): any {
    if (this.isAnonymizedRecord(source)) return undefined;
    return this.readMappedValue(source, field);
  }

  readonly isMappedAmountField = isMappedAmountField;

  getRecordDisplayValueForField(
    source: Record<string, any>,
    field: TenantFieldMappingFieldConfig,
  ): unknown {
    const value = this.getRecordValueForField(source, field);
    return isMappedAmountField(field) || this.isCalculatedField(field)
      ? formatMappedDecimal(value)
      : ['list', 'repeatable'].includes(field.type || '')
        ? (decodeListArray(value) ?? value)
        : value;
  }

  isAnonymizedRecord(record: Record<string, any> | null | undefined): boolean {
    if (!record) return false;
    if (record['anonymizedAt']) return true;
    const identifiers = [
      record['numeroCliente'],
      record['customerId'],
      record['numeroPreventivo'],
      record['customer']?.numeroCliente,
      record['appointment']?.numeroCliente,
      record['entityType'] === 'customer' ? record['targetKey'] : null,
    ];
    return identifiers.some((value) =>
      /^X-\d{6,}$/i.test(String(value ?? '').trim()),
    );
  }

  private calculateMappedFieldValue(
    field: TenantFieldMappingFieldConfig,
    fields: TenantFieldMappingFieldConfig[],
    source: Record<string, any>,
  ): number | undefined {
    const calculation = field.calculation || {};
    const mode = String(calculation.mode || '')
      .trim()
      .toLowerCase();
    if (!['sum', 'sum_minus', 'sum_with_vat', 'vat_amount'].includes(mode))
      return undefined;

    const sourceFields = this.parseCalculationSourceFields(
      calculation.sourceFields,
    );
    if (!sourceFields.length) return undefined;

    const read = (key: string) =>
      this.readCalculationSourceValue(source, fields, key);
    const normalize = (value: unknown) =>
      String(value ?? '')
        .trim()
        .toLowerCase();
    const subtotal = calculation.terms?.length
      ? calculation.terms.reduce((sum, term) => {
          if (
            term.whenField &&
            normalize(read(term.whenField)) !== normalize(term.whenValue)
          )
            return sum;
          const quantity = term.quantityField
            ? this.parseNumericValue(read(term.quantityField))
            : 1;
          return sum + this.parseNumericValue(read(term.field)) * quantity;
        }, 0)
      : sourceFields.reduce(
          (sum, key) => sum + this.parseNumericValue(read(key)),
          0,
        );

    let total = subtotal;
    if (mode === 'sum_minus') {
      const lastSourceField = sourceFields.at(-1)!;
      const lastValue = this.parseNumericValue(
        this.readCalculationSourceValue(source, fields, lastSourceField),
      );
      total = subtotal - 2 * lastValue;
    } else if (mode === 'sum_with_vat') {
      const vatRate = this.resolveVatRate(source, fields, calculation);
      total = subtotal * (1 + vatRate / 100);
    } else if (mode === 'vat_amount') {
      const vatRate = this.resolveVatRate(source, fields, calculation);
      total = subtotal * (vatRate / 100);
    }

    const factor = 10 ** MAPPED_DECIMALS;
    return Math.round((total + Number.EPSILON) * factor) / factor;
  }

  private resolveVatRate(
    source: Record<string, any>,
    fields: TenantFieldMappingFieldConfig[],
    calculation: TenantFieldCalculationConfig,
  ): number {
    const vatField = String(calculation.vatField || '').trim();
    if (vatField) {
      const rawVatValue = this.readCalculationSourceValue(
        source,
        fields,
        vatField,
      );
      const vatValueRates = this.parseVatValueRates(
        calculation.vatValueRates || calculation.vatRatesByValue,
      );
      const mappedRate =
        vatValueRates[
          String(rawVatValue || '')
            .trim()
            .toLowerCase()
        ];
      if (Number.isFinite(mappedRate)) {
        return mappedRate;
      }
      return this.parseNumericValue(rawVatValue);
    }

    return this.parseNumericValue(calculation.vatRate);
  }

  private parseVatValueRates(value: unknown): Record<string, number> {
    if (!value) return {};
    if (typeof value === 'object' && !Array.isArray(value)) {
      return Object.entries(value as Record<string, unknown>).reduce(
        (acc, [key, rate]) => {
          const normalizedKey = String(key || '')
            .trim()
            .toLowerCase();
          const normalizedRate = Number(rate);
          if (normalizedKey && Number.isFinite(normalizedRate)) {
            acc[normalizedKey] = normalizedRate;
          }
          return acc;
        },
        {} as Record<string, number>,
      );
    }

    return String(value || '')
      .split(/[,;\n]/)
      .map((item) => item.trim())
      .filter(Boolean)
      .reduce(
        (acc, item) => {
          const [key, rate] = item
            .split(/[:=]/)
            .map((part) => String(part || '').trim());
          const normalizedRate = Number(String(rate || '').replace(',', '.'));
          if (key && Number.isFinite(normalizedRate)) {
            acc[key.toLowerCase()] = normalizedRate;
          }
          return acc;
        },
        {} as Record<string, number>,
      );
  }

  private parseCalculationSourceFields(value: unknown): string[] {
    if (Array.isArray(value)) {
      return value.map((item) => String(item || '').trim()).filter(Boolean);
    }
    return String(value || '')
      .split(/[,;\n]/)
      .map((item) => item.trim())
      .filter(Boolean);
  }

  private readCalculationSourceValue(
    source: Record<string, any>,
    fields: TenantFieldMappingFieldConfig[],
    sourceField: string,
  ): any {
    const target = String(sourceField || '').trim();
    if (!target) return undefined;

    const mappedField = fields.find(
      (field) =>
        String(field.key || '').trim() === target ||
        String(field.dbColumn || '').trim() === target,
    );
    if (
      mappedField &&
      !this.isCalculationSourceVisible(mappedField, fields, source)
    )
      return undefined;
    const candidates = [target, mappedField?.dbColumn, mappedField?.key]
      .map((item) => String(item || '').trim())
      .filter(Boolean);

    for (const candidate of candidates) {
      if (Object.prototype.hasOwnProperty.call(source, candidate)) {
        return source[candidate];
      }
    }
    return undefined;
  }

  private parseNumericValue(value: unknown): number {
    if (Array.isArray(value)) {
      return value.reduce((sum, item) => sum + this.parseNumericValue(item), 0);
    }
    if (value === null || value === undefined || value === '') return 0;
    if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
    if (typeof value === 'boolean') return value ? 1 : 0;
    if (typeof value === 'object') return 0;

    const parsed = parseMappedNumericText(String(value));
    return Number.isFinite(parsed) ? parsed : 0;
  }

  private readMappedValue(
    source: Record<string, any>,
    field: TenantFieldMappingFieldConfig,
  ): any {
    if (!source) return undefined;
    if (Object.prototype.hasOwnProperty.call(source, field.dbColumn)) {
      return source[field.dbColumn];
    }
    if (Object.prototype.hasOwnProperty.call(source, field.key)) {
      return source[field.key];
    }
    return undefined;
  }

  private conditionValuesMatch(current: unknown, expected: unknown): boolean {
    const value = this.normalizeConditionValue(current);
    const target = this.normalizeConditionValue(expected);
    if (target === 'true') return value === 'true' || value === '1';
    if (target === 'false')
      return value === 'false' || value === '0' || value === '';
    return value === target;
  }

  private isCalculationSourceVisible(
    field: TenantFieldMappingFieldConfig,
    fields: TenantFieldMappingFieldConfig[],
    source: Record<string, any>,
    visited = new Set<string>(),
  ): boolean {
    const condition = field.visibleWhen;
    if (!condition?.field) return true;
    if (visited.has(field.key)) return false;
    visited.add(field.key);
    const parent = fields.find(
      (item) =>
        item.key === condition.field || item.dbColumn === condition.field,
    );
    if (
      parent &&
      !this.isCalculationSourceVisible(parent, fields, source, visited)
    )
      return false;
    const value =
      source[condition.field] ??
      (parent ? this.readMappedValue(source, parent) : undefined);
    return this.conditionValuesMatch(value, condition.value);
  }

  private matchesVisibleWhen(
    scope: 'quote' | 'customer',
    field: TenantFieldMappingFieldConfig,
    source: Record<string, any>,
    visited = new Set<string>(),
  ): boolean {
    const conditionField = String(field.visibleWhen?.field || '').trim();
    const conditionValue = String(field.visibleWhen?.value || '').trim();
    if (!conditionField) return true;

    if (visited.has(field.key)) return false;
    visited.add(field.key);
    const parent = this.getFieldConfig(scope, conditionField);
    if (parent && !this.matchesVisibleWhen(scope, parent, source, visited))
      return false;
    const sourceField = parent || {
      key: conditionField,
      dbColumn: conditionField,
      label: conditionField,
    };
    const currentValue = this.resolveVisibleWhenValue(
      scope,
      source,
      conditionField,
      sourceField,
    );

    return this.conditionValuesMatch(currentValue, conditionValue);
  }

  private resolveVisibleWhenValue(
    scope: 'quote' | 'customer',
    source: Record<string, any>,
    conditionField: string,
    sourceField: TenantFieldMappingFieldConfig,
  ): any {
    const candidates: unknown[] = [];
    const pushFieldValue = (key: string | undefined): void => {
      const normalizedKey = String(key || '').trim();
      if (!normalizedKey) return;
      if (Object.prototype.hasOwnProperty.call(source, normalizedKey)) {
        candidates.push(source[normalizedKey]);
      }
    };

    pushFieldValue(conditionField);
    pushFieldValue(sourceField.key);
    pushFieldValue(sourceField.dbColumn);

    const sourceRole = String(sourceField.displayRole || '').trim();
    if (
      scope === 'quote' &&
      (conditionField === 'tipoPreventivo' || sourceRole === 'quoteType')
    ) {
      const quoteTypeValue = this.getRecordValueByRole(
        'quote',
        source,
        'quoteType',
      );
      if (quoteTypeValue !== undefined) candidates.push(quoteTypeValue);
      pushFieldValue('tipoPreventivo');
    }

    return candidates.find((value) => value !== undefined && value !== null);
  }

  private normalizeConditionValue(value: unknown): string {
    return String(value ?? '')
      .trim()
      .toLowerCase();
  }

  private normalizeFieldLookup(value: unknown): string {
    return String(value || '')
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '');
  }

  private castDefaultValue(
    value: string,
    field: TenantFieldMappingFieldConfig,
  ): any {
    const type = String(field?.type || '')
      .trim()
      .toLowerCase();
    if (type === 'boolean') {
      const normalized = String(value).trim().toLowerCase();
      return ['1', 'true', 'si', 'sì', 'yes'].includes(normalized);
    }
    if (type === 'number' || type === 'money') {
      const parsed = this.parseNumericValue(value);
      return Number.isFinite(parsed) ? parsed : value;
    }
    return value;
  }

  private isEmptyFieldValue(value: any): boolean {
    if (value == null) return true;
    if (typeof value === 'string') return value.trim() === '';
    if (Array.isArray(value)) return value.length === 0;
    return false;
  }

  get email(): string {
    return this.authService.email || '';
  }

  get headers(): HttpHeaders {
    return new HttpHeaders({
      'Content-Type': 'application/json; charset=utf-8',
      Authorization: `Bearer ${this.token}`,
      'X-Tenant-Id': this.tenantService.tenant,
    });
  }

  logout(): void {
    this.clearTenantConfig();
    this.authService.logout();
  }
}

export function resolveApiBaseUrl(options: {
  forMobile: boolean;
  tenant: string;
  host: string;
  selectedCompanyServerUrl?: string | null;
}): string {
  return environment.apiUrl || environment.mobileDevApiUrl;
}
