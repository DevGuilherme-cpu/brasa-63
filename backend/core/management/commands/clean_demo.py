from collections import Counter
from datetime import timedelta

from django.core.management.base import BaseCommand
from django.db import transaction
from django.db.models import F
from django.utils import timezone

from catalog.models import Ingredient, Product
from core.models import ContactMessage
from orders.models import Order
from reservations.models import Reservation, ReservationSlot

from .seed_demo import INGREDIENT_STOCK, INGREDIENTS, PRODUCTS

KEEP = timedelta(days=1)


class Command(BaseCommand):
    help = (
        "Site público de demonstração: apaga o que visitantes enviaram há mais de um dia e repõe o estoque."
    )

    def handle(self, *args, **options):
        old = {"created_at__lt": timezone.now() - KEEP}
        orders, _ = Order.objects.filter(**old).delete()
        messages, _ = ContactMessage.objects.filter(**old).delete()
        reservations = self.delete_reservations(old)

        # Só completa o que baixou. Uma linha por vez, para não disputar travas com um pagamento.
        for slug, *_ in INGREDIENTS:
            Ingredient.objects.filter(slug=slug, stock__lt=INGREDIENT_STOCK).update(stock=INGREDIENT_STOCK)
        for _, slug, _, _, _, stock, *_ in PRODUCTS:
            if stock is not None:
                Product.objects.filter(slug=slug, stock__lt=stock).update(stock=stock)
        self.stdout.write(f"Apagados: {orders} de pedidos, {reservations} reservas, {messages} mensagens.")

    @transaction.atomic
    def delete_reservations(self, old):
        # Reserva antes do turno, como no cancelamento. A que estiver sendo cancelada fica para a próxima vez.
        rows = list(Reservation.objects.filter(**old).order_by("pk").select_for_update(skip_locked=True))
        seats = Counter()
        for row in rows:
            if row.status == Reservation.Status.CONFIRMED:
                seats[row.slot_id] += row.party_size
        Reservation.objects.filter(pk__in=[row.pk for row in rows]).delete()
        for slot_id, party_size in sorted(seats.items()):
            ReservationSlot.objects.filter(pk=slot_id).update(reserved=F("reserved") - party_size)
        return len(rows)
