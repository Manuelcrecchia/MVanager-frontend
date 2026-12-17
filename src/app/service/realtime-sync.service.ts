import { Injectable, NgZone } from '@angular/core';
import { ChildrenOutletContexts, NavigationEnd, Router } from '@angular/router';
import { Subscription, filter } from 'rxjs';
import { SocketService, ResourceChange, RealtimeConnectionState } from './soket.service';
import { GlobalService } from './global.service';
import { getRealtimeClientId } from './realtime-client-id';
import { ServiceAnnouncementService } from './service-announcement.service';
import { isRealtimeView, RealtimeView } from './realtime-view';
import { AgendaWidgetService } from './agenda-widget.service';

@Injectable({ providedIn: 'root' })
export class RealtimeSyncService {
  private routeSubscription?: Subscription;
  private socketSubscription?: Subscription;
  private connectionSubscription?: Subscription;
  private socketSessionKey = '';
  private refreshTimer?: ReturnType<typeof setTimeout>;
  private pendingViews = new Map<RealtimeView, Set<string>>();
  private flushing = false;
  private hiddenAt = 0;
  private browserListenersInstalled = false;

  constructor(
    private router: Router,
    private socket: SocketService,
    private global: GlobalService,
    private zone: NgZone,
    private serviceAnnouncements: ServiceAnnouncementService,
    private outletContexts: ChildrenOutletContexts,
    private agendaWidget: AgendaWidgetService,
  ) {}

  start(): void {
    if (this.routeSubscription) return;
    this.routeSubscription = this.router.events
      .pipe(filter((event): event is NavigationEnd => event instanceof NavigationEnd))
      .subscribe(() => {
        this.prunePendingViews();
        this.bindCurrentSession();
      });
    this.global.sessionChanges.subscribe(() => this.bindCurrentSession());
    this.installBrowserRecoveryListeners();
    this.bindCurrentSession();
  }

  private bindCurrentSession(): void {
    const key = this.socket.sessionKey();
    if (key !== this.socketSessionKey) {
      this.pendingViews.clear();
      clearTimeout(this.refreshTimer);
      this.refreshTimer = undefined;
    }
    if (!key) {
      this.socketSubscription?.unsubscribe();
      this.connectionSubscription?.unsubscribe();
      this.socketSubscription = undefined;
      this.connectionSubscription = undefined;
      this.socketSessionKey = '';
      this.socket.disconnect();
      return;
    }
    if (key === this.socketSessionKey && this.socketSubscription) return;
    this.socketSubscription?.unsubscribe();
    this.connectionSubscription?.unsubscribe();
    this.socketSessionKey = key;
    this.socketSubscription = this.socket.onResourceChanged().subscribe((change) => {
      this.zone.run(() => this.handleChange(change));
    });
    this.connectionSubscription = this.socket.onConnectionState().subscribe((state) => {
      this.zone.run(() => this.handleConnectionState(state));
    });
  }

  private handleConnectionState(state: RealtimeConnectionState): void {
    if (state.connected && state.reconnected) {
      this.requestConsistencyRefresh('reconnected');
    }
  }

  private handleChange(change: ResourceChange): void {
    if (change?.resource === 'appointments') void this.agendaWidget.refresh(true);
    if (!change?.resource) return;
    if (change.resource === 'service_announcements') {
      const apps = Array.isArray(change.metadata?.['apps'])
        ? change.metadata?.['apps']
        : [];
      if (!apps.length || apps.includes('mvanager')) {
        void this.serviceAnnouncements.showAfterLogin();
      }
      return;
    }
    this.queueViews(change.resource, change.originClientId === getRealtimeClientId());
  }

  requestConsistencyRefresh(_reason = 'manual_consistency_check'): void {
    void this.agendaWidget.refresh();
    this.queueViews('application');
  }

  private installBrowserRecoveryListeners(): void {
    if (this.browserListenersInstalled || typeof window === 'undefined' || typeof document === 'undefined') return;
    this.browserListenersInstalled = true;
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.hiddenAt = Date.now();
        return;
      }
      this.bindCurrentSession();
      this.socket.ensureConnected();
      if (this.hiddenAt && Date.now() - this.hiddenAt >= 30_000) {
        this.requestConsistencyRefresh('app_resumed');
      }
      this.hiddenAt = 0;
    });
    window.addEventListener('online', () => {
      this.bindCurrentSession();
      this.socket.ensureConnected();
      this.requestConsistencyRefresh('network_restored');
    });
  }

  private activeViews(): RealtimeView[] {
    const views: RealtimeView[] = [];
    let contexts = this.outletContexts;
    while (contexts) {
      const context = contexts.getContext('primary');
      if (!context?.outlet?.isActivated) break;
      const component: unknown = context.outlet.component;
      if (isRealtimeView(component)) views.push(component);
      contexts = context.children;
    }
    return views;
  }

  private prunePendingViews(): void {
    const active = new Set(this.activeViews());
    for (const view of this.pendingViews.keys()) if (!active.has(view)) this.pendingViews.delete(view);
  }

  private queueViews(resource: string, own = false): void {
    if (!this.global.token || this.global.consultationOnly) return;
    for (const view of this.activeViews()) {
      if (!view.realtimeResources.length || (own && !view.realtimeIncludeOwnChanges)) continue;
      if (resource !== 'application' && (view.realtimeHandledLocally || !view.realtimeResources.includes(resource))) continue;
      const resources = this.pendingViews.get(view) ?? new Set<string>();
      resources.add(resource);
      this.pendingViews.set(view, resources);
    }
    if (!this.refreshTimer && this.pendingViews.size) this.scheduleFlush(120);
  }

  private scheduleFlush(delay: number): void {
    this.refreshTimer = setTimeout(() => {
      this.refreshTimer = undefined;
      void this.flushViews();
    }, delay);
  }

  private async flushViews(): Promise<void> {
    if (this.flushing) return;
    this.flushing = true;
    const session = this.socketSessionKey;
    try {
      this.prunePendingViews();
      for (const [view, resources] of [...this.pendingViews]) {
        if (!this.global.token || session !== this.socketSessionKey) break;
        if (!this.pendingViews.delete(view) || !this.activeViews().includes(view)) continue;
        try {
          const result = await view.refreshRealtimeData(resources);
          if (result === false && session === this.socketSessionKey && this.activeViews().includes(view)) {
            const pending = this.pendingViews.get(view) ?? new Set<string>();
            resources.forEach(resource => pending.add(resource));
            this.pendingViews.set(view, pending);
          }
        } catch (error) {
          console.warn('[Realtime] Data refresh failed', error);
        }
      }
    } finally {
      this.flushing = false;
      if (this.pendingViews.size && !this.refreshTimer) this.scheduleFlush(1000);
    }
  }
}
