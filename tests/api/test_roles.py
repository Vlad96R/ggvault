"""Проверка возможностей всех ролей: user, operator, booster, admin.

Тесты описывают матрицу прав из README и центра заказов: оператор работает
только со своими заказами, назначение сотрудников и восстановление финальных
заказов доступно администратору.
"""
import base64
import uuid

from fastapi.testclient import TestClient

BOOST_ITEM = {"gameId": "fortnite", "productId": "fortnite-boost", "qty": 1}
SHOT = "data:image/png;base64," + base64.b64encode(b"role-capability-test").decode()


def unique(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex[:10]}"


def staff_member(client: TestClient, headers: dict, role: str) -> dict:
    staff = client.get("/api/staff", headers=headers).json()["staff"]
    return next(member for member in staff if member["role"] == role)


def other_staff_member(
    client: TestClient, headers: dict, role: str, exclude_id: str
) -> dict:
    staff = client.get("/api/staff", headers=headers).json()["staff"]
    return next(
        member
        for member in staff
        if member["role"] == role and member["id"] != exclude_id
    )


def staff_payload(role: str, email: str) -> dict:
    return {
        "name": f"Role {role}",
        "email": email,
        "password": "secret123",
        "role": role,
        "title": f"Тест · {role}",
    }


# ---------- Обычный пользователь ----------


def test_regular_user_catalog_and_profile(client: TestClient, user):
    assert client.get("/api/catalog").status_code == 200
    me = client.get("/api/me", headers=user["headers"])
    assert me.status_code == 200
    assert me.json()["user"]["role"] == "user"


def test_regular_user_is_denied_staff_and_admin_areas(client: TestClient, user):
    headers = user["headers"]
    suffix = uuid.uuid4().hex[:8]
    admin_posts = [
        ("/api/staff", staff_payload("operator", f"denied-{suffix}@example.com")),
        (
            "/api/games",
            {
                "title": f"Denied {suffix}",
                "currency": "Ключ",
                "category": "Test",
                "products": [{"type": "key", "label": "Ключ", "price": 100}],
            },
        ),
        (
            "/api/games/fortnite/products",
            {"type": "skin", "label": f"Denied skin {suffix}", "price": 100},
        ),
        (
            "/api/promos",
            {"code": f"D{suffix.upper()}", "discount": 0.1},
        ),
        (
            "/api/ai/connections",
            {
                "apiKey": "sk-denied-1234",
                "baseUrl": "https://example.test/v1",
                "modelId": f"denied-{suffix}",
            },
        ),
    ]
    for path, payload in admin_posts:
        response = client.post(path, json=payload, headers=headers)
        assert response.status_code == 403, (path, response.text)

    assert client.get("/api/staff", headers=headers).status_code == 403
    assert client.get("/api/ai/connections", headers=headers).status_code == 403
    assert client.get("/api/chat/requests", headers=headers).status_code == 403
    assert client.delete("/api/promos/GG10", headers=headers).status_code == 403
    assert (
        client.patch(
            "/api/chat/requests/CH-000000",
            json={"reply": "нельзя", "status": "answered"},
            headers=headers,
        ).status_code
        == 403
    )


def test_regular_user_sees_only_own_orders(client: TestClient, user, create_order):
    order = create_order(user["headers"])

    own = client.get("/api/orders", headers=user["headers"])
    assert [item["id"] for item in own.json()["orders"]] == [order["id"]]
    assert client.get(f"/api/orders/{order['id']}", headers=user["headers"]).status_code == 200

    other_email = unique("other") + "@example.com"
    other = client.post(
        "/api/register",
        json={"name": "Other", "email": other_email, "password": "secret123"},
    ).json()
    other_headers = {"Authorization": f"Bearer {other['token']}"}

    assert client.get("/api/orders", headers=other_headers).json()["orders"] == []
    assert (
        client.get(f"/api/orders/{order['id']}", headers=other_headers).status_code == 403
    )


def test_regular_user_cannot_change_order_status(client: TestClient, user, create_order):
    order = create_order(user["headers"])
    response = client.patch(
        f"/api/orders/{order['id']}",
        json={"status": "delivered"},
        headers=user["headers"],
    )
    assert response.status_code == 403


