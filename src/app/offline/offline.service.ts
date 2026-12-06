import { Injectable, InjectionToken, Injector, isDevMode } from '@angular/core';
import { HttpBackend, HttpClient, HttpContextToken, HttpErrorResponse, HttpEvent, HttpHandlerFn, HttpHeaders, HttpRequest, HttpResponse } from '@angular/common/http';
import { BehaviorSubject, Observable, filter, firstValueFrom, tap, timeout } from 'rxjs';
import { OfflineStore } from './offline-store';
import { compactCompletion, COMPLETION_TTL, MAX_RECENT_COMPLETIONS } from './offline-completion';
import { StoredBody, bodyHash, decodeBody, digest, encodeBody, operationId } from './offline-codec';
import { boundApiResponse, apiResponseTimeoutMs, apiTimeoutError } from './http-response-deadline';
import { canReplayAutomatically, containsCredentials, isAttendanceCellSave, isOfflineRead, isProtectedWrite, operationLabel, operationScope, scopesOverlap, shiftOperationDay } from './offline-policy';

export interface OfflineSession { baseUrl: string; tenant: string; token: string; role: 'admin' | 'employee'; }
export const OFFLINE_SESSION = new InjectionToken<() => OfflineSession>('OFFLINE_SESSION');
export const OFFLINE_SAVE_GROUP = new HttpContextToken<string>(() => '');
export interface PendingOperation {
  id: string; owner: string; dedup: string; hash: string; method: string; url: string; path: string;
  body: StoredBody; headers: Record<string, string>; responseType: 'json' | 'text' | 'blob' | 'arraybuffer';
  intent?: string; predecessor?: string; createdAt: string; sequence?: number; page: string; formScope?: string; clientBuild?: string; label: string; automatic: boolean;
  state: 'waiting' | 'blocked' | 'rejected' | 'done' | 'archived'; attempts: number; nextAttempt: number; leaseUntil?: number; leaseOwner?: string;
  error?: string; errorCode?: string; blocksQueue?: boolean; response?: { body: any; status: number; headers: Record<string, string> };
  recoveredShifts?: { clientId: string; shiftId: number }[];
  draftWriter?: string; foreground?: boolean; foregroundUntil?: number; attempted?: boolean; waitingForLogin?: boolean;
}
export const PENDING_MESSAGE = 'Dati conservati sul dispositivo, in attesa della conferma del server.';
export function isOfflinePending(error: any): boolean { return error?.error?.code === 'OFFLINE_PENDING' && error?.error?.state !== 'blocked'; }

@Injectable({ providedIn: 'root' })
export class OfflineService {
  readonly store = new OfflineStore();
  readonly operations = new BehaviorSubject<PendingOperation[]>([]);
  readonly notice = new BehaviorSubject('');
  readonly hasFieldDraft = new BehaviorSubject(false);
  private fields = new Map<string, () => Promise<void>>();
  registerField(key: string, restore: () => Promise<void>): void { this.fields.set(key, restore); }
  unregisterField(key: string): void { this.fields.delete(key); if (!this.fields.size) this.hasFieldDraft.next(false); }
  async restoreFields(): Promise<void> {
    for (const restore of this.fields.values()) await restore();
    this.hasFieldDraft.next(false);
    this.notice.next('Campi recuperati dalla bozza locale. Confrontali con i dati attuali prima di salvare.');
  }
  private async clearSavedFields(row: PendingOperation): Promise<void> {
    // A page may contain several forms. Only clear fields actually submitted by
    // this form, with unchanged values; retain older drafts without provenance.
    if (row.formScope === undefined || !['json', 'form'].includes(row.body.type)) return;
    let submitted: any;
    if (row.body.type === 'json') submitted = row.body.value;
    else if (row.body.type === 'form') {
      const counts = new Map<string, number>();
      row.body.entries.forEach(([name]) => counts.set(name, (counts.get(name) || 0) + 1));
      // Repeated values and attachments have no unambiguous scalar control value.
      submitted = Object.fromEntries(row.body.entries.filter(([name, value]) => counts.get(name) === 1 && typeof value === 'string'));
    }
    const leaveNames: Record<string, string> = row.path === '/mv/leaveRequest/request'
      ? { tipo: 'tipoPermesso', dataInizio: 'fromDate', dataFine: 'toDate' } : {};
    const prefix = `field|${row.owner}|${row.page}|${row.formScope}|`;
    for (const draft of await this.store.all('drafts')) {
      if (draft.owner !== row.owner || draft.page !== row.page || !draft.id.startsWith(prefix) || draft.savedAt > Date.parse(row.createdAt) || !draft.controlPath?.length) continue;
      let value = submitted, present = true;
      const names = draft.controlPath.map((name: string, index: number) => index === 0 ? leaveNames[name] || name : name);
      for (const name of names) {
        if (!value || typeof value !== 'object' || !Object.prototype.hasOwnProperty.call(value, name)) { present = false; break; }
        value = value[name];
      }
      if (present && JSON.stringify(value) === JSON.stringify(draft.value)) await this.store.removeDraftVersion(draft.id, { revision: draft.revision, savedAt: draft.savedAt });
    }
    if (this.hasFieldDraft.value && !(await this.store.all('drafts')).some(draft => this.fields.has(draft.id))) this.hasFieldDraft.next(false);
  }
  private async clearConfirmedDrafts(row: PendingOperation): Promise<void> {
    await this.clearSavedFields(row);
    const draft = await this.store.get('drafts', `${row.owner}|${row.page}`);
    // Active editors clear the exact revision themselves. Never remove newer
    // edits or a draft from another writer while reclaiming a confirmed request.
    if (draft && !this.draftPages.has(row.page) && row.draftWriter && draft.writer === row.draftWriter && draft.savedAt < Date.parse(row.createdAt)) {
      await this.store.removeDraftVersion(draft.id, { revision: draft.revision, savedAt: draft.savedAt });
    }
  }
  readonly connected = new BehaviorSubject(navigator.onLine);
  private readonly raw: HttpClient;
  private started = false;
  private syncing = false;
  private capability = new Map<string, number>();
  private receiptLookup = new Set<string>();
  private cancelPending = new Set<string>();
  private draftPages = new Map<string, number>();
  private readonly draftWriter = operationId();
  private runtimeLease?: Promise<boolean>;
  private ensureRuntimeLease(): Promise<boolean> {
    if (!navigator.locks) return Promise.resolve(false);
    if (!this.runtimeLease) this.runtimeLease = new Promise(resolve => {
      // The browser releases this lock on navigation, closing or process loss.
      // Unlike a heartbeat, a suspended live tab still owns its in-flight request.
      void navigator.locks.request(`mv-offline-runtime:${this.draftWriter}`, async () => {
        resolve(true);
        await new Promise<void>(() => {});
      }).catch(() => resolve(false));
    });
    return this.runtimeLease;
  }
  private async claim(row: PendingOperation, recoverAbandoned = false, forCancellation = false): Promise<string | false> {
    const leaseOwner = await this.ensureRuntimeLease() ? this.draftWriter : undefined;
    let abandonedOwner: string | undefined;
    if (recoverAbandoned && leaseOwner && row.automatic && row.leaseOwner && row.leaseOwner !== leaseOwner && (row.leaseUntil || 0) > Date.now() && this.receiptLookup.has(row.owner)) {
      const available = await navigator.locks.request(`mv-offline-runtime:${row.leaseOwner}`, { ifAvailable: true }, lock => !!lock);
      if (available) abandonedOwner = row.leaseOwner;
    }
    return this.store.claim(row.id, row.hash, leaseOwner, abandonedOwner, forCancellation);
  }
  private async hasLiveSender(row: PendingOperation): Promise<boolean> {
    const runtime = ((row.leaseUntil || 0) > 0 ? row.leaseOwner : undefined) ||
      (row.foreground && !row.attempted ? row.draftWriter : undefined);
    if (runtime && navigator.locks) {
      try {
        // A missing receipt only means the request has not reached the server
        // yet. A suspended/slow live tab must retain ownership of that request.
        return await navigator.locks.request(`mv-offline-runtime:${runtime}`, { ifAvailable: true }, lock => !lock);
      } catch { /* Older browsers retain the bounded lease/grace period below. */ }
    }
    return (row.leaseUntil || 0) > Date.now() || !!row.foreground && !row.attempted && (row.foregroundUntil || 0) > Date.now();
  }
  registerDraftPage(page: string): () => void {
    this.draftPages.set(page, (this.draftPages.get(page) || 0) + 1);
    return () => { const count = (this.draftPages.get(page) || 1) - 1; if (count) this.draftPages.set(page, count); else this.draftPages.delete(page); };
  }
  private confirmed = new Map<string, HttpResponse<any>>();
  private finishing = new Set<string>();
  private recentCompletions = new Map<string, { row: PendingOperation; savedAt: number }>();
  private rememberCompletion(row: PendingOperation): void {
    // Preserve live response delivery and immediate retry deduplication without
    // retaining the submitted payload/attachments or an unbounded history.
    this.recentCompletions.delete(row.id);
    this.recentCompletions.set(row.id, { row: { ...compactCompletion(row), response: row.response }, savedAt: Date.now() });
    while (this.recentCompletions.size > MAX_RECENT_COMPLETIONS) {
      const id = this.recentCompletions.keys().next().value!;
      this.recentCompletions.delete(id); this.confirmed.delete(id);
    }
  }
  private consumeRequested = new Set<string>();
  private volatile = new Map<string, PendingOperation>();
  private currentOwner = '';
  private lastCachePrune = 0;
  private rejectionNotice = '';
  private requirementChecks = new Map<string, number>();
  private parsedErrors = new WeakMap<object, any>();
  constructor(private injector: Injector, backend: HttpBackend) { this.raw = new HttpClient(backend); }

