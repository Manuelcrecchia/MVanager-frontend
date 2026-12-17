// Only expose explicit form values. Never copy a component, HTTP response,
// credentials, permissions, files or an entire restored offline draft.
export interface SharedField {
  label: string;
  read: () => any;
  write: (value: any) => void;
}

export class Editor {
  readonly fields = new Map<string, SharedField>();
  readonly id: string;
  constructor(readonly kind: string, id: unknown, readonly revision?: number|string, readonly occurrence?: string) {
    this.id = String(id ?? '');
  }

  get key(): string { return JSON.stringify([this.kind, this.id, this.revision, this.occurrence]); }

  field(key: string, label: string, read: SharedField['read'], write: SharedField['write']): this {
    if (key && !Object.prototype.hasOwnProperty.call(Object.prototype,key) && !/(password|token|secret|signature|otp|attachment|allegat|permission|credential|__proto__|constructor|prototype|^key$|^id$|^numeroCliente$|^numeroPreventivo$|^codiceOperatore$|^offlineRevision$)/i.test(key)) {
      this.fields.set(key, {label, read, write});
    }
    return this;
  }

  bind(model: any, names: string): this {
    for (const key of names.split(' ')) {
      this.field(key, labels[key] || '', () => model[key], value => model[key] = value);
    }
    return this;
  }
}

const labels: Record<string,string> = {
  title:'Titolo', name:'Nome', description:'Descrizione', plate:'Targa', notes:'Note', limit:'Limite giorni',
  dueDate:'Scadenza', lines:'Righe', popupTitle:'Titolo', popupDescription:'Descrizione', quantity:'Quantità',
  popupStartDate:'Inizio', popupEndDate:'Fine', nome:'Nome', cognome:'Cognome', email:'Email', cellulare:'Cellulare'
};
function editable(f: any): boolean {
  return f.visible !== false && !['sum','sum_minus','sum_with_vat','vat_amount'].includes(f.calculation?.mode) && !/^(file|attachment|password|signature)$/i.test(f.type);
}
function mapped(p: any, quote: boolean): Editor | undefined {
  if (quote ? p.isLoading || p.loadError || p.draftConflict : !p.customerReady) return;
  const model = quote ? p.quoteModelService : p.customerModelService;
  if (!model || (!quote && p.registerSettings?.loading)) return;
  const e = quote ? new Editor('quote', model.numeroPreventivo, Number(model.offlineRevision))
    : new Editor('customer', model.numeroCliente);
  const type = quote ? 'tipoPreventivo' : 'tipoCliente';
  e.field(type, 'Tipo', () => model[type], v => quote ? p.onQuoteTypeChange(v) : p.onCustomerTypeChange(v));
  e.field('billingAddressSource', 'Indirizzo di fatturazione', () => model.billingAddressSource, v => {
    model.billingAddressSource = v;
    p.onBillingAddressChoice();
  });
  const fields = quote ? p.visibleQuoteFields : [...p.visibleCustomerFields, ...p.accessWorkFields];
  for (const f of fields.filter(editable)) {
    if (f.dbColumn !== type) e.field(f.dbColumn, f.label, () => model[f.dbColumn], value => p.updateField(f, value));
  }
  const register = p.registerSettings;
  if (!quote && register && !register.loading && !register.error) {
    e.field('workRegister','Registro del lavoro', () => register.custom ? {
      mode:'custom', enabled:register.enabled, title:register.form.title, introText:register.form.introText || '',
      questions:register.form.questions || []
    } : {mode:'default', enabled:register.enabled}, v => {
      if (v.mode === 'custom') { register.custom = true; register.form = v; }
      else register.restore();
      register.setEnabled(v.enabled);
    });
  }
  if (!quote) e.bind(p, 'employeeRequirementMode vehicleRequirementMode equipmentRequirementMode requirementCounts vehicleRequirementCounts equipmentCategoryRequirementCounts equipmentRequirementCounts selectedEmployeeIds selectedVehicleIds');
  return e;
}

function category(type: string, id: number, draft: any): Editor {
  return new Editor(type+'Category', id).bind(draft, 'name description certifications');
}

