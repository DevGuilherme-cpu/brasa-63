from datetime import datetime, time, timedelta

from django.db import transaction
from django.db.models import F
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from core.errors import ApiError, not_found
from core.idempotency import check_replay, hash_request

from .models import Reservation, ReservationSlot

SLOT_TIMES = [time(18), time(20), time(22)]
SLOT_CAPACITY = 40
CLOSED_WEEKDAY = 0  # segunda-feira
MAX_DAYS_AHEAD = 60


def check_date(date):
    today = timezone.localdate()
    if not today <= date <= today + timedelta(days=MAX_DAYS_AHEAD):
        raise ValidationError({"date": [f"Escolha uma data de hoje até {MAX_DAYS_AHEAD} dias."]})


def has_started(date, slot_time):
    return timezone.make_aware(datetime.combine(date, slot_time)) <= timezone.now()


def day_slots(date, party_size):
    check_date(date)
    if date.weekday() == CLOSED_WEEKDAY:
        return []
    saved = {slot.time: slot for slot in ReservationSlot.objects.filter(date=date)}
    slots = []
    for slot_time in SLOT_TIMES:
        slot = saved.get(slot_time)
        seats_left = slot.capacity - slot.reserved if slot else SLOT_CAPACITY
        available = seats_left >= party_size and not has_started(date, slot_time)
        slots.append({"time": slot_time, "available": available, "seats_left": seats_left})
    return slots


def create_reservation(key, data):
    """Devolve (reserva, criada). A mesma chave nunca reserva duas vezes."""
    request_hash = hash_request(data)
    # Antes das regras de data: a repetição vale mesmo que o turno já tenha começado.
    reservation = Reservation.objects.filter(idempotency_key=key).first()
    if reservation:
        check_replay(reservation, request_hash)
        return reservation, False

    date, slot_time = data["date"], data["time"]
    check_date(date)
    if date.weekday() == CLOSED_WEEKDAY:
        raise ValidationError({"date": ["A casa fecha às segundas."]})
    if slot_time not in SLOT_TIMES:
        raise ValidationError({"time": ["Escolha 18:00, 20:00 ou 22:00."]})
    if has_started(date, slot_time):
        raise ValidationError({"time": ["Este turno já começou."]})

    party_size = data["party_size"]
    with transaction.atomic():
        slot, _ = ReservationSlot.objects.get_or_create(
            date=date, time=slot_time, defaults={"capacity": SLOT_CAPACITY}
        )
        # O registro vem antes dos lugares: numa repetição simultânea, só um chega a somar.
        reservation, created = Reservation.objects.get_or_create(
            idempotency_key=key,
            defaults={
                "request_hash": request_hash,
                "slot": slot,
                "party_size": party_size,
                "name": data["name"],
                "phone": data["phone"],
            },
        )
        if created:
            row = ReservationSlot.objects.filter(pk=slot.pk, reserved__lte=F("capacity") - party_size)
            if not row.update(reserved=F("reserved") + party_size):
                raise ApiError("slot_full", "Não há lugares para o grupo neste turno.")
    check_replay(reservation, request_hash)
    return reservation, created


def get_reservation(public_id):
    reservation = Reservation.objects.select_related("slot").filter(public_id=public_id).first()
    if not reservation:
        raise not_found()
    return reservation


def cancel_reservation(public_id):
    reservation = get_reservation(public_id)
    with transaction.atomic():
        row = Reservation.objects.filter(pk=reservation.pk, status=Reservation.Status.CONFIRMED)
        if row.update(status=Reservation.Status.CANCELED):
            ReservationSlot.objects.filter(pk=reservation.slot_id).update(
                reserved=F("reserved") - reservation.party_size
            )
    return get_reservation(public_id)
