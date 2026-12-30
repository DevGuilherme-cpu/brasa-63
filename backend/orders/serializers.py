from drf_spectacular.utils import PolymorphicProxySerializer, extend_schema_field
from rest_framework import serializers

from core.serializers import PhoneField, StrictSerializer

from .models import Order, OrderEvent, OrderItem, OrderItemIngredient

MONEY = {"max_digits": 10, "decimal_places": 2}


class ProductItemInputSerializer(StrictSerializer):
    type = serializers.ChoiceField(choices=["product"])
    product = serializers.CharField(max_length=50, help_text="slug do produto")
    quantity = serializers.IntegerField(min_value=1, max_value=20)


class CustomItemInputSerializer(StrictSerializer):
    type = serializers.ChoiceField(choices=["custom"])
    ingredients = serializers.ListField(
        child=serializers.CharField(max_length=50),
        allow_empty=False,
        min_length=1,
        max_length=50,
        help_text="slugs, de baixo para cima",
    )
    quantity = serializers.IntegerField(min_value=1, max_value=20)


@extend_schema_field(
    PolymorphicProxySerializer(
        component_name="OrderItemInput",
        serializers={"product": ProductItemInputSerializer, "custom": CustomItemInputSerializer},
        resource_type_field_name="type",
    )
)
class ItemInputField(serializers.Field):
    def to_internal_value(self, data):
        is_custom = isinstance(data, dict) and data.get("type") == "custom"
        serializer = (CustomItemInputSerializer if is_custom else ProductItemInputSerializer)(data=data)
        serializer.is_valid(raise_exception=True)
        return serializer.validated_data


class QuoteInputSerializer(StrictSerializer):
    items = serializers.ListField(child=ItemInputField(), allow_empty=False, min_length=1, max_length=20)


class OrderInputSerializer(QuoteInputSerializer):
    customer_name = serializers.CharField(max_length=80)
    phone = PhoneField()


class PayInputSerializer(StrictSerializer):
    outcome = serializers.ChoiceField(choices=["approve", "decline"])


class QuoteItemSerializer(serializers.Serializer):
    name = serializers.CharField()
    unit_price = serializers.DecimalField(**MONEY)
    quantity = serializers.IntegerField()
    subtotal = serializers.DecimalField(**MONEY)


class QuoteSerializer(serializers.Serializer):
    items = QuoteItemSerializer(many=True)
    total = serializers.DecimalField(**MONEY)


class OrderItemIngredientSerializer(serializers.ModelSerializer):
    class Meta:
        model = OrderItemIngredient
        fields = ["name", "extra_price"]
        read_only_fields = fields


class OrderItemSerializer(serializers.ModelSerializer):
    subtotal = serializers.DecimalField(**MONEY, read_only=True)
    ingredients = OrderItemIngredientSerializer(many=True, read_only=True)

    class Meta:
        model = OrderItem
        fields = ["name", "unit_price", "quantity", "subtotal", "ingredients"]
        read_only_fields = fields


class OrderEventSerializer(serializers.ModelSerializer):
    class Meta:
        model = OrderEvent
        fields = ["status", "created_at"]
        read_only_fields = fields


class OrderSerializer(serializers.ModelSerializer):
    items = OrderItemSerializer(many=True, read_only=True)
    events = OrderEventSerializer(many=True, read_only=True)

    class Meta:
        model = Order
        fields = ["public_id", "status", "total", "payment_simulated", "items", "events"]
        read_only_fields = fields
