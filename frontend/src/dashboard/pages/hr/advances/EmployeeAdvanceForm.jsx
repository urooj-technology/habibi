import React, { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Save, X, HandCoins, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";

import useFetchObject from "../../../../api/useFetchObject";
import useFetchObjects from "../../../../api/useFetchObjects";
import useAdd from "../../../../api/useAdd";
import useUpdate from "../../../../api/useUpdate";
import { useAuth } from "../../../../context/AuthContext";
import PageHeader from "../../../../components/PageHeader";
import { FormTextField, FormDatePicker } from "../../../../components/FormFields";
import { InlineAlert } from "../../../../components/AlertMessage";
import { FullPageLoader } from "../../../../components/LoadingScreen";
import SearchableSelect from "../../../../components/SearchableSelect";
import {
  FormShell,
  FormBody,
  FormGrid,
  FormSection,
  FormRow,
} from "../../../../components/FormShell";
import { employeeAdvanceConfig } from "./advanceWorkflowConfig";

const money = (n) =>
  Number(n || 0).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

const EmployeeAdvanceForm = ({ config = employeeAdvanceConfig }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const employeeParam = searchParams.get("employee");
  const isEdit = Boolean(id);
  const auth = useAuth();
  const token = auth?.user?.token;
  const hydratedRef = useRef(false);

  const {
    i18nPrefix,
    apiPath,
    routeBase,
    breadcrumbs,
    workflowI18nPrefix = "payrollWorkflow",
  } = config;

  const [form, setForm] = useState({
    advance_date: new Date().toISOString().split("T")[0],
    employee: null,
    amount: "",
    cash_account: null,
    reference: "",
    memo: "",
  });
  const [formError, setFormError] = useState("");

  const { data: doc, isLoading: fetchLoading } = useFetchObject(
    [apiPath, id],
    apiPath,
    id,
    token
  );

  const { data: employeesData, isLoading: employeesLoading } = useFetchObjects(
    ["employees"],
    "employees/?page_size=500",
    token
  );
  const employees = useMemo(
    () =>
      Array.isArray(employeesData) ? employeesData : employeesData?.results || [],
    [employeesData]
  );

  const { data: accountsData, isLoading: accountsLoading } = useFetchObjects(
    ["accounting-accounts-cash"],
    "accounting/accounts/?page_size=500",
    token
  );
  const cashAccounts = useMemo(() => {
    const arr = Array.isArray(accountsData)
      ? accountsData
      : accountsData?.results || [];
    return arr.filter((a) => a?.role === "CASH" || a?.role === "BANK");
  }, [accountsData]);

  const { handleAdd, loading: addLoading } = useAdd(
    apiPath,
    token,
    routeBase,
    t(`${i18nPrefix}.createSuccess`),
    t(`${i18nPrefix}.createError`)
  );

  const { handleUpdate, loading: updateLoading } = useUpdate(
    apiPath,
    token,
    routeBase,
    t(`${i18nPrefix}.updateSuccess`),
    t(`${i18nPrefix}.updateError`)
  );

  useEffect(() => {
    if (isEdit || !employeeParam || !employees.length) return;
    const emp = employees.find((e) => String(e.id) === String(employeeParam));
    if (emp) setForm((prev) => ({ ...prev, employee: emp }));
  }, [isEdit, employeeParam, employees]);

  useEffect(() => {
    if (!doc || !isEdit || hydratedRef.current) return;
    const empId = doc.employee?.id ?? doc.employee;
    const emp =
      employees.find((e) => Number(e.id) === Number(empId)) ||
      (doc.employee_details
        ? { id: empId, ...doc.employee_details }
        : empId
          ? { id: empId }
          : null);
    const cashId = doc.cash_account?.id ?? doc.cash_account;
    const cash =
      cashAccounts.find((a) => Number(a.id) === Number(cashId)) ||
      (doc.cash_account_details
        ? { id: cashId, ...doc.cash_account_details }
        : null);
    setForm({
      advance_date: doc.advance_date || "",
      employee: emp,
      amount: doc.amount != null ? String(doc.amount) : "",
      cash_account: cash,
      reference: doc.reference || "",
      memo: doc.memo || "",
    });
    hydratedRef.current = true;
  }, [doc, isEdit, employees, cashAccounts]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setForm((prev) => ({ ...prev, [name]: value }));
    setFormError("");
  };

  const validate = () => {
    if (!form.advance_date) return t("validation.required");
    if (!form.employee?.id)
      return t(`${i18nPrefix}.employeeRequired`, "Select an employee");
    const amount = Number.parseFloat(form.amount || 0);
    if (!Number.isFinite(amount) || amount <= 0)
      return t(`${i18nPrefix}.amountRequired`, "Enter a valid advance amount");
    return "";
  };

  const handleSubmit = () => {
    const err = validate();
    if (err) {
      setFormError(err);
      return;
    }
    const payload = {
      advance_date: form.advance_date,
      employee: form.employee.id,
      amount: form.amount,
      cash_account: form.cash_account?.id || null,
      reference: form.reference || "",
      memo: form.memo || "",
    };
    if (isEdit) handleUpdate(id, payload);
    else handleAdd(payload);
  };

  const loading = addLoading || updateLoading;
  const readOnly = isEdit && doc?.status && doc.status !== "DRAFT";

  if (isEdit && fetchLoading) {
    return <FullPageLoader message="common.loading" />;
  }

  return (
    <FormShell>
      <PageHeader
        title={t(isEdit ? `${i18nPrefix}.editTitle` : `${i18nPrefix}.addTitle`)}
        subtitle={t(
          isEdit ? `${i18nPrefix}.editSubtitle` : `${i18nPrefix}.addSubtitle`
        )}
        backButton={routeBase}
        backButtonLabel={t("common.backToList")}
        breadcrumbs={breadcrumbs.map((b) => ({ ...b, label: t(b.label) }))}
        actions={[
          <Button
            key="cancel"
            variant="outline"
            onClick={() => navigate(routeBase)}
            disabled={loading}
          >
            <X className="h-4 w-4" />
            {t("common.cancel")}
          </Button>,
          !readOnly ? (
            <Button key="save" onClick={handleSubmit} disabled={loading}>
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Save className="h-4 w-4" />
              )}
              {loading ? t("common.saving") : t("common.save")}
            </Button>
          ) : null,
        ]}
        icon={<HandCoins className="h-5 w-5" />}
      />

      <FormBody>
        {readOnly ? (
          <InlineAlert
            severity="info"
            message={t(`${workflowI18nPrefix}.readOnlyPosted`)}
            title={t("common.status")}
          />
        ) : null}

        {formError ? (
          <InlineAlert
            severity="error"
            message={formError}
            title={t("common.error")}
          />
        ) : null}

        <FormGrid>
          <FormSection
            span="twoThirds"
            icon={<HandCoins className="h-5 w-5" />}
            title={t(`${i18nPrefix}.headerInfo`)}
            description={t(
              `${i18nPrefix}.headerInfoSub`,
              "Cash paid to the employee before payroll"
            )}
          >
            <FormRow cols={2}>
              <FormDatePicker
                name="advance_date"
                label={`${i18nPrefix}.advance_date`}
                value={form.advance_date}
                onChange={handleChange}
                disabled={readOnly}
              />
              <div>
                <p className="mb-1.5 text-sm font-medium text-foreground">
                  {t("hr.employees")}
                </p>
                <SearchableSelect
                  options={employees}
                  value={form.employee}
                  onChange={(val) => {
                    setForm((prev) => ({ ...prev, employee: val }));
                    setFormError("");
                  }}
                  getOptionLabel={(e) => e?.name || `#${e?.id || ""}`}
                  loading={employeesLoading}
                  disabled={readOnly}
                  placeholder="hr.employees"
                />
              </div>
            </FormRow>

            <FormRow cols={2}>
              <FormTextField
                name="amount"
                label={`${i18nPrefix}.amount`}
                type="number"
                value={form.amount}
                onChange={handleChange}
                disabled={readOnly}
                fullWidth
              />
              <div>
                <p className="mb-1.5 text-sm font-medium text-foreground">
                  {t(`${i18nPrefix}.cash_account`, "Cash / bank account")}
                </p>
                <SearchableSelect
                  options={cashAccounts}
                  value={form.cash_account}
                  onChange={(val) =>
                    setForm((prev) => ({ ...prev, cash_account: val }))
                  }
                  getOptionLabel={(a) =>
                    a ? `${a.code || ""} — ${a.name || ""}` : ""
                  }
                  loading={accountsLoading}
                  disabled={readOnly}
                  placeholder={t(
                    `${i18nPrefix}.cashAccountHint`,
                    "Default cash if empty"
                  )}
                />
              </div>
            </FormRow>

            <FormRow cols={1}>
              <FormTextField
                name="reference"
                label={`${i18nPrefix}.reference`}
                value={form.reference}
                onChange={handleChange}
                disabled={readOnly}
                fullWidth
              />
            </FormRow>

            <FormTextField
              name="memo"
              label={`${i18nPrefix}.memo`}
              value={form.memo}
              onChange={handleChange}
              multiline
              rows={2}
              disabled={readOnly}
              fullWidth
            />
          </FormSection>

          <FormSection
            span="third"
            title={t("accounting.summary", "Summary")}
            description={t(
              `${i18nPrefix}.summarySub`,
              "Recovered automatically on payroll"
            )}
          >
            <div className="space-y-2 rounded-md border border-border bg-muted/30 p-3">
              <div className="flex items-center justify-between text-xs">
                <span className="text-muted-foreground">
                  {t("common.status", "Status")}
                </span>
                <span className="font-semibold text-foreground">
                  {readOnly
                    ? t(`${workflowI18nPrefix}.status.POSTED`, "Posted")
                    : t(`${workflowI18nPrefix}.status.DRAFT`, "Draft")}
                </span>
              </div>
              <div className="flex items-center justify-between border-t border-border pt-2 text-sm">
                <span className="font-medium text-foreground">
                  {t(`${i18nPrefix}.amount`)}
                </span>
                <span className="font-bold text-primary tabular-nums">
                  {money(form.amount)}
                </span>
              </div>
              {isEdit && doc?.remaining_amount != null ? (
                <div className="flex items-center justify-between text-xs">
                  <span className="text-muted-foreground">
                    {t(`${i18nPrefix}.remaining`)}
                  </span>
                  <span className="font-semibold tabular-nums">
                    {money(doc.remaining_amount)}
                  </span>
                </div>
              ) : null}
            </div>
            <p className="text-xs text-muted-foreground">
              {t(
                `${i18nPrefix}.recoveryHint`,
                "At payroll time this advance is deducted from net pay."
              )}
            </p>
          </FormSection>
        </FormGrid>
      </FormBody>
    </FormShell>
  );
};

export default EmployeeAdvanceForm;
