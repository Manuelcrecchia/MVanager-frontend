import {LeaveBalancesComponent} from './admin/leave-balances.component';
import {CustomerWorkAlertsComponent} from './admin/customer-work-alerts.component';
import {CustomerWorkRegistersComponent} from './admin/customer-work-registers.component';
import { CustomerQualityComponent } from './admin/customer-quality/customer-quality.component';
import { CalendarSettingsComponent } from './admin/calendar-settings/calendar-settings.component';
import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { isCustomerPortalHost } from './public/customer-portal/customer-portal-host';

import { PrivateAreaComponent } from './componenti/login/private-area/private-area.component';
import { PassworddimenticataComponent } from './componenti/login/passworddimenticata/passworddimenticata.component';

import { HomeAdminComponent } from './admin/homeadmin/homeadmin.component';
import { UserSettingsComponent } from './admin/user-settings/user-settings.component';
import { VehiclesSettingsComponent } from './admin/vehicles-settings/vehicles-settings.component';
import { QuoteSettingsComponent } from './admin/quote-settings/quote-settings.component';

import { QuotesHomeComponent } from './admin/quotes-home/quotes-home.component';
import { AddQuoteComponent } from './admin/add-quote/add-quote.component';
import { EditQuoteComponent } from './admin/edit-quote/edit-quote.component';
import { QuoteNotesComponent } from './admin/quote-notes/quote-notes.component';
import { CustomerNotesComponent } from './admin/customer-notes/customer-notes.component';
import { ServiceOrdersComponent } from './admin/service-orders/service-orders.component';
import { AddServiceOrderComponent } from './admin/add-service-order/add-service-order.component';
import { ServiceOrderDetailComponent } from './admin/service-order-detail/service-order-detail.component';

import { AddCustomerComponent } from './admin/add-customer/add-customer.component';
import { ListCustomerComponent } from './admin/list-customer/list-customer.component';
import { EditCustomerComponent } from './admin/edit-customer/edit-customer.component';
import { SchedaClienteComponent } from './admin/scheda-cliente/scheda-cliente.component';
import { SchedaDipendenteComponent } from './admin/scheda-dipendente/scheda-dipendente.component';
import { GestioneTagClienteComponent } from './gestione-tag-cliente/gestione-tag-cliente.component';

import { CambiapasswordComponent } from './componenti/admin/cambiapassword/cambiapassword.component';

import { CalendarHomeComponent } from './admin/calendar/calendar-home/calendar-home.component';

import { GestioneEmployeesComponent } from './admin/gestione-employees/gestione-employees.component';
import { GestioneUsersComponent } from './admin/gestione-users/gestione-users.component';
import { SettingsEmployeesComponent } from './admin/settings-employees/settings-employees.component';
import { CategorySettingsComponent } from './admin/category-settings/category-settings.component';
import { DeadlinesManagementComponent } from './admin/deadlines-management/deadlines-management.component';
import { CustomerAssetsGuidedUpdateComponent } from './admin/customer-assets-guided-update/customer-assets-guided-update.component';
import { CustomerAssetsComponent } from './admin/customer-assets/customer-assets.component';

import { DocumentManagerComponent } from './admin/document-manager/document-manager.component';
import { ViewPdfComponent } from './admin/view-pdf/view-pdf.component';

import { ShiftHomeComponent } from './admin/shift-home/shift-home.component';
import { CreateShiftComponent } from './admin/create-shift/create-shift.component';

import { GestionePermessiComponent } from './admin/gestione-permessi/gestione-permessi.component';
import { PermissionDetailComponent } from './admin/permission-detail/permission-detail.component';
import { LeaveSettingsComponent } from './admin/leave-settings/leave-settings.component';

import { RiepilogoPresenzeEditabileComponent } from './admin/riepilogo-presenze-editabile/riepilogo-presenze-editabile.component';
import { RiepilogoOreClientiComponent } from './admin/riepilogo-ore-clienti/riepilogo-ore-clienti.component';

import { StampingSettingsComponent } from './admin/stamping-settings/stamping-settings.component';
import { TimbratureHomeComponent } from './admin/timbrature-home/timbrature-home.component';
import { TimbratureDettaglioComponent } from './admin/timbrature-dettaglio/timbrature-dettaglio.component';
import { QuoteAcceptComponent } from './public/quote-accept/quote-accept.component';
import { ContractAcceptComponent } from './public/contract-accept/contract-accept.component';
import { WorkCompletionAcceptComponent } from './public/work-completion-accept/work-completion-accept.component';
import { ServiceOrderAcceptComponent } from './public/service-order-accept/service-order-accept.component';
import { WorkCompletionStatsComponent } from './admin/work-completion-stats/work-completion-stats.component';
import { CustomerWorkCompletionComponent } from './admin/customer-work-completion/customer-work-completion.component';
import { PeriodicAssessmentSettingsComponent } from './admin/customer-quality/periodic-assessment-settings.component';
import { EmailHomeComponent } from './admin/email-home/email-home.component';
import { EmailSettingsComponent } from './admin/email-settings/email-settings.component';
import { EmailSendingSettingsComponent } from './admin/email-sending-settings/email-sending-settings.component';
import { NotificationSettingsComponent } from './admin/notification-settings/notification-settings.component';
import { InternalWarehouseComponent } from './admin/internal-warehouse/internal-warehouse.component';
import { CustomerWarehouseComponent } from './admin/customer-warehouse/customer-warehouse.component';
import { InvoicesComponent } from './admin/invoices/invoices.component';
import { AccountingComponent } from './admin/accounting/accounting.component';
import { EmployeeContractsComponent } from './admin/employee-contracts/employee-contracts.component';
import { CandidatesComponent } from './admin/candidates/candidates.component';

// ✅ Documenti interni (assumo questo path; se diverso, aggiorna SOLO l'import)
import { InternalDocumentsComponent } from './admin/internal-documents/internal-documents.component';

import { AuthGuard } from './auth.guard';
import { AuthLevelGuard } from './auth-level.guard';
import { AdminShellRedirectGuard } from './admin-shell-redirect.guard';

