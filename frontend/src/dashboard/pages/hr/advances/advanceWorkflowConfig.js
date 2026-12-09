export const employeeAdvanceConfig = {
  i18nPrefix: "employeeAdvance",
  apiPath: "payroll/advances",
  routeBase: "/app/hr/advances",
  dateField: "advance_date",
  showPostActions: true,
  workflowI18nPrefix: "payrollWorkflow",
  breadcrumbs: [
    { link: "/app/dashboard", label: "navigation.dashboard" },
    { link: "/app/hr/employees", label: "hr.title" },
    { link: "/app/hr/advances", label: "hr.advances" },
  ],
  listColumns: [
    { id: "id", label: "common.id" },
    { id: "advance_date", label: "employeeAdvance.advance_date" },
    { id: "employee_name", label: "hr.employees" },
    { id: "amount", label: "common.amount" },
    { id: "remaining_amount", label: "employeeAdvance.remaining" },
    { id: "status", label: "common.status" },
  ],
};
