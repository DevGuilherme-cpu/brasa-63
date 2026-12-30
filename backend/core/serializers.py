import re
from collections.abc import Mapping

from rest_framework import serializers

from .models import ContactMessage


def validated(serializer_class, data):
    serializer = serializer_class(data=data)
    serializer.is_valid(raise_exception=True)
    return serializer.validated_data


# Comentário, e não docstring: a docstring viraria descrição de cada esquema no OpenAPI.
# Recusa campos desconhecidos, como um preço enviado pelo cliente.
class StrictSerializer(serializers.Serializer):
    def to_internal_value(self, data):
        if isinstance(data, Mapping) and (unknown := set(data) - set(self.fields)):
            raise serializers.ValidationError({name: ["Campo não permitido."] for name in sorted(unknown)})
        return super().to_internal_value(data)


class PhoneField(serializers.CharField):
    """Telefone brasileiro com DDD; devolve só os números."""

    def __init__(self, **kwargs):
        super().__init__(max_length=20, **kwargs)

    def to_internal_value(self, data):
        text = super().to_internal_value(data)
        digits = re.sub(r"[\s()+.-]", "", text)
        if len(digits) > 11:
            digits = digits.removeprefix("55")
        if not re.fullmatch(r"[1-9]{2}(9[0-9]{8}|[2-5][0-9]{7})", digits):
            raise serializers.ValidationError("Informe o DDD e o número.")
        return digits


class ContactSerializer(StrictSerializer, serializers.ModelSerializer):
    message = serializers.CharField(max_length=2000)

    class Meta:
        model = ContactMessage
        fields = ["name", "email", "message"]


class HealthSerializer(serializers.Serializer):
    status = serializers.CharField()
