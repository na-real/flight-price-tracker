"""
SkyTracker Playwright E2E Test Fixtures & Server Harness
=========================================================
Provides:
- Live local Flask test server on dedicated port
- Isolated temporary SQLite test database
- Desktop and Mobile Playwright page fixtures
- Automatic failure screenshot capture
- Deterministic mock flight search data and network route handlers
"""

import os
import sys
import time
import json
import socket
import pathlib
import threading
import urllib.request
import pytest
from werkzeug.serving import make_server
from playwright.sync_api import sync_playwright

from app import app
import db

pytestmark = pytest.mark.e2e


def find_free_port():
    """Find an available port on localhost."""
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("", 0))
        return s.getsockname()[1]


class FlaskServerThread(threading.Thread):
    """Background thread running Flask with Werkzeug make_server."""
    def __init__(self, host, port, flask_app):
        super().__init__(daemon=True)
        self.host = host
        self.port = port
        self.server = make_server(host, port, flask_app)
        self.ctx = flask_app.app_context()
        self.ctx.push()

    def run(self):
        self.server.serve_forever()

    def shutdown(self):
        self.server.shutdown()


@pytest.fixture(scope="session")
def test_server(tmp_path_factory):
    """
    Session-scoped live test server for browser automation.
    Uses dedicated isolated SQLite database and hermetic mock configuration.
    """
    temp_dir = tmp_path_factory.mktemp("e2e_data")
    test_db = temp_dir / "e2e_flights.db"

    # Configure application for hermetic browser testing
    db.DB_PATH = str(test_db)
    db.DATABASE_URL = None
    os.environ["DATABASE_URL"] = ""
    os.environ["SECRET_KEY"] = "test-secret-key-for-playwright-e2e-testing-32chars"
    os.environ["FLASK_ENV"] = "testing"
    os.environ["SERPAPI_KEY"] = "mock_test_serpapi_key"
    os.environ["FLIGHTAPI_API_KEY"] = "mock_test_flightapi_key"
    os.environ.pop("SMTP_USERNAME", None)
    os.environ.pop("SMTP_PASSWORD", None)

    app.config["TESTING"] = True
    app.config["SECRET_KEY"] = "test-secret-key-for-playwright-e2e-testing-32chars"

    with app.app_context():
        db.init_db()

    host = "127.0.0.1"
    port = find_free_port()

    server_thread = FlaskServerThread(host, port, app)
    server_thread.start()

    # Wait for server readiness (bypass any ambient HTTP proxy for loopback)
    base_url = f"http://{host}:{port}"
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    ready = False
    for _ in range(50):
        try:
            with opener.open(f"{base_url}/", timeout=1) as resp:
                if resp.status == 200:
                    ready = True
                    break
        except Exception:
            time.sleep(0.1)

    if not ready:
        server_thread.shutdown()
        raise RuntimeError(f"E2E test server failed to start at {base_url}")

    yield base_url

    server_thread.shutdown()


@pytest.fixture(scope="session")
def playwright_instance():
    """Playwright driver lifecycle management."""
    with sync_playwright() as p:
        yield p


@pytest.fixture(scope="session")
def browser(playwright_instance):
    """Launch headless browser instance."""
    browser = playwright_instance.chromium.launch(
        headless=True,
        args=["--disable-dev-shm-usage", "--no-sandbox", "--disable-gpu"]
    )
    yield browser
    browser.close()


@pytest.fixture
def desktop_page(browser, test_server, request):
    """Desktop viewport browser context and page."""
    context = browser.new_context(
        viewport={"width": 1280, "height": 800},
        user_agent="Mozilla/5.0 (Windows NT 10.0; Win64; x64) SkyTracker-E2E/1.0"
    )
    context.tracing.start(screenshots=True, snapshots=True, sources=True)
    page = context.new_page()

    # Listen to console and page errors
    console_errors = []
    page_errors = []

    def on_console(msg):
        if msg.type == "error":
            console_errors.append(msg.text)

    def on_page_error(err):
        page_errors.append(str(err))

    page.on("console", on_console)
    page.on("pageerror", on_page_error)
    page.console_errors = console_errors
    page.page_errors = page_errors
    page.base_url = test_server

    yield page

    # Screenshot and trace on test failure
    if hasattr(request.node, "rep_call") and request.node.rep_call.failed:
        failures_dir = pathlib.Path("artifacts_visual_inspection/failures")
        failures_dir.mkdir(parents=True, exist_ok=True)
        screenshot_path = failures_dir / f"{request.node.name}.png"
        trace_path = failures_dir / f"{request.node.name}_trace.zip"
        try:
            page.screenshot(path=str(screenshot_path), full_page=True)
        except Exception as e:
            print(f"Failed to capture failure screenshot: {e}")
        try:
            context.tracing.stop(path=str(trace_path))
        except Exception as e:
            print(f"Failed to save failure trace: {e}")
    else:
        try:
            context.tracing.stop()
        except Exception:
            pass

    context.close()


