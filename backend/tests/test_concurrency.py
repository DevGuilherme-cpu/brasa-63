"""Disputas de verdade: uma thread e uma conexão do PostgreSQL por cliente."""

from collections import Counter
from datetime import timedelta
from uuid import uuid4

import pytest
from django.db import IntegrityError, transaction
from django.db.models import F
from rest_framework.test import APIClient

from catalog.models import Ingredient, Product
from orders import services
from orders.models import Order, OrderEvent, StockMovement
from reservations.models import Reservation, ReservationSlot

from .conftest import (
    open_day,
    order_body,
    pay,
    post_order,
    post_reservation,
    product,
    race,
    reservation_body,
)

pytestmark = pytest.mark.django_db(transaction=True)


def new_order(*items):
    # Um IP por pedido, para o limite de 10 por minuto não entrar no meio.
    client = APIClient(REMOTE_ADDR=f"10.1.0.{Order.objects.count() + 1}")
    return post_order(client, order_body(*items)).json()["public_id"]


@pytest.mark.parametrize("slot_exists", [True, False])
def test_capacity_is_never_exceeded(menu, slot_exists):
    if slot_exists:
        ReservationSlot.objects.create(date=open_day(), time="20:00", capacity=40)
    body = reservation_body(party_size=8)
    codes = Counter(r.status_code for r in race(*[lambda c: post_reservation(c, body)] * 12))
    assert codes == {201: 5, 409: 7}
    assert ReservationSlot.objects.get().reserved == 40
    assert Reservation.objects.count() == 5


def test_last_item_is_sold_once(menu):
    Ingredient.objects.filter(slug="bacon").update(stock=1)
    orders = [new_order() for _ in range(8)]
    meat = Ingredient.objects.get(slug="carne").stock
    results = race(*[lambda c, public_id=public_id: pay(c, public_id) for public_id in orders])
    assert Counter(r.status_code for r in results) == {200: 1, 409: 7}
    assert Ingredient.objects.get(slug="bacon").stock == 0
    assert Ingredient.objects.get(slug="carne").stock == meat - 1
    assert Order.objects.filter(status="paid").count() == 1


def test_opposite_item_order_does_not_deadlock(menu):
    pairs = [(product("agua"), product("jalapao")), (product("cerrado"), product("agua"))]
    orders = [new_order(*pairs[n % 2][:: 1 if n % 4 < 2 else -1]) for n in range(12)]
    results = race(*[lambda c, public_id=public_id: pay(c, public_id) for public_id in orders])
    assert {r.status_code for r in results} == {200}
    assert Product.objects.get(slug="agua").stock == 300 - 12


def test_same_order_key_at_the_same_time(menu):
    key = uuid4()
    results = race(*[lambda c: post_order(c, key=key)] * 8)
    assert Counter(r.status_code for r in results) == {201: 1, 200: 7}
    assert len({r.json()["public_id"] for r in results}) == 1
    assert Order.objects.count() == 1
    assert OrderEvent.objects.count() == 1


def test_same_reservation_key_at_the_same_time(menu):
    key, body = uuid4(), reservation_body()
    results = race(*[lambda c: post_reservation(c, body, key)] * 8)
    assert Counter(r.status_code for r in results) == {201: 1, 200: 7}
    assert ReservationSlot.objects.get().reserved == 2


def test_pay_twice_at_the_same_time(menu):
    public_id = new_order()
    results = race(*[lambda c: pay(c, public_id)] * 8)
    assert {r.status_code for r in results} == {200}
    assert Ingredient.objects.get(slug="bacon").stock == 499
    assert OrderEvent.objects.filter(status="paid").count() == 1
    assert StockMovement.objects.count() == 8


@pytest.mark.parametrize("attempt", range(10))
def test_cancel_while_paying(menu, attempt):
    public_id = new_order()
    paid, _ = race(lambda c: pay(c, public_id), lambda c: services.cancel_order(public_id))
    # Pagou antes do cancelamento (e devolveu) ou perdeu a vez.
    assert paid.status_code in (200, 409)
    assert Order.objects.get(public_id=public_id).status == "canceled"
    assert set(Ingredient.objects.values_list("stock", flat=True)) == {500}


def test_cancel_reservation_twice_at_the_same_time(menu):
    body = post_reservation(APIClient()).json()
    results = race(*[lambda c: c.post(f"/api/v1/reservations/{body['public_id']}/cancel/")] * 8)
    assert {r.status_code for r in results} == {200}
    assert ReservationSlot.objects.get().reserved == 0


