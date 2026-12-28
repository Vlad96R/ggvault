"""Избранное: добавление, идемпотентность, удаление и права доступа."""
import pytest

GAME_ID = "fortnite"


def test_favorites_require_auth(client):
    assert client.get("/api/favorites").status_code == 401
    assert client.post(f"/api/favorites/{GAME_ID}").status_code == 401
    assert client.delete(f"/api/favorites/{GAME_ID}").status_code == 401


def test_add_favorite_and_list(client, user):
    response = client.post(f"/api/favorites/{GAME_ID}", headers=user["headers"])
    assert response.status_code == 201, response.text
    assert response.json() == {"gameId": GAME_ID, "favorite": True}

    listing = client.get("/api/favorites", headers=user["headers"])
    assert listing.status_code == 200
    data = listing.json()
    assert data["gameIds"] == [GAME_ID]
    assert len(data["games"]) == 1
    assert data["games"][0]["id"] == GAME_ID


def test_add_favorite_idempotent(client, user):
    headers = user["headers"]
    assert client.post(f"/api/favorites/{GAME_ID}", headers=headers).status_code == 201
    # Повторное добавление не падает и не дублирует запись
    assert client.post(f"/api/favorites/{GAME_ID}", headers=headers).status_code == 201
    assert client.get("/api/favorites", headers=headers).json()["gameIds"] == [GAME_ID]


def test_add_unknown_game(client, user):
    response = client.post("/api/favorites/no-such-game", headers=user["headers"])
    assert response.status_code == 404
    assert response.json()["detail"]["message"] == "Игра не найдена в каталоге"


def test_remove_favorite(client, user):
    headers = user["headers"]
    client.post(f"/api/favorites/{GAME_ID}", headers=headers)
    response = client.delete(f"/api/favorites/{GAME_ID}", headers=headers)
    assert response.status_code == 204
    assert client.get("/api/favorites", headers=headers).json()["gameIds"] == []
    # Удаление отсутствующей записи — тоже успех
    assert client.delete(f"/api/favorites/{GAME_ID}", headers=headers).status_code == 204


def test_favorites_are_private(client, user):
    other = client.post(
        "/api/register",
        json={"name": "Other", "email": "fav-other@example.com", "password": "secret123"},
    ).json()
    other_headers = {"Authorization": f"Bearer {other['token']}"}
    client.post(f"/api/favorites/{GAME_ID}", headers=user["headers"])

    assert client.get("/api/favorites", headers=other_headers).json()["gameIds"] == []


def test_favorites_order_newest_first(client, user):
    headers = user["headers"]
    client.post("/api/favorites/fortnite", headers=headers)
    client.post("/api/favorites/valorant", headers=headers)
    listing = client.get("/api/favorites", headers=headers)
    ids = listing.json()["gameIds"]
    assert ids == ["valorant", "fortnite"]


if __name__ == "__main__":  # pragma: no cover
    pytest.main([__file__])
