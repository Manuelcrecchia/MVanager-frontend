import { AfterViewInit, Component, HostListener, Input, OnDestroy } from '@angular/core';

@Component({
  selector: 'app-password-toggle',
  standalone: true,
  template: `
    <button type="button" class="mv-password-toggle"
      [disabled]="!input || input.disabled"
      [attr.aria-label]="visible ? 'Nascondi password' : 'Mostra password'"
      [attr.title]="visible ? 'Nascondi password' : 'Mostra password'"
      [attr.aria-controls]="input ? input.id : null"
      (pointerdown)="$event.preventDefault()" (click)="toggle()">
      <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none">
        <path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Z" />
        <circle cx="12" cy="12" r="3" />
        <path d="M3 3l18 18" [attr.visibility]="visible ? 'visible' : 'hidden'" />
      </svg>
    </button>`,
  styles: [`
    :host { position: absolute; right: 4px; top: 50%; transform: translateY(-50%); display: block; z-index: 3; }
    :host([inline]) { position: static; transform: none; }
    .mv-password-toggle { display: grid !important; place-items: center; width: 44px !important; min-width: 44px !important; max-width: 44px !important; height: 44px !important; min-height: 44px !important; margin: 0 !important; padding: 10px !important; border: 0 !important; border-radius: 8px; background: transparent !important; color: inherit; line-height: 1; cursor: pointer; touch-action: manipulation; box-shadow: none !important; }
    .mv-password-toggle:hover { background: rgba(15, 23, 42, .07) !important; }
    .mv-password-toggle:focus-visible { outline: 3px solid #0d6efd !important; outline-offset: 1px; }
    .mv-password-toggle:disabled { opacity: .5; cursor: default; }
    svg { display: block; width: 24px !important; height: 24px !important; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; pointer-events: none; }
  `],
})
export class PasswordToggleComponent implements AfterViewInit, OnDestroy {
  @Input({ required: true }) input!: HTMLInputElement;
  private form: HTMLFormElement | null = null;
  get visible(): boolean { return this.input?.type === 'text'; }

  ngAfterViewInit(): void {
    this.hide();
    this.form = this.input.form;
    this.form?.addEventListener('submit', this.hide, true);
  }

  toggle(): void {
    if (!this.input || this.input.disabled) return;
    const focused = document.activeElement === this.input;
    const start = this.input.selectionStart, end = this.input.selectionEnd;
    this.input.type = this.visible ? 'password' : 'text';
    if (focused && start !== null && end !== null) this.input.setSelectionRange(start, end);
  }

  private readonly hide = (): void => { if (this.input) this.input.type = 'password'; };

  @HostListener('document:visibilitychange')
  onVisibilityChange(): void { if (document.hidden) this.hide(); }

  ngOnDestroy(): void {
    this.form?.removeEventListener('submit', this.hide, true);
    this.hide();
  }
}
