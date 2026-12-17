import { downloadFile } from '../../shared/file-download';
import {businessDate, invoiceNumber} from '../../shared/entity-number-catalog';
import { ChangeDetectorRef, Component, ElementRef, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { ActivatedRoute, Router } from '@angular/router';
import { firstValueFrom, from, Subscription } from 'rxjs';
import JSZip from 'jszip';
import { GlobalService } from '../../service/global.service';
import { PopupServiceService } from '../../componenti/popup/popup-service.service';
import { inferRecipientTypeFromTaxIds, resolveCustomerTaxIdentifiers } from '../customer-tax-id.util';

interface InvoiceLine {
  id?: number;
  serviceCode?: string;
  description: string;
  unit?: string;
  quantity: number;
  unitPrice: number;
  unitPriceInput?: number;
  priceIncludesVat?: boolean;
  discountPercent: number;
  vatRate: number;
  vatNature: string;
  vatLegalReference?: string;
  lineSubtotal?: number;
  lineVat?: number;
  lineTotal?: number;
}

interface InvoicePayment {
  id: number;
  amount: number;
  paymentDate: string;
  method: string;
  reference?: string;
  notes?: string;
}

interface InvoiceInstallment {
  id?: number;
  installmentNumber: number;
  dueDate?: string;
  amount: number;
  paidAmount?: number;
  residualAmount?: number;
  status?: string;
  paymentMethod?: string;
  notes?: string;
}

interface Invoice {
  numberFormatVersion?: number;
  id?: number;
  direction?: 'outbound' | 'inbound';
  accountingDirection?: 'outbound' | 'inbound';
  number: string;
  year: number;
  series: string;
  status: string;
  type: string;
  issueDate: string;
  dueDate?: string;
  customerName: string;
  customerVatNumber: string;
  customerFiscalCode: string;
  customerAddress: string;
  customerCity: string;
  customerProvince: string;
  customerZip: string;
  customerCountry: string;
  customerSdiCode: string;
  customerPec: string;
  customerEmail?: string;
  requiresCompletion?: boolean;
  validationWarnings?: string[];
  customerRecipientType?: 'business' | 'pa' | 'private';
  customerId?: string;
  supplierId?: number | null;
  paymentTermId?: number | null;
  bankAccountId?: number | null;
  paymentMethod: string;
  paymentIban: string;
  notes: string;
  vatExigibility?: string;
  splitPayment?: boolean;
  stampDutyEnabled?: boolean;
  stampDutyAmount?: number;
  withholdingEnabled?: boolean;
  withholdingType?: string;
  withholdingReason?: string;
  withholdingRate?: number;
  withholdingAmount?: number;
  pensionFundEnabled?: boolean;
  pensionFundType?: string;
  pensionFundRate?: number;
  pensionFundAmount?: number;
  pensionFundVatRate?: number;
  pensionFundVatNature?: string;
  pensionFundLegalReference?: string;
  relatedInvoiceNumber?: string;
  relatedInvoiceId?: number | null;
  relatedInvoiceDate?: string;
  paReferenceType?: '' | 'order' | 'contract' | 'agreement' | 'reception';
  paDocumentId?: string;
  paDocumentDate?: string;
  paItemNumber?: string;
  paConventionCode?: string;
  paCup?: string;
  paCig?: string;
  creditNoteReason?: string;
  deliveryNoteRefs?: string | any[];
  subtotal?: number;
  vatTotal?: number;
  total?: number;
  provider?: string;
  providerStatus?: string;
  providerMessage?: string;
  providerInvoiceFilename?: string;
  sdiIdentification?: string;
  conservationStatus?: string;
  conservationMessage?: string;
  paymentStatus?: string;
  paidAmount?: number;
  residualAmount?: number;
  xmlFilename?: string;
  lastProviderSyncAt?: string;
  lines: InvoiceLine[];
  payments?: InvoicePayment[];
  installments?: InvoiceInstallment[];
  customerDocument?: { state: string; message?: string };
}

interface InvoiceEvent {
  id: number;
  eventType: string;
  status: string;
  direction: string;
  providerFilename: string;
  message?: string;
  receivedAt: string;
}

interface InvoiceCustomerOption {
  numeroCliente: string;
  label: string;
  raw: Record<string, any>;
}

interface DeliveryNoteLine extends InvoiceLine {
  unit: string;
  priceSpecified?: boolean;
  taxSpecified?: boolean;
  materialDeliveryItemId?: number | null;
}

interface DeliveryNote {
  id?: number;
  number: string;
  year: number;
  series: string;
  status: string;
  issueDate: string;
  customerId?: string;
  customerName: string;
  customerVatNumber: string;
  customerFiscalCode: string;
  customerAddress: string;
  customerCity: string;
  customerProvince: string;
  customerZip: string;
  customerCountry: string;
  destinationAddress: string;
  destinationCity: string;
  destinationProvince: string;
  destinationZip: string;
  destinationCountry: string;
  reason: string;
  transportBy: string;
  packages: number;
  weight: number;
  notes: string;
  materialDeliveryId?: number | null;
  sourceType?: 'manual' | 'material_delivery';
  includeInDeferredInvoice: boolean;
  showPrices: boolean;
  invoiceId?: number;
  lines: DeliveryNoteLine[];
}

interface Supplier {
  id: number;
  name: string;
  vatNumber?: string;
  fiscalCode?: string;
  address?: string;
  city?: string;
  province?: string;
  zip?: string;
  country?: string;
  email?: string;
  pec?: string;
  notes?: string;
}

interface PaymentScheduleItem {
  invoiceId: number;
  installmentId?: number | null;
  installmentNumber?: number | null;
  direction: 'outbound' | 'inbound';
  accountingDirection?: 'outbound' | 'inbound';
  number: string;
  series: string;
  type: string;
  subjectName: string;
  dueDate?: string;
  amount: number;
  paidAmount?: number;
  residualAmount?: number;
  status: string;
}

interface PaymentScheduleSummary {
  toCollect: number;
  toPay: number;
  collected: number;
  paid: number;
  residualCollect: number;
  residualPay: number;
  overdue: number;
}

interface EconomicBucket {
  count: number;
  subtotal: number;
  vatTotal: number;
  total: number;
  paidAmount: number;
  residualAmount: number;
}

interface EconomicMonthlyRow {
  month: string;
  revenue: number;
  costs: number;
  vatDebit: number;
  vatCredit: number;
  grossProfit: number;
}

interface EconomicSummary {
  period: {
    startDate: string;
    endDate: string;
  };
  outbound: EconomicBucket;
  inbound: EconomicBucket;
  overdue: {
    receivableCount: number;
    receivableAmount: number;
    payableCount: number;
    payableAmount: number;
  };
  totals: {
    revenue: number;
    costs: number;
    grossProfit: number;
    grossProfitRate: number;
    vatDebit: number;
    vatCredit: number;
    vatBalance: number;
    collected: number;
    paid: number;
    cashBalance: number;
    receivables: number;
    payables: number;
    netExposure: number;
  };
  monthly: EconomicMonthlyRow[];
  generatedAt: string;
}

interface InvoiceStatusReport {
  providerOutcome?: {
    code: string;
    label: string;
    severity: string;
  };
  providerStatus?: string;
  providerInvoiceFilename?: string;
  sdiIdentification?: string;
  conservationStatus?: string;
  conservationMessage?: string;
  providerMessage?: string;
  lastProviderSyncAt?: string;
  events?: Array<InvoiceEvent & { outcome?: { label: string; severity: string } }>;
}

interface InvoicePaymentTerm {
  id?: number;
  code: string;
  name: string;
  method: string;
  installmentCount: number;
  firstDueDays: number;
  intervalDays: number;
  endOfMonth: boolean;
  active: boolean;
  isDefault: boolean;
  notes?: string;
}

interface InvoiceBankAccount {
  id?: number;
  bankName: string;
  holder?: string;
  iban: string;
  bic?: string;
  active: boolean;
  isDefault: boolean;
  notes?: string;
}

interface InvoiceServiceItem {
  id?: number;
  code: string;
  name: string;
  description: string;
  unit: string;
  unitPrice: number;
  priceIncludesVat: boolean;
  vatRate: number;
  vatNature: string;
  active: boolean;
  notes?: string;
}

interface InvoiceCustomerVatProfile {
  code: string;
  label: string;
  vatRate: number;
  vatNature: string;
  splitPayment: boolean;
  vatExigibility: string;
}

interface InvoiceCustomerInvoiceDefaults {
  enabled: boolean;
  defaultServiceCode: string;
  descriptionTemplate: string;
  amountSource: 'service' | 'customerField' | 'fixed';
  amountField: string;
  fixedAmount: number;
  vatProfileSourceField: string;
  defaultVatProfileCode: string;
  vatProfiles: InvoiceCustomerVatProfile[];
}

interface UnsentSdiReminderSettings {
  enabled: boolean;
  emails: string[];
  days: number[];
}

interface InvoiceSeriesCatalog { series: { code: string; label: string }[]; defaults: Record<string, string>; }
interface InvoiceSettings {
  customerDocuments?: { mode: 'off' | 'sent' | 'all'; available: boolean };
  seriesCatalog?: InvoiceSeriesCatalog;
  paymentTerms: InvoicePaymentTerm[];
  bankAccounts: InvoiceBankAccount[];
  serviceItems: InvoiceServiceItem[];
  customerInvoiceDefaults?: InvoiceCustomerInvoiceDefaults;
  operationalHealth?: InvoiceOperationalHealth;
  unsentSdiReminders?: UnsentSdiReminderSettings;
}

interface InvoiceOperationalHealth {
  ready: boolean;
  managementRequired: boolean;
  errorCount: number;
  warningCount: number;
}

type InvoiceView = 'invoices' | 'payments' | 'ddt' | 'suppliers' | 'economics' | 'settings';
type EntityPageMode = 'list' | 'new' | 'detail';
type InvoiceListGroup = { key: string; label: string; items: Invoice[] };

@Component({
  selector: 'app-invoices',
  templateUrl: './invoices.component.html',
  styleUrl: './invoices.component.css',
})
export class InvoicesComponent implements OnInit, OnDestroy {
  readonly sharedEditor = 'invoices';
  activeSettingsEditor?: 'serviceItem' | 'paymentTerm';

  readonly realtimeResources = ["invoices","accounting"];
  refreshRealtimeData(): void | boolean | Promise<void | boolean> {
    if (this.activeView === 'settings') return;
    this.loadActiveViewData(true);
  }
  @ViewChild('invoiceEditor') private invoiceEditor?: ElementRef<HTMLElement>;
  private querySubscription?: Subscription;
  private pendingCustomerInvoiceId = '';
  invoiceSettingsLoaded = false;
  private draftSaveConfirmationTimeout?: ReturnType<typeof setTimeout>;
  private profilePrefillMessageTimeout?: ReturnType<typeof setTimeout>;

  invoices: Invoice[] = [];
  selected: Invoice = this.emptyInvoice();
  ddts: DeliveryNote[] = [];
  paymentSchedule: Invoice[] = [];
  paymentScheduleItems: PaymentScheduleItem[] = [];
  economicSummary: EconomicSummary | null = null;
  suppliers: Supplier[] = [];
  selectedDdt: DeliveryNote = this.emptyDdt();
  selectedSupplier: Supplier = this.emptySupplier();
  paymentTerms: InvoicePaymentTerm[] = [];
  bankAccounts: InvoiceBankAccount[] = [];
  serviceItems: InvoiceServiceItem[] = [];
  selectedPaymentTerm: InvoicePaymentTerm = this.emptyPaymentTerm();
  selectedBankAccount: InvoiceBankAccount = this.emptyBankAccount();
  selectedServiceItem: InvoiceServiceItem = this.emptyServiceItem();
  customerInvoiceDefaults: InvoiceCustomerInvoiceDefaults = this.emptyCustomerInvoiceDefaults();
  operationalHealth: InvoiceOperationalHealth | null = null;
  statusReport: InvoiceStatusReport | null = null;
  events: InvoiceEvent[] = [];
  xmlPreview = '';
  loading = false;
  saving = false;
  loadingSelectedDocument = false;
  private selectedDocumentUnavailable = false;
  private documentLoadGeneration = 0;
  private destroyed = false;
  private canStartMutation(): boolean {
    return !this.saving && !this.loadingSelectedDocument && !this.destroyed &&
      !(this.selectedDocumentUnavailable && this.pageMode === 'detail' && ['invoices','ddt'].includes(this.activeView));
  }
  error = '';
  success = '';
  draftSaveConfirmation = '';
  search = '';
  statusFilter = '';
  unsentSdiOnly = false;
  unsentSdiCount = 0;
  overdueSdiCount = 0;
  seriesCatalog: InvoiceSeriesCatalog = {
    series: [{ code: '', label: 'Numerazione ordinaria' }, { code: 'NC', label: 'Note di credito' }, { code: 'ND', label: 'Note di debito' }, { code: 'FD', label: 'Fatture differite' }, { code: 'PF', label: 'Proforma' }],
    defaults: { TD04: 'NC', TD08: 'NC', TD05: 'ND', TD09: 'ND', TD24: 'FD', TD25: 'FD', PF: 'PF' },
  };
  savingSeries = false;
  customerDocumentSettings: { mode: 'off' | 'sent' | 'all'; available: boolean } = { mode: 'sent', available: false };
  savingCustomerDocuments = false;
  saveCustomerDocumentSettings(): void {
    if (!this.invoiceSettingsLoaded || !this.canManageInvoiceSettings || !this.customerDocumentSettings.available || this.savingCustomerDocuments) return;
    this.savingCustomerDocuments = true;
    this.error = ''; this.success = '';
    this.http.post<{ mode: 'off' | 'sent' | 'all'; available: boolean }>(this.global.url + 'invoices/settings/customer-documents/save', { mode: this.customerDocumentSettings.mode }).subscribe({
      next: config => { this.customerDocumentSettings = config; this.savingCustomerDocuments = false; this.success = 'Archiviazione PDF fatture salvata. I documenti esistenti verranno riallineati automaticamente.'; },
      error: error => { this.savingCustomerDocuments = false; this.error = this.errorText(error); },
    });
  }
  seriesForType(type: string): string {
    return this.seriesCatalog.defaults[type] ?? ({ TD04: 'NC', TD08: 'NC', TD05: 'ND', TD09: 'ND', TD24: 'FD', TD25: 'FD', PF: 'PF' } as Record<string, string>)[type] ?? '';
  }
  addSeries(): void { if (this.canManageInvoiceSettings) this.seriesCatalog.series.push({ code: '', label: '' }); }
  saveSeries(): void {
    if (!this.canManageInvoiceSettings || this.savingSeries) return;
    this.savingSeries = true;
    this.http.post<InvoiceSeriesCatalog>(this.global.url + 'invoices/settings/series/save', this.seriesCatalog).subscribe({
      next: config => { this.seriesCatalog = config; this.savingSeries = false; this.success = 'Serie di numerazione salvate'; },
      error: error => { this.savingSeries = false; this.error = this.errorText(error); },
    });
  }
  private rememberLocalSeries(invoice: Invoice): void {
    const code = invoice.series || '';
    if (!this.seriesCatalog.series.some(item => item.code.toUpperCase() === code.toUpperCase())) this.seriesCatalog.series.push({ code, label: code });
  }

  unsentReminderEnabled = false;
  unsentReminderEmails = '';
  unsentReminderDays = '2, 5, 10, 11, 12';
  savingUnsentReminders = false;
  directionFilter = 'outbound';
  documentKindFilter = '';
  customers: InvoiceCustomerOption[] = [];
  selectedCustomerCode = '';
  customerQuery = '';
  customerPickerOpen = false;
  sendEmailRecipient = '';
  selectedDdtCustomerCode = '';
  ddtCustomerQuery = '';
  ddtCustomerPickerOpen = false;
  ddtSearch = '';
  ddtStatusFilter = '';
  selectedDdtIds: number[] = [];
  scheduleDirection = '';
  scheduleStatus = 'open';
  scheduleSearch = '';
  economicFrom = `${new Date().getFullYear()}-01-01`;
  economicTo = new Date().toISOString().slice(0, 10);
  supplierSearch = '';
  activeView: InvoiceView = 'invoices';
  pageMode: EntityPageMode = 'list';
  showInvoiceArchive = false;
  showDdtArchive = false;

  readonly statuses = [
    { key: '', label: 'Tutte' },
    { key: 'draft', label: 'Bozze' },
    { key: 'issued', label: 'Emesse' },
    { key: 'sent', label: 'Inviate' },
    { key: 'delivered', label: 'Consegnate' },
    { key: 'not_delivered', label: 'Mancata consegna' },
    { key: 'deadline_expired', label: 'Decorrenza termini' },
    { key: 'refused', label: 'Rifiutate dal destinatario' },
    { key: 'rejected', label: 'Scartate' },
    { key: 'paid', label: 'Pagate' },
    { key: 'received', label: 'Ricevute' },
  ];

  readonly documentKindOptions = [
    { key: '', label: 'Tutti i documenti' },
    { key: 'invoice', label: 'Solo fatture' },
    { key: 'credit-note', label: 'Note credito' },
    { key: 'debit-note', label: 'Note debito' },
  ];

  readonly scheduleStatusOptions = [
    { key: 'open', label: 'Aperte' },
    { key: 'overdue', label: 'Scadute' },
    { key: 'partial', label: 'Parziali' },
    { key: 'paid', label: 'Saldate' },
    { key: 'all', label: 'Tutte' },
  ];

  readonly documentTypes = [
    { key: 'TD01', label: 'TD01 Fattura' },
    { key: 'TD02', label: 'TD02 Acconto/anticipo fattura' },
    { key: 'TD03', label: 'TD03 Acconto/anticipo parcella' },
    { key: 'TD04', label: 'TD04 Nota credito' },
    { key: 'TD05', label: 'TD05 Nota debito' },
    { key: 'TD06', label: 'TD06 Parcella' },
    { key: 'TD24', label: 'TD24 Fattura differita' },
    { key: 'TD25', label: 'TD25 Differita triangolare' },
    { key: 'TD26', label: 'TD26 Beni ammortizzabili' },
    { key: 'TD27', label: 'TD27 Autoconsumo/cessioni gratuite' },
    { key: 'TD16', label: 'TD16 Integrazione reverse charge interno' },
    { key: 'TD17', label: 'TD17 Integrazione servizi esteri' },
    { key: 'TD18', label: 'TD18 Integrazione acquisto beni UE' },
    { key: 'TD19', label: 'TD19 Integrazione beni art.17 c.2' },
    { key: 'PF', label: 'Proforma' },
  ];

  readonly paymentMethods = [
    { key: '', label: 'Non indicato' },
    { key: 'MP05', label: 'Bonifico' },
    { key: 'MP01', label: 'Contanti' },
    { key: 'MP08', label: 'Carta' },
    { key: 'MP12', label: 'RIBA' },
  ];

  readonly vatNatures = [
    { key: '', label: 'Nessuna' },
    { key: 'N1', label: 'N1 escluse ex art. 15' },
    { key: 'N2.1', label: 'N2.1 non soggette artt. 7-7-septies' },
    { key: 'N2.2', label: 'N2.2 non soggette altri casi' },
    { key: 'N3.1', label: 'N3.1 non imponibili esportazioni' },
    { key: 'N3.2', label: 'N3.2 non imponibili cessioni intracomunitarie' },
    { key: 'N3.3', label: 'N3.3 non imponibili San Marino' },
    { key: 'N3.4', label: 'N3.4 operazioni assimilate esportazioni' },
    { key: 'N3.5', label: 'N3.5 dichiarazione intento' },
    { key: 'N3.6', label: 'N3.6 altre non imponibili' },
    { key: 'N4', label: 'N4 esenti' },
    { key: 'N5', label: 'N5 regime del margine' },
    { key: 'N6.1', label: 'N6.1 reverse charge rottami' },
    { key: 'N6.2', label: 'N6.2 reverse charge oro e argento' },
    { key: 'N6.3', label: 'N6.3 reverse charge subappalto edilizia' },
    { key: 'N6.4', label: 'N6.4 reverse charge fabbricati' },
    { key: 'N6.5', label: 'N6.5 reverse charge cellulari' },
    { key: 'N6.6', label: 'N6.6 reverse charge elettronica' },
    { key: 'N6.7', label: 'N6.7 reverse charge edilizia' },
    { key: 'N6.8', label: 'N6.8 reverse charge energia' },
    { key: 'N6.9', label: 'N6.9 reverse charge altri casi' },
    { key: 'N7', label: 'N7 IVA assolta in altro Stato UE' },
  ];

  readonly vatLegalReferences: Readonly<Record<string, string>> = {
    N1: 'Art. 15 DPR 633/1972',
    'N2.1': 'Artt. da 7 a 7-septies DPR 633/1972',
    'N2.2': 'Operazione non soggetta ad IVA - altri casi',
    'N3.1': 'Art. 8 DPR 633/1972',
    'N3.2': 'Art. 41 DL 331/1993',
    'N3.3': 'Art. 71 DPR 633/1972',
    'N3.4': 'Art. 8-bis DPR 633/1972',
    'N3.5': 'Art. 8, comma 1, lett. c), DPR 633/1972',
    'N3.6': 'Operazione non imponibile - altri casi',
    N4: 'Art. 10 DPR 633/1972',
    N5: 'Art. 36 DL 41/1995',
    'N6.1': 'Art. 74, commi 7 e 8, DPR 633/1972',
    'N6.2': 'Art. 17, comma 5, DPR 633/1972',
    'N6.3': 'Art. 17, comma 6, lett. a), DPR 633/1972',
    'N6.4': 'Art. 17, comma 6, lett. a-bis), DPR 633/1972',
    'N6.5': 'Art. 17, comma 6, lett. b), DPR 633/1972',
    'N6.6': 'Art. 17, comma 6, lett. c), DPR 633/1972',
    'N6.7': 'Art. 17, comma 6, lett. a-ter), DPR 633/1972',
    'N6.8': 'Art. 17, comma 6, lett. d-bis), d-ter) e d-quater), DPR 633/1972',
    'N6.9': 'Inversione contabile - altri casi',
    N7: 'IVA assolta in altro Stato UE',
  };

  constructor(
    private http: HttpClient,
    private route: ActivatedRoute,
    private router: Router,
    private changeDetector: ChangeDetectorRef,
    public global: GlobalService,
    private appDialog: PopupServiceService,
  ) {}

  ngOnInit(): void {
    if (!this.global.isFeatureAvailableInApp('invoices')) {
      this.error = 'Modulo fatture non ancora disponibile.';
      return;
    }

    this.querySubscription = this.route.queryParamMap.subscribe((params) => {
      this.activeView = this.normalizeView(params.get('view'));
      this.pageMode = this.normalizePageMode(params.get('mode'));
      const direction = params.get('direction') || '';
      if (this.activeView === 'invoices') {
        this.directionFilter = direction === 'inbound' ? 'inbound' : 'outbound';
      } else if (this.activeView === 'payments') {
        this.scheduleDirection = ['outbound', 'inbound'].includes(direction) ? direction : '';
      }
      this.pendingCustomerInvoiceId = params.get('fromCustomer') === '1'
        ? String(params.get('customerId') || '').trim()
        : '';
      this.loadActiveViewData();
      this.startPendingInvoiceFromCustomer();
    });

    this.global.loadTenantConfig(true, { showError: false }).finally(() => {
      if (this.global.hasTenantFeature('customers')) {
        this.loadCustomers();
      } else {
        this.customers = [];
      }
      this.loadSuppliers();
      this.loadInvoiceSettings();
    });
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.documentLoadGeneration++;
    this.querySubscription?.unsubscribe();
    if (this.draftSaveConfirmationTimeout) clearTimeout(this.draftSaveConfirmationTimeout);
    if (this.profilePrefillMessageTimeout) clearTimeout(this.profilePrefillMessageTimeout);
  }

  back(): void {
    this.router.navigateByUrl('/homeAdmin');
  }

  get viewTitle(): string {
    if (this.activeView === 'invoices' && this.pageMode === 'new') {
      return this.selected.type === 'PF' ? 'Nuova proforma' : (this.directionFilter === 'inbound' ? 'Nuova fattura acquisto' : 'Nuova fattura vendita');
    }
    if (this.activeView === 'invoices' && this.pageMode === 'detail') return 'Scheda fattura';
    if (this.activeView === 'ddt' && this.pageMode === 'new') return 'Nuovo DDT';
    if (this.activeView === 'ddt' && this.pageMode === 'detail') return 'Scheda DDT';
    if (this.activeView === 'suppliers' && this.pageMode === 'new') return 'Nuovo fornitore';
    if (this.activeView === 'suppliers' && this.pageMode === 'detail') return 'Scheda fornitore';
    if (this.activeView === 'economics') return 'Cruscotto economico';
    if (this.activeView === 'payments') return 'Pagamenti e scadenziario';
    if (this.activeView === 'ddt') return 'Documenti di trasporto';
    if (this.activeView === 'suppliers') return 'Fornitori';
    if (this.activeView === 'settings') return 'Impostazioni fatture';
    return this.directionFilter === 'inbound' ? 'Fatture acquisto' : 'Fatture vendita';
  }

  isInbound(invoice: Partial<Invoice> = this.selected): boolean {
    return invoice?.direction === 'inbound';
  }

  invoiceSearchPlaceholder(): string {
    if (this.directionFilter === 'inbound') return 'Cerca numero, fornitore, P.IVA';
    if (this.directionFilter === 'outbound') return 'Cerca numero, cliente, P.IVA';
    return 'Cerca numero, cliente/fornitore, P.IVA';
  }

  partyTitle(invoice: Partial<Invoice> = this.selected): string {
    return this.isInbound(invoice) || this.isSelfInvoice(invoice) ? 'Fornitore' : 'Cliente';
  }

  partySearchLabel(): string {
    return `Cerca ${this.partyTitle().toLowerCase()}`;
  }

  partySearchPlaceholder(): string {
    return this.isInbound() || this.isSelfInvoice()
      ? 'Scrivi nome, P.IVA o codice fiscale fornitore'
      : 'Scrivi nome, numero cliente, P.IVA o codice fiscale';
  }

  canSearchInvoiceParty(): boolean {
    return this.isInbound() || this.isSelfInvoice() || this.global.hasTenantFeature('customers');
  }

  partyFallback(invoice: Partial<Invoice> = this.selected): string {
    return `${this.partyTitle(invoice)} non indicato`;
  }

  invoiceListGroups(): InvoiceListGroup[] {
    const invoices = this.visibleInvoices();
    const normalOutbound = invoices.filter((invoice) =>
      !this.isInbound(invoice) && !this.isProforma(invoice) && !this.isCreditOrDebitNote(invoice)
    );
    const creditNotesOutbound = invoices.filter((invoice) => !this.isInbound(invoice) && this.isCreditNote(invoice));
    const debitNotesOutbound = invoices.filter((invoice) => !this.isInbound(invoice) && this.isDebitNote(invoice));
    const proformas = invoices.filter((invoice) => !this.isInbound(invoice) && this.isProforma(invoice));
    const normalInbound = invoices.filter((invoice) => this.isInbound(invoice) && !this.isCreditOrDebitNote(invoice));
    const creditNotesInbound = invoices.filter((invoice) => this.isInbound(invoice) && this.isCreditNote(invoice));
    const debitNotesInbound = invoices.filter((invoice) => this.isInbound(invoice) && this.isDebitNote(invoice));

    return [
      { key: 'outbound', label: 'Fatture vendita', items: normalOutbound },
      { key: 'outbound-credit-notes', label: 'Note credito vendita', items: creditNotesOutbound },
      { key: 'outbound-debit-notes', label: 'Note debito vendita', items: debitNotesOutbound },
      { key: 'proformas', label: 'Proforme', items: proformas },
      { key: 'inbound', label: 'Fatture acquisto', items: normalInbound },
      { key: 'inbound-credit-notes', label: 'Note credito acquisto', items: creditNotesInbound },
      { key: 'inbound-debit-notes', label: 'Note debito acquisto', items: debitNotesInbound },
    ].filter((group) => group.items.length);
  }

  trackStableInteractiveItem(index: number, item: any): string | number {
    return item?.id ?? item?.key ?? item?.numeroCliente ?? item?.code ?? item?.name ?? index;
  }

  filteredInvoicesByDocumentKind(): Invoice[] {
    if (this.documentKindFilter === 'invoice') {
      return this.invoices.filter((invoice) => !this.isProforma(invoice) && !this.isCreditOrDebitNote(invoice));
    }
    if (this.documentKindFilter === 'credit-note') {
      return this.invoices.filter((invoice) => this.isCreditNote(invoice));
    }
    if (this.documentKindFilter === 'debit-note') {
      return this.invoices.filter((invoice) => this.isDebitNote(invoice));
    }
    return this.invoices;
  }

  visibleInvoices(): Invoice[] {
    const archived = new Set(['paid', 'rejected', 'cancelled']);
    return this.filteredInvoicesByDocumentKind().filter((invoice) =>
      this.showInvoiceArchive ? archived.has(invoice.status) : !archived.has(invoice.status),
    );
  }

  get invoiceVisibleCount(): number {
    return this.visibleInvoices().length;
  }

  visibleDdts(): DeliveryNote[] {
    const archived = new Set(['invoiced', 'cancelled']);
    return this.ddts.filter((ddt) => this.showDdtArchive ? archived.has(ddt.status) : !archived.has(ddt.status));
  }

  closeEntityPage(): void {
    this.clearProfilePrefillMessage();
    this.pageMode = 'list';
    this.updatePageModeRoute('list');
  }

  toggleArchive(): void {
    if (this.activeView === 'invoices') {
      this.showInvoiceArchive = !this.showInvoiceArchive;
      if (this.unsentSdiOnly) {
        this.unsentSdiOnly = false;
        this.loadInvoices();
      }
    }
    if (this.activeView === 'ddt') this.showDdtArchive = !this.showDdtArchive;
  }

  private updatePageModeRoute(mode: EntityPageMode, entityId?: number, preserveScrollY?: number): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { mode: mode === 'list' ? null : mode, entityId: entityId || null },
      queryParamsHandling: 'merge',
    }).then(() => {
      if (preserveScrollY === undefined || typeof window === 'undefined') return;
      window.requestAnimationFrame(() => window.scrollTo({ top: preserveScrollY, behavior: 'auto' }));
    });
  }

  isCreditOrDebitNote(invoice: Partial<Invoice>): boolean {
    return ['TD04', 'TD05'].includes(this.stringValue(invoice.type).toUpperCase());
  }

  isCreditNote(invoice: Partial<Invoice>): boolean {
    return this.stringValue(invoice.type).toUpperCase() === 'TD04';
  }

  isDebitNote(invoice: Partial<Invoice>): boolean {
    return this.stringValue(invoice.type).toUpperCase() === 'TD05';
  }

  scheduleSubjectFallback(item: PaymentScheduleItem): string {
    return item.direction === 'inbound' ? 'Fornitore non indicato' : 'Cliente non indicato';
  }

  setView(view: InvoiceView, direction?: string): void {
    const queryParams: Record<string, string | null> = { view, direction: null, mode: null, entityId: null };
    if (direction) queryParams['direction'] = direction;
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams,
      queryParamsHandling: 'merge',
    });
  }

  private normalizeView(value: string | null): InvoiceView {
    if (value === 'payments' || value === 'ddt' || value === 'suppliers' || value === 'economics' || value === 'settings') return value;
    return 'invoices';
  }

  private normalizePageMode(value: string | null): EntityPageMode {
    return value === 'new' || value === 'detail' ? value : 'list';
  }

  private loadActiveViewData(silent = false): void {
    if (this.activeView === 'invoices') {
      this.loadInvoices(silent);
      return;
    }
    if (this.activeView === 'payments') {
      this.loadPaymentSchedule();
      return;
    }
    if (this.activeView === 'economics') {
      this.loadEconomicSummary(silent);
      return;
    }
    if (this.activeView === 'ddt') {
      this.loadDdts(silent);
      return;
    }
    if (this.activeView === 'settings') {
      this.loadInvoiceSettings();
      return;
    }
    this.loadSuppliers();
  }

  emptyInvoice(): Invoice {
    const now = new Date();
    return {
      numberFormatVersion: 1,
      number: '',
      year: now.getFullYear(),
      series: '',
      status: 'draft',
      direction: 'outbound',
      type: 'TD01',
      issueDate: businessDate(now),
      dueDate: '',
      customerName: '',
      customerVatNumber: '',
      customerFiscalCode: '',
      customerAddress: '',
      customerCity: '',
      customerProvince: '',
      customerZip: '',
      customerCountry: 'IT',
      customerSdiCode: '',
      customerPec: '',
      customerEmail: '',
      customerRecipientType: 'business',
      customerId: '',
      supplierId: null,
      paymentTermId: null,
      bankAccountId: null,
      paymentMethod: 'MP05',
      paymentIban: '',
      notes: '',
      vatExigibility: 'I',
      splitPayment: false,
      stampDutyEnabled: false,
      stampDutyAmount: 2,
      withholdingEnabled: false,
      withholdingType: 'RT01',
      withholdingReason: 'A',
      withholdingRate: 0,
      withholdingAmount: 0,
      pensionFundEnabled: false,
      pensionFundType: 'TC01',
      pensionFundRate: 0,
      pensionFundAmount: 0,
      pensionFundVatRate: 22,
      pensionFundVatNature: '',
      pensionFundLegalReference: '',
      relatedInvoiceNumber: '',
      relatedInvoiceId: null,
      relatedInvoiceDate: '',
      paReferenceType: '',
      paDocumentId: '',
      paDocumentDate: '',
      paItemNumber: '',
      paConventionCode: '',
      paCup: '',
      paCig: '',
      creditNoteReason: '',
      lines: [this.emptyLine()],
      payments: [],
      installments: [],
    };
  }

  emptyLine(): InvoiceLine {
    return {
      serviceCode: '',
      description: '',
      unit: 'pz',
      quantity: 1,
      unitPrice: 0,
      unitPriceInput: 0,
      priceIncludesVat: false,
      discountPercent: 0,
      vatRate: 22,
      vatNature: '',
      vatLegalReference: '',
    };
  }

  emptyDdt(): DeliveryNote {
    const now = new Date();
    return {
      number: '',
      year: now.getFullYear(),
      series: 'DDT',
      status: 'draft',
      issueDate: now.toISOString().slice(0, 10),
      customerName: '',
      customerVatNumber: '',
      customerFiscalCode: '',
      customerAddress: '',
      customerCity: '',
      customerProvince: '',
      customerZip: '',
      customerCountry: 'IT',
      destinationAddress: '',
      destinationCity: '',
      destinationProvince: '',
      destinationZip: '',
      destinationCountry: 'IT',
      reason: 'Vendita',
      transportBy: '',
      packages: 0,
      weight: 0,
      notes: '',
      includeInDeferredInvoice: true,
      showPrices: false,
      lines: [this.emptyDdtLine()],
    };
  }

  emptyDdtLine(): DeliveryNoteLine {
    return {
      ...this.emptyLine(),
      unit: 'pz',
      priceSpecified: true,
      taxSpecified: true,
    };
  }

  emptySupplier(): Supplier {
    return {
      id: 0,
      name: '',
      vatNumber: '',
      fiscalCode: '',
      address: '',
      city: '',
      province: '',
      zip: '',
      country: 'IT',
      email: '',
      pec: '',
      notes: '',
    };
  }

  emptyPaymentTerm(): InvoicePaymentTerm {
    return {
      code: '',
      name: '',
      method: 'MP05',
      installmentCount: 1,
      firstDueDays: 30,
      intervalDays: 30,
      endOfMonth: false,
      active: true,
      isDefault: false,
      notes: '',
    };
  }

  emptyBankAccount(): InvoiceBankAccount {
    return {
      bankName: '',
      holder: '',
      iban: '',
      bic: '',
      active: true,
      isDefault: false,
      notes: '',
    };
  }

  emptyServiceItem(): InvoiceServiceItem {
    return {
      code: '',
      name: '',
      description: '',
      unit: 'pz',
      unitPrice: 0,
      priceIncludesVat: false,
      vatRate: 22,
      vatNature: '',
      active: true,
      notes: '',
    };
  }

  emptyCustomerInvoiceDefaults(): InvoiceCustomerInvoiceDefaults {
    return {
      enabled: true,
      defaultServiceCode: 'SERVIZIO',
      descriptionTemplate: 'Servizio rif. cliente {{numeroCliente}}',
      amountSource: 'service',
      amountField: '',
      fixedAmount: 0,
      vatProfileSourceField: 'customerVatProfile',
      defaultVatProfileCode: 'N',
      vatProfiles: [
        {
          code: 'N',
          label: 'Normale IVA 22%',
          vatRate: 22,
          vatNature: '',
          splitPayment: false,
          vatExigibility: 'I',
        },
        {
          code: 'RC',
          label: 'Reverse charge N6.7',
          vatRate: 0,
          vatNature: 'N6.7',
          splitPayment: false,
          vatExigibility: 'I',
        },
        {
          code: 'SP',
          label: 'Split payment',
          vatRate: 22,
          vatNature: '',
          splitPayment: true,
          vatExigibility: 'S',
        },
      ],
    };
  }

  loadInvoices(silent = false): void {
    if (!silent) { this.loading = true; this.error = ''; }
    if (this.directionFilter === 'outbound') this.loadUnsentSdiSummary();
    const params = new URLSearchParams();
    if (this.unsentSdiOnly && this.directionFilter === 'outbound') params.set('unsentSdi', '1');
    if (this.statusFilter) params.set('status', this.statusFilter);
    if (this.directionFilter) params.set('direction', this.directionFilter);
    if (this.search.trim()) params.set('search', this.search.trim());
    const suffix = params.toString() ? `?${params.toString()}` : '';
    this.http.get<Invoice[]>(this.global.url + 'invoices/getAll' + suffix).subscribe({
      next: (res) => {
        this.invoices = res || [];
        this.loading = false;
        const entityId = Number(this.route.snapshot.queryParamMap.get('entityId') || 0);
        if (!silent && this.activeView === 'invoices' && this.pageMode === 'detail' && entityId && Number(this.selected.id || 0) !== entityId) {
          const target = this.invoices.find((item) => Number(item.id) === entityId);
          if (target) this.selectInvoice(target);
        }
      },
      error: (err) => {
        this.loading = false;
        this.error = err?.error?.error || 'Errore caricamento fatture';
      },
    });
  }

  loadUnsentSdiSummary(): void {
    this.http.get<{ count: number; overdueCount: number }>(this.global.url + 'invoices/unsent-sdi-summary').subscribe({
      next: (summary) => {
        this.unsentSdiCount = Number(summary?.count) || 0;
        this.overdueSdiCount = Number(summary?.overdueCount) || 0;
      },
      error: () => { this.unsentSdiCount = 0; this.overdueSdiCount = 0; },
    });
  }

  onInvoiceStatusFilterChange(): void {
    this.unsentSdiOnly = false;
    this.loadInvoices();
  }

  toggleUnsentSdiFilter(): void {
    this.unsentSdiOnly = !this.unsentSdiOnly;
    this.statusFilter = '';
    this.documentKindFilter = '';
    this.search = '';
    this.showInvoiceArchive = false;
    this.loadInvoices();
  }

  private applyUnsentReminderSettings(config?: UnsentSdiReminderSettings): void {
    this.unsentReminderEnabled = config?.enabled === true;
    this.unsentReminderEmails = (config?.emails || []).join('\n');
    this.unsentReminderDays = (config?.days || [2, 5, 10, 11, 12]).join(', ');
  }

  saveUnsentSdiReminders(): void {
    if (!this.canManageInvoiceSettings || this.savingUnsentReminders) return;
    this.savingUnsentReminders = true;
    this.error = '';
    this.success = '';
    this.http.post<UnsentSdiReminderSettings>(this.global.url + 'invoices/settings/unsent-sdi-reminders/save', {
      enabled: this.unsentReminderEnabled, emails: this.unsentReminderEmails, days: this.unsentReminderDays,
    }).subscribe({
      next: (config) => {
        this.applyUnsentReminderSettings(config);
        this.savingUnsentReminders = false;
        this.success = 'Promemoria fatture non inviate allo SdI salvati';
        this.loadUnsentSdiSummary();
      },
      error: (error) => { this.savingUnsentReminders = false; this.error = this.errorText(error); },
    });
  }

  loadCustomers(): void {
    this.http.get<any[]>(this.global.url + 'customers/getAll').subscribe({
      next: (res) => {
        this.customers = (Array.isArray(res) ? res : []).map((customer) => this.toCustomerOption(customer));
        this.syncCustomerQueryFromSelection();
        this.syncDdtCustomerQueryFromSelection();
        this.startPendingInvoiceFromCustomer();
      },
      error: () => {
        this.customers = [];
      },
    });
  }

  loadDdts(silent = false): void {
    const params = new URLSearchParams();
    if (this.ddtStatusFilter) params.set('status', this.ddtStatusFilter);
    if (this.ddtSearch.trim()) params.set('search', this.ddtSearch.trim());
    const suffix = params.toString() ? `?${params.toString()}` : '';
    this.http.get<DeliveryNote[]>(this.global.url + 'invoices/ddt/getAll' + suffix).subscribe({
      next: (res) => {
        this.ddts = res || [];
        const entityId = Number(this.route.snapshot.queryParamMap.get('entityId') || 0);
        if (!silent && this.pageMode === 'detail' && entityId && Number(this.selectedDdt.id || 0) !== entityId) {
          const target = this.ddts.find((item) => Number(item.id) === entityId);
          if (target) this.selectDdt(target);
        }
      },
      error: (err) => {
        this.error = this.errorText(err);
      },
    });
  }

  loadPaymentSchedule(): void {
    const params = new URLSearchParams();
    if (this.scheduleDirection) params.set('direction', this.scheduleDirection);
    if (this.scheduleStatus === 'overdue') {
      params.set('overdue', 'true');
    } else if (this.scheduleStatus) {
      params.set('paymentStatus', this.scheduleStatus);
    }
    const suffix = params.toString() ? `?${params.toString()}` : '';
    this.http.get<Invoice[]>(this.global.url + 'invoices/payment-schedule' + suffix).subscribe({
      next: (res) => {
        this.paymentSchedule = res || [];
      },
      error: (err) => {
        this.error = this.errorText(err);
      },
    });
    this.http.get<PaymentScheduleItem[]>(this.global.url + 'invoices/payment-schedule-items' + suffix).subscribe({
      next: (res) => {
        this.paymentScheduleItems = res || [];
      },
      error: () => {
        this.paymentScheduleItems = [];
      },
    });
  }

  filteredPaymentScheduleItems(): PaymentScheduleItem[] {
    const query = this.normalizeSearch(this.scheduleSearch);
    if (!query) return this.paymentScheduleItems;
    return this.paymentScheduleItems.filter((item) => {
      const text = [
        item.series,
        item.number,
        item.type,
        item.subjectName,
        item.installmentNumber ? `rata ${item.installmentNumber}` : 'saldo',
        item.dueDate,
        item.status,
      ].join(' ');
      return this.normalizeSearch(text).includes(query);
    });
  }

  scheduleSummary(): PaymentScheduleSummary {
    return this.filteredPaymentScheduleItems().reduce(
      (summary, item) => {
        const amount = Number(item.amount || 0);
        const paidAmount = Number(item.paidAmount || 0);
        const residualAmount = this.scheduleResidual(item);
        const sign = this.isCreditNote(item) ? -1 : 1;
        if ((item.accountingDirection || item.direction) === 'inbound') {
          summary.toPay = this.round(summary.toPay + sign * amount);
          summary.paid = this.round(summary.paid + sign * paidAmount);
          summary.residualPay = this.round(summary.residualPay + sign * residualAmount);
        } else {
          summary.toCollect = this.round(summary.toCollect + sign * amount);
          summary.collected = this.round(summary.collected + sign * paidAmount);
          summary.residualCollect = this.round(summary.residualCollect + sign * residualAmount);
        }
        if (!this.isCreditNote(item) && this.isScheduleOverdue(item)) {
          summary.overdue = this.round(summary.overdue + residualAmount);
        }
        return summary;
      },
      {
        toCollect: 0,
        toPay: 0,
        collected: 0,
        paid: 0,
        residualCollect: 0,
        residualPay: 0,
        overdue: 0,
      },
    );
  }

  scheduleResidual(item: PaymentScheduleItem): number {
    const amount = Number(item.amount || 0);
    const paidAmount = Number(item.paidAmount || 0);
    return this.round(Number(item.residualAmount ?? Math.max(amount - paidAmount, 0)));
  }

  scheduleReference(item: PaymentScheduleItem): string {
    const number = invoiceNumber(item);
    const installment = item.installmentNumber ? ` - rata ${item.installmentNumber}` : '';
    return `${item.type || 'Documento'} ${number}${installment}`;
  }

  scheduleDebitAmount(item: PaymentScheduleItem): number {
    const debit = (item.accountingDirection || item.direction) === 'inbound' ? !this.isCreditNote(item) : this.isCreditNote(item);
    return debit ? Number(item.amount || 0) : 0;
  }

  scheduleCreditAmount(item: PaymentScheduleItem): number {
    const credit = (item.accountingDirection || item.direction) === 'outbound' ? !this.isCreditNote(item) : this.isCreditNote(item);
    return credit ? Number(item.amount || 0) : 0;
  }

  scheduleItemStatusLabel(item: PaymentScheduleItem): string {
    if (this.isCreditNote(item)) return 'Credito';
    const status = this.stringValue(item.status).toLowerCase();
    if (this.scheduleResidual(item) <= 0 || status === 'paid') return 'Saldata';
    if (status === 'partial' || Number(item.paidAmount || 0) > 0) return 'Parziale';
    if (this.isScheduleOverdue(item)) return 'Scaduta';
    return 'Aperta';
  }

  scheduleItemStatusClass(item: PaymentScheduleItem): string {
    if (this.isCreditNote(item)) return 'credit';
    const label = this.scheduleItemStatusLabel(item);
    if (label === 'Saldata') return 'paid';
    if (label === 'Parziale') return 'partial';
    if (label === 'Scaduta') return 'overdue';
    return 'open';
  }

  isScheduleOverdue(item: PaymentScheduleItem): boolean {
    const dueDate = this.parseDate(this.stringValue(item.dueDate));
    if (!dueDate || this.scheduleResidual(item) <= 0) return false;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return dueDate < today;
  }

  loadEconomicSummary(silent = false): void {
    if (!silent) { this.loading = true; this.error = ''; }
    const params = new URLSearchParams();
    if (this.economicFrom) params.set('startDate', this.economicFrom);
    if (this.economicTo) params.set('endDate', this.economicTo);
    const suffix = params.toString() ? `?${params.toString()}` : '';
    this.http.get<EconomicSummary>(this.global.url + 'invoices/economics/summary' + suffix).subscribe({
      next: (res) => {
        this.economicSummary = res || null;
        this.loading = false;
      },
      error: (err) => {
        this.loading = false;
        this.economicSummary = null;
        this.error = this.errorText(err);
      },
    });
  }

  private supplierRequest = 0;
  loadSuppliers(): void {
    const request = ++this.supplierRequest;
    const target = this.activeView === 'suppliers' && this.pageMode === 'detail'
      ? Number(this.route.snapshot.queryParamMap.get('entityId')) : 0;
    const restore = target && target !== this.selectedSupplier.id;
    if (restore) this.selectedSupplier = this.emptySupplier();
    const params = new URLSearchParams();
    if (!target && this.supplierSearch.trim()) params.set('search', this.supplierSearch.trim());
    const suffix = params.toString() ? `?${params.toString()}` : '';
    this.http.get<Supplier[]>(this.global.url + 'invoices/suppliers/getAll' + suffix).subscribe({
      next: (res) => {
        if (request !== this.supplierRequest || this.destroyed) return;
        this.suppliers = res || [];
        if (restore && this.pageMode === 'detail' && this.activeView === 'suppliers' && !this.selectedSupplier.id) {
          const supplier = this.suppliers.find(row => row.id === target);
          if (supplier) this.selectedSupplier = { ...this.emptySupplier(), ...supplier };
          else this.error = 'Fornitore non trovato.';
        }
      },
      error: () => {
        if (request !== this.supplierRequest || this.destroyed) return;
        if (restore) this.error = 'Impossibile aprire il fornitore.';
        this.suppliers = [];
      },
    });
  }

  private invoiceSettingsRequest = 0;
  loadInvoiceSettings(): void {
    const request = ++this.invoiceSettingsRequest;
    this.invoiceSettingsLoaded = false;
    this.http.get<InvoiceSettings>(this.global.url + 'invoices/settings').subscribe({
      next: (res) => {
        if (request !== this.invoiceSettingsRequest) return;
        this.paymentTerms = res?.paymentTerms || [];
        this.bankAccounts = res?.bankAccounts || [];
        this.serviceItems = res?.serviceItems || [];
        this.customerInvoiceDefaults = this.normalizeCustomerInvoiceDefaults(res?.customerInvoiceDefaults);
        this.operationalHealth = res?.operationalHealth || null;
        this.applyUnsentReminderSettings(res?.unsentSdiReminders);
        if (res?.seriesCatalog) this.seriesCatalog = res.seriesCatalog;
        this.customerDocumentSettings = res?.customerDocuments || { mode: 'sent', available: false };
        if (!this.selected.id && this.pageMode === 'new' && !this.selected.series) this.selected.series = this.seriesForType(this.selected.type);
        this.invoiceSettingsLoaded = true;
        this.applyDefaultInvoiceSettings();
        if (this.activeView === 'invoices' && this.pageMode === 'new' && !this.selected.id && !this.selected.number) this.loadNextNumber();
        this.startPendingInvoiceFromCustomer();
      },
      error: () => {
        if (request !== this.invoiceSettingsRequest) return;
        this.paymentTerms = [];
        this.bankAccounts = [];
        this.serviceItems = [];
        this.customerInvoiceDefaults = this.emptyCustomerInvoiceDefaults();
        this.operationalHealth = null;
        this.invoiceSettingsLoaded = true;
        this.startPendingInvoiceFromCustomer();
      },
    });
  }

  newInvoice(): void {
    if (this.saving || this.destroyed) return;
    this.documentLoadGeneration++;
    this.loadingSelectedDocument = false;
    this.selectedDocumentUnavailable = false;
    if (!this.canManage) return;
    this.clearDraftSaveConfirmation();
    this.clearProfilePrefillMessage();
    this.selected = this.emptyInvoice();
    this.selected.series = this.seriesForType(this.selected.type);
    this.syncInvoiceEmailRecipient();
    this.selectedCustomerCode = '';
    this.customerQuery = '';
    this.customerPickerOpen = false;
    this.events = [];
    this.statusReport = null;
    this.xmlPreview = '';
    this.applyDefaultInvoiceSettings();
    this.loadNextNumber();
    this.pageMode = 'new';
    this.updatePageModeRoute('new');
  }

  private startPendingInvoiceFromCustomer(): void {
    if (!this.pendingCustomerInvoiceId || !this.customers.length || !this.invoiceSettingsLoaded || this.activeView !== 'invoices') return;
    const customer = this.customers.find((item) => item.numeroCliente === this.pendingCustomerInvoiceId);
    if (!customer) return;
    this.pendingCustomerInvoiceId = '';
    this.directionFilter = 'outbound';
    this.newInvoice();
    this.selectCustomer(customer);
    this.applyCustomerInvoiceDefaults(customer.raw);
    void this.applySavedCustomerInvoiceProfile(customer.raw);
    this.router.navigate([], {
      relativeTo: this.route,
      // La pulizia dei parametri del cliente avviene subito dopo newInvoice():
      // conservare esplicitamente mode=new evita che questa seconda navigazione
      // vinca la corsa e riporti l'utente alla lista fatture.
      queryParams: { fromCustomer: null, customerId: null, mode: 'new', entityId: null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  private async applySavedCustomerInvoiceProfile(customer: Record<string, any>): Promise<void> {
    const customerId = this.stringValue(customer?.['numeroCliente'] || this.customerValue(customer, 'customerId'));
    if (!customerId) return;
    try {
      const profile: any = await firstValueFrom(this.http.get<any>(this.global.url + `invoices/customer-profile/${encodeURIComponent(customerId)}`));
      if (!profile?.enabled) { this.showProfilePrefillMessage('Nuova fattura vendita precompilata dal cliente selezionato'); return; }
      const fixed = Array.isArray(profile.fixedLines) ? profile.fixedLines.filter((line: any) => line?.enabled !== false) : [];
      const variable = Array.isArray(profile.variableLines) ? profile.variableLines.filter((line: any) => line?.enabled !== false) : [];
      let includeVariable = false;
      let period = '';
      if (variable.length) {
        const choice = await this.appDialog.prompt('Digita “fissa” per le sole righe fisse oppure “dinamica” per includere le ore del mese.', fixed.length ? 'dinamica' : 'dinamica', 'Tipo fattura', { inputLabel: 'Scelta' });
        if (choice === null) return;
        includeVariable = String(choice).trim().toLowerCase() !== 'fissa';
      }
      const profileLines = [...fixed, ...(includeVariable ? variable : [])];
      const needsPeriod = includeVariable || profileLines.some((line: any) => /{{\s*(mese|anno)\s*}}/i.test(this.stringValue(line.description)));
      if (needsPeriod) {
        const currentMonth = this.todayInputDate().slice(0, 7);
        const [year, month] = currentMonth.split('-').map(Number);
        const previousMonthDate = new Date(year, month - 2, 1, 12);
        const previousMonth = `${previousMonthDate.getFullYear()}-${String(previousMonthDate.getMonth() + 1).padStart(2, '0')}`;
        const monthLabel = (value: string) => new Intl.DateTimeFormat('it-IT', { month: 'long', year: 'numeric' }).format(new Date(`${value}-01T12:00:00`));
        const choice = await this.appDialog.chooseThree(
          'A quale mese si riferisce il servizio? Il periodo scelto viene usato nelle descrizioni e per le eventuali ore. La data della fattura resta quella impostata.',
          'Periodo di competenza',
          {
            primaryLabel: `Mese corrente (${monthLabel(currentMonth)})`,
            secondaryLabel: `Mese precedente (${monthLabel(previousMonth)})`,
            tertiaryLabel: 'Altro mese',
          },
        );
        if (choice === null) return;
        if (choice === 'tertiary') {
          const input = await this.appDialog.prompt('Indica il mese di competenza nel formato AAAA-MM.', currentMonth, 'Altro mese di competenza', { inputLabel: 'Mese' });
          if (input === null) return;
          period = input.trim();
        } else {
          period = choice === 'primary' ? currentMonth : previousMonth;
        }
        if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) { this.error = 'Mese non valido: usa il formato AAAA-MM.'; return; }
      }
      let hours = 0;
      if (includeVariable && period) {
        const [year, month] = period.split('-');
        const summary: any = await firstValueFrom(this.http.get<any>(this.global.url + `admin/attendance/getMonthlyByCustomer/${month}/${year}`));
        hours = Number((summary?.clienti || []).find((row: any) => String(row.numeroCliente) === customerId)?.totale || 0);
      }
      const periodDate = period ? new Date(`${period}-01T12:00:00`) : null;
      const monthName = periodDate ? new Intl.DateTimeFormat('it-IT', { month: 'long' }).format(periodDate) : '';
      const monthLabel = periodDate ? new Intl.DateTimeFormat('it-IT', { month: 'long', year: 'numeric' }).format(periodDate) : '';
      const lines = profileLines.map((line: any, index: number) => {
        const dynamic = index >= fixed.length && includeVariable;
        const vatRate = Number(line.vatRate || 0);
        const fieldPrice = line.priceSource === 'customerField'
          ? Number(String(this.customerConfiguredValue(customer, this.stringValue(line.priceField))).replace(',', '.'))
          : NaN;
        const unitPriceInput = Number.isFinite(fieldPrice) ? fieldPrice : Number(line.unitPriceInput ?? line.unitPrice ?? 0);
        const invoiceLine = this.withLineDefaults({ ...this.emptyLine(), ...line, unitPriceInput, quantity: dynamic ? hours : Number(line.quantity ?? 1), description: this.stringValue(line.description).replace(/{{\s*mese\s*}}/gi, monthName).replace(/{{\s*anno\s*}}/gi, period ? period.slice(0, 4) : '') , vatNature: vatRate === 0 ? this.stringValue(line.vatNature) : '', vatLegalReference: vatRate === 0 ? this.stringValue(line.vatLegalReference || this.defaultVatLegalReference(line.vatNature)) : '' });
        this.syncLinePriceMode(invoiceLine);
        return invoiceLine;
      });
      if (lines.length) this.selected.lines = lines;
      const header = profile.header || {};
      this.selected.type = this.stringValue(header.type || this.selected.type || 'TD01').toUpperCase();
      this.selected.series = this.stringValue(header.series || this.selected.series);
      const customerRecipientType = this.stringValue(this.customerValue(customer, 'customerRecipientType'));
      this.selected.customerRecipientType = this.normalizeRecipientType(customerRecipientType || header.customerRecipientType || this.selected.customerRecipientType);
      this.selected.splitPayment = !!header.splitPayment;
      this.selected.vatExigibility = this.normalizeVatExigibility(header.splitPayment ? 'S' : header.vatExigibility, header.splitPayment ? 'S' : 'I');
      this.selected.stampDutyEnabled = !!header.stampDutyEnabled;
      this.selected.stampDutyAmount = Number(header.stampDutyAmount || 0);
      this.selected.withholdingEnabled = !!header.withholdingEnabled;
      this.selected.withholdingType = this.stringValue(header.withholdingType || 'RT01');
      this.selected.withholdingReason = this.stringValue(header.withholdingReason || 'A');
      this.selected.withholdingRate = Number(header.withholdingRate || 0);
      this.selected.withholdingAmount = Number(header.withholdingAmount || 0);
      this.selected.pensionFundEnabled = !!header.pensionFundEnabled;
      this.selected.pensionFundType = this.stringValue(header.pensionFundType || 'TC01');
      this.selected.pensionFundRate = Number(header.pensionFundRate || 0);
      this.selected.pensionFundAmount = Number(header.pensionFundAmount || 0);
      this.selected.pensionFundVatRate = Number(header.pensionFundVatRate ?? 22);
      this.selected.pensionFundVatNature = this.stringValue(header.pensionFundVatNature);
      this.selected.pensionFundLegalReference = this.stringValue(header.pensionFundLegalReference);
      this.selected.paReferenceType = header.paReferenceType || '';
      this.selected.paDocumentId = this.stringValue(header.paDocumentId);
      this.selected.paDocumentDate = this.stringValue(header.paDocumentDate);
      this.selected.paItemNumber = this.stringValue(header.paItemNumber);
      this.selected.paConventionCode = this.stringValue(header.paConventionCode);
      this.selected.paCup = this.stringValue(header.paCup);
      this.selected.paCig = this.stringValue(header.paCig);
      this.onCustomerRecipientTypeChange();
      const billing = profile.billing || {};
      // Il profilo completa soltanto le parti mancanti dall'anagrafica/mapping MVControl.
      this.selected.customerAddress = this.stringValue(this.selected.customerAddress || billing.address);
      this.selected.customerCity = this.stringValue(this.selected.customerCity || billing.city);
      this.selected.customerProvince = this.stringValue(this.selected.customerProvince || billing.province).toUpperCase();
      this.selected.customerZip = this.stringValue(this.selected.customerZip || billing.zip);
      this.selected.customerCountry = this.stringValue(this.selected.customerCountry || billing.country || 'IT').toUpperCase();
      this.selected.paymentTermId = profile.paymentTermId ?? this.selected.paymentTermId;
      this.selected.bankAccountId = profile.bankAccountId ?? this.selected.bankAccountId;
      if (this.selected.paymentTermId) this.applyPaymentTerm();
      if (this.selected.bankAccountId) this.applyBankAccount();
      this.selected.paymentMethod = this.stringValue(profile.paymentMethod || this.selected.paymentMethod);
      this.selected.paymentIban = this.stringValue(profile.paymentIban || this.selected.paymentIban);
      this.selected.notes = this.stringValue(profile.notes || this.selected.notes);
      if (this.selected.series) this.loadNextNumber();
      this.showProfilePrefillMessage(includeVariable ? `Fattura dinamica precompilata con ${hours.toFixed(2)} ore di ${monthLabel}.` : period ? `Fattura fissa precompilata per ${monthLabel}.` : 'Fattura fissa precompilata dal profilo cliente.');
    } catch (err: any) { this.error = err?.error?.error || 'Profilo fatturazione non applicato.'; }
  }

  private showProfilePrefillMessage(message: string): void {
    this.clearProfilePrefillMessage();
    this.success = message;
    this.profilePrefillMessageTimeout = setTimeout(() => {
      if (this.success === message) this.success = '';
      this.profilePrefillMessageTimeout = undefined;
    }, 4500);
  }

  private clearProfilePrefillMessage(): void {
    if (this.profilePrefillMessageTimeout) clearTimeout(this.profilePrefillMessageTimeout);
    this.profilePrefillMessageTimeout = undefined;
    if (/precompilat[ao]/i.test(this.success)) this.success = '';
  }

  newDdt(): void {
    if (this.saving || this.destroyed) return;
    this.documentLoadGeneration++;
    this.loadingSelectedDocument = false;
    this.selectedDocumentUnavailable = false;
    if (!this.canManage) return;
    this.selectedDdt = this.emptyDdt();
    this.selectedDdtCustomerCode = '';
    this.ddtCustomerQuery = '';
    this.ddtCustomerPickerOpen = false;
    this.loadNextDdtNumber();
    this.pageMode = 'new';
    this.updatePageModeRoute('new');
  }

  newProforma(): void {
    if (!this.canManage) return;
    this.selected = this.emptyInvoice();
    this.selected.series = this.seriesForType(this.selected.type);
    this.syncInvoiceEmailRecipient();
    this.selected.type = 'PF';
    this.selected.series = 'PF';
    this.selected.customerSdiCode = '';
    this.selectedCustomerCode = '';
    this.customerQuery = '';
    this.customerPickerOpen = false;
    this.events = [];
    this.statusReport = null;
    this.xmlPreview = '';
    this.applyDefaultInvoiceSettings();
    this.loadNextNumber();
    this.pageMode = 'new';
    this.updatePageModeRoute('new');
  }

  newSupplier(): void {
    if (!this.canManage) return;
    this.selectedSupplier = this.emptySupplier();
    this.pageMode = 'new';
    this.updatePageModeRoute('new');
  }

  editSupplier(supplier: Supplier): void {
    this.selectedSupplier = { ...this.emptySupplier(), ...supplier };
    this.pageMode = 'detail';
    this.updatePageModeRoute('detail', supplier.id);
  }

  loadNextDdtNumber(): void {
    this.http
      .get<{ number: string }>(
        this.global.url + `invoices/ddt/next-number?year=${this.selectedDdt.year}&series=${encodeURIComponent(this.selectedDdt.series || '')}`,
      )
      .subscribe({
        next: (res) => {
          if (!this.selectedDdt.id) this.selectedDdt.number = res?.number || '';
        },
      });
  }

  private invoiceNumberRequest = 0;
  private invoiceNumberError = '';
  loadNextNumber(): void {
    const request = ++this.invoiceNumberRequest;
    const { year, series, type, issueDate } = this.selected;
    this.http
      .get<{ number: string }>(
        this.global.url + `invoices/next-number?year=${year}&series=${encodeURIComponent(series || '')}&type=${encodeURIComponent(type || 'TD01')}&issueDate=${encodeURIComponent(issueDate || '')}`,
      )
      .subscribe({
        next: (res) => {
          if (!this.selected.id && request === this.invoiceNumberRequest && this.selected.year === year &&
            this.selected.series === series && this.selected.type === type && this.selected.issueDate === issueDate) {
            this.selected.number = res?.number || '';
            if (this.error === this.invoiceNumberError) this.error = '';
            this.invoiceNumberError = '';
          }
        },
        error: (error) => {
          if (request !== this.invoiceNumberRequest || this.selected.id || this.selected.year !== year ||
            this.selected.series !== series || this.selected.type !== type || this.selected.issueDate !== issueDate) return;
          this.selected.number = '';
          this.invoiceNumberError = this.errorText(error);
          this.error = this.invoiceNumberError;
        },
      });
  }

  selectInvoice(invoice: Invoice): void {
    if (!invoice.id || this.saving || this.destroyed) return;
    const generation = ++this.documentLoadGeneration;
    this.loadingSelectedDocument = true;
    this.selectedDocumentUnavailable = true;
    if (!invoice.id) return;
    this.clearDraftSaveConfirmation();
    this.error = '';
    this.success = '';

    // La lista contiene già i dati principali. Li mostriamo subito: in questo modo
    // la selezione rimane leggibile anche mentre arrivano righe e pagamenti dal server.
    this.selected = this.withInvoiceDefaults(invoice);
    this.pageMode = 'detail';
    this.updatePageModeRoute('detail', invoice.id);
    this.syncInvoiceEmailRecipient();
    this.selectedCustomerCode = this.findSelectedCustomerCode(this.selected);
    this.syncCustomerQueryFromSelection();
    this.changeDetector.detectChanges();

    this.http.post<Invoice>(this.global.url + 'invoices/get', { id: invoice.id }).subscribe({
      next: (res) => {
        if (this.destroyed || generation !== this.documentLoadGeneration) return;
        this.loadingSelectedDocument = false;
        if (!res || Number(res.id) !== Number(invoice.id)) {
          this.error = 'Dettaglio fattura non disponibile. Seleziona nuovamente la fattura.';
          return;
        }
        this.selectedDocumentUnavailable = false;
        // Non sostituire la fattura selezionata con una risposta vuota o incompleta:
        // altrimenti il pannello appare come una nuova bozza, pur avendo selezionato
        // correttamente la fattura nell'elenco.
        const detail = res && Number(res.id) === Number(invoice.id) ? res : {};
        this.selected = this.withInvoiceDefaults({ ...invoice, ...detail });
        this.syncInvoiceEmailRecipient();
        this.selectedCustomerCode = this.findSelectedCustomerCode(this.selected);
        this.syncCustomerQueryFromSelection();
        this.xmlPreview = '';
        this.changeDetector.detectChanges();
        this.loadEvents();
        this.loadStatusReport();
        this.showSelectedInvoiceEditor();
      },
      error: (err) => {
        if (this.destroyed || generation !== this.documentLoadGeneration) return;
        this.loadingSelectedDocument = false;
        this.error = err?.error?.error || 'Errore apertura fattura';
      },
    });
  }

  private showSelectedInvoiceEditor(): void {
    // Forza l'aggiornamento del dettaglio anche a desktop: in alcune sessioni il
    // layout a due colonne manteneva visibili i valori della bozza precedente.
    this.changeDetector.detectChanges();
    if (typeof window === 'undefined' || !window.matchMedia('(max-width: 980px)').matches) return;

    window.setTimeout(() => {
      this.changeDetector.detectChanges();
      this.invoiceEditor?.nativeElement.scrollIntoView({ behavior: 'smooth', block: 'start' });
      this.invoiceEditor?.nativeElement.focus({ preventScroll: true });
    });
  }

  selectScheduleItem(item: PaymentScheduleItem): void {
    this.directionFilter = item.direction;
    this.statusFilter = '';
    this.search = '';
    this.activeView = 'invoices';
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { view: 'invoices', direction: item.direction },
      queryParamsHandling: 'merge',
    });
    this.selectInvoice({
      ...this.emptyInvoice(),
      id: item.invoiceId,
      direction: item.direction,
      number: item.number,
      year: new Date().getFullYear(),
      series: item.series,
      status: '',
      type: item.type,
      issueDate: '',
    });
  }

  selectDdt(ddt: DeliveryNote): void {
    if (this.saving || this.destroyed) return;
    if (!ddt.id) return;
    const generation = ++this.documentLoadGeneration;
    this.loadingSelectedDocument = true;
    this.selectedDocumentUnavailable = true;
    this.error = '';
    this.success = '';
    this.pageMode = 'detail';
    this.updatePageModeRoute('detail', ddt.id);
    this.http.post<DeliveryNote>(this.global.url + 'invoices/ddt/get', { id: ddt.id }).subscribe({
      next: (res) => {
        if (this.destroyed || generation !== this.documentLoadGeneration) return;
        this.loadingSelectedDocument = false;
        if (!res || Number(res.id) !== Number(ddt.id)) { this.error = 'Dettaglio DDT non disponibile. Seleziona nuovamente il DDT.'; return; }
        this.selectedDocumentUnavailable = false;
        this.selectedDdt = this.withDdtDefaults(res);
        this.selectedDdtCustomerCode = this.findSelectedDdtCustomerCode(this.selectedDdt);
        this.syncDdtCustomerQueryFromSelection();
      },
      error: (err) => {
        if (this.destroyed || generation !== this.documentLoadGeneration) return;
        this.loadingSelectedDocument = false;
        this.error = this.errorText(err);
      },
    });
  }

  toggleDdtSelection(ddt: DeliveryNote, event?: Event): void {
    event?.stopPropagation();
    if (!ddt.id || ddt.status !== 'issued' || ddt.includeInDeferredInvoice === false) return;
    if (this.selectedDdtIds.includes(ddt.id)) {
      this.selectedDdtIds = this.selectedDdtIds.filter((id) => id !== ddt.id);
      return;
    }
    this.selectedDdtIds = [...this.selectedDdtIds, ddt.id];
  }

  isDdtSelected(ddt: DeliveryNote): boolean {
    return !!ddt.id && this.selectedDdtIds.includes(ddt.id);
  }

  addLine(): void {
    this.selected.lines.push(this.emptyLine());
  }

  removeLine(index: number): void {
    if (this.selected.lines.length === 1) {
      this.selected.lines = [this.emptyLine()];
      return;
    }
    this.selected.lines.splice(index, 1);
  }

  addDdtLine(): void {
    this.selectedDdt.lines.push(this.emptyDdtLine());
  }

  removeDdtLine(index: number): void {
    if (this.selectedDdt.lines.length === 1) {
      this.selectedDdt.lines = [this.emptyDdtLine()];
      return;
    }
    this.selectedDdt.lines.splice(index, 1);
  }

  onDdtVatRateChange(line: DeliveryNoteLine): void {
    if (Number(line.vatRate || 0) !== 0) line.vatNature = '';
  }

  onCustomerVatNumberChange(): void {
    this.selected.customerVatNumber = this.stringValue(this.selected.customerVatNumber).toUpperCase();
    const country = this.selected.customerVatNumber.match(/^[A-Z]{2}/)?.[0];
    if (country && country !== 'IT') this.selected.customerCountry = country;
  }

  onCustomerCountryChange(): void {
    this.selected.customerCountry = this.stringValue(this.selected.customerCountry || 'IT').toUpperCase().slice(0, 2) || 'IT';
    if (this.selected.customerRecipientType !== 'pa' && (this.selected.customerRecipientType === 'private' || !this.stringValue(this.selected.customerSdiCode))) {
      this.selected.customerSdiCode = this.defaultSdiForCountry(this.selected.customerCountry);
    }
  }

  onCustomerRecipientTypeChange(): void {
    this.selected.customerRecipientType = this.normalizeRecipientType(this.selected.customerRecipientType);
    if (this.selected.customerRecipientType === 'private') this.selected.customerVatNumber = '';
    if (this.selected.customerRecipientType === 'pa') {
      if (['0000000', 'XXXXXXX'].includes(this.stringValue(this.selected.customerSdiCode).toUpperCase())) {
        this.selected.customerSdiCode = '';
      }
    } else if (this.selected.customerRecipientType === 'private' || !this.stringValue(this.selected.customerSdiCode)) {
      this.selected.customerSdiCode = this.defaultSdiForCountry(this.selected.customerCountry);
    }
  }

  onPaReferenceTypeChange(): void {
    if (this.selected.paReferenceType) return;
    this.selected.paDocumentId = '';
    this.selected.paDocumentDate = '';
    this.selected.paItemNumber = '';
    this.selected.paConventionCode = '';
    this.selected.paCup = '';
    this.selected.paCig = '';
  }

  invoiceFieldError(field: string): string {
    const value = (key: keyof Invoice) => this.stringValue(this.selected[key]);
    const country = value('customerCountry').toUpperCase() || 'IT';
    const recipientType = this.normalizeRecipientType(this.selected.customerRecipientType);
    const vat = value('customerVatNumber').replace(/^IT/i, '').replace(/\D/g, '');
    const fiscalCode = value('customerFiscalCode').toUpperCase();
    const sdi = value('customerSdiCode').toUpperCase();
    const hasReference = ['paDocumentId', 'paDocumentDate', 'paItemNumber', 'paConventionCode', 'paCup', 'paCig']
      .some((key) => !!value(key as keyof Invoice));

    switch (field) {
      case 'number': return value('number') ? (invoiceNumber(this.selected).length <= 20 ? '' : 'Serie e numero, incluso l’anno, possono contenere al massimo 20 caratteri') : 'Numero obbligatorio';
      case 'issueDate': return /^\d{4}-\d{2}-\d{2}$/.test(value('issueDate')) ? '' : 'Data fattura obbligatoria';
      case 'dueDate': return !value('dueDate') || /^\d{4}-\d{2}-\d{2}$/.test(value('dueDate')) ? '' : 'Data di scadenza non valida';
      case 'paReferenceType': return hasReference && !value('paReferenceType') ? 'Seleziona il tipo di riferimento' : '';
      case 'paDocumentId': return hasReference && !value('paDocumentId') ? 'Numero documento obbligatorio con CUP, CIG o altri riferimenti' : '';
      case 'paCup': return !value('paCup') || /^[A-Z0-9]{1,15}$/i.test(value('paCup')) ? '' : 'CUP: massimo 15 caratteri alfanumerici';
      case 'paCig': return !value('paCig') || /^[A-Z0-9]{1,15}$/i.test(value('paCig')) ? '' : 'CIG: massimo 15 caratteri alfanumerici';
      case 'customerName': return value('customerName') ? '' : 'Cliente obbligatorio';
      case 'customerVatNumber':
        if (!vat && !fiscalCode) return 'Inserisci Partita IVA o Codice fiscale';
        return country === 'IT' && vat && !this.isValidItalianVatNumber(vat) ? 'Partita IVA italiana non valida' : '';
      case 'customerFiscalCode':
        if (recipientType === 'private' && !fiscalCode) return 'Codice fiscale obbligatorio per il privato';
        if (!vat && !fiscalCode) return 'Inserisci Codice fiscale o Partita IVA';
        return fiscalCode && !/^(?:\d{11}|[A-Z0-9]{16})$/.test(fiscalCode) ? 'Codice fiscale non valido: 11 cifre o 16 caratteri' : '';
      case 'customerSdiCode':
        if (recipientType === 'private') return '';
        if (recipientType === 'pa') return /^[A-Z0-9]{6}$/.test(sdi) ? '' : 'Codice ufficio PA obbligatorio di 6 caratteri';
        if (country !== 'IT') return sdi === 'XXXXXXX' ? '' : 'Per un cliente estero usa XXXXXXX';
        return !sdi || /^[A-Z0-9]{7}$/.test(sdi) ? '' : 'Codice SDI non valido: servono 7 caratteri';
      case 'customerPec': return !value('customerPec') || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value('customerPec')) ? '' : 'PEC non valida';
      case 'customerEmail': return !value('customerEmail') || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value('customerEmail')) ? '' : 'Email non valida';
      case 'customerAddress': return value('customerAddress') ? '' : 'Indirizzo obbligatorio';
      case 'customerCity': return value('customerCity') ? '' : 'Comune obbligatorio';
      case 'customerProvince': return country !== 'IT' || /^[A-Z]{2}$/.test(value('customerProvince').toUpperCase()) ? '' : 'Inserisci la sigla di 2 lettere, ad esempio PE';
      case 'customerZip': return value('customerZip') ? (country !== 'IT' || /^\d{5}$/.test(value('customerZip')) ? '' : 'Il CAP italiano deve avere 5 cifre') : 'CAP obbligatorio';
      case 'customerCountry': return /^[A-Z]{2}$/.test(country) ? '' : 'Nazione: usa il codice di 2 lettere, ad esempio IT';
      case 'stampDutyAmount': return !this.selected.stampDutyEnabled || Number(this.selected.stampDutyAmount || 0) > 0 ? '' : 'Importo bollo obbligatorio';
      case 'withholdingType': return !this.selected.withholdingEnabled || /^RT0[1-6]$/.test(value('withholdingType').toUpperCase()) ? '' : 'Tipo ritenuta valido da RT01 a RT06';
      case 'withholdingReason': return !this.selected.withholdingEnabled || /^[A-Z]$/.test(value('withholdingReason').toUpperCase()) ? '' : 'La causale deve essere una lettera';
      case 'withholdingAmount': return !this.selected.withholdingEnabled || Number(this.selected.withholdingAmount || 0) > 0 ? '' : 'Importo ritenuta obbligatorio';
      case 'pensionFundType': return !this.selected.pensionFundEnabled || /^TC(?:0[1-9]|1[0-9]|2[0-2])$/.test(value('pensionFundType').toUpperCase()) ? '' : 'Tipo cassa valido da TC01 a TC22';
      case 'pensionFundRate': return !this.selected.pensionFundEnabled || Number(this.selected.pensionFundRate || 0) > 0 ? '' : 'Aliquota cassa obbligatoria';
      case 'pensionFundAmount': return !this.selected.pensionFundEnabled || Number(this.selected.pensionFundAmount || 0) > 0 ? '' : 'Importo cassa obbligatorio';
      case 'pensionFundVatNature': return !this.selected.pensionFundEnabled || Number(this.selected.pensionFundVatRate || 0) !== 0 || value('pensionFundVatNature') ? '' : 'Natura IVA obbligatoria con aliquota zero';
      case 'pensionFundLegalReference': return !this.selected.pensionFundEnabled || Number(this.selected.pensionFundVatRate || 0) !== 0 || value('pensionFundLegalReference') ? '' : 'Riferimento normativo obbligatorio';
      case 'paymentIban': return !value('paymentIban') || /^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/i.test(value('paymentIban').replace(/\s/g, '')) ? '' : 'IBAN non valido';
      default: return '';
    }
  }

  invoiceLineError(line: InvoiceLine, field: string): string {
    if (field === 'description') return this.stringValue(line.description) ? '' : 'Descrizione obbligatoria';
    if (field === 'quantity') return Number(line.quantity || 0) > 0 ? '' : 'La quantità deve essere maggiore di zero';
    if (field === 'discount') return Number(line.discountPercent || 0) >= 0 && Number(line.discountPercent || 0) <= 100 ? '' : 'Sconto compreso tra 0 e 100';
    if (field === 'vatNature') return Number(line.vatRate || 0) !== 0 || this.stringValue(line.vatNature) ? '' : 'Natura obbligatoria con IVA zero';
    if (field === 'vatLegalReference') return Number(line.vatRate || 0) !== 0 || this.stringValue(line.vatLegalReference) ? '' : 'Riferimento normativo obbligatorio';
    return '';
  }

  invoiceHasLiveErrors(): boolean {
    const fields = [
      'number', 'issueDate', 'dueDate', 'paReferenceType', 'paDocumentId', 'paCup', 'paCig', 'customerName',
      'customerVatNumber', 'customerFiscalCode', 'customerSdiCode', 'customerPec', 'customerEmail',
      'customerAddress', 'customerCity', 'customerProvince', 'customerZip', 'customerCountry',
      'stampDutyAmount', 'withholdingType', 'withholdingReason', 'withholdingAmount',
      'pensionFundType', 'pensionFundRate', 'pensionFundAmount', 'pensionFundVatNature',
      'pensionFundLegalReference', 'paymentIban',
    ];
    if (fields.some((field) => !!this.invoiceFieldError(field))) return true;
    return (this.selected.lines || []).some((line) => ['description', 'quantity', 'discount', 'vatNature', 'vatLegalReference']
      .some((field) => !!this.invoiceLineError(line, field)));
  }

  private isValidItalianVatNumber(value: string): boolean {
    if (!/^\d{11}$/.test(value)) return false;
    let total = 0;
    for (let index = 0; index < 11; index += 1) {
      let digit = Number(value[index]);
      if (index % 2 === 1) { digit *= 2; if (digit > 9) digit -= 9; }
      total += digit;
    }
    return total % 10 === 0;
  }

  private prepareRecipientForSubmit(): void {
    this.selected.customerRecipientType = this.normalizeRecipientType(this.selected.customerRecipientType);
    this.selected.customerCountry = this.stringValue(this.selected.customerCountry || 'IT').toUpperCase().slice(0, 2) || 'IT';
    this.selected.customerFiscalCode = this.stringValue(this.selected.customerFiscalCode).toUpperCase();
    if (this.selected.customerRecipientType === 'private') this.selected.customerVatNumber = '';
    if (this.selected.customerRecipientType !== 'pa' && (this.selected.customerRecipientType === 'private' || !this.stringValue(this.selected.customerSdiCode))) {
      this.selected.customerSdiCode = this.defaultSdiForCountry(this.selected.customerCountry);
    }
  }

  onInvoiceSeriesChange(): void {
    if (!this.selected.id) this.loadNextNumber();
  }

  onInvoiceDateChange(): void {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(this.selected.issueDate)) return;
    const year = Number(this.selected.issueDate.slice(0, 4));
    this.selected.year = year;
    if (!this.selected.id) this.loadNextNumber();
  }

  onDocumentTypeChange(): void {
    const type = this.stringValue(this.selected.type).toUpperCase();
    if (!this.selected.id) {
      this.selected.series = this.seriesForType(type);
      this.loadNextNumber();
    }
    if (this.isSelfInvoice()) {
      this.selected.customerRecipientType = 'business';
      this.selected.customerId = '';
      this.selectedCustomerCode = '';
      this.customerQuery = '';
    }
  }

  onLineVatRateChange(line: InvoiceLine): void {
    if (Number(line.vatRate || 0) !== 0) {
      line.vatNature = '';
      line.vatLegalReference = '';
    }
  }

  onLineVatNatureChange(line: InvoiceLine): void {
    const nature = this.stringValue(line.vatNature).toUpperCase();
    const currentReference = this.stringValue(line.vatLegalReference);
    if (!nature) {
      if (this.isDefaultVatLegalReference(currentReference)) line.vatLegalReference = '';
      return;
    }
    if (!currentReference || this.isDefaultVatLegalReference(currentReference)) {
      line.vatLegalReference = this.defaultVatLegalReference(nature);
    }
  }

  isSelfInvoice(invoice: Partial<Invoice> = this.selected): boolean {
    return ['TD16', 'TD17', 'TD18', 'TD19'].includes(this.stringValue(invoice.type).toUpperCase());
  }

  applyPaymentTerm(): void {
    const term = this.paymentTerms.find((item) => item.id === Number(this.selected.paymentTermId));
    if (!term) return;
    this.selected.paymentMethod = term.method || this.selected.paymentMethod || 'MP05';
    this.selected.dueDate = this.calculateDueDate(this.selected.issueDate, term.firstDueDays || 0, !!term.endOfMonth);
  }

  applyBankAccount(): void {
    const account = this.bankAccounts.find((item) => item.id === Number(this.selected.bankAccountId));
    if (!account) return;
    this.selected.paymentIban = account.iban || this.selected.paymentIban || '';
  }

  applyDefaultInvoiceSettings(): void {
    if (!this.selected || this.selected.id || this.isInbound(this.selected)) return;
    const defaultTerm = this.activePaymentTerms().find((item) => item.isDefault) || this.activePaymentTerms()[0];
    const defaultBank = this.activeBankAccounts().find((item) => item.isDefault) || this.activeBankAccounts()[0];
    if (defaultTerm && !this.selected.paymentTermId) {
      this.selected.paymentTermId = defaultTerm.id || null;
      this.applyPaymentTerm();
    }
    if (defaultBank && !this.selected.bankAccountId) {
      this.selected.bankAccountId = defaultBank.id || null;
      this.applyBankAccount();
    }
  }

  applyServiceToLine(line: InvoiceLine): void {
    const code = this.stringValue(line.serviceCode).toUpperCase();
    line.serviceCode = code;
    if (!code) return;
    const service = this.serviceItems.find((item) => this.stringValue(item.code).toUpperCase() === code && item.active !== false);
    if (!service) return;
    line.description = service.description || service.name || line.description;
    line.unit = service.unit || line.unit || 'pz';
    line.unitPriceInput = Number(service.unitPrice || 0);
    line.priceIncludesVat = !!service.priceIncludesVat;
    line.unitPrice = this.netUnitPrice(line);
    line.vatRate = Number(service.vatRate ?? line.vatRate ?? 22);
    line.vatNature = Number(line.vatRate || 0) === 0 ? (service.vatNature || line.vatNature || '') : '';
    this.onLineVatNatureChange(line);
  }

  syncLinePriceMode(line: InvoiceLine): void {
    line.unitPrice = this.netUnitPrice(line);
  }

  onPensionFundVatRateChange(): void {
    if (Number(this.selected.pensionFundVatRate || 0) !== 0) this.selected.pensionFundVatNature = '';
  }

  applySelectedCustomer(): void {
    const customer = this.customers.find((item) => item.numeroCliente === this.selectedCustomerCode);
    if (!customer) return;
    this.applyCustomerToInvoice(customer.raw);
    this.customerQuery = customer.label;
  }

  filteredCustomers(): InvoiceCustomerOption[] {
    const query = this.normalizeSearch(this.customerQuery);
    const source = this.isInbound() || this.isSelfInvoice()
      ? this.suppliers.map((supplier) => ({
          numeroCliente: `S${supplier.id || ''}`,
          label: [supplier.id, supplier.name, supplier.vatNumber || supplier.fiscalCode].filter(Boolean).join(' - '),
          raw: { ...supplier, __invoiceSupplier: true },
        }))
      : this.customers;
    if (!query) return [];
    return source
      .filter((customer) => this.normalizeSearch(customer.label).includes(query))
      .slice(0, 8);
  }

  selectCustomer(customer: InvoiceCustomerOption): void {
    this.selectedCustomerCode = customer.numeroCliente;
    this.customerQuery = customer.label;
    this.customerPickerOpen = false;
    if (customer.raw?.['__invoiceSupplier']) this.applySupplierToSelfInvoice(customer.raw as Supplier & Record<string, any>);
    else this.applyCustomerToInvoice(customer.raw);
  }

  clearCustomerSelection(): void {
    this.selectedCustomerCode = '';
    this.customerQuery = '';
    this.customerPickerOpen = false;
  }

  openCustomerPicker(): void {
    this.customerPickerOpen = !!this.customerQuery.trim();
  }

  closeCustomerPickerSoon(): void {
    window.setTimeout(() => {
      this.customerPickerOpen = false;
    }, 150);
  }

  filteredDdtCustomers(): InvoiceCustomerOption[] {
    const query = this.normalizeSearch(this.ddtCustomerQuery);
    if (!query) return [];
    return this.customers
      .filter((customer) => this.normalizeSearch(customer.label).includes(query))
      .slice(0, 8);
  }

  selectDdtCustomer(customer: InvoiceCustomerOption): void {
    this.selectedDdtCustomerCode = customer.numeroCliente;
    this.ddtCustomerQuery = customer.label;
    this.ddtCustomerPickerOpen = false;
    this.applyCustomerToDdt(customer.raw);
  }

  clearDdtCustomerSelection(): void {
    this.selectedDdtCustomerCode = '';
    this.ddtCustomerQuery = '';
    this.ddtCustomerPickerOpen = false;
  }

  openDdtCustomerPicker(): void {
    this.ddtCustomerPickerOpen = !!this.ddtCustomerQuery.trim();
  }

  closeDdtCustomerPickerSoon(): void {
    window.setTimeout(() => {
      this.ddtCustomerPickerOpen = false;
    }, 150);
  }

  totals(): { subtotal: number; vatTotal: number; total: number } {
    const base = this.selected.lines.reduce(
      (acc, line) => {
        const quantity = Number(line.quantity || 0);
        const unitPrice = this.netUnitPrice(line);
        const discount = Math.min(Math.max(Number(line.discountPercent || 0), 0), 100);
        const vatRate = Math.max(Number(line.vatRate || 0), 0);
        const taxable = this.round(quantity * unitPrice * (1 - discount / 100));
        const vat = this.round(taxable * vatRate / 100);
        acc.subtotal = this.round(acc.subtotal + taxable);
        acc.vatTotal = this.round(acc.vatTotal + vat);
        acc.total = this.round(acc.total + taxable + vat);
        return acc;
      },
      { subtotal: 0, vatTotal: 0, total: 0 },
    );
    const stampDuty = this.selected.stampDutyEnabled ? this.round(Number(this.selected.stampDutyAmount || 0)) : 0;
    const pensionFund = this.selected.pensionFundEnabled ? this.round(Number(this.selected.pensionFundAmount || 0)) : 0;
    const pensionVat = this.selected.pensionFundEnabled
      ? this.round(pensionFund * Number(this.selected.pensionFundVatRate || 0) / 100)
      : 0;
    const withholding = this.selected.withholdingEnabled ? this.round(Number(this.selected.withholdingAmount || 0)) : 0;
    return {
      subtotal: this.round(base.subtotal + pensionFund),
      vatTotal: this.round(base.vatTotal + pensionVat),
      total: this.round(base.total + stampDuty + pensionFund + pensionVat - withholding),
    };
  }

  ddtTotals(): { subtotal: number; vatTotal: number; total: number } {
    return this.selectedDdt.lines.reduce(
      (acc, line) => {
        const quantity = Number(line.quantity || 0);
        const unitPrice = this.netUnitPrice(line);
        const discount = Math.min(Math.max(Number(line.discountPercent || 0), 0), 100);
        const vatRate = Math.max(Number(line.vatRate || 0), 0);
        const taxable = this.round(quantity * unitPrice * (1 - discount / 100));
        const vat = this.round(taxable * vatRate / 100);
        acc.subtotal = this.round(acc.subtotal + taxable);
        acc.vatTotal = this.round(acc.vatTotal + vat);
        acc.total = this.round(acc.total + taxable + vat);
        return acc;
      },
      { subtotal: 0, vatTotal: 0, total: 0 },
    );
  }

  private async persistInvoice(endpoint: string): Promise<Invoice> {
    const payload = JSON.parse(JSON.stringify(this.selected));
    let saved: Invoice;
    try {
      saved = await firstValueFrom(this.http.post<Invoice>(this.global.url + 'invoices/' + endpoint, payload));
    } catch (err: any) {
      const sync = err?.status === 409 ? err.error?.customerSync : null;
      if (!sync || !Array.isArray(sync.changes)) throw err;
      const changes = sync.changes.map((change: any) =>
        `${change.label}: ${change.previous || '(vuoto)'} → ${change.value}`,
      ).join('\n');
      let update: boolean;
      let customerMatchDecision: { customerId: string; action: 'link' | 'create' } | undefined;
      if (Array.isArray(sync.candidates) && sync.candidates.length) {
        const choice = await this.appDialog.chooseCustomerMatch({ candidates: sync.candidates, allowCreate: sync.allowCreate === true });
        if (!choice) throw new Error('Salvataggio annullato');
        update = choice.action === 'update';
        customerMatchDecision = { customerId: choice.customerId, action: choice.action === 'create' ? 'create' : 'link' };
      } else if (sync.matchRequired) {
        const choice = await this.appDialog.chooseThree(
          `Esiste già il cliente ${sync.customerId}: ${sync.customerName}, ${sync.customerAddress}.\n\nIl nome corrisponde, ma non è stato possibile identificarlo tramite CF o partita IVA. L’indirizzo può essere cambiato o scritto diversamente. È lo stesso cliente?${changes ? '\n\nDati da aggiornare:\n' + changes : ''}`,
          'Possibile cliente già presente',
          { primaryLabel: 'Collega e aggiorna', secondaryLabel: 'Collega senza aggiornare', tertiaryLabel: 'Crea nuovo cliente' },
        );
        if (!choice) throw new Error('Salvataggio annullato');
        update = choice === 'primary';
        customerMatchDecision = { customerId: sync.customerId, action: choice === 'tertiary' ? 'create' : 'link' };
      } else {
        update = await this.appDialog.confirm(
          `I dati della fattura sono diversi dall’anagrafica del cliente ${sync.customerId}:\n\n${changes}\n\nVuoi aggiornare anche l’anagrafica cliente? La fattura manterrà i dati inseriti in entrambi i casi.`,
          'Aggiorna anagrafica cliente',
          { confirmLabel: 'Aggiorna anagrafica', cancelLabel: 'Mantieni anagrafica' },
        );
      }
      saved = await firstValueFrom(this.http.post<Invoice>(this.global.url + 'invoices/' + endpoint, {
        ...payload, customerSyncDecision: update ? 'update' : 'keep',
        ...(customerMatchDecision ? { customerMatchDecision } : {}),
      }));
    }
    if (!this.isInbound(saved) && !this.isSelfInvoice(saved) && this.global.hasTenantFeature('customers')) {
      this.selectedCustomerCode = this.stringValue(saved.customerId);
      this.loadCustomers();
    }
    this.rememberLocalSeries(saved);
    return saved;
  }

  save(): void {
    if (!this.canStartMutation()) return;
    if (!this.canManage) return;
    this.prepareRecipientForSubmit();
    this.clearDraftSaveConfirmation();
    const wasNewInvoice = !this.selected.id;
    const scrollYBeforeSave = typeof window === 'undefined' ? 0 : window.scrollY;
    if (!this.canStartMutation()) return;
    this.saving = true;
    this.error = '';
    this.success = '';
    const endpoint = this.selected.id ? 'edit' : 'add';
    from(this.persistInvoice(endpoint)).subscribe({
      next: (res) => {
        this.selected = this.withInvoiceDefaults(res);
        this.pageMode = 'detail';
        if (wasNewInvoice) this.updatePageModeRoute('detail', res.id, scrollYBeforeSave);
        this.syncInvoiceEmailRecipient();
        this.saving = false;
        this.success = '';
        this.showDraftSaveConfirmation();
        this.loadInvoices();
        this.loadPaymentSchedule();
        this.loadEvents();
        this.loadStatusReport();
      },
      error: (err) => {
        this.saving = false;
        this.error = this.errorText(err);
      },
    });
  }

  private showDraftSaveConfirmation(): void {
    const time = new Intl.DateTimeFormat('it-IT', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }).format(new Date());
    this.draftSaveConfirmation = `Bozza salvata alle ${time}`;
    if (this.draftSaveConfirmationTimeout) clearTimeout(this.draftSaveConfirmationTimeout);
    this.draftSaveConfirmationTimeout = setTimeout(() => {
      this.draftSaveConfirmation = '';
      this.draftSaveConfirmationTimeout = undefined;
    }, 6000);
  }

  private clearDraftSaveConfirmation(): void {
    this.draftSaveConfirmation = '';
    if (this.draftSaveConfirmationTimeout) {
      clearTimeout(this.draftSaveConfirmationTimeout);
      this.draftSaveConfirmationTimeout = undefined;
    }
  }

  saveAndValidate(): void {
    if (!this.canStartMutation()) return;
    if (!this.canManage) return;
    this.prepareRecipientForSubmit();
    if (!this.canStartMutation()) return;
    this.saving = true;
    this.error = '';
    this.success = '';
    const endpoint = this.selected.id ? 'edit' : 'add';
    from(this.persistInvoice(endpoint)).subscribe({
      next: (saved) => {
        this.selected = this.withInvoiceDefaults(saved);
        this.http.post<any>(this.global.url + 'invoices/validate', { id: this.selected.id }).subscribe({
          next: (res) => {
            this.saving = false;
            const warnings = Array.isArray(res?.warnings) && res.warnings.length ? `\n${res.warnings.join('\n')}` : '';
            this.success = res?.valid ? `Fattura salvata e valida${warnings}` : 'Fattura salvata e validazione completata';
            this.loadInvoices();
            this.loadPaymentSchedule();
            this.loadEvents();
          },
          error: (err) => {
            this.saving = false;
            this.error = this.errorText(err);
            this.loadInvoices();
            this.loadEvents();
          },
        });
      },
      error: (err) => {
        this.saving = false;
        this.error = this.errorText(err);
      },
    });
  }

  saveDdt(): void {
    if (!this.canStartMutation()) return;
    if (!this.canManage) return;
    if (!this.canStartMutation()) return;
    this.saving = true;
    this.error = '';
    this.success = '';
    const endpoint = this.selectedDdt.id ? 'edit' : 'add';
    this.http.post<DeliveryNote>(this.global.url + 'invoices/ddt/' + endpoint, this.selectedDdt).subscribe({
      next: (res) => {
        this.selectedDdt = this.withDdtDefaults(res);
        this.pageMode = 'detail';
        this.updatePageModeRoute('detail', res.id);
        this.saving = false;
        this.success = 'DDT salvato';
        this.loadDdts();
      },
      error: (err) => {
        this.saving = false;
        this.error = this.errorText(err);
      },
    });
  }

  issueDdt(): void {
    if (!this.canStartMutation()) return;
    if (!this.canManage) return;
    if (!this.selectedDdt.id) {
      this.error = 'Salva il DDT prima di emetterlo';
      return;
    }
    if (!this.canStartMutation()) return;
    this.saving = true;
    this.error = '';
    this.success = '';
    this.http.post<DeliveryNote>(this.global.url + 'invoices/ddt/issue', { id: this.selectedDdt.id }).subscribe({
      next: (res) => {
        this.saving = false;
        this.selectedDdt = this.withDdtDefaults(res);
        this.success = 'DDT emesso';
        this.loadDdts();
      },
      error: (err) => {
        this.saving = false;
        this.error = this.errorText(err);
      },
    });
  }

  createInvoiceFromDdt(overrides: Record<string, boolean> = {}): void {
    if (!this.canStartMutation()) return;
    if (!this.canManage) return;
    const ids = this.selectedDdtIds.length ? this.selectedDdtIds : (this.selectedDdt.id ? [this.selectedDdt.id] : []);
    if (!ids.length) {
      this.error = 'Seleziona un DDT prima di creare la fattura differita';
      return;
    }
    if (!this.canStartMutation()) return;
    this.saving = true;
    this.error = '';
    this.success = '';
    this.http.post<Invoice>(this.global.url + 'invoices/ddt/create-invoice', { ids, ...overrides }).subscribe({
      next: (res) => {
        this.saving = false;
        this.selected = this.withInvoiceDefaults(res);
        this.selectedDdtIds = [];
        this.success = res.requiresCompletion
          ? 'Fattura differita creata in bozza. Completa i dati fiscali e IVA prima di salvarla o inviarla.'
          : 'Fattura differita creata';
        this.loadInvoices();
        this.loadDdts();
        this.loadPaymentSchedule();
        this.loadEvents();
      },
      error: (err) => void this.handleDeferredInvoiceWarning(err, overrides),
    });
  }

  private async handleDeferredInvoiceWarning(err: any, overrides: Record<string, boolean>): Promise<void> {
    this.saving = false;
    const code = String(err?.error?.code || '');
    const overrideByCode: Record<string, string> = {
      UNSIGNED_DELIVERY_RECEIPT_CONFIRMATION_REQUIRED: 'allowUnsignedDeliveryReceipt',
      DELIVERY_RECEIPT_RESERVATION_CONFIRMATION_REQUIRED: 'allowDeliveryReceiptReservation',
      REFUSED_DELIVERY_RECEIPT_CONFIRMATION_REQUIRED: 'allowRefusedDeliveryReceipt',
    };
    const flag = overrideByCode[code];
    if (!flag) {
      this.error = this.errorText(err);
      return;
    }
    const confirmed = await this.appDialog.confirm(
      String(err?.error?.error || 'La ricevuta presenta un’anomalia. Vuoi procedere comunque?'),
    );
    if (confirmed) this.createInvoiceFromDdt({ ...overrides, [flag]: true });
  }

  async generateInstallments(): Promise<void> {
    if (!this.canStartMutation()) return;
    if (!this.canManage) return;
    if (!this.selected.id) {
      this.error = 'Salva la fattura prima di generare le rate';
      return;
    }
    if (this.selected.paymentTermId) {
      if (!this.canStartMutation()) return;
    this.saving = true;
      this.error = '';
      this.success = '';
      this.http.post<Invoice>(this.global.url + 'invoices/installments/generate', {
        id: this.selected.id,
        paymentTermId: this.selected.paymentTermId,
      }).subscribe({
        next: (res) => {
          this.saving = false;
          this.selected = this.withInvoiceDefaults(res);
          this.success = 'Rate generate dal termine pagamento';
          this.loadPaymentSchedule();
          this.loadEvents();
        },
        error: (err) => {
          this.saving = false;
          this.error = this.errorText(err);
        },
      });
      return;
    }
    const countRaw = await this.appDialog.prompt('Quante rate vuoi generare?', '2', 'Genera piano rate', { inputLabel: 'Numero rate', inputType: 'number' });
    if (countRaw === null) return;
    const count = Number(countRaw);
    if (!Number.isInteger(count) || count <= 0) {
      this.error = 'Numero rate non valido';
      return;
    }
    const firstDueDate = await this.appDialog.prompt('Scegli la data della prima rata.', this.selected.dueDate || new Date().toISOString().slice(0, 10), 'Prima scadenza', { inputLabel: 'Data', inputType: 'date' });
    if (firstDueDate === null) return;
    const intervalRaw = await this.appDialog.prompt('Indica l’intervallo tra una rata e la successiva.', '30', 'Intervallo rate', { inputLabel: 'Giorni', inputType: 'number' });
    if (intervalRaw === null) return;
    const intervalDays = Number(intervalRaw);
    if (!Number.isInteger(intervalDays) || intervalDays <= 0) {
      this.error = 'Intervallo rate non valido';
      return;
    }
    if (!this.canStartMutation()) return;
    this.saving = true;
    this.error = '';
    this.success = '';
    this.http.post<Invoice>(this.global.url + 'invoices/installments/generate', {
      id: this.selected.id,
      count,
      firstDueDate,
      intervalDays,
      paymentMethod: this.selected.paymentMethod,
    }).subscribe({
      next: (res) => {
        this.saving = false;
        this.selected = this.withInvoiceDefaults(res);
        this.success = 'Rate generate';
        this.loadPaymentSchedule();
        this.loadEvents();
      },
      error: (err) => {
        this.saving = false;
        this.error = this.errorText(err);
      },
    });
  }

  saveInstallments(): void {
    if (!this.canStartMutation()) return;
    if (!this.canManage) return;
    if (!this.selected.id) {
      this.error = 'Salva la fattura prima di modificare le rate';
      return;
    }
    if (!this.canStartMutation()) return;
    this.saving = true;
    this.error = '';
    this.success = '';
    this.http.post<Invoice>(this.global.url + 'invoices/installments/save', {
      invoiceId: this.selected.id,
      installments: this.selected.installments || [],
    }).subscribe({
      next: (res) => {
        this.saving = false;
        this.selected = this.withInvoiceDefaults(res);
        this.success = 'Rate salvate';
        this.loadPaymentSchedule();
        this.loadEvents();
      },
      error: (err) => {
        this.saving = false;
        this.error = this.errorText(err);
      },
    });
  }

  async deleteInstallments(): Promise<void> {
    if (!this.canStartMutation()) return;
    if (!this.canManage) return;
    if (!this.selected.id || !await this.appDialog.confirm('Eliminare il piano rate?')) return;
    if (!this.canStartMutation()) return;
    this.saving = true;
    this.error = '';
    this.success = '';
    this.http.post<Invoice>(this.global.url + 'invoices/installments/delete', { invoiceId: this.selected.id }).subscribe({
      next: (res) => {
        this.saving = false;
        this.selected = this.withInvoiceDefaults(res);
        this.success = 'Rate eliminate';
        this.loadPaymentSchedule();
        this.loadEvents();
      },
      error: (err) => {
        this.saving = false;
        this.error = this.errorText(err);
      },
    });
  }

  async deleteDdt(): Promise<void> {
    if (!this.canStartMutation()) return;
    if (!this.canDeleteDrafts) return;
    if (!this.selectedDdt.id || !await this.appDialog.confirm('Eliminare questa bozza DDT?')) return;
    if (!this.canStartMutation()) return;
    this.saving = true;
    this.error = '';
    this.success = '';
    this.http.post<any>(this.global.url + 'invoices/ddt/delete', { id: this.selectedDdt.id }).subscribe({
      next: () => {
        this.saving = false;
        this.success = 'DDT eliminato';
        this.newDdt();
        this.loadDdts();
      },
      error: (err) => {
        this.saving = false;
        this.error = this.errorText(err);
      },
    });
  }

  async cancelDdt(): Promise<void> {
    if (!this.canStartMutation()) return;
    if (!this.canManage) return;
    if (!this.selectedDdt.id) return;
    const reason = await this.appDialog.prompt(
      'Indica il motivo dell’annullamento. Il numero DDT resterà nello storico.',
      '',
      'Annulla DDT',
      { inputLabel: 'Motivo', confirmLabel: 'Annulla DDT' },
    );
    if (!reason) return;
    if (!this.canStartMutation()) return;
    this.saving = true;
    this.http.post<DeliveryNote>(this.global.url + 'invoices/ddt/cancel', {
      id: this.selectedDdt.id,
      reason,
    }).subscribe({
      next: (res) => {
        this.saving = false;
        this.selectedDdt = this.withDdtDefaults(res);
        this.success = 'DDT annullato';
        this.loadDdts();
      },
      error: (err) => {
        this.saving = false;
        this.error = this.errorText(err);
      },
    });
  }

  saveSupplier(): void {
    if (this.pageMode === 'detail' && !this.selectedSupplier.id) return;
    if (!this.canStartMutation()) return;
    if (!this.canManage) return;
    if (!this.selectedSupplier.name?.trim()) {
      this.error = 'Nome fornitore obbligatorio';
      return;
    }
    if (!this.canStartMutation()) return;
    this.saving = true;
    this.error = '';
    this.success = '';
    this.http.post<Supplier>(this.global.url + 'invoices/suppliers/save', this.selectedSupplier).subscribe({
      next: (res) => {
        this.saving = false;
        this.selectedSupplier = { ...this.emptySupplier(), ...res };
        this.pageMode = 'detail';
        this.updatePageModeRoute('detail', res.id);
        this.success = 'Fornitore salvato';
        this.loadSuppliers();
      },
      error: (err) => {
        this.saving = false;
        this.error = this.errorText(err);
      },
    });
  }

  async deleteSupplier(): Promise<void> {
    if (!this.canStartMutation()) return;
    if (!this.canManage) return;
    if (!this.selectedSupplier.id || !await this.appDialog.confirm('Eliminare questo fornitore?')) return;
    if (!this.canStartMutation()) return;
    this.saving = true;
    this.error = '';
    this.success = '';
    this.http.post<any>(this.global.url + 'invoices/suppliers/delete', { id: this.selectedSupplier.id }).subscribe({
      next: () => {
        this.saving = false;
        this.selectedSupplier = this.emptySupplier();
        this.success = 'Fornitore eliminato';
        this.loadSuppliers();
      },
      error: (err) => {
        this.saving = false;
        this.error = this.errorText(err);
      },
    });
  }

  activePaymentTerms(): InvoicePaymentTerm[] {
    return this.paymentTerms.filter((item) => item.active !== false);
  }

  activeBankAccounts(): InvoiceBankAccount[] {
    return this.bankAccounts.filter((item) => item.active !== false);
  }

  activeServiceItems(): InvoiceServiceItem[] {
    return this.serviceItems.filter((item) => item.active !== false);
  }

  editPaymentTerm(term: InvoicePaymentTerm): void {
    this.activeSettingsEditor = 'paymentTerm';
    this.selectedPaymentTerm = { ...this.emptyPaymentTerm(), ...term };
  }

  newPaymentTerm(): void {
    if (!this.canManageInvoiceSettings) return;
    this.selectedPaymentTerm = this.emptyPaymentTerm();
  }

  savePaymentTerm(): void {
    if (!this.canStartMutation()) return;
    if (!this.canManageInvoiceSettings) return;
    if (!this.canStartMutation()) return;
    this.saving = true;
    this.error = '';
    this.success = '';
    this.http.post<InvoicePaymentTerm>(this.global.url + 'invoices/settings/payment-terms/save', this.selectedPaymentTerm).subscribe({
      next: (res) => {
        this.saving = false;
        this.selectedPaymentTerm = { ...this.emptyPaymentTerm(), ...res };
        this.success = 'Termine pagamento salvato';
        this.loadInvoiceSettings();
      },
      error: (err) => {
        this.saving = false;
        this.error = this.errorText(err);
      },
    });
  }

  async deletePaymentTerm(): Promise<void> {
    if (!this.canStartMutation()) return;
    if (!this.canManageInvoiceSettings) return;
    if (!this.selectedPaymentTerm.id || !await this.appDialog.confirm('Disattivare questo termine pagamento?')) return;
    if (!this.canStartMutation()) return;
    this.saving = true;
    this.error = '';
    this.success = '';
    this.http.post<any>(this.global.url + 'invoices/settings/payment-terms/delete', { id: this.selectedPaymentTerm.id }).subscribe({
      next: () => {
        this.saving = false;
        this.selectedPaymentTerm = this.emptyPaymentTerm();
        this.success = 'Termine pagamento disattivato';
        this.loadInvoiceSettings();
      },
      error: (err) => {
        this.saving = false;
        this.error = this.errorText(err);
      },
    });
  }

  editBankAccount(account: InvoiceBankAccount): void {
    this.selectedBankAccount = { ...this.emptyBankAccount(), ...account };
  }

  newBankAccount(): void {
    if (!this.canManageInvoiceSettings) return;
    this.selectedBankAccount = this.emptyBankAccount();
  }

  saveBankAccount(): void {
    if (!this.canStartMutation()) return;
    if (!this.canManageInvoiceSettings) return;
    if (!this.canStartMutation()) return;
    this.saving = true;
    this.error = '';
    this.success = '';
    this.http.post<InvoiceBankAccount>(this.global.url + 'invoices/settings/bank-accounts/save', this.selectedBankAccount).subscribe({
      next: (res) => {
        this.saving = false;
        this.selectedBankAccount = { ...this.emptyBankAccount(), ...res };
        this.success = 'Banca salvata';
        this.loadInvoiceSettings();
      },
      error: (err) => {
        this.saving = false;
        this.error = this.errorText(err);
      },
    });
  }

  async deleteBankAccount(): Promise<void> {
    if (!this.canStartMutation()) return;
    if (!this.canManageInvoiceSettings) return;
    if (!this.selectedBankAccount.id || !await this.appDialog.confirm('Disattivare questa banca?')) return;
    if (!this.canStartMutation()) return;
    this.saving = true;
    this.error = '';
    this.success = '';
    this.http.post<any>(this.global.url + 'invoices/settings/bank-accounts/delete', { id: this.selectedBankAccount.id }).subscribe({
      next: () => {
        this.saving = false;
        this.selectedBankAccount = this.emptyBankAccount();
        this.success = 'Banca disattivata';
        this.loadInvoiceSettings();
      },
      error: (err) => {
        this.saving = false;
        this.error = this.errorText(err);
      },
    });
  }

  editServiceItem(item: InvoiceServiceItem): void {
    this.activeSettingsEditor = 'serviceItem';
    this.selectedServiceItem = { ...this.emptyServiceItem(), ...item };
  }

  newServiceItem(): void {
    if (!this.canManageInvoiceSettings) return;
    this.selectedServiceItem = this.emptyServiceItem();
  }

  saveServiceItem(): void {
    if (!this.canStartMutation()) return;
    if (!this.canManageInvoiceSettings) return;
    if (!this.canStartMutation()) return;
    this.saving = true;
    this.error = '';
    this.success = '';
    this.http.post<InvoiceServiceItem>(this.global.url + 'invoices/settings/service-items/save', this.selectedServiceItem).subscribe({
      next: (res) => {
        this.saving = false;
        this.selectedServiceItem = { ...this.emptyServiceItem(), ...res };
        this.success = 'Servizio salvato';
        this.loadInvoiceSettings();
      },
      error: (err) => {
        this.saving = false;
        this.error = this.errorText(err);
      },
    });
  }

  async deleteServiceItem(): Promise<void> {
    if (!this.canStartMutation()) return;
    if (!this.canManageInvoiceSettings) return;
    if (!this.selectedServiceItem.id || !await this.appDialog.confirm('Disattivare questo servizio?')) return;
    if (!this.canStartMutation()) return;
    this.saving = true;
    this.error = '';
    this.success = '';
    this.http.post<any>(this.global.url + 'invoices/settings/service-items/delete', { id: this.selectedServiceItem.id }).subscribe({
      next: () => {
        this.saving = false;
        this.selectedServiceItem = this.emptyServiceItem();
        this.success = 'Servizio disattivato';
        this.loadInvoiceSettings();
      },
      error: (err) => {
        this.saving = false;
        this.error = this.errorText(err);
      },
    });
  }

  addCustomerVatProfile(): void {
    this.customerInvoiceDefaults.vatProfiles = [
      ...(this.customerInvoiceDefaults.vatProfiles || []),
      {
        code: '',
        label: '',
        vatRate: 22,
        vatNature: '',
        splitPayment: false,
        vatExigibility: 'I',
      },
    ];
  }

  removeCustomerVatProfile(index: number): void {
    if ((this.customerInvoiceDefaults.vatProfiles || []).length <= 1) return;
    this.customerInvoiceDefaults.vatProfiles = this.customerInvoiceDefaults.vatProfiles.filter((_, i) => i !== index);
  }

  onCustomerVatProfileRateChange(profile: InvoiceCustomerVatProfile): void {
    if (Number(profile.vatRate || 0) !== 0) profile.vatNature = '';
  }

  onCustomerVatProfileSplitPaymentChange(profile: InvoiceCustomerVatProfile): void {
    if (profile.splitPayment) profile.vatExigibility = 'S';
  }

  saveCustomerInvoiceDefaults(): void {
    if (!this.canStartMutation()) return;
    if (!this.canManageInvoiceSettings) return;
    if (!this.canStartMutation()) return;
    this.saving = true;
    this.error = '';
    this.success = '';
    const payload = this.normalizeCustomerInvoiceDefaults(this.customerInvoiceDefaults);
    this.http.post<InvoiceCustomerInvoiceDefaults>(
      this.global.url + 'invoices/settings/customer-invoice-defaults/save',
      payload,
    ).subscribe({
      next: (res) => {
        this.saving = false;
        this.customerInvoiceDefaults = this.normalizeCustomerInvoiceDefaults(res);
        this.success = 'Generazione fattura da cliente salvata';
      },
      error: (err) => {
        this.saving = false;
        this.error = this.errorText(err);
      },
    });
  }

  generateXml(): void {
    if (!this.canManage) return;
    if (!this.selected.id) {
      this.error = 'Salva la fattura prima di generare XML';
      return;
    }
    this.runInvoiceAction('generate-xml', 'XML generato', (res: any) => {
      this.xmlPreview = res?.xmlContent || '';
      if (res?.xmlFilename) this.selected.xmlFilename = res.xmlFilename;
    });
  }

  issue(): void {
    if (!this.canIssueInvoice()) return;
    this.runInvoiceAction('issue', 'Fattura emessa localmente');
  }

  send(): void {
    if (!this.canTransmitInvoice()) return;
    this.prepareRecipientForSubmit();
    this.runInvoiceAction('send', 'Fattura inviata al provider');
  }

  sync(): void {
    if (!this.canManage) return;
    this.runInvoiceAction('get', 'Dati aggiornati da MVanager');
  }

  saveValidateSend(): void {
    if (!this.canStartMutation()) return;
    if (!this.canTransmitInvoice()) return;
    this.prepareRecipientForSubmit();
    if (this.isProforma(this.selected)) {
      this.error = 'La proforma va convertita in fattura prima dell’invio SdI';
      return;
    }
    if (!this.canStartMutation()) return;
    this.saving = true;
    this.error = '';
    this.success = '';
    const recipient = this.stringValue(this.sendEmailRecipient);
    if (this.selected.id && !this.canEdit()) {
      this.validateAndSendInvoice(this.selected, recipient);
      return;
    }

    const endpoint = this.selected.id ? 'edit' : 'add';
    from(this.persistInvoice(endpoint)).subscribe({
      next: (saved) => {
        this.selected = this.withInvoiceDefaults(saved);
        this.syncInvoiceEmailRecipient();
        this.validateAndSendInvoice(this.selected, recipient);
      },
      error: (err) => {
        this.saving = false;
        this.error = this.errorText(err);
      },
    });
  }

  private async sendWithSequenceConfirmation(invoiceId: number): Promise<Invoice | null> {
    let sequenceConfirmation: string | undefined;
    // The server rechecks the current list on every retry, so a changed list needs a new confirmation.
    while (true) {
      try {
        return await firstValueFrom(this.http.post<Invoice>(this.global.url + 'invoices/send', {
          id: invoiceId, ...(sequenceConfirmation ? { sequenceConfirmation } : {}),
        }));
      } catch (error: any) {
        const warning = error?.status === 409 && error.error?.code === 'PREVIOUS_INVOICES_UNSENT'
          ? error.error.sequenceWarning : null;
        if (!warning || !Array.isArray(warning.documents) || !warning.fingerprint) throw error;
        const choice = await this.appDialog.choosePendingInvoices({ documents: warning.documents,
          ...(warning.gaps?.length ? { gaps: warning.gaps, currentNumber: warning.currentNumber } : {}),
        });
        if (!choice) return null;
        if (choice.action === 'open') {
          const document = warning.documents.find((candidate: any) => candidate.id === choice.invoiceId);
          if (document) this.selectInvoice(this.withInvoiceDefaults(document));
          return null;
        }
        sequenceConfirmation = warning.fingerprint;
      }
    }
  }

  private validateAndSendInvoice(invoice: Invoice, recipient = this.stringValue(this.sendEmailRecipient)): void {
    this.http.post<any>(this.global.url + 'invoices/validate', { id: invoice.id }).subscribe({
      next: () => {
        from(this.sendWithSequenceConfirmation(invoice.id!)).subscribe({
          next: (sent) => {
            if (!sent) { this.saving = false; return; }
            const email = this.stringValue(recipient);
            this.selected = this.withInvoiceDefaults(sent);
            this.syncInvoiceEmailRecipient();
            if (email) this.sendEmailRecipient = email;
            if (!email) {
              this.finishInvoiceDelivery('Fattura salvata, validata e inviata al provider');
              return;
            }
            this.http.post<any>(this.global.url + 'invoices/send-email', { id: this.selected.id, email }).subscribe({
              next: () => this.finishInvoiceDelivery('Fattura salvata, validata, inviata al provider e spedita via email'),
              error: (emailErr) => this.finishInvoiceDelivery('Fattura inviata al provider, ma email non spedita', emailErr),
            });
          },
          error: (err) => this.finishInvoiceDelivery('', err),
        });
      },
      error: (err) => this.finishInvoiceDelivery('', err),
    });
  }

  private finishInvoiceDelivery(message: string, error?: any): void {
    this.saving = false;
    this.success = message;
    this.error = error ? this.errorText(error) : '';
    this.loadInvoices();
    this.loadPaymentSchedule();
    this.loadEvents();
    this.loadStatusReport();
  }

  async createCreditNote(): Promise<void> {
    if (!this.canStartMutation()) return;
    if (!this.canCreateCreditNote()) {
      this.error = 'Puoi creare una nota di credito solo da una fattura di vendita già inviata, consegnata o pagata';
      return;
    }
    const reason = await this.appDialog.prompt('Indica il motivo della nota di credito.', `Nota credito fattura ${invoiceNumber(this.selected)}`, 'Crea nota di credito', { inputLabel: 'Motivo' });
    if (reason === null) return;
    if (!this.canStartMutation()) return;
    this.saving = true;
    this.error = '';
    this.success = '';
    this.http.post<Invoice>(this.global.url + 'invoices/credit-note', { id: this.selected.id, reason }).subscribe({
      next: (res) => {
        this.saving = false;
        this.selected = this.withInvoiceDefaults(res);
        this.pageMode = 'detail';
        this.updatePageModeRoute('detail', res.id);
        this.xmlPreview = '';
        this.success = 'Nota credito creata';
        this.loadInvoices();
        this.loadEvents();
      },
      error: (err) => {
        this.saving = false;
        this.error = this.errorText(err);
      },
    });
  }

  async createDebitNote(): Promise<void> {
    if (!this.canStartMutation()) return;
    if (!this.canManage) return;
    if (!this.selected.id) {
      this.error = 'Seleziona una fattura prima di creare la nota debito';
      return;
    }
    const reason = await this.appDialog.prompt('Indica il motivo della nota di debito.', `Nota debito fattura ${invoiceNumber(this.selected)}`, 'Crea nota di debito', { inputLabel: 'Motivo' });
    if (reason === null) return;
    if (!this.canStartMutation()) return;
    this.saving = true;
    this.error = '';
    this.success = '';
    this.http.post<Invoice>(this.global.url + 'invoices/debit-note', { id: this.selected.id, reason }).subscribe({
      next: (res) => {
        this.saving = false;
        this.selected = this.withInvoiceDefaults(res);
        this.xmlPreview = '';
        this.success = 'Nota debito creata';
        this.loadInvoices();
        this.loadEvents();
      },
      error: (err) => {
        this.saving = false;
        this.error = this.errorText(err);
      },
    });
  }

  convertProforma(): void {
    if (!this.canStartMutation()) return;
    if (!this.canManage) return;
    if (!this.selected.id || !this.isProforma(this.selected)) {
      this.error = 'Seleziona una proforma da convertire';
      return;
    }
    if (!this.canStartMutation()) return;
    this.saving = true;
    this.error = '';
    this.success = '';
    this.http.post<Invoice>(this.global.url + 'invoices/convert-proforma', { id: this.selected.id }).subscribe({
      next: (res) => {
        this.saving = false;
        this.selected = this.withInvoiceDefaults(res);
        this.success = 'Proforma convertita in fattura';
        this.loadInvoices();
        this.loadPaymentSchedule();
        this.loadEvents();
        this.loadStatusReport();
      },
      error: (err) => {
        this.saving = false;
        this.error = this.errorText(err);
      },
    });
  }

  validate(): void {
    if (!this.canManage) return;
    this.prepareRecipientForSubmit();
    this.runInvoiceAction('validate', 'Validazione completata', (res: any) => {
      const warnings = Array.isArray(res?.warnings) && res.warnings.length ? `\n${res.warnings.join('\n')}` : '';
      this.success = res?.valid ? `Fattura valida${warnings}` : 'Validazione completata';
    });
  }

  downloadPdf(): void {
    if (!this.canStartMutation()) return;
    if (!this.selected.id) {
      this.error = 'Salva la fattura prima di scaricare il PDF';
      return;
    }
    if (!this.canStartMutation()) return;
    this.saving = true;
    this.error = '';
    this.http.post(this.global.url + 'invoices/pdf', { id: this.selected.id }, { responseType: 'blob' }).subscribe({
      next: (blob) => {
        this.saving = false;
        void downloadFile(blob, `fattura-${this.selected.number || this.selected.id}.pdf`);
      },
      error: (err) => {
        this.saving = false;
        this.error = this.errorText(err);
      },
    });
  }

  downloadDdtPdf(): void {
    if (!this.canStartMutation()) return;
    if (!this.selectedDdt.id) {
      this.error = 'Salva il DDT prima di scaricare il PDF';
      return;
    }
    if (!this.canStartMutation()) return;
    this.saving = true;
    this.error = '';
    this.http.post(this.global.url + 'invoices/ddt/pdf', { id: this.selectedDdt.id }, { responseType: 'blob' }).subscribe({
      next: (blob) => {
        this.saving = false;
        void downloadFile(blob, `ddt-${this.selectedDdt.number || this.selectedDdt.id}.pdf`);
      },
      error: (err) => {
        this.saving = false;
        this.error = this.errorText(err);
      },
    });
  }

  emailInvoice(): void {
    if (!this.canStartMutation()) return;
    if (!this.canManage) return;
    if (!this.selected.id) {
      this.error = 'Salva il documento prima di inviarlo via email';
      return;
    }
    const email = this.stringValue(this.sendEmailRecipient);
    if (!email) {
      this.error = 'Inserisci un indirizzo email nella sezione Principali';
      return;
    }
    if (!this.canStartMutation()) return;
    this.saving = true;
    this.error = '';
    this.success = '';
    this.http.post<any>(this.global.url + 'invoices/send-email', { id: this.selected.id, email }).subscribe({
      next: () => {
        this.saving = false;
        this.success = 'Documento inviato via email';
        this.loadEvents();
      },
      error: (err) => {
        this.saving = false;
        this.error = this.errorText(err);
      },
    });
  }

  async emailDdt(): Promise<void> {
    if (!this.canStartMutation()) return;
    if (!this.canManage) return;
    if (!this.selectedDdt.id) {
      this.error = 'Salva il DDT prima di inviarlo via email';
      return;
    }
    const email = await this.appDialog.prompt('Inserisci l’indirizzo a cui inviare il DDT.', '', 'Invia DDT via email', { inputLabel: 'Email destinatario', inputType: 'email', confirmLabel: 'Invia' });
    if (!email) return;
    if (!this.canStartMutation()) return;
    this.saving = true;
    this.error = '';
    this.success = '';
    this.http.post<any>(this.global.url + 'invoices/ddt/send-email', { id: this.selectedDdt.id, email }).subscribe({
      next: () => {
        this.saving = false;
        this.success = 'DDT inviato via email';
      },
      error: (err) => {
        this.saving = false;
        this.error = this.errorText(err);
      },
    });
  }

  importPassive(): void {
    if (!this.canStartMutation()) return;
    if (!this.canManage) return;
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.xml,text/xml,application/xml';
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        if (!this.canStartMutation()) return;
    this.saving = true;
        this.error = '';
        this.success = '';
        this.http.post<any>(this.global.url + 'invoices/import-passive-xml', {
          filename: file.name,
          xmlContent: String(reader.result || ''),
        }).subscribe({
          next: (res) => {
            this.saving = false;
            this.success = res?.duplicate ? 'Fattura passiva già importata' : 'Fattura passiva importata';
            if (res?.invoice) this.selected = this.withInvoiceDefaults(res.invoice);
            this.directionFilter = 'inbound';
            this.loadInvoices();
            this.loadPaymentSchedule();
            this.loadSuppliers();
            this.loadEvents();
          },
          error: (err) => {
            this.saving = false;
            this.error = this.errorText(err);
          },
        });
      };
      reader.onerror = () => {
        this.error = 'Errore lettura file XML';
      };
      reader.readAsText(file);
    };
    input.click();
  }

  importSalesHistory(): void {
    if (!this.canStartMutation()) return;
    if (!this.canManage) return;
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    input.accept = '.xml,.zip,text/xml,application/xml,application/zip';
    input.onchange = async () => {
      const files = Array.from(input.files || []);
      if (!files.length) return;
      if (!this.canStartMutation()) return;
    this.saving = true;
      this.error = '';
      this.success = '';
      try {
        const xmlFiles = await this.readSalesHistoryFiles(files);
        if (!xmlFiles.length) {
          this.saving = false;
          this.error = 'Nessun XML fattura trovato nel file selezionato';
          return;
        }
        this.http.post<any>(this.global.url + 'invoices/import-sales-history-xml', {
          files: xmlFiles,
        }).subscribe({
          next: (res) => {
            this.saving = false;
            const errors = Number(res?.errors?.length || 0);
            const duplicates = Number(res?.duplicates?.length || 0);
            this.success = `Storico vendita importato: ${res?.imported || 0} importate, ${duplicates} duplicate, ${errors} errori`;
            if (errors && res?.errors?.[0]?.message) {
              this.error = `Alcuni file non importati: ${res.errors[0].filename || 'file'} - ${res.errors[0].message}`;
            }
            this.directionFilter = 'outbound';
            this.loadInvoices();
            this.loadPaymentSchedule();
            this.loadEconomicSummary();
            this.loadCustomers();
          },
          error: (err) => {
            this.saving = false;
            this.error = this.errorText(err);
          },
        });
      } catch (err: any) {
        this.saving = false;
        this.error = err?.message || 'Errore lettura storico Winfatt';
      }
    };
    input.click();
  }

  private async readSalesHistoryFiles(files: File[]): Promise<Array<{ filename: string; xmlContent: string }>> {
    const result: Array<{ filename: string; xmlContent: string }> = [];
    for (const file of files) {
      const name = file.name || 'fattura.xml';
      if (name.toLowerCase().endsWith('.zip')) {
        const zip = await JSZip.loadAsync(file);
        const entries = Object.values(zip.files)
          .filter((entry) => !entry.dir && entry.name.toLowerCase().endsWith('.xml'));
        for (const entry of entries) {
          result.push({
            filename: entry.name.split('/').pop() || entry.name,
            xmlContent: await entry.async('string'),
          });
        }
        continue;
      }
      if (name.toLowerCase().endsWith('.xml') || file.type.includes('xml')) {
        result.push({
          filename: name,
          xmlContent: await file.text(),
        });
      }
    }
    return result;
  }

  async markPaid(): Promise<void> {
    if (!this.canStartMutation()) return;
    if (!this.canManage) return;
    if (!this.selected.id) {
      this.error = 'Salva la fattura prima di segnarla come saldata';
      return;
    }
    const residual = Number(this.selected.residualAmount ?? this.selected.total ?? 0);
    const formattedResidual = residual.toLocaleString('it-IT', { style: 'currency', currency: 'EUR' });
    if (!await this.appDialog.confirm(`Segnare questa fattura come completamente saldata per ${formattedResidual}?`)) return;
    const paymentDate = await this.appDialog.prompt('Scegli la data del pagamento.', this.todayInputDate(), 'Registra saldo fattura', { inputLabel: 'Data pagamento', inputType: 'date' });
    if (paymentDate === null) return;
    if (!this.parseDate(paymentDate)) {
      this.error = 'Data pagamento non valida. Usa il formato AAAA-MM-GG';
      return;
    }
    if (!this.canStartMutation()) return;
    this.saving = true;
    this.error = '';
    this.success = '';
    this.http.post<Invoice>(this.global.url + 'invoices/mark-paid', {
      id: this.selected.id,
      paymentDate,
      method: this.selected.paymentMethod,
    }).subscribe({
      next: (res) => {
        this.saving = false;
        this.selected = this.withInvoiceDefaults(res);
        this.success = 'Fattura segnata come saldata';
        this.loadInvoices();
        this.loadPaymentSchedule();
        this.loadEvents();
        this.loadStatusReport();
      },
      error: (err) => {
        this.saving = false;
        this.error = this.errorText(err);
      },
    });
  }

  async registerPayment(): Promise<void> {
    if (!this.canStartMutation()) return;
    if (!this.canManage) return;
    if (!this.selected.id) {
      this.error = 'Salva la fattura prima di registrare un pagamento';
      return;
    }
    const residual = Number(this.selected.residualAmount || this.selected.total || 0);
    const rawAmount = await this.appDialog.prompt('Inserisci l’importo ricevuto.', residual.toFixed(2), 'Registra pagamento', { inputLabel: 'Importo', inputType: 'number' });
    if (rawAmount === null) return;
    const amount = Number(String(rawAmount).replace(',', '.'));
    if (!Number.isFinite(amount) || amount <= 0) {
      this.error = 'Importo pagamento non valido';
      return;
    }
    const paymentDate = await this.appDialog.prompt('Scegli la data del pagamento.', this.todayInputDate(), 'Registra pagamento', { inputLabel: 'Data pagamento', inputType: 'date' });
    if (paymentDate === null) return;
    if (!this.parseDate(paymentDate)) {
      this.error = 'Data pagamento non valida. Usa il formato AAAA-MM-GG';
      return;
    }
    if (!this.canStartMutation()) return;
    this.saving = true;
    this.error = '';
    this.success = '';
    this.http.post<Invoice>(this.global.url + 'invoices/register-payment', {
      id: this.selected.id,
      amount,
      paymentDate,
      method: this.selected.paymentMethod,
    }).subscribe({
      next: (res) => {
        this.saving = false;
        this.selected = this.withInvoiceDefaults(res);
        this.success = 'Pagamento registrato';
        this.loadInvoices();
        this.loadPaymentSchedule();
        this.loadEvents();
      },
      error: (err) => {
        this.saving = false;
        this.error = this.errorText(err);
      },
    });
  }

  async deletePayment(payment: InvoicePayment): Promise<void> {
    if (!this.canStartMutation()) return;
    if (!this.canManage) return;
    if (!payment.id || !await this.appDialog.confirm('Eliminare questo pagamento?')) return;
    if (!this.canStartMutation()) return;
    this.saving = true;
    this.error = '';
    this.success = '';
    this.http.post<Invoice>(this.global.url + 'invoices/payments/delete', { id: payment.id }).subscribe({
      next: (res) => {
        this.saving = false;
        this.selected = this.withInvoiceDefaults(res);
        this.success = 'Pagamento eliminato';
        this.loadInvoices();
        this.loadPaymentSchedule();
        this.loadEvents();
      },
      error: (err) => {
        this.saving = false;
        this.error = this.errorText(err);
      },
    });
  }

  async deleteDraft(): Promise<void> {
    if (!this.canDeleteDrafts) return;
    if (!this.selected.id || !await this.appDialog.confirm('Eliminare questa bozza fattura?')) return;
    this.runInvoiceAction('delete', 'Bozza eliminata', () => {
      this.newInvoice();
    });
  }

  eventsError = '';
  loadEvents(): void {
    this.eventsError = '';
    const id=this.selected.id, generation=this.documentLoadGeneration;
    if (!this.selected.id) {
      this.events = [];
      return;
    }
    this.http
      .post<InvoiceEvent[]>(this.global.url + 'invoices/events', { invoiceId: this.selected.id })
      .subscribe({
        next: (res) => {
          if (this.destroyed || id !== this.selected.id || generation !== this.documentLoadGeneration) return;
          this.events = res || [];
        },
        error: () => {
          if (this.destroyed || id !== this.selected.id || generation !== this.documentLoadGeneration) return;
          this.events = [];
          this.eventsError = 'Impossibile caricare lo storico della fattura. Riapri la scheda per riprovare.';
        },
      });
  }

  loadStatusReport(): void {
    const id=this.selected.id, generation=this.documentLoadGeneration;
    if (!this.selected.id) {
      this.statusReport = null;
      return;
    }
    this.http.post<InvoiceStatusReport>(this.global.url + 'invoices/status-report', { id: this.selected.id }).subscribe({
      next: (res) => {
          if (this.destroyed || id !== this.selected.id || generation !== this.documentLoadGeneration) return;
        this.statusReport = res || null;
      },
      error: () => {
        if (this.destroyed || id !== this.selected.id || generation !== this.documentLoadGeneration) return;
        this.statusReport = null;
      },
    });
  }

  get canManage(): boolean {
    return this.global.hasPermission('INVOICES_MANAGE');
  }

  get canManageInvoiceSettings(): boolean {
    return this.global.hasPermission('INVOICES_SETTINGS_MANAGE');
  }

  get canDeleteDrafts(): boolean {
    return this.global.hasPermission('INVOICES_DELETE_DRAFTS');
  }

  get canManageCreditNotes(): boolean {
    return this.global.hasPermission('INVOICES_CREDIT_NOTES');
  }

  canIssueInvoice(): boolean {
    return this.canManage && this.canIssueSelectedDocumentType();
  }

  canTransmitInvoice(): boolean {
    return this.global.hasPermission('INVOICES_SEND_SDI') && this.canIssueSelectedDocumentType();
  }

  canSelectInvoiceType(type: string): boolean {
    return this.selected.type === type || this.canIssueSelectedDocumentType(type);
  }

  private canIssueSelectedDocumentType(type = this.selected.type): boolean {
    return this.isInbound(this.selected) || !['TD04', 'TD08'].includes(type) || this.canManageCreditNotes;
  }

  canEdit(): boolean {
    return !this.loadingSelectedDocument && !this.selectedDocumentUnavailable && this.canManage && (!this.selected.id || ['draft', 'rejected'].includes(this.selected.status));
  }

  isProforma(invoice: Partial<Invoice>): boolean {
    return ['PF', 'PROFORMA'].includes(this.stringValue(invoice.type).toUpperCase());
  }

  canSendElectronic(): boolean {
    return this.canManage && !!this.selected.id && !this.isProforma(this.selected) && this.selected.provider !== 'winfatt';
  }

  canCreateCreditNote(): boolean {
    if (!this.canManageCreditNotes) return false;
    if (!this.selected.id || this.selected.direction === 'inbound') return false;
    if (this.isProforma(this.selected) || this.isCreditOrDebitNote(this.selected)) return false;
    return ['sent', 'delivered', 'paid'].includes(this.stringValue(this.selected.status).toLowerCase());
  }

  statusLabel(status: string): string {
    const labels: Record<string, string> = {
      draft: 'Bozza',
      issued: 'Emessa',
      sent: 'Inviata',
      delivered: 'Consegnata',
      rejected: 'Scartata',
      paid: 'Pagata',
      cancelled: 'Annullata',
      received: 'Ricevuta',
      invoiced: 'Fatturato',
    };
    return labels[status] || status || '-';
  }

  paymentStatusLabel(status?: string): string {
    const labels: Record<string, string> = {
      unpaid: 'Non pagata',
      partial: 'Parziale',
      paid: 'Pagata',
      credited: 'Da compensare',
    };
    return labels[status || 'unpaid'] || status || 'Non pagata';
  }

  installmentStatusLabel(status?: string): string {
    const labels: Record<string, string> = {
      open: 'Aperta',
      partial: 'Parziale',
      paid: 'Pagata',
      cancelled: 'Annullata',
      unpaid: 'Aperta',
    };
    return labels[status || 'open'] || status || 'Aperta';
  }

  outcomeClass(severity?: string): string {
    return `outcome-${this.stringValue(severity || 'info')}`;
  }

  linkedDocuments(): Array<{ label: string; detail: string; invoiceId?: number | null; deliveryNoteId?: number | null }> {
    const links: Array<{ label: string; detail: string; invoiceId?: number | null; deliveryNoteId?: number | null }> = [];
    if (this.selected.relatedInvoiceNumber) {
      links.push({
        label: this.selected.type === 'TD05' ? 'Fattura origine nota debito' : 'Fattura origine nota credito',
        detail: [
          this.selected.relatedInvoiceNumber,
          this.selected.relatedInvoiceDate ? `del ${this.selected.relatedInvoiceDate}` : '',
        ].filter(Boolean).join(' '),
        invoiceId: this.selected.relatedInvoiceId,
      });
    }
    const rawRefs = this.selected.deliveryNoteRefs;
    if (rawRefs) {
      try {
        const refs = Array.isArray(rawRefs) ? rawRefs : JSON.parse(rawRefs);
        for (const ref of refs || []) {
          links.push({
            label: 'DDT collegato',
            detail: [ref.number, ref.date ? `del ${ref.date}` : ''].filter(Boolean).join(' '),
            deliveryNoteId: Number(ref.id) || null,
          });
        }
      } catch {
        links.push({ label: 'DDT collegati', detail: String(rawRefs) });
      }
    }
    return links;
  }

  openLinkedInvoice(invoiceId?: number | null): void {
    if (!invoiceId) return;
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { view: 'invoices', direction: 'outbound', mode: 'detail', entityId: invoiceId },
      queryParamsHandling: 'merge',
    });
  }

  openLinkedDdt(deliveryNoteId?: number | null): void {
    if (!deliveryNoteId) return;
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { view: 'ddt', direction: null, mode: 'detail', entityId: deliveryNoteId },
      queryParamsHandling: 'merge',
    });
  }

  supplierLocation(supplier: Supplier): string {
    return [supplier.city, supplier.province].filter((item) => this.stringValue(item)).join(' ') || 'Sede non indicata';
  }

  economicChartMax(summary: EconomicSummary): number {
    const values = summary.monthly.flatMap((row) => [
      Math.abs(Number(row.revenue || 0)),
      Math.abs(Number(row.costs || 0)),
      Math.abs(Number(row.grossProfit || 0)),
    ]);
    return Math.max(...values, 1);
  }

  economicBarWidth(value: number, summary: EconomicSummary): string {
    return `${Math.max(Math.abs(Number(value || 0)) / this.economicChartMax(summary) * 100, 1)}%`;
  }

  private runInvoiceAction(endpoint: string, message: string, after?: (res: any) => void): void {
    if (!this.canStartMutation()) return;
    if (!this.selected.id) {
      this.error = 'Salva la fattura prima di proseguire';
      return;
    }
    if (!this.canStartMutation()) return;
    this.saving = true;
    this.error = '';
    this.success = '';
    const request = endpoint === 'send'
      ? from(this.sendWithSequenceConfirmation(this.selected.id))
      : this.http.post<any>(this.global.url + 'invoices/' + endpoint, { id: this.selected.id });
    request.subscribe({
      next: (res) => {
        this.saving = false;
        if (endpoint === 'send' && !res) return;
        if (res?.id) this.selected = this.withInvoiceDefaults(res);
        const providerAlert = endpoint === 'sync' ? this.providerSyncAlert(res) : '';
        this.success = providerAlert ? '' : message;
        if (providerAlert) this.error = providerAlert;
        after?.(res);
        this.loadInvoices();
        this.loadPaymentSchedule();
        this.loadEvents();
        this.loadStatusReport();
      },
      error: (err) => {
        this.saving = false;
        this.error = this.errorText(err);
      },
    });
  }

  private netUnitPrice(line: Partial<InvoiceLine>): number {
    const input = Number(line.unitPriceInput ?? line.unitPrice ?? 0);
    const vatRate = Math.max(Number(line.vatRate || 0), 0);
    if (line.priceIncludesVat && vatRate > 0) return this.round(input / (1 + vatRate / 100));
    return this.round(input);
  }

  private calculateDueDate(issueDate: string, days: number, endOfMonth: boolean): string {
    const base = this.parseDate(issueDate) || new Date();
    base.setDate(base.getDate() + Math.max(Number(days || 0), 0));
    if (endOfMonth) {
      base.setMonth(base.getMonth() + 1, 0);
    }
    return base.toISOString().slice(0, 10);
  }

  private todayInputDate(): string {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  private parseDate(value: string): Date | null {
    const normalized = this.stringValue(value);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(normalized)) return null;
    const date = new Date(`${normalized}T00:00:00`);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  private providerSyncAlert(invoice: any): string {
    if (this.stringValue(invoice?.status).toLowerCase() !== 'rejected') return '';
    const fallback = 'Fattura scartata dallo SdI. Apri Stato SdI o Eventi per vedere il dettaglio.';
    try {
      const message = JSON.parse(this.stringValue(invoice?.providerMessage));
      const detail = this.stringValue(message?.notificationOutcome?.message);
      return detail || fallback;
    } catch {
      return fallback;
    }
  }

  private round(value: number): number {
    return Math.round((Number(value || 0) + Number.EPSILON) * 100) / 100;
  }

  private toCustomerOption(customer: Record<string, any>): InvoiceCustomerOption {
    const numeroCliente = String(customer?.['numeroCliente'] || '').trim();
    const label = [
      this.global.customerNumber(customer),
      this.global.getRecordDisplayName('customer', customer) || customer?.['ragioneSociale'] || customer?.['nome'] || 'Cliente',
      this.customerValue(customer, 'customerVatNumber') || this.customerValue(customer, 'customerFiscalCode') || this.customerValue(customer, 'customerTaxOrVatNumber'),
    ].filter(Boolean).join(' - ');
    return { numeroCliente, label, raw: customer };
  }

  private syncCustomerQueryFromSelection(): void {
    const customer = this.customers.find((item) => item.numeroCliente === this.selectedCustomerCode);
    this.customerQuery = customer?.label || '';
  }

  private syncDdtCustomerQueryFromSelection(): void {
    const customer = this.customers.find((item) => item.numeroCliente === this.selectedDdtCustomerCode);
    this.ddtCustomerQuery = customer?.label || '';
  }

  private normalizeCustomerInvoiceDefaults(value?: Partial<InvoiceCustomerInvoiceDefaults> | null): InvoiceCustomerInvoiceDefaults {
    const defaults = this.emptyCustomerInvoiceDefaults();
    const source = value || {};
    const amountSource = ['service', 'customerField', 'fixed'].includes(String(source.amountSource || ''))
      ? source.amountSource as InvoiceCustomerInvoiceDefaults['amountSource']
      : defaults.amountSource;
    const vatProfiles = Array.isArray(source.vatProfiles) && source.vatProfiles.length
      ? source.vatProfiles.map((profile) => this.normalizeCustomerVatProfile(profile)).filter((profile) => profile.code)
      : defaults.vatProfiles;

    return {
      enabled: source.enabled === undefined ? defaults.enabled : !!source.enabled,
      defaultServiceCode: this.stringValue(source.defaultServiceCode || defaults.defaultServiceCode).toUpperCase(),
      descriptionTemplate: this.stringValue(source.descriptionTemplate || defaults.descriptionTemplate),
      amountSource,
      amountField: this.stringValue(source.amountField),
      fixedAmount: this.round(Number(source.fixedAmount || 0)),
      vatProfileSourceField: this.stringValue(source.vatProfileSourceField || defaults.vatProfileSourceField),
      defaultVatProfileCode: this.stringValue(source.defaultVatProfileCode || vatProfiles[0]?.code || defaults.defaultVatProfileCode).toUpperCase(),
      vatProfiles,
    };
  }

  private normalizeCustomerVatProfile(profile: Partial<InvoiceCustomerVatProfile>): InvoiceCustomerVatProfile {
    const vatRate = Math.max(Number(profile?.vatRate ?? 22), 0);
    const splitPayment = !!profile?.splitPayment;
    return {
      code: this.stringValue(profile?.code).toUpperCase(),
      label: this.stringValue(profile?.label || profile?.code),
      vatRate: this.round(vatRate),
      vatNature: vatRate === 0 ? this.stringValue(profile?.vatNature).toUpperCase() : '',
      splitPayment,
      vatExigibility: this.normalizeVatExigibility(profile?.vatExigibility, splitPayment ? 'S' : 'I'),
    };
  }

  private normalizeVatExigibility(value: any, fallback = 'I'): string {
    const normalized = this.stringValue(value || fallback).toUpperCase();
    return ['I', 'D', 'S'].includes(normalized) ? normalized : fallback;
  }

  private applyCustomerInvoiceDefaults(customer: Record<string, any>): void {
    const config = this.normalizeCustomerInvoiceDefaults(this.customerInvoiceDefaults);
    if (!config.enabled || this.isInbound(this.selected)) return;

    const service = this.findDefaultCustomerService(config);
    const line: InvoiceLine = {
      ...this.emptyLine(),
      ...(this.selected.lines?.[0] || {}),
    };

    if (service) {
      line.serviceCode = service.code;
      this.applyServiceToLine(line);
    }

    const renderedDescription = this.renderCustomerTemplate(config.descriptionTemplate, customer);
    if (renderedDescription) {
      line.description = renderedDescription;
    } else if (service) {
      line.description = service.description || service.name || line.description;
    }

    const configuredAmount = this.customerInvoiceAmount(config, customer);
    if (configuredAmount !== null) {
      line.unitPriceInput = configuredAmount;
      line.unitPrice = this.netUnitPrice(line);
    }

    const profile = this.findCustomerVatProfile(config, customer);
    if (profile) {
      line.vatRate = Number(profile.vatRate || 0);
      line.vatNature = Number(line.vatRate || 0) === 0 ? profile.vatNature || '' : '';
      this.onLineVatNatureChange(line);
      this.selected.splitPayment = !!profile.splitPayment;
      this.selected.vatExigibility = this.normalizeVatExigibility(profile.vatExigibility, profile.splitPayment ? 'S' : 'I');
    }

    this.selected.lines = [line];
  }

  private findDefaultCustomerService(config: InvoiceCustomerInvoiceDefaults): InvoiceServiceItem | null {
    const activeServices = this.activeServiceItems();
    const desiredCode = this.stringValue(config.defaultServiceCode).toUpperCase();
    if (desiredCode) {
      const match = activeServices.find((service) => this.stringValue(service.code).toUpperCase() === desiredCode);
      if (match) return match;
    }
    return activeServices[0] || null;
  }

  private customerInvoiceAmount(config: InvoiceCustomerInvoiceDefaults, customer: Record<string, any>): number | null {
    if (config.amountSource === 'fixed') return this.round(Number(config.fixedAmount || 0));
    if (config.amountSource !== 'customerField' || !this.stringValue(config.amountField)) return null;
    const rawValue = this.customerConfiguredValue(customer, config.amountField);
    if (rawValue === undefined || rawValue === null || String(rawValue).trim() === '') return null;
    const normalized = Number(String(rawValue).replace(/\./g, '').replace(',', '.').replace(/[^\d.-]/g, ''));
    return Number.isFinite(normalized) ? this.round(normalized) : null;
  }

  private findCustomerVatProfile(
    config: InvoiceCustomerInvoiceDefaults,
    customer: Record<string, any>,
  ): InvoiceCustomerVatProfile | null {
    const rawCode = this.customerConfiguredValue(customer, config.vatProfileSourceField);
    const code = this.stringValue(rawCode || config.defaultVatProfileCode).toUpperCase();
    const profiles = config.vatProfiles || [];
    return profiles.find((profile) => this.stringValue(profile.code).toUpperCase() === code)
      || profiles.find((profile) => this.stringValue(profile.code).toUpperCase() === this.stringValue(config.defaultVatProfileCode).toUpperCase())
      || profiles[0]
      || null;
  }

  private renderCustomerTemplate(template: string, customer: Record<string, any>): string {
    return this.stringValue(template).replace(/\{\{\s*([\w.-]+)\s*\}\}/g, (_match, token) => {
      const value = this.customerTemplateValue(customer, token);
      return value === undefined || value === null ? '' : String(value).trim();
    }).replace(/\s+/g, ' ').trim();
  }

  private customerTemplateValue(customer: Record<string, any>, token: string): any {
    const normalized = this.stringValue(token);
    const aliases: Record<string, () => any> = {
      numeroCliente: () => customer?.['numeroCliente'] || this.customerValue(customer, 'customerId'),
      codiceCliente: () => customer?.['numeroCliente'] || this.customerValue(customer, 'customerId'),
      ragioneSociale: () => this.global.getRecordDisplayName('customer', customer) || this.customerValue(customer, 'customerTitle'),
      cliente: () => this.global.getRecordDisplayName('customer', customer) || this.customerValue(customer, 'customerTitle'),
      partitaIva: () => this.customerTaxIdentifiers(customer).vatNumber,
      codiceFiscale: () => this.customerTaxIdentifiers(customer).fiscalCode,
      indirizzo: () => this.customerAddressPart(customer, 'billing', 'address', 'customerAddress'),
      comune: () => this.customerAddressPart(customer, 'billing', 'city', 'customerCity'),
      provincia: () => this.customerAddressPart(customer, 'billing', 'province', 'customerProvince'),
      cap: () => this.customerAddressPart(customer, 'billing', 'zip', 'customerZip'),
      nazione: () => this.customerAddressPart(customer, 'billing', 'country', 'customerCountry'),
    };
    return aliases[normalized]?.() ?? this.customerConfiguredValue(customer, normalized);
  }

  private customerConfiguredValue(customer: Record<string, any>, keyOrRole: string): any {
    const key = this.stringValue(keyOrRole);
    if (!key) return '';
    const byRole = this.global.getRecordValueByRole('customer', customer, key);
    if (byRole !== undefined && byRole !== null && String(byRole).trim() !== '') return byRole;
    const byKnownRole = this.customerValue(customer, key);
    if (byKnownRole !== undefined && byKnownRole !== null && String(byKnownRole).trim() !== '') return byKnownRole;
    if (customer[key] !== undefined && customer[key] !== null && String(customer[key]).trim() !== '') return customer[key];
    return key.split('.').reduce<any>((value, part) => value?.[part], customer);
  }

  private applyCustomerToInvoice(customer: Record<string, any>): void {
    const recipientTypeValue = this.stringValue(this.customerValue(customer, 'customerRecipientType'));
    const explicitVat = this.customerValue(customer, 'customerVatNumber');
    const explicitFiscal = this.customerValue(customer, 'customerFiscalCode');
    const combinedTaxId = this.customerValue(customer, 'customerTaxOrVatNumber');
    const recipientType = recipientTypeValue
      ? this.normalizeRecipientType(recipientTypeValue)
      : inferRecipientTypeFromTaxIds(explicitVat, explicitFiscal, combinedTaxId);
    const taxIds = resolveCustomerTaxIdentifiers({
      recipientType,
      country: this.customerAddressPart(customer, 'billing', 'country', 'customerCountry') || 'IT',
      vatNumber: explicitVat,
      fiscalCode: explicitFiscal,
      combinedTaxId,
    });
    const customerVatNumber = this.normalizeVatForInvoice(taxIds.vatNumber);
    const customerFiscalCode = this.stringValue(taxIds.fiscalCode).toUpperCase();
    const firstName = this.stringValue(this.customerValue(customer, 'customerFirstName'));
    const lastName = this.stringValue(this.customerValue(customer, 'customerLastName'));
    const displayName = this.stringValue(
      this.global.getRecordDisplayName('customer', customer) ||
      this.customerValue(customer, 'customerTitle'),
    );
    this.selected.customerId = this.stringValue(customer?.['numeroCliente'] || this.customerValue(customer, 'customerId'));
    this.selected.customerRecipientType = recipientType;
    this.selected.customerName = displayName || [firstName, lastName].filter(Boolean).join(' ');
    this.selected.customerVatNumber = recipientType === 'private' ? '' : customerVatNumber;
    this.selected.customerFiscalCode = customerFiscalCode;
    this.selected.customerPec = this.stringValue(this.customerValue(customer, 'customerPec'));
    this.selected.customerEmail = this.stringValue(this.customerValue(customer, 'customerEmail'));
    this.selected.customerAddress = this.stringValue(this.customerAddressPart(customer, 'billing', 'address', 'customerAddress'));
    this.selected.customerCity = this.stringValue(this.customerAddressPart(customer, 'billing', 'city', 'customerCity'));
    this.selected.customerProvince = this.stringValue(this.customerAddressPart(customer, 'billing', 'province', 'customerProvince')).toUpperCase();
    this.selected.customerZip = this.onlyDigits(this.customerAddressPart(customer, 'billing', 'zip', 'customerZip'));
    this.selected.customerCountry = this.stringValue(this.customerAddressPart(customer, 'billing', 'country', 'customerCountry') || 'IT').toUpperCase();
    const sdiCode = this.stringValue(this.customerValue(customer, 'customerSdiCode')).toUpperCase();
    this.selected.customerSdiCode = recipientType === 'private'
      ? this.defaultSdiForCountry(this.selected.customerCountry)
      : sdiCode || (recipientType === 'pa' ? '' : this.defaultSdiForCountry(this.selected.customerCountry));
    this.syncInvoiceEmailRecipient();
  }

  private syncInvoiceEmailRecipient(): void {
    this.sendEmailRecipient = this.stringValue(this.selected.customerEmail) || this.stringValue(this.selected.customerPec);
  }

  private applySupplierToSelfInvoice(supplier: Supplier & Record<string, any>): void {
    this.selected.supplierId = supplier.id || null;
    this.selected.customerId = '';
    this.selected.customerRecipientType = 'business';
    this.selected.customerName = this.stringValue(supplier.name);
    this.selected.customerVatNumber = this.stringValue(supplier.vatNumber).toUpperCase();
    this.selected.customerFiscalCode = this.stringValue(supplier.fiscalCode).toUpperCase();
    this.selected.customerPec = this.stringValue(supplier.pec);
    this.selected.customerEmail = this.stringValue(supplier.email);
    this.selected.customerAddress = this.stringValue(supplier.address);
    this.selected.customerCity = this.stringValue(supplier.city);
    this.selected.customerProvince = this.stringValue(supplier.province).toUpperCase();
    this.selected.customerZip = this.stringValue(supplier.zip);
    this.selected.customerCountry = this.stringValue(supplier.country || 'IT').toUpperCase();
    this.selected.customerSdiCode = this.defaultSdiForCountry(this.selected.customerCountry);
    this.syncInvoiceEmailRecipient();
  }

  private applyCustomerToDdt(customer: Record<string, any>): void {
    const name = this.stringValue(
      this.global.getRecordDisplayName('customer', customer) ||
      this.customerValue(customer, 'customerTitle'),
    );
    const address = this.stringValue(this.customerAddressPart(customer, 'billing', 'address', 'customerAddress'));
    const city = this.stringValue(this.customerAddressPart(customer, 'billing', 'city', 'customerCity'));
    const province = this.stringValue(this.customerAddressPart(customer, 'billing', 'province', 'customerProvince')).toUpperCase();
    const zip = this.onlyDigits(this.customerAddressPart(customer, 'billing', 'zip', 'customerZip'));
    const country = this.stringValue(this.customerAddressPart(customer, 'billing', 'country', 'customerCountry') || 'IT').toUpperCase();
    const destinationAddress = this.stringValue(this.customerAddressPart(customer, 'work', 'address', 'customerAddress') || address);
    const destinationCity = this.stringValue(this.customerAddressPart(customer, 'work', 'city', 'customerCity') || city);
    const destinationProvince = this.stringValue(this.customerAddressPart(customer, 'work', 'province', 'customerProvince') || province).toUpperCase();
    const destinationZip = this.onlyDigits(this.customerAddressPart(customer, 'work', 'zip', 'customerZip') || zip);
    const destinationCountry = this.stringValue(this.customerAddressPart(customer, 'work', 'country', 'customerCountry') || country).toUpperCase();

    this.selectedDdt.customerId = this.stringValue(customer?.['numeroCliente'] || this.customerValue(customer, 'customerId'));
    this.selectedDdt.customerName = name;
    const explicitVat = this.customerValue(customer, 'customerVatNumber');
    const explicitFiscal = this.customerValue(customer, 'customerFiscalCode');
    const combinedTaxId = this.customerValue(customer, 'customerTaxOrVatNumber');
    const recipientTypeValue = this.stringValue(this.customerValue(customer, 'customerRecipientType'));
    const recipientType = recipientTypeValue ? this.normalizeRecipientType(recipientTypeValue) : inferRecipientTypeFromTaxIds(explicitVat, explicitFiscal, combinedTaxId);
    const taxIds = resolveCustomerTaxIdentifiers({ recipientType, country, vatNumber: explicitVat, fiscalCode: explicitFiscal, combinedTaxId });
    this.selectedDdt.customerVatNumber = this.normalizeVatForInvoice(taxIds.vatNumber);
    this.selectedDdt.customerFiscalCode = this.stringValue(taxIds.fiscalCode).toUpperCase();
    this.selectedDdt.customerAddress = address;
    this.selectedDdt.customerCity = city;
    this.selectedDdt.customerProvince = province;
    this.selectedDdt.customerZip = zip;
    this.selectedDdt.customerCountry = country;
    this.selectedDdt.destinationAddress = destinationAddress;
    this.selectedDdt.destinationCity = destinationCity;
    this.selectedDdt.destinationProvince = destinationProvince;
    this.selectedDdt.destinationZip = destinationZip;
    this.selectedDdt.destinationCountry = destinationCountry;
  }

  private customerAddressPart(
    customer: Record<string, any>,
    kind: 'work' | 'billing',
    part: 'address' | 'city' | 'province' | 'zip' | 'country',
    fallbackRole: string,
  ): any {
    const fieldSet = this.global.getEffectiveCustomerAddressFields(kind);
    const fieldKey = this.stringValue(fieldSet?.[part]);
    if (fieldKey) {
      const configured = this.customerConfiguredValue(customer, fieldKey);
      if (configured !== undefined && configured !== null && String(configured).trim() !== '') {
        if (part === 'address') {
          return [fieldSet.prefix ? this.customerConfiguredValue(customer, fieldSet.prefix) : '', configured,
            fieldSet.number ? this.customerConfiguredValue(customer, fieldSet.number) : ''].map(value => this.stringValue(value)).filter(Boolean).join(' ');
        }
        return configured;
      }
    }
    // When separate billing fields are configured, never silently use a work address.
    if (kind === 'billing' && this.global.getBillingAddressLinkConfig?.()?.enabled) return '';
    return this.customerValue(customer, fallbackRole);
  }

  private customerValue(customer: Record<string, any>, role: string): any {
    const byRole = this.global.getRecordValueByRole('customer', customer, role);
    if (byRole !== undefined && byRole !== null && String(byRole).trim() !== '') return byRole;
    const fallbackKeys: Record<string, string[]> = {
      customerTitle: ['ragioneSociale', 'denominazione', 'nome', 'name'],
      customerId: ['numeroCliente', 'customerId'],
      customerRecipientType: ['tipoAnagrafica', 'tipoCliente', 'recipientType', 'customerRecipientType'],
      customerRole: ['ruoloAnagrafica', 'ruoloCliente', 'customerRole'],
      customerFirstName: ['nomePrivato', 'firstName', 'nomePersona'],
      customerLastName: ['cognomePrivato', 'lastName', 'cognomePersona'],
      customerVatNumber: ['partitaIva', 'piva', 'vatNumber', 'customerVatNumber'],
      customerFiscalCode: ['codiceFiscale', 'fiscalCode', 'customerFiscalCode'],
      customerTaxOrVatNumber: ['cfpi', 'codiceFiscalePartitaIva', 'taxOrVatNumber', 'customerTaxOrVatNumber'],
      customerSdiCode: ['codiceSdi', 'sdiCode', 'customerSdiCode'],
      customerPec: ['pec', 'customerPec'],
      customerEmail: ['email', 'mail'],
      customerAddress: ['indirizzo', 'address', 'customerAddress'],
      customerCity: ['comune', 'city', 'customerCity'],
      customerProvince: ['provincia', 'province', 'customerProvince'],
      customerZip: ['cap', 'zip', 'customerZip'],
      customerCountry: ['nazione', 'country', 'customerCountry'],
      customerInvoiceAmount: ['importoFattura', 'importo', 'canone', 'invoiceAmount', 'customerInvoiceAmount'],
      customerVatProfile: ['tipoIva', 'profiloIva', 'iva', 'vatProfile', 'invoiceVatProfile', 'customerVatProfile'],
    };
    for (const key of fallbackKeys[role] || []) {
      if (customer[key] !== undefined && customer[key] !== null && String(customer[key]).trim() !== '') {
        return customer[key];
      }
    }
    return '';
  }

  private findSelectedCustomerCode(invoice: Invoice): string {
    const normalizedVat = this.onlyDigits(invoice.customerVatNumber);
    const normalizedFiscalCode = this.stringValue(invoice.customerFiscalCode).toUpperCase();
    const normalizedName = this.stringValue(invoice.customerName).toLowerCase();
    return this.customers.find((customer) => {
      const taxIds = this.customerTaxIdentifiers(customer.raw);
      const vat = this.onlyDigits(taxIds.vatNumber);
      const fiscalCode = this.stringValue(taxIds.fiscalCode).toUpperCase();
      const name = this.stringValue(this.global.getRecordDisplayName('customer', customer.raw)).toLowerCase();
      return (
        (normalizedVat && vat === normalizedVat) ||
        (normalizedFiscalCode && fiscalCode === normalizedFiscalCode) ||
        (normalizedName && name === normalizedName)
      );
    })?.numeroCliente || '';
  }

  private findSelectedDdtCustomerCode(ddt: DeliveryNote): string {
    const normalizedVat = this.onlyDigits(ddt.customerVatNumber);
    const normalizedFiscalCode = this.stringValue(ddt.customerFiscalCode).toUpperCase();
    const normalizedName = this.stringValue(ddt.customerName).toLowerCase();
    return this.customers.find((customer) => {
      const taxIds = this.customerTaxIdentifiers(customer.raw);
      const vat = this.onlyDigits(taxIds.vatNumber);
      const fiscalCode = this.stringValue(taxIds.fiscalCode).toUpperCase();
      const name = this.stringValue(this.global.getRecordDisplayName('customer', customer.raw)).toLowerCase();
      return (
        (normalizedVat && vat === normalizedVat) ||
        (normalizedFiscalCode && fiscalCode === normalizedFiscalCode) ||
        (normalizedName && name === normalizedName)
      );
    })?.numeroCliente || '';
  }

  private customerTaxIdentifiers(customer: Record<string, any>) {
    const explicitVat = this.customerValue(customer, 'customerVatNumber');
    const explicitFiscal = this.customerValue(customer, 'customerFiscalCode');
    const combinedTaxId = this.customerValue(customer, 'customerTaxOrVatNumber');
    const recipientTypeValue = this.stringValue(this.customerValue(customer, 'customerRecipientType'));
    const recipientType = recipientTypeValue ? this.normalizeRecipientType(recipientTypeValue) : inferRecipientTypeFromTaxIds(explicitVat, explicitFiscal, combinedTaxId);
    return resolveCustomerTaxIdentifiers({
      recipientType,
      country: this.customerAddressPart(customer, 'billing', 'country', 'customerCountry') || 'IT',
      vatNumber: explicitVat,
      fiscalCode: explicitFiscal,
      combinedTaxId,
    });
  }

  private withInvoiceDefaults(invoice: Partial<Invoice> = {}): Invoice {
    const lines = invoice.lines?.length
      ? invoice.lines.map((line) => this.withLineDefaults(line))
      : [this.emptyLine()];
    return {
      ...this.emptyInvoice(),
      ...invoice,
      numberFormatVersion: Number(invoice.numberFormatVersion || 0),
      customerRecipientType: invoice.customerRecipientType || 'business',
      customerEmail: invoice.customerEmail || '',
      paymentTermId: invoice.paymentTermId ?? null,
      bankAccountId: invoice.bankAccountId ?? null,
      lines,
      payments: invoice.payments || [],
      installments: invoice.installments || [],
    };
  }

  private withDdtDefaults(ddt: Partial<DeliveryNote> = {}): DeliveryNote {
    const lines = ddt.lines?.length
      ? ddt.lines.map((line) => ({
          ...this.withLineDefaults(line),
          unit: line.unit || 'pz',
          priceSpecified: line.priceSpecified !== false,
          taxSpecified: line.taxSpecified !== false,
          materialDeliveryItemId: line.materialDeliveryItemId || null,
        }))
      : [this.emptyDdtLine()];
    return {
      ...this.emptyDdt(),
      ...ddt,
      lines,
    };
  }

  private withLineDefaults(line: Partial<InvoiceLine> = {}): InvoiceLine {
    const unitPrice = Number(line.unitPrice ?? 0);
    const unitPriceInput = line.unitPriceInput === undefined || line.unitPriceInput === null
      ? unitPrice
      : Number(line.unitPriceInput || 0);
    const normalizedLine: InvoiceLine = {
      ...this.emptyLine(),
      ...line,
      serviceCode: this.stringValue(line.serviceCode).toUpperCase(),
      unit: line.unit || 'pz',
      unitPrice,
      unitPriceInput,
      priceIncludesVat: !!line.priceIncludesVat,
      vatNature: this.stringValue(line.vatNature).toUpperCase(),
      vatLegalReference: this.stringValue(line.vatLegalReference),
    };
    this.onLineVatNatureChange(normalizedLine);
    return normalizedLine;
  }

  private defaultVatLegalReference(vatNature: any): string {
    return this.vatLegalReferences[this.stringValue(vatNature).toUpperCase()] || '';
  }

  private isDefaultVatLegalReference(value: any): boolean {
    const normalized = this.stringValue(value).toLowerCase();
    return !!normalized && Object.values(this.vatLegalReferences)
      .some((reference) => reference.toLowerCase() === normalized);
  }

  private stringValue(value: any): string {
    return String(value ?? '').trim();
  }

  private onlyDigits(value: any): string {
    return this.stringValue(value).replace(/\D/g, '');
  }

  private normalizeVatForInvoice(value: any): string {
    const normalized = this.stringValue(value).toUpperCase().replace(/\s+/g, '');
    if (/^[A-Z]{2}/.test(normalized) && !normalized.startsWith('IT')) return normalized;
    return normalized.replace(/^IT/, '').replace(/\D/g, '');
  }

  private normalizeRecipientType(value: any): 'business' | 'pa' | 'private' {
    const normalized = this.normalizeSearch(value);
    if (normalized.includes('pubblic') || normalized === 'pa') return 'pa';
    if (normalized.includes('privato') || normalized.includes('persona') || normalized === 'private') return 'private';
    return 'business';
  }

  private defaultSdiForCountry(country: string): string {
    const normalizedCountry = this.stringValue(country || 'IT').toUpperCase();
    return normalizedCountry === 'IT' ? '0000000' : 'XXXXXXX';
  }

  private normalizeSearch(value: any): string {
    return this.stringValue(value)
      .normalize('NFD')
      .replace(/\p{Diacritic}/gu, '')
      .toLowerCase();
  }

  private errorText(err: any): string {
    const details = err?.error?.details;
    if (Array.isArray(details)) {
      return details.map((detail) => {
        if (typeof detail === 'string') return detail;
        if (detail?.message) return String(detail.message);
        if (detail?.error) return String(detail.error);
        return JSON.stringify(detail);
      }).join('\n');
    }
    if (details && typeof details === 'object') return JSON.stringify(details);
    return err?.error?.error || details || 'Operazione non riuscita';
  }
}
