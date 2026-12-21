"""Общие фикстуры API-тестов: изолированная БД и готовый TestClient.

Переменные окружения выставляются до импорта server.*, потому что движок
SQLAlchemy создаётся на уровне модуля и читает путь к БД один раз.
"""
import os
import tempfile
import uuid
from pathlib import Path

import pytest

# Временная БД и отключённые лимиты — до импорта server.main.
# Капча и подтверждение e-mail включаются точечно в тестах, где они проверяются
# (monkeypatch.setenv("GGVAULT_DISABLE_CAPTCHA", "")).
_TMP_DB_DIR = tempfile.TemporaryDirectory(prefix="ggvault-tests-")
os.environ["GGVAULT_DB_PATH"] = str(Path(_TMP_DB_DIR.name) / "test.db")
os.environ["GGVAULT_DISABLE_RATELIMIT"] = "1"
os.environ["GGVAULT_DISABLE_CAPTCHA"] = "1"
os.environ["GGVAULT_DISABLE_EMAIL_VERIFICATION"] = "1"
# Детерминированные пароли демо-аккаунтов вместо случайных из seed()
os.environ["GGVAULT_DEMO_STAFF_PASSWORD"] = "staff-demo-pass"
os.environ["GGVAULT_DEMO_BOOSTER_PASSWORD"] = "booster2026"
os.environ["GGVAULT_DEMO_CLIENT_PASSWORD"] = "client-demo-pass"

from fastapi.testclient import TestClient  # noqa: E402

from server.main import app  # noqa: E402

DEFAULT_ITEM = {"gameId": "fortnite", "productId": "vb-1000", "qty": 1}


def headers_for(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture(scope="session")
def client():
    # Контекстный менеджер запускает lifespan и seed() на временной БД.
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture(scope="session", autouse=True)
def _dispose_engine(client):
    """Закрывает соединения SQLite до удаления временного каталога (Windows)."""
    yield
    from server.database import engine

    engine.dispose()
    _TMP_DB_DIR.cleanup()


@pytest.fixture(scope="session")
def unique_email():
    def _make(prefix: str = "user") -> str:
        return f"{prefix}-{uuid.uuid4().hex[:10]}@example.com"

    return _make


@pytest.fixture
def user(client, unique_email):
    """Свежий клиентский аккаунт для каждого теста."""
    email = unique_email("client")
    password = "secret123"
    response = client.post(
        "/api/register",
        json={"name": "Test Buyer", "email": email, "password": password},
    )
    assert response.status_code == 201, response.text
    data = response.json()
    return {
        "token": data["token"],
        "user": data["user"],
        "email": email,
        "password": password,
        "headers": headers_for(data["token"]),
    }


@pytest.fixture(scope="session")
def admin_token(client):
    response = client.post(
        "/api/login", json={"email": "admin@ggvault.ru", "password": "staff-demo-pass"}
    )
    assert response.status_code == 200, response.text
    return response.json()["token"]


@pytest.fixture(scope="session")
def operator_token(client):
    response = client.post(
        "/api/login", json={"email": "anna@ggvault.ru", "password": "staff-demo-pass"}
    )
    assert response.status_code == 200, response.text
    return response.json()["token"]


@pytest.fixture(scope="session")
def booster_token(client):
    response = client.post(
        "/api/login", json={"email": "booster@ggvault.ru", "password": "booster2026"}
    )
    assert response.status_code == 200, response.text
    return response.json()["token"]


@pytest.fixture
def admin_headers(admin_token):
    return headers_for(admin_token)


@pytest.fixture
def operator_headers(operator_token):
    return headers_for(operator_token)


@pytest.fixture
def booster_headers(booster_token):
    return headers_for(booster_token)


@pytest.fixture
def create_order(client):
    """Создаёт заказ и возвращает его в формате API."""

    def _create(headers: dict[str, str], **overrides):
        payload = {
            "nickname": "PlayerOne#EU",
            "email": "buyer@example.com",
            "comment": "",
            "paymentMethod": "card",
            "items": [dict(DEFAULT_ITEM)],
        }
        payload.update(overrides)
        response = client.post("/api/orders", json=payload, headers=headers)
        assert response.status_code == 201, response.text
        return response.json()["order"]

    return _create
