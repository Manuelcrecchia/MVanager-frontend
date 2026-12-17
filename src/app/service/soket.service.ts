import { Injectable } from '@angular/core';
import { io, Socket } from 'socket.io-client';
import { BehaviorSubject, Observable, Subject } from 'rxjs';
import { filter } from 'rxjs/operators';
import { GlobalService } from './global.service';
import { TenantService } from './tenant.service';
import { getRealtimeClientId } from './realtime-client-id';

export interface ResourceChange {
  tenantId: string;
  resource: string;
  action: string;
  entityId?: string | null;
  actor?: { type?: string; id?: string | number | null } | null;
  originClientId?: string | null;
  occurredAt?: string;
  metadata?: Record<string, any>;
}

export interface RealtimeConnectionState {
  connected: boolean;
  reconnected: boolean;
  recovered: boolean;
  reason?: string;
  changedAt: string;
}

@Injectable({
  providedIn: 'root'
})
export class SocketService {
  private socket: Socket | null = null;
  private key = '';
  private readonly drafts = new Subject<{session: string; changes?: DraftChange[]; reason?: string}>();
  readonly draftEvents = this.drafts.asObservable();

  draftRequest(event: 'draft:join' | 'draft:patch', body: object, reply: (result: DraftReply) => void): void {
    const socket = this.socket;
    if (!socket?.connected || this.key !== this.sessionKey()) return reply({error:'offline'});
    socket.timeout(6000).emit(event, body, (error: unknown, result: DraftReply) => {
      if (this.socket === socket) reply(error ? {error:'timeout'} : result);
    });
  }

  leaveDraft(): void {
    if (this.socket?.connected) this.socket.emit('draft:leave');
  }

  private readonly changes = new Subject<ResourceChange>();
  private retry?: ReturnType<typeof setTimeout>;
  private fallback?: ReturnType<typeof setInterval>;
  private readonly state = new BehaviorSubject<RealtimeConnectionState>({
    connected: false, reconnected: false, recovered: false,
    reason: 'not_started', changedAt: new Date().toISOString(),
  });

  constructor(private global: GlobalService, private tenantService: TenantService) {}

  private credentials() {
    return { url: this.global.url, tenantId: this.tenantService.tenant,
      token: this.global.consultationOnly ? '' : this.global.token };
  }

  isConnected(): boolean { return this.socket?.connected === true; }

  onConnectionState(): Observable<RealtimeConnectionState> {
    this.ensureConnected();
    return this.state.asObservable();
  }

  sessionKey(): string {
    const { url, tenantId, token } = this.credentials();
    return url && tenantId && token ? `${url}|${tenantId}|${token}` : '';
  }

  onResourceChanged(): Observable<ResourceChange> {
    this.ensureConnected();
    return this.changes.asObservable();
  }

  disconnect(): void {
    clearTimeout(this.retry);
    clearInterval(this.fallback);
    this.fallback = undefined;
    this.socket?.removeAllListeners();
    this.socket?.disconnect();
    this.socket = null;
    this.key = '';
    this.state.next({ connected: false, reconnected: false, recovered: false,
      reason: 'session_changed', changedAt: new Date().toISOString() });
  }

  ensureConnected(): void {
    const key = this.sessionKey();
    if (!key) { if (this.socket) this.disconnect(); return; }
    if (this.socket && this.key === key) {
      if (!this.socket.active) this.socket.connect();
      return;
    }
    this.disconnect();
    const { url, tenantId, token } = this.credentials();
    this.key = key;
    // A REST prefix such as /api is not a Socket.IO namespace.
    const socket = this.socket = io(new URL(url!, location.href).origin, {
      autoConnect: false, forceNew: true,
      auth: { tenantId, token, clientId: getRealtimeClientId() }, query: { tenantId },
    });
    let interrupted = false;
    const started = Date.now();
    const current = () => this.socket === socket && key === this.sessionKey();
    const signal = (resource: string, action: string) => {
      if (current()) this.changes.next({ tenantId, resource, action, occurredAt: new Date().toISOString() });
    };
    const unavailable = (reason: string, transient: boolean) => {
      if (!current()) return;
      interrupted = true;
      this.state.next({ connected: false, reconnected: false, recovered: false, reason, changedAt: new Date().toISOString() });
      if (!transient) {
        clearInterval(this.fallback);
        this.fallback = undefined;
        return;
      }
      // Socket.IO retries transport errors. Keep visible data usable when a
      // proxy allows HTTP but cannot establish the realtime connection.
      if (!this.fallback) this.fallback = setInterval(() => {
        if (!document.hidden && navigator.onLine !== false) signal('application', 'transport_unavailable');
      }, 45000);
    };
    socket.on('disconnect', reason => unavailable(reason, socket.active));
    socket.on('connect_error', error => {
      const retryable = (error as Error & { data?: { retryable?: boolean } }).data?.retryable === true;
      unavailable(error.message, socket.active || retryable);
      if (retryable && !socket.active) {
        clearTimeout(this.retry);
        this.retry = setTimeout(() => { if (current()) socket.connect(); }, 5000);
      }
    });
    socket.on('connect', () => {
      if (!current()) return;
      clearTimeout(this.retry);
      clearInterval(this.fallback);
      this.fallback = undefined;
      const reconnected = interrupted || Date.now() - started > 1500;
      interrupted = true;
      this.state.next({ connected: true, reconnected, recovered: socket.recovered === true, changedAt: new Date().toISOString() });
    });
    for (const event of ['draft:state', 'draft:closed']) {
      socket.on(event, data => { if (current() && data?.session) this.drafts.next(data); });
    }
    socket.on('resourceChanged', (data: ResourceChange) => {
      if (current() && data?.tenantId === tenantId && data.resource) this.changes.next(data);
    });
    socket.on('realtimeReady', () => signal('service_announcements', 'socket_ready'));
    socket.connect();
  }

  onResourceChanges(resources: string | string[]): Observable<ResourceChange> {
    const accepted = new Set(Array.isArray(resources) ? resources : [resources]);
    return this.onResourceChanged().pipe(
      filter((change) => accepted.has(change?.resource)),
    );
  }
}

export interface DraftChange { field: string; value: unknown; sequence: number; operator: string; }
export interface DraftReply { session?: string; changes?: DraftChange[]; sequence?: number; error?: string; }
