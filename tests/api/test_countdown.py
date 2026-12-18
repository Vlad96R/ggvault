"""Баннер отсчёта до релиза игры: выбор администратора и публичное чтение."""
from fastapi.testclient import TestClient


def test_countdown_empty_by_default(client: TestClient):
    response = client.get("/api/countdown")
    assert response.status_code == 200
    assert response.json() == {"game": None, "releaseAt": None}


def test_countdown_catalog_includes_setting(client: TestClient):
    response = client.get("/api/catalog")
    assert response.status_code == 200
    assert "countdown" in response.json()


def test_admin_sets_and_clears_countdown(client: TestClient, admin_headers, user):
    release = "2030-01-02T03:04:00+00:00"
    response = client.put(
        "/api/countdown",
        json={"gameId": "fortnite", "releaseAt": release},
        headers=admin_headers,
    )
    assert response.status_code == 200
    data = response.json()
    assert data["game"]["id"] == "fortnite"
    assert data["releaseAt"] == release

    visible = client.get("/api/countdown").json()
    assert visible["game"]["id"] == "fortnite"
    assert visible["releaseAt"] == release

    cleared = client.delete("/api/countdown", headers=admin_headers)
    assert cleared.status_code == 200
    assert cleared.json() == {"game": None, "releaseAt": None}
    assert client.get("/api/countdown").json() == {"game": None, "releaseAt": None}


def test_countdown_requires_admin(client: TestClient, user):
    response = client.put(
        "/api/countdown",
        json={"gameId": "fortnite", "releaseAt": "2030-01-02T03:04:00+00:00"},
        headers=user["headers"],
    )
    assert response.status_code == 403
    assert client.delete("/api/countdown", headers=user["headers"]).status_code == 403


def test_countdown_rejects_unknown_game(client: TestClient, admin_headers):
    response = client.put(
        "/api/countdown",
        json={"gameId": "no-such-game", "releaseAt": "2030-01-02T03:04:00+00:00"},
        headers=admin_headers,
    )
    assert response.status_code == 404


def test_countdown_rejects_bad_date(client: TestClient, admin_headers):
    response = client.put(
        "/api/countdown",
        json={"gameId": "fortnite", "releaseAt": "not-a-date"},
        headers=admin_headers,
    )
    assert response.status_code == 422
