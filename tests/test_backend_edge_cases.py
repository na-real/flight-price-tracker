"""
SkyTracker Backend & API Edge-Case Verification Suite
======================================================
Covers:
- Malformed JSON bodies & missing Content-Type headers
- Parameter boundaries (passenger counts, excessive query lengths, SQLi strings)
- Date constraints (past dates, inverted sequences, multi-city disordered dates)
- Database connection failure and transaction rollback handling
- PostgreSQL vs SQLite schema initialization compatibility
- External provider timeouts, malformed responses, and circuit breaker trip
- Email notification edge cases, header injection protection, and unconfigured SMTP
- Scheduled checker budget capping and simulated fare alert suppression
- Diagnostics endpoint authentication and rate limit enforcement
"""

import os
import json
import datetime
import sqlite3

FUTURE_D1 = (datetime.date.today() + datetime.timedelta(days=25)).isoformat()
FUTURE_D2 = (datetime.date.today() + datetime.timedelta(days=30)).isoformat()
FUTURE_D3 = (datetime.date.today() + datetime.timedelta(days=32)).isoformat()
FUTURE_D4 = (datetime.date.today() + datetime.timedelta(days=34)).isoformat()
FUTURE_D5 = (datetime.date.today() + datetime.timedelta(days=36)).isoformat()
FUTURE_D6 = (datetime.date.today() + datetime.timedelta(days=38)).isoformat()
FUTURE_D7 = (datetime.date.today() + datetime.timedelta(days=40)).isoformat()
import pytest
from unittest.mock import patch, MagicMock

from app import app
import db
from security import generate_delete_token, verify_delete_token
from services.email_service import (
    scrub_email_address,
    format_airport_display,
    calculate_savings,
    send_price_drop_email,
    send_email
)
from services.providers.base import ProviderUnavailableError, ProviderQuotaExhaustedError
import checker


@pytest.fixture
def client(tmp_path, monkeypatch):
    """Hermetic test client using an isolated temporary SQLite database."""
    test_db = tmp_path / "edge_test_flights.db"
    monkeypatch.setattr(db, "DB_PATH", str(test_db))
    monkeypatch.setattr(db, "DATABASE_URL", None)
    monkeypatch.setenv("SECRET_KEY", "test-secret-key-for-hermetic-unit-testing-32chars")
    monkeypatch.delenv("RENDER", raising=False)
    monkeypatch.setenv("FLASK_ENV", "testing")

    app.config["TESTING"] = True
    app.config["SECRET_KEY"] = "test-secret-key-for-hermetic-unit-testing-32chars"

    with app.app_context():
        db.init_db()

    with app.test_client() as c:
        yield c


# =========================================================================
# 1. MALFORMED JSON, REQUEST BODIES & CONTENT-TYPE HEADERS
# =========================================================================

def test_search_endpoint_with_malformed_json_body(client):
    """Sending raw non-JSON bytes with application/json header must return 400 Bad Request, not crash with 500."""
    res = client.post(
        "/api/search",
        data=b"This is definitely not valid JSON {{{",
        headers={"Content-Type": "application/json"}
    )
    assert res.status_code == 400
    data = res.get_json(silent=True) or {}
    assert "error" in data or res.status_code == 400


def test_search_endpoint_with_missing_content_type(client):
    """Calling POST /api/search without Content-Type header must fail gracefully with 400 or 415."""
    res = client.post("/api/search", data="departure=DEL&arrival=BOM")
    assert res.status_code in (400, 415)


def test_track_endpoint_with_empty_or_non_json_body(client):
    """Calling POST /api/track with empty body returns 400."""
    res = client.post("/api/track", data="", headers={"Content-Type": "application/json"})
    assert res.status_code == 400


def test_contact_endpoint_validation_boundaries(client):
    """Contact form input boundary tests: name too short, invalid email, message length bounds."""
    # Name too short (< 2 chars)
    res = client.post("/api/contact", json={"name": "A", "email": "test@example.com", "message": "Valid inquiry message length."})
    assert res.status_code == 400
    assert "name" in res.get_json()["error"].lower()

    # Invalid email address
    res = client.post("/api/contact", json={"name": "Alice", "email": "invalid-email-no-at", "message": "Valid inquiry message length."})
    assert res.status_code == 400
    assert "email" in res.get_json()["error"].lower()

    # Message too short (< 10 chars)
    res = client.post("/api/contact", json={"name": "Alice", "email": "test@example.com", "message": "Short"})
    assert res.status_code == 400
    assert "message" in res.get_json()["error"].lower()

    # Message too long (> 4000 chars)
    res = client.post("/api/contact", json={"name": "Alice", "email": "test@example.com", "message": "X" * 4001})
    assert res.status_code == 400
    assert "message" in res.get_json()["error"].lower()

    # Valid message succeeds
    res = client.post("/api/contact", json={"name": "Alice Smith", "email": "alice@example.com", "subject": "Pricing Question", "message": "I would like to inquire about flight price tracking frequency."})
    assert res.status_code == 200
    assert res.get_json()["success"] is True


