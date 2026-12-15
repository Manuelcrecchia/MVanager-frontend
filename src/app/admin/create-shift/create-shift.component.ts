import { Component, OnInit, OnDestroy, HostListener } from '@angular/core';
import { firstValueFrom, Subject } from 'rxjs';
import { takeUntil } from 'rxjs/operators';
import { ActivatedRoute, Router } from '@angular/router';
import { HttpClient, HttpContext } from '@angular/common/http';
import { MatDialog } from '@angular/material/dialog';
import { AssignDialogComponent } from '../assign-dialog/assign-dialog.component';
import { VehicleAssignDialogComponent } from '../vehicle-assign-dialog/vehicle-assign-dialog.component';
import { EquipmentAssignDialogComponent } from '../equipment-assign-dialog/equipment-assign-dialog.component';
import { GlobalService } from '../../service/global.service';
import { CdkDragDrop, moveItemInArray } from '@angular/cdk/drag-drop';
import { SocketService } from '../../service/soket.service';
import { TenantService } from '../../service/tenant.service';
import { PopupServiceService } from '../../componenti/popup/popup-service.service';

import { OfflineService, OFFLINE_SAVE_GROUP } from '../../offline/offline.service';
import { watchDraft, DraftHandle } from '../../offline/offline-draft';

interface EquipmentAssignment {
  targetKey: string;
  quantity: number;
}

interface ExtraShiftCustomerOption {
  numeroCliente: string;
  tipoCliente: string;
  displayName: string;
}

@Component({
  selector: 'app-create-shift',
  templateUrl: './create-shift.component.html',
  styleUrls: ['./create-shift.component.css'],
})
export class CreateShiftComponent implements OnInit, OnDestroy {
  trackCalendarWeek(index: number, week: Date[]): number {
    return week?.[0]?.getTime() ?? index;
  }

  trackCalendarDay(index: number, day: Date): number {
    return day?.getTime() ?? index;
  }

  private destroy$ = new Subject<void>();
  selectedDate: Date = new Date();

  showMiniCal = false;
  miniCalDate = new Date();
  readonly DAYS_SHORT = ['Lun','Mar','Mer','Gio','Ven','Sab','Dom'];
  readonly MONTHS_IT = ['Gennaio','Febbraio','Marzo','Aprile','Maggio','Giugno','Luglio','Agosto','Settembre','Ottobre','Novembre','Dicembre'];

  get miniCalTitle(): string { return `${this.MONTHS_IT[this.miniCalDate.getMonth()]} ${this.miniCalDate.getFullYear()}`; }

  get miniCalGrid(): Date[][] {
    const year = this.miniCalDate.getFullYear(), month = this.miniCalDate.getMonth();
    const firstDay = new Date(year, month, 1);
    const dow = (firstDay.getDay() + 6) % 7;
    const cur = new Date(firstDay); cur.setDate(cur.getDate() - dow);
    const grid: Date[][] = [];
    for (let w = 0; w < 6; w++) {
      const week: Date[] = [];
      for (let d = 0; d < 7; d++) { week.push(new Date(cur)); cur.setDate(cur.getDate() + 1); }
      grid.push(week);
      if (cur.getMonth() !== month && w >= 3) break;
    }
    return grid;
  }

