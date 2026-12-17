import { decodeListArray } from '../../shared/mapped-list-value';
import { buildMappedFieldRows, MappedFieldRow, trackByMappedFieldRow, isLinkedFieldRow } from '../mapped-field-layout';
import { OfflineService, isOfflinePending } from '../../offline/offline.service';
import { watchDraft, DraftHandle } from '../../offline/offline-draft';
import { firstValueFrom, Subscription } from 'rxjs';
import { HttpClient } from '@angular/common/http';
import { Component, HostListener } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { Location } from '@angular/common';
import { GlobalService } from '../../service/global.service';
import { TenantFieldMappingFieldConfig } from '../../service/global.service';
import { QuoteModelService } from '../../service/quote-model.service';
import { PopupServiceService } from '../../componenti/popup/popup-service.service';
import {
  MappedFieldValidationError,
  mappedFieldKey,
  validateMappedFields,
} from '../mapped-field-validation';

interface QuoteRoom {
  id: number;
  nome: string;
  tipoPreventivo: string;
  fieldKey: string;
}

interface QuotePhrase {
  id: number;
  testo: string;
  roomId: number | null;
  fieldKey: string;
  quoteType: string;
  position: number;
}

interface QuoteFieldSection {
  key: string;
  label: string;
  fields: TenantFieldMappingFieldConfig[];
  rows: MappedFieldRow<TenantFieldMappingFieldConfig>[];
}

@Component({
  selector: 'app-edit-quote',
  templateUrl: './edit-quote.component.html',
  styleUrls: ['./edit-quote.component.css'],
})
export class EditQuoteComponent {
  readonly sharedEditor = 'edit-quote';
  quoteRooms: QuoteRoom[] = [];
  quotePhrases: QuotePhrase[] = [];
  selectedObjectPhraseByRow: Record<string, number | null> = {};
  selectedPhraseByField: Record<string, number | null> = {};
  selectedRoomByField: Record<string, number | null> = {};
  selectedRoomTextByField: Record<string, string> = {};
  visibleQuoteFields: TenantFieldMappingFieldConfig[] = [];
  visibleQuoteSections: QuoteFieldSection[] = [];
  readonly readLinkedRows = (field: TenantFieldMappingFieldConfig) => this.getRepeatableTextRows(field);
  readonly linkedOptions = (field: TenantFieldMappingFieldConfig) => this.getListOptionsForField(field);
  readonly isLinkedRow = (row: MappedFieldRow<TenantFieldMappingFieldConfig>) =>
    isLinkedFieldRow(row, field => this.getEditableFieldType(field) === 'list' && field.displayRole !== 'quoteRooms');
  readonly linkedError = (field: TenantFieldMappingFieldConfig) => this.getFieldError(field);
  updateLinkedRows(changes: {field: TenantFieldMappingFieldConfig; values: string[]}[]): void {
    const target = this.quoteModelService as unknown as Record<string, any>;
    for (const {field, values} of changes) {
      delete this.validationErrors[mappedFieldKey(field)];
      target[field.dbColumn] = values;
      if (field.key && field.key !== field.dbColumn) target[field.key] = values;
    }
    this.globalService.applyCalculatedFields('quote', target);
    this.refreshVisibleQuoteFields();
  }
  trackByFieldRow = trackByMappedFieldRow;
  validationErrors: Record<string, string> = {};
  isSaving = false;
  isLoading = false;
  loadError = '';
  private loadGeneration = 0;
  private requestedQuoteId = '';
  retryQuoteLoad(): void { if (!this.isLoading) this.ngOnInit(); }
  saveMessage = '';

