from rest_framework import serializers

from .models import Category, Ingredient, Product, RecipeItem


class CategorySerializer(serializers.ModelSerializer):
    class Meta:
        model = Category
        fields = ["slug", "name"]


class IngredientSerializer(serializers.ModelSerializer):
    class Meta:
        model = Ingredient
        fields = [
            "slug",
            "name",
            "description",
            "role",
            "extra_price",
            "available",
            "max_per_burger",
            "model_key",
            "thickness",
        ]
        read_only_fields = fields


class RecipeItemSerializer(serializers.ModelSerializer):
    ingredient = serializers.CharField(source="ingredient.slug")
    name = serializers.CharField(source="ingredient.name")
    model_key = serializers.CharField(source="ingredient.model_key")

    class Meta:
        model = RecipeItem
        fields = ["ingredient", "name", "position", "quantity", "model_key"]
        read_only_fields = fields


class ProductSerializer(serializers.ModelSerializer):
    category = serializers.CharField(source="category.slug")
    allergens = serializers.ListField(child=serializers.CharField())

    class Meta:
        model = Product
        fields = ["slug", "name", "description", "category", "price", "available", "allergens"]
        read_only_fields = fields


class ProductDetailSerializer(ProductSerializer):
    recipe = RecipeItemSerializer(many=True)

    class Meta(ProductSerializer.Meta):
        fields = [*ProductSerializer.Meta.fields, "recipe"]
        read_only_fields = fields
