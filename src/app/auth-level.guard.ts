import { Injectable } from '@angular/core';
import { CanActivate, ActivatedRouteSnapshot, Router } from '@angular/router';
import { GlobalService } from './service/global.service';
import { PopupServiceService } from './componenti/popup/popup-service.service';

@Injectable({
  providedIn: 'root',
})
export class AuthLevelGuard implements CanActivate {
  constructor(
    private global: GlobalService,
    private router: Router,
    private popup: PopupServiceService,
  ) {}

  private readonly permissionFeatureMap: Record<string, string> = {
    ADMIN_VIEW: 'administrators',
    ADMIN_CREATE: 'administrators',
    ADMIN_PROFILE_EDIT: 'administrators',
    ADMIN_PERMISSIONS_MANAGE: 'administrators',
    ADMIN_DELETE: 'administrators',
    VEHICLES_VIEW: 'vehicleDeadlines',
    VEHICLE_SETTINGS_MANAGE: 'vehicleDeadlines',
    EQUIPMENT_VIEW: 'equipmentDeadlines',
    EQUIPMENT_SETTINGS_MANAGE: 'equipmentDeadlines',
    SHIFTS_VIEW: 'shifts',
    SHIFTS_EXPORT: 'shifts',
    SHIFTS_MANAGE: 'shifts',
    ATTENDANCE_VIEW: 'attendance',
    ATTENDANCE_MANAGE: 'attendance',
    EMPLOYEE_PERMITS_VIEW: 'leaveRequests',
    EMPLOYEE_PERMITS_MANAGE: 'leaveRequests',
    STAMPING_VIEW: 'stamping',
    STAMPING_MANAGE: 'stamping',
    STAMPING_WAREHOUSES_MANAGE: 'stampingSettings',
    CUSTOMERS_VIEW: 'customers',
    CUSTOMERS_MANAGE: 'customers',
    CUSTOMERS_NOTES_VIEW: 'customers',
    CUSTOMERS_NOTES_MANAGE: 'customers',
    CUSTOMERS_HOURS_VIEW: 'customerHours',
    CUSTOMERS_HOURS_MANAGE: 'customerHours',
    QUOTES_VIEW: 'quotes',
    QUOTES_MANAGE: 'quotes',
    QUOTES_NOTES_VIEW: 'quotes',
    QUOTES_NOTES_MANAGE: 'quotes',
    SETTINGS_QUOTES: 'quotes',
    CALENDAR_VIEW: 'calendar',
    CALENDAR_EVENT_MANAGE: 'calendar',
    SERVICE_ORDERS_VIEW: 'serviceOrders',
    SERVICE_ORDERS_MANAGE: 'serviceOrders',
    INTERNAL_WAREHOUSE_VIEW: 'internalWarehouse',
    INTERNAL_WAREHOUSE_IN: 'internalWarehouse',
    INTERNAL_WAREHOUSE_OUT: 'internalWarehouse',
    INTERNAL_WAREHOUSE_PRODUCTS_MANAGE: 'internalWarehouse',
    INTERNAL_WAREHOUSE_ADJUST: 'internalWarehouse',
    INTERNAL_WAREHOUSE_HISTORY_VIEW: 'internalWarehouse',
    INTERNAL_WAREHOUSE_EXPORT: 'internalWarehouse',
    CUSTOMER_WAREHOUSE_VIEW: 'customerWarehouse',
    CUSTOMER_WAREHOUSE_MANAGE: 'customerWarehouse',
    VEHICLE_DEADLINES_VIEW: 'vehicleDeadlines',
    VEHICLE_DEADLINES_CREATE: 'vehicleDeadlines',
    VEHICLE_DEADLINES_EDIT: 'vehicleDeadlines',
    VEHICLE_DEADLINES_DELETE: 'vehicleDeadlines',
    EQUIPMENT_DEADLINES_VIEW: 'equipmentDeadlines',
    EQUIPMENT_DEADLINES_CREATE: 'equipmentDeadlines',
    EQUIPMENT_DEADLINES_EDIT: 'equipmentDeadlines',
    EQUIPMENT_DEADLINES_DELETE: 'equipmentDeadlines',
    CUSTOMER_DEADLINES_VIEW: 'customerDeadlines',
    CUSTOMER_DEADLINES_CREATE: 'customerDeadlines',
    CUSTOMER_DEADLINES_EDIT: 'customerDeadlines',
    CUSTOMER_DEADLINES_DELETE: 'customerDeadlines',
    CUSTOMER_ASSETS_VIEW: 'customerAssets',
    CUSTOMER_ASSETS_MANAGE: 'customerAssets',
    CUSTOMER_ASSET_DEADLINES_VIEW: 'customerAssets',
    CUSTOMER_ASSET_DEADLINES_CREATE: 'customerAssets',
    CUSTOMER_ASSET_DEADLINES_EDIT: 'customerAssets',
    CUSTOMER_ASSET_DEADLINES_DELETE: 'customerAssets',
    INTERNAL_DEADLINES_VIEW: 'internalDeadlines',
    INTERNAL_DEADLINES_CREATE: 'internalDeadlines',
    INTERNAL_DEADLINES_EDIT: 'internalDeadlines',
    INTERNAL_DEADLINES_DELETE: 'internalDeadlines',
    EMPLOYEE_DEADLINES_VIEW: 'employeeDeadlines',
    EMPLOYEE_DEADLINES_CREATE: 'employeeDeadlines',
    EMPLOYEE_DEADLINES_EDIT: 'employeeDeadlines',
    EMPLOYEE_DEADLINES_DELETE: 'employeeDeadlines',
    INTERNAL_DOCS_VIEW: 'internalDocuments',
    EMPLOYEE_DOCS_VIEW: 'employeeDocuments',
    CUSTOMER_DOCS_VIEW: 'customerDocuments',
    STATS_VIEW: 'stats',
    STATS_FEEDBACK_VIEW: 'stats',
    STATS_QUALITY_VIEW: 'stats',
    EMAIL_READ: 'email',
    EMAIL_SETTINGS: 'email',
    INVOICES_VIEW: 'invoices',
    INVOICES_MANAGE: 'invoices',
    ACCOUNTING_VIEW: 'invoices',
    ACCOUNTING_MANAGE: 'invoices',
    NOTIFICATIONS_VIEW: 'notifications',
    NOTIFICATIONS_MANAGE: 'notifications',
    TODOS_VIEW: 'todos',
    TODOS_MANAGE: 'todos',
    EMPLOYEE_VIEW: 'employees',
    EMPLOYEE_NOTES_VIEW: 'employees',
    EMPLOYEE_NOTES_MANAGE: 'employees',
    EMPLOYEE_CONTRACTS_VIEW: 'employeeContracts',
    EMPLOYEE_CONTRACTS_MANAGE: 'employeeContracts',
    QUALITY_CONTROL_VIEW: 'workCompletion',
    QUALITY_CONTROL_MANAGE: 'workCompletion',
    WORK_COMPLETION_VIEW: 'workCompletion',
    WORK_COMPLETION_MANAGE: 'workCompletion',
    EMPLOYEE_CREATE: 'employees',
    EMPLOYEE_EDIT: 'employees',
    EMPLOYEE_DELETE: 'employees',
    CANDIDATES_VIEW: 'candidates',
    CANDIDATES_MANAGE: 'candidates',
    CANDIDATES_NOTES_VIEW: 'candidates',
    CANDIDATES_NOTES_MANAGE: 'candidates',
    CANDIDATES_FILES_MANAGE: 'candidates',
    CANDIDATES_CONVERT: 'candidates',
  };

