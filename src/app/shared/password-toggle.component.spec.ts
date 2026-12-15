import { Component, ViewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { PasswordToggleComponent } from './password-toggle.component';

@Component({
  standalone: true, imports: [FormsModule, PasswordToggleComponent],
  template: `<form (ngSubmit)="submits = submits + 1"><input #secret id="test-secret" name="secret" type="password" autocomplete="current-password" [(ngModel)]="value" [disabled]="disabled"><app-password-toggle [input]="secret"></app-password-toggle></form>`,
})
class PasswordToggleHost {
  value = 'Synthetic!123'; disabled = false; submits = 0;
  @ViewChild(PasswordToggleComponent) toggle!: PasswordToggleComponent;
}

describe('Password visibility control', () => {
  async function setup() {
    await TestBed.configureTestingModule({ imports: [PasswordToggleHost] }).compileComponents();
    const fixture = TestBed.createComponent(PasswordToggleHost);
    fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    return { fixture, host: fixture.componentInstance, input: fixture.nativeElement.querySelector('input') as HTMLInputElement, button: fixture.nativeElement.querySelector('button') as HTMLButtonElement };
  }
  it('starts masked and exposes an accessible, font-independent control', async () => {
    const {fixture,input,button}=await setup();
    expect(input.type).toBe('password');
    expect(button.type).toBe('button');
    expect(button.getAttribute('aria-controls')).toBe(input.id);
    expect(button.getAttribute('aria-label')).toBe('Mostra password');
    expect(button.querySelector('svg')).not.toBeNull();
    fixture.destroy();
  });
  it('toggles without changing the model, caret, autocomplete or submitting', async () => {
    const {fixture,host,input,button}=await setup();
    input.focus(); input.setSelectionRange(3,5); button.click(); fixture.detectChanges();
    expect(input.type).toBe('text'); expect(input.value).toBe(host.value);
    expect(input.selectionStart).toBe(3); expect(input.selectionEnd).toBe(5);
    expect(input.autocomplete).toBe('current-password'); expect(host.submits).toBe(0);
    expect(button.getAttribute('aria-label')).toBe('Nascondi password');
    button.click();fixture.detectChanges();expect(input.type).toBe('password');fixture.destroy();
  });
  it('cannot reveal a disabled field', async () => {
    const {fixture,host,input,button}=await setup();
    host.disabled=true;fixture.detectChanges();await fixture.whenStable();fixture.detectChanges();
    expect(button.disabled).toBeTrue();host.toggle.toggle();expect(input.type).toBe('password');fixture.destroy();
  });
  it('remasks before submission without changing the password', async () => {
    const {fixture,host,input,button}=await setup();button.click();
    fixture.nativeElement.querySelector('form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));
    expect(input.type).toBe('password');expect(input.value).toBe(host.value);expect(host.submits).toBe(1);fixture.destroy();
  });
  it('remasks when the document is hidden and when the control is destroyed', async () => {
    const {fixture,host,input,button}=await setup();button.click();
    spyOnProperty(document,'hidden','get').and.returnValue(true);
    document.dispatchEvent(new Event('visibilitychange'));expect(input.type).toBe('password');
    host.toggle.toggle();expect(input.type).toBe('text');fixture.destroy();expect(input.type).toBe('password');
  });
});