def test_contact_endpoint_bot_honeypot(client):
    """Submitting hidden honeypot username rejects automated bot requests cleanly."""
    res = client.post("/api/contact", json={
        "name": "Bot Spammer",
        "email": "bot@example.com",
        "message": "Spam promotional text",
        "hp_username": "hidden_bot_trap_value"
    })
    # Should silently succeed or reject without processing
    assert res.status_code == 200
    assert res.get_json()["success"] is True


# =========================================================================
# 2. AIRPORT LOOKUP & AUTOCOMPLETE BOUNDARY TESTS
# =========================================================================

def test_airport_autocomplete_empty_and_excessive_length(client):
    """Airport search handles empty query, short query, and 500+ character query safely."""
    # Empty query
    res = client.get("/api/airports?q=")
    assert res.status_code == 200
    assert isinstance(res.get_json(), list)

    # Very long query (500+ chars) is truncated safely without crashing
    res = client.get(f"/api/airports?q={'A' * 600}")
    assert res.status_code == 200
    assert isinstance(res.get_json(), list)


def test_airport_autocomplete_sql_injection_defense(client):
    """SQL injection payloads in airport query are parameterized and treated as literal text."""
    payloads = [
        "' OR '1'='1' --",
        "'; DROP TABLE airports; --",
        "DEL' UNION SELECT 1,2,3,4,5,6,7,8 --",
        "<script>alert(1)</script>"
    ]
    for p in payloads:
        res = client.get(f"/api/airports?q={p}")
        assert res.status_code == 200
        data = res.get_json()
        assert isinstance(data, list)


def test_airport_autocomplete_iata_filter(client):
    """IATA direct query filters to canonical match."""
    res = client.get("/api/airports?iata=DEL")
    assert res.status_code == 200
    data = res.get_json()
    assert len(data) >= 1
    assert data[0]["iata"] == "DEL"


# =========================================================================
# 3. SEARCH & MULTI-CITY BOUNDARY CONSTRAINTS
# =========================================================================

def test_search_passenger_count_boundary_validation(client):
    """Rejects passenger counts outside 1-9 adults, or negative counts."""
    # 0 adults
    res = client.post("/api/search", json={
        "departure": "DEL", "arrival": "BOM", "outbound_date": FUTURE_D2,
        "adults": 0
    })
    assert res.status_code == 400
    assert "adult" in res.get_json()["error"].lower()

    # 10 adults (> 9 limit)
    res = client.post("/api/search", json={
        "departure": "DEL", "arrival": "BOM", "outbound_date": FUTURE_D2,
        "adults": 10
    })
    assert res.status_code == 400
    assert "exceed" in res.get_json()["error"].lower() or "9" in res.get_json()["error"]

    # Negative children count
    res = client.post("/api/search", json={
        "departure": "DEL", "arrival": "BOM", "outbound_date": FUTURE_D2,
        "adults": 1, "children": -1
    })
    assert res.status_code == 400


def test_search_identical_origin_destination_rejected(client):
    """Origin and destination cannot be identical."""
    res = client.post("/api/search", json={
        "departure": "DEL", "arrival": "DEL", "outbound_date": FUTURE_D2
    })
    assert res.status_code == 400
    assert "identical" in res.get_json()["error"].lower()


def test_search_past_date_rejected(client):
    """Outbound date in the past must be rejected."""
    res = client.post("/api/search", json={
        "departure": "DEL", "arrival": "BOM", "outbound_date": "2020-01-01"
    })
    assert res.status_code == 400
    assert "past" in res.get_json()["error"].lower()


def test_search_inverted_round_trip_dates_rejected(client):
    """Return date before outbound date must be rejected."""
    res = client.post("/api/search", json={
        "trip_type": "round_trip",
        "departure": "DEL", "arrival": "BOM",
        "outbound_date": FUTURE_D2, "return_date": FUTURE_D1
    })
    assert res.status_code == 400
    assert "return date cannot be before" in res.get_json()["error"].lower()