  private draft?: DraftHandle;
  private destroyed = false;
  private confirmationSub?: Subscription;
  private pendingSave?: { operationId: string; snapshot: string; revision: number };
  draftConflict: { server: Record<string, any>; local: Record<string, any> } | null = null;
  get draftDifferences(): { label: string; server: string; local: string }[] {
    if (!this.draftConflict) return [];
    const { server, local } = this.draftConflict;
    const technical = ['numeroPreventivo', 'offlineRevision', 'updatedAt', 'createdAt', 'complete', 'codiceOperatore'];
    return [...new Set([...Object.keys(server), ...Object.keys(local)])]
      .filter(key => !technical.includes(key) && JSON.stringify(server[key]) !== JSON.stringify(local[key]))
      .map(key => ({ label: this.visibleQuoteFields.find(field => field.dbColumn === key || field.key === key)?.label || key,
        server: typeof server[key] === 'string' ? server[key] : JSON.stringify(server[key] ?? ''),
        local: typeof local[key] === 'string' ? local[key] : JSON.stringify(local[key] ?? '') }));
  }
  resolveDraftConflict(useLocal: boolean): void {
    if (!this.draftConflict) return;
    const { server, local } = this.draftConflict;
    Object.assign(this.quoteModelService, useLocal ? { ...server, ...local,
      numeroPreventivo: server['numeroPreventivo'], updatedAt: server['updatedAt'], offlineRevision: server['offlineRevision'] } : server);
    this.draftConflict = null;
    this.refreshVisibleQuoteFields();
    this.draft?.flush();
    this.checkConfirmation();
  }
  ngOnDestroy(): void { this.destroyed = true; this.confirmationSub?.unsubscribe(); this.draft?.stop(); }
  private checkConfirmation(): void {
    if (this.isSaving || this.destroyed || !this.pendingSave || this.draftConflict) return;
    const context = this.pendingSave;
    const row = this.offline.operations.value.find(item => item.id === context.operationId);
    if (row?.state !== 'done') return;
    const revision = (this.quoteModelService as any).offlineRevision;
    if (revision !== context.revision && revision !== context.revision + 1) {
      this.pendingSave = undefined;
      this.draft?.flush();
      void this.offline.acknowledge(row);
      return;
    }
    this.isSaving = true;
    void this.finishSave(context.snapshot, context.revision).then(() => this.offline.acknowledge(row));
  }
  private async finishSave(snapshot: string, revision: number): Promise<void> {
    if (this.destroyed) return;
    this.pendingSave = undefined;
    if (JSON.stringify({ ...this.quoteModelService }) === snapshot) {
      await this.draft?.clear().catch(() => this.offline.notice.next('Preventivo salvato. Pulizia della bozza locale da completare.'));
      this.draft = undefined;
      if (this.destroyed) return;
      if (JSON.stringify({ ...this.quoteModelService }) === snapshot) {
        this.quoteModelService.resetQuoteModel();
        this.isSaving = false;
        void this.router.navigateByUrl('/homeAdmin/quotesHome', { replaceUrl: true });
        return;
      }
      this.protectDraft();
      await (this.draft as DraftHandle | undefined)?.ready;
    }
    (this.quoteModelService as any).offlineRevision = Number(revision) + 1;
    this.saveMessage = 'Modifiche salvate. Le modifiche successive sono conservate nel modulo.';
    this.draft?.flush();
    this.isSaving = false;
  }
  private protectDraft(): void {
    if (this.draft || this.destroyed) return;
    this.draft = watchDraft(this.offline, () => ({ ...(this.draftConflict?.local || this.quoteModelService), __quoteSave: this.pendingSave }), saved => {
      const { __quoteSave, ...value } = saved;
      this.pendingSave = __quoteSave;
      const server = { ...this.quoteModelService } as Record<string, any>;
      const receipt = this.pendingSave && this.offline.operations.value.find(row => row.id === this.pendingSave!.operationId && row.state === 'done');
      if (receipt && server['offlineRevision'] === this.pendingSave!.revision + 1) {
        value.offlineRevision = server['offlineRevision']; value.updatedAt = server['updatedAt'];
      }
      if (String(value.numeroPreventivo) !== String(server['numeroPreventivo'])) return;
      if (value.offlineRevision !== server['offlineRevision'] || value.updatedAt !== server['updatedAt']) {
        this.draftConflict = { server, local: value };
        return;
      }
      Object.assign(this.quoteModelService, value); this.refreshVisibleQuoteFields();
    });
    if (!this.confirmationSub) this.confirmationSub = this.offline.operations.subscribe(() => this.checkConfirmation());
    void this.draft.ready.then(() => this.offline.refresh()).then(() => this.checkConfirmation());
  }

  constructor(
    public quoteModelService: QuoteModelService,
    public globalService: GlobalService,
    private http: HttpClient,
    private offline: OfflineService,
    private router: Router,
    private route: ActivatedRoute,
    private popup: PopupServiceService,
    private location: Location,
  ) {}

