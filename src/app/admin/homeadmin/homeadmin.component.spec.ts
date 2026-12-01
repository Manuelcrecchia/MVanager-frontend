import { of, Subject } from 'rxjs';
import { HomeAdminComponent } from './homeadmin.component';
import { highestBadgePriority } from '../../shared/badge-priority';

describe('HomeAdminComponent', () => {
  it('somma gli avvisi visibili e usa la massima importanza, senza includere voci non autorizzate', () => {
    const component = createComponent({}, { getTenantCustomerAssetsConfig: () => ({}) });
    (component as any).noteUnread = { typeTotal: (type: string) => type === 'customer' ? 100 : 0 };
    const allowed = spyOn(component, 'canUsePermission').and.returnValue(true);
    component.customerTicketCount = 0;
    const customers = () => component.homeCategories.find(c => c.id === 'commerciale')!;
    expect(component.categoryBadgeCount(customers())).toBe(100);
    expect(component.categoryBadgeClass(customers())).toContain('mv-priority-low');
    component.customerTicketCount = 1;
    expect(component.categoryBadgeCount(customers())).toBe(101);
    expect(component.categoryBadgeClass(customers())).toContain('mv-priority-high');
    allowed.and.callFake(permission => permission !== 'CUSTOMER_TICKETS_VIEW');
    expect(component.categoryBadgeCount(customers())).toBe(100);
    expect(component.categoryBadgeClass(customers())).toContain('mv-priority-low');
  });
  it('aggiorna il badge ticket nel menu anche quando è aperta una pagina figlia',()=>{
    const component=createComponent({}, {url:'/api/',token:'test-token',headers:{}}),events=new Subject<any>();
    spyOn(component,'canUsePermission').and.returnValue(true);
    (component as any).socketService={onResourceChanges:()=>events};
    (component as any).http={get:()=>of({total:3})};
    (component as any).bindCustomerTicketUpdates();events.next({resource:'customer_tickets'});
    expect(component.customerTicketCount).toBe(3);(component as any).customerTicketSubscription.unsubscribe();
  });
  function createComponent(router: any = {}, global: any = {}): HomeAdminComponent {
    const renderer = {
      addClass: jasmine.createSpy('addClass'),
      removeClass: jasmine.createSpy('removeClass'),
      setStyle: jasmine.createSpy('setStyle'),
      removeStyle: jasmine.createSpy('removeStyle'),
    };
    return new HomeAdminComponent(
      { nativeElement: document.createElement('div') } as any,
      router,
      global,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      renderer as any,
      {} as any,
      { classFor: (sources: any) => 'badge mv-priority-' + highestBadgePriority(sources, { NOTES: 'low', CUSTOMER_TICKETS: 'high', WORKPLACE_ISSUES: 'medium' }) } as any,
    );
  }

  it('mostra il numero di fatture da inviare sulla voce Fatture vendita', () => {
    const component = createComponent({}, { url: '/api/', getTenantCustomerAssetsConfig: () => ({}) });
    const get = jasmine.createSpy('get').and.returnValue(of({ count: 6 }));
    (component as any).http = { get };
    spyOn(component, 'canUsePermission').and.returnValue(true);
    component.loadUnsentInvoiceCount();
    const button = component.homeCategories.flatMap((category) => category.buttons).find((item) => item.label === 'Fatture vendita');
    expect(button?.badgeCount?.()).toBe(6);
    expect(component.realtimeResources).toContain('invoices');
  });

  it('non carica il contatore fatture senza permessi', () => {
    const component = createComponent();
    spyOn(component, 'canUsePermission').and.returnValue(false);
    const get = jasmine.createSpy('get');
    (component as any).http = { get };
    component.unsentInvoiceCount = 6;
    component.loadUnsentInvoiceCount();
    expect(component.unsentInvoiceCount).toBe(0);
    expect(get).not.toHaveBeenCalled();
  });

  it('should be exported', () => {
    expect(HomeAdminComponent).toBeTruthy();
  });

  it('activates a mobile submenu button', () => {
    const component = createComponent();
    const action = jasmine.createSpy('action');
    const button = {
      label: 'Lista prodotti',
      icon: 'fas fa-boxes',
      permission: 'INTERNAL_WAREHOUSE_VIEW',
      action,
    } as any;
    component.activateHomeButton(button);

    expect(action).toHaveBeenCalledTimes(1);
  });

  it('opens a mobile category', () => {
    const component = createComponent();

    component.selectHomeCategory('internalWarehouse');

    expect(component.selectedHomeCategoryId).toBe('internalWarehouse');
  });

  it('keeps the mobile todo collapsed by default and toggles it on demand', () => {
    const component = createComponent();

    expect(component.mobileTodoExpanded).toBeFalse();
    component.toggleMobileTodo();
    expect(component.mobileTodoExpanded).toBeTrue();
    component.toggleMobileTodo();
    expect(component.mobileTodoExpanded).toBeFalse();
  });

  it('keeps the mobile submenu open when the browser viewport resizes while scrolling', () => {
    const component = createComponent({ url: '/homeAdmin' });
    component.isDesktopHome = false;
    component.selectedHomeCategoryId = 'deadlines';
    spyOn(window, 'matchMedia').and.returnValue({ matches: false } as MediaQueryList);
    const routeSync = spyOn<any>(component, 'syncDesktopRouteState');

    component.onWindowResize();

    expect(component.selectedHomeCategoryId).toBe('deadlines');
    expect(routeSync).not.toHaveBeenCalled();
  });

  it('redirects an embedded desktop route to its standalone mobile page', () => {
    const router = {
      url: '/homeAdmin/customer-asset-deadlines/guided-update?tenant=sami',
      navigateByUrl: jasmine.createSpy('navigateByUrl'),
    };
    const component = createComponent(router);
    component.isDesktopHome = false;

    const redirected = (component as any).redirectEmbeddedRouteOutOfMobileHome();

    expect(redirected).toBeTrue();
    expect(router.navigateByUrl).toHaveBeenCalledWith(
      '/customer-asset-deadlines/guided-update?tenant=sami',
      { replaceUrl: true },
    );
  });

  it('maps embedded shift routes to their existing mobile route', () => {
    const router = {
      url: '/homeAdmin/shifts/create?date=2026-07-28',
      navigateByUrl: jasmine.createSpy('navigateByUrl'),
    };
    const component = createComponent(router);
    component.isDesktopHome = false;

    (component as any).redirectEmbeddedRouteOutOfMobileHome();

    expect(router.navigateByUrl).toHaveBeenCalledWith(
      '/admin/shifts/create?date=2026-07-28',
      { replaceUrl: true },
    );
  });

  it('keeps billing and accounting visible when invoices are enabled for the tenant', () => {
    const component = createComponent({}, {
      hasPermission: () => true,
      isFeatureAvailableInApp: () => true,
      getTenantCustomerAssetsConfig: () => ({}),
    });

    const categoryIds = component.visibleHomeCategories.map((category) => category.id);

    expect(categoryIds).toContain('billing');
    expect(categoryIds).toContain('accounting');
    expect(component.visibleHomeCategories.find((category) => category.id === 'billing')?.buttons.length)
      .toBeGreaterThan(0);
    expect(component.visibleHomeCategories.find((category) => category.id === 'accounting')?.buttons.length)
      .toBeGreaterThan(0);
  });
});
