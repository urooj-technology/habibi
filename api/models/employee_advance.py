"""Employee salary advances (cash paid before payroll, recovered as deductions)."""

from decimal import Decimal

from django.db import models
from django.utils import timezone

from api.choices import DocumentStatus
from api.models.data.base import DataRoot
from api.models.data.employee import Employee


class EmployeeAdvance(DataRoot):
    employee = models.ForeignKey(
        Employee, on_delete=models.PROTECT, related_name="advances"
    )
    advance_date = models.DateField(default=timezone.now)
    amount = models.DecimalField(max_digits=18, decimal_places=2)
    remaining_amount = models.DecimalField(
        max_digits=18, decimal_places=2, default=Decimal("0.00")
    )
    cash_account = models.ForeignKey(
        "api.AccountingAccount",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="employee_advances",
    )
    status = models.CharField(
        max_length=16,
        choices=DocumentStatus.choices,
        default=DocumentStatus.DRAFT,
        db_index=True,
    )
    reference = models.CharField(max_length=64, blank=True, default="")
    memo = models.TextField(blank=True, default="")

    class Meta:
        ordering = ("-advance_date", "-id")

    def __str__(self):
        return f"Advance #{self.pk} — {self.employee_id} {self.amount}"


class PayrollAdvanceAllocation(DataRoot):
    """Links a payroll deduction to one or more advances (FIFO recovery)."""

    payroll_line = models.ForeignKey(
        "api.PayrollRunLine",
        on_delete=models.CASCADE,
        related_name="advance_allocations",
    )
    advance = models.ForeignKey(
        EmployeeAdvance,
        on_delete=models.PROTECT,
        related_name="payroll_allocations",
    )
    amount = models.DecimalField(max_digits=18, decimal_places=2)

    class Meta:
        ordering = ("id",)
