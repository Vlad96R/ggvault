"""Публичный каталог игр и товаров."""
import json
from pathlib import Path

from fastapi.testclient import TestClient

CATALOG_PATH = Path(__file__).resolve().parents[2] / "shared" / "catalog.json"


def test_catalog_returns_seeded_games(client: TestClient):
    response = client.get("/api/catalog")
    assert response.status_code == 200

    games = response.json()["games"]
    with CATALOG_PATH.open(encoding="utf-8") as catalog_file:
        seeded = json.load(catalog_file)["games"]
    # В каталоге 100+ игр: проверяем, что БД получила весь JSON-сид.
    # Игр может быть больше: администратор добавляет новые через /admin.
    assert len(games) >= 100
    assert {game["id"] for game in seeded} <= {game["id"] for game in games}

    fortnite = next(game for game in games if game["id"] == "fortnite")
    product = next(item for item in fortnite["products"] if item["id"] == "vb-1000")
    assert product["type"] == "currency"
    assert product["amount"] == 1000
    assert product["price"] == 749
    assert fortnite["currency"]


def test_catalog_product_keys_match_order_input(client: TestClient):
    fortnite = next(
        game for game in client.get("/api/catalog").json()["games"] if game["id"] == "fortnite"
    )
    assert all({"id", "type", "price"} <= set(product) for product in fortnite["products"])


def test_key_games_are_seeded(client: TestClient):
    games = client.get("/api/catalog").json()["games"]
    elden_ring = next(game for game in games if game["id"] == "elden-ring")

    assert elden_ring["category"] == "RPG"
    assert elden_ring["currency"] == "Ключ активации"
    assert elden_ring["image"] == "/images/games/elden-ring.webp"
    assert elden_ring["products"][0]["id"] == "elden-ring-key"
    assert elden_ring["products"][0]["type"] == "key"
    assert elden_ring["products"][0]["label"] == "Ключ активации"


def test_every_game_has_a_cover_file():
    with CATALOG_PATH.open(encoding="utf-8") as catalog_file:
        games = json.load(catalog_file)["games"]
    images_dir = CATALOG_PATH.parents[1] / "public" / "images" / "games"

    for game in games:
        assert game["image"] == f"/images/games/{game['id']}.webp"
        assert (images_dir / f"{game['id']}.webp").is_file(), game["id"]
