import hashlib
import json
from uuid import UUID

from drf_spectacular.utils import OpenApiParameter
from rest_framework.exceptions import ValidationError

from .errors import ApiError

IDEMPOTENCY_HEADER = OpenApiParameter(
    "Idempotency-Key",
    UUID,
    OpenApiParameter.HEADER,
    required=True,
    description="UUID gerado pelo cliente. Repetir a chave devolve o registro original com 200.",
)


def read_key(request):
    try:
        return UUID(request.headers.get("Idempotency-Key", ""))
    except ValueError:
        raise ValidationError({"Idempotency-Key": ["Envie um UUID neste cabeçalho."]}) from None


def hash_request(data):
    return hashlib.sha256(json.dumps(data, sort_keys=True, default=str).encode()).hexdigest()


def check_replay(record, request_hash):
    if record.request_hash != request_hash:
        raise ApiError("idempotency_conflict", "Esta chave já foi usada com outro conteúdo.")
