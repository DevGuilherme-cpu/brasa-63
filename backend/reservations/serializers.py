from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers

from core.serializers import PhoneField, StrictSerializer

from .models import Reservation

PARTY_SIZE = {"min_value": 1, "max_value": 8}


# O TimeField sairia no OpenAPI como `format: time`, que exige segundos.
@extend_schema_field({"type": "string", "pattern": r"^\d{2}:\d{2}$", "example": "20:00"})
class SlotTimeField(serializers.TimeField):
    def __init__(self, **kwargs):
        super().__init__(format="%H:%M", input_formats=["%H:%M"], **kwargs)


class AvailabilityQuerySerializer(serializers.Serializer):
    date = serializers.DateField()
    party_size = serializers.IntegerField(**PARTY_SIZE)


class SlotSerializer(serializers.Serializer):
    time = SlotTimeField()
    available = serializers.BooleanField()
    seats_left = serializers.IntegerField()


class AvailabilitySerializer(serializers.Serializer):
    date = serializers.DateField()
    slots = SlotSerializer(many=True)


class ReservationInputSerializer(StrictSerializer):
    date = serializers.DateField()
    time = SlotTimeField()
    party_size = serializers.IntegerField(**PARTY_SIZE)
    name = serializers.CharField(max_length=80)
    phone = PhoneField()


class ReservationSerializer(serializers.ModelSerializer):
    date = serializers.DateField(source="slot.date", read_only=True)
    time = SlotTimeField(source="slot.time", read_only=True)

    class Meta:
        model = Reservation
        fields = ["public_id", "status", "date", "time", "party_size", "name"]
        read_only_fields = fields
