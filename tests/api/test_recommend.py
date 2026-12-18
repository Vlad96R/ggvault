"""ИИ-подбор игр: доступ, валидация запроса и разбор ответа нейросети."""
import json
import uuid

import pytest
from fastapi.testclient import TestClient

from server import main

REAL_IDS = ["fortnite", "roblox", "genshin-impact"]
# Больше, чем AI_RECOMMEND_GAME_MAX: модель не должна раздуть подбор
MANY_IDS = REAL_IDS + ["valorant", "pubg-mobile", "brawl-stars", "clash-royale", "steam"]
BUDGET_MAX = 1_000_000


@pytest.fixture
def active_ai(client: TestClient, admin_headers):
    """Активное подключение нейросети на время теста.

    База у тестов одна на сессию, поэтому подключение удаляем в teardown:
    иначе тесты с ожидаемым 503 «нейросеть не подключена» начнут падать.
    """
    suffix = uuid.uuid4().hex[:8]
    api_key = f"sk-recommend-{suffix}"
    created = client.post(
        "/api/ai/connections",
        json={
            "name": "Recommend Test AI",
            "apiKey": api_key,
            "baseUrl": "https://ai.example.test/v1",
            "modelId": f"recommend-{suffix}",
            "isActive": True,
        },
        headers=admin_headers,
    )
    assert created.status_code == 201, created.text
    yield {
        "id": created.json()["connection"]["id"],
        "modelId": created.json()["connection"]["modelId"],
        "apiKey": api_key,
    }
    deleted = client.delete(
        f"/api/ai/connections/{created.json()['connection']['id']}",
        headers=admin_headers,
    )
    assert deleted.status_code == 200, deleted.text


def fake_ai(calls: list, reply: str):
    """Подменяет запрос к провайдеру: записывает messages и возвращает reply."""

    def _fake(connection, messages):
        calls.append({"connection": connection, "messages": messages})
        return reply

    return _fake


def test_recommend_without_ai_returns_503_for_guest(client: TestClient):
    # Гость (без токена) допускается до подбора: препятствие — только
    # отсутствие активной нейросети
    response = client.post("/api/recommend", json={"text": "Люблю шутеры"})
    assert response.status_code == 503
    assert "не подключена" in response.json()["detail"]["message"]


def test_recommend_validates_input(client: TestClient):
    invalid = [
        {"text": "aa"},
        {"text": "Люблю шутеры", "budget": -1},
        {"text": "Люблю шутеры", "budget": BUDGET_MAX + 1},
        {"text": "Люблю шутеры", "history": [{"role": "system", "content": "x"}]},
        {"text": "Люблю шутеры", "history": [{"role": "user", "content": ""}]},
    ]
    for payload in invalid:
        response = client.post("/api/recommend", json=payload)
        assert response.status_code == 422, (payload, response.text)


def test_recommend_returns_catalog_games_in_model_order(
    client: TestClient, monkeypatch, active_ai
):
    calls: list = []
    monkeypatch.setattr(
        main,
        "request_ai_reply",
        fake_ai(
            calls,
            'Вот подбор:\n```json\n'
            + json.dumps(
                {
                    "gameIds": REAL_IDS[:2] + ["no-such-game", REAL_IDS[0], REAL_IDS[2]],
                    "comment": "Два шутера и приключение под ваш запрос.",
                }
            )
            + "\n```",
        ),
    )

    response = client.post(
        "/api/recommend",
        json={"text": "Люблю шутеры", "budget": 1500},
    )

    assert response.status_code == 200, response.text
    data = response.json()
    # Несуществующие id отсеяны, повторы схлопнуты, порядок модели сохранён
    assert [game["id"] for game in data["games"]] == REAL_IDS
    assert data["games"][0]["title"]  # карточка целиком, как в /api/catalog
    assert data["games"][0]["products"]
    assert data["comment"] == "Два шутера и приключение под ваш запрос."
    assert data["source"] == "ai"
    assert data["model"] == active_ai["modelId"]

    messages = calls[0]["messages"]
    # Запрос уходит именно к активной нейросети, а не к какой-то другой
    assert calls[0]["connection"].model_id == active_ai["modelId"]
    assert messages[0]["content"] == main.AI_RECOMMEND_PROMPT
    digest = json.loads(messages[1]["content"].split("\n", 1)[1])
    assert {"id", "title", "genres", "minPrice", "types"} <= set(digest[0])
    assert "fortnite" in {entry["id"] for entry in digest}
    assert messages[-1] == {"role": "user", "content": "Люблю шутеры\nБюджет: до 1500 руб."}