def test_auto_advance_at_the_same_time(menu, settings):
    settings.DEMO_AUTO_ADVANCE = True
    public_id = new_order()
    pay(APIClient(), public_id)
    OrderEvent.objects.update(created_at=F("created_at") - timedelta(hours=1))
    race(*[lambda c: c.get(f"/api/v1/orders/{public_id}/")] * 8)
    assert OrderEvent.objects.count() == 5


@pytest.mark.parametrize("attempt", range(5))
def test_cancel_while_auto_advancing(menu, settings, attempt):
    settings.DEMO_AUTO_ADVANCE = True
    public_id = new_order()
    pay(APIClient(), public_id)
    OrderEvent.objects.update(created_at=F("created_at") - timedelta(seconds=20))  # venceu só o preparo
    reads = [lambda c: c.get(f"/api/v1/orders/{public_id}/")] * 4
    results = race(*reads, *[lambda c: services.cancel_order(public_id)] * 2)
    assert {r.status_code for r in results[:4]} == {200}
    events = list(OrderEvent.objects.values_list("status", flat=True))
    assert events == ["received", "paid", "preparing", "canceled"]
    assert Order.objects.get().status == "canceled"
    assert set(Ingredient.objects.values_list("stock", flat=True)) == {500}


def test_pay_while_auto_advancing(menu, settings):
    settings.DEMO_AUTO_ADVANCE = True
    public_id = new_order()
    # Pedido antigo e não pago: a espera conta do pagamento, não da criação.
    OrderEvent.objects.update(created_at=F("created_at") - timedelta(hours=1))
    results = race(*[lambda c: pay(c, public_id)] * 4, *[lambda c: c.get(f"/api/v1/orders/{public_id}/")] * 4)
    assert {r.status_code for r in results} == {200}
    assert list(OrderEvent.objects.values_list("status", flat=True)) == ["received", "paid"]
    assert Ingredient.objects.get(slug="bacon").stock == 499


@pytest.mark.parametrize("attempt", range(5))
def test_seats_match_when_canceling_and_booking_together(menu, attempt):
    body = reservation_body(party_size=8)
    booked = [
        post_reservation(APIClient(REMOTE_ADDR=f"10.2.0.{n}"), body).json()["public_id"] for n in range(5)
    ]
    cancels = [lambda c, i=i: c.post(f"/api/v1/reservations/{i}/cancel/") for i in booked[:2]]
    results = race(*cancels, *[lambda c: post_reservation(c, body)] * 6)
    assert {r.status_code for r in results[:2]} == {200}
    assert {r.status_code for r in results[2:]} <= {201, 409}
    confirmed = Reservation.objects.filter(status="confirmed").count()
    assert ReservationSlot.objects.get().reserved == confirmed * 8 <= 40


@pytest.mark.parametrize("attempt", range(5))
def test_cancel_while_advancing(menu, settings, attempt):
    settings.DEMO_AUTO_ADVANCE = True
    orders = [new_order() for _ in range(4)]
    for public_id in orders:
        pay(APIClient(REMOTE_ADDR=f"10.2.0.{attempt}"), public_id)
    OrderEvent.objects.update(created_at=F("created_at") - timedelta(seconds=20))

    def advance(_):
        services.advance_due_orders(Order.objects.all())

    race(
        advance,
        advance,
        *[lambda c, public_id=public_id: services.cancel_order(public_id) for public_id in orders],
    )
    # Vencido só o preparo, que ainda aceita cancelamento: todos terminam cancelados, sem evento repetido
    # nem posterior ao cancelamento, e o estoque volta inteiro.
    assert set(Order.objects.values_list("status", flat=True)) == {"canceled"}
    for order in Order.objects.all():
        statuses = [event.status for event in order.events.order_by("id")]
        assert statuses in (
            ["received", "paid", "canceled"],
            ["received", "paid", "preparing", "canceled"],
        )
    assert set(Ingredient.objects.values_list("stock", flat=True)) == {500}


def test_throttle_counts_a_parallel_burst(menu):
    def call(_):
        client = APIClient(REMOTE_ADDR="10.9.9.9")
        return client.post("/api/v1/contact/", {"name": "Ana", "email": "a@b.co", "message": "Oi"})

    assert Counter(r.status_code for r in race(*[call] * 12)) == {201: 5, 429: 7}


@pytest.mark.parametrize(
    "break_rule",
    [
        lambda: Ingredient.objects.update(stock=-1),
        lambda: Product.objects.filter(slug="agua").update(stock=-1),
        lambda: ReservationSlot.objects.create(date=open_day(), time="20:00", capacity=40, reserved=41),
    ],
)
def test_check_constraints_are_the_second_barrier(menu, break_rule):
    with pytest.raises(IntegrityError), transaction.atomic():
        break_rule()