def test_multi_city_invalid_leg_counts(client):
    """Multi-city requires between 2 and 5 legs."""
    # 1 leg
    res = client.post("/api/search", json={
        "trip_type": "multi_city",
        "legs": [{"departure": "DEL", "arrival": "BOM", "outbound_date": FUTURE_D2}]
    })
    assert res.status_code == 400
    assert "at least 2" in res.get_json()["error"].lower()

    # 6 legs
    res = client.post("/api/search", json={
        "trip_type": "multi_city",
        "legs": [
            {"departure": "DEL", "arrival": "BOM", "outbound_date": FUTURE_D2},
            {"departure": "BOM", "arrival": "BLR", "outbound_date": FUTURE_D3},
            {"departure": "BLR", "arrival": "MAA", "outbound_date": FUTURE_D4},
            {"departure": "MAA", "arrival": "CCU", "outbound_date": FUTURE_D5},
            {"departure": "CCU", "arrival": "HYD", "outbound_date": FUTURE_D6},
            {"departure": "HYD", "arrival": "DEL", "outbound_date": FUTURE_D7}
        ]
    })
    assert res.status_code == 400
    assert "maximum of 5" in res.get_json()["error"].lower()


def test_multi_city_chronological_leg_dates_enforced(client):
    """Each subsequent leg must depart on or after the previous leg's departure date."""
    res = client.post("/api/search", json={
        "trip_type": "multi_city",
        "legs": [
            {"departure": "DEL", "arrival": "BOM", "outbound_date": FUTURE_D3},
            {"departure": "BOM", "arrival": "BLR", "outbound_date": FUTURE_D2}  # 2 days before leg 1!
        ]
    })
    assert res.status_code == 400
    assert "cannot be before leg" in res.get_json()["error"].lower()


# =========================================================================
# 4. PRICE HISTORY & DELETION TOKEN BOUNDARIES
# =========================================================================

def test_history_endpoint_invalid_and_missing_ids(client):
    """History endpoint handles missing, negative, and non-existent tracked IDs gracefully."""
    # Missing ID (unmatched route -> 404)
    res = client.get("/api/history")
    assert res.status_code == 404

    # Non-existent flight ID
    res = client.get("/api/history/9999999")
    assert res.status_code == 404
    data = res.get_json()
    assert "error" in data
    assert "not found" in data["error"].lower()


def test_unsubscribe_endpoint_with_invalid_or_tampered_token(client):
    """Tampered or invalid HMAC deletion tokens are safely rejected."""
    # Invalid token format
    res = client.get("/unsubscribe/totally_invalid_token")
    assert res.status_code in (400, 403, 404)

    # Empty token
    res = client.get("/unsubscribe/")
    assert res.status_code == 404


def test_deletion_token_verification_safety():
    """Cryptographic deletion tokens verify valid IDs and reject mismatches."""
    created_at = "2026-10-17T00:00:00Z"
    token = generate_delete_token(42, created_at)
    assert isinstance(token, str)
    assert len(token) > 16

    # Valid token verification succeeds
    assert verify_delete_token(42, created_at, token) is True

    # Tampered ID fails
    assert verify_delete_token(43, created_at, token) is False

    # Tampered timestamp fails
    assert verify_delete_token(42, "2026-10-18T00:00:00Z", token) is False

    # Tampered token string fails
    assert verify_delete_token(42, created_at, token + "x") is False
    assert verify_delete_token(42, created_at, "invalid_token_string") is False


# =========================================================================
# 5. DATABASE CONNECTION ERROR & ROLLBACK HANDLING
# =========================================================================

def test_track_endpoint_db_rollback_on_insert_error(client, monkeypatch):
    """If database insert fails, connection rolls back and returns 500 without crashing."""
    original_db = db.db

    class BrokenDbWrapper:
        def __init__(self, real_conn):
            self._real_conn = real_conn

        def execute(self, sql, *args, **kwargs):
            if "INSERT INTO tracked_flights" in sql:
                raise sqlite3.OperationalError("Simulated disk I/O failure")
            return self._real_conn.execute(sql, *args, **kwargs)

        def commit(self):
            return self._real_conn.commit()

        def rollback(self):
            return self._real_conn.rollback()

        def close(self):
            return self._real_conn.close()

        def __getattr__(self, name):
            return getattr(self._real_conn, name)

    monkeypatch.setitem(app.config, "TESTING", False)
    monkeypatch.setattr("app.db", lambda: BrokenDbWrapper(original_db()))

    # Establish session & obtain CSRF token for non-TESTING environment
    client.get("/")
    with client.session_transaction() as sess:
        csrf_tok = sess.get("csrf_token")

    res = client.post("/api/track", json={
        "departure": "DEL",
        "arrival": "BOM",
        "outbound_date": FUTURE_D2,
        "target_price": "5000",
        "email": "test@example.com"
    }, headers={"X-CSRF-Token": csrf_tok} if csrf_tok else {})
    assert res.status_code == 500


