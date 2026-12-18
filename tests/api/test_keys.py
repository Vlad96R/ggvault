"""CD-ключи: автовыдача без оператора и исполнителя, письмо на почту."""
import uuid

from fastapi.testclient import TestClient

from server.database import SessionLocal
from server.models import EmailMessage


def emails_for_order(order: dict) -> list[EmailMessage]:
    """Письма именно по этому заказу: адрес в тестах общий, различаем по теме."""
    with SessionLocal() as db:
        rows = (
            db.query(EmailMessage)
            .filter(EmailMessage.to == order["email"])
            .order_by(EmailMessage.id)
            .all()
        )
    return [row for row in rows if order["id"] in row.subject]


KEY_ITEM = {"gameId": "elden-ring", "productId": "elden-ring-key", "qty": 1}


def test_key_order_is_delivered_automatically(client: TestClient, user, create_order):
    order = create_order(user["headers"], items=[KEY_ITEM])

    # Оператор не нужен: заказ сразу доставлен и никому не назначен
    assert order["status"] == "delivered"
    assert order["assignedTo"] is None
    assert order["assignedName"] is None

    keys = order["items"][0]["keys"]
    assert len(keys) == 1
    # Формат XXXXX-XXXXX-XXXXX-XXXXX, без похожих символов
    assert len(keys[0].split("-")) == 4
    assert all(len(part) == 5 for part in keys[0].split("-"))

    # Ключ ушёл на почту заказа и сохранён в журнале писем
    messages = emails_for_order(order)
    assert len(messages) == 1
    assert messages[0].status == "queued"  # SMTP в тестах не настроен
    assert keys[0] in messages[0].body
    assert order["id"] in messages[0].subject

    actions = [event["action"] for event in order["history"]]
    assert actions == ["created", "keys_issued", "keys_sent"]


def test_key_order_issues_one_key_per_unit(client: TestClient, user, create_order):
    order = create_order(user["headers"], items=[{**KEY_ITEM, "qty": 3}])
    keys = order["items"][0]["keys"]
    assert len(keys) == 3
    assert len(set(keys)) == 3


def test_key_order_is_invisible_to_booster_queue(
    client: TestClient, user, booster_headers, create_order
):
    order = create_order(user["headers"], items=[KEY_ITEM])
    assert order["status"] == "delivered"

    # Исполнитель видит только заказы на прокачку — ключи туда не попадают
    visible = client.get("/api/orders", headers=booster_headers).json()["orders"]
    assert order["id"] not in [entry["id"] for entry in visible]


def test_mixed_order_waits_for_operator_then_sends_keys(
    client: TestClient, user, admin_headers, create_order
):
    order = create_order(
        user["headers"],
        items=[
            KEY_ITEM,
            {"gameId": "fortnite", "productId": "vb-1000", "qty": 1},
        ],
    )
    # В заказе есть валюта — оператор всё ещё нужен, ключей пока нет
    assert order["status"] == "processing"
    assert order["items"][0]["keys"] == []
    assert emails_for_order(order) == []

    delivered = client.patch(
        f"/api/orders/{order['id']}", json={"status": "delivered"}, headers=admin_headers
    )
    assert delivered.status_code == 200, delivered.text
    keys = delivered.json()["order"]["items"][0]["keys"]
    assert len(keys) == 1

    messages = emails_for_order(order)
    assert len(messages) == 1
    assert keys[0] in messages[0].body


def test_currency_order_gets_no_key_email(client: TestClient, user, create_order):
    order = create_order(user["headers"])
    assert order["status"] == "processing"
    assert emails_for_order(order) == []


def test_key_order_email_is_not_sent_twice(
    client: TestClient, user, admin_headers, create_order
):
    order = create_order(user["headers"], items=[KEY_ITEM])
    assert len(emails_for_order(order)) == 1

    # Повторное обновление статуса не дублирует письмо
    client.patch(
        f"/api/orders/{order['id']}", json={"status": "delivered"}, headers=admin_headers
    )
    assert len(emails_for_order(order)) == 1


# ---------- Пул ключей, который загружает исполнитель ----------

POOL_GAME = "cyberpunk-2077"
POOL_ITEM = {"gameId": POOL_GAME, "productId": "cyberpunk-2077-key", "qty": 1}


def unique_code(prefix: str = "POOL") -> str:
    return f"{prefix}-{uuid.uuid4().hex[:8].upper()}"


