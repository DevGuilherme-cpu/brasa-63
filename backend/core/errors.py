from django.core.exceptions import RequestDataTooBig
from rest_framework import serializers
from rest_framework.exceptions import APIException, ParseError, ValidationError
from rest_framework.views import exception_handler as drf_exception_handler


class ApiError(APIException):
    """Erro previsto no contrato, com `code` próprio."""

    def __init__(self, code, message, status_code=409, **extra):
        super().__init__(message, code)
        self.status_code = status_code
        self.body = {"code": code, "message": message, **extra}


def not_found():
    return ApiError("not_found", "Não encontramos o que você procura.", 404)


def flatten(detail, path=""):
    """Achata os erros aninhados do DRF: {"items.0.quantity": ["..."]}."""
    if isinstance(detail, dict):
        pairs = detail.items()
    elif any(isinstance(entry, (dict, list)) for entry in detail):
        pairs = enumerate(detail)
    else:
        return {path or "non_field_errors": [str(entry) for entry in detail]}
    fields = {}
    for key, value in pairs:
        if value:
            fields |= flatten(value, f"{path}.{key}" if path else str(key))
    return fields


def exception_handler(exc, context):
    if isinstance(exc, RequestDataTooBig):
        exc = ParseError("O corpo enviado é grande demais.")
    response = drf_exception_handler(exc, context)
    if response is None:
        return None
    if isinstance(exc, ApiError):
        error = exc.body
    elif isinstance(exc, ValidationError):
        error = {
            "code": "validation_error",
            "message": "Confira os campos destacados.",
            "fields": flatten(exc.detail),
        }
    elif response.status_code == 404:
        error = not_found().body
    elif response.status_code == 400:
        error = {"code": "validation_error", "message": str(exc.detail), "fields": {}}
    elif response.status_code == 429:
        error = {"code": "throttled", "message": "Muitas tentativas. Aguarde um pouco e tente de novo."}
    else:
        error = {"code": exc.default_code, "message": str(exc.detail)}
    response.data = {"error": error}
    return response


class MissingItemSerializer(serializers.Serializer):
    slug = serializers.CharField()
    name = serializers.CharField()
    available = serializers.IntegerField()


class ErrorBodySerializer(serializers.Serializer):
    code = serializers.CharField()
    message = serializers.CharField()
    fields_ = serializers.DictField(
        child=serializers.ListField(child=serializers.CharField()), required=False
    )
    items = MissingItemSerializer(many=True, required=False)

    def get_fields(self):
        # `fields` é nome reservado em Serializer; no contrato o campo se chama assim.
        fields = super().get_fields()
        fields["fields"] = fields.pop("fields_")
        return fields


class ErrorSerializer(serializers.Serializer):
    error = ErrorBodySerializer()


def errors(*statuses):
    """Respostas de erro para o OpenAPI."""
    return dict.fromkeys(statuses, ErrorSerializer)
