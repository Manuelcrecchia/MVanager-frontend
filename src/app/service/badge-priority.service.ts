import { Injectable, OnDestroy } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Subscription, firstValueFrom, timer } from 'rxjs';
import { GlobalService } from './global.service';
import { TenantService } from './tenant.service';
import { SocketService } from './soket.service';
import { BadgePriority, BadgeSource, BADGE_LABELS, highestBadgePriority } from '../shared/badge-priority';

export interface BadgePreferences {
  categories: { key: string; label: string; description: string }[];
  priorities: Record<string, BadgePriority>;
}
@Injectable({ providedIn: 'root' })
export class BadgePriorityService implements OnDestroy {
  categories: BadgePreferences['categories'] = [];
  private priorities: BadgePreferences['priorities'] = {};
  private session = '';
  private events?: Subscription;
  private polling?: Subscription;
  private pending?: Promise<void>;
  private version = 0;
  constructor(private http: HttpClient, private global: GlobalService, private tenant: TenantService, private socket: SocketService) {}
  ngOnDestroy(): void { this.events?.unsubscribe(); this.polling?.unsubscribe(); }
  private sessionKey(): string { return `${this.tenant.tenant}|${this.global.token}|${this.global.hasTenantFeature('badgePreferences')}`; }
  start(): void {
    const key = this.sessionKey();
    if (key === this.session) return;
    this.events?.unsubscribe(); this.polling?.unsubscribe();
    this.version++;
    this.session = key; this.priorities = {}; this.categories = []; this.pending = undefined;
    if (!this.global.token || !this.global.hasTenantFeature('badgePreferences')) return;
    void this.refresh().catch(() => {});
    this.events = this.socket.onResourceChanged().subscribe(event => {
      if (event?.resource === 'badge_preferences') void this.refresh().catch(() => {});
    });
    this.polling = timer(60_000, 60_000).subscribe(() => { this.start(); void this.refresh().catch(() => {}); });
  }
  refresh(): Promise<void> {
    const key = this.sessionKey();
    if (!this.global.token || !this.global.hasTenantFeature('badgePreferences')) return Promise.resolve();
    if (this.pending && this.session === key) return this.pending;
    const version = this.version;
    const pending = firstValueFrom(this.http.get<BadgePreferences>(this.global.url + 'admin/badge-preferences')).then(value => {
      if (key !== this.sessionKey() || version !== this.version) return;
      this.session = key; this.categories = value.categories; this.priorities = value.priorities;
    }).finally(() => { if (this.pending === pending) this.pending = undefined; });
    this.pending = pending;
    return pending;
  }
  async save(priorities: BadgePreferences['priorities']): Promise<void> {
    const key = this.sessionKey();
    const version = ++this.version;
    const value = await firstValueFrom(this.http.post<{ priorities: BadgePreferences['priorities'] }>(this.global.url + 'admin/badge-preferences', { priorities }));
    if (key === this.sessionKey() && version === this.version) { this.version++; this.session = key; this.priorities = value.priorities; }
  }
  snapshot(): BadgePreferences['priorities'] { return this.session === this.sessionKey() ? { ...this.priorities } : {}; }
  priority(sources: BadgeSource[]): BadgePriority { return highestBadgePriority(sources, this.snapshot()); }
  classFor(sources: BadgeSource[]): string { return `badge ms-1 mv-badge-priority mv-priority-${this.priority(sources)}`; }
  label(category: string): string { return BADGE_LABELS[this.priority([{ category, count: 1 }])]; }
}