function shifts(p: any): Editor | undefined {
  if (p.loading || !p.shiftVersion || !p.selectedDate) return;
  const e = new Editor('shifts', p.formatDate(p.selectedDate), p.shiftVersion);
  for (const job of p.appointments) {
    const key = p.shiftJobKey(job);
    if (!/^(shift|appointment):[1-9]\d*$/.test(key)) continue;
    e.field(key+':time','Orario',() => p.getShiftTime(job),v => job.startDate = v ? p.parseHourInput(v) : null);
    e.field(key+':duration','Durata',() => job.duration,v => {
      job.duration = v;
      job.durationDisplay = p.formatDuration(v);
    });
    for (const k of ['title','description','selectedCategoryKey']) {
      e.field(key+':'+k, labels[k] || 'Turno', () => job[k], v => job[k] = v);
    }
    for (const k of ['assignedShifts','assignedEmployeeDurations','assignedCapisquadra','assignedVehicles','assignedEquipment','assignedCapisquadraNotes']) {
      e.field(key+':'+k, 'Assegnazioni', () => p[k][job.id], v => p[k][job.id] = v);
    }
  }
  return e;
}

const supplier = 'name vatNumber fiscalCode email pec address city province zip country';
const documentFields = 'number series issueDate customerName customerVatNumber customerFiscalCode customerAddress customerCity customerProvince customerZip customerCountry';
function invoice(p: any): Editor | undefined {
  if (p.activeView === 'settings') {
    if (!p.canManageInvoiceSettings) return;
    if (p.selectedServiceItem.id && (!p.selectedPaymentTerm.id || p.activeSettingsEditor !== 'paymentTerm')) return new Editor('serviceItem', p.selectedServiceItem.id)
      .bind(p.selectedServiceItem, 'code name unit unitPrice priceIncludesVat vatRate vatNature description');
    if (p.selectedPaymentTerm.id) return new Editor('paymentTerm', p.selectedPaymentTerm.id)
      .bind(p.selectedPaymentTerm, 'code name method installmentCount firstDueDays intervalDays endOfMonth');
  }
  if (p.pageMode !== 'detail' || p.loadingSelectedDocument) return;
  if (p.activeView === 'suppliers') return new Editor('supplier', p.selectedSupplier?.id).bind(p.selectedSupplier, supplier);
  const ddt = p.activeView === 'ddt';
  const model = ddt ? p.selectedDdt : p.selected;
  if (model?.status !== 'draft' || (!ddt && (p.activeView !== 'invoices' || !p.canEdit()))) return;
  const e = new Editor(ddt ? 'ddt' : 'invoice', model.id).bind(model, documentFields);
  e.bind(model, ddt ? 'reason transportBy showPrices includeInDeferredInvoice destinationAddress destinationCity destinationProvince destinationZip destinationCountry packages weight'
    : 'dueDate relatedInvoiceNumber relatedInvoiceDate creditNoteReason paReferenceType paDocumentId paDocumentDate paItemNumber paConventionCode paCup paCig customerRecipientType customerSdiCode customerPec customerEmail splitPayment vatExigibility stampDutyEnabled stampDutyAmount withholdingEnabled withholdingType withholdingReason withholdingRate withholdingAmount pensionFundEnabled pensionFundType pensionFundRate pensionFundAmount pensionFundVatRate pensionFundVatNature pensionFundLegalReference paymentTermId bankAccountId paymentMethod notes');
  const columns = 'serviceCode description quantity unit unitPriceInput unitPrice priceIncludesVat discountPercent vatRate vatNature vatLegalReference priceSpecified taxSpecified'.split(' ');
  e.field('lines', 'Righe', () => model.lines.map((l: any) => Object.fromEntries(columns.map(k => [k,l[k]]))),
    rows => model.lines = rows.map((row: any,i: number) => ({...model.lines[i], ...row})));
  return e;
}

