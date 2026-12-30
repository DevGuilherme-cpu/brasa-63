import json

from rest_framework.exceptions import ParseError
from rest_framework.parsers import JSONParser


class SafeJSONParser(JSONParser):
    """Só entrega às views um objeto JSON cujo texto cabe em UTF-8."""

    def parse(self, stream, media_type=None, parser_context=None):
        try:
            data = super().parse(stream, media_type, parser_context)
            # Um \ud800 solto passa pelo leitor de JSON, mas não vira UTF-8 no banco nem na resposta.
            json.dumps(data, ensure_ascii=False).encode()
        except (ParseError, RecursionError, UnicodeEncodeError):
            raise ParseError("O corpo enviado não é um JSON válido.") from None
        if not isinstance(data, dict):
            raise ParseError("Envie um objeto JSON no corpo.")
        return data
