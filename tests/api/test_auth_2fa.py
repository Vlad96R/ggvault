"""Капча, подтверждение e-mail и двухфакторная защита (TOTP)."""
import re
import uuid

import pyotp
import pytest
from fastapi.testclient import TestClient


@pytest.fixture
def captcha_on(client: TestClient, monkeypatch):
    """Включает капчу и подтверждение e-mail на время теста."""
    monkeypatch.setenv("GGVAULT_DISABLE_CAPTCHA", "")
    monkeypatch.setenv("GGVAULT_DISABLE_EMAIL_VERIFICATION", "")
    yield
    # conftest выставил флаги до импорта server.main; восстановим их через setenv
    monkeypatch.setenv("GGVAULT_DISABLE_CAPTCHA", "1")
    monkeypatch.setenv("GGVAULT_DISABLE_EMAIL_VERIFICATION", "1")


def solve_captcha(client: TestClient) -> dict:
    import hashlib

    challenge = client.get("/api/captcha").json()
    question = challenge["question"]
    a, op, b = question.replace("Сколько будет", "").replace("?", "").split()
    a, b = int(a), int(b)
    answer = a + b if "+" in op else a - b
    return {"captchaId": challenge["captchaId"], "captchaAnswer": str(answer)}


def register(client: TestClient, captcha_on, email: str | None = None):
    payload = {
        "name": "Test Buyer",
        "email": email or f"verify-{uuid.uuid4().hex[:10]}@example.com",
        "password": "secret123",
        **solve_captcha(client),
    }
    response = client.post("/api/register", json=payload)
    assert response.status_code == 201, response.text
    data = response.json()
    assert data["verificationRequired"] is True
    assert data["user"]["emailVerified"] is False
    # Демо-режим без SMTP: код возвращается в ответе
    assert re.fullmatch(r"\d{6}", data["devCode"])
    return {"email": data["user"]["email"], "token": data["token"], "devCode": data["devCode"]}


def test_register_requires_captcha(client: TestClient, captcha_on):
    payload = {
        "name": "Bot",
        "email": f"bot-{uuid.uuid4().hex[:8]}@example.com",
        "password": "secret123",
    }
    response = client.post("/api/register", json=payload)
    assert response.status_code == 400
    assert "робот" in response.json()["detail"]["message"]

    # Неверный ответ тоже отбивает, а капча одноразовая
    solved = solve_captcha(client)
    wrong = client.post(
        "/api/register",
        json={
            "name": "Bot",
            "email": f"bot-{uuid.uuid4().hex[:8]}@example.com",
            "password": "secret123",
            "captchaId": solved["captchaId"],
            "captchaAnswer": "999",
        },
    )
    assert wrong.status_code == 400
    reused = client.post(
        "/api/register",
        json={
            "name": "Bot",
            "email": f"bot-{uuid.uuid4().hex[:8]}@example.com",
            "password": "secret123",
            **solved,
        },
    )
    assert reused.status_code == 400


def test_login_requires_captcha(client: TestClient, captcha_on):
    registered = register(client, captcha_on)
    headers = {"Authorization": f"Bearer {registered['token']}"}
    client.post("/api/logout", headers=headers)

    login = client.post(
        "/api/login",
        json={"email": registered["email"], "password": "secret123"},
    )
    assert login.status_code == 400
    assert "робот" in login.json()["detail"]["message"]


def test_verify_email_flow(client: TestClient, captcha_on):
    registered = register(client, captcha_on)
    headers = {"Authorization": f"Bearer {registered['token']}"}

    # Неподтверждённому нельзя оформить заказ и оставить отзыв
    order = client.post(
        "/api/orders",
        json={
            "nickname": "PlayerOne",
            "email": registered["email"],
            "paymentMethod": "card",
            "items": [{"gameId": "fortnite", "productId": "vb-1000", "qty": 1}],
        },
        headers=headers,
    )
    assert order.status_code == 403
    assert order.json()["detail"]["message"].startswith("Подтвердите e-mail")

    # Неверный код не подтверждает, верный — подтверждает
    bad = client.post("/api/verify-email", json={"code": "000000"}, headers=headers)
    assert bad.status_code == 400

    verified = client.post(
        "/api/verify-email", json={"code": registered["devCode"]}, headers=headers
    )
    assert verified.status_code == 200, verified.text
    assert verified.json()["user"]["emailVerified"] is True

    # После подтверждения лимит попыток и повторная верификация не нужны
    repeat = client.post(
        "/api/verify-email", json={"code": registered["devCode"]}, headers=headers
    )
    assert repeat.status_code == 200

    # Заказ теперь проходит (валидный товар из сида)
    order_ok = client.post(
        "/api/orders",
        json={
            "nickname": "PlayerOne",
            "email": registered["email"],
            "paymentMethod": "card",
            "items": [{"gameId": "fortnite", "productId": "vb-1000", "qty": 1}],
        },
        headers=headers,
    )
    assert order_ok.status_code == 201, order_ok.text


