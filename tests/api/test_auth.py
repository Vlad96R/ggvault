"""Регистрация, вход, выход и проверка текущего пользователя."""
from fastapi.testclient import TestClient


def test_register_login_and_me(client: TestClient, unique_email):
    email = unique_email("reg")
    password = "secret123"

    registered = client.post(
        "/api/register",
        json={"name": "New Player", "email": email.upper(), "password": password},
    )
    assert registered.status_code == 201, registered.text
    data = registered.json()
    token = data["token"]
    assert data["user"]["email"] == email.lower()
    assert data["user"]["role"] == "user"

    me = client.get("/api/me", headers={"Authorization": f"Bearer {token}"})
    assert me.status_code == 200
    assert me.json()["user"]["id"] == data["user"]["id"]

    logged_in = client.post("/api/login", json={"email": email, "password": password})
    assert logged_in.status_code == 200
    assert logged_in.json()["user"]["email"] == email


def test_duplicate_email_is_rejected(client: TestClient, unique_email):
    email = unique_email("dup")
    payload = {"name": "First", "email": email, "password": "secret123"}
    assert client.post("/api/register", json=payload).status_code == 201

    duplicate = client.post("/api/register", json={**payload, "name": "Second"})
    assert duplicate.status_code == 409
    assert duplicate.json()["detail"]["field"] == "email"


def test_login_errors(client: TestClient, user):
    # Неизвестная почта и неверный пароль не различаются — чтобы логин
    # нельзя было использовать для перечисления чужих e-mail
    unknown = client.post(
        "/api/login", json={"email": "nobody@example.com", "password": "secret123"}
    )
    assert unknown.status_code == 401
    assert unknown.json()["detail"]["field"] == "email"

    wrong = client.post(
        "/api/login", json={"email": user["email"], "password": "wrong-password"}
    )
    assert wrong.status_code == 401
    assert wrong.json()["detail"]["message"] == unknown.json()["detail"]["message"]


def test_logout_invalidates_session(client: TestClient, user):
    headers = user["headers"]
    assert client.get("/api/me", headers=headers).status_code == 200

    assert client.post("/api/logout", headers=headers).status_code == 200
    assert client.get("/api/me", headers=headers).status_code == 401


def test_protected_endpoint_requires_token(client: TestClient):
    response = client.get("/api/orders")
    assert response.status_code == 401
    assert "Требуется вход" in response.json()["detail"]["message"]


def test_register_validation(client: TestClient, unique_email):
    email = unique_email("valid")
    short_password = client.post(
        "/api/register", json={"name": "Bad", "email": email, "password": "1234567"}
    )
    assert short_password.status_code == 422

    bad_email = client.post(
        "/api/register", json={"name": "Bad", "email": "not-an-email", "password": "secret123"}
    )
    assert bad_email.status_code == 422
