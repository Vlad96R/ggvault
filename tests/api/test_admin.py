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
