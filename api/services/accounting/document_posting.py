"""GL posting for payroll, employee advances, and opening-balance documents."""

from __future__ import annotations

from decimal import Decimal

from django.db import transaction
from django.db.models import Sum

from api.choices import DocumentStatus
from api.models.accounting.account import AccountingAccount
from api.models.accounting.journal import JournalEntry
from api.services.accounting.chart import (
    account_by_code,
    ensure_default_chart,
    resolve_cash_bank_account,
)
from api.services.accounting.period_lock import assert_period_open
from api.services.accounting.posting import (
    _add_line,
    _assert_balanced,
    _delete_source,
)


_DATE_FIELDS = (
    "run_date",
    "advance_date",
    "entry_date",
    "payment_date",
)

ZERO = Decimal("0.00")
MONEY = Decimal("0.01")


def document_date(doc):
    for field in _DATE_FIELDS:
        value = getattr(doc, field, None)
        if value:
            return value.date() if hasattr(value, "date") and callable(value.date) else value
    raise ValueError("Document has no date for period lock check.")


def check_period_for_document(doc) -> None:
    assert_period_open(document_date(doc))


def delete_document_journal(source_type: str, source_id: int) -> None:
    _delete_source(source_type, source_id)


def employee_advance_receivable_account() -> AccountingAccount:
    ensure_default_chart()
    acc = (
        AccountingAccount.objects.filter(
            role=AccountingAccount.Role.EMPLOYEE_ADVANCE,
            is_active=True,
        )
        .order_by("code")
        .first()
    )
    if acc:
        return acc
    return account_by_code("1160")


def open_advance_balance(employee_id: int) -> Decimal:
    """Sum of remaining balances on posted advances for an employee."""
    from api.models.employee_advance import EmployeeAdvance

    total = (
        EmployeeAdvance.objects.filter(
            employee_id=employee_id,
            status=DocumentStatus.POSTED,
            remaining_amount__gt=0,
            is_deleted=False,
        ).aggregate(total=Sum("remaining_amount"))["total"]
        or ZERO
    )
    return total.quantize(MONEY)


def open_advance_balances_map(employee_ids=None) -> dict[int, Decimal]:
    """Map employee_id -> open advance remaining for many employees."""
    from api.models.employee_advance import EmployeeAdvance

    qs = EmployeeAdvance.objects.filter(
        status=DocumentStatus.POSTED,
        remaining_amount__gt=0,
        is_deleted=False,
    )
    if employee_ids is not None:
        qs = qs.filter(employee_id__in=employee_ids)
    rows = qs.values("employee_id").annotate(total=Sum("remaining_amount"))
    return {row["employee_id"]: (row["total"] or ZERO).quantize(MONEY) for row in rows}


def _reverse_payroll_advance_allocations(payroll_run) -> None:
    from api.models.employee_advance import PayrollAdvanceAllocation
    from api.models.payroll import PayrollRunLine

    line_ids = list(
        PayrollRunLine.objects.filter(payroll_run=payroll_run).values_list("id", flat=True)
    )
    if not line_ids:
        return
    allocations = list(
        PayrollAdvanceAllocation.objects.filter(payroll_line_id__in=line_ids).select_related(
            "advance"
        )
    )
    for alloc in allocations:
        adv = alloc.advance
        adv.remaining_amount = (adv.remaining_amount + alloc.amount).quantize(MONEY)
        adv.save(update_fields=["remaining_amount", "updated_at"])
    PayrollAdvanceAllocation.objects.filter(payroll_line_id__in=line_ids).delete()


def _allocate_payroll_deductions(payroll_run) -> None:
    """FIFO draw-down of open advances matching each line's deductions."""
    from api.models.employee_advance import EmployeeAdvance, PayrollAdvanceAllocation
    from api.models.payroll import PayrollRunLine

    lines = PayrollRunLine.objects.filter(payroll_run=payroll_run).select_related("employee")
    for line in lines:
        to_recover = (line.deductions or ZERO).quantize(MONEY)
        if to_recover <= 0:
            continue
        advances = list(
            EmployeeAdvance.objects.filter(
                employee_id=line.employee_id,
                status=DocumentStatus.POSTED,
                remaining_amount__gt=0,
                is_deleted=False,
            ).order_by("advance_date", "id")
        )
        open_total = sum((a.remaining_amount for a in advances), ZERO)
        if to_recover > open_total + MONEY:
            raise ValueError(
                f"Deductions ({to_recover}) exceed open advances ({open_total}) "
                f"for employee #{line.employee_id}."
            )
        remaining_to_alloc = to_recover
        for adv in advances:
            if remaining_to_alloc <= 0:
                break
            take = min(adv.remaining_amount, remaining_to_alloc).quantize(MONEY)
            if take <= 0:
                continue
            PayrollAdvanceAllocation.objects.create(
                payroll_line=line,
                advance=adv,
                amount=take,
            )
            adv.remaining_amount = (adv.remaining_amount - take).quantize(MONEY)
            adv.save(update_fields=["remaining_amount", "updated_at"])
            remaining_to_alloc = (remaining_to_alloc - take).quantize(MONEY)


