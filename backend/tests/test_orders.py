from datetime import timedelta
from uuid import uuid4

import pytest
from django.db import connection
from django.db.models import F
from django.test.utils import CaptureQueriesContext
from django.utils import timezone

from catalog.models import Ingredient, Product
from orders import services
from orders.models import Order, OrderEvent, StockMovement

from .conftest import BURGER, custom, error, order_body, pay, post_order, product


def quote(api, *items):
    return api.post("/api/v1/orders/quote/", {"items": list(items)})


def fields(response):
    assert error(response) == (400, "validation_error")
    return response.json()["error"]["fields"]


def stocks():
    return dict(Ingredient.objects.values_list("slug", "stock")) | dict(
        Product.objects.exclude(stock=None).values_list("slug", "stock")
    )


# Preço


def test_quote_matches_the_contract(api):
    response = quote(api, product(quantity=2))
    assert response.status_code == 200
    assert response.json() == {
        "items": [{"name": "Brasa 63", "unit_price": "42.00", "quantity": 2, "subtotal": "84.00"}],
        "total": "84.00",
    }
    assert Order.objects.count() == 0


def test_custom_burger_sums_every_layer(api):
    assert quote(api, custom()).json()["total"] == "29.00"
    assert quote(api, custom(quantity=3), product()).json()["total"] == "129.00"


def test_cents_are_exact(api):
    Product.objects.filter(slug="agua").update(price="0.10")
    assert quote(api, product("agua", 3)).json()["total"] == "0.30"


@pytest.mark.parametrize("field", ["price", "unit_price", "subtotal"])
def test_client_price_is_refused(api, field):
    assert f"items.0.{field}" in fields(quote(api, product() | {field: "1.00"}))
    assert field in fields(post_order(api, order_body(**{field: "1.00"})))


@pytest.mark.parametrize("quantity", [0, 21, -1, 1.5, "x", None, True])
def test_bad_quantity(api, quantity):
    assert "items.0.quantity" in fields(quote(api, product(quantity=quantity)))


@pytest.mark.parametrize("items", [[], [product()] * 21, "x", None])
def test_bad_item_list(api, items):
    assert "items" in fields(api.post("/api/v1/orders/quote/", {"items": items}))


@pytest.mark.parametrize("item", ["x", 1, None, [], {}, {"type": []}, {"type": "outro"}])
def test_malformed_item(api, item):
    fields(quote(api, item))


def test_unknown_or_inactive_references(api):
    Product.objects.filter(slug="agua").update(is_active=False)
    found = fields(quote(api, product(), product("agua"), custom("pao-de-baixo", "pequi", "pao-de-cima")))
    assert set(found) == {"items.1.product", "items.2.ingredients"}


@pytest.mark.parametrize(
    "layers",
    [
        ["carne", "pao-de-cima"],
        ["pao-de-baixo", "carne"],
        ["pao-de-cima", "carne", "pao-de-baixo"],
        ["pao-de-baixo", "queijo", "pao-de-cima"],
        ["pao-de-baixo", "carne", "pao-de-cima", "pao-de-cima"],
        ["pao-de-baixo", "pao-de-baixo", "carne", "pao-de-cima"],
        ["pao-de-baixo", *["carne"] * 4, "pao-de-cima"],
        ["pao-de-baixo", *["carne", "queijo", "bacon"] * 3, "alface", "tomate", "pao-de-cima"],
    ],
)
def test_bad_burger(api, layers):
    assert "items.0.ingredients" in fields(quote(api, custom(*layers)))


def test_ten_layers_are_allowed(api):
    layers = [*["carne", "queijo", "bacon"] * 3, "alface"]
    assert quote(api, custom("pao-de-baixo", *layers, "pao-de-cima")).status_code == 200


def test_largest_order_is_allowed(api):
    response = quote(api, *[product("agua", 20)] * 20)
    assert response.status_code == 200
    assert response.json()["total"] == "2000.00"


# Criação


def test_create_and_read(api):
    response = post_order(api, order_body(product(quantity=2), custom()))
    assert response.status_code == 201
    body = response.json()
    assert body["status"] == "received"
    assert body["total"] == "113.00"
    assert body["payment_simulated"] is True
    assert body["items"][0]["ingredients"] == []
    assert [layer["name"] for layer in body["items"][1]["ingredients"]] == [
        "Pão de baixo",
        "Carne",
        "Queijo",
        "Pão de cima",
    ]
    assert body["events"][0]["created_at"].endswith("-03:00")
    assert "phone" not in body
    assert Order.objects.get().phone == "63999990000"
    assert api.get(f"/api/v1/orders/{body['public_id']}/").json() == body


def test_old_order_keeps_name_and_price(api):
    public_id = post_order(api, order_body(product(), custom())).json()["public_id"]
    Product.objects.update(name="Outro", price="99.00")
    Ingredient.objects.update(name="Outro", extra_price="99.00")
    body = api.get(f"/api/v1/orders/{public_id}/").json()
    assert body["total"] == "71.00"
    assert body["items"][0]["name"] == "Brasa 63"
    assert body["items"][1]["ingredients"][1] == {"name": "Carne", "extra_price": "16.00"}