  ngOnInit() {
    this.isLoading = true;
    const numeroPreventivo =
      this.route.snapshot.paramMap.get('numeroPreventivo') ||
      this.route.snapshot.queryParamMap.get('numeroPreventivo') ||
      this.quoteModelService.numeroPreventivo;

    if (!this.route.snapshot.paramMap.get('numeroPreventivo') && !this.route.snapshot.queryParamMap.get('numeroPreventivo') && numeroPreventivo) {
      void this.router.navigate(['/homeAdmin/editQuote', numeroPreventivo], { replaceUrl: true });
      return;
    }
    this.globalService.loadTenantConfig(false, { showError: false }).then(() => {
      this.refreshVisibleQuoteFields();
      this.loadQuoteRooms();
      this.loadQuotePhrases();
      if (numeroPreventivo) {
        this.caricaPreventivoFromDb(numeroPreventivo);
      } else {
        this.isLoading = false;
        this.loadError = 'Seleziona il preventivo da modificare.';
      }
    }).catch(() => { if (!this.destroyed) { this.isLoading = false; this.loadError = 'Impossibile caricare la configurazione. Riprova.'; } });
  }

  // Advance the optimistic HTTP revision only when the just-saved server
  // record matches the shared form. Never clear a newer, private or queued edit.
  async acceptSharedSave(): Promise<boolean> {
    if (this.destroyed || this.isSaving || this.pendingSave || this.draftConflict || !this.draft) return false;
    const model = this.quoteModelService as any;
    const numeroPreventivo = model.numeroPreventivo;
    const snapshot = JSON.stringify(model);
    const result = await firstValueFrom(this.http.post<any[]>(this.globalService.url + 'quotes/getQuote',
      {numeroPreventivo}, {headers:this.globalService.headers}));
    const saved = result?.[0];
    if (!saved || this.destroyed || this.isSaving || this.pendingSave || this.draftConflict ||
        String(saved.numeroPreventivo) !== String(numeroPreventivo) || JSON.stringify(model) !== snapshot ||
        Number(saved.offlineRevision) <= Number(model.offlineRevision)) return false;
    const same = (v: any) => typeof v === 'object' && v !== null ? JSON.stringify(v) : String(v ?? '');
    const keys = ['tipoPreventivo','billingAddressSource', ...this.visibleQuoteFields.map(f => f.dbColumn)];
    if (keys.some(key => same(saved[key]) !== same(model[key]))) return false;
    model.offlineRevision = saved.offlineRevision;
    model.updatedAt = saved.updatedAt;
    const draft = this.draft;
    this.draft = undefined;
    const clean = JSON.stringify(model);
    try { await draft.clear(); }
    finally {
      if (!this.destroyed && !this.isSaving) {
        this.protectDraft();
        if (JSON.stringify(model) !== clean) (this.draft as DraftHandle | undefined)?.flush();
      }
    }
    return true;
  }

  private caricaPreventivoFromDb(numeroPreventivo: string): void {
    const generation = ++this.loadGeneration;
    this.requestedQuoteId = numeroPreventivo;
    this.isLoading = true;
    this.loadError = '';
    this.http
      .post(
        this.globalService.url + 'quotes/getQuote',
        { numeroPreventivo },
        {
          headers: this.globalService.headers,
          responseType: 'text',
        },
      )
      .subscribe({
        next: (res) => {
          if (this.destroyed || generation !== this.loadGeneration) return;
          try {
            const quote = JSON.parse(res || '[]')?.[0];
            if (!quote) throw new Error('Preventivo non disponibile');
            this.quoteModelService.resetQuoteModel();
            Object.assign(this.quoteModelService as any, quote);
            this.ensureQuoteTypeSelection();
            this.globalService.applyCalculatedFields(
              'quote',
              this.quoteModelService as unknown as Record<string, any>,
            );
            this.refreshVisibleQuoteFields();
            this.protectDraft();
            this.isLoading = false;
          } catch (err) {
            this.isLoading = false;
            this.loadError = 'Impossibile caricare il preventivo. Riprova il caricamento.';
            console.error('Errore parsing preventivo:', err);
          }
        },
        error: (err) => {
          if (this.destroyed || generation !== this.loadGeneration) return;
          this.isLoading = false;
          this.loadError = 'Impossibile caricare il preventivo. Riprova il caricamento.';
          console.error('Errore caricamento preventivo:', err);
        },
      });
  }

