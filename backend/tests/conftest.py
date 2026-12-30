from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from io import StringIO
from threading import Barrier
from uuid import uuid4

import pytest
from django.core.cache import cache
from django.core.management import call_command
from django.db import connection
from django.utils import timezone
from rest_framework.test import APIClient

BURGER = ["pao-de-baixo", "carne", "queijo", "pao-de-cima"]


@pytest.fixture(autouse=True)
def base_settings(settings):
    settings.DEMO_AUTO_ADVANCE = False


@pytest.fixture
def menu(db):
    cache.clear()
    call_command("seed_demo", verbosity=0, stdout=StringIO())


@pytest.fixture
def api(menu):
    return APIClient()


def product(slug="brasa-63", quantity=1):
    return {"type": "product", "product": slug, "quantity": quantity}


def custom(*ingredients, quantity=1):
    return {"type": "custom", "ingredients": list(ingredients or BURGER), "quantity": quantity}


def order_body(*items, **changes):
    return {
        "customer_name": "Ana",
        "phone": "(63) 99999-0000",
        "items": list(items or [product()]),
        **changes,
    }


def post_order(client, body=None, key=None):
    return client.post(
        "/api/v1/orders/", body or order_body(), headers={"Idempotency-Key": str(key or uuid4())}
    )


def pay(client, public_id, outcome="approve"):
    return client.post(f"/api/v1/orders/{public_id}/pay/", {"outcome": outcome})


def open_day():
    """Amanhã, ou terça se amanhã for segunda."""
    day = timezone.localdate() + timedelta(days=1)
    return day + timedelta(days=1) if day.weekday() == 0 else day


def reservation_body(**changes):
    day = open_day().isoformat()
    return {"date": day, "time": "20:00", "party_size": 2, "name": "Ana", "phone": "63999990000", **changes}


def post_reservation(client, body=None, key=None):
    return client.post(
        "/api/v1/reservations/", body or reservation_body(), headers={"Idempotency-Key": str(key or uuid4())}
    )


def error(response):
    return response.status_code, response.json()["error"]["code"]


def race(*calls):
    """Solta todas as chamadas juntas, cada uma na sua thread, conexão e IP."""
    barrier = Barrier(len(calls))

    def run(index, call):
        try:
            client = APIClient(REMOTE_ADDR=f"10.0.0.{index + 1}")
            barrier.wait(timeout=10)
            return call(client)
        finally:
            connection.close()

    with ThreadPoolExecutor(len(calls)) as pool:
        return list(pool.map(run, range(len(calls)), calls))
