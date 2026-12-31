import logging
import os
import subprocess
import sys
from io import StringIO
from uuid import uuid4

import pytest
from django.core.cache import cache
from django.core.management import call_command
from django.db import DatabaseError, connection
from rest_framework.test import APIClient
from rest_framework.throttling import BaseThrottle

from catalog.models import Product
from core.models import ContactMessage
from core.throttling import IPThrottle

from .conftest import error, order_body, pay, post_order, post_reservation, reservation_body

CONTACT = {"name": "Ana", "email": "ana@example.com", "message": "Oi"}


def test_contact(api):
    response = api.post("/api/v1/contact/", CONTACT)
    assert (response.status_code, response.json()) == (201, CONTACT)
    assert ContactMessage.objects.count() == 1
    fields = api.post("/api/v1/contact/", {"email": "x", "extra": 1}).json()["error"]["fields"]
    assert fields == {"extra": ["Campo não permitido."]}
    assert set(api.post("/api/v1/contact/", {"email": "x"}).json()["error"]["fields"]) == set(CONTACT)


def test_health(api, monkeypatch):
    assert api.get("/api/v1/health/").json() == {"status": "ok"}

    def down():
        raise DatabaseError

    with monkeypatch.context() as patch:
        patch.setattr("core.views.connection.cursor", down)
        assert error(api.get("/api/v1/health/")) == (503, "unavailable")


def test_errors_share_one_format(api, monkeypatch):
    assert error(api.get("/api/v1/nada/")) == (404, "not_found")
    assert error(api.get("/api/v1/contact/")) == (405, "method_not_allowed")
    broken = api.post("/api/v1/contact/", "{", content_type="application/json")
    assert error(broken) == (400, "validation_error")

    def boom(*args):
        raise RuntimeError

    monkeypatch.setattr("orders.services.price_items", boom)
    client = APIClient(raise_request_exception=False)
    response = client.post(
        "/api/v1/orders/quote/", {"items": [{"type": "product", "product": "x", "quantity": 1}]}
    )
    assert error(response) == (500, "server_error")


def test_limit_returns_retry_after(api):
    codes = [api.post("/api/v1/contact/", CONTACT).status_code for _ in range(5)]
    assert codes == [201] * 5
    response = api.post("/api/v1/contact/", CONTACT)
    assert error(response) == (429, "throttled")
    assert 0 < int(response["Retry-After"]) <= 60
    assert APIClient(REMOTE_ADDR="10.0.0.2").post("/api/v1/contact/", CONTACT).status_code == 201


def ident(remote, forwarded):
    from rest_framework.test import APIRequestFactory

    request = APIRequestFactory().get("/", REMOTE_ADDR=remote, headers={"X-Forwarded-For": forwarded})
    return BaseThrottle().get_ident(request)


def test_forged_forwarded_for_does_not_escape_the_limit(api, monkeypatch):
    for n in range(5):
        api.post("/api/v1/contact/", CONTACT, headers={"X-Forwarded-For": f"1.1.1.{n}"})
    response = api.post("/api/v1/contact/", CONTACT, headers={"X-Forwarded-For": "2.2.2.2"})
    assert response.status_code == 429
    # Atrás do nosso Nginx vale só o último endereço, que é o que ele acrescentou.
    from rest_framework.settings import api_settings

    monkeypatch.setattr(api_settings, "NUM_PROXIES", 1)
    assert ident("172.18.0.5", "1.1.1.1, 200.1.2.3") == "200.1.2.3"


@pytest.fixture
def logs():
    """O que sai de verdade no console: o logger do Django não chega ao caplog."""
    stream = StringIO()
    handler = logging.getLogger("django").handlers[0]
    previous = handler.setStream(stream)
    yield stream
    handler.setStream(previous)


def test_logs_have_no_personal_data(api, logs):
    public_id = post_order(api, order_body(customer_name="Fulana Sigilosa")).json()["public_id"]
    pay(api, public_id, "decline")
    post_order(api, order_body(customer_name="Fulana Sigilosa", phone="1"))
    post_reservation(api, reservation_body(name="Fulana Sigilosa", party_size=99))
    api.post("/api/v1/contact/", CONTACT | {"email": "sigilo"})
    text = logs.getvalue()
    assert "Payment Required: /api/v1/orders/<uuid>/pay/" in text
    assert "Bad Request: /api/v1/contact/" in text
    for secret in (public_id, "Sigilosa", "99999", "sigilo"):
        assert secret not in text


