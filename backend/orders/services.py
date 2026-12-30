from collections import Counter, defaultdict
from datetime import timedelta
from decimal import Decimal

from django.conf import settings
from django.db import transaction
from django.db.models import F, Max
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from catalog.models import Ingredient, Product
from core.errors import ApiError, not_found
from core.idempotency import check_replay, hash_request

from .models import Order, OrderEvent, OrderItem, OrderItemIngredient, StockMovement

Status = Order.Status
Role = Ingredient.Role

CUSTOM_BURGER_NAME = "Burger montado"
MAX_LAYERS = 10  # entre os pães

# De que status se pode chegar a cada um.
ALLOWED_FROM = {
    Status.PAID: [Status.RECEIVED],
    Status.PREPARING: [Status.PAID],
    Status.READY: [Status.PREPARING],
    Status.PICKED_UP: [Status.READY],
    Status.CANCELED: [Status.RECEIVED, Status.PAID, Status.PREPARING],
}

# Demonstração: quanto tempo o pedido fica em cada status antes do seguinte.
AUTO_ADVANCE = {
    Status.PAID: (Status.PREPARING, timedelta(seconds=15)),
    Status.PREPARING: (Status.READY, timedelta(seconds=45)),
    Status.READY: (Status.PICKED_UP, timedelta(minutes=3)),
}


# Preço


def price_items(items):
    """Busca os itens no banco e calcula tudo aqui. Recebe só identificadores e quantidades."""
    products = Product.objects.filter(
        is_active=True, slug__in=[item["product"] for item in items if item["type"] == "product"]
    ).prefetch_related("recipe__ingredient")
    products = {product.slug: product for product in products}
    ingredients = {ingredient.slug: ingredient for ingredient in Ingredient.objects.all()}

    lines, errors = [], {}
    for index, item in enumerate(items):
        product, layers = None, []
        try:
            if item["type"] == "product":
                product = products.get(item["product"])
                if not product:
                    raise ValidationError({"product": ["Este produto não está no cardápio."]})
                name, unit_price = product.name, product.price
            else:
                layers = burger_layers(item["ingredients"], ingredients)
                name = CUSTOM_BURGER_NAME
                unit_price = sum((layer.extra_price for layer in layers), Decimal("0.00"))
        except ValidationError as error:
            errors[index] = error.detail
            continue
        lines.append(
            {
                "product": product,
                "layers": layers,
                "name": name,
                "unit_price": unit_price,
                "quantity": item["quantity"],
                "subtotal": unit_price * item["quantity"],
            }
        )
    if errors:
        raise ValidationError({"items": errors})
    return {"items": lines, "total": sum((line["subtotal"] for line in lines), Decimal("0.00"))}


def burger_layers(slugs, ingredients):
    unknown = [slug for slug in slugs if slug not in ingredients]
    if unknown:
        raise ValidationError({"ingredients": [f"Ingrediente desconhecido: {slug}." for slug in unknown]})
    layers = [ingredients[slug] for slug in slugs]
    roles = [layer.role for layer in layers]
    problems = []
    if roles[0] != Role.BUN_BOTTOM or roles.count(Role.BUN_BOTTOM) != 1:
        problems.append("Comece com um pão de baixo.")
    if roles[-1] != Role.BUN_TOP or roles.count(Role.BUN_TOP) != 1:
        problems.append("Termine com um pão de cima.")
    if Role.PATTY not in roles:
        problems.append("Coloque ao menos uma carne.")
    if len(layers) > MAX_LAYERS + 2:
        problems.append(f"Use até {MAX_LAYERS} camadas entre os pães.")
    problems += [
        f"{layer.name}: no máximo {layer.max_per_burger} por burger."
        for layer, count in Counter(layers).items()
        if count > layer.max_per_burger
    ]
    if problems:
        raise ValidationError({"ingredients": problems})
    return layers


# Estoque


def stock_needs(rows):
    """Soma o consumo de linhas (produto, camadas, quantidade), sempre na mesma ordem de travamento."""
    needs = Counter()
    for product, layers, quantity in rows:
        for source, amount in (product.stock_use() if product else Counter(layers)).items():
            needs[source] += amount * quantity
    return sorted(needs.items(), key=lambda need: (need[0]._meta.model_name, need[0].pk))


def out_of_stock(sources):
    items = [{"slug": s.slug, "name": s.name, "available": s.stock or 0} for s in sources]
    return ApiError("out_of_stock", "Alguns itens acabaram.", items=items)


def take_stock(order):
    rows = [
        (item.product, [layer.ingredient for layer in item.ingredients.all()], item.quantity)
        for item in order.items.select_related("product").prefetch_related(
            "product__recipe__ingredient", "ingredients__ingredient"
        )
    ]
    movements, missing = [], []
    for source, amount in stock_needs(rows):
        row = type(source).objects.filter(pk=source.pk, stock__gte=amount)
        if row.update(stock=F("stock") - amount):
            movements.append(StockMovement(order=order, quantity=amount, **{source._meta.model_name: source}))
        else:
            source.refresh_from_db(fields=["stock"])
            missing.append(source)
    if missing:
        raise out_of_stock(missing)
    StockMovement.objects.bulk_create(movements)


