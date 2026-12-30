"""Entrada ruim nunca vira erro 500 nem página HTML: sempre o formato de erro do contrato."""

from uuid import uuid4

import pytest
from rest_framework.test import APIClient

from orders.models import Order

from .conftest import error, post_order

POSTS = ["orders/quote/", "orders/", "reservations/", "contact/"]


@pytest.fixture
def web(api):
    """Como um cliente de verdade: com CSRF ligado e sem o teste capturar a exceção."""
    return APIClient(enforce_csrf_checks=True, raise_request_exception=False)


def post_raw(client, path, body):
    return client.post(
        f"/api/v1/{path}",
        body,
        content_type="application/json",
        headers={"Idempotency-Key": str(uuid4())},
    )


@pytest.mark.parametrize("path", POSTS)
@pytest.mark.parametrize("body", ["", "{", "null", "[]", "1", '"x"', b'{"a": "\xff"}', '{"a": NaN}'])
def test_body_must_be_a_json_object(web, path, body):
    response = post_raw(web, path, body)
    assert error(response) == (400, "validation_error")
    assert isinstance(response.json()["error"]["fields"], dict)


@pytest.mark.parametrize("path", POSTS)
def test_deeply_nested_json(web, path):
    assert error(post_raw(web, path, "[" * 100_000)) == (400, "validation_error")


@pytest.mark.parametrize(
    ("path", "body"),
    [
        ("orders/quote/", r'{"\ud800": 1}'),
        ("orders/quote/", r'{"items": [{"type": "\ud800", "product": "agua", "quantity": 1}]}'),
        ("orders/quote/", r'{"items": [{"type": "product", "product": "\ud800", "quantity": 1}]}'),
        ("orders/quote/", r'{"items": [{"type": "product", "product": "\u0000", "quantity": 1}]}'),
        ("contact/", r'{"name": "\u0000", "email": "a@b.co", "message": "Oi"}'),
        ("contact/", r'{"name": "Ana", "email": "a@b.co", "message": "\ud800"}'),
    ],
)
def test_invalid_characters(web, path, body):
    assert error(post_raw(web, path, body)) == (400, "validation_error")


def test_invalid_characters_in_the_payment(web):
    public_id = post_order(web).json()["public_id"]
    response = post_raw(web, f"orders/{public_id}/pay/", r'{"outcome": "\ud800"}')
    assert error(response) == (400, "validation_error")
    assert Order.objects.get().status == "received"


@pytest.mark.parametrize("quantity", ["9" * 5000, "9" * 30, "1e400"])
def test_huge_numbers(web, quantity):
    body = '{"items": [{"type": "product", "product": "agua", "quantity": ' + quantity + "}]}"
    assert error(post_raw(web, "orders/quote/", body)) == (400, "validation_error")


def test_null_byte_in_the_category_filter(web):
    # Lista vazia, como em qualquer categoria inexistente, ou 400. Nunca 500.
    assert web.get("/api/v1/products/?category=%00").status_code in (200, 400)


@pytest.mark.parametrize("path", ["orders/abc/pay/", "reservations/abc/cancel/", "nada/"])
def test_post_to_an_unknown_address(web, path):
    response = post_raw(web, path, "{}")
    assert response["Content-Type"] == "application/json"
    assert error(response) == (404, "not_found")


@pytest.mark.parametrize("path", [*POSTS, "nada/"])
def test_body_too_big(web, settings, path):
    settings.DATA_UPLOAD_MAX_MEMORY_SIZE = 1000
    response = post_raw(web, path, '{"a": "' + "x" * 1000 + '"}')
    if path == "nada/":
        assert error(response) == (404, "not_found")
    else:
        assert error(response) == (400, "validation_error")
        assert response.json()["error"]["message"] == "O corpo enviado é grande demais."


def test_bad_host_is_json_in_the_api(web, settings):
    settings.ALLOWED_HOSTS = ["brasa63.example"]
    assert error(web.get("/api/v1/categories/")) == (400, "validation_error")


@pytest.mark.parametrize("body", ["null", "[]", "1"])
def test_message_for_a_body_that_is_not_an_object(web, body):
    response = post_raw(web, "contact/", body)
    assert response.json()["error"]["message"] == "Envie um objeto JSON no corpo."


def test_unknown_address_with_a_form_and_without_csrf(web):
    assert error(web.post("/api/v1/nada/", {"a": 1}, format="multipart")) == (404, "not_found")