  editQuote() {
    if (this.isSaving || this.destroyed || this.isLoading || this.loadError) return;
    this.checkConfirmation();
    if (this.isSaving) return;
    if (this.draftConflict) {
      this.popup.text = 'Confronta prima la bozza locale con la versione attuale del preventivo.';
      this.popup.openPopup('Versioni da confrontare', 'warning');
      return;
    }
    const source = this.quoteModelService as unknown as Record<string, any>;
    this.validationErrors = {};
    const missingFields = this.globalService.getMissingRequiredFields('quote', source);
    if (missingFields.length) {
      this.popup.text = `COMPILA I CAMPI OBBLIGATORI: ${missingFields.join(', ')}`;
      this.popup.openPopup('Campi obbligatori', 'warning');
      return;
    }

    const formatErrors = validateMappedFields(this.visibleQuoteFields, source);
    if (formatErrors.length) {
      this.showValidationErrors(formatErrors);
      return;
    }

    const body = this.globalService.applyFieldMappingToPayload(
      'quote',
      {
        numeroPreventivo: source['numeroPreventivo'],
        codiceOperatore: source['codiceOperatore'] || this.globalService.userCode,
        tipoPreventivo: source['tipoPreventivo'] || this.globalService.getDefaultQuoteType(''),
        data: source['data'] || '',
      },
      source,
    );

    const snapshot = JSON.stringify({ ...this.quoteModelService });
    const revision = source['offlineRevision'];
    (body as any).expectedRevision = revision;
    this.isSaving = true;
    this.saveMessage = '';
    this.http
      .post(this.globalService.url + 'quotes/edit', body, {
        headers: this.globalService.headers,
        responseType: 'text',
      })
      .subscribe({
        next: () => { void this.finishSave(snapshot, revision); },
        error: (err) => {
          this.isSaving = false;
          if (this.destroyed) return;
          if (isOfflinePending(err)) {
            this.pendingSave = { operationId: err.error.operationId, snapshot, revision };
            this.draft?.flush();
            this.checkConfirmation();
            this.saveMessage = err.error.error;
            return;
          }
          this.popup.text = this.parseError(err).toUpperCase();
          this.popup.openPopup();
        },
      });
  }

  onBillingAddressChoice(): void { this.refreshVisibleQuoteFields(); }

  private readonly editedFields = new Set<string>();

  updateField(field: TenantFieldMappingFieldConfig, value: any): void {
    this.editedFields.add(field.dbColumn);
    if (field.key) this.editedFields.add(field.key);
    const target = this.quoteModelService as unknown as Record<string, any>;
    target[field.dbColumn] = value;
    if (field.key && field.key !== field.dbColumn) {
      target[field.key] = value;
    }
    this.globalService.clearHiddenFieldValues('quote', target);
    this.globalService.applyFieldDefaults('quote', target, this.editedFields);
    this.globalService.applyCalculatedFields('quote', target);
    this.quoteModelService = Object.assign(this.quoteModelService, target);
    delete this.validationErrors[mappedFieldKey(field)];
    this.refreshVisibleQuoteFields();
  }

  getFieldError(field: TenantFieldMappingFieldConfig): string {
    return this.validationErrors[mappedFieldKey(field)] || '';
  }

  private showValidationErrors(errors: MappedFieldValidationError[]): void {
    this.validationErrors = errors.reduce<Record<string, string>>((acc, error) => {
      acc[error.fieldKey] = error.message;
      return acc;
    }, {});
    this.popup.text = errors
      .map((error) => `${error.label}: ${error.message}`)
      .join('\n')
      .toUpperCase();
    this.popup.openPopup('Correggi i campi', 'warning');
  }

  refreshVisibleQuoteFields(): void {
    this.visibleQuoteFields = this.globalService.getVisibleFieldMappingFields(
      'quote',
      this.quoteModelService as unknown as Record<string, any>,
    ).filter((field) => !this.hasMultipleQuoteTypes() || !this.isQuoteTypeSelectorField(field));
    this.visibleQuoteSections = this.groupQuoteFieldsBySection(this.visibleQuoteFields);
  }

