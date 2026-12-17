import { CommonModule } from '@angular/common';
import { Component, NgZone, OnDestroy, OnInit } from '@angular/core';
import { ChildrenOutletContexts } from '@angular/router';
import { Subscription } from 'rxjs';
import { GlobalService } from '../service/global.service';
import { SocketService, DraftChange } from '../service/soket.service';
import { Editor, editorFor } from './editors';

@Component({
  selector: 'app-shared-editing', standalone: true, imports: [CommonModule],
  template: `
    <aside *ngIf="status" role="status" aria-live="polite" [class.warning]="warning" class="shared-editing">
      <span class="dot"></span>{{status}}
    </aside>`,
  styles: [`
    .shared-editing {position:fixed; z-index:1050; inset:auto auto calc(12px + env(safe-area-inset-bottom)) 12px;
      display:flex; align-items:center; gap:8px; max-width:calc(100vw - 24px); pointer-events:none; padding:7px 12px;
      border-radius:16px; background:#123856; color:white; box-shadow:0 2px 9px #102e4826; font:500 13px/1.35 system-ui}
    .dot {flex:none; width:8px; height:8px; border-radius:50%; background:#65e8c1}
    .warning {background:#773b08} .warning .dot {background:#ffe0a2}
  `]
})
export class SharedEditingComponent implements OnInit, OnDestroy {
  status = '';
  warning = false;
  private readonly subs = new Subscription();
  private page: any;
  private key = '';
  private session = '';
  private generation = 0;
  private connected = false;
  private account = '';
  private timer?: ReturnType<typeof setTimeout>;
  private presence?: ReturnType<typeof setTimeout>;
  private baseline = new Map<string,string>();
  private pending = new Map<string,string>();
  private inFlight = new Map<string,number>();
  private lastSequence = 0;
  private inputTask?: ReturnType<typeof setTimeout>;
  private paused = false;
  private readonly events = ['input','change','click','drop','pointerup','keyup','compositionend'];

  constructor(private contexts: ChildrenOutletContexts, private socket: SocketService,
    private global: GlobalService, private zone: NgZone) {}

  ngOnInit(): void {
    this.subs.add(this.socket.onConnectionState().subscribe(state => {
      if (state.connected === this.connected) return;
      this.connected = state.connected;
      this.reset();
      this.detect();
    }));
    this.subs.add(this.socket.draftEvents.subscribe(event => this.zone.run(() => {
      if (event.session !== this.session || !this.active()) return;
      if (event.reason) {
        this.session = '';
        this.paused = true;
        const clean = !this.pending.size && !this.inFlight.size && !this.inputTask;
        this.pending.clear();
        this.inFlight.clear();
        const generation = this.generation;
        if (event.reason === 'changed' && clean && this.page.acceptSharedSave) {
          this.show('Verifica del salvataggio…');
          void this.page.acceptSharedSave().catch(() => false).then((ok: boolean) => {
            if (generation !== this.generation) return;
            if (ok) this.detect();
            else this.show('Scheda aggiornata sul server · Riapri per aggiornare', true);
          });
        } else this.show(event.reason === 'changed' ? 'Scheda aggiornata sul server · Riapri per aggiornare' :
          'Condivisione interrotta', true);
      } else this.receive(event.changes || [], true);
    })));
    // Read the model after Angular has applied the user's change. Programmatic
    // loads, offline restoration and socket writes never publish a form snapshot.
    this.zone.runOutsideAngular(() => {
      for (const name of this.events) document.addEventListener(name, this.markInput, true);
    });
    this.subs.add(this.zone.onStable.subscribe(() => this.detect()));
    this.detect();
  }

  private markInput = (event: Event) => {
    if (!event.isTrusted || this.inputTask) return;
    // Angular may report stability between two handlers for a single DOM
    // event. Read only once, after all ngModelChange handlers have completed.
    this.inputTask = setTimeout(() => {
      this.inputTask = undefined;
      this.detect(true);
    }, 0);
  };

  private currentPage(): any {
    if (this.global.consultationOnly || !this.global.token) return;
    let contexts = this.contexts;
    let page: any;
    for (;;) {
      const current = contexts.getContext('primary');
      if (!current?.outlet?.isActivated) break;
      page = current.outlet.component;
      contexts = current.children;
    }
    return page?.embeddedEditor || page;
  }

  private active(): Editor | undefined {
    if (!this.page || this.page !== this.currentPage() || this.account !== this.socket.sessionKey()) return;
    const editor = editorFor(this.page);
    return editor?.key === this.key ? editor : undefined;
  }