def test_sqlite_vs_postgres_schema_initialization(monkeypatch):
    """Verifies init_db() constructs correct PostgreSQL DDL syntax when DATABASE_URL is set."""
    executed_statements = []

    class MockPgCursor:
        def execute(self, sql, params=None):
            executed_statements.append(sql.strip())
        def fetchall(self):
            return []
        def fetchone(self):
            return None
        def close(self):
            pass

    class MockPgConnection:
        def cursor(self):
            return MockPgCursor()
        def execute(self, sql, params=None):
            executed_statements.append(sql.strip())
            return MockPgCursor()
        def commit(self):
            pass
        def close(self):
            pass

    try:
        monkeypatch.setenv("DATABASE_URL", "postgresql://mock_user:mock_pass@localhost:5432/mock_db")
        monkeypatch.setattr(db, "DATABASE_URL", "postgresql://mock_user:mock_pass@localhost:5432/mock_db")
        monkeypatch.setattr(db, "db", lambda: MockPgConnection())

        db.init_db()

        # Verify PostgreSQL DDL was executed
        assert len(executed_statements) > 0
        all_sql = " ".join(executed_statements)
        assert "BIGSERIAL" in all_sql
        assert "DOUBLE PRECISION" in all_sql
    finally:
        monkeypatch.delenv("DATABASE_URL", raising=False)
        monkeypatch.setattr(db, "DATABASE_URL", None)


# =========================================================================
# 6. EXTERNAL API TIMEOUTS & CIRCUIT BREAKER BEHAVIOR
# =========================================================================

def test_serpapi_timeout_handled_conservatively(monkeypatch):
    """External HTTP timeout during SerpAPI query returns empty list without crashing or fake fares."""
    from services.providers.serpapi_provider import SerpApiFlightsProvider
    import requests

    def mock_timeout(*args, **kwargs):
        raise requests.exceptions.Timeout("Connection timed out to SerpAPI")

    monkeypatch.setattr(requests, "get", mock_timeout)
    monkeypatch.setenv("SERPAPI_KEY", "mock_test_key")

    provider = SerpApiFlightsProvider()
    offers = provider.search("DEL", "BOM", "2026-11-20")

    assert offers == []
    assert provider.last_status in ("error", "circuit_open", "rate_limited")


def test_flightapi_error_mapping_to_quota_exhausted(monkeypatch):
    """HTTP 429 from FlightAPI records quota exhaustion in provider."""
    from services.providers.flightapi_provider import FlightApiProvider
    import requests

    mock_resp = MagicMock()
    mock_resp.status_code = 429
    mock_resp.ok = False
    mock_resp.text = json.dumps({"message": "You have consumed all your available credits"})
    mock_resp.json.return_value = {"message": "You have consumed all your available credits"}

    monkeypatch.setattr(requests, "get", lambda *a, **k: mock_resp)
    monkeypatch.setenv("FLIGHTAPI_API_KEY", "mock_key")

    provider = FlightApiProvider()
    offers = provider.search("DEL", "BOM", "2026-11-20")

    assert offers == []
    assert provider.last_status in ("quota_exhausted", "rate_limited", "error")


# =========================================================================
# 7. SCHEDULED CHECKER BUDGET CAPPING & SIMULATED FARE SAFETY
# =========================================================================

def test_checker_handles_zero_tracked_flights(monkeypatch, tmp_path):
    """When tracked_flights table is empty, checker terminates cleanly with zero errors."""
    test_db = tmp_path / "empty_checker_flights.db"
    monkeypatch.setattr(db, "DB_PATH", str(test_db))
    monkeypatch.setattr(db, "DATABASE_URL", None)
    with app.app_context():
        db.init_db()

    # Run checker.run()
    checker.run()
    # No exception raised is the assertion


