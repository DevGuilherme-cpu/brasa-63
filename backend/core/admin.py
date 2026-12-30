from django.contrib import admin, messages

from .errors import ApiError
from .models import ContactMessage


class ReadOnlyAdmin(admin.ModelAdmin):
    """Só consulta: o que muda passa pelas ações, que chamam as mesmas funções da API."""

    def has_add_permission(self, request, obj=None):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False

    def has_manage_permission(self, request):
        return request.user.has_perm(f"{self.opts.app_label}.change_{self.opts.model_name}")

    def response_action(self, request, queryset):
        # Os marcados podem ter saído do filtro da tela, como um "pago" que já avançou.
        # Sem isto a ação não os encontraria e a equipe não veria resultado nem motivo.
        if request.POST.get("select_across") != "1":
            queryset = self.get_queryset(request)
        return super().response_action(request, queryset)

    def run_service(self, request, queryset, service):
        done, objects = 0, list(queryset)
        if not objects:
            self.message_user(request, "Nenhum registro está mais neste filtro.", messages.WARNING)
        for obj in objects:
            try:
                service(obj.public_id)
                done += 1
            except ApiError as error:
                self.message_user(request, f"{obj}: {error.detail}", messages.ERROR)
        if done:
            self.message_user(request, f"Concluído em {done} registro(s).", messages.SUCCESS)


@admin.register(ContactMessage)
class ContactMessageAdmin(ReadOnlyAdmin):
    list_display = ["name", "email", "created_at"]
    date_hierarchy = "created_at"

    def has_delete_permission(self, request, obj=None):
        return admin.ModelAdmin.has_delete_permission(self, request, obj)