// An editor only exists after its own load and for the lifetime of the edit
// form. Creation, personal events and foreign calendar shares have no room.
export function editorFor(p: any): Editor | undefined {
  switch (p?.sharedEditor) {
    case 'edit-quote': return mapped(p,true);
    case 'edit-customer': return mapped(p,false);
    case 'vehicles-settings':
      if (p.editingId) return new Editor('vehicle',p.editingId).bind(p.editForm,'name plate');
      if (p.editingEquipmentId) return new Editor('equipment',p.editingEquipmentId).bind(p.equipmentEditForm,'name code description quantity');
      if (p.editingCategoryId) return category('vehicle',p.editingCategoryId,p.categoryDraft);
      if (p.editingEquipmentCategoryId) return category('equipment',p.editingEquipmentCategoryId,p.equipmentCategoryDraft);
      return;
    case 'category-settings':
      if (p.editingId && p.canEditSelected) return category(p.selectedType,p.editingId,p.draft);
      return;
    case 'settings-employees':
      if (p.editingIndex !== null && p.employeeEdit.id) {
        const e = new Editor('employee',p.employeeEdit.id).bind(p.employeeEdit,'nome cognome email cellulare oreGiornaliereDefault');
        for (const f of p.employeeExtraFields.filter(editable)) e.bind(p.employeeEdit,p.getEmployeeFieldKey(f));
        return e;
      }
      if (p.editingCategoryId) return category('employee',p.editingCategoryId,p.categoryDraft);
      return;
    case 'employee-contracts':
      if (p.editingContract?.id) {
        const e = new Editor('contract',p.editingContract.id);
        for (const f of p.getVisibleContractFields().filter(editable)) e.field(p.getContractFieldKey(f), f.label,
          () => p.getContractFieldValue(f), v => p.updateContractField(f,v));
        return e;
      }
      return;
    case 'candidates':
      if (p.showForm && p.form.id) {
        const e = new Editor('candidate',p.form.id).bind(p.form,'roleCategoryId statusKey');
        for (const f of p.config.fields.filter(editable)) e.field(f.key,f.label,() => p.getFieldValue(f),v => p.setFieldValue(f,v));
        return e;
      }
      return;
    case 'customer-assets':
      if (p.showForm && p.editing?.id && p.form.typeKey === p.editing.typeKey) {
        const e = new Editor('asset',p.editing.id).bind(p.form,'remindDays');
        for (const f of (p.selectedType?.fields || []).filter(editable)) e.bind(p.form.customFields,f.key);
        return e;
      }
      return;
    case 'deadlines-management':
      if (p.showForm && p.editingDeadline) return new Editor(p.kind+'Deadline',p.editingDeadline.id)
        .bind(p.form,'title targetLabel dueDate folder remindDays description entityId');
      return;
    case 'customer-work-alerts':
      if (p.draft && p.editing) return new Editor('alert',p.editing)
        .bind(p.draft,'title audience mode interval unit firstTurn startDate endDate categories messages').bind(p,'enabled');
      return;
    case 'calendar-home':
      if (p.showPopup && !p.isNewEvent && p.editingEventId && !p.popupIsPersonal && !p.popupSourceTenantId) {
        const occurrence = p.editingSingleOccurrence ? String(p.editingOccurrenceStart?.getTime()) : '';
        return new Editor('calendar',p.editingEventId,undefined,occurrence)
          .bind(p,'popupTitle popupDescription popupStartDate popupEndDate popupLocationAddress popupContactPhone popupCategory recurrenceEnabled recurrenceFreq recurrenceInterval recurrenceMonthlyMode recurrenceMonthDay recurrenceMonthOrdinal recurrenceMonthWeekday recurrenceEndType recurrenceUntil recurrenceCount');
      }
      return;
    case 'create-shift': return shifts(p);
    case 'quote-settings':
      if (p.editingRoomId) return new Editor('room',p.editingRoomId).bind(p,'editRoomName editRoomFieldKey editRoomType');
      if (p.editingPhraseId) return new Editor('phrase',p.editingPhraseId).bind(p,'editPhraseText editPhraseFieldKey editPhraseQuoteType editPhraseRoomId');
      return;
    case 'timbrature-dettaglio':
      if (p.showStampingModal && p.modalMode === 'edit' && p.currentStamp?.id)
        return new Editor('stampingEntry',p.currentStamp.id).bind(p.modalData,'entrata uscita note');
      return;
    case 'gestione-assenze': {
      const e = new Editor('absences',p.employeeId);
      for (const row of p.assenze || []) {
        for (const k of ['dataInizio','dataFine','categoria','oreGiornaliere']) {
          e.field(row.id+':'+k, 'Assenza', () => row[k], v => row[k] = v);
        }
      }
      return e;
    }
    case 'customer-document-sharing-settings':
      if (p.loaded && p.canEdit) return new Editor('documentDefaults','settings').bind(p,'foldersDraft shareAll');
      return;
    case 'list-customer':
      if (p.profileCustomer && !p.invoiceProfileLoading && !p.invoiceProfileError) {
        return new Editor('invoiceProfile',p.profileCustomer.numeroCliente)
          .bind(p.invoiceProfile.header,'series type paReferenceType paDocumentId paDocumentDate paItemNumber paConventionCode paCup paCig splitPayment vatExigibility stampDutyEnabled stampDutyAmount withholdingEnabled withholdingType withholdingReason withholdingRate withholdingAmount pensionFundEnabled pensionFundType pensionFundRate pensionFundAmount pensionFundVatRate pensionFundVatNature pensionFundLegalReference')
          .bind(p.invoiceProfile,'paymentTermId bankAccountId paymentMethod notes');
      }
      return;
    case 'assessment-settings': {
      if (p.loading) return;
      const e = new Editor('assessmentSettings','settings');
      for (const {kind} of p.sections) {
        if (!p.canEdit(kind)) continue;
        for (const row of p.categoriesFor(kind)) {
          for (const k of ['enabled','intervalCount','intervalUnit','firstDueRule','fixedDay']) {
            e.field(kind+':'+row.key+':'+k, row.label, () => row[k], v => row[k] = v);
          }
        }
      }
      return e;
    }
    case 'customer-quality':
      if (!p.showForm && p.tab === 'settings' && p.canManage && p.category?.plan) {
        return new Editor(p.internal ? 'qualityPlan' : 'workPlan',p.numeroCliente,undefined,p.category.key)
          .bind(p.plan,p.internal ? 'qualityScheduleMode qualityDueDateOverride qualityIntervalMonths qualityIntervalCount qualityIntervalUnit' :
            'workMode workDueDateOverride workIntervalMonths workIntervalCount workIntervalUnit');
      }
      if (p.showForm && p.editingControl) {
        const e = new Editor('quality',p.editingControl.id,p.editingControl.revision);
        for (const k of ['inspectedOn','workDescription','note']) {
          e.field(k,'Controllo qualità',() => p[k], v => { if (p[k] !== v) p.clearSignature(); p[k] = v; });
        }
        for (const q of p.questions) e.field('answer:'+q.key,q.label,() => p.answers[q.key], v => {
          if (p.answers[q.key] !== v) p.clearSignature();
          p.answers[q.key] = v;
        });
        return e;
      }
      return;
    case 'internal-warehouse':
      if (p.activeTab === 'requests' && p.editingRequestAssignment && p.selectedProductRequest)
        return new Editor('requestAssignment',p.selectedProductRequest.id).bind(p.requestAssignmentForm,'customerId employeeId');
      if (p.activeTab === 'material-orders' && p.editingMaterialDeliveryId)
        return new Editor('deliverySchedule',p.editingMaterialDeliveryId).bind(p.materialDeliveryScheduleForm,'deliveryEmployeeId deliveryMode scheduledStart scheduledEnd');
      if (p.activeTab === 'material-orders' && p.editingMaterialOrderAssignment && p.selectedMaterialOrder)
        return new Editor('orderAssignment',p.selectedMaterialOrder.id).bind(p.materialOrderAssignmentForm,'recipientEmployeeId preparationEmployeeId deliveryEmployeeId deliveryMode scheduledStart scheduledEnd');
      if (p.activeTab === 'products' && p.productForm.id && (!p.categoryForm?.id || p.activeProductEditor !== 'category')) return new Editor('product',p.productForm.id)
        .bind(p.productForm,'name description barcode categoryId unit favorite minimumQuantity quantity supplierId supplier supplierCode purchasePrice salePrice reorderUrl reorderNote');
      if (p.activeTab === 'products' && p.categoryForm.id) return new Editor('stockCategory',p.categoryForm.id).bind(p.categoryForm,'name description aliasesText');
      if (p.activeTab === 'orders' && p.supplierForm.id) return new Editor('stockSupplier',p.supplierForm.id).bind(p.supplierForm,supplier+' notes');
      return;
    case 'invoices': return invoice(p);
    case 'accounting':
      if (p.selectedAccount?.id) return new Editor('account',p.selectedAccount.id).bind(p.selectedAccount,'code name type normalBalance notes');
      return;
    case 'leave-settings':
      if (p.limitReady) return new Editor('leave','settings').bind(p,'limit');
      return;
    case 'stamping-settings':
      if (p.savedForm && !p.loading) return new Editor('stamping','settings').bind(p.stampingSettingsForm,'locationRequired locationRadiusMeters allowCustomerTagFallback compareWithShifts splitWarehouseStampings');
      return;
    case 'riepilogo-presenze-editabile':
    case 'riepilogo-ore-clienti': {
      if (p.loading) return;
      const staff = !!p.dipendenti;
      const e = new Editor(staff ? 'attendance' : 'customerHours',p.annoSelezionato+'-'+p.meseSelezionato);
      for (const row of staff ? p.dipendenti : p.clienti) {
        const cells = staff ? row.vociGiorno : row.orePerGiorno;
        const id = staff ? row.id : row.numeroCliente;
        for (let i=0; i<cells?.length; i++) e.field(id+':'+i,'Ore',() => cells[i],v => {
          cells[i] = v;
          if (staff) {
            row.categorie[i] = v[0]?.categoria || '';
            row.ore[i] = v[0]?.ore || '';
            p.sincronizzaTipologie(row,i);
            p.ricalcolaTotale(row);
          } else row.totale = cells.reduce((n: number, x: unknown) => n + (Number(x) || 0), 0).toFixed(2);
        });
        if (staff) e.field(id+':note','Note',() => row.note,v => row.note = v);
      }
      return e;
    }
  }
  return;
}