@pytest.mark.parametrize("phone", ["63999990000", "+55 (63) 99999-0000", "6332150000", "55999990000"])
def test_good_phones(api, phone):
    assert post_order(api, order_body(phone=phone)).status_code == 201


@pytest.mark.parametrize(
    "phone", ["999990000", "63", "", "abc63999990000", "00999990000", "63199990000", None]
)
def test_bad_phones(api, phone):
    assert "phone" in fields(post_order(api, order_body(phone=phone)))


def test_unknown_order(api):
    assert error(api.get(f"/api/v1/orders/{uuid4()}/")) == (404, "not_found")
    assert error(api.get("/api/v1/orders/abc/")) == (404, "not_found")
    assert error(pay(api, uuid4())) == (404, "not_found")


# Idempotência


def test_same_key_returns_the_original(api):
    key = uuid4()
    first = post_order(api, key=key)
    # Continua valendo depois de o produto sair do cardápio, e com o telefone escrito de outro jeito.
    Product.objects.update(is_active=False)
    second = post_order(api, order_body(phone="63999990000"), key=key)
    assert (first.status_code, second.status_code) == (201, 200)
    assert first.json() == second.json()
    assert Order.objects.count() == 1


def test_same_key_other_content(api):
    key = uuid4()
    post_order(api, key=key)
    response = post_order(api, order_body(product(quantity=2)), key=key)
    assert error(response) == (409, "idempotency_conflict")


@pytest.mark.parametrize("headers", [{}, {"Idempotency-Key": "abc"}])
def test_key_is_required(api, headers):
    response = api.post("/api/v1/orders/", order_body(), headers=headers)
    assert "Idempotency-Key" in fields(response)


# Pagamento e estoque


def test_pay_takes_stock_once(api):
    before = stocks()
    public_id = post_order(api, order_body(product("jalapao", 2), custom(), product("agua", 3))).json()[
        "public_id"
    ]
    assert stocks() == before  # pedido não pago não prende estoque
    first = pay(api, public_id)
    assert first.status_code == 200
    assert [event["status"] for event in first.json()["events"]] == ["received", "paid"]
    after = stocks()
    taken = {slug: before[slug] - after[slug] for slug in before if before[slug] != after[slug]}
    assert taken == {"pao-de-baixo": 3, "carne": 5, "queijo": 5, "bacon": 2, "pao-de-cima": 3, "agua": 3}

    assert pay(api, public_id).json() == first.json()
    assert pay(api, public_id, "decline").status_code == 200
    assert stocks() == after


def test_decline_allows_a_new_try(api):
    public_id = post_order(api).json()["public_id"]
    assert error(pay(api, public_id, "decline")) == (402, "payment_declined")
    assert api.get(f"/api/v1/orders/{public_id}/").json()["status"] == "received"
    assert pay(api, public_id).json()["status"] == "paid"


def test_pay_refuses_card_fields(api):
    public_id = post_order(api).json()["public_id"]
    response = api.post(f"/api/v1/orders/{public_id}/pay/", {"outcome": "approve", "card_number": "4111"})
    assert "card_number" in fields(response)


def test_out_of_stock_on_create(api):
    Ingredient.objects.filter(slug="bacon").update(stock=1)
    response = post_order(api, order_body(product(quantity=2)))
    assert error(response) == (409, "out_of_stock")
    assert response.json()["error"]["items"] == [{"slug": "bacon", "name": "Bacon", "available": 1}]
    assert Order.objects.count() == 0


def test_out_of_stock_on_pay_changes_nothing(api):
    public_id = post_order(api, order_body(product(), product("agua"))).json()["public_id"]
    Ingredient.objects.filter(slug="bacon").update(stock=0)
    Product.objects.filter(slug="agua").update(stock=0)
    before = stocks()
    response = pay(api, public_id)
    assert error(response) == (409, "out_of_stock")
    assert [item["slug"] for item in response.json()["error"]["items"]] == ["bacon", "agua"]
    assert stocks() == before
    assert StockMovement.objects.count() == 0
    assert api.get(f"/api/v1/orders/{public_id}/").json()["status"] == "received"


def test_exact_stock_is_sold_and_then_runs_out(api):
    # 2 + 1 carnes, somadas entre um produto e um burger montado.
    items = [product("jalapao"), custom()]
    Ingredient.objects.filter(slug="carne").update(stock=2)
    response = post_order(api, order_body(*items))
    assert error(response) == (409, "out_of_stock")
    assert response.json()["error"]["items"] == [{"slug": "carne", "name": "Carne", "available": 2}]

    Ingredient.objects.filter(slug="carne").update(stock=3)
    public_id = post_order(api, order_body(*items)).json()["public_id"]
    assert pay(api, public_id).status_code == 200
    assert stocks()["carne"] == 0
    available = {i["slug"]: i["available"] for i in api.get("/api/v1/ingredients/").json()}
    assert (available["carne"], available["queijo"]) == (False, True)
    assert error(post_order(api, order_body(custom()))) == (409, "out_of_stock")


