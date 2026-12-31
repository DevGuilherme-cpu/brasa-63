from django.contrib import admin
from django.urls import include, path, re_path
from drf_spectacular.views import SpectacularAPIView, SpectacularSwaggerSplitView

from catalog import views as catalog
from core import views as core
from orders import views as orders
from reservations import views as reservations

admin.site.site_header = "Brasa 63"
admin.site.site_title = "Painel Brasa 63"
admin.site.index_title = "Painel da equipe"

v1 = [
    path("categories/", catalog.CategoryList.as_view()),
    path("products/", catalog.ProductList.as_view()),
    path("products/<slug:slug>/", catalog.ProductDetail.as_view()),
    path("ingredients/", catalog.IngredientList.as_view()),
    path("orders/quote/", orders.QuoteView.as_view()),
    path("orders/", orders.OrderCreate.as_view()),
    path("orders/<uuid:public_id>/", orders.OrderDetail.as_view()),
    path("orders/<uuid:public_id>/pay/", orders.OrderPay.as_view()),
    path("reservations/availability/", reservations.Availability.as_view()),
    path("reservations/", reservations.ReservationCreate.as_view()),
    path("reservations/<uuid:public_id>/", reservations.ReservationDetail.as_view()),
    path("reservations/<uuid:public_id>/cancel/", reservations.ReservationCancel.as_view()),
    path("contact/", core.ContactCreate.as_view()),
    path("health/", core.Health.as_view()),
]

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/v1/", include(v1)),
    path("api/schema/", SpectacularAPIView.as_view(), name="schema"),
    # Versão em dois arquivos: sem script dentro do HTML, que a política de segurança do Nginx bloqueia.
    path("api/docs/", SpectacularSwaggerSplitView.as_view(url_name="schema")),
    re_path("^api/", core.api_not_found),
]

handler400 = "core.views.bad_request"
handler500 = "core.views.server_error"
