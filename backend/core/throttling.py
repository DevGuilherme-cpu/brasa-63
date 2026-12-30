import time

from django.conf import settings
from django.db import connection, transaction
from rest_framework.throttling import ScopedRateThrottle

CLEANUP_INTERVAL = 60  # segundos


class IPThrottle(ScopedRateThrottle):
    next_cleanup = 0.0  # por processo

    def allow_request(self, request, view):
        scope = getattr(view, "throttle_scope", None)
        if not scope:
            return True
        self.delete_expired()
        # O DRF lê, soma e grava em passos separados: sem a trava, uma rajada paralela
        # perderia contagens e passaria do limite.
        with transaction.atomic(), connection.cursor() as cursor:
            cursor.execute(
                "SELECT pg_advisory_xact_lock(hashtextextended(%s, 0))",
                [f"{scope}:{self.get_ident(request)}"],
            )
            return super().allow_request(request, view)

    def delete_expired(self):
        """O DatabaseCache só apaga vencidos quando enche; aqui os IPs saem a cada minuto de uso."""
        now = time.monotonic()
        if now < IPThrottle.next_cleanup:
            return
        IPThrottle.next_cleanup = now + CLEANUP_INTERVAL
        table = connection.ops.quote_name(settings.CACHES["default"]["LOCATION"])
        with connection.cursor() as cursor:
            cursor.execute(f"DELETE FROM {table} WHERE expires < now()")  # noqa: S608
