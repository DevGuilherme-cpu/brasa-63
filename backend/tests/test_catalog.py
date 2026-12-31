from decimal import Decimal

import pytest
from django.core.exceptions import ValidationError
from django.core.management import call_command

from catalog.models import PRICE_LIMITS, Category, Ingredient, Product, RecipeItem

from .conftest import custom, error, order_body, post_order


def test_categories_in_order(api):
    slugs = [category["slug"] for category in api.get("/api/v1/categories/").json()]
    assert slugs == ["burgers", "acompanhamentos", "bebidas"]


def test_products_filter_and_hide_inactive(api):
    Product.objects.filter(slug="cerrado").update(is_active=False)
    burgers = api.get("/api/v1/products/?category=burgers").json()
    assert [burger["slug"] for burger in burgers] == ["brasa-63", "jalapao", "taquarucu"]
    assert [layer["model_key"] for layer in burgers[1]["recipe"]].count("patty") == 2
    assert burgers[0]["price"] == "42.00"
    assert error(api.get("/api/v1/products/cerrado/")) == (404, "not_found")


def test_product_detail_has_the_eight_layers(api):
    recipe = api.get("/api/v1/products/brasa-63/").json()["recipe"]
    assert recipe[0] == {
        "ingredient": "pao-de-baixo",
        "name": "Pão de baixo",
        "position": 0,
        "quantity": 1,
        "model_key": "bun_bottom",
    }
    assert len({layer["model_key"] for layer in recipe}) == 8


def test_availability_follows_the_ingredients(api):
    Ingredient.objects.filter(slug="carne").update(stock=1)
    products = {p["slug"]: p["available"] for p in api.get("/api/v1/products/").json()}
    assert products["brasa-63"] is True
    assert products["jalapao"] is False  # leva duas carnes
    assert products["agua"] is True


def test_product_without_stock_control_is_unavailable(api):
    product = Product.objects.create(
        category=Category.objects.first(), slug="novo", name="Novo", price="1.00"
    )
    assert product.available is False


def test_ingredient_format(api):
    bacon = {i["slug"]: i for i in api.get("/api/v1/ingredients/").json()}["bacon"]
    assert bacon == {
        "slug": "bacon",
        "name": "Bacon",
        "description": "Em fatias, bem crocante.",
        "role": "filling",
        "extra_price": "7.00",
        "available": True,
        "max_per_burger": 3,
        "model_key": "bacon",
        "thickness": "0.10",
    }


def test_seed_twice_keeps_counts_and_team_changes(api):
    models = (Category, Ingredient, Product, RecipeItem)
    before = [model.objects.count() for model in models]
    Product.objects.filter(slug="brasa-63").update(price="50.00")
    call_command("seed_demo", verbosity=0)
    assert [model.objects.count() for model in models] == before
    assert str(Product.objects.get(slug="brasa-63").price) == "50.00"


def test_highest_price_fits_in_the_biggest_order(api):
    """20 itens de 20 burgers com 12 camadas, tudo no preço máximo que o painel aceita."""
    highest = max(validator.limit_value for validator in PRICE_LIMITS)
    Ingredient.objects.update(extra_price=highest, stock=10_000)
    layers = [*["carne", "queijo", "bacon"] * 3, "alface"]
    burger = custom("pao-de-baixo", *layers, "pao-de-cima", quantity=20)
    response = post_order(api, order_body(*[burger] * 20))
    assert response.status_code == 201
    assert response.json()["total"] == str(highest * 12 * 20 * 20)


@pytest.mark.parametrize(("price", "valid"), [("9999.99", True), ("10000.00", False), ("-0.01", False)])
def test_price_limits(api, price, valid):
    for obj, field in ((Product.objects.first(), "price"), (Ingredient.objects.first(), "extra_price")):
        setattr(obj, field, Decimal(price))
        if valid:
            obj.full_clean()
        else:
            with pytest.raises(ValidationError) as caught:
                obj.full_clean()
            assert set(caught.value.message_dict) == {field}
