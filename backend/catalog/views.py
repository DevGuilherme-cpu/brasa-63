from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework.generics import ListAPIView, RetrieveAPIView

from core.errors import errors

from .models import Category, Ingredient, Product
from .serializers import (
    CategorySerializer,
    IngredientSerializer,
    ProductDetailSerializer,
    ProductSerializer,
)

ACTIVE_PRODUCTS = (
    Product.objects.filter(is_active=True).select_related("category").prefetch_related("recipe__ingredient")
)


@extend_schema(responses={200: CategorySerializer(many=True), **errors(429)})
class CategoryList(ListAPIView):
    queryset = Category.objects.all()
    serializer_class = CategorySerializer
    throttle_scope = "categories"


@extend_schema(
    parameters=[OpenApiParameter("category", str, description="slug da categoria")],
    responses={200: ProductSerializer(many=True), **errors(429)},
)
class ProductList(ListAPIView):
    serializer_class = ProductSerializer
    throttle_scope = "products"

    def get_queryset(self):
        category = self.request.query_params.get("category")
        if not category:
            return ACTIVE_PRODUCTS.all()
        # Lista vazia, e não erro, quando a categoria não existe. O PostgreSQL não aceita \0 em texto.
        return Product.objects.none() if "\0" in category else ACTIVE_PRODUCTS.filter(category__slug=category)


@extend_schema(responses={200: ProductDetailSerializer, **errors(404, 429)})
class ProductDetail(RetrieveAPIView):
    queryset = ACTIVE_PRODUCTS
    serializer_class = ProductDetailSerializer
    lookup_field = "slug"
    throttle_scope = "product"


@extend_schema(responses={200: IngredientSerializer(many=True), **errors(429)})
class IngredientList(ListAPIView):
    queryset = Ingredient.objects.all()
    serializer_class = IngredientSerializer
    throttle_scope = "ingredients"
