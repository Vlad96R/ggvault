"""Редактирование и удаление игр и товаров администратором."""
import uuid

from fastapi.testclient import TestClient


def game_payload(suffix: str) -> dict:
    return {
        "title": f"Edit Game {suffix}",
        "emoji": "🎮",
        "currency": "Кристаллы",
        "category": "RPG",
        "genres": ["RPG"],
        "platform": "PC",
        "products": [{"type": "currency", "amount": 100, "price": 199}],
    }


def test_admin_edits_and_deletes_game_and_product(
    client: TestClient, admin_headers
):
    suffix = uuid.uuid4().hex[:8]
    created = client.post("/api/games", json=game_payload(suffix), headers=admin_headers)
    assert created.status_code == 201, created.text
    game = created.json()["game"]
    game_id = game["id"]
    product_id = game["products"][0]["id"]

    # Редактирование игры
    patched = client.patch(
        f"/api/games/{game_id}",
        json={
            "title": f"Edited {suffix}",
            "platform": "PC · PlayStation",
            "genres": ["RPG", "Экшн"],
            "releaseStatus": "preorder",
            "features": ["Без пароля от аккаунта"],
        },
        headers=admin_headers,
    )
    assert patched.status_code == 200, patched.text
    updated = patched.json()["game"]
    assert updated["title"] == f"Edited {suffix}"
    assert updated["platform"] == "PC · PlayStation"
    assert updated["genres"] == ["RPG", "Экшн"]
    assert updated["releaseStatus"] == "preorder"
    assert updated["features"] == ["Без пароля от аккаунта"]

    # Редактирование товара (валюта -> скин)
    product_patched = client.patch(
        f"/api/games/{game_id}/products/{product_id}",
        json={"type": "skin", "label": "Набор брони", "price": 555, "popular": True},
        headers=admin_headers,
    )
    assert product_patched.status_code == 200, product_patched.text
    product = product_patched.json()["product"]
    assert product["type"] == "skin"
    assert product["label"] == "Набор брони"
    assert product["price"] == 555
    assert product["popular"] is True

    # Второй товар, чтобы можно было удалить первый
    added = client.post(
        f"/api/games/{game_id}/products",
        json={"type": "currency", "amount": 500, "price": 499},
        headers=admin_headers,
    )
    assert added.status_code == 201, added.text
    second_id = added.json()["product"]["id"]

    deleted_product = client.delete(
        f"/api/games/{game_id}/products/{product_id}", headers=admin_headers
    )
    assert deleted_product.status_code == 200

    # Последний товар игры удалить нельзя
    last = client.delete(
        f"/api/games/{game_id}/products/{second_id}", headers=admin_headers
    )
    assert last.status_code == 400

    # Удаление игры убирает её из каталога
    deleted_game = client.delete(f"/api/games/{game_id}", headers=admin_headers)
    assert deleted_game.status_code == 200
    catalog = client.get("/api/catalog").json()["games"]
    assert all(item["id"] != game_id for item in catalog)


def test_admin_pauses_and_resumes_product_sale(client: TestClient, admin_headers):
    suffix = uuid.uuid4().hex[:8]
    created = client.post("/api/games", json=game_payload(suffix), headers=admin_headers)
    game = created.json()["game"]
    game_id = game["id"]
    product_id = game["products"][0]["id"]

    paused = client.patch(
        f"/api/games/{game_id}/products/{product_id}",
        json={"type": "currency", "amount": 100, "price": 199, "paused": True},
        headers=admin_headers,
    )
    assert paused.status_code == 200, paused.text
    assert paused.json()["product"]["paused"] is True

    catalog = client.get("/api/catalog").json()["games"]
    item = next(entry for entry in catalog if entry["id"] == game_id)
    assert item["products"][0]["paused"] is True

    resumed = client.patch(
        f"/api/games/{game_id}/products/{product_id}",
        json={"type": "currency", "amount": 100, "price": 199, "paused": False},
        headers=admin_headers,
    )
    assert resumed.status_code == 200
    assert "paused" not in resumed.json()["product"]

    assert client.delete(f"/api/games/{game_id}", headers=admin_headers).status_code == 200


def test_operator_cannot_edit_or_delete_catalog(
    client: TestClient, admin_headers, operator_headers
):
    suffix = uuid.uuid4().hex[:8]
    created = client.post("/api/games", json=game_payload(suffix), headers=admin_headers)
    assert created.status_code == 201, created.text
    game = created.json()["game"]
    game_id = game["id"]
    product_id = game["products"][0]["id"]

    assert (
        client.patch(
            f"/api/games/{game_id}",
            json={"title": "Нельзя"},
            headers=operator_headers,
        ).status_code
        == 403
    )
    assert (
        client.patch(
            f"/api/games/{game_id}/products/{product_id}",
            json={"type": "currency", "amount": 1, "price": 1},
            headers=operator_headers,
        ).status_code
        == 403
    )
    assert (
        client.delete(
            f"/api/games/{game_id}/products/{product_id}", headers=operator_headers
        ).status_code
        == 403
    )
    assert (
        client.delete(f"/api/games/{game_id}", headers=operator_headers).status_code
        == 403
    )

    # Чистим тестовую игру
    assert client.delete(f"/api/games/{game_id}", headers=admin_headers).status_code == 200