def test_regular_user_return_flow(
    client: TestClient, user, admin_headers, operator_headers, create_order
):
    order = create_order(user["headers"])
    code = order["id"]

    early = client.post(
        f"/api/orders/{code}/return",
        json={"reasonId": "not-credited"},
        headers=user["headers"],
    )
    assert early.status_code == 400

    client.patch(f"/api/orders/{code}", json={"status": "delivered"}, headers=admin_headers)

    other_email = unique("return") + "@example.com"
    other = client.post(
        "/api/register",
        json={"name": "Other", "email": other_email, "password": "secret123"},
    ).json()
    other_headers = {"Authorization": f"Bearer {other['token']}"}
    assert (
        client.post(
            f"/api/orders/{code}/return",
            json={"reasonId": "not-credited"},
            headers=other_headers,
        ).status_code
        == 403
    )

    requested = client.post(
        f"/api/orders/{code}/return",
        json={"reasonId": "not-credited", "comment": "Валюта не пришла"},
        headers=user["headers"],
    )
    assert requested.status_code == 200
    assert requested.json()["order"]["status"] == "return_requested"

    duplicate = client.post(
        f"/api/orders/{code}/return",
        json={"reasonId": "not-credited"},
        headers=user["headers"],
    )
    assert duplicate.status_code == 409

    approved = client.patch(
        f"/api/orders/{code}", json={"status": "returned"}, headers=operator_headers
    )
    assert approved.status_code == 200
    assert approved.json()["order"]["status"] == "returned"
    assert client.get(f"/api/orders/{code}", headers=user["headers"]).json()["order"][
        "status"
    ] == "returned"


def test_regular_user_payment_methods_are_private(client: TestClient, user):
    card = {
        "type": "card",
        "cardNumber": "4242 4242 4242 4242",
        "expiry": "12/30",
        "holder": "PLAYER ONE",
    }
    created = client.post("/api/payment-methods", json=card, headers=user["headers"])
    assert created.status_code == 201, created.text
    method = created.json()["method"]
    assert method["last4"] == "4242"
    assert "4242 4242 4242 4242" not in str(method)

    other_email = unique("pay") + "@example.com"
    other = client.post(
        "/api/register",
        json={"name": "Other", "email": other_email, "password": "secret123"},
    ).json()
    other_headers = {"Authorization": f"Bearer {other['token']}"}

    assert client.get("/api/payment-methods", headers=other_headers).json()["methods"] == []
    assert (
        client.delete(
            f"/api/payment-methods/{method['id']}", headers=other_headers
        ).status_code
        == 404
    )


def test_regular_user_chat_and_ai_fallback(client: TestClient, user):
    # Активной нейросети нет: чат должен предложить оператора.
    no_ai = client.post(
        "/api/chat/ask",
        json={"text": "Как оплатить заказ?"},
        headers=user["headers"],
    )
    assert no_ai.status_code == 503

    created = client.post(
        "/api/chat/requests",
        json={"text": "У меня не пришла валюта", "orderCode": "GG-123456"},
        headers=user["headers"],
    )
    assert created.status_code == 201, created.text
    chat_id = created.json()["request"]["id"]

    mine = client.get("/api/chat/mine", headers=user["headers"]).json()["requests"]
    assert [entry["id"] for entry in mine] == [chat_id]

    assert client.get("/api/chat/requests", headers=user["headers"]).status_code == 403
    assert (
        client.patch(
            f"/api/chat/requests/{chat_id}",
            json={"reply": "нельзя", "status": "answered"},
            headers=user["headers"],
        ).status_code
        == 403
    )