const routes: Routes = [
  {path:'leave-balances',component:LeaveBalancesComponent,canActivate:[AdminShellRedirectGuard,AuthGuard,AuthLevelGuard],data:{permission:'LEAVE_BALANCES_VIEW',feature:'leaveBalances'}},
  { path: 'clienti', loadComponent: () => import('./public/customer-portal/customer-portal.component').then(m => m.CustomerPortalComponent) },
  { path: 'clienti/:tenant', loadComponent: () => import('./public/customer-portal/customer-portal.component').then(m => m.CustomerPortalComponent) },
  { matcher: segments => segments.length === 0 && typeof window !== 'undefined' && isCustomerPortalHost(window.location.hostname) ? { consumed: [] } : null,
    loadComponent: () => import('./public/customer-portal/customer-portal.component').then(m => m.CustomerPortalComponent) },
  { path: 'consultazione', redirectTo: 'homeAdmin', pathMatch: 'full' },
  { path: 'quote-accept/:token', component: QuoteAcceptComponent },
  { path: 'contract-accept/:token', component: ContractAcceptComponent },
  { path: 'work-completion-accept/:token', component: WorkCompletionAcceptComponent },
  { path: 'service-order-accept/:token', component: ServiceOrderAcceptComponent },
  { path: 'material-delivery-accept/:token', component: ServiceOrderAcceptComponent },
  { path: 'passworddimenticata', component: PassworddimenticataComponent },
  { path: 'loginPrivateArea', component: PrivateAreaComponent },
  { path: '', component: PrivateAreaComponent, pathMatch: 'full' },

  // 🔹 ADMIN AREA
  {
    path: 'homeAdmin',
    component: HomeAdminComponent,
    canActivate: [AuthGuard, AuthLevelGuard],
    data: { allowConsultation: true },
    children: [
      {path:'leave-balances',component:LeaveBalancesComponent,canActivate:[AuthGuard,AuthLevelGuard],data:{permission:'LEAVE_BALANCES_VIEW',feature:'leaveBalances'}},
      { path: 'customerCommunications', loadComponent: () => import('./admin/customer-portal/customer-communications-admin.component').then(m => m.CustomerCommunicationsAdminComponent), canActivate: [AuthGuard, AuthLevelGuard], data: { permission: 'CUSTOMER_COMMUNICATIONS_VIEW', feature: 'customerCommunications' } },
      { path: 'customerTickets', loadComponent: () => import('./admin/customer-portal/customer-tickets-admin.component').then(m => m.CustomerTicketsAdminComponent), canActivate: [AuthGuard, AuthLevelGuard], data: { permission: 'CUSTOMER_TICKETS_VIEW', feature: 'customerTickets' } },
      { path: 'customerPortalEmails', loadComponent: () => import('./admin/customer-portal/customer-portal-emails.component').then(m => m.CustomerPortalEmailsComponent), canActivate: [AuthGuard, AuthLevelGuard], data: { permission: 'CUSTOMER_PORTAL_EMAIL_MANAGE', feature: 'customerPortalEmails' } },

      {
        path: 'userSettings',
        component: UserSettingsComponent,
        canActivate: [AuthGuard, AuthLevelGuard],
        data: { permission: 'ADMIN_VIEW' },
      },
      {
        path: 'vehiclesSettings',
        component: VehiclesSettingsComponent,
        canActivate: [AuthGuard, AuthLevelGuard],
        data: { permission: 'VEHICLE_SETTINGS_MANAGE', mode: 'vehicle' },
      },
      {
        path: 'equipmentSettings',
        component: VehiclesSettingsComponent,
        canActivate: [AuthGuard, AuthLevelGuard],
        data: { permission: 'EQUIPMENT_SETTINGS_MANAGE', mode: 'equipment' },
      },
      {
        path: 'quoteSettings',
        component: QuoteSettingsComponent,
        canActivate: [AuthGuard, AuthLevelGuard],
        data: { permission: 'SETTINGS_QUOTES' },
      },
      {
        path: 'emailSettings',
        component: EmailSettingsComponent,
        canActivate: [AuthGuard, AuthLevelGuard],
        data: { permission: 'EMAIL_SETTINGS' },
      },
      {
        path:'privacyRetention', redirectTo:'/homeAdmin', pathMatch:'full',
      },
      {
        path: 'customerDocumentSharingSettings',
        loadComponent: () => import('./admin/customer-document-sharing-settings/customer-document-sharing-settings.component').then(m => m.CustomerDocumentSharingSettingsComponent),
        canActivate: [AuthGuard, AuthLevelGuard],
        data: { permission: 'CUSTOMER_DOCS_DEFAULTS_MANAGE', feature: 'customerPortalDocuments' },
      },
      {
        path: 'emailSendingSettings',
        component: EmailSendingSettingsComponent,
        canActivate: [AuthGuard, AuthLevelGuard],
        data: { permission: 'EMAIL_SETTINGS' },
      },
      {
        path: 'badgeSettings',
        loadComponent: () => import('./admin/badge-settings/badge-settings.component').then(m => m.BadgeSettingsComponent),
        canActivate: [AuthGuard, AuthLevelGuard], data: { feature: 'badgePreferences' },
      },
      {
        path: 'notificationSettings',
        component: NotificationSettingsComponent,
        canActivate: [AuthGuard, AuthLevelGuard],
        data: { permission: 'NOTIFICATIONS_VIEW' },
      },
      {
        path: 'cambiapassword',
        component: CambiapasswordComponent,
        canActivate: [AuthGuard],
      },
      {
        path: 'gestioneemployees',
        component: GestioneEmployeesComponent,
        canActivate: [AuthGuard, AuthLevelGuard],
        data: { permission: 'EMPLOYEE_VIEW' },
      },
      {
        path: 'gestioneemployees/nuovo',
        component: GestioneEmployeesComponent,
        canActivate: [AuthGuard, AuthLevelGuard],
        data: { permission: 'EMPLOYEE_CREATE', employeeAction: 'new' },
      },
      {
        path: 'gestioneemployees/modifica/:employeeId',
        component: GestioneEmployeesComponent,
        canActivate: [AuthGuard, AuthLevelGuard],
        data: { permission: 'EMPLOYEE_EDIT', employeeAction: 'edit' },
      },
      {
        path: 'gestioneemployees/categorie/:employeeId',
        component: GestioneEmployeesComponent,
        canActivate: [AuthGuard, AuthLevelGuard],
        data: { permission: 'EMPLOYEE_EDIT', employeeAction: 'categories' },
      },
      {
        path: 'employee-contracts',
        component: EmployeeContractsComponent,
        canActivate: [AuthGuard, AuthLevelGuard],
        data: { permission: 'EMPLOYEE_CONTRACTS_VIEW', feature: 'employeeContracts' },
      },
      {
        path: 'candidates',
        component: CandidatesComponent,
        canActivate: [AuthGuard, AuthLevelGuard],
        data: { permission: 'CANDIDATES_VIEW', feature: 'candidates' },
      },
      {
        path: 'employee-deadlines',
        component: DeadlinesManagementComponent,
        canActivate: [AuthGuard, AuthLevelGuard],
        data: { permission: 'EMPLOYEE_DEADLINES_VIEW', feature: 'employeeDeadlines', kind: 'employee' },
      },
      {
        path: 'shifts',
        component: ShiftHomeComponent,
        canActivate: [AuthGuard, AuthLevelGuard],
        data: { permission: 'SHIFTS_VIEW' },
      },
      {
        path: 'riepilogo-presenze-editabile',
        component: RiepilogoPresenzeEditabileComponent,
        canActivate: [AuthGuard, AuthLevelGuard],
        data: { permission: 'ATTENDANCE_MANAGE' },
      },
      {
        path: 'gestionepermessi',
        component: GestionePermessiComponent,
        canActivate: [AuthGuard, AuthLevelGuard],
        data: { permission: 'EMPLOYEE_PERMITS_VIEW' },
      },
      {
        path: 'gestionepermessi/view/:id',
        component: PermissionDetailComponent,
        canActivate: [AuthGuard, AuthLevelGuard],
        data: { permission: 'EMPLOYEE_PERMITS_VIEW' },
      },
      {
        path: 'stampingSettings', component: StampingSettingsComponent, canActivate: [AuthGuard, AuthLevelGuard], data: { permission: 'STAMPING_WAREHOUSES_MANAGE' },
      },
      {
        path: 'timbratureHome',
        component: TimbratureHomeComponent,
        canActivate: [AuthGuard, AuthLevelGuard],
        data: { permission: 'STAMPING_VIEW' },
      },
      {
        path: 'listCustomer',
        component: ListCustomerComponent,
        canActivate: [AuthGuard, AuthLevelGuard],
        data: { permission: 'CUSTOMERS_VIEW', allowConsultation: true },
      },
      {path:'listCustomer/:numeroCliente/work-alerts',component:CustomerWorkAlertsComponent,canActivate:[AuthGuard,AuthLevelGuard],data:{permission:'WORK_ALERTS_VIEW',feature:'workAlerts'}},
      {
        path: 'listCustomer/:numeroCliente/work-registers',
        component: CustomerWorkRegistersComponent,
        canActivate: [AuthGuard, AuthLevelGuard],
        data: {permission:'WORK_REGISTER_VIEW',feature:'workRegister'},
      },
      {
        path: 'listCustomer/:numeroCliente/work-completion',
        component: CustomerQualityComponent,
        canActivate: [AuthGuard, AuthLevelGuard],
        data: { permission: 'WORK_COMPLETION_VIEW', feature: 'workCompletion', qualityKind: 'work_completion' },
      },
      {
        path: 'listCustomer/:numeroCliente/quality-control',
        component: CustomerQualityComponent,
        canActivate: [AuthGuard, AuthLevelGuard],
        data: { permission: 'QUALITY_CONTROL_VIEW', feature: 'workCompletion', qualityKind: 'quality_control' },
      },
      {
        path: 'quotesHome',
        component: QuotesHomeComponent,
        canActivate: [AuthGuard, AuthLevelGuard],
        data: { permission: 'QUOTES_VIEW' },
      },
      {
        path: 'invoices',
        component: InvoicesComponent,
        canActivate: [AuthGuard, AuthLevelGuard],
        data: { permission: 'INVOICES_VIEW' },
      },
      {
        path: 'accounting',
        component: AccountingComponent,
        canActivate: [AuthGuard, AuthLevelGuard],
        data: { permission: 'ACCOUNTING_VIEW' },
      },
      {
        path: 'calendar-settings', component: CalendarSettingsComponent,
        canActivate: [AuthGuard, AuthLevelGuard], data: { permission: 'CALENDAR_VIEW' },
      },
      {
        path: 'calendarHome',
        component: CalendarHomeComponent,
        canActivate: [AuthGuard, AuthLevelGuard],
        data: { permission: 'CALENDAR_VIEW' },
      },
      {
        path: 'service-orders',
        component: ServiceOrdersComponent,
        canActivate: [AuthGuard, AuthLevelGuard],
        data: { permission: 'SERVICE_ORDERS_VIEW' },
      },
      {
        path: 'internal-warehouse',
        component: InternalWarehouseComponent,
        canActivate: [AuthGuard, AuthLevelGuard],
        data: { permission: 'INTERNAL_WAREHOUSE_VIEW' },
      },
      {
        path: 'customer-warehouse',
        component: CustomerWarehouseComponent,
        canActivate: [AuthGuard, AuthLevelGuard],
        data: { permission: 'CUSTOMER_WAREHOUSE_VIEW' },
      },
      {
        path: 'riepilogo-ore-clienti',
        component: RiepilogoOreClientiComponent,
        canActivate: [AuthGuard, AuthLevelGuard],
        data: { permission: 'CUSTOMERS_HOURS_VIEW', feature: 'customerHours' },
      },
      {
        path: 'gestioneusers',
        component: GestioneUsersComponent,
        canActivate: [AuthGuard, AuthLevelGuard],
        data: { permission: 'ADMIN_VIEW' },
      },
      {
        path: 'vehicle-deadlines',
        component: DeadlinesManagementComponent,
        canActivate: [AuthGuard, AuthLevelGuard],
        data: { permission: 'VEHICLE_DEADLINES_VIEW', feature: 'vehicleDeadlines', kind: 'vehicle' },
      },
      {
        path: 'equipment-deadlines',
        component: DeadlinesManagementComponent,
        canActivate: [AuthGuard, AuthLevelGuard],
        data: { permission: 'EQUIPMENT_DEADLINES_VIEW', feature: 'equipmentDeadlines', kind: 'equipment' },
      },
      {
        path: 'customer-deadlines',
        component: DeadlinesManagementComponent,
        canActivate: [AuthGuard, AuthLevelGuard],
        data: { permission: 'CUSTOMER_DEADLINES_VIEW', feature: 'customerDeadlines', kind: 'customer' },
      },
      {
        path: 'customer-asset-deadlines',
        component: DeadlinesManagementComponent,
        canActivate: [AuthGuard, AuthLevelGuard],
        data: { permission: 'CUSTOMER_ASSET_DEADLINES_VIEW', feature: 'customerAssets', kind: 'customerAsset' },
      },
      {
        path: 'customer-asset-deadlines/guided-update',
        component: CustomerAssetsGuidedUpdateComponent,
        canActivate: [AuthGuard, AuthLevelGuard],
        data: { permission: 'CUSTOMER_ASSET_DEADLINES_EDIT', feature: 'customerAssets' },
      },
      {
        path: 'customer-assets/customer/:customerId',
        component: CustomerAssetsComponent,
        canActivate: [AuthGuard, AuthLevelGuard],
        data: { permission: 'CUSTOMER_ASSETS_VIEW', feature: 'customerAssets' },
      },
      {
        path: 'customer-assets',
        component: CustomerAssetsComponent,
        canActivate: [AuthGuard, AuthLevelGuard],
        data: { permission: 'CUSTOMER_ASSETS_VIEW', feature: 'customerAssets' },
      },
      {
        path: 'internal-deadlines',
        component: DeadlinesManagementComponent,
        canActivate: [AuthGuard, AuthLevelGuard],
        data: { permission: 'INTERNAL_DEADLINES_VIEW', feature: 'internalDeadlines', kind: 'internal' },
      },
      {
        path: 'internal-documents',
        component: InternalDocumentsComponent,
        canActivate: [AuthGuard, AuthLevelGuard],
        data: { permission: 'INTERNAL_DOCS_VIEW', allowConsultation: true },
      },
      {
        path: 'statistiche',
        component: WorkCompletionStatsComponent,
        canActivate: [AuthGuard, AuthLevelGuard],
        data: { permission: 'STATS_VIEW' },
      },
      {
        path: 'work-completion-stats',
        component: WorkCompletionStatsComponent,
        canActivate: [AuthGuard, AuthLevelGuard],
        data: { permission: 'STATS_VIEW' },
      },
      {
        path: 'email',
        component: EmailHomeComponent,
        canActivate: [AuthGuard, AuthLevelGuard],
        data: { permission: 'EMAIL_READ' },
      },
      {
        path: 'addQuote',
        component: AddQuoteComponent,
        canActivate: [AuthGuard, AuthLevelGuard],
        data: { permission: 'QUOTES_MANAGE' },
      },
      {
        path: 'editQuote',
        component: EditQuoteComponent,
        canActivate: [AuthGuard, AuthLevelGuard],
        data: { permission: 'QUOTES_MANAGE' },
      },
      {
        path: 'editQuote/:numeroPreventivo',
        component: EditQuoteComponent,
        canActivate: [AuthGuard, AuthLevelGuard],
        data: { permission: 'QUOTES_MANAGE' },
      },
      {
        path: 'quoteNotes',
        component: QuoteNotesComponent,
        canActivate: [AuthGuard, AuthLevelGuard],
        data: { permission: 'QUOTES_NOTES_VIEW' },
      },
      {
        path: 'customerNotes',
        component: CustomerNotesComponent,
        canActivate: [AuthGuard, AuthLevelGuard],
        data: { permission: 'CUSTOMERS_NOTES_VIEW' },
      },
      {
        path: 'employeeNotes',
        component: CustomerNotesComponent,
        canActivate: [AuthGuard, AuthLevelGuard],
        data: { permission: 'EMPLOYEE_NOTES_VIEW' },
      },
      {
        path: 'service-orders/add',
        component: AddServiceOrderComponent,
        canActivate: [AuthGuard, AuthLevelGuard],
        data: { permission: 'SERVICE_ORDERS_MANAGE' },
      },
      {
        path: 'service-orders/view/:id',
        component: ServiceOrderDetailComponent,
        canActivate: [AuthGuard, AuthLevelGuard],
        data: { permission: 'SERVICE_ORDERS_VIEW' },
      },
      {
        path: 'service-orders/edit/:id',
        component: AddServiceOrderComponent,
        canActivate: [AuthGuard, AuthLevelGuard],
        data: { permission: 'SERVICE_ORDERS_MANAGE' },
      },
      {
        path: 'addCustomer',
        component: AddCustomerComponent,
        canActivate: [AuthGuard, AuthLevelGuard],
        data: { permission: 'CUSTOMERS_MANAGE' },
      },
      {
        path: 'editCustomer',
        component: EditCustomerComponent,
        canActivate: [AuthGuard, AuthLevelGuard],
        data: { permission: 'CUSTOMERS_MANAGE' },
      },
      {
        path: 'editCustomer/:numeroCliente',
        component: EditCustomerComponent,
        canActivate: [AuthGuard, AuthLevelGuard],
        data: { permission: 'CUSTOMERS_MANAGE' },
      },
      {
        path: 'schedaCliente/:numeroCliente',
        component: SchedaClienteComponent,
        canActivate: [AuthGuard, AuthLevelGuard],
        data: { permission: 'CUSTOMERS_VIEW' },
      },
      {
        path: 'schedaDipendente/:employeeId',
        component: SchedaDipendenteComponent,
        canActivate: [AuthGuard, AuthLevelGuard],
        data: { permission: 'EMPLOYEE_VIEW' },
      },
      {
        path: 'gestioneTagCliente/:id',
        component: GestioneTagClienteComponent,
        canActivate: [AuthGuard, AuthLevelGuard],
        data: { permission: 'STAMPING_MANAGE' },
      },
      {
        path: 'category-settings',
        component: CategorySettingsComponent,
        canActivate: [AuthGuard, AuthLevelGuard],
        data: { permissionsAny: ['CUSTOMER_DEADLINES_VIEW', 'EMPLOYEE_EDIT', 'VEHICLE_SETTINGS_MANAGE', 'EQUIPMENT_SETTINGS_MANAGE'] },
      },
      {
        path: 'periodic-assessment-settings',
        component: PeriodicAssessmentSettingsComponent,
        canActivate: [AuthGuard, AuthLevelGuard],
        data: { permissionsAny: ['WORK_COMPLETION_VIEW', 'QUALITY_CONTROL_VIEW'], feature: 'workCompletion' },
      },
      {
        path: 'settingsemployees',
        component: SettingsEmployeesComponent,
        canActivate: [AuthGuard, AuthLevelGuard],
        data: { permissionsAny: ['EMPLOYEE_VIEW', 'EMPLOYEE_CREATE', 'EMPLOYEE_EDIT', 'EMPLOYEE_DELETE'] },
      },
      {
        path: 'gestioneassenze',
        component: GestionePermessiComponent,
        canActivate: [AuthGuard, AuthLevelGuard],
        data: { permission: 'EMPLOYEE_PERMITS_VIEW' },
      },
      {
        path: 'leave-settings',
        component: LeaveSettingsComponent,
        canActivate: [AuthGuard, AuthLevelGuard],
        data: { permission: 'EMPLOYEE_PERMITS_MANAGE' },
      },
      {
        path: 'documenti/employee/:id',
        component: DocumentManagerComponent,
        canActivate: [AuthGuard, AuthLevelGuard],
        data: { permission: 'EMPLOYEE_DOCS_VIEW' },
      },
      {
        path: 'documenti/client/:id',
        component: DocumentManagerComponent,
        canActivate: [AuthGuard, AuthLevelGuard],
        data: { permission: 'CUSTOMER_DOCS_VIEW', allowConsultation: true },
      },
      {
        path: 'view-pdf',
        component: ViewPdfComponent,
        canActivate: [AuthGuard],
      },
      {
        path: 'timbratureDettaglio/:employeeId/:date',
        component: TimbratureDettaglioComponent,
        canActivate: [AuthGuard, AuthLevelGuard],
        data: { permission: 'STAMPING_VIEW' },
      },
      {
        path: 'shifts/create',
        component: CreateShiftComponent,
        canActivate: [AuthGuard, AuthLevelGuard],
        data: { permission: 'SHIFTS_MANAGE' },
      },
    ],
  },

  // gestione amministratori
  {
    path: 'userSettings',
    component: UserSettingsComponent,
    canActivate: [AdminShellRedirectGuard, AuthGuard, AuthLevelGuard],
    // pagina gestione admin → basta avere la visione admin (e poi bottoni in UI per create/edit/delete)
    data: { permission: 'ADMIN_VIEW' },
  },
  // gestione mezzi
  {
    path: 'vehiclesSettings',
    component: VehiclesSettingsComponent,
    canActivate: [AdminShellRedirectGuard, AuthGuard, AuthLevelGuard],
    data: { permission: 'VEHICLE_SETTINGS_MANAGE', mode: 'vehicle' },
  },
  {
    path: 'equipmentSettings',
    component: VehiclesSettingsComponent,
    canActivate: [AdminShellRedirectGuard, AuthGuard, AuthLevelGuard],
    data: { permission: 'EQUIPMENT_SETTINGS_MANAGE', mode: 'equipment' },
  },
  // impostazioni preventivi
  {
    path: 'quoteSettings',
    component: QuoteSettingsComponent,
    canActivate: [AdminShellRedirectGuard, AuthGuard, AuthLevelGuard],
    data: { permission: 'SETTINGS_QUOTES' },
  },
  {
    path: 'emailSettings',
    component: EmailSettingsComponent,
    canActivate: [AdminShellRedirectGuard, AuthGuard, AuthLevelGuard],
    data: { permission: 'EMAIL_SETTINGS' },
  },
  {
    path: 'emailSendingSettings',
    component: EmailSendingSettingsComponent,
    canActivate: [AdminShellRedirectGuard, AuthGuard, AuthLevelGuard],
    data: { permission: 'EMAIL_SETTINGS' },
  },
  {
    path: 'badgeSettings',
    loadComponent: () => import('./admin/badge-settings/badge-settings.component').then(m => m.BadgeSettingsComponent),
    canActivate: [AdminShellRedirectGuard, AuthGuard, AuthLevelGuard], data: { feature: 'badgePreferences' },
  },
  {
    path: 'notificationSettings',
    component: NotificationSettingsComponent,
    canActivate: [AdminShellRedirectGuard, AuthGuard, AuthLevelGuard],
    data: { permission: 'NOTIFICATIONS_VIEW' },
  },

  // preventivi
  {
    path: 'quotesHome',
    component: QuotesHomeComponent,
    canActivate: [AdminShellRedirectGuard, AuthGuard, AuthLevelGuard],
    data: { permission: 'QUOTES_VIEW' },
  },
  {
    path: 'invoices',
    component: InvoicesComponent,
    canActivate: [AdminShellRedirectGuard, AuthGuard, AuthLevelGuard],
    data: { permission: 'INVOICES_VIEW' },
  },
  {
    path: 'accounting',
    component: AccountingComponent,
    canActivate: [AdminShellRedirectGuard, AuthGuard, AuthLevelGuard],
    data: { permission: 'ACCOUNTING_VIEW' },
  },
  {
    path: 'addQuote',
    component: AddQuoteComponent,
    canActivate: [AdminShellRedirectGuard, AuthGuard, AuthLevelGuard],
    data: { permission: 'QUOTES_MANAGE' },
  },
  {
    path: 'editQuote',
    component: EditQuoteComponent,
    canActivate: [AdminShellRedirectGuard, AuthGuard, AuthLevelGuard],
    data: { permission: 'QUOTES_MANAGE' },
  },
  {
    path: 'editQuote/:numeroPreventivo',
    component: EditQuoteComponent,
    canActivate: [AdminShellRedirectGuard, AuthGuard, AuthLevelGuard],
    data: { permission: 'QUOTES_MANAGE' },
  },
  {
    path: 'quoteNotes',
    component: QuoteNotesComponent,
    canActivate: [AdminShellRedirectGuard, AuthGuard, AuthLevelGuard],
    data: { permission: 'QUOTES_NOTES_VIEW' },
  },
  {
    path: 'customerNotes',
    component: CustomerNotesComponent,
    canActivate: [AdminShellRedirectGuard, AuthGuard, AuthLevelGuard],
    data: { permission: 'CUSTOMERS_NOTES_VIEW' },
  },
  {
    path: 'employeeNotes',
    component: CustomerNotesComponent,
    canActivate: [AdminShellRedirectGuard, AuthGuard, AuthLevelGuard],
    data: { permission: 'EMPLOYEE_NOTES_VIEW' },
  },
  {
    path: 'service-orders',
    component: ServiceOrdersComponent,
    canActivate: [AdminShellRedirectGuard, AuthGuard, AuthLevelGuard],
    data: { permission: 'SERVICE_ORDERS_VIEW' },
  },
  {
    path: 'service-orders/add',
    component: AddServiceOrderComponent,
    canActivate: [AdminShellRedirectGuard, AuthGuard, AuthLevelGuard],
    data: { permission: 'SERVICE_ORDERS_MANAGE' },
  },
  {
    path: 'service-orders/view/:id',
    component: ServiceOrderDetailComponent,
    canActivate: [AdminShellRedirectGuard, AuthGuard, AuthLevelGuard],
    data: { permission: 'SERVICE_ORDERS_VIEW' },
  },
  {
    path: 'service-orders/edit/:id',
    component: AddServiceOrderComponent,
    canActivate: [AdminShellRedirectGuard, AuthGuard, AuthLevelGuard],
    data: { permission: 'SERVICE_ORDERS_MANAGE' },
  },
  {
    path: 'internal-warehouse',
    component: InternalWarehouseComponent,
    canActivate: [AdminShellRedirectGuard, AuthGuard, AuthLevelGuard],
    data: { permission: 'INTERNAL_WAREHOUSE_VIEW' },
  },
  {
    path: 'customer-warehouse',
    component: CustomerWarehouseComponent,
    canActivate: [AdminShellRedirectGuard, AuthGuard, AuthLevelGuard],
    data: { permission: 'CUSTOMER_WAREHOUSE_VIEW' },
  },

  {path:'privacyRetention',redirectTo:'/homeAdmin',pathMatch:'full'},

  {
    path: 'customerDocumentSharingSettings',
    loadComponent: () => import('./admin/customer-document-sharing-settings/customer-document-sharing-settings.component').then(m => m.CustomerDocumentSharingSettingsComponent),
    canActivate: [AdminShellRedirectGuard, AuthGuard, AuthLevelGuard],
    data: { permission: 'CUSTOMER_DOCS_DEFAULTS_MANAGE', feature: 'customerPortalDocuments' },
  },

  { path: 'customerCommunications', loadComponent: () => import('./admin/customer-portal/customer-communications-admin.component').then(m => m.CustomerCommunicationsAdminComponent), canActivate: [AdminShellRedirectGuard, AuthGuard, AuthLevelGuard], data: { permission: 'CUSTOMER_COMMUNICATIONS_VIEW', feature: 'customerCommunications' } },
  { path: 'customerTickets', loadComponent: () => import('./admin/customer-portal/customer-tickets-admin.component').then(m => m.CustomerTicketsAdminComponent), canActivate: [AdminShellRedirectGuard, AuthGuard, AuthLevelGuard], data: { permission: 'CUSTOMER_TICKETS_VIEW', feature: 'customerTickets' } },
  { path: 'customerPortalEmails', loadComponent: () => import('./admin/customer-portal/customer-portal-emails.component').then(m => m.CustomerPortalEmailsComponent), canActivate: [AdminShellRedirectGuard, AuthGuard, AuthLevelGuard], data: { permission: 'CUSTOMER_PORTAL_EMAIL_MANAGE', feature: 'customerPortalEmails' } },

  {path:'listCustomer/:numeroCliente/work-alerts',component:CustomerWorkAlertsComponent,canActivate:[AdminShellRedirectGuard,AuthGuard,AuthLevelGuard],data:{permission:'WORK_ALERTS_VIEW',feature:'workAlerts'}},
  // clienti
  {
    path: 'listCustomer/:numeroCliente/work-registers',
    component: CustomerWorkRegistersComponent,
    canActivate: [AdminShellRedirectGuard, AuthGuard, AuthLevelGuard],
    data: { permission: 'WORK_REGISTER_VIEW', feature: 'workRegister' },
  },
  {
    path: 'listCustomer',
    component: ListCustomerComponent,
    canActivate: [AdminShellRedirectGuard, AuthGuard, AuthLevelGuard],
    data: { permission: 'CUSTOMERS_VIEW', allowConsultation: true },
  },
  {
    path: 'listCustomer/:numeroCliente/work-completion',
    component: CustomerQualityComponent,
    canActivate: [AdminShellRedirectGuard, AuthGuard, AuthLevelGuard],
    data: { permission: 'WORK_COMPLETION_VIEW', feature: 'workCompletion', qualityKind: 'work_completion' },
  },
  {
    path: 'listCustomer/:numeroCliente/quality-control',
    component: CustomerQualityComponent,
    canActivate: [AdminShellRedirectGuard, AuthGuard, AuthLevelGuard],
    data: { permission: 'QUALITY_CONTROL_VIEW', feature: 'workCompletion', qualityKind: 'quality_control' },
  },
  {
    path: 'addCustomer',
    component: AddCustomerComponent,
    canActivate: [AdminShellRedirectGuard, AuthGuard, AuthLevelGuard],
    data: { permission: 'CUSTOMERS_MANAGE' },
  },
  {
    path: 'editCustomer',
    component: EditCustomerComponent,
    canActivate: [AdminShellRedirectGuard, AuthGuard, AuthLevelGuard],
    data: { permission: 'CUSTOMERS_MANAGE' },
  },
  {
    path: 'editCustomer/:numeroCliente',
    component: EditCustomerComponent,
    canActivate: [AdminShellRedirectGuard, AuthGuard, AuthLevelGuard],
    data: { permission: 'CUSTOMERS_MANAGE' },
  },
  {
    path: 'schedaCliente/:numeroCliente',
    component: SchedaClienteComponent,
    canActivate: [AdminShellRedirectGuard, AuthGuard, AuthLevelGuard],
    data: { permission: 'CUSTOMERS_VIEW' },
  },
  {
    path: 'schedaDipendente/:employeeId',
    component: SchedaDipendenteComponent,
    canActivate: [AdminShellRedirectGuard, AuthGuard, AuthLevelGuard],
    data: { permission: 'EMPLOYEE_VIEW' },
  },
  {
    path: 'gestioneTagCliente/:id',
    component: GestioneTagClienteComponent,
    canActivate: [AdminShellRedirectGuard, AuthGuard, AuthLevelGuard],
    data: { permission: 'STAMPING_MANAGE' },
  },

  // dipendenti
  {
    path: 'gestioneemployees',
    component: GestioneEmployeesComponent,
    canActivate: [AdminShellRedirectGuard, AuthGuard, AuthLevelGuard],
    data: { permission: 'EMPLOYEE_VIEW' },
  },
  {
    path: 'gestioneemployees/nuovo',
    component: GestioneEmployeesComponent,
    canActivate: [AdminShellRedirectGuard, AuthGuard, AuthLevelGuard],
    data: { permission: 'EMPLOYEE_CREATE', employeeAction: 'new' },
  },
  {
    path: 'gestioneemployees/modifica/:employeeId',
    component: GestioneEmployeesComponent,
    canActivate: [AdminShellRedirectGuard, AuthGuard, AuthLevelGuard],
    data: { permission: 'EMPLOYEE_EDIT', employeeAction: 'edit' },
  },
  {
    path: 'gestioneemployees/categorie/:employeeId',
    component: GestioneEmployeesComponent,
    canActivate: [AdminShellRedirectGuard, AuthGuard, AuthLevelGuard],
    data: { permission: 'EMPLOYEE_EDIT', employeeAction: 'categories' },
  },
  {
    path: 'employee-contracts',
    component: EmployeeContractsComponent,
    canActivate: [AdminShellRedirectGuard, AuthGuard, AuthLevelGuard],
    data: { permission: 'EMPLOYEE_CONTRACTS_VIEW', feature: 'employeeContracts' },
  },
  {
    path: 'candidates',
    component: CandidatesComponent,
    canActivate: [AdminShellRedirectGuard, AuthGuard, AuthLevelGuard],
    data: { permission: 'CANDIDATES_VIEW', feature: 'candidates' },
  },
  {
    path: 'gestioneusers',
    component: GestioneUsersComponent,
    canActivate: [AdminShellRedirectGuard, AuthGuard, AuthLevelGuard],
    data: { permission: 'ADMIN_VIEW' },
  },
  {
    path: 'category-settings',
    component: CategorySettingsComponent,
    canActivate: [AdminShellRedirectGuard, AuthGuard, AuthLevelGuard],
    data: { permissionsAny: ['CUSTOMER_DEADLINES_VIEW', 'EMPLOYEE_EDIT', 'VEHICLE_SETTINGS_MANAGE', 'EQUIPMENT_SETTINGS_MANAGE'] },
  },
  {
    path: 'periodic-assessment-settings',
    component: PeriodicAssessmentSettingsComponent,
    canActivate: [AdminShellRedirectGuard, AuthGuard, AuthLevelGuard],
    data: { permissionsAny: ['WORK_COMPLETION_VIEW', 'QUALITY_CONTROL_VIEW'], feature: 'workCompletion' },
  },
  {
    path: 'settingsemployees',
    component: SettingsEmployeesComponent,
    canActivate: [AdminShellRedirectGuard, AuthGuard, AuthLevelGuard],
    data: { permissionsAny: ['EMPLOYEE_VIEW', 'EMPLOYEE_CREATE', 'EMPLOYEE_EDIT', 'EMPLOYEE_DELETE'] },
  },
  {
    path: 'employee-deadlines',
    component: DeadlinesManagementComponent,
    canActivate: [AdminShellRedirectGuard, AuthGuard, AuthLevelGuard],
    data: { permission: 'EMPLOYEE_DEADLINES_VIEW', feature: 'employeeDeadlines', kind: 'employee' },
  },
  {
    path: 'vehicle-deadlines',
    component: DeadlinesManagementComponent,
    canActivate: [AdminShellRedirectGuard, AuthGuard, AuthLevelGuard],
    data: { permission: 'VEHICLE_DEADLINES_VIEW', feature: 'vehicleDeadlines', kind: 'vehicle' },
  },
  {
    path: 'equipment-deadlines',
    component: DeadlinesManagementComponent,
    canActivate: [AdminShellRedirectGuard, AuthGuard, AuthLevelGuard],
    data: { permission: 'EQUIPMENT_DEADLINES_VIEW', feature: 'equipmentDeadlines', kind: 'equipment' },
  },
  {
    path: 'customer-deadlines',
    component: DeadlinesManagementComponent,
    canActivate: [AdminShellRedirectGuard, AuthGuard, AuthLevelGuard],
    data: { permission: 'CUSTOMER_DEADLINES_VIEW', feature: 'customerDeadlines', kind: 'customer' },
  },
  {
    path: 'customer-asset-deadlines',
    component: DeadlinesManagementComponent,
    canActivate: [AdminShellRedirectGuard, AuthGuard, AuthLevelGuard],
    data: { permission: 'CUSTOMER_ASSET_DEADLINES_VIEW', feature: 'customerAssets', kind: 'customerAsset' },
  },
  {
    path: 'customer-asset-deadlines/guided-update',
    component: CustomerAssetsGuidedUpdateComponent,
    canActivate: [AdminShellRedirectGuard, AuthGuard, AuthLevelGuard],
    data: { permission: 'CUSTOMER_ASSET_DEADLINES_EDIT', feature: 'customerAssets' },
  },
  {
    path: 'customer-assets/customer/:customerId',
    component: CustomerAssetsComponent,
    canActivate: [AdminShellRedirectGuard, AuthGuard, AuthLevelGuard],
    data: { permission: 'CUSTOMER_ASSETS_VIEW', feature: 'customerAssets' },
  },
  {
    path: 'customer-assets',
    component: CustomerAssetsComponent,
    canActivate: [AdminShellRedirectGuard, AuthGuard, AuthLevelGuard],
    data: { permission: 'CUSTOMER_ASSETS_VIEW', feature: 'customerAssets' },
  },
  {
    path: 'internal-deadlines',
    component: DeadlinesManagementComponent,
    canActivate: [AdminShellRedirectGuard, AuthGuard, AuthLevelGuard],
    data: { permission: 'INTERNAL_DEADLINES_VIEW', feature: 'internalDeadlines', kind: 'internal' },
  },

  // permessi/assenze dipendenti
  {
    path: 'gestionepermessi',
    component: GestionePermessiComponent,
    canActivate: [AdminShellRedirectGuard, AuthGuard, AuthLevelGuard],
    data: { permission: 'EMPLOYEE_PERMITS_VIEW' },
  },
  {
    path: 'gestionepermessi/view/:id',
    component: PermissionDetailComponent,
    canActivate: [AdminShellRedirectGuard, AuthGuard, AuthLevelGuard],
    data: { permission: 'EMPLOYEE_PERMITS_VIEW' },
  },
  {
    path: 'gestioneassenze',
    component: GestionePermessiComponent,
    canActivate: [AdminShellRedirectGuard, AuthGuard, AuthLevelGuard],
    data: { permission: 'EMPLOYEE_PERMITS_VIEW' },
  },
  {
    path: 'leave-settings',
    component: LeaveSettingsComponent,
    canActivate: [AdminShellRedirectGuard, AuthGuard, AuthLevelGuard],
    data: { permission: 'EMPLOYEE_PERMITS_MANAGE' },
  },

  // documenti dipendenti / clienti
  {
    path: 'documenti/employee/:id',
    component: DocumentManagerComponent,
    canActivate: [AdminShellRedirectGuard, AuthGuard, AuthLevelGuard],
    data: { permission: 'EMPLOYEE_DOCS_VIEW' },
  },
  {
    path: 'documenti/client/:id',
    component: DocumentManagerComponent,
    canActivate: [AdminShellRedirectGuard, AuthGuard, AuthLevelGuard],
    data: { permission: 'CUSTOMER_DOCS_VIEW', allowConsultation: true },
  },

  // documenti interni
  {
    path: 'internal-documents',
    component: InternalDocumentsComponent,
    canActivate: [AdminShellRedirectGuard, AuthGuard, AuthLevelGuard],
    data: { permission: 'INTERNAL_DOCS_VIEW', allowConsultation: true },
  },

  // pdf viewer (usato in più contesti → lo lascio “solo autenticato”)
  {
    path: 'view-pdf',
    component: ViewPdfComponent,
    canActivate: [AdminShellRedirectGuard, AuthGuard],
  },

  // statistiche
  {
    path: 'statistiche',
    component: WorkCompletionStatsComponent,
    canActivate: [AdminShellRedirectGuard, AuthGuard, AuthLevelGuard],
    data: { permission: 'STATS_VIEW' },
  },
  {
    path: 'work-completion-stats',
    component: WorkCompletionStatsComponent,
    canActivate: [AdminShellRedirectGuard, AuthGuard, AuthLevelGuard],
    data: { permission: 'STATS_VIEW' },
  },

  // presenze
  {
    path: 'riepilogo-presenze-editabile',
    component: RiepilogoPresenzeEditabileComponent,
    canActivate: [AdminShellRedirectGuard, AuthGuard, AuthLevelGuard],
    data: { permission: 'ATTENDANCE_MANAGE' },
  },

  // ore clienti
  {
    path: 'riepilogo-ore-clienti',
    component: RiepilogoOreClientiComponent,
    canActivate: [AdminShellRedirectGuard, AuthGuard, AuthLevelGuard],
    data: { permission: 'CUSTOMERS_HOURS_VIEW', feature: 'customerHours' },
  },

  // turni
  {
    path: 'admin/shifts',
    component: ShiftHomeComponent,
    canActivate: [AdminShellRedirectGuard, AuthGuard, AuthLevelGuard],
    data: { permission: 'SHIFTS_VIEW' },
  },
  {
    path: 'admin/shifts/create',
    component: CreateShiftComponent,
    canActivate: [AdminShellRedirectGuard, AuthGuard, AuthLevelGuard],
    data: { permission: 'SHIFTS_MANAGE' },
  },

  // calendario
  {
    path: 'calendar-settings', component: CalendarSettingsComponent,
    canActivate: [AdminShellRedirectGuard, AuthGuard, AuthLevelGuard], data: { permission: 'CALENDAR_VIEW' },
  },
  {
    path: 'calendarHome',
    component: CalendarHomeComponent,
    canActivate: [AdminShellRedirectGuard, AuthGuard, AuthLevelGuard],
    data: { permission: 'CALENDAR_VIEW' },
  },
  {
    path: 'email',
    component: EmailHomeComponent,
    canActivate: [AdminShellRedirectGuard, AuthGuard, AuthLevelGuard],
    data: { permission: 'EMAIL_READ' },
  },

  // timbrature
  {
    path: 'stampingSettings', component: StampingSettingsComponent, canActivate: [AdminShellRedirectGuard, AuthGuard, AuthLevelGuard], data: { permission: 'STAMPING_WAREHOUSES_MANAGE' },
  },
  {
    path: 'timbratureHome',
    component: TimbratureHomeComponent,
    canActivate: [AdminShellRedirectGuard, AuthGuard, AuthLevelGuard],
    data: { permission: 'STAMPING_VIEW' },
  },
  {
    path: 'timbratureDettaglio/:employeeId/:date',
    component: TimbratureDettaglioComponent,
    canActivate: [AdminShellRedirectGuard, AuthGuard, AuthLevelGuard],
    data: { permission: 'STAMPING_VIEW' },
  },

  // cambio password (accesso base: basta essere loggato)
  {
    path: 'cambiapassword',
    component: CambiapasswordComponent,
    canActivate: [AdminShellRedirectGuard, AuthGuard],
  },
];

@NgModule({
  imports: [
    RouterModule.forRoot(routes, {
      scrollPositionRestoration: 'top',
      anchorScrolling: 'enabled',
    }),
  ],
  exports: [RouterModule],
})
export class AppRoutingModule {}