def test_resend_verification_throttled(client: TestClient, captcha_on):
    registered = register(client, captcha_on)
    headers = {"Authorization": f"Bearer {registered['token']}"}
    again = client.post("/api/resend-verification", headers=headers)
    assert again.status_code == 429
    assert "Повторите через" in again.json()["detail"]["message"]


def test_two_factor_setup_enable_login(client: TestClient, captcha_on):
    """Полный цикл 2FA: включение, вход с кодом, резервный код."""
    registered = register(client, captcha_on)
    headers = {"Authorization": f"Bearer {registered['token']}"}
    client.post(
        "/api/verify-email", json={"code": registered["devCode"]}, headers=headers
    )

    setup = client.post("/api/2fa/setup", headers=headers)
    assert setup.status_code == 200, setup.text
    assert setup.json()["otpauthUrl"].startswith("otpauth://totp/")
    assert "issuer=GGVAULT" in setup.json()["otpauthUrl"]
    assert "secret=" in setup.json()["otpauthUrl"]
    assert "<svg" in setup.json()["qrSvg"]

    secret = re.search(r"secret=([A-Z2-7]+)&", setup.json()["otpauthUrl"]).group(1)
    totp = pyotp.TOTP(secret)

    # Неверный код не включает
    bad_enable = client.post(
        "/api/2fa/enable", json={"code": "000000"}, headers=headers
    )
    assert bad_enable.status_code == 400

    enabled = client.post(
        "/api/2fa/enable", json={"code": totp.now()}, headers=headers
    )
    assert enabled.status_code == 200, enabled.text
    backup_codes = enabled.json()["backupCodes"]
    assert len(backup_codes) == 8

    client.post("/api/logout", headers=headers)

    # Вход: пароль верен, но сначала второй фактор
    login = client.post(
        "/api/login",
        json={"email": registered["email"], "password": "secret123", **solve_captcha(client)},
    )
    assert login.status_code == 200, login.text
    data = login.json()
    assert data["twoFactorRequired"] is True
    assert data.get("token") is None

    # Неверный код не пускает
    bad_2fa = client.post(
        "/api/login/2fa", json={"challenge": data["challenge"], "code": "000000"}
    )
    assert bad_2fa.status_code == 401

    # TOTP-код пускает
    ok = client.post(
        "/api/login/2fa", json={"challenge": data["challenge"], "code": totp.now()}
    )
    assert ok.status_code == 200, ok.text
    assert ok.json()["token"]

    # Резервный код одноразовый
    login2 = client.post(
        "/api/login",
        json={"email": registered["email"], "password": "secret123", **solve_captcha(client)},
    )
    backup_login = client.post(
        "/api/login/2fa",
        json={"challenge": login2.json()["challenge"], "code": backup_codes[0]},
    )
    assert backup_login.status_code == 200, backup_login.text

    login3 = client.post(
        "/api/login",
        json={"email": registered["email"], "password": "secret123", **solve_captcha(client)},
    )
    reused = client.post(
        "/api/login/2fa",
        json={"challenge": login3.json()["challenge"], "code": backup_codes[0]},
    )
    assert reused.status_code == 401


def test_2fa_disable_requires_password(client: TestClient, captcha_on):
    registered = register(client, captcha_on)
    headers = {"Authorization": f"Bearer {registered['token']}"}
    client.post("/api/verify-email", json={"code": registered["devCode"]}, headers=headers)

    setup = client.post("/api/2fa/setup", headers=headers).json()
    secret = re.search(r"secret=([A-Z2-7]+)&", setup["otpauthUrl"]).group(1)
    client.post("/api/2fa/enable", json={"code": pyotp.TOTP(secret).now()}, headers=headers)

    wrong = client.post("/api/2fa/disable", json={"password": "nope-nope"}, headers=headers)
    assert wrong.status_code == 401

    disabled = client.post(
        "/api/2fa/disable", json={"password": "secret123"}, headers=headers
    )
    assert disabled.status_code == 200
    assert disabled.json()["user"]["totpEnabled"] is False