def test_repeated_operator_request_reuses_open_chat(
    client: TestClient, user, operator_headers
):
    # Первая просьба создаёт обращение, повторная — обновляет его же,
    # чтобы в очереди оператора не появлялись одинаковые карточки
    first = client.post(
        "/api/chat/requests",
        json={"text": "Нужен оператор"},
        headers=user["headers"],
    )
    assert first.status_code == 201, first.text
    chat_id = first.json()["request"]["id"]

    second = client.post(
        "/api/chat/requests",
        json={"text": "Оператор, помогите с заказом"},
        headers=user["headers"],
    )
    assert second.status_code == 200, second.text
    assert second.json()["request"]["id"] == chat_id
    assert second.json()["request"]["text"] == "Оператор, помогите с заказом"

    queue = client.get("/api/chat/requests", headers=operator_headers).json()["requests"]
    assert [entry["id"] for entry in queue].count(chat_id) == 1

    # После ответа оператора новая просьба — это уже новое обращение
    assert (
        client.patch(
            f"/api/chat/requests/{chat_id}",
            json={"reply": "Готово", "status": "answered"},
            headers=operator_headers,
        ).status_code
        == 200
    )
    third = client.post(
        "/api/chat/requests",
        json={"text": "Нужен оператор ещё раз"},
        headers=user["headers"],
    )
    assert third.status_code == 201, third.text
    assert third.json()["request"]["id"] != chat_id


def test_guest_operator_requests_do_not_duplicate(client: TestClient):
    guest_id = f"guest-{uuid.uuid4().hex[:12]}"
    first = client.post(
        "/api/chat/requests",
        json={"text": "Позовите оператора", "guestId": guest_id},
    )
    assert first.status_code == 201, first.text

    second = client.post(
        "/api/chat/requests",
        json={"text": "Позовите оператора", "guestId": guest_id},
    )
    assert second.status_code == 200, second.text
    assert second.json()["request"]["id"] == first.json()["request"]["id"]
    assert second.json()["request"]["text"] == "Позовите оператора"


# ---------- Оператор ----------


def test_operator_sees_all_orders_and_staff(client: TestClient, user, operator_headers, create_order):
    order = create_order(user["headers"])
    orders = client.get("/api/orders", headers=operator_headers)
    assert orders.status_code == 200
    assert order["id"] in [item["id"] for item in orders.json()["orders"]]
    assert client.get(f"/api/orders/{order['id']}", headers=operator_headers).status_code == 200
    assert client.get("/api/staff", headers=operator_headers).status_code == 200


def test_operator_takes_and_completes_order(client: TestClient, user, operator_headers, create_order):
    order = create_order(user["headers"])
    operator = client.get("/api/me", headers=operator_headers).json()["user"]

    taken = client.patch(
        f"/api/orders/{order['id']}",
        json={"assignedTo": int(operator["id"])},
        headers=operator_headers,
    )
    assert taken.status_code == 200, taken.text
    assert taken.json()["order"]["assignedName"] == operator["name"]

    working = client.patch(
        f"/api/orders/{order['id']}", json={"status": "working"}, headers=operator_headers
    )
    assert working.status_code == 200
    assert working.json()["order"]["status"] == "working"

    delivered = client.patch(
        f"/api/orders/{order['id']}", json={"status": "delivered"}, headers=operator_headers
    )
    assert delivered.status_code == 200
    assert delivered.json()["order"]["status"] == "delivered"


def test_operator_cancels_own_order(client: TestClient, user, operator_headers, create_order):
    order = create_order(user["headers"])
    operator = client.get("/api/me", headers=operator_headers).json()["user"]
    client.patch(
        f"/api/orders/{order['id']}",
        json={"assignedTo": int(operator["id"])},
        headers=operator_headers,
    )

    cancelled = client.patch(
        f"/api/orders/{order['id']}", json={"status": "cancelled"}, headers=operator_headers
    )
    assert cancelled.status_code == 200
    assert cancelled.json()["order"]["status"] == "cancelled"