  hasMultipleQuoteTypes(): boolean {
    return this.globalService.getQuoteTypes().length > 1;
  }

  onQuoteTypeChange(value: string): void {
    const target = this.quoteModelService as unknown as Record<string, any>;
    target['tipoPreventivo'] = String(value || '').trim();
    this.globalService.clearHiddenFieldValues('quote', target);
    this.globalService.applyFieldDefaults('quote', target, this.editedFields);
    this.globalService.applyCalculatedFields('quote', target);
    this.refreshVisibleQuoteFields();
  }

  private ensureQuoteTypeSelection(): void {
    const target = this.quoteModelService as unknown as Record<string, any>;
    const types = this.globalService.getQuoteTypes();
    const current = String(target['tipoPreventivo'] || '').trim();
    const isConfigured = types.some((type) => type.key === current);
    if (!isConfigured) target['tipoPreventivo'] = this.globalService.getDefaultQuoteType('');
  }

  private isQuoteTypeSelectorField(field: TenantFieldMappingFieldConfig): boolean {
    const key = String(field.key || field.dbColumn || '').trim().toLowerCase();
    return String(field.displayRole || '').trim() === 'quoteType' ||
      ['tipopreventivo', 'quotetype', 'tipo_preventivo'].includes(key);
  }

  private groupQuoteFieldsBySection(fields: TenantFieldMappingFieldConfig[]): QuoteFieldSection[] {
    const sections = new Map<string, QuoteFieldSection>();

    fields.forEach((field) => {
      const sectionName = String(field.section || 'generale').trim() || 'generale';
      const sectionKey = this.normalizeSectionKey(sectionName);
      if (!sections.has(sectionKey)) {
        sections.set(sectionKey, {
          key: sectionKey,
          label: this.formatSectionLabel(sectionName),
          fields: [],
          rows: [],
        });
      }
      sections.get(sectionKey)?.fields.push(field);
    });

    return Array.from(sections.values()).map((section) => ({
      ...section, rows: buildMappedFieldRows(section.fields),
    }));
  }

  private normalizeSectionKey(value: string): string {
    return String(value || 'generale')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'generale';
  }

  private formatSectionLabel(value: string): string {
    const cleaned = String(value || 'generale')
      .trim()
      .replace(/[_-]+/g, ' ')
      .replace(/\s+/g, ' ');
    return cleaned
      .split(' ')
      .map((word) => word ? word.charAt(0).toUpperCase() + word.slice(1) : '')
      .join(' ') || 'Generale';
  }

  isWideQuoteField(field: TenantFieldMappingFieldConfig): boolean {
    const type = String(field?.type || '').trim().toLowerCase();
    const role = String(field?.displayRole || '').trim();
    return role === 'quoteRooms' || ['textarea', 'list', 'json'].includes(type);
  }

  getEditableFieldType(field: TenantFieldMappingFieldConfig): string {
    const type = String(field?.type || '').trim().toLowerCase();
    if (type === 'json' && (this.isLegacyServicesField(field) || this.hasRepeatableOptions(field))) {
      return 'list';
    }
    return type;
  }

  trackByQuoteSection(_: number, section: QuoteFieldSection): string {
    return section.key;
  }

  trackByQuoteField(index: number, field: TenantFieldMappingFieldConfig): string {
    return String(field?.dbColumn || field?.key || index);
  }

  loadQuoteRooms(): void {
    this.http
      .get<QuoteRoom[]>(this.globalService.url + 'admin/quote-settings/rooms', {
        headers: this.globalService.headers,
      })
      .subscribe({
        next: (rooms) => {
          this.quoteRooms = rooms || [];
        },
        error: (err) => {
          console.error('Errore caricamento gruppi preventivo:', err);
          this.quoteRooms = [];
        },
      });
  }

  loadQuotePhrases(): void {
    this.http
      .get<QuotePhrase[]>(this.globalService.url + 'admin/quote-settings/phrases', {
        headers: this.globalService.headers,
      })
      .subscribe({
        next: (phrases) => {
          this.quotePhrases = phrases || [];
        },
        error: (err) => {
          console.error('Errore caricamento frasi preventivo:', err);
          this.quotePhrases = [];
        },
      });
  }

