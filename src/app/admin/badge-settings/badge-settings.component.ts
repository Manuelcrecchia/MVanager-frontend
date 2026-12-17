import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { BadgePriorityService, BadgePreferences } from '../../service/badge-priority.service';
import { BadgePriorityDirective } from '../../shared/badge-priority.directive';

@Component({ selector: 'app-badge-settings', standalone: true, imports: [CommonModule, FormsModule, BadgePriorityDirective],
  template: `<section class="standard-management-page">
    <header class="mv-entity-toolbar"><div class="mv-entity-toolbar__title"><h1>Importanza badge</h1></div><div class="mv-entity-toolbar__controls"><button type="button" class="mv-toolbar-back mv-back-button" (click)="back()"><span class="mv-back-button__icon" aria-hidden="true">←</span> <span>Torna indietro</span></button></div></header>
    <div class="badge-settings-panel">
      <p>Scegli l’importanza degli avvisi per il tuo profilo in questa azienda. Le tue scelte si ritrovano anche sugli altri dispositivi.</p>
      <p>Verde: bassa · Giallo: media · Rosso: alta. Un gruppo mostra il colore dell’avviso più importante presente. Le categorie partono tutte da Alta.</p>
      <p *ngIf="loading" role="status">Caricamento…</p><p *ngIf="error" class="alert alert-danger" role="alert">{{error}}</p><p *ngIf="success" class="alert alert-success" role="status">Preferenze salvate.</p>
      <div *ngFor="let category of badges.categories" class="badge-settings-row">
        <label [for]="'importance-'+category.key"><strong>{{category.label}}</strong><small *ngIf="category.description">{{category.description}}</small></label>
        <select class="form-select" [id]="'importance-'+category.key" [attr.aria-label]="'Importanza: '+category.label" [(ngModel)]="priorities[category.key]" (ngModelChange)="success=false" [disabled]="loading||saving">
          <option value="low">Bassa · Verde</option><option value="medium">Media · Giallo</option><option value="high">Alta · Rosso</option>
        </select>
        <span [class.mv-priority-low]="priorities[category.key]==='low'" [class.mv-priority-medium]="priorities[category.key]==='medium'" [class.mv-priority-high]="priorities[category.key]==='high'" class="badge mv-badge-priority">{{priorities[category.key]==='low'?'Bassa':priorities[category.key]==='medium'?'Media':'Alta'}}</span>
      </div>
      <p *ngIf="!loading&&!badges.categories.length&&!error">Nessuna categoria disponibile per il tuo profilo.</p>
      <div class="badge-settings-actions"><button type="button" class="btn btn-outline-secondary" (click)="reset()" [disabled]="loading||saving">Imposta tutte su Alta</button><button type="button" class="btn btn-primary" (click)="save()" [disabled]="loading||saving||!badges.categories.length">{{saving?'Salvataggio…':'Salva preferenze'}}</button></div>
    </div>
  </section>`,
  styles: [`.badge-settings-panel{max-width:1000px;margin:24px auto;padding:24px;background:var(--mv-surface,#fff);border-radius:var(--mv-radius-surface,20px);color:var(--mv-ink)}.badge-settings-row{display:grid;grid-template-columns:1fr minmax(170px,220px) 65px;align-items:center;gap:16px;padding:16px 0;border-bottom:1px solid #dfe5ec}.badge-settings-row label{margin:0}.badge-settings-row small{display:block;color:var(--mv-muted);margin-top:4px}.badge-settings-actions{display:flex;justify-content:flex-end;gap:12px;flex-wrap:wrap;margin-top:24px}@media(max-width:600px){.badge-settings-panel{margin:12px;padding:16px}.badge-settings-row{grid-template-columns:1fr 65px}.badge-settings-row label{grid-column:1/-1}.badge-settings-row select{min-height:44px}.badge-settings-actions button{width:100%;min-height:44px}}`]
})
export class BadgeSettingsComponent implements OnInit {
  priorities: BadgePreferences['priorities'] = {};
  loading = true; saving = false; error = ''; success = false;
  constructor(public badges: BadgePriorityService, private router: Router) {}
  readonly realtimeResources = ['badge_preferences'];
  private saved = '';
  async refreshRealtimeData(): Promise<boolean | void> {
    if (this.loading || this.saving || JSON.stringify(this.priorities) !== this.saved) return false;
    await this.badges.refresh();
    if (this.saving || JSON.stringify(this.priorities) !== this.saved) return false;
    this.priorities = this.badges.snapshot();
    this.saved = JSON.stringify(this.priorities);
  }
  async ngOnInit(): Promise<void> {
    try { this.badges.start(); await this.badges.refresh(); this.priorities = this.badges.snapshot(); this.saved = JSON.stringify(this.priorities); }
    catch (error: any) { this.error = error?.error?.error || 'Impossibile caricare le preferenze. Riapri la pagina per riprovare.'; }
    finally { this.loading = false; }
  }
  back(): void { void this.router.navigateByUrl('/homeAdmin'); }
  reset(): void { for (const category of this.badges.categories) this.priorities[category.key] = 'high'; this.success = false; }
  async save(): Promise<void> {
    this.saving = true; this.error = ''; this.success = false;
    try { await this.badges.save(this.priorities); this.saved = JSON.stringify(this.priorities); this.success = true; }
    catch (error: any) { this.error = error?.error?.error || 'Impossibile salvare le preferenze. Riprova.'; }
    finally { this.saving = false; }
  }
}
