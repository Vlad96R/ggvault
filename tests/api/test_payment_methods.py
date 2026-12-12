"""Сохранённые способы оплаты: валидация, маскирование и лимит."""
from fastapi.testclient import TestClient

CARD = {
    "type": "card",
    "cardNumber": "4242 4242 4242 4242",
    "expiry": "12/30",
    "holder": "PLAYER ONE",
}


def test_card_is_stored_masked(client: TestClient, user):
    created = client.post("/api/payment-methods", json=CARD, headers=user["headers"])
    assert created.status_code == 201, created.text
    method = created.json()["method"]
    assert method["type"] == "card"
    assert method["last4"] == "4242"
    assert "4242 4242 4242 4242" not in str(method)

    listed = client.get("/api/payment-methods", headers=user["headers"]).json()["methods"]
    assert [item["id"] for item in listed] == [method["id"]]

    deleted = client.delete(f"/api/payment-methods/{method['id']}", headers=user["headers"])
    assert deleted.status_code == 200
    assert client.get("/api/payment-methods", headers=user["headers"]).json()["methods"] == []


def test_invalid_card_is_rejected(client: TestClient, user):
    response = client.post(
        "/api/payment-methods",
        json={**CARD, "cardNumber": "123", "expiry": "99/99"},
        headers=user["headers"],
    )
    assert response.status_code == 400
    assert response.json()["detail"]["field"] in {"cardNumber", "expiry"}


def test_payment_method_limit(client: TestClient, user):
    for _ in range(5):
        response = client.post("/api/payment-methods", json=CARD, headers=user["headers"])
        assert response.status_code == 201, response.text

    overflow = client.post("/api/payment-methods", json=CARD, headers=user["headers"])
    assert overflow.status_code == 400
    assert "не более 5" in overflow.json()["detail"]["message"]


def test_crypto_wallet(client: TestClient, user):
    response = client.post(
        "/api/payment-methods",
        json={"type": "crypto", "wallet": "TXYZ1234567890ABCDEF", "network": "TRC-20"},
        headers=user["headers"],
    )
    assert response.status_code == 201, response.text
    assert response.json()["method"]["type"] == "crypto"
