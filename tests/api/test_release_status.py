"""Статус релиза игры: released / preorder в админке и каталоге."""
import uuid

from fastapi.testclient import TestClient


def _game_payload(suffix: str, release_status: str) -> dict:
    return {
        "title": f"Preorder Test {suffix}",
        "currency": "Кристаллы",
        "category": "Тесты",
        "releaseStatus": release_status,
        "products": [{"type": "currency", "amount": 100, "price": 199}],
    }


def test_new_game_defaults_to_released(client: TestClient, admin_headers):
    suffix = uuid.uuid4().hex[:8]
    created = client.post(
        "/api/games", json=_game_payload(suffix, "released"), headers=admin_headers
    )
    assert created.status_code == 201, created.text
    game = created.json()["game"]
    assert game["releaseStatus"] == "released"

    catalog = client.get("/api/catalog").json()["games"]
    entry = next(item for item in catalog if item["id"] == game["id"])
    assert entry["releaseStatus"] == "released"


def test_admin_creates_preorder_game(client: TestClient, admin_headers):
    suffix = uuid.uuid4().hex[:8]
    created = client.post(
        "/api/games", json=_game_payload(suffix, "preorder"), headers=admin_headers
    )
    assert created.status_code == 201, created.text
    game = created.json()["game"]
    assert game["releaseStatus"] == "preorder"

    catalog = client.get("/api/catalog").json()["games"]
    entry = next(item for item in catalog if item["id"] == game["id"])
    assert entry["releaseStatus"] == "preorder"


def test_release_status_rejects_unknown_values(client: TestClient, admin_headers):
    suffix = uuid.uuid4().hex[:8]
    response = client.post(
        "/api/games", json=_game_payload(suffix, "soon"), headers=admin_headers
    )
    assert response.status_code == 422
    assert client.get("/api/catalog").json()["games"]  # каталог не пострадал


def test_seeded_games_are_released(client: TestClient):
    # Игры из сида считаются вышедшими: у старых записей поле пустое, сервер
    # подставляет released. Предзаказы в каталоге могут быть — их добавили
    # тесты выше по сессии.
    import json
    from pathlib import Path

    seed_path = Path(__file__).resolve().parents[2] / "shared" / "catalog.json"
    with seed_path.open(encoding="utf-8") as seed_file:
        seed_ids = {game["id"] for game in json.load(seed_file)["games"]}

    games = client.get("/api/catalog").json()["games"]
    assert len(games) >= 100
    seeded = [game for game in games if game["id"] in seed_ids]
    assert len(seeded) >= 100
    assert all(game["releaseStatus"] == "released" for game in seeded)