def return_stock(order):
    for movement in order.stock_movements.filter(returned=False).select_related("product", "ingredient"):
        source = movement.ingredient or movement.product
        type(source).objects.filter(pk=source.pk).update(stock=F("stock") + movement.quantity)
    order.stock_movements.update(returned=True)


# Pedido


def create_order(key, data):
    """Devolve (pedido, criado). A mesma chave nunca cria dois."""
    request_hash = hash_request(data)
    # Antes de calcular: a repetição vale mesmo que o cardápio tenha mudado.
    order = Order.objects.filter(idempotency_key=key).first()
    if order:
        check_replay(order, request_hash)
        return order, False

    priced = price_items(data["items"])
    # Só um aviso antecipado: quem garante o estoque é a baixa no pagamento.
    needs = stock_needs((line["product"], line["layers"], line["quantity"]) for line in priced["items"])
    missing = [source for source, amount in needs if (source.stock or 0) < amount]
    if missing:
        raise out_of_stock(missing)

    with transaction.atomic():
        order, created = Order.objects.get_or_create(
            idempotency_key=key,
            defaults={
                "request_hash": request_hash,
                "customer_name": data["customer_name"],
                "phone": data["phone"],
                "total": priced["total"],
            },
        )
        if created:
            OrderEvent.objects.create(order=order, status=order.status)
            lines = priced["items"]
            items = OrderItem.objects.bulk_create(
                OrderItem(
                    order=order,
                    product=line["product"],
                    name=line["name"],
                    unit_price=line["unit_price"],
                    quantity=line["quantity"],
                )
                for line in lines
            )
            OrderItemIngredient.objects.bulk_create(
                OrderItemIngredient(
                    item=item,
                    ingredient=layer,
                    name=layer.name,
                    extra_price=layer.extra_price,
                    position=position,
                )
                for item, line in zip(items, lines, strict=True)
                for position, layer in enumerate(line["layers"])
            )
    check_replay(order, request_hash)
    return order, created


def get_order(public_id):
    orders = Order.objects.filter(public_id=public_id)
    advance_due_orders(orders)
    order = orders.prefetch_related("items__ingredients", "events").first()
    if not order:
        raise not_found()
    return order


def change_status(order, status):
    """Muda e registra só se o status atual permitir. Devolve se foi esta chamada que mudou."""
    changed = Order.objects.filter(pk=order.pk, status__in=ALLOWED_FROM[status]).update(status=status)
    if changed:
        OrderEvent.objects.create(order=order, status=status)
    return bool(changed)


def advance_due_orders(orders):
    """Modo demonstração: grava os avanços vencidos, com o horário em que deveriam ter ocorrido.

    O número de comandos no banco não cresce com o número de pedidos.
    """
    if not settings.DEMO_AUTO_ADVANCE:
        return
    now = timezone.now()
    waiting = orders.filter(status__in=AUTO_ADVANCE).annotate(since=Max("events__created_at"))
    due = [order.pk for order in waiting if order.since + AUTO_ADVANCE[order.status][1] <= now]
    if not due:
        return
    with transaction.atomic():
        # Relê com a linha travada: enquanto isso alguém pode ter cancelado ou avançado o pedido.
        locked = Order.objects.filter(pk__in=due, status__in=AUTO_ADVANCE).order_by("pk")
        locked = dict(locked.select_for_update(no_key=True).values_list("pk", "status"))
        since = OrderEvent.objects.filter(order__in=list(locked)).order_by().values("order")
        since = dict(since.annotate(at=Max("created_at")).values_list("order", "at"))
        events, by_status = [], defaultdict(list)
        for pk, status in locked.items():
            at = since[pk]
            while status in AUTO_ADVANCE and at + AUTO_ADVANCE[status][1] <= now:
                status, wait = AUTO_ADVANCE[status]
                at += wait
                events.append(OrderEvent(order_id=pk, status=status, created_at=at))
            by_status[status].append(pk)
        for status, pks in by_status.items():
            Order.objects.filter(pk__in=pks).update(status=status)
        OrderEvent.objects.bulk_create(events)


def invalid_status(order):
    return ApiError("invalid_status", f"O pedido está {order.get_status_display()}.")


def pay_order(public_id, outcome):
    order = get_order(public_id)
    if outcome == "decline":
        if order.status == Status.RECEIVED:
            raise ApiError(
                "payment_declined", "Pagamento simulado recusado. Você pode tentar de novo.", status_code=402
            )
    else:
        with transaction.atomic():
            if change_status(order, Status.PAID):
                take_stock(order)
        order = get_order(public_id)
    if order.status == Status.CANCELED:
        raise invalid_status(order)
    return order


def set_order_status(public_id, status):
    """Ação da equipe: em preparo, pronto ou retirado. Repetir não tem efeito."""
    order = get_order(public_id)
    with transaction.atomic():
        change_status(order, status)
    order = get_order(public_id)
    if order.status != status:
        raise invalid_status(order)
    return order


def cancel_order(public_id):
    order = get_order(public_id)
    with transaction.atomic():
        if change_status(order, Status.CANCELED):
            return_stock(order)
    order = get_order(public_id)
    if order.status != Status.CANCELED:
        raise invalid_status(order)
    return order
