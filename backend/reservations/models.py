import uuid

from django.db import models
from django.db.models import F, Q


class ReservationSlot(models.Model):
    date = models.DateField("data")
    time = models.TimeField("horário")
    capacity = models.PositiveSmallIntegerField("lugares")
    reserved = models.PositiveSmallIntegerField("reservados", default=0)

    class Meta:
        verbose_name = "turno"
        ordering = ["-date", "time"]
        constraints = [
            models.UniqueConstraint(fields=["date", "time"], name="slot_unique"),
            models.CheckConstraint(
                condition=Q(reserved__gte=0, reserved__lte=F("capacity")), name="slot_within_capacity"
            ),
        ]

    def __str__(self):
        return f"{self.date:%d/%m/%Y} às {self.time:%H:%M}"


class Reservation(models.Model):
    class Status(models.TextChoices):
        CONFIRMED = "confirmed", "confirmada"
        CANCELED = "canceled", "cancelada"

    public_id = models.UUIDField("código", default=uuid.uuid4, unique=True)
    idempotency_key = models.UUIDField(unique=True)
    request_hash = models.CharField(max_length=64)
    slot = models.ForeignKey(
        ReservationSlot, models.PROTECT, related_name="reservations", verbose_name="turno"
    )
    party_size = models.PositiveSmallIntegerField("pessoas")
    name = models.CharField("nome", max_length=80)
    phone = models.CharField("telefone", max_length=11)
    status = models.CharField("status", max_length=10, choices=Status, default=Status.CONFIRMED)
    created_at = models.DateTimeField("criada em", auto_now_add=True)

    class Meta:
        verbose_name = "reserva"
        ordering = ["-slot__date", "slot__time", "id"]

    def __str__(self):
        return f"Reserva {self.pk}"
