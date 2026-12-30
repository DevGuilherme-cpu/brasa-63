from drf_spectacular.utils import extend_schema
from rest_framework.response import Response
from rest_framework.views import APIView

from core.errors import errors
from core.idempotency import IDEMPOTENCY_HEADER, read_key
from core.serializers import validated
from core.views import no_store

from . import services
from .serializers import (
    OrderInputSerializer,
    OrderSerializer,
    PayInputSerializer,
    QuoteInputSerializer,
    QuoteSerializer,
)


class QuoteView(APIView):
    throttle_scope = "order-quote"

    @extend_schema(request=QuoteInputSerializer, responses={200: QuoteSerializer, **errors(400, 429)})
    def post(self, request):
        data = validated(QuoteInputSerializer, request.data)
        return Response(QuoteSerializer(services.price_items(data["items"])).data)


@no_store
class OrderCreate(APIView):
    throttle_scope = "order-create"

    @extend_schema(
        parameters=[IDEMPOTENCY_HEADER],
        request=OrderInputSerializer,
        responses={201: OrderSerializer, 200: OrderSerializer, **errors(400, 409, 429)},
    )
    def post(self, request):
        key = read_key(request)
        order, created = services.create_order(key, validated(OrderInputSerializer, request.data))
        order = services.get_order(order.public_id)
        return Response(OrderSerializer(order).data, status=201 if created else 200)


@no_store
class OrderDetail(APIView):
    throttle_scope = "order"

    @extend_schema(responses={200: OrderSerializer, **errors(404, 429)})
    def get(self, request, public_id):
        return Response(OrderSerializer(services.get_order(public_id)).data)


@no_store
class OrderPay(APIView):
    throttle_scope = "order-pay"

    @extend_schema(
        description="Pagamento simulado: nada é cobrado e não existe campo de cartão.",
        request=PayInputSerializer,
        responses={200: OrderSerializer, **errors(400, 402, 404, 409, 429)},
    )
    def post(self, request, public_id):
        outcome = validated(PayInputSerializer, request.data)["outcome"]
        return Response(OrderSerializer(services.pay_order(public_id, outcome)).data)
