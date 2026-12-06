import { Component, Inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
export type DocumentConflictAction = 'replace' | 'keep-both' | 'skip';
export interface DocumentConflictChoice { action: DocumentConflictAction; applyToAll: boolean; }
@Component({
  standalone: true, imports: [CommonModule, FormsModule, MatDialogModule],
  template: `<h2 mat-dialog-title>File già presente</h2><mat-dialog-content><p>Nella cartella <strong>{{ data.folder || 'principale' }}</strong> esiste già <strong>{{ data.name }}</strong>.</p><p *ngIf="!data.canReplace">Questo elemento è protetto, è una cartella oppure esistono più file omonimi: puoi mantenere una nuova copia rinominata o saltare il file.</p><p *ngIf="data.canReplace">Sostituisci aggiorna il documento esistente, mantenendo i suoi collegamenti e le regole di condivisione. Mantieni entrambi aggiunge un numero al nome, ad esempio Documento (1).pdf.</p><label><input type="checkbox" [(ngModel)]="applyToAll" /> Applica la scelta a tutti i conflitti di questo caricamento</label></mat-dialog-content><mat-dialog-actions><button type="button" class="btn btn-outline-danger" [disabled]="!data.canReplace" (click)="choose('replace')">Sostituisci</button><button type="button" class="btn btn-primary" (click)="choose('keep-both')">Mantieni entrambi</button><button type="button" class="btn btn-light" (click)="choose('skip')">Salta</button></mat-dialog-actions>`,
  styles: [`mat-dialog-content { overflow-wrap: anywhere; } label { display: flex; align-items: flex-start; gap: 10px; padding: 12px 0; } input { flex: 0 0 1em; width: 1em; height: 1em; margin-top: 4px; } mat-dialog-actions { gap: 8px; padding: 12px 24px 24px; flex-wrap: wrap; } button { white-space: normal; }`],
})
export class DocumentConflictDialogComponent {
  applyToAll = false;
  constructor(@Inject(MAT_DIALOG_DATA) public data: { name: string; folder: string; canReplace: boolean }, private ref: MatDialogRef<DocumentConflictDialogComponent>) {}
  choose(action: DocumentConflictAction): void { this.ref.close({ action, applyToAll: this.applyToAll }); }
}