@transaction.atomic
def sync_payroll_run(payroll_run) -> None:
    from api.models.payroll import PayrollRunLine

    # Always reverse prior allocations first so re-post / cancel stays consistent
    _reverse_payroll_advance_allocations(payroll_run)
    _delete_source(JournalEntry.SourceType.PAYROLL_RUN, payroll_run.pk)

    if getattr(payroll_run, "is_deleted", False):
        return
    if payroll_run.status != DocumentStatus.POSTED:
        return

    wage_exp = account_by_code("6100")
    cash_acc = account_by_code("1000")
    receivable = employee_advance_receivable_account()

    entry = JournalEntry.objects.create(
        reference=payroll_run.reference or f"PAYROLL-{payroll_run.pk}",
        memo=payroll_run.memo or f"Payroll run #{payroll_run.pk}",
        entry_date=payroll_run.run_date,
        source_type=JournalEntry.SourceType.PAYROLL_RUN,
        source_id=payroll_run.pk,
    )

    gross_total = ZERO
    ded_total = ZERO
    net_total = ZERO

    for line in PayrollRunLine.objects.filter(payroll_run=payroll_run).select_related(
        "employee"
    ):
        gross = (line.gross_amount or ZERO).quantize(MONEY)
        ded = (line.deductions or ZERO).quantize(MONEY)
        net = (line.net_amount or ZERO).quantize(MONEY)
        emp_name = line.employee.name if line.employee else str(line.employee_id)

        if gross <= 0 and ded <= 0 and net <= 0:
            continue

        if gross > 0:
            gross_total += gross
            _add_line(
                entry,
                wage_exp,
                gross,
                ZERO,
                line_memo=f"Payroll wages — {emp_name}",
            )
        if ded > 0:
            ded_total += ded
            _add_line(
                entry,
                receivable,
                ZERO,
                ded,
                line_memo=f"Advance recovery — {emp_name}",
            )
        if net > 0:
            net_total += net
            _add_line(
                entry,
                cash_acc,
                ZERO,
                net,
                line_memo=f"Net pay — {emp_name}",
            )

    if gross_total <= 0 and ded_total <= 0 and net_total <= 0:
        entry.delete()
        return

    _assert_balanced(entry)
    _allocate_payroll_deductions(payroll_run)


@transaction.atomic
def sync_employee_advance(advance) -> None:
    _delete_source(JournalEntry.SourceType.EMPLOYEE_ADVANCE, advance.pk)

    if getattr(advance, "is_deleted", False):
        return

    if advance.status != DocumentStatus.POSTED:
        # Draft / cancelled — clear remaining so it is not counted as open
        if advance.remaining_amount != ZERO:
            advance.remaining_amount = ZERO
            advance.save(update_fields=["remaining_amount", "updated_at"])
        return

    amount = (advance.amount or ZERO).quantize(MONEY)
    if amount <= 0:
        raise ValueError("Advance amount must be greater than zero.")

    # Block cancel path already handled above; block posting if partially recovered
    # when re-syncing after allocations exist — keep remaining as-is if already set
    # from prior recovery. Fresh post sets remaining = amount.
    from api.models.employee_advance import PayrollAdvanceAllocation

    has_recovery = PayrollAdvanceAllocation.objects.filter(advance=advance).exists()
    if not has_recovery:
        advance.remaining_amount = amount
        advance.save(update_fields=["remaining_amount", "updated_at"])

    cash_acc = resolve_cash_bank_account(getattr(advance, "cash_account_id", None))
    if cash_acc is None:
        cash_acc = account_by_code("1000")
    receivable = employee_advance_receivable_account()

    emp_name = advance.employee.name if advance.employee_id else str(advance.employee_id)
    entry = JournalEntry.objects.create(
        reference=advance.reference or f"ADV-{advance.pk}",
        memo=advance.memo or f"Employee advance — {emp_name}",
        entry_date=advance.advance_date,
        source_type=JournalEntry.SourceType.EMPLOYEE_ADVANCE,
        source_id=advance.pk,
    )
    _add_line(
        entry,
        receivable,
        amount,
        ZERO,
        line_memo=f"Advance to {emp_name}",
    )
    _add_line(
        entry,
        cash_acc,
        ZERO,
        amount,
        line_memo=f"Cash paid — advance {emp_name}",
    )
    _assert_balanced(entry)


@transaction.atomic
def sync_opening_balance(entry) -> None:
    from api.services.accounting.chart import opening_balance_equity_account

    _delete_source(JournalEntry.SourceType.OPENING_BALANCE, entry.pk)
    if getattr(entry, "is_deleted", False):
        return
    if entry.status != DocumentStatus.POSTED:
        return

    debit = entry.debit_amount or Decimal("0")
    credit = entry.credit_amount or Decimal("0")
    if debit <= 0 and credit <= 0:
        return
    if debit > 0 and credit > 0:
        raise ValueError("Opening balance must be either a debit or a credit, not both.")

    target = entry.account
    equity = opening_balance_equity_account(currency=getattr(target, "currency", "AFN"))
    if equity.pk == target.pk:
        raise ValueError(
            "Choose a different account — opening balance equity is the automatic offset."
        )

    je = JournalEntry.objects.create(
        reference=f"OB-{entry.pk}",
        memo=entry.memo or f"Opening balance #{entry.pk}",
        entry_date=entry.entry_date,
        source_type=JournalEntry.SourceType.OPENING_BALANCE,
        source_id=entry.pk,
    )
    _add_line(je, target, debit, credit, line_memo=entry.memo or "Opening balance")
    _add_line(
        je,
        equity,
        credit,
        debit,
        line_memo="Opening balance equity offset",
    )
    _assert_balanced(je)
