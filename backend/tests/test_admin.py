import re
from datetime import timedelta

import pytest
from django.contrib.auth.models import Permission, User
from django.db import connection
from django.db.models import F
from django.test import Client
from django.test.utils import CaptureQueriesContext

from catalog.models import Category, Ingredient, Product
from orders.models import Order, OrderEvent
from reservations.models import Reservation, ReservationSlot

from .conftest import custom, order_body, pay, post_order, post_reservation, product


@pytest.fixture
def staff(api):
    client = Client()
    client.force_login(User.objects.create_superuser("equipe", password="só-no-teste"))
    return client


def act(client, path, action, pk, query="", **extra):
    data = {"action": action, "_selected_action": pk, **extra}
    return client.post(f"/admin/{path}/{query}", data, follow=True)


def form_data(client, url):
    """Lê o formulário como o navegador, para reenviá-lo com mudanças."""
    html = client.get(url).content.decode()
    data = dict(re.findall(r'<input type="hidden" name="([^"]+)" value="([^"]*)"', html))
    form = client.get(url).context["adminform"].form
    data |= {name: form[name].value() for name in form.fields if form[name].value() is not None}
    return data


def test_every_page_opens(staff, api):
    order = post_order(api).json()["public_id"]
    pay(api, order)
    post_reservation(api)
    api.post("/api/v1/contact/", {"name": "Ana", "email": "a@b.co", "message": "Oi"})
    paths = ["catalog/product", "catalog/ingredient", "catalog/category", "orders/order"]
    paths += ["reservations/reservation", "reservations/reservationslot", "core/contactmessage"]
    for path in paths:
        page = staff.get(f"/admin/{path}/")
        assert page.status_code == 200
        pk = page.context["cl"].queryset.first().pk
        assert staff.get(f"/admin/{path}/{pk}/change/").status_code == 200
    assert "Painel da equipe" in staff.get("/admin/").content.decode()


def test_order_is_read_only_and_moves_by_actions(staff, api):
    public_id = post_order(api).json()["public_id"]
    order = Order.objects.get()
    assert staff.post(f"/admin/orders/order/{order.pk}/change/", {"status": "paid"}).status_code == 403
    assert staff.get("/admin/orders/order/add/").status_code == 403

    page = act(staff, "orders/order", "mark_preparing", order.pk)
    assert "O pedido está recebido." in page.content.decode()
    pay(api, public_id)
    act(staff, "orders/order", "mark_preparing", order.pk)
    order.refresh_from_db()
    assert order.status == "preparing"
    act(staff, "orders/order", "cancel", order.pk)
    order.refresh_from_db()
    assert order.status == "canceled"
    assert Ingredient.objects.get(slug="bacon").stock == 500


def test_cancel_reservation_from_the_panel(staff, api):
    post_reservation(api)
    act(staff, "reservations/reservation", "cancel", Reservation.objects.get().pk)
    assert Reservation.objects.get().status == "canceled"
    assert ReservationSlot.objects.get().reserved == 0


def test_view_only_staff_cannot_run_actions(staff, api):
    post_order(api)
    viewer = User.objects.create_user("leitor", is_staff=True)
    viewer.user_permissions.add(Permission.objects.get(codename="view_order"))
    client = Client()
    client.force_login(viewer)
    assert client.get("/admin/orders/order/").status_code == 200
    act(client, "orders/order", "cancel", Order.objects.get().pk)
    assert Order.objects.get().status == "received"


@pytest.mark.parametrize(
    ("path", "codename", "action"),
    [
        ("orders/order", "view_order", "mark_preparing"),
        ("orders/order", "view_order", "cancel"),
        ("reservations/reservation", "view_reservation", "cancel"),
        ("reservations/reservation", None, "cancel"),
    ],
)
def test_staff_without_permission_changes_nothing(api, path, codename, action):
    pay(api, post_order(api).json()["public_id"])
    post_reservation(api)
    user = User.objects.create_user("leitor", is_staff=True)
    if codename:
        user.user_permissions.add(Permission.objects.get(codename=codename))
    client = Client()
    client.force_login(user)
    pk = (Order if path == "orders/order" else Reservation).objects.get().pk
    assert act(client, path, action, pk).status_code == (200 if codename else 403)
    assert client.post(f"/admin/{path}/{pk}/delete/", {"post": "yes"}).status_code == 403
    assert Order.objects.get().status == "paid"
    assert Reservation.objects.get().status == "confirmed"
    assert ReservationSlot.objects.get().reserved == 2


def test_bulk_action_reports_each_refusal(staff, api):
    paid, unpaid = (post_order(api).json()["public_id"] for _ in range(2))
    pay(api, paid)
    page = act(staff, "orders/order", "mark_preparing", [order.pk for order in Order.objects.all()])
    html = page.content.decode()
    assert "Concluído em 1 registro(s)." in html
    assert "O pedido está recebido." in html
    assert Order.objects.get(public_id=paid).status == "preparing"
    assert Order.objects.get(public_id=unpaid).status == "received"