def test_recommend_passes_history_and_optional_budget(
    client: TestClient, monkeypatch, active_ai
):
    calls: list = []
    monkeypatch.setattr(
        main, "request_ai_reply", fake_ai(calls, '{"gameIds": ["fortnite"], "comment": ""}')
    )
    history = [
        {"role": "user", "content": "Посоветуй что-нибудь"},
        {"role": "assistant", "content": '{"gameIds": ["roblox"]}'},
    ]

    response = client.post(
        "/api/recommend",
        json={"text": "По кооперативнее", "budget": 0, "history": history},
    )

    assert response.status_code == 200, response.text
    assert [game["id"] for game in response.json()["games"]] == ["fortnite"]
    messages = calls[0]["messages"]
    assert messages[2:4] == history
    # Нулевой бюджет — это «не указан», ограничение в запрос не попадает
    assert messages[-1] == {"role": "user", "content": "По кооперативнее"}


def test_recommend_caps_list_at_six_games(client: TestClient, monkeypatch, active_ai):
    assert len(MANY_IDS) > main.AI_RECOMMEND_GAME_MAX
    monkeypatch.setattr(
        main,
        "request_ai_reply",
        fake_ai([], json.dumps({"gameIds": MANY_IDS})),
    )
    response = client.post("/api/recommend", json={"text": "Дай побольше"})
    assert response.status_code == 200, response.text
    # Берём первые AI_RECOMMEND_GAME_MAX — самые подходящие модель ставит первыми
    assert [game["id"] for game in response.json()["games"]] == MANY_IDS[
        : main.AI_RECOMMEND_GAME_MAX
    ]


def test_recommend_without_json_returns_raw_text(client: TestClient, monkeypatch, active_ai):
    monkeypatch.setattr(
        main,
        "request_ai_reply",
        fake_ai([], "Извините, я не могу подобрать игры под такой запрос."),
    )
    response = client.post("/api/recommend", json={"text": "Что-то необычное"})
    assert response.status_code == 200, response.text
    data = response.json()
    assert data["games"] == []
    assert data["comment"] == "Извините, я не могу подобрать игры под такой запрос."


def test_recommend_does_not_leak_api_key(client: TestClient, monkeypatch, active_ai):
    monkeypatch.setattr(
        main, "request_ai_reply", fake_ai([], '{"gameIds": ["fortnite"], "comment": "ок"}')
    )
    response = client.post("/api/recommend", json={"text": "Люблю шутеры"})
    assert response.status_code == 200, response.text
    # Ключ остаётся на сервере: ни целиком, ни под видом другого поля
    assert active_ai["apiKey"] not in response.text
    assert "apiKey" not in response.text


def test_provider_error_becomes_502(client: TestClient, monkeypatch, active_ai):
    def _broken(connection, messages):
        raise main.HTTPException(status_code=502, detail={"message": "Нейросеть не ответила"})

    monkeypatch.setattr(main, "request_ai_reply", _broken)
    response = client.post("/api/recommend", json={"text": "Люблю шутеры"})
    assert response.status_code == 502


@pytest.mark.parametrize(
    ("raw", "expected_ids", "expected_comment"),
    [
        ('{"gameIds": ["fortnite"], "comment": "ок"}', ["fortnite"], "ок"),
        ('```json\n{"gameIds": ["fortnite"]}\n```', ["fortnite"], ""),
        ('Подбираю: {"gameIds": ["roblox"], "comment": "держи"} — готово!', ["roblox"], "держи"),
        ('{"game_ids": ["fortnite"], "comment": "ок"}', ["fortnite"], "ок"),
        ('{"ids": ["fortnite", " "], "comment": "ок"}', ["fortnite"], "ок"),
        ('[{"id": "fortnite", "reason": "x"}, "roblox"]', ["fortnite", "roblox"], ""),
        ('{"gameIds": "fortnite", "comment": "ок"}', [], "ок"),
        ('{"gameIds": [1, null], "comment": ["не строка"]}', [], ""),
        ("Просто текст без JSON", [], "Просто текст без JSON"),
        ("{ это не JSON", [], "{ это не JSON"),
        ("", [], ""),
    ],
)
def test_parse_ai_recommendation(raw, expected_ids, expected_comment):
    assert main.parse_ai_recommendation(raw) == (expected_ids, expected_comment)