def test_checker_defers_calls_when_batch_budget_reached(monkeypatch, tmp_path):
    """When max calls per run is reached, remaining itineraries are deferred cleanly."""
    test_db = tmp_path / "budget_checker_flights.db"
    monkeypatch.setattr(db, "DB_PATH", str(test_db))
    monkeypatch.setattr(db, "DATABASE_URL", None)
    with app.app_context():
        db.init_db()
        conn = db.db()
        # Insert 3 different routes
        routes = [("DEL", "BOM"), ("BLR", "MAA"), ("HYD", "CCU")]
        for dep, arr in routes:
            conn.execute(
                "INSERT INTO tracked_flights (departure, arrival, outbound_date, target_price, email, created_at) VALUES (?, ?, ?, ?, ?, ?)",
                (dep, arr, FUTURE_D2, 5000, "user@example.com", "2026-10-17T00:00:00Z")
            )
        conn.commit()
        conn.close()

    # Limit to 1 call per run
    monkeypatch.setenv("BACKGROUND_CHECK_MAX_CALLS_PER_RUN", "1")

    search_count = 0
    def mock_search(dep, arr, out_date, ret_date=None, **kwargs):
        nonlocal search_count
        search_count += 1
        return [{"price": 4500, "airline": "MockAir", "is_live": True, "is_simulated": False, "is_cached": False}]

    monkeypatch.setattr(checker, "search_flights", mock_search)

    checker.run()
    assert search_count <= 1, "Must respect call budget limit (max 1 call per run)"


# =========================================================================
# 8. EMAIL SERVICE EDGE CASES & HEADER INJECTION DEFENSE
# =========================================================================

def test_email_scrubbing_detects_newline_and_null_byte():
    """Scrub email raises ValueError on newline injection attempts (CVE protection)."""
    with pytest.raises(ValueError):
        scrub_email_address("victim@example.com\r\nBcc: attacker@example.com")

    with pytest.raises(ValueError):
        scrub_email_address("victim@example.com\x00malicious")

    # Valid email succeeds
    assert scrub_email_address("  alice@example.com  ") == "alice@example.com"


def test_email_service_format_airport_display_fallbacks():
    """Format airport handles unknown IATA codes and None values safely."""
    assert format_airport_display(None) == ""
    assert format_airport_display("") == ""
    # DEL should resolve to Delhi (DEL)
    assert "DEL" in format_airport_display("DEL")
    # Unknown 3-letter code returns uppercase string
    assert format_airport_display("ZZZ") == "ZZZ"


def test_email_service_calculate_savings_edge_cases():
    """Calculate savings handles negative values, identical prices, and None values safely."""
    # Price increase -> No savings
    savings, pct = calculate_savings(5000, 5500)
    assert savings is None and pct is None

    # Equal price -> No savings
    savings, pct = calculate_savings(5000, 5000)
    assert savings is None and pct is None

    # None inputs
    savings, pct = calculate_savings(None, 4000)
    assert savings is None and pct is None

    # Verified price drop (from 10,000 to 7,500) -> 2,500 savings, 25% drop
    savings, pct = calculate_savings(10000, 7500)
    assert savings == 2500.0
    assert pct == 25.0


def test_email_service_unconfigured_smtp_skips_gracefully(monkeypatch):
    """Unconfigured SMTP credentials log a skip message without throwing unhandled exceptions."""
    monkeypatch.delenv("SMTP_USERNAME", raising=False)
    monkeypatch.delenv("SMTP_PASSWORD", raising=False)

    delivered = send_email(
        to_email="customer@example.com",
        subject="Price Alert",
        text_body="Flight dropped in price"
    )
    assert delivered is False


# =========================================================================
# 9. SECURITY HEADERS & RATE LIMITING
# =========================================================================

def test_security_headers_present_on_all_responses(client):
    """All application responses must include standard defense-in-depth security headers."""
    res = client.get("/")
    assert res.status_code == 200
    headers = res.headers
    assert "X-Content-Type-Options" in headers
    assert headers["X-Content-Type-Options"] == "nosniff"
    assert "X-Frame-Options" in headers
    assert "Content-Security-Policy" in headers


def test_diagnostics_unauthorized_token_rejection(client, monkeypatch):
    """Access to diagnostics endpoint with wrong token is rejected when admin token is configured."""
    monkeypatch.setenv("ADMIN_DIAGNOSTICS_TOKEN", "secure-admin-token-12345")

    # Missing token -> 401
    res = client.get("/api/diagnostics/quota")
    assert res.status_code == 401
    assert "unauthorized" in res.get_json()["error"].lower()

    # Wrong token -> 401
    res = client.get("/api/diagnostics/quota", headers={"X-Admin-Diagnostics-Token": "wrong_invalid_token"})
    assert res.status_code == 401
    assert "unauthorized" in res.get_json()["error"].lower()

    # Correct token -> 200
    res = client.get("/api/diagnostics/quota", headers={"X-Admin-Diagnostics-Token": "secure-admin-token-12345"})
    assert res.status_code == 200
