from django.db import DatabaseError, connection
from django.http import JsonResponse
from django.utils.decorators import method_decorator
from django.views.decorators.cache import cache_control
from django.views.decorators.csrf import csrf_exempt
from django.views.defaults import bad_request as django_bad_request
from django.views.defaults import server_error as django_server_error
from drf_spectacular.utils import extend_schema
from rest_framework.generics import CreateAPIView
from rest_framework.response import Response
from rest_framework.views import APIView

from .errors import ApiError, errors, not_found
from .serializers import ContactSerializer, HealthSerializer


@extend_schema(responses={201: ContactSerializer, **errors(400, 429)})
class ContactCreate(CreateAPIView):
    serializer_class = ContactSerializer
    throttle_scope = "contact"


class Health(APIView):
    @extend_schema(responses={200: HealthSerializer, **errors(503)})
    def get(self, request):
        try:
            with connection.cursor() as cursor:
                cursor.execute("SELECT 1")
        except DatabaseError:
            raise ApiError("unavailable", "Banco de dados fora do ar.", 503) from None
        return Response({"status": "ok"})


# Pedidos e reservas não podem ficar em cache no navegador nem em proxies.
no_store = method_decorator(cache_control(no_store=True), name="dispatch")


@csrf_exempt
def api_not_found(request):
    return JsonResponse({"error": not_found().body}, status=404)


def bad_request(request, exception):
    if not request.path.startswith("/api/"):
        return django_bad_request(request, exception)
    error = {"code": "validation_error", "message": "Requisição inválida.", "fields": {}}
    return JsonResponse({"error": error}, status=400)


def server_error(request):
    if not request.path.startswith("/api/"):
        return django_server_error(request)
    error = {"code": "server_error", "message": "Algo deu errado do nosso lado. Tente de novo."}
    return JsonResponse({"error": error}, status=500)
