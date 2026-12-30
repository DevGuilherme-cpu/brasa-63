import uuid

from django.db import models
from django.db.models import Q
from django.utils import timezone

from catalog.models import Ingredient, Product


class Order(models.Model):
    class Status(models.TextChoices):
        RECEIVED = "received", "recebido"
        PAID = "paid", "pago"
        PREPARING = "preparing", "em preparo"
        READY = "ready", "pronto"
        PICKED_UP = "picked_up", "retirado"
        CANCELED = "canceled", "cancelado"

    public_id = models.UUIDField("código", default=uuid.uuid4, unique=True)
    idempotency_key = models.UUIDField(unique=True)
    request_hash = models.CharField(max_length=64)
    status = models.CharField("status", max_length=10, choices=Status, default=Status.RECEIVED)
    customer_name = models.CharField("cliente", max_length=80)
    phone = models.CharField("telefone", max_length=11)
    total = models.DecimalField("total", max_digits=10, decimal_places=2)
    created_at = models.DateTimeField("criado em", auto_now_add=True)

    class Meta:
        verbose_name = "pedido"
        ordering = ["-created_at"]

    def __str__(self):
        return f"Pedido {self.pk}"

    @property
    def payment_simulated(self) -> bool:
        return True


class OrderItem(models.Model):
    order = models.ForeignKey(Order, models.CASCADE, related_name="items")
    # Nulo só no burger montado. PROTECT: para tirar do cardápio, use is_active.
    product = models.ForeignKey(Product, models.PROTECT, null=True, verbose_name="produto")
    name = models.CharField("nome", max_length=80)
    unit_price = models.DecimalField("preço unitário", max_digits=10, decimal_places=2)
    quantity = models.PositiveSmallIntegerField("quantidade")

    class Meta:
        verbose_name = "item"
        verbose_name_plural = "itens"
        ordering = ["id"]

    def __str__(self):
        return f"{self.quantity} x {self.name}"

    @property
    def subtotal(self):
        return self.unit_price * self.quantity


class OrderItemIngredient(models.Model):
    item = models.ForeignKey(OrderItem, models.CASCADE, related_name="ingredients")
    ingredient = models.ForeignKey(Ingredient, models.PROTECT)
    name = models.CharField("nome", max_length=60)
    extra_price = models.DecimalField("preço", max_digits=8, decimal_places=2)
    position = models.PositiveSmallIntegerField("posição")

    class Meta:
        ordering = ["position"]

    def __str__(self):
        return self.name


class StockMovement(models.Model):
    order = models.ForeignKey(Order, models.CASCADE, related_name="stock_movements")
    product = models.ForeignKey(Product, models.PROTECT, null=True, verbose_name="produto")
    ingredient = models.ForeignKey(Ingredient, models.PROTECT, null=True, verbose_name="ingrediente")
    quantity = models.PositiveIntegerField("quantidade")
    returned = models.BooleanField("devolvido", default=False)

    class Meta:
        verbose_name = "baixa de estoque"
        verbose_name_plural = "baixas de estoque"
        # Mesma ordem da baixa: ingredientes por id e depois produtos por id (nulos por último).
        ordering = ["ingredient_id", "product_id"]
        constraints = [
            models.CheckConstraint(
                condition=Q(product__isnull=True, ingredient__isnull=False)
                | Q(product__isnull=False, ingredient__isnull=True),
                name="movement_has_one_source",
            )
        ]

    def __str__(self):
        return f"{self.quantity} x {self.ingredient or self.product}"


class OrderEvent(models.Model):
    order = models.ForeignKey(Order, models.CASCADE, related_name="events")
    status = models.CharField("status", max_length=10, choices=Order.Status)
    created_at = models.DateTimeField("quando", default=timezone.now)

    class Meta:
        verbose_name = "evento"
        verbose_name_plural = "histórico"
        ordering = ["created_at", "id"]

    def __str__(self):
        return self.get_status_display()
