from datetime import datetime, timedelta
from uuid import uuid4

import pytest
from django.utils import timezone

from reservations.models import Reservation, ReservationSlot

from .conftest import error, open_day, post_reservation, reservation_body

FRIDAY = datetime(2027, 1, 15, 19, 0)


@pytest.fixture
def friday(monkeypatch):
    now = timezone.make_aware(FRIDAY)
    monkeypatch.setattr("django.utils.timezone.now", lambda: now)


def availability(api, date, party_size=2):
    return api.get("/api/v1/reservations/availability/", {"date": date, "party_size": party_size})


def fields(response):
    assert error(response) == (400, "validation_error")
    return response.json()["error"]["fields"]


def test_availability_format(api):
    day = open_day().isoformat()
    assert availability(api, day).json() == {
        "date": day,
        "slots": [{"time": f"{hour}:00", "available": True, "seats_left": 40} for hour in (18, 20, 22)],
    }


def test_started_slot_is_not_available(api, friday):
    slots = availability(api, "2027-01-15").json()["slots"]
    assert [slot["available"] for slot in slots] == [False, True, True]
    assert "time" in fields(post_reservation(api, reservation_body(date="2027-01-15", time="18:00")))
    assert post_reservation(api, reservation_body(date="2027-01-15", time="20:00")).status_code == 201


def test_date_rules(api, friday):
    assert availability(api, "2027-01-18").json()["slots"] == []  # segunda
    assert "date" in fields(post_reservation(api, reservation_body(date="2027-01-18")))
    assert "date" in fields(availability(api, "2027-01-14"))
    assert "date" in fields(availability(api, "2027-03-17"))
    assert availability(api, "2027-03-16").status_code == 200  # 60 dias
    assert "date" in fields(availability(api, "ontem"))


def test_largest_group_and_last_day(api, friday):
    last = {"date": "2027-03-16", "party_size": 8}  # 60 dias
    assert post_reservation(api, reservation_body(**last)).json()["party_size"] == 8
    assert "date" in fields(post_reservation(api, reservation_body(date="2027-03-17")))


@pytest.mark.parametrize(("clock", "accepted"), [((19, 59, 59), True), ((20, 0, 0), False)])
def test_slot_closes_exactly_when_it_starts(api, monkeypatch, clock, accepted):
    now = timezone.make_aware(datetime(2027, 1, 15, *clock))
    monkeypatch.setattr("django.utils.timezone.now", lambda: now)
    assert availability(api, "2027-01-15").json()["slots"][1]["available"] is accepted
    response = post_reservation(api, reservation_body(date="2027-01-15"))
    assert response.status_code == (201 if accepted else 400)


def test_today_follows_the_restaurant_clock(api, monkeypatch):
    now = timezone.make_aware(datetime(2027, 1, 15, 23, 30))  # em UTC já é dia 16
    monkeypatch.setattr("django.utils.timezone.now", lambda: now)
    slots = availability(api, "2027-01-15").json()["slots"]
    assert [slot["available"] for slot in slots] == [False] * 3
    assert "date" in fields(availability(api, "2027-01-14"))


@pytest.mark.parametrize(
    ("field", "value"),
    [("party_size", 0), ("party_size", 9), ("time", "19:00"), ("time", "x"), ("name", " "), ("phone", "123")],
)
def test_bad_fields(api, field, value):
    assert field in fields(post_reservation(api, reservation_body(**{field: value})))


def test_reserve_read_and_cancel(api):
    response = post_reservation(api)
    assert response.status_code == 201
    body = response.json()
    assert (body["time"], body["status"], body["party_size"]) == ("20:00", "confirmed", 2)
    assert "phone" not in body
    url = f"/api/v1/reservations/{body['public_id']}/"
    assert api.get(url).json() == body
    assert availability(api, body["date"]).json()["slots"][1]["seats_left"] == 38

    assert api.post(f"{url}cancel/").json()["status"] == "canceled"
    assert api.post(f"{url}cancel/").status_code == 200
    assert ReservationSlot.objects.get().reserved == 0


def test_full_slot(api):
    day = open_day()
    ReservationSlot.objects.create(date=day, time="20:00", capacity=40, reserved=37)
    assert availability(api, day, 4).json()["slots"][1] == {
        "time": "20:00",
        "available": False,
        "seats_left": 3,
    }
    assert error(post_reservation(api, reservation_body(party_size=4))) == (409, "slot_full")
    assert Reservation.objects.count() == 0
    assert post_reservation(api, reservation_body(party_size=3)).status_code == 201


def test_idempotency(api, monkeypatch):
    key, body = uuid4(), reservation_body()
    first = post_reservation(api, body, key)
    assert error(post_reservation(api, reservation_body(party_size=3), key)) == (409, "idempotency_conflict")
    later = timezone.now() + timedelta(days=10)
    monkeypatch.setattr("django.utils.timezone.now", lambda: later)
    second = post_reservation(api, body, key)  # o turno já passou
    assert (first.status_code, second.status_code) == (201, 200)
    assert first.json() == second.json()
    assert ReservationSlot.objects.get().reserved == 2


def test_unknown_reservation(api):
    assert error(api.get(f"/api/v1/reservations/{uuid4()}/")) == (404, "not_found")
    assert error(api.post(f"/api/v1/reservations/{uuid4()}/cancel/")) == (404, "not_found")


def test_time_is_hours_and_minutes_only(api):
    assert "time" in fields(post_reservation(api, reservation_body(time="20:00:00")))