  private detect(input = false): void {
    if (this.inputTask) return;
    const page = this.currentPage();
    const editor = editorFor(page);
    if (!editor?.id || !editor.fields.size) {
      if (this.page) this.reset();
      return;
    }
    if (this.page !== page || editor.key !== this.key || this.account !== this.socket.sessionKey()) {
      this.reset();
      this.page = page;
      this.key = editor.key;
      this.account = this.socket.sessionKey();
      this.snapshot(editor,false);
      if (this.connected) this.join(editor);
      else this.show('Offline · Modifiche solo su questo dispositivo',true);
      return;
    }
    if (!this.connected || this.paused) return;
    this.snapshot(editor,input);
    this.schedule();
  }

  private join({kind,id,revision,occurrence}: Editor): void {
    const generation = ++this.generation;
    this.paused = false;
    this.lastSequence = 0;
    this.socket.draftRequest('draft:join',{kind,id,revision,occurrence}, result => {
      if (this.generation !== generation || !this.active()) return;
      if (!result.session) {
        this.paused = true;
        this.pending.clear();
        if (result.error !== 'denied') this.show('Condivisione temporaneamente non disponibile',true);
        return;
      }
      this.session = result.session;
      this.receive(result.changes || [], false);
      this.schedule();
    });
  }

  private snapshot(editor: Editor, send: boolean): void {
    const latest = new Map<string,string>();
    editor.fields.forEach((field,key) => {
      const value = JSON.stringify(field.read() ?? null);
      latest.set(key,value);
      if (send && this.baseline.has(key) && value !== this.baseline.get(key)) this.pending.set(key,value);
    });
    this.baseline = latest;
  }

  private schedule(): void {
    if (this.timer || !this.session || !this.pending.size) return;
    this.zone.runOutsideAngular(() => this.timer = setTimeout(() => {
      this.timer = undefined;
      if (!this.active() || !this.session || !this.pending.size) return;
      const session = this.session;
      const changes = [...this.pending].slice(0,128).map(([field,value]) => ({field,value:JSON.parse(value)}));
      for (const {field} of changes) {
        this.pending.delete(field);
        this.inFlight.set(field, (this.inFlight.get(field) || 0) + 1);
      }
      this.socket.draftRequest('draft:patch',{session,changes}, result => {
        if (this.session !== session) return;
        for (const {field} of changes) {
          const left = (this.inFlight.get(field) || 1) - 1;
          if (left) this.inFlight.set(field,left);
          else this.inFlight.delete(field);
        }
        if (result.error) {
          this.show(result.error === 'changed' ? 'Scheda aggiornata sul server · Riapri per aggiornare' :
            'Modifica non condivisa · Controlla la connessione o il contenuto',true);
        } else {
          this.lastSequence = Math.max(this.lastSequence, result.sequence || 0);
          this.show('Modifica condivisa');
        }
      });
      this.schedule();
    },110));
  }

  private receive(changes: DraftChange[], live: boolean): void {
    let editor = this.active();
    if (!editor) return;
    if (this.inputTask) this.snapshot(editor,true);
    let author = '', label = '';
    for (const item of changes) {
      if (item.sequence <= this.lastSequence) continue;
      this.lastSequence = item.sequence;
      // Room work and acknowledgements are ordered on the same connection.
      // An incoming write before our acknowledgement precedes our own write.
      if (this.pending.has(item.field) || this.inFlight.has(item.field)) continue;
      const field = editor.fields.get(item.field);
      if (!field) continue;
      field.write(item.value);
      author = item.operator;
      label = field.label;
      // A type, calculated value or visibility rule can change available fields.
      editor = this.active();
      if (!editor) return;
    }
    this.snapshot(editor,false);
    if (!author || !live) { this.show(author ? 'Bozza condivisa · Modifiche da salvare' : 'Modifica condivisa'); return; }
    this.show(author+' sta scrivendo'+(label ? ' · '+label : ''));
    this.presence = setTimeout(() => this.show('Modifica condivisa'),2400);
  }

  private show(message: string, warning = false): void {
    clearTimeout(this.presence);
    if (this.status === message && warning === this.warning) return;
    this.zone.run(() => { this.status = message; this.warning = warning; });
  }

  private reset(): void {
    if (this.page) this.socket.leaveDraft();
    this.generation++;
    clearTimeout(this.timer);
    this.timer = undefined;
    this.page = undefined;
    this.key = this.session = this.account = '';
    this.pending.clear();
    this.inFlight.clear();
    this.baseline.clear();
    this.paused = false;
    this.show('');
  }

  ngOnDestroy(): void {
    clearTimeout(this.inputTask);
    this.subs.unsubscribe();
    for (const name of this.events) document.removeEventListener(name,this.markInput,true);
    this.reset();
  }
}
