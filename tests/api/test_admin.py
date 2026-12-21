"""Разграничение доступа к служебным разделам."""
from fastapi.testclient import TestClient


def test_regular_user_has_no_staff_access(client: TestClient, user):
    assert client.get("/api/staff", headers=user["headers"]).status_code == 403
    assert client.get("/api/ai/connections", headers=user["headers"]).status_code == 403
    assert (
        client.post(
            "/api/staff",
            json={
                "name": "Hacker",
                "email": "hacker@example.com",
                "password": "secret123",
                "role": "admin",
            },
            headers=user["headers"],
        ).status_code
        == 403
    )


def test_operator_can_read_staff_but_not_create(client: TestClient, operator_headers):
    staff = client.get("/api/staff", headers=operator_headers)
    assert staff.status_code == 200
    roles = {member["role"] for member in staff.json()["staff"]}
    assert {"admin", "operator"} <= roles

    forbidden = client.post(
        "/api/staff",
        json={
            "name": "New Operator",
            "email": "operator-created@example.com",
            "password": "secret123",
            "role": "operator",
        },
        headers=operator_headers,
    )
    assert forbidden.status_code == 403


def test_admin_creates_staff_account(client: TestClient, admin_headers, unique_email):
    email = unique_email("staff")
    created = client.post(
        "/api/staff",
        json={
            "name": "New Operator",
            "email": email,
            "password": "secret123",
            "role": "operator",
            "title": "Поддержка",
        },
        headers=admin_headers,
    )
    assert created.status_code == 201, created.text
    assert created.json()["staff"]["role"] == "operator"

    login = client.post("/api/login", json={"email": email, "password": "secret123"})
    assert login.status_code == 200
    assert login.json()["user"]["role"] == "operator"


def test_admin_views_database_tables(client: TestClient, admin_headers, operator_headers, user):
    # Список таблиц доступен только администратору
    assert client.get("/api/admin/tables", headers=user["headers"]).status_code == 403
    assert client.get("/api/admin/tables", headers=operator_headers).status_code == 403

    listed = client.get("/api/admin/tables", headers=admin_headers)
    assert listed.status_code == 200
    ids = [table["id"] for table in listed.json()["tables"]]
    assert {"orders", "users", "products", "games"} <= set(ids)
    assert "sessions" not in ids

    orders = client.get("/api/admin/tables/orders", headers=admin_headers)
    assert orders.status_code == 200
    assert "columns" in orders.json() and "rows" in orders.json()

    # Секретные колонки не отдаются
    users = client.get("/api/admin/tables/users", headers=admin_headers).json()
    assert "password_hash" not in users["columns"]
    assert "totp_secret" not in users["columns"]

    # Неизвестная и скрытая таблицы — 404
    assert client.get("/api/admin/tables/nope", headers=admin_headers).status_code == 404
    assert client.get("/api/admin/tables/sessions", headers=admin_headers).status_code == 404