def test_panel_records_the_due_advances(staff, api, settings):
    settings.DEMO_AUTO_ADVANCE = True
    pay(api, post_order(api).json()["public_id"])
    OrderEvent.objects.update(created_at=F("created_at") - timedelta(seconds=61))
    assert staff.get("/admin/orders/order/").context["cl"].result_list[0].status == "ready"
    page = act(staff, "orders/order", "cancel", Order.objects.get().pk)
    assert "O pedido está pronto." in page.content.decode()
    assert Ingredient.objects.get(slug="bacon").stock == 499


def test_price_edit_does_not_overwrite_stock(staff, api):
    bacon = Ingredient.objects.get(slug="bacon")
    url = f"/admin/catalog/ingredient/{bacon.pk}/change/"
    data = form_data(staff, url)
    Ingredient.objects.filter(pk=bacon.pk).update(stock=490)  # vendas com o formulário aberto
    response = staff.post(url, data | {"extra_price": "8.00", "stock_change": "-5", "stock": "9999"})
    assert response.status_code == 302
    bacon.refresh_from_db()
    assert (str(bacon.extra_price), bacon.stock) == ("8.00", 485)

    response = staff.post(url, data | {"stock_change": "-486"})
    assert "O estoque atual é 485." in response.content.decode()


def test_product_stock_rules(staff, api):
    burger = Product.objects.get(slug="brasa-63")
    url = f"/admin/catalog/product/{burger.pk}/change/"
    response = staff.post(url, form_data(staff, url) | {"stock_change": "5"})
    assert "controlado pelos ingredientes" in response.content.decode()


def recipe_data(client, url, product, positions):
    """O envio da página do produto, com novas posições para as camadas."""
    layers = list(product.recipe.all())
    data = form_data(client, url) | {"recipe-TOTAL_FORMS": len(layers), "recipe-INITIAL_FORMS": len(layers)}
    for index, (layer, position) in enumerate(zip(layers, positions, strict=True)):
        data |= {
            f"recipe-{index}-id": layer.pk,
            f"recipe-{index}-product": product.pk,
            f"recipe-{index}-ingredient": layer.ingredient_id,
            f"recipe-{index}-position": position,
            f"recipe-{index}-quantity": layer.quantity,
        }
    return data


def test_swap_recipe_layers(staff, api):
    product = Product.objects.get(slug="cerrado")  # pão, carne, queijo, cebola, pão
    url = f"/admin/catalog/product/{product.pk}/change/"
    response = staff.post(url, recipe_data(staff, url, product, [0, 2, 1, 3, 4]))
    assert response.status_code == 302
    connection.check_constraints()  # o que o commit conferiria
    slugs = [layer.ingredient.slug for layer in product.recipe.all()]
    assert slugs == ["pao-de-baixo", "queijo", "carne", "cebola", "pao-de-cima"]


def test_repeated_recipe_position_is_a_form_error(staff, api):
    product = Product.objects.get(slug="cerrado")
    url = f"/admin/catalog/product/{product.pk}/change/"
    response = staff.post(url, recipe_data(staff, url, product, [0, 1, 1, 3, 4]))
    assert response.status_code == 200
    assert response.context["inline_admin_formsets"][0].formset.non_form_errors()
    assert [layer.position for layer in product.recipe.all()] == [0, 1, 2, 3, 4]


def test_new_product_without_stock_can_be_restocked(staff, api):
    drink = Product.objects.create(
        category=Category.objects.get(slug="bebidas"), slug="cha", name="Chá", price="6.00"
    )
    url = f"/admin/catalog/product/{drink.pk}/change/"
    html = staff.post(url, form_data(staff, url) | {"stock_change": "-1"}).content.decode()
    assert "O estoque atual é 0." in html
    assert staff.post(url, form_data(staff, url) | {"stock_change": "5"}).status_code == 302
    drink.refresh_from_db()
    assert (drink.stock, drink.available) == (5, True)


@pytest.mark.parametrize(
    ("seconds", "message", "status"),
    [(20, "Concluído em 1 registro(s).", "canceled"), (61, "O pedido está pronto.", "ready")],
)
def test_action_on_an_order_that_left_the_filter(staff, api, settings, seconds, message, status):
    settings.DEMO_AUTO_ADVANCE = True
    pay(api, post_order(api).json()["public_id"])
    OrderEvent.objects.update(created_at=F("created_at") - timedelta(seconds=seconds))
    page = act(staff, "orders/order", "cancel", Order.objects.get().pk, "?status__exact=paid")
    assert message in page.content.decode()
    assert Order.objects.get().status == status


def test_action_on_the_whole_filter_when_nothing_is_left(staff, api):
    post_order(api)
    order = Order.objects.get()
    page = act(staff, "orders/order", "cancel", order.pk, "?status__exact=paid", select_across="1")
    assert "Nenhum registro está mais neste filtro." in page.content.decode()
    order.refresh_from_db()
    assert order.status == "received"


def test_order_page_queries_do_not_grow_with_the_items(staff, api):
    small, big = (
        post_order(api, order_body(*items)).json()["public_id"]
        for items in ([custom()], [custom(), product("agua"), product(), custom(), product("limonada")])
    )
    counts = []
    for public_id in (small, big):
        pay(api, public_id)
        url = f"/admin/orders/order/{Order.objects.get(public_id=public_id).pk}/change/"
        staff.get(url)
        with CaptureQueriesContext(connection) as queries:
            assert staff.get(url).status_code == 200
        counts.append(len(queries))
    assert counts[0] == counts[1]