  session(): (OfflineSession & { owner: string; expired: boolean }) | null {
    try {
      const session = this.injector.get(OFFLINE_SESSION)();
      const claims = JSON.parse(atob(session.token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
      if (!claims.id || claims.consultationOnly === true || String(claims.tenantId) !== session.tenant) return null;
      const baseUrl = new URL(session.baseUrl, location.href).href.replace(/\/?$/, '/');
      return { ...session, baseUrl, owner: `${baseUrl}|${session.tenant}|${session.role}|${claims.id}`, expired: Number(claims.exp || 0) * 1000 <= Date.now() };
    } catch { return null; }
  }
  start(): void {
    if (this.started) return;
    this.started = true;
    void navigator.storage?.persist?.().catch(() => false);
    const tick = (reconnect = false) => { void this.refresh().then(() => this.sync(undefined, reconnect)).catch(() => this.storageError()); };
    window.addEventListener('online', () => { this.connected.next(true); tick(true); });
    window.addEventListener('offline', () => this.connected.next(false));
    window.addEventListener('focus', () => tick(true));
    window.addEventListener('mv-offline-cache', () => this.notice.next('Configurazione e dati recuperati dal dispositivo: potrebbero non includere modifiche recenti.'));
    document.addEventListener('visibilitychange', () => { if (!document.hidden) tick(true); });
    setInterval(tick, 5000);
    tick();
    if (!isDevMode() && 'serviceWorker' in navigator && location.protocol.startsWith('http')) {
      void navigator.serviceWorker.register(new URL('offline-worker.js', document.baseURI).href).then(registration => {
        const worker = registration.active || registration.waiting || registration.installing;
        const assets = Array.from(document.querySelectorAll<HTMLScriptElement | HTMLLinkElement>('script[src],link[rel="stylesheet"],link[rel="modulepreload"]'))
          .map(node => (node as HTMLScriptElement).src || (node as HTMLLinkElement).href)
          .concat(performance.getEntriesByType('resource').map(entry => entry.name));
        const send = () => worker?.postMessage({ type: 'CACHE_SHELL', assets });
        if (worker?.state === 'activated') send(); else worker?.addEventListener('statechange', () => { if (worker.state === 'activated') send(); });
      }).catch(() => this.notice.next('Avvio senza rete non disponibile in questo browser. I salvataggi locali restano protetti.'));
    }
  }
  private storageError(): void { this.notice.next('Archivio locale non disponibile o pieno. Non chiudere la pagina: impossibile garantire il recupero dei dati.'); }
  async refresh(): Promise<void> {
    const owner = this.session()?.owner || '';
    if (owner !== this.currentOwner) { this.currentOwner = owner; this.notice.next(''); this.operations.next([]); }
    if (!owner) return;
    const stored = await this.store.all<PendingOperation>('queue');
    if (this.session()?.owner !== owner) return;
    // Older clients kept a rejected preflight as pending even after "Save anyway" succeeded.
    for (const row of stored) {
      // Old versions journaled this query as a mutation. Retire only that
      // verified read endpoint, without touching invoice writes or live senders.
      if (row.owner === owner && row.method === 'POST' && row.path === '/invoices/events' && !await this.hasLiveSender(row)) {
        if (await this.store.archiveSuperseded(row.id, owner)) continue;
      }
      const known = this.recentCompletions.get(row.id)?.row;
      if (row.owner === owner && known?.hash === row.hash && known.response && !this.finishing.has(row.id)) {
        row.state = known.state;
        row.response = known.response;
        row.leaseUntil = 0;
      }
      if (row.owner === owner && row.state === 'blocked' && !row.blocksQueue &&
          row.path === '/shifts/saveMultiple' && row.error === 'Sono state trovate incongruenze nei turni' &&
          row.body.type === 'json' && !row.body.value?.forceSave) {
        row.state = 'archived';
        await this.store.archiveSuperseded(row.id, owner);
      }
      // Also reclaim full requests left behind by older app versions.
      if (row.owner === owner && row.state === 'done') {
        this.rememberCompletion(row);
        await this.clearConfirmedDrafts(row);
        const state = await this.store.markConfirmed(row);
        if (state !== 'archived' && this.consumeRequested.has(row.id)) {
          await this.store.forgetCompletion(row.id);
          this.recentCompletions.delete(row.id); this.confirmed.delete(row.id); this.consumeRequested.delete(row.id);
        }
      } else if (row.owner === owner && row.state === 'archived') await this.store.archiveSuperseded(row.id, owner, row.recoveredShifts);
    }
    await this.store.pruneCompletions(owner, Array.from(this.draftPages.keys()));
    const rows = await this.store.allOperations();
    for (const [id, entry] of this.recentCompletions) {
      if (Date.now() - entry.savedAt > COMPLETION_TTL) { this.recentCompletions.delete(id); this.confirmed.delete(id); continue; }
      const index = rows.findIndex(row => row.id === id);
      if (index < 0) rows.push(entry.row);
      else if (rows[index].state === 'done') rows[index] = entry.row;
    }
    if (this.session()?.owner !== owner) return;
    this.operations.next(rows.filter(row => row.owner === owner && row.state !== 'archived').map(row => ({ ...row, label: operationLabel(row.path, row.body), ...(this.confirmed.has(row.id) ? { state: 'done' as const } : {}) })).sort((a, b) => (a.sequence || Date.parse(a.createdAt)) - (b.sequence || Date.parse(b.createdAt))));
  }
  intercept(req: HttpRequest<any>, next: HttpHandlerFn): Observable<HttpEvent<any>> {
    const send: HttpHandlerFn = request => boundApiResponse(request, next(request));
    const session = this.session();
    if (!session || !req.url.startsWith(session.baseUrl) || containsCredentials(req.body)) return send(req);
    const path = '/' + req.url.slice(session.baseUrl.length).split('?')[0];
    if (isProtectedWrite(req.method, path)) return this.observeWork(send => this.save(req, send, session.owner, path), send);
    if (isOfflineRead(req.method, path)) return this.observeWork(send => this.read(req, send, session.owner), send);
    return send(req);
  }
  private observeWork(work: (send: HttpHandlerFn) => Promise<HttpResponse<any>>, next: HttpHandlerFn): Observable<HttpEvent<any>> {
    return new Observable(observer => {
      const send: HttpHandlerFn = req => next(req).pipe(tap(event => { if (!(event instanceof HttpResponse)) observer.next(event); }));
      // A saved write must survive destruction of the component that submitted it.
      void work(send).then(response => { observer.next(response); observer.complete(); }, error => observer.error(error));
    });
  }
  private async response(req: HttpRequest<any>, next: HttpHandlerFn, deadline = apiResponseTimeoutMs(req)): Promise<HttpResponse<any>> {
    try {
      return await firstValueFrom(boundApiResponse(req, next(req), deadline).pipe(filter((event): event is HttpResponse<any> => event instanceof HttpResponse)));
    } catch (error: any) {
      if (error?.name === 'TimeoutError') throw apiTimeoutError(req);
      throw error;
    }
  }
  private pending(row: PendingOperation): HttpErrorResponse {
    return new HttpErrorResponse({ status: 0, url: row.url, error: { code: 'OFFLINE_PENDING', state: row.state, operationId: row.id, error: row.error || PENDING_MESSAGE } });
  }
  private async waitForCellPredecessor(row: PendingOperation): Promise<boolean> {
    const end = Date.now() + 15000;
    while (Date.now() < end && navigator.onLine && this.session()?.owner === row.owner && !this.session()?.expired) {
      const previous = this.operations.value.filter(other => other.id !== row.id &&
        scopesOverlap(operationScope(other.path, other.body), operationScope(row.path, row.body)) &&
        (other.state === 'waiting' || other.blocksQueue) &&
        (other.sequence || Date.parse(other.createdAt)) < (row.sequence || Date.parse(row.createdAt)));
      if (!previous.length) return true;
      // Fast edits of the same cell are normal. Keep the newer journal durable
      // while the live predecessor finishes; uncertain/offline writes still
      // follow the existing recovery protocol instead of being forced through.
      for (const other of previous) if (!await this.hasLiveSender(other)) return false;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    return false;
  }
  private async save(req: HttpRequest<any>, next: HttpHandlerFn, owner: string, path: string): Promise<HttpResponse<any>> {
    // File hashing can take time. Later edits must remain newer than the
    // submitted snapshot, including when its editor closes before confirmation.
    const createdAt = new Date().toISOString();
    const page = location.pathname + location.search;
    const active = document.activeElement;
    const form = (active as HTMLInputElement)?.form || active?.closest('form');
    const formScope = form ? form.id || form.getAttribute('name') || String(Array.from(document.forms).indexOf(form)) : undefined;
    let row: PendingOperation;
    let persisted = false, replacing = false;
    let candidate: PendingOperation | undefined;
    const unconfirmedDirect = () => Array.from(this.volatile.values()).some(item => item.owner === owner && scopesOverlap(operationScope(item.path, item.body), operationScope(path, candidate?.body)) && item.dedup !== candidate?.dedup);
    const directConflict = () => this.replacementError('Il tentativo precedente non ha ancora una conferma e l’archivio locale non è disponibile. Attendi la conferma o riprova gli stessi dati prima di inviare modifiche.');
    try {
      // Own the runtime before publishing a foreground journal to other tabs,
      // even when hashing or IndexedDB housekeeping takes longer than the grace.
      await this.ensureRuntimeLease();
      const body = await encodeBody(req.body), hash = await bodyHash(body);
      const headers: Record<string, string> = {};
      for (const key of ['Content-Type', 'Accept', 'If-Match', 'If-Unmodified-Since', 'X-Skip-Global-Error-Popup']) if (req.headers.has(key)) headers[key] = req.headers.get(key)!;
      const conditions = [headers['If-Match'], headers['If-Unmodified-Since']];
      const versionKey = conditions.some(Boolean) ? `|${await digest(JSON.stringify(conditions))}` : '';
      candidate = {
        id: operationId(), owner, dedup: `${owner}|${req.method}|${req.urlWithParams}|${hash}${versionKey}`, hash,
        method: req.method, url: req.urlWithParams, path, body, headers, responseType: req.responseType,
        createdAt, page, formScope, draftWriter: this.draftWriter,
        clientBuild: document.querySelector<HTMLScriptElement>('script[src*="main-"]')?.getAttribute('src')?.split('/').pop(),
        label: operationLabel(path, body), automatic: canReplayAutomatically(req.method, path),
        state: 'waiting', attempts: 0, nextAttempt: 0, foreground: true, foregroundUntil: Date.now() + 15000,
      };
      // A cell can legitimately go from 4 to 8 and back to 4. Each edit is a
      // new overwrite; reusing an older receipt would silently skip the last 4.
      // Background retries still retain this edit's original durable key.
      if (isAttendanceCellSave(path)) {
        const baseDedup = candidate.dedup;
        candidate = Array.from(this.volatile.values()).find(item => item.dedup.startsWith(`${baseDedup}|edit:`)) ||
          { ...candidate, dedup: `${baseDedup}|edit:${candidate.id}` };
      }
      candidate = this.volatile.get(candidate.dedup) || candidate;
      const group = req.context.get(OFFLINE_SAVE_GROUP);
      if (group) { candidate.intent = `${owner}|${path}|${group}`; candidate.page = `${page}|${group}`; }
      else if (this.draftPages.has(page) && (/\/quotes\/(add|edit)$/.test(path) || /\/(quotes|customers|employees)\/notes\/add$/.test(path) || path === '/mv/finelavoro/submit')) candidate.intent = `${owner}|${path}|editor:${await this.store.editorId(owner, page, operationId())}${versionKey}`;
      else if (body.type === 'json' && (['PUT', 'PATCH'].includes(req.method) || /\/(edit|update)$/.test(path))) {
        const entity = body.value?.id ?? body.value?.numeroPreventivo ?? body.value?.numeroCliente;
        if (entity != null) candidate.intent = `${owner}|${path}|record:${entity}${versionKey}`;
      }
      if (unconfirmedDirect()) throw directConflict();
      const known = await this.store.allOperations();
      const completion = known.concat(Array.from(this.recentCompletions.values(), entry => entry.row)).find(item => item.owner === owner && item.dedup === candidate!.dedup && item.state === 'done' && item.response);
      // Only a new explicit submission can replace this server-cancelled key.
      // Background sync still never replays rejected/manual requests.
      const cancelled = known.find(item => item.owner === owner && item.dedup === candidate!.dedup &&
        !item.automatic && item.state === 'rejected' && this.errorPayload({ error: item.response?.body })?.code === 'OFFLINE_REQUIRES_CONNECTION');
      const previous = cancelled || (candidate.intent ? known.find(item => item.owner === owner && item.intent === candidate!.intent && item.dedup !== candidate!.dedup && item.state !== 'archived') : undefined);
      replacing = !!previous;
      row = completion || (previous ? await this.replacePending(candidate, previous) : await this.store.enqueue(candidate));
      persisted = true;
      if (completion) await this.refresh().catch(() => this.notice.next('Salvataggio confermato dal server. Pulizia della copia locale da completare.'));
      else await this.refresh();
    } catch (error: any) {
      if (error instanceof HttpErrorResponse) throw error;
      if (error?.code === 'OFFLINE_BUSY') throw this.replacementError('Un invio dello stesso modulo è in corso. Le ultime modifiche restano nella bozza. Attendi la conferma prima di salvare di nuovo.');
      if (unconfirmedDirect()) throw directConflict();
      const unresolved = this.operations.value.some(item => item.owner === owner && scopesOverlap(operationScope(item.path, item.body), operationScope(path, candidate?.body)) && (item.state === 'waiting' || item.blocksQueue));
      if (candidate && !persisted && !replacing && !unresolved && navigator.onLine && this.session()?.owner === owner && !this.session()?.expired) {
        this.notice.next('Archivio locale non disponibile. Invio diretto al server: attendi la conferma del salvataggio.');
        this.volatile.set(candidate.dedup, candidate);
        const current = this.session()!;
        try {
          const response = await this.response(req.clone({ body: decodeBody(candidate.body), setHeaders: { ...candidate.headers, ...this.operationHeaders(candidate), Authorization: `Bearer ${current.token}`, 'X-Tenant-Id': current.tenant } }), next);
          this.assertReceipt(candidate, response);
          this.volatile.delete(candidate.dedup);
          this.connected.next(true); this.notice.next('');
          return response;
        } catch (directError) {
          await this.prepareError(directError);
          if (this.isDefinitiveRejection(candidate, directError)) this.volatile.delete(candidate.dedup);
          throw directError;
        }
      }
      this.storageError();
      throw new HttpErrorResponse({ status: 0, error: { code: 'OFFLINE_STORAGE', error: 'Impossibile salvare sul dispositivo. Non chiudere la pagina; libera spazio e riprova.' } });
    }
    const confirmed = this.confirmed.get(row.id) || (row.state === 'done' && row.response ? new HttpResponse({ ...row.response, headers: new HttpHeaders(row.response.headers), url: row.url }) : null);
    if (confirmed) {
      await this.finishConfirmed(row, confirmed, true);
      return confirmed;
    }
    if (row.state === 'rejected' && row.response) throw new HttpErrorResponse({ ...row.response, headers: new HttpHeaders(row.response.headers), error: row.response.body, url: row.url });
    if (row.state === 'blocked') throw this.pending(row);
    const activeSession = this.session();
    if (!activeSession || activeSession.owner !== owner || activeSession.expired) {
      const error = new HttpErrorResponse({ status: 401, error: { error: 'Accedi nuovamente con lo stesso account per completare il salvataggio.' } });
      await this.failed(row, error); await this.refresh(); throw error;
    }
    // Preserve chronology within the same domain, including entry/exit clock-ins.
    let earlier = this.operations.value.some(other => other.id !== row.id && scopesOverlap(operationScope(other.path, other.body), operationScope(row.path, row.body)) && (other.state === 'waiting' || other.blocksQueue) && (other.sequence || Date.parse(other.createdAt)) < (row.sequence || Date.parse(row.createdAt)));
    if (earlier && isAttendanceCellSave(path) && await this.waitForCellPredecessor(row)) earlier = false;
    if (earlier) { row.foreground = false; row.error = row.automatic ? 'Invio automatico in attesa della conferma precedente. Dati conservati sul dispositivo.' : 'Dati conservati sul dispositivo. Attendi la conferma precedente e riapri il modulo con connessione per completare il salvataggio.'; await this.store.saveFailure(row); await this.refresh(); throw this.pending(row); }
    if (!navigator.onLine && !await this.serverReachable(owner)) {
      row.foreground = false; row.error = row.automatic ? 'Connessione assente. Dati conservati sul dispositivo: invio automatico al ritorno della rete.' : 'Connessione assente. Dati conservati sul dispositivo: riapri il modulo con connessione per completare il salvataggio.';
      await this.store.saveFailure(row); await this.refresh();
      throw this.pending(row);
    }
    if (row.predecessor && !await this.resolvePredecessor(row)) { await this.refresh(); if (row.state === 'rejected') throw this.replacementError(row.error || 'Apri il record già salvato per aggiornarlo.'); throw this.pending(row); }
    const leaseToken = await this.claim(row);
    if (!leaseToken) throw this.pending(row);
    let response: HttpResponse<any>;
    try {
      // The write middleware verifies the protocol and returns its receipt.
      // A separate capability request must not gate the first online submission.
      const session = this.session();
      if (!session || session.owner !== owner || session.expired) throw new HttpErrorResponse({ status: 401 });
      response = await this.response(req.clone({ body: decodeBody(row.body), setHeaders: { ...row.headers, ...this.operationHeaders(row), Authorization: `Bearer ${session.token}`, 'X-Tenant-Id': session.tenant } }), next);
      this.assertReceipt(row, response);
    } catch (error: any) {
      await this.failed(row, error, true, leaseToken).catch(() => this.storageError());
      await this.refresh().catch(() => this.storageError());
      if (this.isDefinitiveRejection(row, error) || this.needsLogin(error)) throw error;
      throw this.pending(row);
    }
    await this.finishConfirmed(row, response, true);
    return response;
  }
  private replacementError(message: string): HttpErrorResponse {
    return new HttpErrorResponse({ status: 409, error: { code: 'OFFLINE_BUSY', error: message } });
  }
  private async reserveCancellation(row: PendingOperation): Promise<any> {
    await this.ensureCapability(row.owner);
    if (!this.cancelPending.has(row.owner)) throw new Error('Server upgrade required');
    const session = this.session();
    if (!session || session.owner !== row.owner || session.expired) throw new Error('Session changed');
    const target = new URL(row.url);
    const result: any = await firstValueFrom(this.raw.post(session.baseUrl + (session.role === 'employee' ? 'mv/' : '') + `offline/operations/${row.id}/cancel`, { path: target.pathname + target.search }, {
      headers: { Authorization: `Bearer ${session.token}`, 'X-Tenant-Id': session.tenant },
    }).pipe(timeout(10000)));
    if (this.session()?.owner !== row.owner || result.operationId !== row.id) throw new Error('Wrong receipt');
    return result;
  }
  private async replacePending(candidate: PendingOperation, previous: PendingOperation): Promise<PendingOperation> {
    candidate.predecessor = previous.predecessor;
    if ((previous.leaseUntil || 0) > Date.now()) throw this.replacementError('Il salvataggio precedente è ancora in invio. Le ultime modifiche restano nella bozza.');
    if (previous.state !== 'done' && (previous.attempts > 0 || (previous.leaseUntil || 0) > 0 || previous.state === 'blocked')) {
      try {
        const result = await this.reserveCancellation(previous);
        if (result.state === 'completed' && result.status >= 200 && result.status < 300) {
          if (!await this.reconcile(previous)) throw new Error('Receipt unavailable');
          previous = (await this.store.getOperation(previous.id))!;
        } else if (result.state !== 'cancelled' && !(result.state === 'completed' && result.status >= 400 && result.status < 500)) throw new Error('Still in progress');
      } catch {
        // Keep one current version, but gate its execution on the old durable key.
        candidate.predecessor = previous.predecessor || previous.id;
        candidate.error = 'Ultime modifiche conservate. Attendo la conferma del tentativo precedente prima di inviarle.';
      }
    }
    const done = previous.state === 'done' || this.confirmed.has(previous.id);
    if (done) {
      let update = ['PUT', 'PATCH'].includes(candidate.method) || /\/(edit|update)$/.test(candidate.path);
      if (candidate.path === '/shifts/saveMultiple' && candidate.body.type === 'json') {
        const receipt = previous.response?.body || this.confirmed.get(previous.id)?.body;
        const mappings = receipt?.savedShifts || [];
        if (receipt?.version && previous.headers['If-Match'] && previous.headers['If-Match'] === candidate.headers['If-Match'] && (!previous.draftWriter || previous.draftWriter === candidate.draftWriter)) candidate.headers['If-Match'] = receipt.version;
        for (const item of candidate.body.value.shifts || []) {
          if (item.shiftId || item.appointmentId) continue;
          const saved = mappings.find((mapping: any) => mapping.clientId && mapping.clientId === item.clientId);
          if (!saved?.shiftId) throw this.replacementError('Il salvataggio precedente è confermato. Riapri i turni salvati per applicare le nuove modifiche; la bozza resta conservata.');
          item.shiftId = saved.shiftId;
        }
        update = true;
        const hash = await bodyHash(candidate.body);
        candidate.dedup = candidate.dedup.replace(candidate.hash, hash); candidate.hash = hash;
      }
      if (!update) throw this.replacementError('Il salvataggio precedente è già confermato. Riapri il record salvato per applicare le nuove modifiche; la bozza resta conservata.');
    }
    const replaced = await this.store.replaceQueued(candidate, previous.id, done);
    if (!replaced) throw this.replacementError('Il salvataggio è cambiato in un’altra scheda. Le ultime modifiche restano nella bozza.');
    return replaced;
  }
  private async resolvePredecessor(row: PendingOperation): Promise<boolean> {
    const expectedHash = row.hash;
    try {
      const previous = await this.store.getOperation(row.predecessor!);
      if (!previous || previous.owner !== row.owner) throw new Error('Missing recovery copy');
      const result = await this.reserveCancellation(previous);
      if (result.state === 'completed' && result.status >= 200 && result.status < 300) {
        if (row.path === '/shifts/saveMultiple' && row.body.type === 'json') {
          const text = result.bodyEncoding === 'base64' ? new TextDecoder().decode(Uint8Array.from(atob(result.responseBody || ''), char => char.charCodeAt(0))) : result.responseBody || '';
          const receipt = text ? JSON.parse(text) : null;
          if (receipt?.version && previous.headers['If-Match'] && previous.headers['If-Match'] === row.headers['If-Match'] && (!previous.draftWriter || previous.draftWriter === row.draftWriter)) row.headers['If-Match'] = receipt.version;
          for (const item of row.body.value.shifts || []) {
            if (item.shiftId || item.appointmentId) continue;
            const saved = (receipt?.savedShifts || []).find((mapping: any) => mapping.clientId && mapping.clientId === item.clientId);
            if (!saved?.shiftId) throw this.replacementError('Il tentativo precedente è confermato. Riapri i turni salvati per recuperare il lavoro extra; le ultime modifiche restano conservate.');
            item.shiftId = saved.shiftId;
          }
          const hash = await bodyHash(row.body); row.dedup = row.dedup.replace(row.hash, hash); row.hash = hash;
        } else if (!['PUT', 'PATCH'].includes(row.method) && !/\/(edit|update)$/.test(row.path)) {
          throw this.replacementError('Il record precedente è già salvato. Aprilo per applicare queste modifiche; la copia aggiornata resta conservata.');
        }
      } else if (result.state !== 'cancelled' && !(result.state === 'completed' && result.status >= 400 && result.status < 500)) throw new Error('Previous request still in progress');
      delete row.predecessor; row.error = '';
      return await this.store.prepareQueued(row, expectedHash);
    } catch (error: any) {
      row.foreground = false;
      if (error?.error?.code === 'OFFLINE_BUSY') { row.state = 'rejected'; row.blocksQueue = false; row.error = error.error.error; }
      else { row.error = 'Ultime modifiche conservate. L’app ricontrolla il tentativo precedente prima di inviarle.'; row.nextAttempt = Date.now() + 30000; }
      await this.store.saveFailure(row);
      return false;
    }
  }
  /** Retire old per-job autosaves and ungrouped day snapshots before final save. */
  async retireShiftAutosaves(shifts: any[]): Promise<void> {
    const owner = this.session()?.owner;
    if (!owner || !shifts.length) return;
    const rows = await this.store.allOperations();
    for (const row of rows) {
      const legacyFullSave = row.path === '/shifts/saveMultiple' && !row.intent;
      const day = shiftOperationDay(row.path, row.body);
      if (row.owner !== owner || (row.path !== '/shifts/autosave' && !legacyFullSave) || row.state === 'archived' || row.body.type !== 'json' || !day || !shifts.some(item => item.data === day)) continue;
      if ((row.leaseUntil || 0) > Date.now()) throw this.replacementError('Un precedente salvataggio dei turni è ancora in invio. La bozza resta conservata.');
      let result: any = row.response?.body;
      const recoveredShifts: { clientId: string; shiftId: number }[] = [];
      let confirmed = row.state === 'done';
      // Older queue metadata can report zero attempts after a committed write.
      // Reserve every legacy key before replacing it, or recover its durable result.
      if (row.state !== 'done') {
        const receipt = await this.reserveCancellation(row).catch(() => null);
        if (receipt?.state === 'completed' && receipt.status >= 200 && receipt.status < 300) {
          if (!await this.reconcile(row)) throw this.replacementError('Attendo la conferma dei turni precedenti. La bozza resta conservata.');
          result = (await this.store.getOperation(row.id))?.response?.body;
          confirmed = true;
        } else if (receipt?.state !== 'cancelled' && !(receipt?.state === 'completed' && receipt.status >= 400 && receipt.status < 500)) throw this.replacementError('Attendo la conferma dei turni precedenti. La bozza resta conservata.');
      }
      if (typeof result === 'string') { try { result = JSON.parse(result); } catch { result = null; } }
      const oldItems = legacyFullSave ? row.body.value.shifts : [row.body.value];
      for (const [index, old] of oldItems.entries()) {
        if (old.appointmentId || old.shiftId) continue;
        const mapping = legacyFullSave ? (result?.savedShifts || []).find((saved: any) => old.clientId && saved.clientId === old.clientId) || (result?.savedShifts?.length === oldItems.length ? result.savedShifts[index] : null) : result;
        if (!mapping?.shiftId) {
          if (confirmed) throw this.replacementError('Un lavoro extra precedente è già stato salvato. Riapri i turni per recuperarlo prima del nuovo salvataggio; la bozza resta conservata.');
          continue;
        }
        const matching = shifts.filter(item => item.shiftId === mapping.shiftId || (!item.appointmentId && !item.shiftId && ((old.clientId && item.clientId === old.clientId) || item.title === old.title)));
        if (matching.length !== 1) throw this.replacementError('Un lavoro extra precedente è già stato salvato. Riapri i turni per recuperarlo prima del nuovo salvataggio; la bozza resta conservata.');
        matching[0].shiftId = mapping.shiftId;
        if (matching[0].clientId) recoveredShifts.push({ clientId: String(matching[0].clientId), shiftId: mapping.shiftId });
      }
      if (!await this.store.archiveSuperseded(row.id, owner, recoveredShifts)) throw this.replacementError('Un salvataggio dei turni è in corso in un’altra scheda. Attendi la conferma.');
    }
    await this.refresh();
  }
  /** Keep legacy extra-job identities available even after their queue rows retire. */
  async loadShiftIdentities(day: string): Promise<Record<string, number>> {
    const owner = this.session()?.owner;
    if (!owner) return {};
    const rows = await this.store.allOperations();
    if (this.session()?.owner !== owner) return {};
    return Object.fromEntries(rows.filter(row => row.owner === owner && row.state === 'archived' && shiftOperationDay(row.path, row.body) === day)
      .sort((a, b) => (a.sequence || Date.parse(a.createdAt)) - (b.sequence || Date.parse(b.createdAt)))
      .flatMap(row => (row.recoveredShifts || []).map(item => [item.clientId, item.shiftId])));
  }
  private operationHeaders(row: PendingOperation): Record<string, string> {
    return { 'X-MV-Operation-Id': row.id, 'X-MV-Payload-Hash': row.hash, 'X-MV-Captured-At': row.createdAt };
  }
  private async serverReachable(owner: string): Promise<boolean> {
    const session = this.session();
    if (!session || session.owner !== owner || session.expired) return false;
    try {
      await firstValueFrom(this.raw.get(session.baseUrl + (session.role === 'employee' ? 'mv/' : '') + 'offline/capabilities', {
        params: { connectivityProbe: '1' }, headers: { Authorization: `Bearer ${session.token}`, 'X-Tenant-Id': session.tenant },
      }).pipe(timeout(3000)));
    } catch (error: any) {
      // An HTTP error proves the server answered; it does not prove Internet is absent.
      if (!(error.status > 0)) return false;
    }
    if (this.session()?.owner !== owner) return false;
    this.connected.next(true); return true;
  }
  private assertReceipt(row: PendingOperation, response: HttpResponse<any>): void {
    const receipt = response.headers.get('X-MV-Operation-Id');
    // A real successful response is authoritative, including older routes without receipt headers.
    if (receipt && receipt !== row.id) throw new HttpErrorResponse({ status: 409, error: { code: 'OFFLINE_UNCERTAIN', error: 'La conferma del server non corrisponde al salvataggio. Controllo automatico in attesa.' } });
  }
  private async finishConfirmed(row: PendingOperation, response: HttpResponse<any>, consume = false): Promise<void> {
    this.finishing.add(row.id);
    this.confirmed.set(row.id, response);
    this.volatile.delete(row.dedup);
    this.clearRejectionNotice();
    const page = location.pathname + location.search;
    if ((row.page === page || row.page.startsWith(page + '|')) && /^(Bozza recuperata dal dispositivo|Campi recuperati dalla bozza locale)/.test(this.notice.value)) this.notice.next('');
    this.connected.next(true);
    const headers: Record<string, string> = {};
    response.headers.keys().forEach(key => headers[key] = response.headers.get(key)!);
    const completed: PendingOperation = { ...row, state: 'done', leaseUntil: 0, error: '', blocksQueue: false, response: { body: response.body, status: response.status, headers } };
    this.rememberCompletion(completed);
    this.operations.next(this.operations.value.map(item => item.id === row.id ? completed : item));
    // Local housekeeping must never turn a confirmed server write into a failed save.
    try {
      await this.clearConfirmedDrafts(row);
      const storedState = await this.store.markConfirmed(completed);
      if (storedState === 'archived') {
        this.rememberCompletion({ ...completed, state: 'archived' });
        this.confirmed.delete(row.id);
      }
      if ((consume || this.consumeRequested.has(row.id) || storedState === 'missing') && storedState !== 'archived') {
        await this.store.forgetCompletion(row.id);
        this.recentCompletions.delete(row.id); this.confirmed.delete(row.id); this.consumeRequested.delete(row.id);
      }
      await this.refresh();
    } catch {
      this.notice.next('Salvataggio confermato dal server. Pulizia della copia locale da completare.');
    } finally { this.finishing.delete(row.id); }
  }
  private async ensureCapability(owner: string): Promise<void> {
    const session = this.session();
    if (!session || session.owner !== owner || session.expired) throw new HttpErrorResponse({ status: 401, error: { error: 'Accedi nuovamente con lo stesso account per sincronizzare.' } });
    if ((this.capability.get(owner) || 0) > Date.now()) return;
    let result: any;
    try { result = await firstValueFrom(this.raw.get(session.baseUrl + (session.role === 'employee' ? 'mv/' : '') + 'offline/capabilities', {
      headers: { Authorization: `Bearer ${session.token}`, 'X-Tenant-Id': session.tenant },
    }).pipe(timeout(10000))); } catch (error: any) {
      if (error.status > 0) this.connected.next(true);
      if (error.status === 401 || error.status === 403) throw error;
      const message = error.status === 0 || error.name === 'TimeoutError'
        ? 'Tentativo effettuato: il server non ha risposto. Copia locale conservata.'
        : `Il server ha risposto con errore ${error.status || 503}: sincronizzazione non disponibile. Copia locale conservata.`;
      throw new HttpErrorResponse({ status: 503, error: { code: 'OFFLINE_UNAVAILABLE', error: message } });
    }
    if (result?.protocol !== 1) throw new Error('Aggiornamento del server necessario per sincronizzare in sicurezza.');
    if (result.receiptLookup) this.receiptLookup.add(owner);
    if (result.cancelPending) this.cancelPending.add(owner);
    this.connected.next(true);
    this.capability.set(owner, Date.now() + 60000);
  }
  private isDefinitiveRejection(row: PendingOperation, error: any): boolean {
    const status = error?.status;
    if (!(status >= 400 && status < 500) || this.needsLogin(error) || [425, 429].includes(status)) return false;
    if (['OFFLINE_UNCERTAIN', 'OFFLINE_KEY_CONFLICT', 'OFFLINE_PROCESSING', 'OFFLINE_UNAVAILABLE'].includes(this.errorPayload(error)?.code)) return false;
    return true;
  }
  private errorPayload(error: any): any {
    if (error && this.parsedErrors.has(error)) return this.parsedErrors.get(error);
    if (typeof error?.error === 'string') { try { return JSON.parse(error.error); } catch {} }
    return error?.error;
  }
  private async prepareError(error: any): Promise<void> {
    const body = error?.error;
    try {
      if (body instanceof Blob) this.parsedErrors.set(error, JSON.parse(await body.text()));
      else if (body instanceof ArrayBuffer) this.parsedErrors.set(error, JSON.parse(new TextDecoder().decode(body)));
    } catch { /* Preserve non-JSON error bodies and their original response type. */ }
  }
  private needsLogin(error: any): boolean {
    const payload = this.errorPayload(error);
    return error?.status === 401 || (error?.status === 403 && /token non valido|token scaduto|token mancante|dipendente non trovato|dipendente disattivato|jwt expired|invalid token/i.test(String(payload?.error || payload?.message || payload || '')));
  }
  private clearRejectionNotice(): void {
    if (this.rejectionNotice && this.notice.value === this.rejectionNotice) this.notice.next('');
    this.rejectionNotice = '';
  }
  private async failed(row: PendingOperation, error: any, foreground = false, leaseToken?: string): Promise<void> {
    await this.prepareError(error);
    row.foreground = false;
    row.waitingForLogin = this.needsLogin(error);
    if (error?.status === 0 || error?.name === 'TimeoutError') this.connected.next(false);
    else if (error?.status > 0) this.connected.next(true);
    if (this.isDefinitiveRejection(row, error)) {
      const headers: Record<string, string> = {};
      error.headers?.keys().forEach((key: string) => headers[key] = error.headers.get(key)!);
      row.state = 'rejected'; row.leaseUntil = 0; row.blocksQueue = false;
      row.response = { status: error.status, body: error.error, headers };
      const message = String(this.errorPayload(error)?.error || 'Il server ha rifiutato il salvataggio. Correggi i dati e salva nuovamente.');
      row.error = message;
      await this.store.saveFailure(row, leaseToken, foreground);
      if (foreground && this.errorPayload(error)?.code === 'DOCUMENT_NAME_CONFLICT') { this.clearRejectionNotice(); return; }
      this.rejectionNotice = message;
      this.notice.next(message);
      return;
    }
    row.attempts++; row.leaseUntil = 0;
    row.nextAttempt = Date.now() + Math.min(300000, 15000 * 2 ** Math.min(row.attempts, 5));
    const payload = this.errorPayload(error);
    row.errorCode = payload?.code;
    const status = error?.status;
    const retryable = status === 0 || this.needsLogin(error) || status === 425 || status === 429 || error?.name === 'TimeoutError' || ['OFFLINE_UNAVAILABLE', 'OFFLINE_ROLLED_BACK'].includes(payload?.code);
    row.state = retryable ? 'waiting' : 'blocked';
    row.blocksQueue = !retryable && (status >= 500 || ['OFFLINE_UNCERTAIN', 'OFFLINE_KEY_CONFLICT', 'OFFLINE_STAMP_ORDER'].includes(payload?.code));
    row.error = this.needsLogin(error) ? 'Accedi nuovamente con lo stesso account.' : payload?.error || error?.message || PENDING_MESSAGE;
    if (status === 0 || error?.name === 'TimeoutError') row.error = PENDING_MESSAGE;
    await this.store.saveFailure(row, leaseToken);
  }
  private async reconcile(row: PendingOperation): Promise<boolean> {
    // A receipt rejected for different data cannot confirm this local payload.
    if (row.errorCode === 'OFFLINE_KEY_CONFLICT') return false;
    const session = this.session();
    if (!session || session.owner !== row.owner || session.expired) return false;
    await this.ensureCapability(row.owner);
    if (!this.receiptLookup.has(row.owner)) return false;
    const url = session.baseUrl + (session.role === 'employee' ? 'mv/' : '') + `offline/operations/${row.id}`;
    const target = new URL(row.url);
    const result: any = await firstValueFrom(this.raw.get(url, {
      headers: { Authorization: `Bearer ${session.token}`, 'X-Tenant-Id': session.tenant },
      params: { path: target.pathname + target.search },
    }).pipe(timeout(10000)));
    if (this.session()?.owner !== row.owner || result?.operationId !== row.id) return false;
    if (result.state === 'retryable' && result.status >= 400 && result.status < 600) {
      row.state = 'waiting'; row.blocksQueue = false; row.nextAttempt = 0;
      row.error = 'Il server ha confermato che il tentativo può essere ripetuto in sicurezza.';
      await this.store.saveFailure(row);
      return false;
    }
    if (result.state === 'missing' && !row.automatic &&
        !(row.method === 'POST' && isAttendanceCellSave(row.path)) && this.cancelPending.has(row.owner)) {
      // The lookup awaited the network: a foreground retry may now own this
      // row. Claim atomically before reserving a destructive cancellation.
      const leaseToken = await this.claim(row, false, true);
      if (!leaseToken) return false;
      row.attempted = true;
      try {
        const cancelled = await this.reserveCancellation(row);
        if (cancelled.state === 'cancelled') {
          await this.failed(row, new HttpErrorResponse({ status: 409, error: { code: 'OFFLINE_REQUIRES_CONNECTION', error: 'Questa operazione richiede i dati aggiornati del server. La copia locale è conservata: riapri il modulo per applicare le modifiche.' } }), false, leaseToken);
          return true;
        }
      } finally {
        row.leaseUntil = 0;
        await this.store.saveFailure(row, leaseToken);
      }
    }
    if (result.state !== 'completed') return false;
    if (!(result.status >= 200 && result.status < 500)) return false;
    const bytes = result.bodyEncoding === 'base64'
      ? Uint8Array.from(atob(result.responseBody || ''), char => char.charCodeAt(0))
      : new TextEncoder().encode(result.responseBody || '');
    let body: any;
    if (row.responseType === 'arraybuffer') body = bytes.buffer;
    else if (row.responseType === 'blob') body = new Blob([bytes], { type: result.contentType || '' });
    else {
      const text = new TextDecoder().decode(bytes);
      body = row.responseType === 'json' ? (text ? JSON.parse(text) : null) : text;
    }
    const headers = new HttpHeaders({ 'X-MV-Operation-Id': row.id, ...(result.contentType ? { 'Content-Type': result.contentType } : {}) });
    if (result.status < 300) await this.finishConfirmed(row, new HttpResponse({ body, status: result.status, headers, url: row.url }));
    else await this.failed(row, new HttpErrorResponse({ error: body, status: result.status, headers, url: row.url }));
    return true;
  }
  private async reconcileEmptyCustomerRequirements(owner: string): Promise<void> {
    if (!navigator.onLine || !this.connected.value) return;
    for (const row of this.operations.value) {
      if (row.owner !== owner || row.state !== 'rejected' || row.method !== 'POST' ||
          !/^\/admin\/resource-categories\/(vehicle|equipment|internal)\/customer\/[^/]+$/.test(row.path) ||
          row.response?.body?.code !== 'OFFLINE_REQUIRES_CONNECTION' || row.body.type !== 'json' ||
          !Array.isArray(row.body.value?.requirements) || row.body.value.requirements.length) continue;
      if ((this.requirementChecks.get(row.id) || 0) > Date.now()) continue;
      this.requirementChecks.set(row.id, Date.now() + 60000);
      if (this.requirementChecks.size > 100) this.requirementChecks.delete(this.requirementChecks.keys().next().value!);
      const session = this.session();
      if (!session || session.owner !== owner || session.expired) return;
      try {
        // Read current state only: never replay an old empty list, which could
        // erase requirements entered since this attempt was captured.
        const current = await firstValueFrom(this.raw.get<unknown>(row.url, {
          headers: { Authorization: `Bearer ${session.token}`, 'X-Tenant-Id': session.tenant },
        }).pipe(timeout(3000)));
        if (this.session()?.owner !== owner) return;
        if (Array.isArray(current) && current.length === 0) {
          await this.store.archiveSuperseded(row.id, owner, undefined, 'rejected');
        }
      } catch { /* Keep the local copy unless the server confirms an empty list. */ }
    }
  }
  async sync(manualId?: string, reconnect = false): Promise<void> {
    if (this.syncing) {
      if (manualId) this.notice.next('Un invio è già in corso. Attendi il suo esito e poi riprova.');
      return;
    }
    // A manual retry probes the server even when the browser reports offline.
    const owner = this.session()?.owner;
    if (!owner || this.session()?.expired) {
      if (manualId) this.notice.next('Accedi nuovamente con lo stesso account per reinviare il salvataggio.');
      return;
    }
    this.syncing = true;
    try {
      await this.refresh();
      await this.reconcileEmptyCustomerRequirements(owner);
      await this.refresh();
      if (!this.operations.value.some(row => !['done', 'rejected', 'archived'].includes(row.state))) return;
      if (!manualId && (!navigator.onLine || !this.connected.value)) {
        if (!await this.serverReachable(owner)) return;
        reconnect = true;
      }
      if (manualId) this.notice.next('Tentativo di invio al server in corso…');
      await this.refresh();
      const stalledScopes = new Set<string>();
      for (const item of this.operations.value) {
        if (this.session()?.owner !== owner) break;
        const scope = operationScope(item.path, item.body);
        if (item.state === 'done') continue;
        if (item.state === 'rejected') continue;
        if (item.waitingForLogin) { item.nextAttempt = 0; item.waitingForLogin = false; }
        // Do not reconcile/cancel a live sender, including an attempted write
        // still travelling to the server. Closed runtimes remain recoverable.
        if (await this.hasLiveSender(item)) {
          if (item.id === manualId) this.notice.next('Questo salvataggio risulta già in invio, anche da un’altra scheda. Attendi il suo esito e poi riprova.');
          stalledScopes.add(scope); continue;
        }
        // Reads can confirm later operations without changing write chronology.
        // Old manual operations may not have recorded their attempt count.
        if ((item.state === 'blocked' || item.attempted || item.attempts > 0 || !item.automatic) && (reconnect || item.id === manualId || item.nextAttempt <= Date.now())) {
          try {
            if (await this.reconcile(item)) continue;
          } catch { /* A status lookup never authorizes another execution of an uncertain write. */ }
          if (item.state === 'blocked') {
            item.nextAttempt = Date.now() + 30000;
            await this.store.saveFailure(item);
          }
        }
        if (item.state === 'blocked') { if (item.blocksQueue) stalledScopes.add(scope); continue; }
        if (Array.from(stalledScopes).some(stalled => scopesOverlap(stalled, scope))) {
          if (item.id === manualId) this.notice.next('Invio sospeso: completa prima il salvataggio precedente dello stesso ambito.');
          continue;
        }
        if (item.predecessor) {
          if (!manualId && !reconnect && item.nextAttempt > Date.now()) { stalledScopes.add(scope); continue; }
          if (!await this.resolvePredecessor(item)) { stalledScopes.add(scope); continue; }
        }
        // Re-evaluate the explicit allowlist for journals produced by older
        // builds, which stored attendance cells as manual-only operations.
        const legacyAttendance = item.method === 'POST' && isAttendanceCellSave(item.path);
        if ((!item.automatic && !legacyAttendance && item.id !== manualId) || (!manualId && !reconnect && item.nextAttempt > Date.now())) { stalledScopes.add(scope); continue; }
        if (this.session()?.owner !== owner) break;
        const leaseToken = await this.claim(item, true);
        if (!leaseToken) {
          if (item.id === manualId) this.notice.next('Questo salvataggio risulta già in invio, anche da un’altra scheda. Attendi il suo esito e poi riprova.');
          stalledScopes.add(scope); continue;
        }
        let response: HttpResponse<any>;
        try {
          await this.ensureCapability(owner);
          const session = this.session();
          if (!session || session.owner !== owner) break;
          const request = new HttpRequest(item.method, item.url, decodeBody(item.body), {
            headers: new HttpHeaders({ ...item.headers, ...this.operationHeaders(item), 'X-MV-Replay': 'true', Authorization: `Bearer ${session.token}`, 'X-Tenant-Id': session.tenant }),
            responseType: item.responseType,
          });
          response = await this.response(request, req => this.raw.request(req));
          this.assertReceipt(item, response);
        } catch (error) {
          await this.failed(item, error, false, leaseToken);
          if (item.id === manualId) this.notice.next(item.error || PENDING_MESSAGE);
          stalledScopes.add(scope);
          continue;
        }
        this.connected.next(true);
        await this.finishConfirmed(item, response);
        if (item.id === manualId) this.notice.next('Salvataggio confermato dal server.');
      }
      await this.refresh();
    } catch { this.storageError(); }
    finally { this.syncing = false; }
  }
  async acknowledge(row: PendingOperation): Promise<void> {
    if (row.owner !== this.session()?.owner || row.state !== 'done') return;
    if (this.finishing.has(row.id)) { this.consumeRequested.add(row.id); return; }
    const pending = await this.store.get<PendingOperation>('queue', row.id);
    const response = this.confirmed.get(row.id);
    if (pending && pending.hash === row.hash && response) {
      this.consumeRequested.add(row.id);
      await this.finishConfirmed(pending, response, true);
      return;
    }
    await this.store.forgetCompletion(row.id);
    this.recentCompletions.delete(row.id); this.confirmed.delete(row.id);
    await this.refresh();
  }
  canReapplyAttendance(row: PendingOperation): boolean {
    return row.method === 'POST' && isAttendanceCellSave(row.path) && row.state === 'rejected' &&
      row.response?.status === 409 && row.response?.body?.code === 'OFFLINE_REQUIRES_CONNECTION' &&
      row.body.type === 'json' && operationScope(row.path, row.body).includes('|');
  }
  async reapplyAttendance(row: PendingOperation): Promise<void> {
    const session = this.session();
    if (!session || session.expired || row.owner !== session.owner) return;
    const stored = await this.store.getOperation(row.id);
    if (!stored || stored.owner !== session.owner || !this.canReapplyAttendance(stored)) return;
    // This is an explicit overwrite requested by the user. The old key may
    // already have been cancelled on the server; never reuse it for the write.
    const target = new URL(stored.url), base = new URL(session.baseUrl);
    if (target.origin !== base.origin || target.pathname !== base.pathname + stored.path.slice(1)) return;
    try {
      const id = operationId();
      const replacement: PendingOperation = {
        ...stored, id, dedup: `${stored.owner}|attendance-recovery:${stored.id}`,
        intent: `attendance-recovery:${stored.id}`, createdAt: new Date().toISOString(),
        automatic: true, state: 'waiting', attempts: 0, nextAttempt: 0,
        foreground: false, foregroundUntil: 0, leaseUntil: 0, leaseOwner: undefined,
        attempted: false, waitingForLogin: false, blocksQueue: false,
        response: undefined, error: '', errorCode: undefined, predecessor: undefined,
      };
      // Archive and enqueue in one transaction, so two tabs cannot recover the
      // same rejected copy twice and a storage failure cannot lose its payload.
      const queued = await this.store.replaceQueued(replacement, stored.id);
      if (!queued) return;
      await this.refresh();
      this.clearRejectionNotice();
      await this.sync(queued.id);
    } catch { this.storageError(); }
  }
  async discardOperations(rows: PendingOperation[]): Promise<void> {
    const owner = this.session()?.owner;
    if (!owner || rows.some(row => row.owner !== owner)) {
      this.notice.next('Account cambiato: riapri la coda per eliminare i salvataggi del tuo account.');
      return;
    }
    try {
      const removed = await this.store.removeQueued(owner, rows.map(row => row.id));
      await this.refresh();
      this.notice.next(removed === rows.length
        ? `${removed} operazioni eliminate dalla coda locale.`
        : `${removed} operazioni eliminate. Gli invii in corso restano in coda: attendi il loro esito.`);
    } catch {
      this.notice.next('Impossibile eliminare la coda locale. Riprova.');
    }
  }
  async exportOperation(row: PendingOperation): Promise<void> {
    if (row.owner !== this.session()?.owner) return;
    // Include actual attachment bytes, not just metadata.
    let body: any = row.body.type === 'form' ? { type: 'form', entries: await Promise.all(row.body.entries.map(async ([name, value, filename]) => {
      if (!(value instanceof Blob)) return [name, value];
      const data = await new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = reject; reader.readAsDataURL(value); });
      return [name, { filename, data }];
    })) } : row.body;
    if (row.body.type === 'binary') {
      const binary = row.body.value instanceof Blob ? row.body.value : new Blob([row.body.value]);
      body = { type: 'binary', data: await new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = reject; reader.readAsDataURL(binary); }) };
    }
    const blob = new Blob([JSON.stringify({ ...row, body }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob), a = document.createElement('a'); a.href = url; a.download = `salvataggio-${row.id}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
  private readonly pendingReadCache = new Map<string, Promise<void>>();
  private async read(req: HttpRequest<any>, next: HttpHandlerFn, owner: string): Promise<HttpResponse<any>> {
    const key = `${owner}|${req.method}|${req.responseType}|${req.urlWithParams}|${await digest(JSON.stringify(req.body ?? null))}`;
    try {
      const response = await this.response(req, next);
      this.connected.next(true);
      if (this.session()?.owner === owner && !containsCredentials(response.body) && (!(response.body instanceof Blob) || response.body.size <= 25 * 1024 * 1024)) {
        // A best-effort read cache must never hold a valid online response
        // behind IndexedDB I/O. Only offline fallback waits for its own key.
        const caching = this.store.put('cache', { id: key, owner, savedAt: Date.now(), status: response.status, body: response.body, contentType: response.headers.get('Content-Type') || '', shiftVersion: response.headers.get('X-MV-Shift-Version') })
          .catch(() => {}).finally(() => { if (this.pendingReadCache.get(key) === caching) this.pendingReadCache.delete(key); });
        this.pendingReadCache.set(key, caching);
        if (Date.now() - this.lastCachePrune > 3600000) {
          this.lastCachePrune = Date.now();
          void this.store.pruneReadCache(Date.now() - 7 * 86400000).catch(() => {});
        }
      }
      return response;
    } catch (error: any) {
      if (error.status > 0) this.connected.next(true);
      if ((error.status === 0 || error.status >= 500 || error.name === 'TimeoutError') && this.session()?.owner === owner) {
        await this.pendingReadCache.get(key);
        if (this.session()?.owner !== owner) throw error;
        const cached = await this.store.get('cache', key).catch(() => undefined);
        if (cached && Date.now() - cached.savedAt < 7 * 86400000) {
          this.notice.next(`Dati locali: ultimo aggiornamento ${new Date(cached.savedAt).toLocaleString('it-IT')}. Potrebbero esserci modifiche più recenti.`);
          return new HttpResponse({ status: cached.status, body: cached.body, url: req.url, headers: new HttpHeaders({ 'X-MV-Offline-Cache': 'true', ...(cached.contentType ? { 'Content-Type': cached.contentType } : {}), ...(cached.shiftVersion ? { 'X-MV-Shift-Version': cached.shiftVersion } : {}) }) });
        }
      }
      throw error;
    }
  }
  async saveDraft(value: any, page = location.pathname + location.search, owner = this.session()?.owner, version = { revision: operationId(), savedAt: Date.now() }): Promise<boolean> {
    if (!owner || owner !== this.session()?.owner) return false;
    try { await this.store.put('drafts', { id: `${owner}|${page}`, value, writer: this.draftWriter, ...version }); return true; }
    catch { this.storageError(); return false; }
  }
  async loadDraftEntry(page = location.pathname + location.search): Promise<{ value: any; writer?: string; revision?: string; savedAt: number } | null> {
    const owner = this.session()?.owner; if (!owner) return null;
    const saved = await this.store.get('drafts', `${owner}|${page}`).catch(() => undefined);
    if (this.session()?.owner !== owner) return null;
    return saved || null;
  }
  async loadDraft(page = location.pathname + location.search): Promise<any> {
    return (await this.loadDraftEntry(page))?.value || null;
  }
  async clearDraft(page = location.pathname + location.search, owner = this.session()?.owner, expected?: { revision?: string; savedAt: number } | null): Promise<void> {
    if (owner) await this.store.removeDraftVersion(`${owner}|${page}`, expected);
  }
}
