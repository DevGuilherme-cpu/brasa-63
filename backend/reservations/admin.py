from django.contrib import admin

from core.admin import ReadOnlyAdmin

from . import services
from .models import Reservation, ReservationSlot


@admin.register(Reservation)
class ReservationAdmin(ReadOnlyAdmin):
    list_display = ["id", "slot", "party_size", "name", "phone", "status"]
    list_filter = ["status", "slot__date"]
    list_select_related = ["slot"]
    search_fields = ["name", "phone", "=public_id"]
    exclude = ["idempotency_key", "request_hash"]
    actions = ["cancel"]

    @admin.action(description="Cancelar e liberar os lugares", permissions=["manage"])
    def cancel(self, request, queryset):
        self.run_service(request, queryset, services.cancel_reservation)


@admin.register(ReservationSlot)
class ReservationSlotAdmin(ReadOnlyAdmin):
    list_display = ["date", "time", "reserved", "capacity"]
    date_hierarchy = "date"
