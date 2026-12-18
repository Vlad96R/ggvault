"""Заказы, промокоды, права доступа и возвраты."""
from fastapi.testclient import TestClient


def test_order_with_promo_discount(client: TestClient, user, create_order):
    order = create_order(user["headers"], promo="GG10")

    assert order["status"] == "processing"
    assert order["promo"] == "GG10"
    assert order["subtotal"] == 749
    assert order["discount"] == 75  # 10% от 749, округление вверх
    assert order["total"] == 674
    assert order["items"][0]["price"] == 749
    assert order["nickname"] == "PlayerOne#EU"
    # лояльность: первая покупка => 1% от total
    assert order["loyaltyPercent"] == 1
    assert order["loyaltyEarned"] == 6  # floor(674 * 1%)

    me = client.get("/api/me", headers=user["headers"]).json()["user"]
    assert me["loyaltyPoints"] == 6


def test_loyalty_percent_grows_with_orders(client: TestClient, user, create_order):
    # Процент растёт с числом прошлых покупок: 0 -> 1%, 2 -> 2%
    first = create_order(user["headers"], email="first@example.com")
    second = create_order(user["headers"], email="second@example.com")
    third = create_order(user["headers"], email="third@example.com")
    assert first["loyaltyPercent"] == 1
    assert second["loyaltyPercent"] == 1  # 1 прошлый заказ
    assert third["loyaltyPercent"] == 2   # 2 прошлых заказа
    me = client.get("/api/me", headers=user["headers"]).json()["user"]
    assert me["loyaltyPoints"] == (
        first["loyaltyEarned"] + second["loyaltyEarned"] + third["loyaltyEarned"]
    )


def test_order_with_activation_key(client: TestClient, user, create_order):
    order = create_order(
        user["headers"],
        items=[{"gameId": "elden-ring", "productId": "elden-ring-key", "qty": 1}],
    )

    assert order["total"] == 3999
    assert order["items"][0]["type"] == "key"
    assert order["items"][0]["label"] == "Ключ активации"
    assert order["items"][0]["currency"] == "Ключ активации"


def test_order_rejects_unknown_product(client: TestClient, user):
    response = client.post(
        "/api/orders",
        json={
            "nickname": "PlayerOne#EU",
            "email": "buyer@example.com",
            "items": [{"gameId": "fortnite", "productId": "missing", "qty": 1}],
        },
        headers=user["headers"],
    )
    assert response.status_code == 400
    assert response.json()["detail"]["field"] == "items"


def test_order_rejects_unknown_promo(client: TestClient, user):
    response = client.post(
        "/api/orders",
        json={
            "nickname": "PlayerOne#EU",
            "email": "buyer@example.com",
            "promo": "NOPE",
            "items": [{"gameId": "fortnite", "productId": "vb-1000", "qty": 1}],
        },
        headers=user["headers"],
    )
    assert response.status_code == 400
    assert response.json()["detail"]["field"] == "promo"


def test_order_enforces_promo_min_total(client: TestClient, user):
    response = client.post(
        "/api/orders",
        json={
            "nickname": "PlayerOne#EU",
            "email": "buyer@example.com",
            "promo": "VAULT20",  # действует от 3 000 ₽
            "items": [{"gameId": "fortnite", "productId": "vb-1000", "qty": 1}],
        },
        headers=user["headers"],
    )
    assert response.status_code == 400
    assert "3" in response.json()["detail"]["message"]


def test_order_is_visible_only_to_owner_and_staff(
    client: TestClient, user, admin_headers, create_order
):
    order = create_order(user["headers"])

    own = client.get("/api/orders", headers=user["headers"])
    assert own.status_code == 200
    assert [item["id"] for item in own.json()["orders"]] == [order["id"]]

    other_email = f"other-{order['id']}@example.com"
    other = client.post(
        "/api/register",
        json={"name": "Other", "email": other_email, "password": "secret123"},
    ).json()
    other_headers = {"Authorization": f"Bearer {other['token']}"}

    assert client.get(f"/api/orders/{order['id']}", headers=other_headers).status_code == 403
    assert client.get(f"/api/orders/{order['id']}", headers=admin_headers).status_code == 200
    assert client.get("/api/orders", headers=other_headers).json()["orders"] == []


def test_client_cannot_change_order_status(client: TestClient, user, create_order):
    order = create_order(user["headers"])
    response = client.patch(
        f"/api/orders/{order['id']}", json={"status": "delivered"}, headers=user["headers"]
    )
    assert response.status_code == 403


def test_staff_moves_order_through_statuses(client: TestClient, user, admin_headers, create_order):
    order = create_order(user["headers"])

    working = client.patch(
        f"/api/orders/{order['id']}", json={"status": "working"}, headers=admin_headers
    )
    assert working.status_code == 200
    assert working.json()["order"]["status"] == "working"

    delivered = client.patch(
        f"/api/orders/{order['id']}", json={"status": "delivered"}, headers=admin_headers
    )
    assert delivered.status_code == 200
    assert delivered.json()["order"]["status"] == "delivered"


def test_return_flow(client: TestClient, user, admin_headers, create_order):
    order = create_order(user["headers"])
    code = order["id"]

    # Возврат возможен только после доставки.
    early = client.post(
        f"/api/orders/{code}/return", json={"reasonId": "not-credited"}, headers=user["headers"]
    )
    assert early.status_code == 400

    client.patch(f"/api/orders/{code}", json={"status": "delivered"}, headers=admin_headers)

    requested = client.post(
        f"/api/orders/{code}/return",
        json={"reasonId": "not-credited", "comment": "Валюта не пришла"},
        headers=user["headers"],
    )
    assert requested.status_code == 200
    returned = requested.json()["order"]
    assert returned["status"] == "return_requested"
    assert returned["returnReasonId"] == "not-credited"

    duplicate = client.post(
        f"/api/orders/{code}/return", json={"reasonId": "not-credited"}, headers=user["headers"]
    )
    assert duplicate.status_code == 409

    approved = client.patch(
        f"/api/orders/{code}", json={"status": "returned"}, headers=admin_headers
    )
    assert approved.status_code == 200
    assert approved.json()["order"]["status"] == "returned"

    again = client.post(
        f"/api/orders/{code}/return", json={"reasonId": "not-credited"}, headers=user["headers"]
    )
    assert again.status_code == 409


def test_return_requires_comment_for_other_reason(
    client: TestClient, user, admin_headers, create_order
):
    order = create_order(user["headers"])
    client.patch(f"/api/orders/{order['id']}", json={"status": "delivered"}, headers=admin_headers)

    response = client.post(
        f"/api/orders/{order['id']}/return",
        json={"reasonId": "other", "comment": "мало"},
        headers=user["headers"],
    )
    assert response.status_code == 400
    assert response.json()["detail"]["field"] == "comment"


def test_only_owner_can_request_return(client: TestClient, user, admin_headers, create_order):
    order = create_order(user["headers"])
    client.patch(f"/api/orders/{order['id']}", json={"status": "delivered"}, headers=admin_headers)

    other = client.post(
        "/api/register",
        json={"name": "Other", "email": f"return-{order['id']}@example.com", "password": "secret123"},
    ).json()
    response = client.post(
        f"/api/orders/{order['id']}/return",
        json={"reasonId": "not-credited"},
        headers={"Authorization": f"Bearer {other['token']}"},
    )
    assert response.status_code == 403
