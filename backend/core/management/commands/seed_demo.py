from django.core.management.base import BaseCommand
from django.db import transaction

from catalog.models import Category, Ingredient, Product, RecipeItem

CATEGORIES = [("burgers", "Burgers"), ("acompanhamentos", "Acompanhamentos"), ("bebidas", "Bebidas")]

INGREDIENT_STOCK = 500
# slug, nome, descrição, papel, preço, máximo, peça 3D, espessura
INGREDIENTS = [
    ("pao-de-baixo", "Pão de baixo", "Tostado na manteiga.", "bun_bottom", "4.00", 1, "bun_bottom", "0.28"),
    ("carne", "Carne", "180 g, moída no dia e selada na brasa.", "patty", "16.00", 3, "patty", "0.32"),
    ("queijo", "Queijo", "Derretido sobre a carne.", "filling", "5.00", 3, "cheese", "0.06"),
    ("bacon", "Bacon", "Em fatias, bem crocante.", "filling", "7.00", 3, "bacon", "0.10"),
    ("alface", "Alface", "Folhas frescas.", "filling", "2.00", 2, "lettuce", "0.10"),
    ("tomate", "Tomate", "Em rodelas.", "filling", "3.00", 2, "tomato", "0.13"),
    ("cebola", "Cebola", "Cebola roxa em anéis finos.", "filling", "2.00", 2, "onion", "0.09"),
    ("pao-de-cima", "Pão de cima", "Com gergelim.", "bun_top", "4.00", 1, "bun_top", "0.72"),
]

BURGER_ALLERGENS = ["glúten", "leite", "gergelim"]

# categoria, slug, nome, descrição, preço, estoque, alergênicos, recheio de baixo para cima
PRODUCTS = [
    (
        "burgers",
        "brasa-63",
        "Brasa 63",
        "O da casa: carne de 180 g, queijo, bacon, alface, tomate e cebola roxa.",
        "42.00",
        None,
        BURGER_ALLERGENS,
        ["carne", "queijo", "bacon", "alface", "tomate", "cebola"],
    ),
    (
        "burgers",
        "jalapao",
        "Jalapão",
        "Duas carnes de 180 g na manteiga de garrafa, queijo em dobro, bacon e pimenta-de-cheiro.",
        "54.00",
        None,
        BURGER_ALLERGENS,
        ["carne", "queijo", "carne", "queijo", "bacon"],
    ),
    (
        "burgers",
        "taquarucu",
        "Taquaruçu",
        "Carne de 180 g, queijo, alface, tomate e molho agridoce de buriti.",
        "33.00",
        None,
        BURGER_ALLERGENS,
        ["carne", "queijo", "alface", "tomate"],
    ),
    (
        "burgers",
        "cerrado",
        "Cerrado",
        "Carne de 180 g, queijo, cebola roxa e maionese de pequi.",
        "30.00",
        None,
        [*BURGER_ALLERGENS, "ovo"],  # maionese
        ["carne", "queijo", "cebola"],
    ),
    (
        "acompanhamentos",
        "batata-frita",
        "Batata frita",
        "Porção individual, com sal.",
        "18.00",
        200,
        [],
        [],
    ),
    (
        "acompanhamentos",
        "aneis-de-cebola",
        "Anéis de cebola",
        "Empanados e crocantes.",
        "20.00",
        150,
        ["glúten"],
        [],
    ),
    ("bebidas", "agua", "Água mineral", "Com ou sem gás, 500 ml.", "5.00", 300, [], []),
    ("bebidas", "refrigerante", "Refrigerante", "Lata de 350 ml.", "8.00", 300, [], []),
    ("bebidas", "limonada", "Limonada", "Feita na hora, 400 ml.", "12.00", 150, [], []),
]


class Command(BaseCommand):
    help = "Cria o cardápio de demonstração. Pode rodar de novo: só cria o que falta."

    def add_arguments(self, parser):
        parser.add_argument("--if-empty", action="store_true", help="Não faz nada se já houver produto.")

    @transaction.atomic
    def handle(self, *args, **options):
        # Nas subidas seguintes, o que a equipe apagou não pode voltar.
        if options["if_empty"] and Product.objects.exists():
            return
        # get_or_create, e não update: preço e estoque mudados pela equipe continuam como estão.
        categories = {}
        for position, (slug, name) in enumerate(CATEGORIES):
            categories[slug], _ = Category.objects.get_or_create(
                slug=slug, defaults={"name": name, "position": position}
            )

        ingredients = {}
        for slug, name, description, role, price, maximum, model_key, thickness in INGREDIENTS:
            ingredients[slug], _ = Ingredient.objects.get_or_create(
                slug=slug,
                defaults={
                    "name": name,
                    "description": description,
                    "role": role,
                    "extra_price": price,
                    "stock": INGREDIENT_STOCK,
                    "max_per_burger": maximum,
                    "model_key": model_key,
                    "thickness": thickness,
                },
            )

        for category, slug, name, description, price, stock, allergens, filling in PRODUCTS:
            product, created = Product.objects.get_or_create(
                slug=slug,
                defaults={
                    "category": categories[category],
                    "name": name,
                    "description": description,
                    "price": price,
                    "stock": stock,
                    "allergens": allergens,
                },
            )
            if created and filling:
                RecipeItem.objects.bulk_create(
                    RecipeItem(product=product, ingredient=ingredients[layer], position=position)
                    for position, layer in enumerate(["pao-de-baixo", *filling, "pao-de-cima"])
                )

        for model in (Category, Ingredient, Product, RecipeItem):
            self.stdout.write(f"{model._meta.verbose_name_plural}: {model.objects.count()}")