  getCurrentQuoteType(): string {
    const source = this.quoteModelService as unknown as Record<string, any>;
    return String(
      this.globalService.getRecordValueByRole('quote', source, 'quoteType') ||
      source['tipoPreventivo'] ||
      this.globalService.getDefaultQuoteType(''),
    ).trim();
  }

  getRoomsForCurrentQuoteType(field?: { dbColumn: string; key?: string }): QuoteRoom[] {
    const normalizedQuoteType = this.getCurrentQuoteType().toLowerCase();
    const fieldKeys = [
      String(field?.key || '').trim().toLowerCase(),
      String(field?.dbColumn || '').trim().toLowerCase(),
    ].filter(Boolean);
    return this.quoteRooms.filter((room) => (
      this.quoteTypeMatches(room.tipoPreventivo, normalizedQuoteType) &&
      (
        !fieldKeys.length ||
        !String(room.fieldKey || '').trim() ||
        fieldKeys.includes(String(room.fieldKey || '').trim().toLowerCase())
      )
    ));
  }

  getPhrasePresetsForField(field: { dbColumn: string; key?: string }): QuotePhrase[] {
    const normalizedQuoteType = this.getCurrentQuoteType().toLowerCase();

    return this.quotePhrases.filter((phrase) => {
      const phraseType = String(phrase.quoteType || '').trim().toLowerCase();
      return this.matchesPhraseField(field, phrase) &&
        (!phraseType || phraseType === normalizedQuoteType);
    });
  }

  getListOptionsForField(field: TenantFieldMappingFieldConfig): string[] {
    return Array.from(new Set([
      ...this.globalService.getEnumOptions(field),
      ...this.getPhrasePresetsForField(field).map((phrase) => phrase.testo),
    ].map((value) => String(value || '').trim()).filter(Boolean)));
  }

  private hasRepeatableOptions(field: TenantFieldMappingFieldConfig): boolean {
    return this.globalService.getEnumOptions(field).length > 0 || this.hasPhrasePresets(field);
  }

  hasPhrasePresets(field: { dbColumn: string; key?: string }): boolean {
    return this.getPhrasePresetsForField(field).length > 0;
  }

  shouldShowStandalonePhrasePreset(field: TenantFieldMappingFieldConfig): boolean {
    return !this.globalService.isCalculatedField(field) &&
      this.getEditableFieldType(field) !== 'list' &&
      !this.isLegacyServicesField(field) &&
      this.hasPhrasePresets(field);
  }

  applyPhrasePreset(field: TenantFieldMappingFieldConfig): void {
    const selectedId = this.selectedPhraseByField[field.dbColumn];
    const phrase = this.getPhrasePresetsForField(field).find((item) => item.id === Number(selectedId));
    if (!phrase) return;

    if (field.type === 'list') {
      this.setRepeatableTextRows(field, [...this.getRepeatableTextRows(field), phrase.testo]);
    } else {
      this.updateField(field, phrase.testo);
    }

    this.selectedPhraseByField[field.dbColumn] = null;
  }

  getRepeatableRoomRows(field: { dbColumn: string; key?: string }): any[] {
    const source = this.quoteModelService as unknown as Record<string, any>;
    const rawValue = source[field.dbColumn] ?? (field.key ? source[field.key] : undefined);
    if (Array.isArray(rawValue)) return rawValue;
    if (typeof rawValue === 'string' && rawValue.trim()) {
      try {
        const parsed = JSON.parse(rawValue);
        const rows = Array.isArray(parsed) ? parsed : [];
        this.setRepeatableRoomRows(field, rows);
        return rows;
      } catch {
        return [];
      }
    }
    return [];
  }

  addRoomRow(field: { dbColumn: string; key?: string }): void {
    const roomText = String(this.selectedRoomTextByField[field.dbColumn] || '').trim();
    const room = this.findRoomByTypedText(field, roomText);
    if (!roomText) {
      this.popup.text = 'SCRIVI O SCEGLI UN GRUPPO DA AGGIUNGERE';
      this.popup.openPopup('Gruppo mancante', 'warning');
      return;
    }

    this.setRepeatableRoomRows(field, [
      ...this.getRepeatableRoomRows(field),
      { stanza: room?.nome || roomText, roomId: room?.id || null, oggetti: '' },
    ]);
    this.selectedRoomByField[field.dbColumn] = null;
    this.selectedRoomTextByField[field.dbColumn] = '';
  }