def test_operator_processes_returns(
    client: TestClient, user, admin_headers, operator_headers, create_order
):
    approved_order = create_order(user["headers"])
    client.patch(
        f"/api/orders/{approved_order['id']}",
        json={"status": "delivered"},
        headers=admin_headers,
    )
    client.post(
        f"/api/orders/{approved_order['id']}/return",
        json={"reasonId": "not-credited"},
        headers=user["headers"],
    )
    approved = client.patch(
        f"/api/orders/{approved_order['id']}",
        json={"status": "returned"},
        headers=operator_headers,
    )
    assert approved.status_code == 200
    assert approved.json()["order"]["status"] == "returned"

    rejected_order = create_order(user["headers"])
    client.patch(
        f"/api/orders/{rejected_order['id']}",
        json={"status": "delivered"},
        headers=admin_headers,
    )
    client.post(
        f"/api/orders/{rejected_order['id']}/return",
        json={"reasonId": "wrong-account"},
        headers=user["headers"],
    )
    rejected = client.patch(
        f"/api/orders/{rejected_order['id']}",
        json={
            "status": "delivered",
            "rejectReasonId": "already-credited",
            "rejectComment": "Валюта уже была начислена",
        },
        headers=operator_headers,
    )
    assert rejected.status_code == 200, rejected.text
    assert rejected.json()["order"]["status"] == "delivered"
    assert rejected.json()["order"]["returnRejectReasonId"] == "already-credited"

    invalid_order = create_order(user["headers"])
    client.patch(
        f"/api/orders/{invalid_order['id']}",
        json={"status": "delivered"},
        headers=admin_headers,
    )
    client.post(
        f"/api/orders/{invalid_order['id']}/return",
        json={"reasonId": "not-credited"},
        headers=user["headers"],
    )
    invalid = client.patch(
        f"/api/orders/{invalid_order['id']}",
        json={"status": "delivered", "rejectReasonId": "does-not-exist"},
        headers=operator_headers,
    )
    assert invalid.status_code == 400
    assert invalid.json()["detail"]["field"] == "rejectReason"


def test_operator_answers_chat(client: TestClient, user, operator_headers):
    created = client.post(
        "/api/chat/requests",
        json={"text": "Помогите с заказом", "orderCode": "GG-654321"},
        headers=user["headers"],
    )
    chat_id = created.json()["request"]["id"]

    queue = client.get("/api/chat/requests", headers=operator_headers)
    assert queue.status_code == 200
    assert chat_id in [entry["id"] for entry in queue.json()["requests"]]

    replied = client.patch(
        f"/api/chat/requests/{chat_id}",
        json={"reply": "Проверяю ваш заказ", "status": "answered"},
        headers=operator_headers,
    )
    assert replied.status_code == 200, replied.text
    assert replied.json()["request"]["status"] == "answered"

    mine = client.get("/api/chat/mine", headers=user["headers"]).json()["requests"]
    entry = next(item for item in mine if item["id"] == chat_id)
    assert entry["reply"] == "Проверяю ваш заказ"
    assert entry["status"] == "answered"


def test_operator_cannot_manage_admin_sections(client: TestClient, operator_headers):
    suffix = uuid.uuid4().hex[:8]
    forbidden_posts = [
        ("/api/staff", staff_payload("booster", f"op-denied-{suffix}@example.com")),
        (
            "/api/games",
            {
                "title": f"Op Denied {suffix}",
                "currency": "Ключ",
                "category": "Test",
                "products": [{"type": "key", "label": "Ключ", "price": 100}],
            },
        ),
        (
            "/api/games/fortnite/products",
            {"type": "skin", "label": f"Op denied {suffix}", "price": 100},
        ),
        ("/api/promos", {"code": f"O{suffix.upper()}", "discount": 0.1}),
        (
            "/api/ai/connections",
            {
                "apiKey": "sk-op-denied-1234",
                "baseUrl": "https://example.test/v1",
                "modelId": f"op-denied-{suffix}",
            },
        ),
    ]
    for path, payload in forbidden_posts:
        assert (
            client.post(path, json=payload, headers=operator_headers).status_code == 403
        ), path
    assert client.delete("/api/promos/GG10", headers=operator_headers).status_code == 403
    assert client.get("/api/ai/connections", headers=operator_headers).status_code == 403


def test_operator_cannot_restore_cancelled_order(
    client: TestClient, user, admin_headers, operator_headers, create_order
):
    order = create_order(user["headers"])
    client.patch(
        f"/api/orders/{order['id']}", json={"status": "cancelled"}, headers=admin_headers
    )
    response = client.patch(
        f"/api/orders/{order['id']}", json={"status": "processing"}, headers=operator_headers
    )
    assert response.status_code == 403