def test_server_errors_and_the_dev_server_mask_the_uuid(api, logs, monkeypatch):
    def boom(*args):
        raise RuntimeError

    monkeypatch.setattr("orders.services.get_order", boom)
    public_id = str(uuid4())
    APIClient(raise_request_exception=False).get(f"/api/v1/orders/{public_id}/")
    assert "Internal Server Error: /api/v1/orders/<uuid>/" in logs.getvalue()
    assert public_id not in logs.getvalue()
    # O runserver registra a linha do pedido em outro logger, que usa a mesma saída.
    handlers = logging.getLogger("django.server").handlers
    assert handlers == logging.getLogger("django").handlers


@pytest.mark.parametrize("name", ["DJANGO_SECRET_KEY", "POSTGRES_PASSWORD"])
def test_missing_secret_fails_clearly(name):
    result = subprocess.run(  # noqa: S603
        [sys.executable, "-c", "import config.settings"],
        env=os.environ | {name: "", "PYTHONIOENCODING": "utf-8"},
        capture_output=True,
        text=True,
        encoding="utf-8",
    )
    assert result.returncode != 0
    assert name in result.stderr


def test_debug_is_off_by_default():
    env = {k: v for k, v in os.environ.items() if k != "DJANGO_DEBUG"} | {"DJANGO_DEBUG": ""}
    env.pop("DJANGO_HTTPS", None)
    code = "from config import settings; print(settings.DEBUG, settings.SESSION_COOKIE_SECURE)"
    result = subprocess.run([sys.executable, "-c", code], env=env, capture_output=True, text=True)  # noqa: S603
    assert result.stdout.split() == ["False", "True"]


def test_expired_limits_are_deleted_even_with_the_cache_almost_empty(api, monkeypatch):
    def rows():
        with connection.cursor() as cursor:
            cursor.execute("SELECT count(*) FROM throttle_cache")
            return cursor.fetchone()[0]

    cache.set("vencido", 1, timeout=-60)
    assert rows() == 1
    monkeypatch.setattr(IPThrottle, "next_cleanup", float("inf"))
    api.get("/api/v1/categories/")
    assert rows() == 2  # antes da hora, nenhuma requisição paga a limpeza
    monkeypatch.setattr(IPThrottle, "next_cleanup", 0.0)
    api.get("/api/v1/categories/")
    assert rows() == 1
    assert IPThrottle.next_cleanup > 0


def test_private_responses_are_not_stored(api):
    order = post_order(api)
    reservation = post_reservation(api)
    order_url = f"/api/v1/orders/{order.json()['public_id']}/"
    reservation_url = f"/api/v1/reservations/{reservation.json()['public_id']}/"
    responses = [order, api.get(order_url), api.post(f"{order_url}pay/", {"outcome": "decline"})]
    responses += [reservation, api.get(reservation_url), api.post(f"{reservation_url}cancel/")]
    responses.append(api.get(f"/api/v1/orders/{uuid4()}/"))
    assert [response.get("Cache-Control") for response in responses] == ["no-store"] * 7


@pytest.mark.parametrize(
    ("address", "expected"),
    [
        ("200.1.2.3", "200.1.2.3"),
        ("2001:db8:1:2::a", "2001:db8:1:2::/64"),
        ("2001:db8:1:2:ffff::b", "2001:db8:1:2::/64"),
        ("::ffff:200.1.2.3", "200.1.2.3"),
    ],
)
def test_ipv6_limits_count_the_whole_64(address, expected):
    from rest_framework.test import APIRequestFactory

    from core.throttling import IPThrottle

    assert IPThrottle().get_ident(APIRequestFactory().get("/", REMOTE_ADDR=address)) == expected


def test_seed_does_not_bring_back_what_the_team_deleted(menu):
    Product.objects.get(slug="cerrado").delete()
    call_command("seed_demo", "--if-empty", verbosity=0)
    assert not Product.objects.filter(slug="cerrado").exists()


def test_api_docs_load_nothing_from_other_sites(api):
    page = api.get("/api/docs/").content.decode()
    assert "https://" not in page
    assert "/static/drf_spectacular_sidecar/" in page