# Status e cancelamento


def test_cancel_returns_exactly_what_was_taken(api):
    before = stocks()
    public_id = post_order(api, order_body(product(quantity=2), product("agua"))).json()["public_id"]
    pay(api, public_id)
    Product.objects.get(slug="brasa-63").recipe.all().delete()  # a receita mudou depois
    services.cancel_order(public_id)
    services.cancel_order(public_id)
    assert stocks() == before
    assert set(StockMovement.objects.values_list("returned", flat=True)) == {True}
    assert OrderEvent.objects.filter(status="canceled").count() == 1
    assert error(pay(api, public_id)) == (409, "invalid_status")


def test_cancel_unpaid_order_does_not_touch_stock(api):
    before = stocks()
    services.cancel_order(post_order(api).json()["public_id"])
    assert stocks() == before


def test_team_cannot_skip_or_go_back(api):
    public_id = post_order(api).json()["public_id"]
    with pytest.raises(services.ApiError):
        services.set_order_status(public_id, "preparing")  # ainda não foi pago
    pay(api, public_id)
    with pytest.raises(services.ApiError):
        services.set_order_status(public_id, "ready")
    for status in ("preparing", "ready", "ready", "picked_up"):
        assert services.set_order_status(public_id, status).status == status
    for action in (
        lambda: services.cancel_order(public_id),
        lambda: services.set_order_status(public_id, "ready"),
    ):
        with pytest.raises(services.ApiError):
            action()
    assert OrderEvent.objects.count() == 5


def test_auto_advance_records_the_due_times(api, settings):
    settings.DEMO_AUTO_ADVANCE = True
    public_id = post_order(api).json()["public_id"]
    pay(api, public_id)

    def statuses():
        return [event["status"] for event in api.get(f"/api/v1/orders/{public_id}/").json()["events"]]

    assert statuses() == ["received", "paid"]
    OrderEvent.objects.update(created_at=F("created_at") - timedelta(seconds=61))
    assert statuses() == ["received", "paid", "preparing", "ready"]
    preparing, ready = OrderEvent.objects.filter(status__in=["preparing", "ready"])
    assert ready.created_at - preparing.created_at == timedelta(seconds=45)
    assert len(statuses()) == 4


@pytest.mark.parametrize(
    ("seconds", "status", "can_cancel"),
    [
        (14, "paid", True),
        (15, "preparing", True),
        (59, "preparing", True),
        (60, "ready", False),
        (239, "ready", False),
        (240, "picked_up", False),
    ],
)
def test_auto_advance_limits_the_cancellation(api, settings, monkeypatch, seconds, status, can_cancel):
    settings.DEMO_AUTO_ADVANCE = True
    before = stocks()
    public_id = post_order(api).json()["public_id"]
    pay(api, public_id)
    later = OrderEvent.objects.get(status="paid").created_at + timedelta(seconds=seconds)
    monkeypatch.setattr("django.utils.timezone.now", lambda: later)
    if can_cancel:
        assert api.get(f"/api/v1/orders/{public_id}/").json()["status"] == status
        assert services.cancel_order(public_id).status == "canceled"
        assert stocks() == before
    else:
        # Sem consultar antes: a própria ação precisa gravar o avanço vencido.
        with pytest.raises(services.ApiError):
            services.cancel_order(public_id)
        assert Order.objects.get().status == status
        assert stocks()["bacon"] == before["bacon"] - 1


def test_custom_burger_constant_matches_fixture(api):
    assert quote(api, custom(*BURGER)).json()["items"][0]["name"] == "Burger montado"


def test_advance_does_not_grow_with_the_orders(api, settings):
    settings.DEMO_AUTO_ADVANCE = True

    def queries_for(amount):
        orders = Order.objects.bulk_create(
            Order(idempotency_key=uuid4(), status="paid", total=1, customer_name="Ana", phone="63999990000")
            for _ in range(amount)
        )
        paid_at = timezone.now() - timedelta(seconds=61)
        OrderEvent.objects.bulk_create(OrderEvent(order=o, status="paid", created_at=paid_at) for o in orders)
        with CaptureQueriesContext(connection) as queries:
            services.advance_due_orders(Order.objects.all())
        assert set(Order.objects.values_list("status", flat=True)) == {"ready"}
        assert OrderEvent.objects.count() == 3 * Order.objects.count()
        return len(queries)

    assert queries_for(2) == queries_for(60) <= 8
    with CaptureQueriesContext(connection) as queries:
        services.advance_due_orders(Order.objects.all())
    assert len(queries) == 1  # nada venceu