def test_operator_cannot_cancel_unassigned_order(
    client: TestClient, user, operator_headers, create_order
):
    order = create_order(user["headers"])
    response = client.patch(
        f"/api/orders/{order['id']}", json={"status": "cancelled"}, headers=operator_headers
    )
    assert response.status_code == 403


def test_operator_cannot_deliver_order_assigned_to_another(
    client: TestClient, user, admin_headers, operator_headers, create_order
):
    order = create_order(user["headers"])
    me = client.get("/api/me", headers=operator_headers).json()["user"]
    colleague = other_staff_member(client, admin_headers, "operator", me["id"])
    client.patch(
        f"/api/orders/{order['id']}",
        json={"assignedTo": int(colleague["id"]), "status": "working"},
        headers=admin_headers,
    )

    response = client.patch(
        f"/api/orders/{order['id']}", json={"status": "delivered"}, headers=operator_headers
    )
    assert response.status_code == 403


def test_operator_cannot_reassign_or_unassign_staff(
    client: TestClient, user, admin_headers, operator_headers, create_order
):
    order = create_order(user["headers"])
    admin = staff_member(client, admin_headers, "admin")

    assigned = client.patch(
        f"/api/orders/{order['id']}",
        json={"assignedTo": int(admin["id"])},
        headers=operator_headers,
    )
    assert assigned.status_code == 403

    unassigned = client.patch(
        f"/api/orders/{order['id']}", json={"assignedTo": None}, headers=operator_headers
    )
    assert unassigned.status_code == 403


# ---------- Исполнитель ----------


def test_booster_sees_only_boost_orders(
    client: TestClient, user, booster_headers, create_order
):
    regular = create_order(user["headers"])
    boost = create_order(user["headers"], items=[dict(BOOST_ITEM)])

    orders = client.get("/api/orders", headers=booster_headers).json()["orders"]
    ids = [item["id"] for item in orders]
    assert boost["id"] in ids
    assert regular["id"] not in ids

    assert client.get(f"/api/orders/{boost['id']}", headers=booster_headers).status_code == 200
    assert (
        client.get(f"/api/orders/{regular['id']}", headers=booster_headers).status_code == 403
    )


def test_booster_takes_and_delivers_with_screenshots(
    client: TestClient, user, booster_headers, create_order
):
    order = create_order(user["headers"], items=[dict(BOOST_ITEM)])
    booster = client.get("/api/me", headers=booster_headers).json()["user"]

    taken = client.patch(
        f"/api/orders/{order['id']}",
        json={"assignedTo": int(booster["id"])},
        headers=booster_headers,
    )
    assert taken.status_code == 200, taken.text

    working = client.patch(
        f"/api/orders/{order['id']}", json={"status": "working"}, headers=booster_headers
    )
    assert working.status_code == 200

    without_proof = client.patch(
        f"/api/orders/{order['id']}", json={"status": "delivered"}, headers=booster_headers
    )
    assert without_proof.status_code == 400
    assert without_proof.json()["detail"]["field"] == "screenshots"

    delivered = client.patch(
        f"/api/orders/{order['id']}",
        json={"status": "delivered", "screenshots": [SHOT]},
        headers=booster_headers,
    )
    assert delivered.status_code == 200, delivered.text
    assert delivered.json()["order"]["status"] == "delivered"
    assert delivered.json()["order"]["deliveryScreenshots"] == [SHOT]


