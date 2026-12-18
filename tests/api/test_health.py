"""Проверка доступности API."""
from fastapi.testclient import TestClient


def test_health(client: TestClient):
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_unknown_api_route_returns_404(client: TestClient):
    assert client.get("/api/does-not-exist").status_code == 404
