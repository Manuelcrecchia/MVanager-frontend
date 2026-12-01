import { GlobalService } from './global.service';
import { InvoicesComponent } from '../admin/invoices/invoices.component';
import { AccountingComponent } from '../admin/accounting/accounting.component';
import { RiepilogoPresenzeEditabileComponent } from '../admin/riepilogo-presenze-editabile/riepilogo-presenze-editabile.component';

describe('Runtime permission checks', () => {
  const check = (grants: string[], catalog: any, key: string) =>
    GlobalService.prototype.hasPermission.call({ permissions: grants, tenantConfig: { permissions: catalog } } as any, key);

  it('treats an empty published catalogue as no available permissions', () => {
    expect(check(['QUOTES_VIEW'], { permissions: [] }, 'QUOTES_VIEW')).toBeFalse();
  });

  it('expands only available grants and respects explicit exclusions', () => {
    const catalog = {
      permissions: ['QUOTES_MANAGE', 'QUOTES_VIEW'],
      permissionDependencies: { QUOTES_MANAGE: { permissions: ['QUOTES_VIEW'] } },
    };
    expect(check(['QUOTES_MANAGE'], catalog, 'QUOTES_VIEW')).toBeTrue();
    expect(check(['QUOTES_VIEW'], catalog, 'QUOTES_MANAGE')).toBeFalse();
    expect(check(['QUOTES_MANAGE'], { ...catalog, permissions: ['QUOTES_VIEW'] }, 'QUOTES_VIEW')).toBeFalse();
    expect(check(['QUOTES_VIEW'], { ...catalog, disabledPermissions: ['QUOTES_VIEW'] }, 'QUOTES_VIEW')).toBeFalse();
  });

  it('reuses dependency expansion and invalidates on grant, token and published catalogue changes', () => {
    const dependencyRead = jasmine.createSpy().and.returnValue({ permissions: ['VIEW'] });
    const dependencies = Object.defineProperty({}, 'MANAGE', { get: dependencyRead });
    const subject: any = { permissions: ['MANAGE'], token: 'session-a', tenantConfig: { permissions: {
      permissions: ['MANAGE', 'VIEW'], permissionDependencies: dependencies,
    } } };
    const allowed = (key: string) => GlobalService.prototype.hasPermission.call(subject, key);
    expect(allowed('VIEW')).toBeTrue();
    const initialReads = dependencyRead.calls.count();
    for (let index = 0; index < 12000; index++) expect(allowed('VIEW')).toBeTrue();
    expect(dependencyRead.calls.count()).toBe(initialReads);
    // Also cover a caller changing the grants in place, rather than via the setter.
    subject.permissions[0] = 'VIEW';
    expect(allowed('MANAGE')).toBeFalse();
    subject.permissions = ['MANAGE'];
    expect(allowed('MANAGE')).toBeTrue();
    subject.token = 'session-b';
    expect(allowed('VIEW')).toBeTrue();
    expect(dependencyRead.calls.count()).toBeGreaterThan(initialReads);
    subject.tenantConfig = { permissions: { permissions: ['MANAGE', 'VIEW'],
      permissionDependencies: dependencies, disabledPermissions: ['VIEW'] } };
    expect(allowed('VIEW')).toBeFalse();
    expect(allowed('MANAGE')).toBeFalse();
    subject.tenantConfig = { permissions: { permissions: [] } };
    expect(allowed('VIEW')).toBeFalse();
  });

  it('keeps transitive prerequisites, legacy replacements and cyclic rejection', () => {
    const catalog = { permissions: ['EDIT', 'VIEW', 'BASE', 'LOOP'],
      permissionReplacements: { LEGACY: ['EDIT'] },
      permissionDependencies: { EDIT: { permissions: ['VIEW'] }, VIEW: { permissions: ['BASE'] }, LOOP: { permissions: ['LOOP'] } } };
    expect(check(['LEGACY'], catalog, 'BASE')).toBeTrue();
    expect(check(['LEGACY'], { ...catalog, disabled: ['BASE'] }, 'EDIT')).toBeFalse();
    expect(check(['LOOP'], catalog, 'LOOP')).toBeFalse();
    expect(check([], catalog, 'BASE')).toBeFalse();
  });

  it('does not submit writes from read-only invoice, accounting and attendance pages', async () => {
    const readonly: any = { canManage: false, canTransmitInvoice: () => false, canStartMutation: (InvoicesComponent.prototype as any).canStartMutation };
    // No HTTP service is provided: each action must stop before attempting a write.
    InvoicesComponent.prototype.save.call(readonly);
    InvoicesComponent.prototype.send.call(readonly);
    InvoicesComponent.prototype.saveDdt.call(readonly);
    await InvoicesComponent.prototype.registerPayment.call(readonly);
    AccountingComponent.prototype.saveAccount.call(readonly);
    AccountingComponent.prototype.saveManualEntry.call(readonly);
    RiepilogoPresenzeEditabileComponent.prototype.onCellaChange.call(readonly, {}, 0);
    await RiepilogoPresenzeEditabileComponent.prototype.salvaNotaSingola.call(readonly, {}, 'nota');
    expect(InvoicesComponent.prototype.canEdit.call(readonly)).toBeFalse();
  });

  it('allows invoice editing independently from SdI transmission and settings', () => {
    const global = { hasPermission: jasmine.createSpy('hasPermission').and.callFake(key => key === 'INVOICES_MANAGE') };
    const invoices = Object.assign(Object.create(InvoicesComponent.prototype), { global, selected: { type: 'TD01' } });
    expect(invoices.canEdit()).toBeTrue();
    expect(invoices.canTransmitInvoice()).toBeFalse();
    expect(invoices.canManageInvoiceSettings).toBeFalse();
    expect(invoices.canDeleteDrafts).toBeFalse();
    expect(invoices.canSelectInvoiceType('TD04')).toBeFalse();
  });
});