def test_booster_cannot_take_assigned_order_or_reassign(
    client: TestClient, user, admin_headers, booster_headers, create_order
):
    order = create_order(user["headers"], items=[dict(BOOST_ITEM)])
    operator = staff_member(client, admin_headers, "operator")
    client.patch(
        f"/api/orders/{order['id']}",
        json={"assignedTo": int(operator["id"])},
        headers=admin_headers,
    )
    booster = client.get("/api/me", headers=booster_headers).json()["user"]

    take_assigned = client.patch(
        f"/api/orders/{order['id']}",
        json={"assignedTo": int(booster["id"])},
        headers=booster_headers,
    )
    assert take_assigned.status_code == 403

    own_order = create_order(user["headers"], items=[dict(BOOST_ITEM)])
    client.patch(
        f"/api/orders/{own_order['id']}",
        json={"assignedTo": int(booster["id"])},
        headers=booster_headers,
    )
    unassign = client.patch(
        f"/api/orders/{own_order['id']}", json={"assignedTo": None}, headers=booster_headers
    )
    assert unassign.status_code == 403

    reassign = client.patch(
        f"/api/orders/{own_order['id']}",
        json={"assignedTo": int(operator["id"])},
        headers=booster_headers,
    )
    assert reassign.status_code == 403


def test_booster_cannot_cancel_or_handle_returns(
    client: TestClient, user, booster_headers, create_order
):
    order = create_order(user["headers"], items=[dict(BOOST_ITEM)])
    booster = client.get("/api/me", headers=booster_headers).json()["user"]
    client.patch(
        f"/api/orders/{order['id']}",
        json={"assignedTo": int(booster["id"])},
        headers=booster_headers,
    )

    cancelled = client.patch(
        f"/api/orders/{order['id']}", json={"status": "cancelled"}, headers=booster_headers
    )
    assert cancelled.status_code == 403

    client.patch(
        f"/api/orders/{order['id']}", json={"status": "working"}, headers=booster_headers
    )
    client.patch(
        f"/api/orders/{order['id']}",
        json={"status": "delivered", "screenshots": [SHOT]},
        headers=booster_headers,
    )
    client.post(
        f"/api/orders/{order['id']}/return",
        json={"reasonId": "not-credited"},
        headers=user["headers"],
    )

    approve = client.patch(
        f"/api/orders/{order['id']}", json={"status": "returned"}, headers=booster_headers
    )
    assert approve.status_code == 403

    reject = client.patch(
        f"/api/orders/{order['id']}",
        json={"status": "delivered", "rejectReasonId": "already-credited"},
        headers=booster_headers,
    )
    assert reject.status_code == 403


def test_booster_chat_read_only_and_no_admin_actions(
    client: TestClient, user, booster_headers
):
    created = client.post(
        "/api/chat/requests",
        json={"text": "Вопрос для смены исполнителей"},
        headers=user["headers"],
    )
    chat_id = created.json()["request"]["id"]

    assert client.get("/api/chat/requests", headers=booster_headers).status_code == 200
    assert (
        client.patch(
            f"/api/chat/requests/{chat_id}",
            json={"reply": "нельзя", "status": "answered"},
            headers=booster_headers,
        ).status_code
        == 403
    )
    assert client.get("/api/staff", headers=booster_headers).status_code == 200
    assert client.get("/api/ai/connections", headers=booster_headers).status_code == 403

    suffix = uuid.uuid4().hex[:8]
    forbidden_posts = [
        ("/api/staff", staff_payload("operator", f"boost-denied-{suffix}@example.com")),
        (
            "/api/games",
            {
                "title": f"Boost Denied {suffix}",
                "currency": "Ключ",
                "category": "Test",
                "products": [{"type": "key", "label": "Ключ", "price": 100}],
            },
        ),
        (
            "/api/games/fortnite/products",
            {"type": "skin", "label": f"Boost denied {suffix}", "price": 100},
        ),
        ("/api/promos", {"code": f"B{suffix.upper()}", "discount": 0.1}),
        (
            "/api/ai/connections",
            {
                "apiKey": "sk-boost-denied-1234",
                "baseUrl": "https://example.test/v1",
                "modelId": f"boost-denied-{suffix}",
            },
        ),
    ]
    for path, payload in forbidden_posts:
        assert (
            client.post(path, json=payload, headers=booster_headers).status_code == 403
        ), path
    assert client.delete("/api/promos/GG10", headers=booster_headers).status_code == 403


# ---------- Администратор ----------


