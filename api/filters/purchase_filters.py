import django_filters

from api.models.data.purchase import Purchase


class PurchaseFilter(django_filters.FilterSet):
    """Filters for purchase list: supplier, date range, product."""

    date_from = django_filters.DateFilter(
        field_name="purchase_date",
        lookup_expr="gte",
    )
    date_to = django_filters.DateFilter(
        field_name="purchase_date",
        lookup_expr="lte",
    )
    product = django_filters.NumberFilter(
        field_name="purchase_items__product_id",
        distinct=True,
    )

    class Meta:
        model = Purchase
        fields = ["supplier"]
