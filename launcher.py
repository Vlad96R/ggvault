"""GGVAULT Launcher — GUI на PyQt6 для управления локальными серверами.

Кнопки:
- «Включить» — поднимает API (:8000) и сайт (:5173), отмеченные галочками;
- «Выключить» — останавливает запущенные процессы;
- «Перезагрузить» — выключить и снова включить;
- «Открыть локально» — открыть сайт на 127.0.0.1;
- «Запустить по 192.168» — поднять серверы на 0.0.0.0 и открыть сайт
  по найденному IP локальной сети (например, 192.168.1.10:5173).

Запуск: .venv\\Scripts\\python.exe launcher.py  (или launcher.bat).
"""
from __future__ import annotations

import ipaddress
import os
import socket
import subprocess
import sys
from datetime import datetime
from pathlib import Path

from PyQt6.QtCore import QProcess, QTimer, QUrl
from PyQt6.QtGui import QDesktopServices
from PyQt6.QtWidgets import (
    QApplication,
    QCheckBox,
    QGroupBox,
    QHBoxLayout,
    QLabel,
    QLineEdit,
    QMessageBox,
    QPlainTextEdit,
    QPushButton,
    QVBoxLayout,
    QWidget,
)

BASE_DIR = Path(__file__).resolve().parent
API_PORT = 8000
WEB_PORT = 5173


def python_executable() -> str:
    """Предпочитаем venv проекта — там гарантированно есть uvicorn и PyQt6.

    Venv может быть битым (перенос на другую машину, другой путь Python),
    поэтому проверяем, что интерпретатор реально запускается.
    """
    if os.name == "nt":
        venv_python = BASE_DIR / ".venv" / "Scripts" / "python.exe"
    else:
        venv_python = BASE_DIR / ".venv" / "bin" / "python"
    if venv_python.exists():
        try:
            subprocess.run(
                [str(venv_python), "--version"],
                capture_output=True,
                timeout=10,
                check=True,
            )
            return str(venv_python)
        except (OSError, subprocess.SubprocessError):
            pass  # битый venv — откатываемся на текущий интерпретатор
    return sys.executable


def npm_command() -> str:
    return os.environ.get("GGVAULT_NPM") or ("npm.cmd" if os.name == "nt" else "npm")


def preferred_lan_ip(addresses: list[str]) -> str | None:
    """Выбираем локальный IP: сначала 192.168.*, затем 10.*/172.*, потом остальные."""

    def score(ip: ipaddress.IPv4Address) -> int:
        if ip in ipaddress.IPv4Network("192.168.0.0/16"):
            return 0
        if ip in ipaddress.IPv4Network("10.0.0.0/8"):
            return 1
        if ip in ipaddress.IPv4Network("172.16.0.0/12"):
            return 1
        return 2 if ip.is_private else 3

    candidates: list[tuple[int, str]] = []
    for raw in addresses:
        try:
            ip = ipaddress.IPv4Address(raw.strip().split("%")[0])
        except (ValueError, AttributeError):
            continue
        if ip.is_loopback or ip.is_link_local or ip.is_multicast or ip.is_unspecified:
            continue
        candidates.append((score(ip), str(ip)))
    if not candidates:
        return None
    return sorted(candidates, key=lambda item: (item[0], item[1]))[0][1]


def detect_lan_ip() -> str | None:
    """Находим IP компьютера в локальной сети (даже без доступа в интернет)."""
    candidates: list[str] = []
    probe = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        probe.connect(("8.8.8.8", 80))  # UDP: пакеты не отправляются
        candidates.append(probe.getsockname()[0])
    except OSError:
        pass
    finally:
        probe.close()

    try:
        candidates.extend(socket.gethostbyname_ex(socket.gethostname())[2])
    except (socket.gaierror, OSError):
        pass
    return preferred_lan_ip(candidates)


def backend_command(python: str | None = None, port: int = API_PORT) -> list[str]:
    """Один воркер без --reload: лаунчеру важен PID и чистый останов процесса."""
    return [
        python or python_executable(),
        "-m",
        "uvicorn",
        "server.main:app",
        "--host",
        "0.0.0.0",
        "--port",
        str(port),
    ]


def frontend_command(npm: str | None = None) -> list[str]:
    """npm run dev уже слушает 0.0.0.0 и проксирует /api на бэкенд."""
    npm = npm or npm_command()
    if os.name == "nt" and npm.lower().endswith(".cmd"):
        # QProcess на Windows не запускает .cmd напрямую — нужен cmd.exe /c
        return ["cmd.exe", "/c", npm, "run", "dev"]
    return [npm, "run", "dev"]


def local_url(port: int = WEB_PORT) -> str:
    return f"http://127.0.0.1:{port}"


def lan_url(ip: str, port: int = WEB_PORT) -> str:
    return f"http://{ip}:{port}"