def test_admin_assigns_reassigns_and_unassigns_staff(
    client: TestClient, user, admin_headers, create_order
):
    order = create_order(user["headers"])
    operator = staff_member(client, admin_headers, "operator")
    booster = staff_member(client, admin_headers, "booster")

    first = client.patch(
        f"/api/orders/{order['id']}",
        json={"assignedTo": int(operator["id"])},
        headers=admin_headers,
    )
    assert first.status_code == 200
    assert first.json()["order"]["assignedName"] == operator["name"]

    unassigned = client.patch(
        f"/api/orders/{order['id']}", json={"assignedTo": None}, headers=admin_headers
    )
    assert unassigned.status_code == 200
    assert unassigned.json()["order"]["assignedTo"] is None

    boost = create_order(user["headers"], items=[dict(BOOST_ITEM)])
    assigned_boost = client.patch(
        f"/api/orders/{boost['id']}",
        json={"assignedTo": int(booster["id"])},
        headers=admin_headers,
    )
    assert assigned_boost.status_code == 200
    assert assigned_boost.json()["order"]["assignedName"] == booster["name"]

    booster_on_regular = client.patch(
        f"/api/orders/{order['id']}",
        json={"assignedTo": int(booster["id"])},
        headers=admin_headers,
    )
    assert booster_on_regular.status_code == 400
    assert "прокачку" in booster_on_regular.json()["detail"]["message"]


def test_admin_restores_final_order(
    client: TestClient, user, admin_headers, create_order
):
    order = create_order(user["headers"])
    client.patch(
        f"/api/orders/{order['id']}", json={"status": "cancelled"}, headers=admin_headers
    )
    restored = client.patch(
        f"/api/orders/{order['id']}", json={"status": "processing"}, headers=admin_headers
    )
    assert restored.status_code == 200
    assert restored.json()["order"]["status"] == "processing"

    returned_order = create_order(user["headers"])
    client.patch(
        f"/api/orders/{returned_order['id']}",
        json={"status": "delivered"},
        headers=admin_headers,
    )
    client.post(
        f"/api/orders/{returned_order['id']}/return",
        json={"reasonId": "not-credited"},
        headers=user["headers"],
    )
    client.patch(
        f"/api/orders/{returned_order['id']}",
        json={"status": "returned"},
        headers=admin_headers,
    )
    restored_returned = client.patch(
        f"/api/orders/{returned_order['id']}",
        json={"status": "processing"},
        headers=admin_headers,
    )
    assert restored_returned.status_code == 200
    assert restored_returned.json()["order"]["status"] == "processing"


def test_admin_creates_staff_with_each_role(
    client: TestClient, admin_headers, unique_email
):
    for role in ("operator", "booster", "admin"):
        email = unique_email(f"role-{role}")
        created = client.post(
            "/api/staff",
            json=staff_payload(role, email),
            headers=admin_headers,
        )
        assert created.status_code == 201, created.text
        assert created.json()["staff"]["role"] == role

        login = client.post(
            "/api/login", json={"email": email, "password": "secret123"}
        )
        assert login.status_code == 200
        assert login.json()["user"]["role"] == role


def test_admin_manages_catalog(client: TestClient, admin_headers):
    suffix = uuid.uuid4().hex[:8]
    game_payload = {
        "title": f"Role Test {suffix}",
        "emoji": "🎮",
        "currency": "Ключ активации",
        "category": "Test",
        "platform": "PC",
        "delivery": "1–3 мин",
        "description": "Игра, созданная в тесте ролей",
        "features": ["Тестовая особенность"],
        "accentA": "#8b5cf6",
        "accentB": "#22d3ee",
        "products": [{"type": "key", "label": "Ключ активации", "price": 199}],
    }
    created = client.post("/api/games", json=game_payload, headers=admin_headers)
    assert created.status_code == 201, created.text
    game_id = created.json()["game"]["id"]

    catalog = client.get("/api/catalog").json()["games"]
    game = next(item for item in catalog if item["id"] == game_id)
    assert game["title"] == game_payload["title"]
    assert len(game["products"]) == 1

    product = client.post(
        f"/api/games/{game_id}/products",
        json={"type": "skin", "label": f"Скин {suffix}", "price": 299},
        headers=admin_headers,
    )
    assert product.status_code == 201, product.text

    catalog = client.get("/api/catalog").json()["games"]
    game = next(item for item in catalog if item["id"] == game_id)
    assert {item["type"] for item in game["products"]} == {"key", "skin"}


