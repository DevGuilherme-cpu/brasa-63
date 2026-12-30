from django.contrib import admin

from core.admin import ReadOnlyAdmin

from . import services
from .models import Order, OrderEvent, OrderItem, StockMovement


class ReadOnlyInline(admin.TabularInline):
    extra = 0
    can_delete = False

    def has_add_permission(self, request, obj=None):
        return False

    def has_change_permission(self, request, obj=None):
        return False


class ItemInline(ReadOnlyInline):
    model = OrderItem
    fields = ["name", "layers", "unit_price", "quantity"]
    readonly_fields = ["layers"]

    def get_queryset(self, request):
        return super().get_queryset(request).prefetch_related("ingredients")

    @admin.display(description="camadas, de baixo para cima")
    def layers(self, obj):
        return ", ".join(layer.name for layer in obj.ingredients.all()) or "-"


class EventInline(ReadOnlyInline):
    model = OrderEvent


class MovementInline(ReadOnlyInline):
    model = StockMovement

    def get_queryset(self, request):
        return super().get_queryset(request).select_related("product", "ingredient")


@admin.register(Order)
class OrderAdmin(ReadOnlyAdmin):
    list_display = ["id", "status", "customer_name", "phone", "total", "created_at"]
    list_filter = ["status", "created_at"]
    search_fields = ["customer_name", "phone", "=public_id"]
    exclude = ["idempotency_key", "request_hash"]
    inlines = [ItemInline, EventInline, MovementInline]
    actions = ["mark_preparing", "mark_ready", "mark_picked_up", "cancel"]

    def get_queryset(self, request):
        # Passa pela lista, pela página do pedido e pelas ações: todos veem o mesmo status do cliente.
        services.advance_due_orders(Order.objects.all())
        return super().get_queryset(request)

    @admin.action(description="Marcar como em preparo", permissions=["manage"])
    def mark_preparing(self, request, queryset):
        self.set_status(request, queryset, Order.Status.PREPARING)

    @admin.action(description="Marcar como pronto", permissions=["manage"])
    def mark_ready(self, request, queryset):
        self.set_status(request, queryset, Order.Status.READY)

    @admin.action(description="Marcar como retirado", permissions=["manage"])
    def mark_picked_up(self, request, queryset):
        self.set_status(request, queryset, Order.Status.PICKED_UP)

    @admin.action(description="Cancelar e devolver o estoque", permissions=["manage"])
    def cancel(self, request, queryset):
        self.run_service(request, queryset, services.cancel_order)

    def set_status(self, request, queryset, status):
        self.run_service(request, queryset, lambda public_id: services.set_order_status(public_id, status))
