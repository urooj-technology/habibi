from decimal import Decimal

from rest_framework import serializers

from api.choices import DocumentStatus
from api.models.employee_advance import EmployeeAdvance
from api.serializers.data.base import DataRootSerializer
from api.services.accounting.chart import resolve_cash_bank_account


class EmployeeAdvanceSerializer(DataRootSerializer):
    employee_details = serializers.SerializerMethodField(read_only=True)
    cash_account_details = serializers.SerializerMethodField(read_only=True)
    recovered_amount = serializers.SerializerMethodField(read_only=True)

    class Meta:
        model = EmployeeAdvance
        fields = "__all__"
        read_only_fields = (
            "remaining_amount",
            "employee_details",
            "cash_account_details",
            "recovered_amount",
        )

    def get_employee_details(self, obj):
        emp = obj.employee
        if not emp:
            return None
        return {
            "id": emp.id,
            "name": emp.name,
            "fathername": emp.fathername,
            "contact": emp.contact,
            "salary": str(emp.salary) if emp.salary is not None else None,
        }

    def get_cash_account_details(self, obj):
        acc = obj.cash_account
        if not acc:
            return None
        return {"id": acc.id, "code": acc.code, "name": acc.name}

    def get_recovered_amount(self, obj):
        amount = obj.amount or Decimal("0")
        remaining = obj.remaining_amount or Decimal("0")
        if obj.status != DocumentStatus.POSTED:
            return "0.00"
        return str((amount - remaining).quantize(Decimal("0.01")))

    def validate(self, attrs):
        if self.instance and self.instance.status != DocumentStatus.DRAFT:
            raise serializers.ValidationError("Only draft advances can be edited.")

        amount = attrs.get("amount", getattr(self.instance, "amount", None))
        if amount is not None and amount <= 0:
            raise serializers.ValidationError(
                {"amount": "Advance amount must be greater than zero."}
            )

        cash_account = attrs.get("cash_account", serializers.empty)
        if cash_account is serializers.empty:
            cash_id = getattr(self.instance, "cash_account_id", None) if self.instance else None
        else:
            cash_id = cash_account.pk if cash_account else None
        if cash_id is not None and resolve_cash_bank_account(cash_id) is None:
            raise serializers.ValidationError(
                {"cash_account": "Select an active cash or bank account."}
            )
        return attrs

    def create(self, validated_data):
        validated_data["remaining_amount"] = Decimal("0.00")
        validated_data.pop("status", None)
        return super().create(validated_data)

    def update(self, instance, validated_data):
        validated_data.pop("status", None)
        validated_data.pop("remaining_amount", None)
        return super().update(instance, validated_data)
