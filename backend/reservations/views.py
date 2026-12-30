from drf_spectacular.utils import extend_schema
from rest_framework.response import Response
from rest_framework.views import APIView

from core.errors import errors
from core.idempotency import IDEMPOTENCY_HEADER, read_key
from core.serializers import validated
from core.views import no_store

from . import services
from .serializers import (
    AvailabilityQuerySerializer,
    AvailabilitySerializer,
    ReservationInputSerializer,
    ReservationSerializer,
)


class Availability(APIView):
    throttle_scope = "availability"

    @extend_schema(
        description="Às segundas a casa fecha e `slots` vem vazio.",
        parameters=[AvailabilityQuerySerializer],
        responses={200: AvailabilitySerializer, **errors(400, 429)},
    )
    def get(self, request):
        query = validated(AvailabilityQuerySerializer, request.query_params)
        slots = services.day_slots(**query)
        return Response(AvailabilitySerializer({"date": query["date"], "slots": slots}).data)


@no_store
class ReservationCreate(APIView):
    throttle_scope = "reservation-create"

    @extend_schema(
        parameters=[IDEMPOTENCY_HEADER],
        request=ReservationInputSerializer,
        responses={201: ReservationSerializer, 200: ReservationSerializer, **errors(400, 409, 429)},
    )
    def post(self, request):
        key = read_key(request)
        data = validated(ReservationInputSerializer, request.data)
        reservation, created = services.create_reservation(key, data)
        return Response(ReservationSerializer(reservation).data, status=201 if created else 200)


@no_store
class ReservationDetail(APIView):
    throttle_scope = "reservation"

    @extend_schema(responses={200: ReservationSerializer, **errors(404, 429)})
    def get(self, request, public_id):
        return Response(ReservationSerializer(services.get_reservation(public_id)).data)


@no_store
class ReservationCancel(APIView):
    throttle_scope = "reservation-cancel"

    @extend_schema(request=None, responses={200: ReservationSerializer, **errors(404, 429)})
    def post(self, request, public_id):
        return Response(ReservationSerializer(services.cancel_reservation(public_id)).data)