  isSameDay(a: Date, b: Date): boolean { return a.getFullYear()===b.getFullYear()&&a.getMonth()===b.getMonth()&&a.getDate()===b.getDate(); }
  toggleMiniCal() { this.showMiniCal = !this.showMiniCal; this.miniCalDate = new Date(this.selectedDate); }
  miniPrev() { const d = new Date(this.miniCalDate); d.setMonth(d.getMonth()-1); this.miniCalDate = d; }
  miniNext() { const d = new Date(this.miniCalDate); d.setMonth(d.getMonth()+1); this.miniCalDate = d; }
  miniSelectDay(date: Date) { this.selectedDate = new Date(date); this.showMiniCal = false; this.loadAppointments(); this.loadVehiclesCache(); this.loadEquipmentTargetsCache(); }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent) {
    const t = event.target as HTMLElement;
    if (!t.closest('.shift-mini-cal-wrapper') && !t.closest('.shift-date-btn')) this.showMiniCal = false;
  }

  appointments: any[] = [];
  assignedShifts: { [appointmentId: string]: number[] } = {};
  assignedEmployeeDurations: { [appointmentId: string]: { [employeeId: number]: number } } = {};
  private assignedEmployeeStampingDurations: { [appointmentId: string]: { [employeeId: number]: number } } = {};
  private assignedEmployeeUnclassifiedDurations: { [appointmentId: string]: { [employeeId: number]: number } } = {};
  assignedCapisquadra: { [appointmentId: string]: number[] } = {};
  assignedCapisquadraNotes: { [appointmentId: string]: { [employeeId: number]: string } } = {};
  assignedVehicles: { [appointmentId: string]: number[] } = {};
  assignedEquipment: { [appointmentId: string]: EquipmentAssignment[] } = {};
  vehiclesCache: any[] = [];
  equipmentTargetsCache: any[] = [];
  extraCustomerOptions: ExtraShiftCustomerOption[] = [];
  extraCustomerOptionsLoading = false;
  loading = false;
  employeeList: any[] = [];
  previousWeekShiftList: { cliente: string; dipendenti: string[] }[] = [];
  durationOptions: number[] = Array.from({ length: 33 }, (_, i) => i * 15);
  postponePopupOpen = false;
  postponing = false;
  postponeError = '';
  postponeTarget: any = null;
  postponeForm = {
    date: '',
    time: '',
    duration: 60,
  };

  private shiftDraft?: DraftHandle;
  private appointmentsRequest = 0;
  private pendingSave?: { id: string; date: string; snapshot: string; draft?: DraftHandle };
  saveStatus = '';
  private shiftVersion = '';
  readonly realtimeResources = ['shifts'];
  private calendarAppointments: any[] = [];
  private savedShiftSignature = '';
  private realtimeRead?: Promise<boolean>;
  private pendingDeletion?: { id: string; day: string; app: any };

  shiftConflict = false;
  hasConflictDraft = false;
  isSaving = false;
  private confirmingCaptains = false;

  constructor(
    private http: HttpClient,
    private route: ActivatedRoute,
    private router: Router,
    private dialog: MatDialog,
    public globalService: GlobalService,
    private socketService: SocketService,
    public tenantService: TenantService,
    private appDialog: PopupServiceService,
    private offline: OfflineService,
  ) {}

  ngOnInit(): void {
    const queryDate = this.route.snapshot.queryParamMap.get('date');
    if (queryDate) this.selectedDate = this.parseLocalDate(queryDate);

    this.offline.operations.pipe(takeUntil(this.destroy$)).subscribe(() => { void this.acceptQueuedConfirmation(); void this.acceptQueuedDeletion(); });
    this.loadAppointments();
    this.loadVehiclesCache();
    this.loadEquipmentTargetsCache();
    this.loadExtraCustomerOptions();

    this.http
      .get<any[]>(this.globalService.url + 'employees/getAll')
      .subscribe({
        next: (res) => (this.employeeList = res),
        error: (err) => {
          console.error('Errore caricamento dipendenti:', err);
          alert('Errore durante il caricamento dei dipendenti');
        },
      });

    this.showPreviousWeekShifts();
  }

  ngOnDestroy(): void {
    ++this.appointmentsRequest;
    this.destroy$.next();
    this.destroy$.complete();
    this.shiftDraft?.stop();
  }

  private shiftJobKey(app: any): string {
    return app.shiftId ? `shift:${app.shiftId}` : `${app.isExtra ? 'local' : 'appointment'}:${app.originalAppointmentId || app.id}`;
  }

  private shiftStateSignature(snapshot = this.shiftSnapshot()): string {
    const maps = ['assignedShifts', 'assignedEmployeeDurations', 'assignedCapisquadra', 'assignedCapisquadraNotes', 'assignedVehicles', 'assignedEquipment'];
    return JSON.stringify(snapshot.appointments.map((app: any) => {
      const { id, ...fields } = app;
      return { key: this.shiftJobKey(app), fields, assignments: maps.map(key => snapshot[key]?.[id] ?? null) };
    }));
  }

  async refreshRealtimeData(): Promise<boolean> {
    if (this.isSaving || this.loading || this.dialog?.openDialogs?.length || this.pendingSave || this.pendingDeletion || !this.shiftVersion || !this.shiftDraft) return false;
    await this.shiftDraft.ready;
    if (this.shiftStateSignature() !== this.savedShiftSignature) return false;
    if (this.realtimeRead) return this.realtimeRead;
    const day = this.formatDate(this.selectedDate), requestId = this.appointmentsRequest;
    this.realtimeRead = (async () => {
      const response = await firstValueFrom(this.http.get<any[]>(this.globalService.url + `shifts/byDate/${day}`, { observe: 'response' }));
      if (requestId !== this.appointmentsRequest || day !== this.formatDate(this.selectedDate)) return true;
      // Never let a read started before the user typed replace those new edits.
      if (this.isSaving || this.dialog?.openDialogs?.length || this.pendingDeletion || this.shiftStateSignature() !== this.savedShiftSignature) return false;
      const version = response.headers.get('X-MV-Shift-Version');
      if (!version || response.headers.has('X-MV-Offline-Cache')) return false;
      if (version === this.shiftVersion) return true;
      this.appointments = this.calendarAppointments.map(app => ({ ...app, sortOrderByEmployee: { ...app.sortOrderByEmployee } }));
      this.resetShiftAssignments();
      this.shiftVersion = version;
      this.applyExistingShifts(response.body || []);
      this.sortAppointments();
      this.savedShiftSignature = this.shiftStateSignature();
      this.shiftConflict = false;
      this.saveStatus = 'Turni aggiornati dal server';
      this.shiftDraft?.flush();
      return true;
    })();
    try { return await this.realtimeRead; }
    finally { this.realtimeRead = undefined; }
  }

  private resetShiftAssignments(): void {
    this.assignedShifts = {};
    this.assignedEmployeeDurations = {};
    this.assignedEmployeeStampingDurations = {};
    this.assignedEmployeeUnclassifiedDurations = {};
    this.assignedCapisquadra = {};
    this.assignedCapisquadraNotes = {};
    this.assignedVehicles = {};
    this.assignedEquipment = {};
  }

  private shouldIncludeAppointment(a: any): boolean {
    if (!a) return false;
    if (a.isExtra) return true;

    const category = String(a.categories || '').toLowerCase();
    const configured = this.globalService.getAppointmentCategoryDetails();
    const shiftCategories = configured
      .filter((item) => item.forShifts === true)
      .map((item) => String(item.key || '').toLowerCase());

    return shiftCategories.includes(category);
  }

  private scheduleAutosave(app: any, includeAssignments = false): void {
    if (!app) return;
    this.saveStatus = 'Modifiche da salvare';
    this.shiftDraft?.flush();
  }

  private shiftSnapshot(): any {
    const fields = ['id', 'isExtra', 'originalAppointmentId', 'shiftId', 'title', 'description', 'duration',
      'requiredEmployees', 'sortOrderByEmployee', 'selectedCustomerNumero', 'selectedCustomerLabel', 'selectedCustomerType', 'selectedCategoryKey',
      'employeeDocumentBlocks'];
    return {
      shiftVersion: this.shiftVersion,
      appointments: this.appointments.map(app => ({
        ...Object.fromEntries(fields.filter(key => app[key] !== undefined).map(key => [key, app[key]])),
        startDate: app.startDate instanceof Date && !isNaN(app.startDate.getTime()) ? app.startDate.toISOString() : null,
      })),
      assignedShifts: this.assignedShifts, assignedEmployeeDurations: this.assignedEmployeeDurations,
      assignedCapisquadra: this.assignedCapisquadra, assignedCapisquadraNotes: this.assignedCapisquadraNotes,
      assignedVehicles: this.assignedVehicles, assignedEquipment: this.assignedEquipment,
    };
  }

  private async protectShiftDraft(): Promise<void> {
    const day = this.formatDate(this.selectedDate), requestId = this.appointmentsRequest;
    await this.offline.refresh().catch(() => undefined);
    const identities = await this.offline.loadShiftIdentities(day).catch(() => ({} as Record<string, number>));
    if (day !== this.formatDate(this.selectedDate) || requestId !== this.appointmentsRequest) return;
    this.hasConflictDraft = !!await this.offline.loadDraft(`${location.pathname + location.search}|shift-conflict:${day}`);
    const storedDraft = await this.offline.loadDraftEntry(`${location.pathname + location.search}|shift-day:${day}`);
    this.shiftDraft?.stop();
    const loadedVersion = this.shiftVersion;
    this.shiftDraft = watchDraft(this.offline, () => this.shiftSnapshot(), value => {
      if (!Array.isArray(value?.appointments)) return;
      // Keep the draft's base version. A fresh GET must never bless stale edits.
      this.shiftVersion = value.shiftVersion || '';
      const completed = this.offline.operations.value.filter(row => row.draftWriter && row.draftWriter === storedDraft?.writer && row.headers['If-Match'] === value.shiftVersion && row.path === '/shifts/saveMultiple' && row.state === 'done' && row.body.type === 'json' && row.body.value?.shifts?.some((item: any) => item.data === day)).at(-1);
      if (completed?.response?.body?.version) this.shiftVersion = completed.response.body.version;
      const restored: any[] = [];
      for (const saved of value.appointments) {
        const mapping = this.offline.operations.value.filter(row => row.path === '/shifts/saveMultiple' && row.state === 'done' && row.body.type === 'json' && row.body.value?.shifts?.some((item: any) => item.data === day)).flatMap(row => row.response?.body?.savedShifts || []).find(item => item.clientId === String(saved.id));
        const confirmedShiftId = mapping?.shiftId || identities[String(saved.id)] || saved.shiftId;
        let app = this.appointments.find(item => (confirmedShiftId && item.shiftId === confirmedShiftId) || (saved.originalAppointmentId ? item.originalAppointmentId === saved.originalAppointmentId : String(item.id) === String(saved.id)));
        if (!app && confirmedShiftId) continue;
        if (!app && saved.isExtra) { app = { ...saved }; this.appointments.push(app); }
        if (!app) continue;
        const shiftId = app.shiftId || saved.shiftId;
        Object.assign(app, saved, { shiftId, startDate: saved.startDate ? new Date(saved.startDate) : null });
        app.durationDisplay = this.formatDuration(app.duration || 0);
        restored.push(app);
      }
      this.appointments = [...restored, ...this.appointments.filter(app => !restored.includes(app))];
      for (const key of ['assignedShifts', 'assignedEmployeeDurations', 'assignedCapisquadra', 'assignedCapisquadraNotes', 'assignedVehicles', 'assignedEquipment'] as const) {
        if (value[key] && typeof value[key] === 'object') Object.assign(this[key], value[key]);
      }
      if (this.shiftStateSignature() === this.savedShiftSignature) this.shiftVersion = loadedVersion;
      else this.saveStatus = 'Bozza recuperata: modifiche da salvare';
    }, `${location.pathname + location.search}|shift-day:${this.formatDate(this.selectedDate)}`);
  }

  private normalizeEquipmentAssignments(value: any): EquipmentAssignment[] {
    const rawItems = Array.isArray(value) ? value : [];
    const byTarget = new Map<string, number>();

    for (const item of rawItems) {
      const targetKey = item && typeof item === 'object'
        ? String(item.targetKey || item.id || '').trim()
        : String(item || '').trim();
      if (!targetKey) continue;
      const rawQuantity = item && typeof item === 'object'
        ? item.quantity ?? item.assignedQuantity
        : 1;
      const quantity = Math.max(1, Math.floor(Number(rawQuantity || 1)) || 1);
      byTarget.set(targetKey, (byTarget.get(targetKey) || 0) + quantity);
    }

    return [...byTarget.entries()].map(([targetKey, quantity]) => ({ targetKey, quantity }));
  }

  changeDuration(app: any, delta: number) {
    this.applyDuration(app);
    if (!app.duration) app.duration = 0;
    app.duration = Math.max(0, Math.min(480, app.duration + delta));
    app.durationDisplay = this.formatDuration(app.duration);
    this.scheduleAutosave(app);

    this.socketService.emitUpdate({
      type: 'changeDuration',
      date: this.formatDate(this.selectedDate),
      data: { id: app.id, duration: app.duration },
    });
  }

  applyDuration(app: any) {
    if (!app.durationDisplay) {
      app.duration = 0;
      app.durationDisplay = '00.00';
      return;
    }

    const parts = app.durationDisplay.split('.');
    if (parts.length === 2) {
      const h = parseInt(parts[0], 10) || 0;
      const m = parseInt(parts[1], 10) || 0;
      app.duration = h * 60 + m;
    } else {
      app.duration = parseInt(app.durationDisplay, 10) || 0;
    }

    app.duration = Math.max(0, Math.min(480, app.duration));
    app.durationDisplay = this.formatDuration(app.duration);
  }

  formatDuration(minutes: number): string {
    if (!minutes) return '00.00';
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return `${h.toString().padStart(2, '0')}.${m.toString().padStart(2, '0')}`;
  }

  get totalAssignedJobs(): number {
    return this.appointments.filter((app) => (this.assignedShifts[app.id] || []).length > 0).length;
  }

  private getEmployeeDailyCapacityMinutes(employee: any): number {
    const raw = employee?.oreGiornaliereDefault;
    if (raw === null || raw === undefined || raw === '') {
      return 8 * 60;
    }

    const hours = Number(String(raw ?? '').replace(',', '.'));
    if (Number.isFinite(hours) && hours >= 0) {
      return Math.max(0, Math.min(Math.round(hours * 60), 14 * 60));
    }
    return 8 * 60;
  }

  private getCustomerRequestedStart(app: any, customer: Record<string, any> | null = null): Date | null {
    const explicitTime = [
      app?.routeEarliestStart,
      app?.accessStart,
      app?.accessWindowStart,
      app?.orarioAccessoDa,
      app?.oraAccessoDa,
      app?.workWindowStart,
      ...this.getCustomerWeekdayAccessValues(customer, 'start'),
      this.globalService.getRecordValueByRole('customer', customer || {}, 'customerAccessStart'),
      customer?.['orarioAccessoDa'],
      customer?.['accessStart'],
      customer?.['accessWindowStart'],
    ]
      .map((value) => String(value || '').trim())
      .find(Boolean);

    if (!explicitTime) {
      return null;
    }

    const parsed = this.combineLocalDateAndTime(
      this.formatDate(this.selectedDate),
      explicitTime.length === 5 ? explicitTime : this.minutesToTime(this.timeToMinutes(explicitTime)),
    );

    return parsed && !isNaN(parsed.getTime()) ? parsed : null;
  }

  private getCustomerAccessEnd(app: any, customer: Record<string, any> | null = null): Date | null {
    const explicitTime = [
      app?.routeLatestEnd,
      app?.accessEnd,
      app?.accessWindowEnd,
      app?.orarioAccessoA,
      app?.oraAccessoA,
      app?.workWindowEnd,
      ...this.getCustomerWeekdayAccessValues(customer, 'end'),
      this.globalService.getRecordValueByRole('customer', customer || {}, 'customerAccessEnd'),
      customer?.['orarioAccessoA'],
      customer?.['accessEnd'],
      customer?.['accessWindowEnd'],
    ]
      .map((value) => String(value || '').trim())
      .find(Boolean);

    if (!explicitTime) {
      return null;
    }

    const parsed = this.combineLocalDateAndTime(
      this.formatDate(this.selectedDate),
      explicitTime.length === 5 ? explicitTime : this.minutesToTime(this.timeToMinutes(explicitTime)),
    );

    return parsed && !isNaN(parsed.getTime()) ? parsed : null;
  }

  private getConfiguredTotalWorkMinutes(app: any, customer: Record<string, any> | null = null): number {
    const minutesValue = [
      this.globalService.getRecordValueByRole('customer', customer || {}, 'customerWorkDurationMinutes'),
      customer?.['durataLavoroMinuti'],
      app?.workDurationMinutes,
      app?.durataLavoroMinuti,
    ]
      .map((value) => this.parseWorkDurationMinutes(value))
      .find((value) => value > 0);
    if (minutesValue) return minutesValue;

    return [
      this.parseCustomerWorkDurationMinutes(customer?.['durataLavoro']),
      this.parseCustomerWorkDurationMinutes(customer?.['durataIntervento']),
      this.parseCustomerWorkDurationMinutes(customer?.['durataStandard']),
    ]
      .map((value) => typeof value === 'number' ? value : this.parseWorkDurationMinutes(value))
      .find((value) => value > 0) || 0;
  }

  private parseWorkDurationMinutes(value: any): number {
    if (value === null || value === undefined || value === '') return 0;
    if (typeof value === 'number') return Number.isFinite(value) ? Math.round(value) : 0;
    const raw = String(value || '').trim();
    if (!raw) return 0;

    const timeMatch = /^(\d{1,2})[:.](\d{2})$/.exec(raw);
    if (timeMatch) {
      return Number(timeMatch[1]) * 60 + Number(timeMatch[2]);
    }

    const normalized = raw.replace(',', '.');
    const parsed = Number(normalized);
    if (!Number.isFinite(parsed)) return 0;
    return Math.round(parsed);
  }

  private parseCustomerWorkDurationMinutes(value: any): number {
    if (value === null || value === undefined || value === '') return 0;
    const raw = String(value || '').trim();
    const timeMatch = /^(\d{1,2})[:.](\d{2})$/.exec(raw);
    if (timeMatch) {
      return Number(timeMatch[1]) * 60 + Number(timeMatch[2]);
    }
    const parsed = Number(raw.replace(',', '.'));
    if (!Number.isFinite(parsed) || parsed <= 0) return 0;
    return parsed <= 24 ? Math.round(parsed * 60) : Math.round(parsed);
  }

  private getAppointmentAccessDays(app: any, customer: Record<string, any> | null = null): string[] {
    const rawValue = this.globalService.getRecordValueByRole('customer', customer || {}, 'customerAccessDays') ??
      customer?.['giorniAccesso'] ??
      customer?.['accessDays'] ??
      app?.accessDays;
    if (!rawValue) {
      return this.getConfiguredWeekdayAccessDays(customer);
    }
    let values = Array.isArray(rawValue)
      ? rawValue
      : String(rawValue || '').split(/[;,|]/);
    if (!Array.isArray(rawValue) && String(rawValue || '').trim().startsWith('[')) {
      try {
        const parsed = JSON.parse(String(rawValue || ''));
        if (Array.isArray(parsed)) values = parsed;
      } catch {}
    }
    return values
      .map((value) => this.normalizeWeekdayName(value))
      .filter(Boolean);
  }

  private normalizeWeekdayName(value: any): string {
    const normalized = String(value || '')
      .trim()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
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

  private getCustomerWeekdayAccessValues(
    customer: Record<string, any> | null,
    mode: 'start' | 'end',
  ): any[] {
    if (!customer) return [];
    const day = this.getSelectedWeekdayAccessConfig();
    if (!day) return [];
    const suffix = mode === 'start' ? 'Da' : 'A';
    const englishSuffix = mode === 'start' ? 'Start' : 'End';
    return this.readCustomerValuesByKeys(customer, [
      `accesso${day.it}${suffix}`,
      `${day.normalized}Accesso${suffix}`,
      `${day.normalized}Access${englishSuffix}`,
      `access${day.en}${englishSuffix}`,
    ]);
  }

  private getConfiguredWeekdayAccessDays(customer: Record<string, any> | null): string[] {
    if (!customer) return [];
    return this.customerWeekdayConfigs()
      .filter((day) => this.readCustomerValuesByKeys(customer, [
        `accesso${day.it}Da`,
        `accesso${day.it}A`,
        `${day.normalized}AccessoDa`,
        `${day.normalized}AccessoA`,
        `${day.normalized}AccessStart`,
        `${day.normalized}AccessEnd`,
        `access${day.en}Start`,
        `access${day.en}End`,
      ]).some((value) => String(value || '').trim()))
      .map((day) => day.normalized);
  }

  private getSelectedWeekdayAccessConfig(): { normalized: string; it: string; en: string } | null {
    const selected = this.normalizeWeekdayName(
      this.selectedDate.toLocaleDateString('it-IT', { weekday: 'long' }),
    );
    return this.customerWeekdayConfigs().find((day) => day.normalized === selected) || null;
  }

  private customerWeekdayConfigs(): Array<{ normalized: string; it: string; en: string }> {
    return [
      { normalized: 'lunedi', it: 'Lunedi', en: 'Monday' },
      { normalized: 'martedi', it: 'Martedi', en: 'Tuesday' },
      { normalized: 'mercoledi', it: 'Mercoledi', en: 'Wednesday' },
      { normalized: 'giovedi', it: 'Giovedi', en: 'Thursday' },
      { normalized: 'venerdi', it: 'Venerdi', en: 'Friday' },
      { normalized: 'sabato', it: 'Sabato', en: 'Saturday' },
      { normalized: 'domenica', it: 'Domenica', en: 'Sunday' },
    ];
  }

  private readCustomerValuesByKeys(customer: Record<string, any>, keys: string[]): any[] {
    const lookup = new Map(
      Object.keys(customer || {}).map((key) => [key.toLowerCase(), key]),
    );
    return keys.map((key) => {
      const direct = customer[key];
      if (direct !== undefined && direct !== null && direct !== '') return direct;
      const actualKey = lookup.get(key.toLowerCase());
      return actualKey ? customer[actualKey] : undefined;
    });
  }

  private getAppointmentCustomer(app: any): any {
    return (
      app?.customer ||
      app?.Customer ||
      app?.appointment?.customer ||
      app?.appointment?.Customer ||
      null
    );
  }

  private getAppointmentRequiredEmployees(app: any): number {
    const customer = this.getAppointmentCustomer(app);
    const values = [
      app?.requiredEmployees,
      app?.nOperatori,
      app?.appointment?.requiredEmployees,
      app?.appointment?.nOperatori,
      customer?.nOperatori,
    ];

    for (const value of values) {
      const parsed = Number(String(value ?? '').replace(',', '.'));
      if (Number.isFinite(parsed) && parsed > 0) {
        return Math.max(1, Math.min(Math.round(parsed), 20));
      }
    }

    return 1;
  }

  private timeToMinutes(value: string | null | undefined): number {
    const match = /^(\d{1,2}):(\d{2})$/.exec(String(value || '').trim());
    if (!match) return 0;
    const hours = Math.max(0, Math.min(23, Number(match[1]) || 0));
    const minutes = Math.max(0, Math.min(59, Number(match[2]) || 0));
    return hours * 60 + minutes;
  }

  private minutesFromDate(value: Date | null): number | null {
    if (!value || isNaN(value.getTime())) return null;
    return value.getHours() * 60 + value.getMinutes();
  }

  private minutesToTime(value: number): string {
    const dayMinutes = ((Math.floor(value) % 1440) + 1440) % 1440;
    const hours = Math.floor(dayMinutes / 60);
    const minutes = dayMinutes % 60;
    return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
  }

  dropGeneral(event: CdkDragDrop<any[]>): void {
    if (event.previousIndex === event.currentIndex || this.isSaving) return;
    moveItemInArray(this.appointments, event.previousIndex, event.currentIndex);
    this.appointments.forEach((a, i) => (a.generalOrder = i));
    this.appointments = [...this.appointments];
    this.scheduleAutosave(this.appointments[0]);

    this.socketService.emitUpdate({
      type: 'reorderGeneral',
      date: this.formatDate(this.selectedDate),
      data: this.appointments.map((a, i) => ({ id: a.id, order: i })),
    });
  }

  dropForEmployee(event: CdkDragDrop<any[]>, empId: number) {
    if (event.previousIndex === event.currentIndex || this.isSaving) return;
    moveItemInArray(
      event.container.data,
      event.previousIndex,
      event.currentIndex,
    );

    event.container.data.forEach((job, i) => {
      if (typeof job.sortOrderByEmployee === 'string') {
        try {
          job.sortOrderByEmployee = JSON.parse(job.sortOrderByEmployee);
        } catch {
          job.sortOrderByEmployee = {};
        }
      }

      if (
        !job.sortOrderByEmployee ||
        typeof job.sortOrderByEmployee !== 'object'
      ) {
        job.sortOrderByEmployee = {};
      }

      job.sortOrderByEmployee[empId] = i;
    });

    this.employeeList = [...this.employeeList];
    this.scheduleAutosave(event.container.data[0]);

    this.socketService.emitUpdate({
      type: 'reorderEmployee',
      date: this.formatDate(this.selectedDate),
      data: {
        empId,
        jobs: event.container.data.map((j, i) => ({ id: j.id, order: i })),
      },
    });
  }

  onTitleChange(app: any, value: string) {
    app.title = value;
    if (
      app.isExtra &&
      app.selectedCustomerNumero &&
      value !== app.selectedCustomerLabel
    ) {
      this.clearExtraCustomerSelection(app);
    }
    if (app.isExtra) app.extraCustomerAutocompleteOpen = true;
    this.scheduleAutosave(app);

    this.socketService.emitUpdate({
      type: 'updateTitle',
      date: this.formatDate(this.selectedDate),
      data: { id: app.id, title: value },
    });
  }

  onExtraCustomerFocus(app: any): void {
    app.extraCustomerAutocompleteOpen = true;
  }

  onExtraCustomerBlur(app: any): void {
    setTimeout(() => {
      app.extraCustomerAutocompleteOpen = false;
    }, 120);
  }

  getFilteredExtraCustomers(app: any): ExtraShiftCustomerOption[] {
    if (!app?.isExtra || !app.extraCustomerAutocompleteOpen) return [];

    const currentTitle = String(app.title || '').trim();
    const query = this.normalizeExtraCustomerSearch(
      currentTitle === 'Nuovo lavoro extra' ? '' : currentTitle,
    );

    return this.extraCustomerOptions
      .filter((customer) => (
        !query || this.normalizeExtraCustomerSearch(this.extraCustomerLabel(customer)).includes(query)
      ))
      .slice(0, 12);
  }

  extraCustomerLabel(customer: ExtraShiftCustomerOption): string {
    return [this.globalService.customerNumber(customer), customer?.displayName]
      .map((value) => String(value || '').trim())
      .filter(Boolean)
      .join(' - ');
  }

  selectExtraCustomer(
    app: any,
    customer: ExtraShiftCustomerOption,
    event?: MouseEvent,
  ): void {
    event?.preventDefault();
    const label = this.extraCustomerLabel(customer);
    app.selectedCustomerNumero = customer.numeroCliente;
    app.selectedCustomerType = customer.tipoCliente;
    app.selectedCategoryKey = this.extraCategories().length===1 ? this.extraCategories()[0].key : '';
    app.selectedCustomerLabel = label;
    this.onTitleChange(app, label);
    app.extraCustomerAutocompleteOpen = false;
  }

  removeExtraCustomerSelection(app: any, event?: MouseEvent): void {
    event?.preventDefault();
    event?.stopPropagation();
    this.clearExtraCustomerSelection(app);
    this.scheduleAutosave(app);
  }

  extraCategories(){const cfg=this.globalService.getTenantAppointmentsConfig();return this.globalService.getAppointmentCategoryDetails().filter(c=>c.forShifts===true && (cfg?.categoriesWithCustomerLink||[]).includes(c.key));}
  workCategoryColor(app:any){const key=app.selectedCategoryKey||app.categories||app.appointment?.categories;return this.globalService.getAppointmentCategoryDetails().find(c=>c.key===key)?.color||'#245f86';}
  workCategoryLabel(app:any){const key=app.selectedCategoryKey||app.categories||app.appointment?.categories;return this.globalService.getAppointmentCategoryDetails().find(c=>c.key===key)?.label||key||'Categoria non indicata';}
  extraCategoryChanged(app:any){this.scheduleAutosave(app);}
  getExtraCustomerCategoryLabel(app: any): string {
    if(app?.selectedCategoryKey)return this.workCategoryLabel(app);
    const customerType = String(app?.selectedCustomerType || '').trim().toLowerCase();
    if (!customerType) return '';
    const category = this.globalService.getAppointmentCategoryDetails().find((item) => (
      item.forShifts === true &&
      String(item.customerType || '').trim().toLowerCase() === customerType
    ));
    return String(category?.label || category?.key || '').trim();
  }

  private clearExtraCustomerSelection(app: any): void {
    app.selectedCustomerNumero = null;
    app.selectedCustomerType = null;
    app.selectedCustomerLabel = null;
  }

  private normalizeExtraCustomerSearch(value: unknown): string {
    return String(value || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLocaleLowerCase('it-IT')
      .trim();
  }

  onDescriptionChange(app: any, value: string) {
    app.description = value;
    this.scheduleAutosave(app);

    this.socketService.emitUpdate({
      type: 'updateDescription',
      date: this.formatDate(this.selectedDate),
      data: { id: app.id, description: value },
    });
  }

  onTimeTextChange(app: any, value: string) {
    const d = this.parseHourInput(value);
    app.startDate = d;
    this.scheduleAutosave(app);

    this.socketService.emitUpdate({
      type: 'updateStartDate',
      date: this.formatDate(this.selectedDate),
      data: { id: app.id, startDate: d },
    });
  }

  onDurationChange(app: any, value: number) {
    app.duration = value;
    app.durationDisplay = this.formatDuration(value);
    this.scheduleAutosave(app);

    this.socketService.emitUpdate({
      type: 'updateDuration',
      date: this.formatDate(this.selectedDate),
      data: { id: app.id, duration: value },
    });
  }

  getCustomerAccessWarning(app: any): string {
    if (
      !this.globalService.hasTenantFeature('customerAccessRules') ||
      !app ||
      app.isExtra
    ) {
      return '';
    }

    const customer = this.getAppointmentCustomer(app);
    if (!customer) return '';

    const hasKeys = customer.key === true ||
      customer.key === 1 ||
      customer.key === '1' ||
      customer.key === 'true';
    if (hasKeys) return '';

    const accessDays = this.getAppointmentAccessDays(app, customer);
    const selectedDay = this.normalizeWeekdayName(
      this.selectedDate.toLocaleDateString('it-IT', { weekday: 'long' }),
    );
    if (accessDays.length && selectedDay && !accessDays.includes(selectedDay)) {
      return 'Il cliente risulta chiuso nel giorno selezionato.';
    }

    const start = app.startDate instanceof Date ? app.startDate : null;
    const startMinutes = this.minutesFromDate(start);
    if (startMinutes === null) return '';

    const accessStart = this.minutesFromDate(
      this.getCustomerRequestedStart(app, customer),
    );
    const accessEnd = this.minutesFromDate(
      this.getCustomerAccessEnd(app, customer),
    );
    const durationMinutes = Math.max(0, Number(app.duration) || 0);
    const calculatedEnd = startMinutes + durationMinutes;

    if (accessStart !== null && startMinutes < accessStart) {
      return `Orario non valido: il cliente apre alle ${this.minutesToTime(accessStart)}.`;
    }

    if (accessEnd !== null && calculatedEnd > accessEnd) {
      return `Il lavoro terminerebbe alle ${this.minutesToTime(calculatedEnd)}, dopo la chiusura del cliente alle ${this.minutesToTime(accessEnd)}.`;
    }

    return '';
  }

  openPostponePopup(app: any): void {
    const baseDate = app.startDate instanceof Date && !isNaN(app.startDate.getTime())
      ? new Date(app.startDate)
      : new Date(this.selectedDate);
    const nextDate = new Date(baseDate);
    nextDate.setDate(nextDate.getDate() + 1);

    this.postponeTarget = app;
    this.postponeForm = {
      date: this.formatDate(nextDate),
      time: this.getShiftTime(app) || '08:00',
      duration: Number(app.duration) > 0 ? Number(app.duration) : 60,
    };
    this.postponeError = '';
    this.postponePopupOpen = true;
  }

  closePostponePopup(): void {
    if (this.postponing) return;
    this.postponePopupOpen = false;
    this.postponeTarget = null;
    this.postponeError = '';
  }

  savePostponedAppointment(): void {
    const app = this.postponeTarget;
    if (!app) return;

    const startDate = this.combineLocalDateAndTime(
      this.postponeForm.date,
      this.postponeForm.time,
    );
    const duration = Math.max(15, Number(this.postponeForm.duration) || 60);

    if (!startDate) {
      this.postponeError = 'Inserisci una data e un orario validi.';
      return;
    }

    const currentStart = app.startDate instanceof Date && !isNaN(app.startDate.getTime())
      ? app.startDate
      : new Date(this.selectedDate);

    if (startDate.getTime() <= currentStart.getTime()) {
      this.postponeError = 'La nuova data deve essere successiva al lavoro originale.';
      return;
    }

    const endDate = new Date(startDate.getTime() + duration * 60000);
    const body = {
      title: app.title,
      startDate: startDate.toISOString(),
      endDate: endDate.toISOString(),
      recurrenceRule: '',
      shiftOrigin: {appointmentId: app.originalAppointmentId || app.id, date: this.formatDate(this.selectedDate)},
      dayLong: false,
      description: app.description || '',
      categories: app.categories,
      recurrenceException: null,
      inspectionAdminIds: [],
      inspectionReminderMinutes: null,
    };

    this.postponing = true;
    this.postponeError = '';

    this.http
      .post(this.globalService.url + 'appointments/add', body, {
        headers: this.globalService.headers,
        responseType: 'text',
      })
      .subscribe({
        next: () => {
          this.postponing = false;
          this.postponePopupOpen = false;
          this.postponeTarget = null;
          alert(`Lavoro posticipato al ${this.postponeForm.date} alle ${this.postponeForm.time}.`);
        },
        error: async (err) => {
          console.error('Errore posticipo appuntamento:', err);
          this.postponing = false;
          this.postponeError = this.parseServerError(err);
        },
      });
  }

  async finalSave(forceSave = false, confirmedCaptainsSnapshot = ''): Promise<void> {
    if (this.isSaving || this.confirmingCaptains) return;
    if(this.appointments.some(a=>a.isExtra&&a.selectedCustomerNumero&&!a.selectedCategoryKey)){this.saveStatus='Seleziona la categoria dei lavori extra collegati al cliente.';return;}
    if (this.pendingDeletion) { this.saveStatus = 'Attendo la conferma della rimozione del turno. Le modifiche sono conservate.'; return; }
    if (!this.shiftVersion) {
      this.shiftConflict = true;
      this.saveStatus = 'Manca la versione della giornata. La bozza è conservata: carica i turni attuali prima di salvare.';
      return;
    }
    if (!this.appointments.length) { this.saveStatus = 'Nessun lavoro da salvare'; return; }
    const missingLeader = this.appointments.find((app) => (
      !!app?.customerAssetIntervention &&
      !(this.assignedCapisquadra[app.id] || []).some((id) => (this.assignedShifts[app.id] || []).includes(id))
    ));
    if (missingLeader) {
      alert(`Per "${missingLeader.title || 'Intervento presidi'}" assegna almeno un dipendente e indicalo come caposquadra.`);
      return;
    }

    this.shiftDraft?.flush();

    const dateStr = this.formatDate(this.selectedDate);

    const payload = this.appointments.map((app) => {
      let start: string | null = null;

      if (app.startDate instanceof Date && !isNaN(app.startDate.getTime())) {
        start = this.toSqlDateTime(app.startDate);
      }

      return {
        clientId: String(app.id),
        shiftId: app.shiftId || null,
        appointmentId: app.isExtra ? null : app.originalAppointmentId || app.id,
        categoryKey: app.isExtra ? app.selectedCategoryKey || null : null,
        customerNumero: app.isExtra ? app.selectedCustomerNumero || null : null,
        data: dateStr,
        employeeIds: this.assignedShifts[app.id] || [],
        employeeDurations: this.getAssignedEmployeeDurations(app),
        capisquadra: this.assignedCapisquadra[app.id] || [],
        capisquadraNotesMap: this.assignedCapisquadraNotes[app.id] || {},
        employeeDocumentBlocks: app.employeeDocumentBlocks,
        title: app.title,
        description: app.description,
        startDate: start,
        duration: app.duration ?? 60,
        requiredEmployees: this.getAppointmentRequiredEmployees(app),
        requiredCoverageMinutes: this.getRequiredCoverageMinutes(app),
        sortOrderByEmployee: app.sortOrderByEmployee || {},
        vehicleIds: this.assignedVehicles[app.id] || [],
        equipmentKeys: this.normalizeEquipmentAssignments(this.assignedEquipment[app.id] || []),
      };
    });

    const confirmationSnapshot = JSON.stringify(this.shiftSnapshot());
    const multipleCaptains = payload.flatMap((item) => {
      const assigned = new Set(item.employeeIds.map(Number));
      const captains = [...new Set(item.capisquadra.map(Number))].filter(id => assigned.has(id));
      if (captains.length < 2) return [];
      const names = captains.map(id => {
        const employee = this.employeeList.find(employee => Number(employee.id) === id);
        return [employee?.nome, employee?.cognome].filter(Boolean).join(' ').trim() || `Dipendente #${id}`;
      });
      const time = item.startDate?.slice(11, 16);
      return [`${item.title || 'Lavoro senza titolo'}${time ? ' · ' + time : ''}\nCapisquadra: ${names.join(', ')}`];
    });
    if (multipleCaptains.length && confirmedCaptainsSnapshot !== confirmationSnapshot) {
      this.confirmingCaptains = true;
      let proceed = false;
      try {
        proceed = await this.appDialog.confirm(
          `Hai selezionato più capisquadra per questi lavori del ${dateStr.split('-').reverse().join('/')}:

${multipleCaptains.join('\n\n')}

Vuoi procedere con il salvataggio dei turni?`,
          'Più capisquadra selezionati',
          { confirmLabel: 'Procedi e salva', cancelLabel: 'Torna ai turni' },
        );
      } finally { this.confirmingCaptains = false; }
      if (!proceed) { this.saveStatus = 'Salvataggio annullato. Le modifiche restano da salvare.'; return; }
      if (this.formatDate(this.selectedDate) !== dateStr || JSON.stringify(this.shiftSnapshot()) !== confirmationSnapshot) {
        this.saveStatus = 'I turni sono cambiati durante la conferma. Controllali e premi di nuovo Salva.';
        return;
      }
    }

    this.pendingSave = undefined;
    this.isSaving = true;
    this.saveStatus = 'Salvataggio in corso…';
    const submittedDraft = this.shiftDraft;
    let submittedSnapshot = JSON.stringify(this.shiftSnapshot());
    try { await this.offline.retireShiftAutosaves(payload); }
    catch (error) { this.isSaving = false; this.saveStatus = this.parseServerError(error); return; }
    finally {
      // Keep each confirmed identity even if a later legacy row stops submission.
      const submittedState = JSON.parse(submittedSnapshot);
      for (const item of payload) {
        if (!item.shiftId) continue;
        const app = this.appointments.find(app => String(app.id) === item.clientId);
        const captured = submittedState.appointments.find((app: any) => String(app.id) === item.clientId);
        if (app) app.shiftId = item.shiftId;
        if (captured) captured.shiftId = item.shiftId;
      }
      submittedSnapshot = JSON.stringify(submittedState);
      this.shiftDraft?.flush();
    }
    this.http
      .post(
        this.globalService.url + 'shifts/saveMultiple',
        { shifts: payload, forceSave },
        { headers: { 'X-Skip-Global-Error-Popup': 'true', ...(this.shiftVersion ? { 'If-Match': this.shiftVersion } : {}) }, context: new HttpContext().set(OFFLINE_SAVE_GROUP, `shift-day:${dateStr}`) },
      )
      .subscribe({
        next: async (response: any) => {
          const completed = await this.completeShiftSave(dateStr, submittedSnapshot, submittedDraft, response);
          this.isSaving = false;
          if (completed) {
            alert('Turni salvati');
          }
        },
        error: async (err) => {
          this.isSaving = false;
          if (err?.error?.code === 'OFFLINE_PENDING') {
            this.saveStatus = err.error.error;
            this.pendingSave = { id: err.error.operationId, date: dateStr, snapshot: submittedSnapshot, draft: submittedDraft };
            this.acceptQueuedConfirmation();
            return;
          }
          this.saveStatus = this.parseServerError(err);
          this.shiftConflict = ['SHIFT_VERSION_CONFLICT', 'SHIFT_VERSION_REQUIRED'].includes(err?.error?.code);
          if (this.shiftConflict) return;
          if (err?.status === 409 && Array.isArray(err?.error?.validationIssues) && err.error.validationIssues.length) {
            const issues = err?.error?.validationIssues || [];
            const message = this.formatShiftValidationIssues(issues);
            const proceed = await this.appDialog.confirm(
              `${message}\n\nVuoi salvare comunque i turni con queste incongruenze?`,
              'Incongruenze nei turni',
              { confirmLabel: 'Salva comunque' },
            );
            if (proceed) {
              this.finalSave(true, confirmationSnapshot);
            }
            return;
          }
          alert(this.parseServerError(err));
        },
      });
  }

  private async acceptQueuedConfirmation(): Promise<void> {
    const pending = this.pendingSave;
    if (!pending || this.isSaving) return;
    const row = this.offline.operations.value.find(item => item.id === pending.id);
    if (row?.state === 'rejected') {
      this.saveStatus = row.error || 'Turni non salvati: la bozza è conservata.';
      this.shiftConflict = ['SHIFT_VERSION_CONFLICT', 'SHIFT_VERSION_REQUIRED'].includes(row.response?.body?.code);
      this.pendingSave = undefined;
      return;
    }
    if (row?.state !== 'done') return;
    this.pendingSave = undefined;
    if (await this.completeShiftSave(pending.date, pending.snapshot, pending.draft, row.response?.body)) {
      void this.offline.acknowledge(row);
    }
  }

  private async completeShiftSave(date: string, snapshot: string, draft: DraftHandle | undefined, response: any): Promise<boolean> {
    if (this.formatDate(this.selectedDate) !== date) return false;
    // Compare before applying server IDs: receiving an extra-job ID is not an edit.
    const changed = JSON.stringify(this.shiftSnapshot()) !== snapshot;
    if (response?.version) this.shiftVersion = response.version;
    this.shiftConflict = false;
    for (const saved of response?.savedShifts || []) {
      const app = this.appointments.find(item => String(item.id) === saved.clientId);
      if (app && saved.shiftId) app.shiftId = saved.shiftId;
    }
    let confirmed: any;
    try { confirmed = JSON.parse(snapshot); } catch { confirmed = null; }
    if (Array.isArray(confirmed?.appointments)) {
      for (const saved of response?.savedShifts || []) {
        const app = confirmed.appointments.find((item: any) => String(item.id) === saved.clientId);
        if (app && saved.shiftId) app.shiftId = saved.shiftId;
      }
      this.savedShiftSignature = this.shiftStateSignature(confirmed);
    } else this.savedShiftSignature = '';
    if (changed) {
      this.shiftDraft?.flush();
      this.saveStatus = 'Turni salvati online. Le nuove modifiche sono da salvare.';
      return false;
    }
    this.saveStatus = 'Turni salvati';
    try { await draft?.clear(); }
    catch {
      this.saveStatus = 'Turni salvati online. La copia locale è ancora conservata sul dispositivo.';
      return false;
    }
    if (this.formatDate(this.selectedDate) !== date) return false;
    this.socketService.emitUpdate({ type: 'reload', date });
    this.router.navigate(['/homeAdmin/shifts'], { queryParams: { date } });
    return true;
  }

  async loadCurrentShiftPlan(): Promise<void> {
    if (this.isSaving) return;
    const day = this.formatDate(this.selectedDate);
    try {
      const current = await firstValueFrom(this.http.get<any[]>(this.globalService.url + `shifts/byDate/${day}`, { observe: 'response' }));
      if (current.headers.has('X-MV-Offline-Cache') || !current.headers.has('X-MV-Shift-Version')) {
        this.saveStatus = 'Serve la connessione al server per caricare i turni aggiornati. La bozza è conservata.';
        return;
      }
      // Retain a separate recovery draft before leaving the conflicted editor.
      const recoveryPage = `${location.pathname + location.search}|shift-conflict:${day}`;
      const snapshot = this.shiftSnapshot();
      await this.offline.saveDraft(snapshot, recoveryPage);
      const retained = await this.offline.loadDraft(recoveryPage);
      if (JSON.stringify(retained) !== JSON.stringify(snapshot)) throw new Error('Recovery storage unavailable');
      this.hasConflictDraft = true;
      await this.shiftDraft?.clear();
      this.shiftConflict = false;
      this.loadAppointments();
    } catch { this.saveStatus = 'Impossibile caricare i turni aggiornati. La bozza è conservata.'; }
  }

  async exportConflictDraft(): Promise<void> {
    const day = this.formatDate(this.selectedDate);
    const snapshot = await this.offline.loadDraft(`${location.pathname + location.search}|shift-conflict:${day}`);
    if (!snapshot) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify({ day, draft: snapshot }, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a'); link.href = url; link.download = `bozza-turni-${day}.json`; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  private formatShiftValidationIssues(issues: any[]): string {
    if (!Array.isArray(issues) || !issues.length) {
      return 'Sono state trovate incongruenze nei turni.';
    }

    const lines = issues
      .slice(0, 12)
      .map((issue, index) => `${index + 1}. ${issue?.message || 'Incongruenza turno'}`);
    if (issues.length > 12) {
      lines.push(`... altre ${issues.length - 12} incongruenze`);
    }

    return `Sono state trovate incongruenze nei turni:\n\n${lines.join('\n')}`;
  }

  loadVehiclesCache() {
    this.http.get<any[]>(this.globalService.url + 'vehicles/getAll').subscribe({
      next: (res) => (this.vehiclesCache = res || []),
      error: () => (this.vehiclesCache = []),
    });
  }

  loadEquipmentTargetsCache() {
    this.http.get<any[]>(this.globalService.url + 'admin/deadlines/equipment/targets').subscribe({
      next: (res) => (this.equipmentTargetsCache = res || []),
      error: () => (this.equipmentTargetsCache = []),
    });
  }

  loadExtraCustomerOptions(): void {
    this.extraCustomerOptionsLoading = true;
    this.http
      .get<ExtraShiftCustomerOption[]>(this.globalService.url + 'shifts/customer-options')
      .subscribe({
        next: (customers) => {
          this.extraCustomerOptions = Array.isArray(customers) ? customers : [];
          this.extraCustomerOptionsLoading = false;
        },
        error: (err) => {
          console.error('Errore caricamento clienti per lavoro extra:', err);
          this.extraCustomerOptions = [];
          this.extraCustomerOptionsLoading = false;
        },
      });
  }

  formatDate(date: Date): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  private parseLocalDate(value: string): Date {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    if (!match) return new Date(value);

    const [, year, month, day] = match;
    return new Date(Number(year), Number(month) - 1, Number(day));
  }

  private getShiftEmployeeLink(emp: any): any {
    return (
      emp?.ShiftEmployees ||
      emp?.shiftEmployees ||
      emp?.ShiftEmployee ||
      emp?.shiftEmployee ||
      {}
    );
  }

  parseHourInput(value: string): Date | null {
    if (!value) return null;

    const clean = value.replace(/\D/g, '');
    const d = new Date(this.selectedDate);

    if (clean.length === 4) {
      d.setHours(+clean.slice(0, 2), +clean.slice(2, 4), 0, 0);
      return d;
    }

    if (clean.length === 2) {
      d.setHours(+clean, 0, 0, 0);
      return d;
    }

    if (value.includes(':')) {
      const [h, m] = value.split(':').map(Number);
      d.setHours(h, m, 0, 0);
      return d;
    }

    return null;
  }

  private combineLocalDateAndTime(dateValue: string, timeValue: string): Date | null {
    const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateValue || '');
    const timeMatch = /^(\d{1,2}):(\d{2})$/.exec(timeValue || '');
    if (!dateMatch || !timeMatch) return null;

    const [, year, month, day] = dateMatch;
    const [, hour, minute] = timeMatch;
    const h = Number(hour);
    const m = Number(minute);
    if (h < 0 || h > 23 || m < 0 || m > 59) return null;

    return new Date(Number(year), Number(month) - 1, Number(day), h, m, 0, 0);
  }

  toSqlDateTime(date: Date): string {
    const yyyy = date.getFullYear();
    const mm = String(date.getMonth() + 1).padStart(2, '0');
    const dd = String(date.getDate()).padStart(2, '0');
    const hh = String(date.getHours()).padStart(2, '0');
    const mi = String(date.getMinutes()).padStart(2, '0');
    const ss = String(date.getSeconds()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd} ${hh}:${mi}:${ss}`;
  }

  isComplete(app: any): boolean {
    const assigned = this.assignedShifts[app.id] || [];
    if (!assigned.length) return false;

    const requiredMinutes = this.getRequiredCoverageMinutes(app);
    if (requiredMinutes <= 0) return true;

    return this.getCoveredMinutes(app) >= requiredMinutes;
  }

  getCoverageWarning(app: any): string {
    if (this.isComplete(app)) return '';

    const requiredMinutes = this.getRequiredCoverageMinutes(app);
    const coveredMinutes = this.getCoveredMinutes(app);
    if (coveredMinutes <= 0) {
      return `Lavoro non coperto: servono ${this.formatDuration(requiredMinutes)}.`;
    }

    return `Lavoro coperto solo per ${this.formatDuration(coveredMinutes)} su ${this.formatDuration(requiredMinutes)} richieste.`;
  }

  private getRequiredCoverageMinutes(app: any): number {
    const configuredTotal = this.getConfiguredTotalWorkMinutes(
      app,
      this.getAppointmentCustomer(app),
    );
    if (configuredTotal > 0) return configuredTotal;

    const duration = Math.max(0, Number(app?.duration) || 0);
    return duration * this.getAppointmentRequiredEmployees(app);
  }

  private getCoveredMinutes(app: any): number {
    return (this.assignedShifts[app.id] || []).reduce(
      (total, employeeId) => total + Math.min(Math.max(0, Number(app?.duration) || 0), this.getAssignedEmployeeMinutes(app, employeeId)),
      0,
    );
  }

  private getAssignedEmployeeMinutes(app: any, employeeId: number): number {
    return this.getAssignedEmployeeDurationOverride(app, employeeId) ?? Math.max(0, Number(app?.duration) || 0);
  }

  private getAssignedEmployeeDurationOverride(app: any, employeeId: number): number | null {
    const stamped = this.assignedEmployeeStampingDurations[app.id]?.[employeeId];
    if (stamped != null) return stamped;
    // An older backend/cached response has no provenance. Let the server
    // classify it; a frontend deployment alone must never erase attendance.
    const unclassified = this.assignedEmployeeUnclassifiedDurations[app.id]?.[employeeId];
    if (unclassified != null) return unclassified;
    // The job selector defines the planned duration for every assignment.
    // Legacy numeric defaults, including shorter ones, are not individual
    // attendance corrections. Never infer their provenance from their size.
    return null;
  }

  private getAssignedEmployeeDurations(app: any): { [employeeId: number]: number | null } {
    return Object.fromEntries(
      (this.assignedShifts[app.id] || []).map((employeeId) => {
        // A null override follows the job duration. Persisting the current
        // default as a number would freeze it on the next edit of the job.
        return [employeeId, this.getAssignedEmployeeDurationOverride(app, employeeId)];
      }),
    );
  }

  private loadAssignedEmployeeDurations(appId: string, employees: any[]): void {
    const durations: { [employeeId: number]: number } = {};
    const stampedDurations: { [employeeId: number]: number } = {};
    const unclassifiedDurations: { [employeeId: number]: number } = {};
    for (const employee of employees || []) {
      const link = this.getShiftEmployeeLink(employee);
      const override = link?.durationOverride;
      // Only attendance provenance can distinguish an actual correction from
      // a default frozen by an earlier planning save.
      if (override !== null && override !== undefined && Number.isFinite(Number(override))) {
        if (link?.durationOverrideFromStamping === true) stampedDurations[Number(employee.id)] = Math.max(0, Number(override));
        if (typeof link?.durationOverrideFromStamping !== 'boolean') unclassifiedDurations[Number(employee.id)] = Math.max(0, Number(override));
        if (link?.durationOverrideFromStamping === false) continue;
        durations[Number(employee.id)] = Math.max(0, Number(override));
      }
    }
    this.assignedEmployeeDurations[appId] = durations;
    this.assignedEmployeeStampingDurations[appId] = stampedDurations;
    this.assignedEmployeeUnclassifiedDurations[appId] = unclassifiedDurations;
  }

  goBack(): void {
    this.router.navigate(['/homeAdmin/shifts'], { queryParams: { date: this.formatDate(this.selectedDate) } });
  }

  showPreviousWeekShifts(): void {
    const prevDate = new Date(this.selectedDate);
    prevDate.setDate(prevDate.getDate() - 7);
    const dateStr = this.formatDate(prevDate);

    this.http
      .get<any[]>(this.globalService.url + `shifts/byDate/${dateStr}`)
      .subscribe((data) => {
        const mappa: { [cliente: string]: string[] } = {};

        for (const s of data) {
          const title = s.appointment?.title || s.title || '---';
          const fullNames =
            s.employees?.map((e: any) => `${e.nome} ${e.cognome}`) || [];

          if (!mappa[title]) mappa[title] = [];
          mappa[title].push(...fullNames);
        }

        this.previousWeekShiftList = Object.entries(mappa).map(
          ([cliente, dipendenti]) => ({ cliente, dipendenti }),
        );
      });
  }

  loadAppointments(): void {
    if (this.isSaving) return;
    this.shiftDraft?.stop();
    this.shiftDraft = undefined;
    this.saveStatus = '';
    this.shiftVersion = '';
    this.savedShiftSignature = '';
    this.calendarAppointments = [];
    this.loading = true;
    const dateStr = this.formatDate(this.selectedDate);
    const requestId = ++this.appointmentsRequest;

    this.appointments = [];
    this.resetShiftAssignments();

    this.http
      .post<any[]>(this.globalService.url + 'appointments/byDate', {
        date: dateStr,
      })
      .subscribe({
        next: (data) => {
          if (requestId !== this.appointmentsRequest || dateStr !== this.formatDate(this.selectedDate)) return;
          let counter = 100000;

          this.appointments = (Array.isArray(data) ? data : [])
            .map((a) =>
              a.isRecurringInstance
                ? {
                    ...a,
                    id: counter++,
                    originalAppointmentId: a.id,
                    description: a.description || '',
                  }
                : { ...a },
            )
            .filter((a) => this.shouldIncludeAppointment(a))
            .map((a) => {
              if (a.startDate && a.startDate !== 'null' && a.startDate !== '') {
                a.startDate = new Date(a.startDate);
              } else {
                a.startDate = null;
              }

              if (a.endDate && a.endDate !== 'null' && a.endDate !== '') {
                a.endDate = new Date(a.endDate);

                if (a.startDate && a.endDate) {
                  const diffMinutes = Math.floor(
                    (a.endDate.getTime() - a.startDate.getTime()) / 60000,
                  );
                  a.duration = diffMinutes > 0 ? diffMinutes : 0;
                }
              }

              if (typeof a.duration !== 'number') {
                a.duration = 0;
              }

              a.durationDisplay = this.formatDuration(a.duration);

              if (typeof a.sortOrderByEmployee === 'string') {
                try {
                  a.sortOrderByEmployee = JSON.parse(a.sortOrderByEmployee);
                } catch {
                  a.sortOrderByEmployee = {};
                }
              }

              if (
                !a.sortOrderByEmployee ||
                typeof a.sortOrderByEmployee !== 'object'
              ) {
                a.sortOrderByEmployee = {};
              }

              return a;
            });

          this.sortAppointments();
          this.calendarAppointments = this.appointments.map(app => ({ ...app, sortOrderByEmployee: { ...app.sortOrderByEmployee } }));
          this.loading = false;
          this.loadExistingShifts();
        },
        error: (err) => {
          if (requestId !== this.appointmentsRequest || dateStr !== this.formatDate(this.selectedDate)) return;
          console.error('Errore caricamento appuntamenti:', err);
          this.loading = false;
          alert('Errore nel caricamento degli appuntamenti.');
        },
      });
  }

  loadExistingShifts(): void {
    const dateStr = this.formatDate(this.selectedDate), requestId = this.appointmentsRequest;

    this.http
      .get<any[]>(this.globalService.url + `shifts/byDate/${dateStr}`, { observe: 'response' })
      .subscribe((response) => {
        const existing = response.body || [];
        if (requestId !== this.appointmentsRequest || dateStr !== this.formatDate(this.selectedDate)) return;
        this.shiftVersion = response.headers.get('X-MV-Shift-Version') || '';
        this.applyExistingShifts(existing);
        this.sortAppointments();
        this.savedShiftSignature = this.shiftStateSignature();
        void this.protectShiftDraft();
      });
  }

  private applyExistingShifts(existing: any[]): void {
        for (const s of existing) {
          if (!s.appointmentId) {
            const extraId = `extra-${s.id}`;

            if (
              !this.appointments.some((a) => a.isExtra && a.shiftId === s.id)
            ) {
              let sortMap = s.sortOrderByEmployee;

              if (typeof sortMap === 'string') {
                try {
                  sortMap = JSON.parse(sortMap);
                } catch {
                  sortMap = {};
                }
              }

              if (!sortMap || typeof sortMap !== 'object') {
                sortMap = {};
              }

              this.appointments.push({
                id: extraId,
                shiftId: s.id,
                employeeDocumentBlocks: s.employeeDocumentBlocks,
                appointmentId: null,
                isExtra: true,
                title: s.title,
                description: s.description,
                startDate:
                  s.startDate && s.startDate !== 'null' && s.startDate !== ''
                    ? new Date(s.startDate)
                    : null,
                duration: s.duration ?? 60,
                durationDisplay: this.formatDuration(s.duration ?? 60),
                requiredEmployees: 0,
                sortOrderByEmployee: sortMap,
              });
            }

            this.assignedShifts[extraId] = (s.employees || []).map(
              (e: any) => e.id,
            );
            this.loadAssignedEmployeeDurations(extraId, s.employees || []);

            // Carica caposquadra e note
            this.assignedCapisquadra[extraId] = (s.employees || [])
              .filter((e: any) => this.getShiftEmployeeLink(e)?.isCaposquadra)
              .map((e: any) => e.id);
            this.assignedCapisquadraNotes[extraId] = {};
            (s.employees || []).forEach((e: any) => {
              const link = this.getShiftEmployeeLink(e);
              if (link?.caposquadraNote) {
                this.assignedCapisquadraNotes[extraId][e.id] = link.caposquadraNote;
              }
            });

            this.assignedVehicles[extraId] = Array.isArray(s.vehicleIds) ? s.vehicleIds : (s.vehicleId != null ? [s.vehicleId] : []);
            this.assignedEquipment[extraId] = this.normalizeEquipmentAssignments(s.equipmentAssignments || s.equipmentKeys);
          } else {
            const app = this.appointments.find(
              (a) =>
                a.id === s.appointmentId ||
                a.originalAppointmentId === s.appointmentId,
            );

            if (!app) {
              const newId = `existing-${s.appointmentId}`;

              if (!this.appointments.some((a) => a.id === newId)) {
                let sortMap = s.sortOrderByEmployee;

                if (typeof sortMap === 'string') {
                  try {
                    sortMap = JSON.parse(sortMap);
                  } catch {
                    sortMap = {};
                  }
                }

                if (!sortMap || typeof sortMap !== 'object') sortMap = {};

                const title = s.appointment?.title || s.title || '';
                // La descrizione del turno è una personalizzazione giornaliera:
                // deve prevalere su quella dell'appuntamento anche se è vuota.
                const description =
                  s.description ?? s.appointment?.description ?? '';
                const customer =
                  s.appointment?.customer ||
                  s.appointment?.Customer ||
                  null;

                this.appointments.push({
                  id: newId,
                  shiftId: s.id,
                  employeeDocumentBlocks: s.employeeDocumentBlocks,
                  originalAppointmentId: s.appointmentId,
                  appointmentId: s.appointmentId,
                  isExtra: false,
                  title,
                  description,
                  numeroCliente: s.appointment?.numeroCliente || null,
                  customer,
                  categories: s.appointment?.categories || '',
                  startDate:
                    s.startDate && s.startDate !== 'null' && s.startDate !== ''
                      ? new Date(s.startDate)
                      : null,
                  duration: typeof s.duration === 'number' ? s.duration : 60,
                  durationDisplay: this.formatDuration(
                    typeof s.duration === 'number' ? s.duration : 60,
                  ),
                  requiredEmployees:
                    s.appointment?.requiredEmployees ??
                    s.requiredEmployees ??
                    0,
                  sortOrderByEmployee: sortMap,
                });
              }

              this.assignedShifts[newId] = (s.employees || []).map(
                (e: any) => e.id,
              );
              this.loadAssignedEmployeeDurations(newId, s.employees || []);

              // Carica caposquadra e note
              this.assignedCapisquadra[newId] = (s.employees || [])
                .filter((e: any) => this.getShiftEmployeeLink(e)?.isCaposquadra)
                .map((e: any) => e.id);
              this.assignedCapisquadraNotes[newId] = {};
              (s.employees || []).forEach((e: any) => {
                const link = this.getShiftEmployeeLink(e);
                if (link?.caposquadraNote) {
                  this.assignedCapisquadraNotes[newId][e.id] = link.caposquadraNote;
                }
              });

              this.assignedVehicles[newId] = Array.isArray(s.vehicleIds) ? s.vehicleIds : (s.vehicleId != null ? [s.vehicleId] : []);
              this.assignedEquipment[newId] = this.normalizeEquipmentAssignments(s.equipmentAssignments || s.equipmentKeys);
              continue;
            }

            app.shiftId = s.id;
            app.employeeDocumentBlocks = s.employeeDocumentBlocks;
            app.customer =
              app.customer ||
              s.appointment?.customer ||
              s.appointment?.Customer ||
              null;

            if ('startDate' in s) {
              app.startDate =
                s.startDate && s.startDate !== 'null' && s.startDate !== ''
                  ? new Date(s.startDate)
                  : null;
            }

            if (typeof s.duration === 'number') {
              app.duration = s.duration;
              app.durationDisplay = this.formatDuration(s.duration);
            }

            if (s.description !== undefined) {
              app.description = s.description ?? '';
            }

            if (typeof s.sortOrderByEmployee === 'string') {
              try {
                s.sortOrderByEmployee = JSON.parse(s.sortOrderByEmployee);
              } catch {
                s.sortOrderByEmployee = {};
              }
            }

            if (!s.sortOrderByEmployee) s.sortOrderByEmployee = {};
            app.sortOrderByEmployee = s.sortOrderByEmployee || {};
            this.assignedShifts[app.id] = (s.employees || []).map(
              (e: any) => e.id,
            );
              this.loadAssignedEmployeeDurations(app.id, s.employees || []);

            // Carica caposquadra e note
            this.assignedCapisquadra[app.id] = (s.employees || [])
              .filter((e: any) => this.getShiftEmployeeLink(e)?.isCaposquadra)
              .map((e: any) => e.id);
            this.assignedCapisquadraNotes[app.id] = {};
            (s.employees || []).forEach((e: any) => {
              const link = this.getShiftEmployeeLink(e);
              if (link?.caposquadraNote) {
                this.assignedCapisquadraNotes[app.id][e.id] = link.caposquadraNote;
              }
            });

            this.assignedVehicles[app.id] = Array.isArray(s.vehicleIds) ? s.vehicleIds : (s.vehicleId != null ? [s.vehicleId] : []);
            this.assignedEquipment[app.id] = this.normalizeEquipmentAssignments(s.equipmentAssignments || s.equipmentKeys);
          }
        }

  }

  openVehicleDialog(app: any): void {
    if (!this.vehiclesCache || this.vehiclesCache.length === 0) {
      this.loadVehiclesCache();
      alert(
        'Nessun mezzo trovato. Se li hai appena creati, riprova tra 1 secondo.',
      );
      return;
    }

    const dialogRef = this.dialog.open(VehicleAssignDialogComponent, {
      width: '520px',
      data: {
        assignedVehicleIds: this.assignedVehicles[app.id] || [],
        vehicles: this.vehiclesCache || [],
      },
      panelClass: 'glass-dialog',
    });

    dialogRef.afterClosed().subscribe((result) => {
      if (result) {
        this.assignedVehicles[app.id] = result.vehicleIds || [];
        this.scheduleAutosave(app);
      }
    });
  }

  getVehicleLabel(appId: string): string {
    const ids = this.assignedVehicles[appId] || [];
    if (!ids.length) return '';
    return ids
      .map((id: number) => {
        const v = (this.vehiclesCache || []).find((x: any) => x.id === id);
        return v ? (v.plate ? `${v.name} (${v.plate})` : v.name) : '';
      })
      .filter(Boolean)
      .join(', ');
  }

  openEquipmentDialog(app: any): void {
    if (!this.equipmentTargetsCache || this.equipmentTargetsCache.length === 0) {
      this.loadEquipmentTargetsCache();
      alert(
        'Nessuna attrezzatura trovata. Aggiungila da Gestione attrezzature.',
      );
      return;
    }

    const dialogRef = this.dialog.open(EquipmentAssignDialogComponent, {
      width: '520px',
      data: {
        assignedEquipmentAssignments: this.assignedEquipment[app.id] || [],
        equipment: this.equipmentTargetsCache || [],
      },
      panelClass: 'glass-dialog',
    });

    dialogRef.afterClosed().subscribe((result) => {
      if (result) {
        this.assignedEquipment[app.id] = this.normalizeEquipmentAssignments(
          result.equipmentAssignments || result.equipmentKeys,
        );
        this.scheduleAutosave(app);
      }
    });
  }

  getEquipmentLabel(appId: string): string {
    const assignments = this.normalizeEquipmentAssignments(this.assignedEquipment[appId] || []);
    if (!assignments.length) return '';
    return assignments
      .map((assignment) => {
        const item = (this.equipmentTargetsCache || []).find((x: any) => x.targetKey === assignment.targetKey);
        const label = item ? (item.targetLabel || item.targetKey) : assignment.targetKey;
        return assignment.quantity > 1 ? `${label} x ${assignment.quantity}` : label;
      })
      .filter(Boolean)
      .join(', ');
  }

  openAssignmentDialog(app: any): void {
    const startDate = app?.startDate instanceof Date && !isNaN(app.startDate.getTime())
      ? app.startDate
      : null;
    const duration = Math.max(0, Number(app?.duration) || 0);
    const endDate = startDate
      ? new Date(startDate.getTime() + duration * 60000)
      : app?.endDate;

    const dialogRef = this.dialog.open(AssignDialogComponent, {
      width: '700px',
      maxHeight: '90vh',
      data: {
        ...app,
        endDate,
        assigned: this.assignedShifts[app.id] || [],
        capisquadra: this.assignedCapisquadra[app.id] || [],
        capisquadraNotes: this.assignedCapisquadraNotes[app.id] || {},
        busyDetails: this.getBusyDetails(app),
        requiredEmployees: app.requiredEmployees,
        selectedDate: this.formatDate(this.selectedDate),
        numeroCliente: app.numeroCliente || app.appointment?.numeroCliente || app.selectedCustomerNumero || null,
      },
    });

    dialogRef.afterClosed().subscribe((result) => {
      if (result) {
        this.assignedShifts[app.id] = result.employees || result;
        const selected = new Set(this.assignedShifts[app.id].map((id: any) => Number(id)));
        const currentDurations = this.assignedEmployeeDurations[app.id] || {};
        this.assignedEmployeeDurations[app.id] = Object.fromEntries(
          Object.entries(currentDurations).filter(([employeeId]) => selected.has(Number(employeeId))),
        );
        this.assignedCapisquadra[app.id] = result.capisquadra || [];
        this.assignedCapisquadraNotes[app.id] = result.capisquadraNotesMap || {};
        app.employeeDocumentBlocks = result.employeeDocumentBlocks;
        this.scheduleAutosave(app, true);

        this.socketService.emitUpdate({
          type: 'assignEmployees',
          date: this.formatDate(this.selectedDate),
          data: { id: app.id, employees: this.assignedShifts[app.id] },
        });

        if (result.forceConfirmed) {
          app.forceConfirmed = true;
        }
      }
    });
  }

  getEmployeeTotalDuration(empId: number): string {
    return this.formatDuration(this.getEmployeeTotalMinutes(empId));
  }

  getEmployeeTotalMinutes(empId: number): number {
    const jobs = this.getEmployeeShifts(empId);
    return jobs.reduce(
      (sum, job) => sum + (job.duration || 0),
      0,
    );
  }

  getEmployeeDailyCapacityDuration(employee: any): string {
    return this.formatDuration(this.getEmployeeDailyCapacityMinutes(employee));
  }

  isEmployeeOverDailyCapacity(employee: any): boolean {
    return this.getEmployeeTotalMinutes(Number(employee?.id)) > this.getEmployeeDailyCapacityMinutes(employee);
  }

  getEmployeeShifts(empId: number): any[] {
    const jobs = this.appointments.filter((app) =>
      (this.assignedShifts[app.id] || []).includes(empId),
    );

    return jobs.sort((a, b) => {
      const sa = a.sortOrderByEmployee?.[empId];
      const sb = b.sortOrderByEmployee?.[empId];

      if (sa != null && sb != null) return sa - sb;
      if (sa != null) return -1;
      if (sb != null) return 1;

      if (a.startDate && b.startDate)
        return a.startDate.getTime() - b.startDate.getTime();
      if (a.startDate && !b.startDate) return -1;
      if (!a.startDate && b.startDate) return 1;
      return 0;
    });
  }

  getShiftTime(app: any): string {
    if (!app.startDate) return '';
    const d = new Date(app.startDate);
    if (isNaN(d.getTime())) return '';
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `${hh}:${mm}`;
  }

  private sortAppointments(): void {
    const baseDate = new Date(this.selectedDate);

    const normalize = (val: any): Date | null => {
      if (val instanceof Date) return val;

      if (typeof val === 'string') {
        if (/^\d{1,2}:\d{2}$/.test(val)) {
          const [h, m] = val.split(':').map(Number);
          const d = new Date(baseDate);
          d.setHours(h, m, 0, 0);
          return d;
        }

        const d = new Date(
          val.includes(' ') && !val.includes('T') ? val.replace(' ', 'T') : val,
        );
        return isNaN(d.getTime()) ? null : d;
      }

      if (typeof val === 'number') return new Date(val);
      return null;
    };

    for (const a of this.appointments) {
      a.startDate =
        a.startDate != null ? (normalize(a.startDate) ?? null) : null;

      if (typeof a.duration !== 'number') a.duration = 0;
      a.durationDisplay = this.formatDuration(a.duration);
    }

    this.appointments.sort((a, b) => {
      if (a.startDate && b.startDate)
        return a.startDate.getTime() - b.startDate.getTime();
      if (a.startDate && !b.startDate) return -1;
      if (!a.startDate && b.startDate) return 1;
      return 0;
    });
  }

  prevDay(): void {
    const d = new Date(this.selectedDate);
    d.setDate(d.getDate() - 1);
    this.selectedDate = d;
    this.loadAppointments();
    this.loadVehiclesCache();
    this.showPreviousWeekShifts();
  }

  nextDay(): void {
    const d = new Date(this.selectedDate);
    d.setDate(d.getDate() + 1);
    this.selectedDate = d;
    this.loadAppointments();
    this.loadVehiclesCache();
    this.showPreviousWeekShifts();
  }

  addExtra(): void {
    const newId = 'extra-' + Date.now();
    const newJob = {
      id: newId,
      appointmentId: null,
      isExtra: true,
      title: 'Nuovo lavoro extra',
      description: '',
      startDate: null,
      duration: 0,
      durationDisplay: this.formatDuration(0),
      requiredEmployees: 0,
    };

    this.appointments.push(newJob);
    this.sortAppointments();
    this.scheduleAutosave(newJob);

    this.socketService.emitUpdate({
      type: 'addExtra',
      date: this.formatDate(this.selectedDate),
      data: newJob,
    });
  }

  get canDeleteShifts(): boolean {
    return this.globalService.hasPermission('SHIFTS_DELETE');
  }

  canRemoveExtra(app: any): boolean {
    return this.canDeleteShifts && !this.isSaving && !this.pendingDeletion && !(this.pendingSave && !app.shiftId);
  }

  removeExtra(app: any): void {
    // A new extra may already exist on the server even before its ID arrives.
    if (!this.canRemoveExtra(app)) return;
    const dateStr = this.formatDate(this.selectedDate);
    const payload: any = { appointmentId: app.appointmentId, data: dateStr };
    if (app.shiftId) payload.shiftId = app.shiftId;

    if (app.isExtra) {
      this.socketService.emitUpdate({
        type: 'removeExtra',
        date: this.formatDate(this.selectedDate),
        data: { id: app.id },
      });
    }

    if (app.isExtra && !payload.shiftId) {
      this.appointments = this.appointments.filter((a) => a.id !== app.id);
      return;
    }

    if (!this.shiftVersion) { this.saveStatus = 'Carica i turni attuali prima di rimuovere un turno salvato.'; return; }
    this.isSaving = true;
    this.http.post<any>(this.globalService.url + 'shifts/delete', payload, {
      headers: { 'If-Match': this.shiftVersion, 'X-Skip-Global-Error-Popup': 'true' },
    }).subscribe({
      next: response => { this.completeShiftDeletion(dateStr, app, response); this.isSaving = false; },
      error: error => {
        this.isSaving = false;
        this.saveStatus = this.parseServerError(error);
        this.shiftConflict = ['SHIFT_VERSION_CONFLICT', 'SHIFT_VERSION_REQUIRED'].includes(error?.error?.code);
        if (error?.error?.code === 'OFFLINE_PENDING' && error.error.operationId) {
          this.pendingDeletion = { id: error.error.operationId, day: dateStr, app };
          void this.acceptQueuedDeletion();
        }
      },
    });
  }

  private completeShiftDeletion(day: string, app: any, response: any): void {
    if (day !== this.formatDate(this.selectedDate)) return;
    const key = this.shiftJobKey(app);
    this.appointments = this.appointments.filter(item => this.shiftJobKey(item) !== key);
    // This version covers exactly the deletion accepted against our If-Match.
    // A separate GET here could silently adopt unrelated edits by another admin.
    this.shiftVersion = response?.version || '';
    if (this.savedShiftSignature) this.savedShiftSignature = JSON.stringify(JSON.parse(this.savedShiftSignature).filter((item: any) => item.key !== key));
    this.saveStatus = 'Turno rimosso. Le altre modifiche sono da salvare.';
    this.shiftDraft?.flush();
  }

  private async acceptQueuedDeletion(): Promise<void> {
    const pending = this.pendingDeletion;
    if (!pending || this.isSaving) return;
    const row = this.offline.operations.value.find(item => item.id === pending.id);
    if (!row || !['done', 'rejected'].includes(row.state)) return;
    this.pendingDeletion = undefined;
    if (row.state === 'done') {
      this.completeShiftDeletion(pending.day, pending.app, row.response?.body);
      void this.offline.acknowledge(row);
    } else {
      this.saveStatus = row.error || 'Rimozione non confermata. Le modifiche sono conservate.';
      this.shiftConflict = ['SHIFT_VERSION_CONFLICT', 'SHIFT_VERSION_REQUIRED'].includes(row.response?.body?.code);
    }
  }

  private parseServerError(err: any): string {
    try {
      const body = typeof err.error === 'string' ? JSON.parse(err.error) : err.error;
      if (body?.error) return body.error;
    } catch {}
    if (err.status === 0) return 'Impossibile connettersi al server';
    return 'Errore imprevisto. Riprova.';
  }

  getBusyDetails(currentApp: any): any[] {
    if (!currentApp?.startDate) return [];

    const currentStartDate = new Date(currentApp.startDate);
    if (isNaN(currentStartDate.getTime())) return [];

    const conflicts: any[] = [];
    const currentStart = currentStartDate.getTime();
    const currentEnd = currentStart + (currentApp.duration || 60) * 60000;

    for (const a of this.appointments) {
      if (a.id === currentApp.id || !a?.startDate) continue;

      const startDate = new Date(a.startDate);
      if (isNaN(startDate.getTime())) continue;

      const start = startDate.getTime();
      const end = start + (a.duration || 60) * 60000;

      if (currentStart < end && currentEnd > start) {
        const empIds = this.assignedShifts[a.id] || [];
        empIds.forEach((empId) => {
          conflicts.push({
            employeeId: empId,
            title: a.title,
            start: this.getShiftTime(a),
            duration: a.duration || 60,
          });
        });
      }
    }

    return conflicts;
  }
}
