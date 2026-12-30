from collections import Counter
from decimal import Decimal

from django.core.exceptions import ValidationError
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models
from django.db.models import Q

# Com 12 camadas, 20 unidades e 20 itens, o maior total possível ainda cabe em Order.total.
PRICE_LIMITS = [MinValueValidator(0), MaxValueValidator(Decimal("9999.99"))]


def validate_text_list(value):
    if not isinstance(value, list) or not all(isinstance(entry, str) for entry in value):
        raise ValidationError('Use uma lista de textos, como ["glúten", "leite"].')


class Category(models.Model):
    slug = models.SlugField("identificador", unique=True)
    name = models.CharField("nome", max_length=60)
    position = models.PositiveSmallIntegerField("ordem", default=0)

    class Meta:
        verbose_name = "categoria"
        ordering = ["position", "id"]

    def __str__(self):
        return self.name


class Ingredient(models.Model):
    class Role(models.TextChoices):
        BUN_BOTTOM = "bun_bottom", "pão de baixo"
        BUN_TOP = "bun_top", "pão de cima"
        PATTY = "patty", "carne"
        FILLING = "filling", "recheio"

    slug = models.SlugField("identificador", unique=True)
    name = models.CharField("nome", max_length=60)
    description = models.CharField("descrição", max_length=200, blank=True)
    role = models.CharField("papel", max_length=10, choices=Role)
    extra_price = models.DecimalField(
        "preço por camada", max_digits=8, decimal_places=2, validators=PRICE_LIMITS
    )
    stock = models.IntegerField("estoque", default=0, validators=[MinValueValidator(0)])
    max_per_burger = models.PositiveSmallIntegerField(
        "máximo por burger", default=3, validators=[MinValueValidator(1)]
    )
    model_key = models.CharField("peça 3D", max_length=40)
    thickness = models.DecimalField("espessura 3D", max_digits=4, decimal_places=2)

    class Meta:
        verbose_name = "ingrediente"
        ordering = ["id"]
        constraints = [
            models.CheckConstraint(condition=Q(stock__gte=0), name="ingredient_stock_not_negative"),
            models.CheckConstraint(condition=Q(extra_price__gte=0), name="ingredient_price_not_negative"),
        ]

    def __str__(self):
        return self.name

    @property
    def available(self) -> bool:
        return self.stock > 0


class Product(models.Model):
    category = models.ForeignKey(Category, models.PROTECT, related_name="products", verbose_name="categoria")
    slug = models.SlugField("identificador", unique=True)
    name = models.CharField("nome", max_length=80)
    description = models.TextField("descrição", blank=True)
    price = models.DecimalField("preço", max_digits=8, decimal_places=2, validators=PRICE_LIMITS)
    stock = models.IntegerField(
        "estoque",
        null=True,
        blank=True,
        validators=[MinValueValidator(0)],
        help_text="Vazio: controlado pelos ingredientes da receita.",
    )
    is_active = models.BooleanField("no cardápio", default=True)
    allergens = models.JSONField("alergênicos", default=list, blank=True, validators=[validate_text_list])

    class Meta:
        verbose_name = "produto"
        ordering = ["category__position", "id"]
        constraints = [
            models.CheckConstraint(condition=Q(stock__gte=0), name="product_stock_not_negative"),
            models.CheckConstraint(condition=Q(price__gte=0), name="product_price_not_negative"),
        ]

    def __str__(self):
        return self.name

    def stock_use(self):
        """O que uma unidade consome: {produto ou ingrediente: quantidade}.

        Sem estoque próprio e sem receita, consome a si mesmo, e o estoque nulo conta como esgotado.
        """
        use = Counter()
        if self.stock is None:
            for step in self.recipe.all():
                use[step.ingredient] += step.quantity
        return use or {self: 1}

    @property
    def available(self) -> bool:
        return all((source.stock or 0) >= amount for source, amount in self.stock_use().items())


class RecipeItem(models.Model):
    product = models.ForeignKey(Product, models.CASCADE, related_name="recipe")
    ingredient = models.ForeignKey(Ingredient, models.PROTECT, verbose_name="ingrediente")
    position = models.PositiveSmallIntegerField("posição, de baixo para cima")
    quantity = models.PositiveSmallIntegerField("quantidade", default=1, validators=[MinValueValidator(1)])

    class Meta:
        verbose_name = "camada da receita"
        verbose_name_plural = "receita, de baixo para cima"
        ordering = ["position"]
        constraints = [
            # Adiável: trocar duas camadas de lugar repete a posição por um instante.
            models.UniqueConstraint(
                fields=["product", "position"],
                name="recipe_position_unique",
                deferrable=models.Deferrable.DEFERRED,
            ),
            models.CheckConstraint(condition=Q(quantity__gte=1), name="recipe_quantity_positive"),
        ]

    def __str__(self):
        return f"{self.position}: {self.ingredient}"
