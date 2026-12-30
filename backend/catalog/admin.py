from django import forms
from django.contrib import admin, messages
from django.db.models import F
from django.db.models.functions import Coalesce

from .models import Category, Ingredient, Product, RecipeItem


class StockForm(forms.ModelForm):
    stock_change = forms.IntegerField(
        label="ajuste de estoque",
        required=False,
        min_value=-100_000,
        max_value=100_000,
        help_text="Entrada: 10. Perda: -3. Soma ao estoque atual, sem desfazer vendas em andamento.",
    )

    def clean_stock_change(self):
        change = self.cleaned_data["stock_change"]
        stock = self.instance.stock
        if change and stock is None and self.instance.recipe.exists():
            raise forms.ValidationError("O estoque deste produto é controlado pelos ingredientes.")
        if change and (stock or 0) + change < 0:
            raise forms.ValidationError(f"O estoque atual é {stock or 0}.")
        return change


class StockAdmin(admin.ModelAdmin):
    """O estoque é digitado só na criação. Depois muda por ajuste, para não sobrescrever vendas."""

    form = StockForm
    search_fields = ["name", "slug"]

    def get_readonly_fields(self, request, obj=None):
        return ["stock"] if obj else []

    def get_fields(self, request, obj=None):
        hidden = None if obj else "stock_change"
        return [name for name in super().get_fields(request, obj) if name != hidden]

    def save_model(self, request, obj, form, change):
        if not change:
            return super().save_model(request, obj, form, change)
        # Só os campos alterados: um save completo regravaria o estoque lido ao abrir a página.
        obj.save(update_fields=[name for name in form.changed_data if name != "stock_change"])
        amount = form.cleaned_data.get("stock_change")
        if amount:
            current = Coalesce(F("stock"), 0)
            row = type(obj).objects.filter(pk=obj.pk).alias(current=current).filter(current__gte=-amount)
            if not row.update(stock=current + amount):
                self.message_user(request, "O estoque mudou e não cobre o ajuste.", messages.ERROR)


class RecipeInline(admin.TabularInline):
    model = RecipeItem
    extra = 0


@admin.register(Product)
class ProductAdmin(StockAdmin):
    list_display = ["name", "category", "price", "stock", "is_available", "is_active"]
    list_filter = ["category", "is_active"]
    inlines = [RecipeInline]

    def get_queryset(self, request):
        return super().get_queryset(request).prefetch_related("recipe__ingredient")

    @admin.display(description="disponível", boolean=True)
    def is_available(self, obj):
        return obj.available


@admin.register(Ingredient)
class IngredientAdmin(StockAdmin):
    list_display = ["name", "role", "extra_price", "stock", "max_per_burger"]
    list_filter = ["role"]


@admin.register(Category)
class CategoryAdmin(admin.ModelAdmin):
    list_display = ["name", "slug", "position"]
