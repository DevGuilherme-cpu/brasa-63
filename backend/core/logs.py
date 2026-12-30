import logging
import re

UUID = re.compile(r"[0-9a-f]{8}(-?[0-9a-f]{4}){3}-?[0-9a-f]{12}", re.IGNORECASE)


class MaskUUID(logging.Filter):
    """O UUID na URL é a única credencial do pedido e da reserva: não pode ficar no log."""

    def filter(self, record):
        record.msg = UUID.sub("<uuid>", record.getMessage())
        record.args = ()
        return True
