"""Отзывы на покупки: только после доставки и один на заказ."""
import uuid

from fastapi.testclient import TestClient


def deliver(client: TestClient, order_id: str, admin_headers) -> dict:
    response = client.patch(
        f"/api/orders/{order_id}", json={"status": "delivered"}, headers=admin_headers
    )
    assert response.status_code == 200, response.text
    return response.json()["order"]


def test_review_only_after_delivery(client: TestClient, user, admin_headers, create_order):
    order = create_order(user["headers"])
    payload = {"rating": 5, "text": "Всё пришло быстро"}

    # Пока заказ в обработке, отзыв оставить нельзя.
    early = client.post(
        f"/api/orders/{order['id']}/review", json=payload, headers=user["headers"]
    )
    assert early.status_code == 400
    assert "после получения" in early.json()["detail"]["message"]

    # Отменённый заказ тоже не получен — отзыва нет.
    cancelled = create_order(user["headers"])
    client.patch(
        f"/api/orders/{cancelled['id']}",
        json={"status": "cancelled"},
        headers=admin_headers,
    )
    rejected = client.post(
        f"/api/orders/{cancelled['id']}/review", json=payload, headers=user["headers"]
    )
    assert rejected.status_code == 400

    deliver(client, order["id"], admin_headers)
    created = client.post(
        f"/api/orders/{order['id']}/review", json=payload, headers=user["headers"]
    )
    assert created.status_code == 201, created.text
    review = created.json()["review"]
    assert review["orderId"] == order["id"]
    assert review["rating"] == 5
    assert review["text"] == "Всё пришло быстро"
    assert review["author"] == "Test Buyer"
    assert created.json()["order"]["review"]["id"] == review["id"]

    # Отзыв виден в списке заказов при следующем опросе.
    listed = client.get("/api/orders", headers=user["headers"]).json()["orders"]
    entry = next(item for item in listed if item["id"] == order["id"])
    assert entry["review"]["text"] == "Всё пришло быстро"


def test_review_is_one_per_order_with_several_items(
    client: TestClient, user, admin_headers, create_order
):
    order = create_order(
        user["headers"],
        items=[
            {"gameId": "fortnite", "productId": "vb-1000", "qty": 1},
            {"gameId": "fortnite", "productId": "vb-2800", "qty": 1},
        ],
    )
    assert len(order["items"]) == 2
    deliver(client, order["id"], admin_headers)

    first = client.post(
        f"/api/orders/{order['id']}/review",
        json={"rating": 4, "text": "Оба товара на месте"},
        headers=user["headers"],
    )
    assert first.status_code == 201, first.text

    second = client.post(
        f"/api/orders/{order['id']}/review",
        json={"rating": 1, "text": "Пробую оставить второй отзыв"},
        headers=user["headers"],
    )
    assert second.status_code == 409
    assert "уже оставлен" in second.json()["detail"]["message"]

    listed = client.get("/api/orders", headers=user["headers"]).json()["orders"]
    entry = next(item for item in listed if item["id"] == order["id"])
    assert entry["review"]["rating"] == 4
    assert entry["review"]["text"] == "Оба товара на месте"


def test_review_only_by_order_owner(client: TestClient, user, admin_headers, create_order):
    order = create_order(user["headers"])
    deliver(client, order["id"], admin_headers)

    other = client.post(
        "/api/register",
        json={
            "name": "Other",
            "email": f"review-{order['id']}@example.com",
            "password": "secret123",
        },
    ).json()
    response = client.post(
        f"/api/orders/{order['id']}/review",
        json={"rating": 5, "text": "Чужой отзыв"},
        headers={"Authorization": f"Bearer {other['token']}"},
    )
    assert response.status_code == 403


def test_review_validates_rating_and_text(client: TestClient, user, admin_headers, create_order):
    order = create_order(user["headers"])
    deliver(client, order["id"], admin_headers)

    for bad_rating in (0, 6):
        response = client.post(
            f"/api/orders/{order['id']}/review",
            json={"rating": bad_rating, "text": "Нормальный текст отзыва"},
            headers=user["headers"],
        )
        assert response.status_code == 422

    short = client.post(
        f"/api/orders/{order['id']}/review",
        json={"rating": 5, "text": "   "},
        headers=user["headers"],
    )
    assert short.status_code == 422

    long = client.post(
        f"/api/orders/{order['id']}/review",
        json={"rating": 5, "text": "а" * 601},
        headers=user["headers"],
    )
    assert long.status_code == 422


