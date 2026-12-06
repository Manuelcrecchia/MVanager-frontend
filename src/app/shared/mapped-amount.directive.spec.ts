import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { By } from '@angular/platform-browser';
import { MappedAmountDirective } from './mapped-amount.directive';

@Component({
  standalone: true,
  imports: [FormsModule, MappedAmountDirective],
  template: '<input appMappedAmount [(ngModel)]="amount">',
})
class AmountInputFixture {
  amount: number | string | null = 12;
}

describe('MappedAmountDirective', () => {
  it('preserves partial decimals and caret during an equivalent model update, then formats on blur', async () => {
    const fixture = TestBed.createComponent(AmountInputFixture);
    fixture.detectChanges();
    await fixture.whenStable();
    const input: HTMLInputElement = fixture.nativeElement.querySelector('input');
    const accessor = fixture.debugElement.query(By.directive(MappedAmountDirective)).injector.get(MappedAmountDirective);
    input.dispatchEvent(new Event('focus'));
    for (const text of ['0,0','0,','1000.','1000,5']) {
      input.value = text;
      input.setSelectionRange(1,1);
      accessor.writeValue(Number(text.replace(',','.')));
      expect(input.value).toBe(text);
      expect(input.selectionStart).toBe(1);
    }
    input.value = '';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    await fixture.whenStable();
    expect(input.value).toBe('');
    expect(fixture.componentInstance.amount).toBe('');
    input.value = '1000.50';
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new Event('blur'));
    expect(input.value).toBe('1000,50');
    accessor.writeValue(25);
    expect(input.value).toBe('25,00');
  });
  it('formats amounts on load and on blur while keeping the model value', async () => {
    const fixture = TestBed.createComponent(AmountInputFixture);
    fixture.detectChanges();
    await fixture.whenStable();
    const input: HTMLInputElement = fixture.nativeElement.querySelector('input');
    expect(input.value).toBe('12,00');
    expect(fixture.componentInstance.amount).toBe(12);

    input.value = '20,5';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    await fixture.whenStable();
    expect(input.value).toBe('20,5');

    input.dispatchEvent(new Event('blur'));
    expect(input.value).toBe('20,50');
    expect(fixture.componentInstance.amount).toBe('20,5');

    fixture.componentInstance.amount = null;
    fixture.detectChanges();
    await fixture.whenStable();
    expect(input.value).toBe('');
  });
});