class LauncherWindow(QWidget):
    def __init__(self) -> None:
        super().__init__()
        self.setWindowTitle("GGVAULT — лаунчер сервера")
        self.resize(760, 560)

        self.api = QProcess(self)
        self.web = QProcess(self)
        for process in (self.api, self.web):
            process.setProcessChannelMode(QProcess.ProcessChannelMode.MergedChannels)

        self.api.readyReadStandardOutput.connect(lambda: self._read_output("API", self.api))
        self.web.readyReadStandardOutput.connect(lambda: self._read_output("Сайт", self.web))
        self.api.errorOccurred.connect(
            lambda error: self.log(f"[API] ошибка процесса: {error}")
        )
        self.web.errorOccurred.connect(
            lambda error: self.log(f"[Сайт] ошибка процесса: {error}")
        )

        self._build_ui()
        self._refresh_ip()
        self.refresh_status()

        self.timer = QTimer(self)
        self.timer.timeout.connect(self.refresh_status)
        self.timer.start(1000)

    # ---------- UI ----------

    def _build_ui(self) -> None:
        root = QVBoxLayout(self)

        title = QLabel("GGVAULT — управление сервером")
        title.setStyleSheet("font-size: 19px; font-weight: 700;")
        root.addWidget(title)

        self.status = QLabel()
        self.status.setWordWrap(True)
        root.addWidget(self.status)

        services = QGroupBox("Запускаемые сервисы")
        services_layout = QHBoxLayout(services)
        self.api_check = QCheckBox("API · порт 8000")
        self.web_check = QCheckBox("Сайт · порт 5173")
        self.api_check.setChecked(True)
        self.web_check.setChecked(True)
        services_layout.addWidget(self.api_check)
        services_layout.addWidget(self.web_check)
        services_layout.addStretch(1)
        root.addWidget(services)

        network = QGroupBox("Доступ по локальной сети")
        network_layout = QVBoxLayout(network)
        ip_row = QHBoxLayout()
        ip_row.addWidget(QLabel("IP компьютера:"))
        self.ip_edit = QLineEdit()
        self.ip_edit.setPlaceholderText("192.168.x.x")
        ip_row.addWidget(self.ip_edit, 1)
        self.refresh_ip_button = QPushButton("Определить")
        self.refresh_ip_button.clicked.connect(self._refresh_ip)
        ip_row.addWidget(self.refresh_ip_button)
        network_layout.addLayout(ip_row)
        network_layout.addWidget(
            QLabel("Серверы слушают 0.0.0.0, поэтому доступны с других устройств сети.")
        )
        root.addWidget(network)

        buttons = QHBoxLayout()
        self.start_button = QPushButton("Включить")
        self.start_button.setObjectName("primary")
        self.start_button.clicked.connect(self.start_services)

        self.stop_button = QPushButton("Выключить")
        self.stop_button.clicked.connect(self.stop_services)

        self.restart_button = QPushButton("Перезагрузить")
        self.restart_button.clicked.connect(self.restart_services)

        self.local_button = QPushButton("Открыть локально")
        self.local_button.clicked.connect(self.open_local)

        self.lan_button = QPushButton("Запустить по 192.168")
        self.lan_button.setObjectName("accent")
        self.lan_button.clicked.connect(self.start_on_lan)

        for button in (
            self.start_button,
            self.stop_button,
            self.restart_button,
            self.local_button,
            self.lan_button,
        ):
            buttons.addWidget(button)
        root.addLayout(buttons)

        self.exit_check = QCheckBox("Останавливать серверы при закрытии лаунчера")
        self.exit_check.setChecked(True)
        root.addWidget(self.exit_check)

        root.addWidget(QLabel("Журнал:"))
        self.output = QPlainTextEdit()
        self.output.setReadOnly(True)
        self.output.setMaximumBlockCount(500)
        root.addWidget(self.output, 1)

    # ---------- Логи и статус ----------

    def log(self, message: str) -> None:
        self.output.appendPlainText(f"{datetime.now():%H:%M:%S}  {message}")

    def _read_output(self, name: str, process: QProcess) -> None:
        data = bytes(process.readAllStandardOutput()).decode("utf-8", errors="replace")
        for line in data.splitlines():
            if line.strip():
                self.log(f"[{name}] {line}")

    @staticmethod
    def _running(process: QProcess) -> bool:
        return process.state() != QProcess.ProcessState.NotRunning

    def refresh_status(self) -> None:
        api_running = self._running(self.api)
        web_running = self._running(self.web)
        ip = self.lan_ip() or "не найден"
        self.status.setText(
            f"API: {'запущен' if api_running else 'остановлен'} · "
            f"Сайт: {'запущен' if web_running else 'остановлен'} · IP сети: {ip}"
        )
        if api_running and web_running:
            color = "#34d399"
        elif api_running or web_running:
            color = "#fbbf24"
        else:
            color = "#f87171"
        self.status.setStyleSheet(f"color: {color}; font-weight: 600;")
        self.start_button.setEnabled(not (api_running or web_running))
        self.stop_button.setEnabled(api_running or web_running)
        self.restart_button.setEnabled(api_running or web_running)
        self.lan_button.setEnabled(self.lan_ip() is not None)

    # ---------- Управление ----------

    def _refresh_ip(self) -> None:
        ip = detect_lan_ip()
        if ip:
            self.ip_edit.setText(ip)
            self.log(f"IP локальной сети: {ip}")
        else:
            self.log("Не удалось определить IP локальной сети — укажите его вручную")

    def lan_ip(self) -> str | None:
        value = self.ip_edit.text().strip()
        try:
            return str(ipaddress.IPv4Address(value))
        except ValueError:
            return None

    def _start_service(self, name: str, process: QProcess, command: list[str]) -> None:
        if self._running(process):
            self.log(f"[{name}] уже запущен")
            return
        self.log(f"[{name}] запуск: {' '.join(command)}")
        process.start(command[0], command[1:])
        if not process.waitForStarted(5000):
            self.log(f"[{name}] не удалось запустить: {process.errorString()}")

    def _stop_service(self, name: str, process: QProcess) -> None:
        if not self._running(process):
            return
        self.log(f"[{name}] остановка…")
        pid = process.processId()
        if os.name == "nt" and pid:
            # cmd.exe / npm оставляют дочерний node.exe — гасим всё дерево
            subprocess.run(
                ["taskkill", "/PID", str(pid), "/T", "/F"],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                check=False,
            )
            process.waitForFinished(3000)
        else:
            process.terminate()
            if not process.waitForFinished(3000):
                self.log(f"[{name}] принудительное завершение")
                process.kill()
                process.waitForFinished(2000)
        self.log(f"[{name}] остановлен")

    def start_services(self) -> None:
        if not self.api_check.isChecked() and not self.web_check.isChecked():
            QMessageBox.warning(self, "Лаунчер", "Отметьте хотя бы один сервис")
            return
        if self.api_check.isChecked():
            self._start_service("API", self.api, backend_command())
        else:
            self._stop_service("API", self.api)
        if self.web_check.isChecked():
            self._start_service("Сайт", self.web, frontend_command())
        else:
            self._stop_service("Сайт", self.web)
        self.refresh_status()

    def stop_services(self) -> None:
        self._stop_service("API", self.api)
        self._stop_service("Сайт", self.web)
        self.refresh_status()

    def restart_services(self) -> None:
        was_enabled = {
            "api": self.api_check.isChecked(),
            "web": self.web_check.isChecked(),
        }
        self.stop_services()
        self.api_check.setChecked(was_enabled["api"])
        self.web_check.setChecked(was_enabled["web"])
        self.log("Перезагрузка…")
        QTimer.singleShot(700, self.start_services)

    def open_local(self) -> None:
        if not self._running(self.web):
            QMessageBox.information(self, "Лаунчер", "Сначала включите сайт")
            return
        url = local_url()
        self.log(f"Открываем {url}")
        QDesktopServices.openUrl(QUrl(url))

    def start_on_lan(self) -> None:
        ip = self.lan_ip()
        if not ip:
            QMessageBox.warning(
                self, "Лаунчер", "Укажите корректный IP локальной сети (например, 192.168.1.10)"
            )
            return
        if not self.api_check.isChecked() or not self.web_check.isChecked():
            self.api_check.setChecked(True)
            self.web_check.setChecked(True)
        if not self._running(self.api) or not self._running(self.web):
            self.start_services()
        url = lan_url(ip)
        self.log(f"Открываем сайт по сети: {url}")
        self.log(f"API по сети: http://{ip}:{API_PORT}/docs")
        QDesktopServices.openUrl(QUrl(url))

    def closeEvent(self, event) -> None:  # noqa: N802 — имя сигнала Qt
        if self.exit_check.isChecked():
            self.stop_services()
        super().closeEvent(event)


def main() -> int:
    app = QApplication(sys.argv)
    app.setStyleSheet(
        """
        QWidget { background: #0e0e17; color: #e9e9f2; font-family: 'Segoe UI'; }
        QGroupBox { border: 1px solid #2a2a3d; border-radius: 10px; margin-top: 10px; padding: 12px; }
        QGroupBox::title { subcontrol-origin: margin; left: 12px; padding: 0 4px; color: #a78bfa; font-weight: 600; }
        QPushButton { padding: 8px 12px; border: 1px solid #2a2a3d; border-radius: 8px; background: #181826; }
        QPushButton:hover { background: #222238; }
        QPushButton:disabled { opacity: 0.55; }
        QPushButton#primary { background: #6d28d9; border-color: #7c3aed; color: #fff; }
        QPushButton#accent { background: #0891b2; border-color: #06b6d4; color: #fff; }
        QLineEdit, QPlainTextEdit { border: 1px solid #2a2a3d; border-radius: 8px; padding: 7px; background: #08080f; }
        QCheckBox { spacing: 7px; }
        """
    )
    window = LauncherWindow()
    window.show()
    return app.exec()


if __name__ == "__main__":
    raise SystemExit(main())