  async canActivate(route: ActivatedRouteSnapshot): Promise<boolean> {
    const required = route.data['permission'] as string | undefined;
    const requiredAny = route.data['permissionsAny'] as string[] | undefined;
    const requiredFeature = route.data['feature'] as string | undefined;

    // non loggato
    if (!this.global.token) {
      this.popup.show('Effettua il login per accedere.', 'Accesso richiesto', 'info');
      this.router.navigate(['/loginPrivateArea']);
      return false;
    }

    // nessun vincolo: solo autenticazione
    if (!required && !requiredAny && !requiredFeature) return true;

    const tenantConfig = await this.global.loadTenantConfig(false);
    if (!tenantConfig) {
      this.global.logout();
      this.router.navigate(['/loginPrivateArea']);
      return false;
    }

    const permissionOk = !required && !requiredAny ? true :
      (required ? this.canUsePermission(required) : false) ||
      (Array.isArray(requiredAny)
        ? requiredAny.some((p) => this.canUsePermission(p))
        : false);

    if (permissionOk && (!requiredFeature || this.global.isFeatureAvailableInApp(requiredFeature))) return true;

    this.popup.showError(
      'Accesso non autorizzato a questa sezione.',
      'Accesso negato',
    );
    return false;
  }

  private canUsePermission(permission: string): boolean {
    const feature = this.permissionFeatureMap[permission];
    return (
      this.global.hasPermission(permission) &&
      (!feature || this.global.isFeatureAvailableInApp(feature))
    );
  }
}