def test_review_requires_login(client: TestClient, user, admin_headers, create_order):
    order = create_order(user["headers"])
    deliver(client, order["id"], admin_headers)

    response = client.post(
        f"/api/orders/{order['id']}/review",
        json={"rating": 5, "text": "Без авторизации"},
    )
    assert response.status_code == 401


def test_review_unknown_order(client: TestClient, user):
    response = client.post(
        "/api/orders/GG-000000/review",
        json={"rating": 5, "text": "Несуществующий заказ"},
        headers=user["headers"],
    )
    assert response.status_code == 404


def test_review_appears_on_home_page_feed(
    client: TestClient, user, admin_headers, create_order
):
    """Отзыв покупателя попадает в публичную ленту для главной страницы."""
    before_response = client.get("/api/reviews").json()
    before = before_response["reviews"]

    order = create_order(user["headers"])
    deliver(client, order["id"], admin_headers)
    text = "Отзыв для ленты на главной"
    created = client.post(
        f"/api/orders/{order['id']}/review",
        json={"rating": 4, "text": text},
        headers=user["headers"],
    )
    assert created.status_code == 201, created.text

    # Публичный список доступен без входа в аккаунт
    feed_response = client.get("/api/reviews").json()
    feed = feed_response["reviews"]
    assert feed_response["total"] == before_response["total"] + 1
    entry = next(item for item in feed if item["text"] == text)
    assert entry["author"] == "Test Buyer"
    assert entry["rating"] == 4
    assert entry["games"] == ["Fortnite"]
    # Номер заказа в витрину не уходит
    assert "orderId" not in entry
    # Свежий отзыв идёт первым
    assert feed[0]["id"] == entry["id"]
    assert len(feed) >= len(before)


def test_reviews_feed_sorting(client: TestClient, admin_headers, create_order, user):
    """Сервер сортирует ленту: по новизне, по старине или по оценке."""
    # Готовим несколько отзывов с разными оценками от разных покупателей
    ratings = [3, 5, 4]
    created_ids = []
    for index, rating in enumerate(ratings):
        buyer = client.post(
            "/api/register",
            json={
                "name": f"Sort Buyer {index}",
                "email": f"sort-{index}-{uuid.uuid4().hex[:8]}@example.com",
                "password": "secret123",
            },
        ).json()
        headers = {"Authorization": f"Bearer {buyer['token']}"}
        order = create_order(headers)
        deliver(client, order["id"], admin_headers)
        response = client.post(
            f"/api/orders/{order['id']}/review",
            json={"rating": rating, "text": f"Сортировочный отзыв {index}"},
            headers=headers,
        )
        assert response.status_code == 201, response.text
        created_ids.append(response.json()["review"]["id"])

    newest = client.get("/api/reviews", params={"sort": "new", "limit": 50}).json()
    assert newest["sort"] == "new"
    newest_ids = [entry["id"] for entry in newest["reviews"]]
    # Свежие идут первыми: последний созданный отзыв выше остальных
    assert newest_ids.index(created_ids[2]) < newest_ids.index(created_ids[1])
    assert newest_ids.index(created_ids[1]) < newest_ids.index(created_ids[0])

    oldest = client.get("/api/reviews", params={"sort": "old", "limit": 50}).json()
    assert oldest["sort"] == "old"
    oldest_ids = [entry["id"] for entry in oldest["reviews"]]
    # Старые идут первыми: первый созданный отзыв выше остальных
    assert oldest_ids.index(created_ids[0]) < oldest_ids.index(created_ids[1])
    assert oldest_ids.index(created_ids[1]) < oldest_ids.index(created_ids[2])

    by_rating = client.get("/api/reviews", params={"sort": "rating", "limit": 50}).json()
    assert by_rating["sort"] == "rating"
    by_rating_ids = [entry["id"] for entry in by_rating["reviews"]]
    assert by_rating_ids.index(created_ids[1]) < by_rating_ids.index(created_ids[2])
    assert by_rating_ids.index(created_ids[2]) < by_rating_ids.index(created_ids[0])

    # Неизвестное значение сортировки безопасно превращается в «новые»
    fallback = client.get("/api/reviews", params={"sort": "hacked"}).json()
    assert fallback["sort"] == "new"
