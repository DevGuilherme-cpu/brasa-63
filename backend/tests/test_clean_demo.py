from datetime import timedelta
from io import StringIO

from django.core.management import call_command
from django.utils import timezone

from catalog.models import Ingredient, Product
from core.models import ContactMessage
from orders.models import Order
from reservations.models import Reservation, ReservationSlot

from .conftest import order_body, pay, post_order, post_reservation, product, reservation_body


def test_clean_demo_deletes_only_old_data_and_refills_the_stock(api):
    order = post_order(api, order_body(product(), product("agua"))).json()
    assert pay(api, order["public_id"]).status_code == 200
    canceled = post_reservation(api).json()["public_id"]
    api.post(f"/api/v1/reservations/{canceled}/cancel/")
    post_reservation(api, reservation_body(party_size=5))
    ContactMessage.objects.create(name="Ana", email="ana@example.com", message="Oi")
    for model in (Order, Reservation, ContactMessage):
        model.objects.update(created_at=timezone.now() - timedelta(hours=25))
    post_order(api)
    post_reservation(api, reservation_body(party_size=3))
    Ingredient.objects.filter(slug="queijo").update(stock=900)

    call_command("clean_demo", stdout=StringIO())

    assert Order.objects.count() == 1
    assert ContactMessage.objects.count() == 0
    assert Reservation.objects.get().party_size == 3
    assert ReservationSlot.objects.get().reserved == 3
    stocks = Ingredient.objects.values_list("slug", "stock")
    assert {slug: stock for slug, stock in stocks if stock != 500} == {"queijo": 900}
    assert Product.objects.get(slug="agua").stock == 300