@pytest.fixture
def mobile_page(browser, test_server, request):
    """Mobile viewport browser context and page."""
    context = browser.new_context(
        viewport={"width": 375, "height": 667},
        is_mobile=True,
        has_touch=True,
        user_agent="Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 SkyTracker-E2E/1.0"
    )
    context.tracing.start(screenshots=True, snapshots=True, sources=True)
    page = context.new_page()

    console_errors = []
    page_errors = []
    page.on("console", lambda m: console_errors.append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: page_errors.append(str(e)))
    page.console_errors = console_errors
    page.page_errors = page_errors
    page.base_url = test_server

    yield page

    if hasattr(request.node, "rep_call") and request.node.rep_call.failed:
        failures_dir = pathlib.Path("artifacts_visual_inspection/failures")
        failures_dir.mkdir(parents=True, exist_ok=True)
        screenshot_path = failures_dir / f"{request.node.name}_mobile.png"
        trace_path = failures_dir / f"{request.node.name}_mobile_trace.zip"
        try:
            page.screenshot(path=str(screenshot_path), full_page=True)
        except Exception as e:
            print(f"Failed to capture mobile failure screenshot: {e}")
        try:
            context.tracing.stop(path=str(trace_path))
        except Exception as e:
            print(f"Failed to save mobile failure trace: {e}")
    else:
        try:
            context.tracing.stop()
        except Exception:
            pass

    context.close()


@pytest.fixture
def deterministic_flight_offers():
    """Deterministic flight offers payload for intercepting /api/search."""
    return [
        {
            "id": "offer_ai_101",
            "airline": "Air India",
            "airline_logo": "https://assets.skytracker.app/logos/ai.png",
            "flight_number": "AI 101",
            "departure": "DEL",
            "arrival": "BOM",
            "departure_airport": "Indira Gandhi International Airport",
            "arrival_airport": "Chhatrapati Shivaji Maharaj International Airport",
            "departure_time": "08:00",
            "arrival_time": "10:15",
            "duration": "2h 15m",
            "stops": 0,
            "stop_details": "Non-stop",
            "price": 4500,
            "currency": "INR",
            "price_formatted": "₹4,500",
            "cabin_class": "Economy",
            "carbon_emissions": "115 kg",
            "is_live": True,
            "is_cached": False,
            "is_simulated": False,
            "booking_token": "token_ai_101_sample"
        },
        {
            "id": "offer_6e_202",
            "airline": "IndiGo",
            "airline_logo": "https://assets.skytracker.app/logos/indigo.png",
            "flight_number": "6E 202",
            "departure": "DEL",
            "arrival": "BOM",
            "departure_airport": "Indira Gandhi International Airport",
            "arrival_airport": "Chhatrapati Shivaji Maharaj International Airport",
            "departure_time": "11:30",
            "arrival_time": "13:50",
            "duration": "2h 20m",
            "stops": 0,
            "stop_details": "Non-stop",
            "price": 5200,
            "currency": "INR",
            "price_formatted": "₹5,200",
            "cabin_class": "Economy",
            "carbon_emissions": "108 kg",
            "is_live": True,
            "is_cached": False,
            "is_simulated": False,
            "booking_token": "token_6e_202_sample"
        },
        {
            "id": "offer_uk_303",
            "airline": "Vistara",
            "airline_logo": "https://assets.skytracker.app/logos/vistara.png",
            "flight_number": "UK 303",
            "departure": "DEL",
            "arrival": "BOM",
            "departure_airport": "Indira Gandhi International Airport",
            "arrival_airport": "Chhatrapati Shivaji Maharaj International Airport",
            "departure_time": "15:45",
            "arrival_time": "18:05",
            "duration": "2h 20m",
            "stops": 0,
            "stop_details": "Non-stop",
            "price": 6800,
            "currency": "INR",
            "price_formatted": "₹6,800",
            "cabin_class": "Economy",
            "carbon_emissions": "112 kg",
            "is_live": True,
            "is_cached": False,
            "is_simulated": False,
            "booking_token": "token_uk_303_sample"
        }
    ]


@pytest.hookimpl(tryfirst=True, hookwrapper=True)
def pytest_runtest_makereport(item, call):
    """Track test outcome so fixtures can inspect failures during teardown."""
    outcome = yield
    rep = outcome.get_result()
    setattr(item, "rep_" + rep.when, rep)