def test_admin_manages_promos(client: TestClient, admin_headers, tmp_path, monkeypatch):
    # Промокоды хранятся в shared/catalog.json: подменяем путь на копию,
    # чтобы тест не менял рабочий файл проекта.
    from server import catalog

    original_path = catalog.CATALOG_PATH
    test_path = tmp_path / "catalog.json"
    test_path.write_bytes(original_path.read_bytes())
    monkeypatch.setattr(catalog, "CATALOG_PATH", test_path)
    catalog._load()

    code = f"T{uuid.uuid4().hex[:8].upper()}"
    try:
        created = client.post(
            "/api/promos",
            json={
                "code": code,
                "discount": 0.15,
                "minTotal": 1000,
                "label": "Тестовый промокод",
                "expiresAt": "2030-12-31",
            },
            headers=admin_headers,
        )
        assert created.status_code == 201, created.text
        assert created.json()["code"] == code

        promos = client.get("/api/promos").json()["promos"]
        assert code in promos
        assert promos[code]["discount"] == 0.15

        duplicate = client.post(
            "/api/promos",
            json={"code": code, "discount": 0.1},
            headers=admin_headers,
        )
        assert duplicate.status_code == 409

        deleted = client.delete(f"/api/promos/{code}", headers=admin_headers)
        assert deleted.status_code == 200
        assert code not in client.get("/api/promos").json()["promos"]

        missing = client.delete(f"/api/promos/{code}", headers=admin_headers)
        assert missing.status_code == 404
    finally:
        monkeypatch.setattr(catalog, "CATALOG_PATH", original_path)
        catalog._load()


def test_admin_manages_ai_connections(client: TestClient, admin_headers):
    suffix = uuid.uuid4().hex[:8]
    api_key = f"sk-role-test-secret-{suffix}"
    created = client.post(
        "/api/ai/connections",
        json={
            "name": "Role Test AI",
            "apiKey": api_key,
            "baseUrl": "https://ai.example.test/v1",
            "modelId": f"role-test-{suffix}",
            "prompt": "Отвечай кратко",
            "isActive": False,
        },
        headers=admin_headers,
    )
    assert created.status_code == 201, created.text
    connection = created.json()["connection"]
    assert connection["apiKeyPreview"] == "••••" + suffix[-4:]
    assert api_key not in created.text
    connection_id = connection["id"]

    updated = client.patch(
        f"/api/ai/connections/{connection_id}",
        json={"prompt": "Новый системный промпт", "isActive": True},
        headers=admin_headers,
    )
    assert updated.status_code == 200
    assert updated.json()["connection"]["isActive"] is True
    assert updated.json()["connection"]["prompt"] == "Новый системный промпт"

    listed = client.get("/api/ai/connections", headers=admin_headers)
    assert listed.status_code == 200
    entry = next(item for item in listed.json()["connections"] if item["id"] == connection_id)
    assert entry["isActive"] is True

    deleted = client.delete(
        f"/api/ai/connections/{connection_id}", headers=admin_headers
    )
    assert deleted.status_code == 200
    listed = client.get("/api/ai/connections", headers=admin_headers).json()["connections"]
    assert connection_id not in [item["id"] for item in listed]


def test_admin_replies_chat(client: TestClient, user, admin_headers):
    created = client.post(
        "/api/chat/requests",
        json={"text": "Нужна помощь администратора"},
        headers=user["headers"],
    )
    chat_id = created.json()["request"]["id"]

    replied = client.patch(
        f"/api/chat/requests/{chat_id}",
        json={"reply": "Администратор на связи", "status": "answered"},
        headers=admin_headers,
    )
    assert replied.status_code == 200, replied.text

    mine = client.get("/api/chat/mine", headers=user["headers"]).json()["requests"]
    entry = next(item for item in mine if item["id"] == chat_id)
    assert entry["reply"] == "Администратор на связи"
    assert entry["status"] == "answered"
