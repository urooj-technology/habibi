import django_filters

from api.models.data.inventory import Inventory


class InventoryFilter(django_filters.FilterSet):
    """POS / stock list filters: category, exact barcode, in-stock only."""

    category = django_filters.NumberFilter(field_name="product__category_id")
    barcode = django_filters.CharFilter(
        field_name="product__barcode",
        lookup_expr="exact",
    )
    in_stock = django_filters.BooleanFilter(method="filter_in_stock")

    class Meta:
        model = Inventory
        fields = ["product", "category", "barcode", "in_stock"]

    def filter_in_stock(self, queryset, name, value):
        if value is True:
            return queryset.filter(quantity__gt=0)
        if value is False:
            return queryset.filter(quantity__lte=0)
        return queryset
