"""O que a API devolve de verdade contra o OpenAPI, do qual saem os tipos do frontend."""

import re
from uuid import uuid4

import pytest
from drf_spectacular.generators import SchemaGenerator
from jsonschema import Draft4Validator

from catalog.models import Ingredient
from reservations.models import ReservationSlot

from .conftest import (
    custom,
    open_day,
    order_body,
    pay,
    post_order,
    post_reservation,
    product,
    reservation_body,
)

CONTACT = {"name": "Ana", "email": "ana@example.com", "message": "Oi"}


@pytest.fixture(scope="module")
def schema():
    schema = SchemaGenerator().get_schema(request=None, public=True)
    for component in schema["components"]["schemas"].values():
        if component.get("type") == "object":
            component["additionalProperties"] = False  # campo a mais na resposta também é divergência
    return schema


@pytest.fixture
def check(schema):
    """Confere uma resposta com o OpenAPI e anota a rota e o status vistos."""
    seen = set()

    def run(response, status):
        assert response.status_code == status, response.content
        method, path = response.request["REQUEST_METHOD"].lower(), response.request["PATH_INFO"]
        template = next(
            t
            for t in sorted(schema["paths"], key=lambda t: "{" in t)
            if re.fullmatch(re.sub(r"\{\w+\}", "[^/]+", t), path)
        )
        documented = schema["paths"][template][method]["responses"]
        assert str(status) in documented, f"{method} {template} não documenta {status}"
        body_schema = documented[str(status)]["content"]["application/json"]["schema"]
        Draft4Validator(body_schema | {"components": schema["components"]}).validate(response.json())
        seen.add((method, template, status))
        return response.json()

    run.seen = seen
    return run


def test_responses_match_the_openapi(api, schema, check):
    v1 = "/api/v1/"
    for path in ("categories/", "products/", "products/brasa-63/", "ingredients/", "health/"):
        check(api.get(v1 + path), 200)
    check(api.get(f"{v1}products/nada/"), 404)

    items = [product(), custom()]
    check(api.post(f"{v1}orders/quote/", {"items": items}), 200)
    check(api.post(f"{v1}orders/quote/", {"items": []}), 400)

    key = uuid4()
    order = check(post_order(api, order_body(*items), key), 201)["public_id"]
    check(post_order(api, order_body(*items), key), 200)
    check(post_order(api, key=key), 409)
    check(post_order(api, {"items": "x"}), 400)
    check(api.get(f"{v1}orders/{order}/"), 200)
    check(api.get(f"{v1}orders/{uuid4()}/"), 404)
    check(pay(api, order, "x"), 400)
    check(pay(api, order, "decline"), 402)
    check(pay(api, uuid4()), 404)
    Ingredient.objects.filter(slug="bacon").update(stock=0)
    check(pay(api, order), 409)
    Ingredient.objects.filter(slug="bacon").update(stock=1)
    check(pay(api, order), 200)

    day = open_day().isoformat()
    check(api.get(f"{v1}reservations/availability/", {"date": day, "party_size": 2}), 200)
    check(api.get(f"{v1}reservations/availability/"), 400)
    ReservationSlot.objects.create(date=day, time="22:00", capacity=40, reserved=40)
    reservation = check(post_reservation(api, key=key), 201)["public_id"]
    check(post_reservation(api, key=key), 200)
    check(post_reservation(api, reservation_body(time="22:00")), 409)
    check(post_reservation(api, {"date": "x"}), 400)
    check(api.get(f"{v1}reservations/{reservation}/"), 200)
    check(api.get(f"{v1}reservations/{uuid4()}/"), 404)
    check(api.post(f"{v1}reservations/{reservation}/cancel/"), 200)
    check(api.post(f"{v1}reservations/{uuid4()}/cancel/"), 404)

    check(api.post(f"{v1}contact/", CONTACT), 201)
    check(api.post(f"{v1}contact/", {}), 400)
    for _ in range(3):
        api.post(f"{v1}contact/", CONTACT)
    check(api.post(f"{v1}contact/", CONTACT), 429)

    documented = {
        (method, template, int(status))
        for template, methods in schema["paths"].items()
        for method, operation in methods.items()
        for status in operation["responses"]
        if status not in ("429", "503")  # o formato é o mesmo; os limites têm teste próprio
    }
    assert documented <= check.seen


def test_openapi_describes_the_time_and_the_minimum_of_items(schema):
    components = schema["components"]["schemas"]
    for name in ("Slot", "Reservation", "ReservationInput"):
        time = components[name]["properties"]["time"]
        assert "format" not in time
        assert re.fullmatch(time["pattern"], "20:00")
        assert not re.fullmatch(time["pattern"], "20:00:00")
    for name, field in (("QuoteInput", "items"), ("OrderInput", "items"), ("CustomItemInput", "ingredients")):
        assert components[name]["properties"][field]["minItems"] == 1