  updateSelectedRoomText(field: { dbColumn: string; key?: string }, value: string): void {
    this.selectedRoomTextByField[field.dbColumn] = value;
    const room = this.findRoomByTypedText(field, value);
    this.selectedRoomByField[field.dbColumn] = room?.id || null;
  }

  private findRoomByTypedText(field: { dbColumn: string; key?: string }, value: string): QuoteRoom | undefined {
    const normalized = String(value || '').trim().toLowerCase();
    if (!normalized) return undefined;
    return this.getRoomsForCurrentQuoteType(field).find((room) => (
      String(room.nome || '').trim().toLowerCase() === normalized
    ));
  }

  removeRoomRow(field: { dbColumn: string; key?: string }, index: number): void {
    this.setRepeatableRoomRows(
      field,
      this.getRepeatableRoomRows(field).filter((_, rowIndex) => rowIndex !== index),
    );
  }

  updateRoomRow(field: { dbColumn: string; key?: string }, index: number, key: string, value: string): void {
    const rows = this.getRepeatableRoomRows(field).map((row, rowIndex) => (
      rowIndex === index ? { ...row, [key]: value } : row
    ));
    this.setRepeatableRoomRows(field, rows);
  }

  getObjectPhrasesForRoom(row: any): QuotePhrase[] {
    const roomId = this.getRoomIdForRow(row);
    if (!roomId) return [];
    const normalizedQuoteType = this.getCurrentQuoteType().toLowerCase();
    return this.quotePhrases.filter((phrase) => (
      Number(phrase.roomId || 0) === roomId &&
      (!phrase.quoteType || String(phrase.quoteType).trim().toLowerCase() === normalizedQuoteType)
    ));
  }

  private getRoomIdForRow(row: any): number {
    const explicitId = Number(row?.roomId || 0);
    if (explicitId) return explicitId;
    const roomName = String(row?.stanza || '').trim().toLowerCase();
    const room = this.quoteRooms.find((item) => (
      String(item.nome || '').trim().toLowerCase() === roomName &&
      this.quoteTypeMatches(item.tipoPreventivo, this.getCurrentQuoteType())
    ));
    return Number(room?.id || 0);
  }

  getRoomDisplayName(row: any): string {
    const explicitId = Number(row?.roomId || 0);
    if (explicitId) {
      const room = this.quoteRooms.find((item) => Number(item.id || 0) === explicitId);
      if (room?.nome) return room.nome;
    }
    return String(row?.stanza || '').trim();
  }

  private quoteTypeMatches(roomType: string, currentType: string): boolean {
    const room = String(roomType || '').trim().toLowerCase();
    const current = String(currentType || '').trim().toLowerCase();
    return room === current || (current === 'a' && room === 'r');
  }

  getRoomRowKey(field: { dbColumn: string; key?: string }, index: number): string {
    return `${field.dbColumn || field.key || 'field'}_${index}`;
  }

  appendObjectPhrase(field: { dbColumn: string; key?: string }, index: number): void {
    const row = this.getRepeatableRoomRows(field)[index];
    const rowKey = this.getRoomRowKey(field, index);
    const selectedId = this.selectedObjectPhraseByRow[rowKey];
    const phrase = this.getObjectPhrasesForRoom(row).find((item) => item.id === Number(selectedId));
    if (!phrase) return;

    const current = String(row?.oggetti || '').trim();
    const next = current ? `${current}\n${phrase.testo}` : phrase.testo;
    this.updateRoomRow(field, index, 'oggetti', next);
    this.selectedObjectPhraseByRow[rowKey] = null;
  }

  private setRepeatableRoomRows(field: { dbColumn: string; key?: string }, rows: any[]): void {
    const target = this.quoteModelService as unknown as Record<string, any>;
    target[field.dbColumn] = rows;
    if (field.key && field.key !== field.dbColumn) {
      target[field.key] = rows;
    }
    this.globalService.applyCalculatedFields('quote', target);
  }

