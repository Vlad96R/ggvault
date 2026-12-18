"""Счётчики RateLimitMiddleware без поднятия HTTP-сервера."""
from server import ratelimit


def test_request_counter_increments_and_resets(monkeypatch):
    now = {"value": 100.0}
    monkeypatch.setattr(ratelimit.time, "monotonic", lambda: now["value"])

    middleware = ratelimit.RateLimitMiddleware(app=None)
    counts = [middleware._register("1.2.3.4|api", 2, 60)[0] for _ in range(3)]
    assert counts == [1, 2, 3]  # третий запрос превышает лимит 2

    now["value"] += 61  # окно истекло — счётчик начинается заново
    assert middleware._register("1.2.3.4|api", 2, 60)[0] == 1


def test_ip_policies_are_independent(monkeypatch):
    now = {"value": 200.0}
    monkeypatch.setattr(ratelimit.time, "monotonic", lambda: now["value"])

    middleware = ratelimit.RateLimitMiddleware(app=None)
    assert middleware._register("1.2.3.4|auth", 5, 60)[0] == 1
    assert middleware._register("1.2.3.4|api", 240, 60)[0] == 1
