from rest_framework import serializers

from api.models.data.inventory import Inventory
from api.serializers.data.base import DataRootSerializer


class InventorySerializer(DataRootSerializer):
    product_details = serializers.SerializerMethodField()

    class Meta:
        model = Inventory
        fields = "__all__"

    def get_product_details(self, obj):
        if obj.product:
            category = obj.product.category
            return {
                "id": obj.product.id,
                "name": obj.product.name,
                "barcode": obj.product.barcode,
                "category": category.id if category else None,
                "category_name": category.name if category else None,
            }
        return None
