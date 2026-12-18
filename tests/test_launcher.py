"""Логика GUI-лаунчера: адреса, команды запуска и построение окна."""
import ipaddress
import os
from pathlib import Path

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")

from PyQt6.QtWidgets import QApplication  # noqa: E402

from launcher import (  # noqa: E402
    API_PORT,
    WEB_PORT,
    LauncherWindow,
    backend_command,
    detect_lan_ip,
    frontend_command,
    lan_url,
    local_url,
    preferred_lan_ip,
    python_executable,
)


def test_preferred_lan_ip_prioritizes_192_168():
    addresses = [
        "127.0.0.1",
        "169.254.3.4",
        "10.0.0.5",
        "192.168.1.20",
        "192.168.0.2",
    ]
    assert preferred_lan_ip(addresses) == "192.168.0.2"


def test_preferred_lan_ip_falls_back_to_other_private_ranges():
    assert preferred_lan_ip(["127.0.0.1", "10.1.2.3"]) == "10.1.2.3"
    assert preferred_lan_ip(["172.20.4.5"]) == "172.20.4.5"


def test_preferred_lan_ip_ignores_unusable_addresses():
    assert preferred_lan_ip(["127.0.0.1", "169.254.1.1", "224.0.0.1", "мусор"]) is None


def test_detect_lan_ip_returns_ip_or_none():
    ip = detect_lan_ip()
    assert ip is None or ipaddress.IPv4Address(ip).version == 4


def test_backend_command_binds_all_interfaces_without_reload():
    command = backend_command("C:/Python/python.exe", 8123)
    assert command[0] == "C:/Python/python.exe"
    assert command[1:3] == ["-m", "uvicorn"]
    assert "server.main:app" in command
    assert command[command.index("--host") + 1] == "0.0.0.0"
    assert command[-1] == "8123"
    assert "--reload" not in command


def test_frontend_command_uses_dev_script(monkeypatch):
    monkeypatch.setenv("GGVAULT_NPM", "npm")
    assert frontend_command() == ["npm", "run", "dev"]


def test_urls_point_to_expected_ports():
    assert local_url() == f"http://127.0.0.1:{WEB_PORT}"
    assert lan_url("192.168.1.10") == f"http://192.168.1.10:{WEB_PORT}"
    assert API_PORT == 8000


def test_python_executable_exists():
    assert Path(python_executable()).exists()


def test_launcher_window_is_created():
    app = QApplication.instance() or QApplication([])
    window = LauncherWindow()
    assert window.windowTitle().startswith("GGVAULT")
    assert window.api_check.isChecked() and window.web_check.isChecked()
    assert window.lan_ip() != "127.0.0.1"
    window.close()
    assert app is not None


def test_start_on_lan_starts_servers_and_opens_lan_url(monkeypatch):
    app = QApplication.instance() or QApplication([])
    assert app is not None  # держим ссылку, иначе Qt уничтожит приложение
    window = LauncherWindow()
    window.ip_edit.setText("192.168.1.42")
    calls: list[str] = []
    monkeypatch.setattr(
        "launcher.QDesktopServices.openUrl", lambda url: calls.append(url.toString())
    )
    monkeypatch.setattr(window, "start_services", lambda: calls.append("start"))

    window.start_on_lan()

    assert "start" in calls
    assert lan_url("192.168.1.42") in calls