def test_booster_loads_keys_for_game_and_buyer_gets_them(
    client: TestClient, user, booster_headers, create_order
):
    first = unique_code()
    second = unique_code()
    added = client.post(
        "/api/key-stock",
        json={"gameId": POOL_GAME, "codes": f"{first}\n{second}"},
        headers=booster_headers,
    )
    assert added.status_code == 201, added.text
    assert added.json()["added"] == 2
    assert added.json()["skipped"] == []

    stock = client.get("/api/key-stock", headers=booster_headers).json()
    mine = [entry for entry in stock["keys"] if entry["code"] in (first, second)]
    assert len(mine) == 2
    assert all(entry["status"] == "available" for entry in mine)
    assert all(entry["addedBy"] == "Тимур Гусев" for entry in mine)
    assert any(
        game["gameId"] == POOL_GAME and game["available"] >= 2
        for game in stock["games"]
    )

    # Покупатель оформляет ключ этой игры — получает ключ из пула
    order = create_order(user["headers"], items=[POOL_ITEM])
    assert order["status"] == "delivered"
    issued = order["items"][0]["keys"]
    assert len(issued) == 1
    assert issued[0] == first

    # В пуле ключ помечен выданным и привязан к заказу
    stock = client.get("/api/key-stock", headers=booster_headers).json()
    used = next(entry for entry in stock["keys"] if entry["code"] == first)
    assert used["status"] == "used"
    assert used["orderId"] == order["id"]

    # Второй заказ забирает второй ключ, третий — генерируется автоматически
    second_order = create_order(user["headers"], items=[POOL_ITEM])
    assert second_order["items"][0]["keys"] == [second]
    third_order = create_order(user["headers"], items=[POOL_ITEM])
    generated = third_order["items"][0]["keys"][0]
    assert generated not in (first, second)
    assert len(generated.split("-")) == 4

    # Ключ из пула попал в письмо покупателю
    messages = emails_for_order(order)
    assert len(messages) == 1
    assert first in messages[0].body


def test_pool_keys_are_scoped_to_their_game(
    client: TestClient, user, booster_headers, create_order
):
    other_game_code = unique_code("OTHER")
    added = client.post(
        "/api/key-stock",
        json={"gameId": "the-witcher-3", "codes": other_game_code},
        headers=booster_headers,
    )
    assert added.status_code == 201, added.text

    # Заказ на ключ другой игры не должен забрать ключ Ведьмака
    order = create_order(user["headers"], items=[POOL_ITEM])
    assert other_game_code not in order["items"][0]["keys"]


def test_key_stock_skips_duplicates_and_invalid_codes(
    client: TestClient, booster_headers
):
    code = unique_code("DUP")
    first = client.post(
        "/api/key-stock",
        json={"gameId": "the-witcher-3", "codes": f"{code}, {code}\nxx"},
        headers=booster_headers,
    )
    assert first.status_code == 201, first.text
    assert first.json()["added"] == 1
    assert first.json()["skipped"] == ["xx"]

    again = client.post(
        "/api/key-stock",
        json={"gameId": "the-witcher-3", "codes": code},
        headers=booster_headers,
    )
    assert again.status_code == 201, again.text
    assert again.json()["added"] == 0
    assert again.json()["skipped"] == [code]


def test_key_stock_requires_game_and_codes(client: TestClient, booster_headers):
    missing_game = client.post(
        "/api/key-stock",
        json={"gameId": "no-such-game", "codes": "STEAM-1234-5678"},
        headers=booster_headers,
    )
    assert missing_game.status_code == 404

    empty = client.post(
        "/api/key-stock",
        json={"gameId": POOL_GAME, "codes": " , \n "},
        headers=booster_headers,
    )
    assert empty.status_code == 400


def test_key_stock_roles(client: TestClient, user, operator_headers, admin_headers):
    # Оператору и клиенту пул ключей недоступен
    for headers in (user["headers"], operator_headers):
        assert client.get("/api/key-stock", headers=headers).status_code == 403
        assert (
            client.post(
                "/api/key-stock",
                json={"gameId": POOL_GAME, "codes": unique_code()},
                headers=headers,
            ).status_code
            == 403
        )

    # Администратор тоже может загружать ключи
    code = unique_code("ADMIN")
    added = client.post(
        "/api/key-stock",
        json={"gameId": "the-witcher-3", "codes": code},
        headers=admin_headers,
    )
    assert added.status_code == 201, added.text
    assert added.json()["added"] == 1


def test_key_stock_delete_only_free_keys(
    client: TestClient, user, booster_headers, create_order
):
    free_code = unique_code("FREE")
    added = client.post(
        "/api/key-stock",
        json={"gameId": POOL_GAME, "codes": free_code},
        headers=booster_headers,
    )
    assert added.status_code == 201, added.text
    key_id = added.json()["keys"][0]["id"]

    deleted = client.delete(f"/api/key-stock/{key_id}", headers=booster_headers)
    assert deleted.status_code == 200, deleted.text

    used_code = unique_code("USED")
    added = client.post(
        "/api/key-stock",
        json={"gameId": POOL_GAME, "codes": used_code},
        headers=booster_headers,
    )
    key_id = added.json()["keys"][0]["id"]
    order = create_order(user["headers"], items=[POOL_ITEM])
    assert used_code in order["items"][0]["keys"]

    blocked = client.delete(f"/api/key-stock/{key_id}", headers=booster_headers)
    assert blocked.status_code == 409
