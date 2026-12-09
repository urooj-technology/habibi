from django_filters.rest_framework import DjangoFilterBackend
from rest_framework import status
from rest_framework.decorators import action
from rest_framework.filters import SearchFilter
from rest_framework.response import Response

from account.permissions import ModuleCRUDPermission
from api.choices import DocumentStatus
from api.models.employee_advance import EmployeeAdvance, PayrollAdvanceAllocation
from api.serializers.employee_advance import EmployeeAdvanceSerializer
from api.services.accounting import document_posting
from api.views.data.base import DataRootViewSet
from api.views.data.pagination import CustomPagination
from api.views.document_base import PostableDocumentMixin


class EmployeeAdvanceViewSet(PostableDocumentMixin, DataRootViewSet):
    posting_sync = staticmethod(document_posting.sync_employee_advance)
    queryset = EmployeeAdvance.objects.select_related("employee", "cash_account").all()
    serializer_class = EmployeeAdvanceSerializer
    permission_classes = [ModuleCRUDPermission("hr")]
    filter_backends = [DjangoFilterBackend, SearchFilter]
    filterset_fields = ["status", "employee"]
    search_fields = ["reference", "memo", "employee__name"]
    pagination_class = CustomPagination
    audit_module = "hr"

    def cancel_document(self, request, pk=None):
        doc = self.get_object()
        if doc.status == DocumentStatus.POSTED:
            has_recovery = PayrollAdvanceAllocation.objects.filter(advance=doc).exists()
            if has_recovery or (doc.remaining_amount or 0) < (doc.amount or 0):
                return Response(
                    {
                        "detail": (
                            "This advance has already been recovered on payroll "
                            "and cannot be cancelled."
                        )
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )
        return super().cancel_document(request, pk=pk)

    @action(detail=False, methods=["get"], url_path="open-balances")
    def open_balances(self, request):
        """Return open advance remaining per employee for payroll autofill."""
        employee_id = request.query_params.get("employee")
        if employee_id:
            try:
                emp_id = int(employee_id)
            except (TypeError, ValueError):
                return Response(
                    {"detail": "Invalid employee id."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            balance = document_posting.open_advance_balance(emp_id)
            return Response({"balances": {str(emp_id): str(balance)}})

        balances = document_posting.open_advance_balances_map()
        return Response(
            {"balances": {str(k): str(v) for k, v in balances.items()}}
        )