  getRepeatableTextRows(field: { dbColumn: string; key?: string }): string[] {
    const source = this.quoteModelService as unknown as Record<string, any>;
    const rawValue = source[field.dbColumn] ?? (field.key ? source[field.key] : undefined);
    if (Array.isArray(rawValue)) {
      if (rawValue.every((row) => typeof row === 'string')) {
        return rawValue;
      }
      const rows = rawValue.map((row) => String(row ?? ''));
      this.setRepeatableTextRows(field, rows);
      return rows;
    }
    if (typeof rawValue === 'string' && rawValue.trim()) {
      try {
        const parsed = decodeListArray(rawValue);
        if (Array.isArray(parsed)) {
          const rows = parsed.map((row) => String(row ?? ''));
          this.setRepeatableTextRows(field, rows);
          return rows;
        }
      } catch {}
      const rows = [rawValue];
      this.setRepeatableTextRows(field, rows);
      return rows;
    }
    return [];
  }

  addTextRow(field: { dbColumn: string; key?: string }): void {
    this.setRepeatableTextRows(field, [...this.getRepeatableTextRows(field), '']);
  }

  removeTextRow(field: { dbColumn: string; key?: string }, index: number): void {
    this.setRepeatableTextRows(
      field,
      this.getRepeatableTextRows(field).filter((_, rowIndex) => rowIndex !== index),
    );
  }

  updateTextRow(field: { dbColumn: string; key?: string }, index: number, value: string): void {
    const rows = this.getRepeatableTextRows(field).map((row, rowIndex) => (
      rowIndex === index ? value : row
    ));
    this.setRepeatableTextRows(field, rows);
  }

  trackByTextRowIndex(index: number): number {
    return index;
  }

  trackByRoomRow(index: number, row: any): string {
    return String(row?.roomId || row?.stanza || index);
  }

  private matchesPhraseField(field: { dbColumn: string; key?: string; label?: string; section?: string; pdfFieldKey?: string; displayRole?: string }, phrase: QuotePhrase): boolean {
    const phraseField = this.normalizePhraseFieldKey(phrase.fieldKey);
    if (!phraseField) {
      return this.isLegacyServicesField(field);
    }

    return this.getPhraseFieldCandidates(field).includes(phraseField);
  }

  private getPhraseFieldCandidates(field: { dbColumn: string; key?: string; label?: string; section?: string; pdfFieldKey?: string; displayRole?: string }): string[] {
    return [
      field.key,
      field.dbColumn,
      field.label,
      field.pdfFieldKey,
      field.displayRole,
    ].map((value) => this.normalizePhraseFieldKey(value)).filter(Boolean);
  }

  private isLegacyServicesField(field: { dbColumn: string; key?: string; label?: string; section?: string }): boolean {
    return [
      field.key,
      field.dbColumn,
      field.label,
      field.section,
    ].some((value) => this.normalizePhraseFieldKey(value).includes('servizi'));
  }

  private normalizePhraseFieldKey(value: unknown): string {
    return String(value || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '');
  }

  private setRepeatableTextRows(field: { dbColumn: string; key?: string }, rows: string[]): void {
    const target = this.quoteModelService as unknown as Record<string, any>;
    target[field.dbColumn] = rows;
    if (field.key && field.key !== field.dbColumn) {
      target[field.key] = rows;
    }
    this.globalService.clearHiddenFieldValues('quote', target);
    this.globalService.applyCalculatedFields('quote', target);
  }

  back() {
    this.draft?.stop();
    this.quoteModelService.resetQuoteModel();
    this.router.navigateByUrl('/homeAdmin/quotesHome');
  }

  @HostListener('window:popstate', ['$event'])
  onBrowserBackBtnClose(event: Event): void {
    event.preventDefault();
    this.draft?.stop();
    this.quoteModelService.resetQuoteModel();
    this.location.replaceState('/homeAdmin/quotesHome');
    this.router.navigateByUrl('/homeAdmin/quotesHome');
  }

  private parseError(err: any): string {
    if (err?.error) {
      if (typeof err.error === 'string') {
        try {
          return JSON.parse(err.error)?.error || err.error;
        } catch {
          return err.error;
        }
      }
      return err.error?.error || 'Errore durante il salvataggio delle modifiche';
    }
    return 'Errore durante il salvataggio delle modifiche';
  }
}
