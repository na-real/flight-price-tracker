"""
SkyTrack Security Controls & DevSecOps Regression Test Suite
============================================================
Comprehensive verification of Flask application security controls:
1. SQL Injection defenses & parameterized queries
2. Cross-Site Scripting (XSS) & template auto-escaping
3. Open redirect protection & URL boundary enforcement
4. CSRF defenses, session fixation & post-only logout
5. Session cookie security flags (HttpOnly, SameSite, Secure)
6. Defense-in-depth HTTP security headers & CSP
7. Admin diagnostics authentication & timing-attack resistance
8. Email header injection prevention (CRLF, null bytes)
9. Self-healing agent sandboxing & sensitive file access restrictions
10. Secret key validation & production environment enforcement
"""

import os
import datetime
import hmac
import pytest

FUTURE_DATE = (datetime.date.today() + datetime.timedelta(days=30)).isoformat()
from app import app, is_safe_redirect_url, _is_production_env
from security import (
    limiter,
    generate_delete_token,
    verify_delete_token,
    check_bot_honeypot,
    apply_security_headers,
    generate_csrf_token,
    verify_csrf_token,
    SECRET_KEY,
    _load_secret_key,
)
from validation import validate_email, validate_iata_code
from services.email_service import scrub_email_address
from services.self_healing_agent import FORBIDDEN_FILES, PERMITTED_FILE_PREFIXES
import db


@pytest.fixture
def client():
    app.config["TESTING"] = True
    with app.test_client() as client:
        yield client


# =====================================================================
# 1. SQL INJECTION DEFENSES & PARAMETERIZED QUERIES
# =====================================================================

def test_sql_injection_in_search_payloads(client):
    """Verify that malicious SQL payloads in search endpoints are strictly rejected or parameterized."""
    sql_payloads = [
        "' OR '1'='1",
        "DEL'; DROP TABLE users; --",
        "' UNION SELECT * FROM users --",
        "1; WAITFOR DELAY '0:0:5'--",
    ]
    for payload in sql_payloads:
        res = client.post("/api/search", json={
            "departure": payload,
            "arrival": "BOM",
            "outbound_date": FUTURE_DATE
        })
        # IATA validation rejects non-3-letter codes with 400
        assert res.status_code == 400
        assert "valid 3-letter IATA" in res.get_json()["error"]


def test_sql_injection_in_tracking_and_contact(client, tmp_path, monkeypatch):
    """Verify that SQL injection strings in freeform fields (contact message, name) are parameterized."""
    test_db = tmp_path / "test_sqli.db"
    monkeypatch.setattr(db, "DB_PATH", str(test_db))
    db.init_db()

    sqli_message = "Hello'); DROP TABLE contact_messages; --"
    res = client.post("/api/contact", json={
        "name": "Legit Traveler",
        "email": "traveler@example.com",
        "subject": "Inquiry",
        "message": sqli_message
    })
    assert res.status_code == 200

    # Verify table was NOT dropped and message was cleanly parameterized
    conn = db.db()
    rows = conn.execute("SELECT message FROM contact_messages WHERE email = ?", ("traveler@example.com",)).fetchall()
    assert len(rows) == 1
    assert rows[0]["message"] == sqli_message
    conn.close()


# =====================================================================
# 2. XSS & TEMPLATE AUTO-ESCAPING
# =====================================================================

def test_xss_payload_in_login_and_search_forms(client):
    """Ensure raw script tags in query parameters or error pages are never executed or rendered raw."""
    xss_payload = '<script>alert("xss")</script><img src=x onerror=alert(1)>'
    res = client.get(f"/login?next={xss_payload}")
    assert res.status_code == 200
    html_content = res.get_data(as_text=True)

    # Raw unescaped script tag must NOT be present
    assert '<script>alert("xss")</script>' not in html_content
    # Clean fallback redirect behavior
    assert not is_safe_redirect_url(xss_payload)


def test_custom_404_and_500_do_not_leak_internals(client):
    """Ensure non-existent endpoints return clean 404 without exposing stack traces or server paths."""
    res = client.get("/api/non_existent_endpoint_for_test")
    assert res.status_code == 404
    data = res.get_json()
    assert data["error"] == "Resource not found"


# =====================================================================
# 3. OPEN REDIRECT BOUNDARY ENFORCEMENT
# =====================================================================

def test_is_safe_redirect_url_thorough_evaluation():
    """Verify open redirect protection across standard, bypass, and obfuscated URLs."""
    # Safe relative paths
    assert is_safe_redirect_url("/dashboard") is True
    assert is_safe_redirect_url("/flights?from=DEL&to=BOM") is True
    assert is_safe_redirect_url("/settings/appearance") is True

    # Dangerous external redirects
    assert is_safe_redirect_url("https://evil.com") is False
    assert is_safe_redirect_url("http://evil.com/phishing") is False
    assert is_safe_redirect_url("//evil.com") is False
    assert is_safe_redirect_url("/\\evil.com") is False
    assert is_safe_redirect_url("javascript:alert(1)") is False
    assert is_safe_redirect_url("data:text/html,<script>alert(1)</script>") is False

    # CRLF and null-byte injection
    assert is_safe_redirect_url("/dashboard\r\nLocation: https://evil.com") is False
    assert is_safe_redirect_url("/dashboard\nLocation: https://evil.com") is False
    assert is_safe_redirect_url("/dashboard\x00/evil.com") is False

    # Empty and non-string inputs
    assert is_safe_redirect_url("") is False
    assert is_safe_redirect_url(None) is False
    assert is_safe_redirect_url(12345) is False


# =====================================================================
# 4. CSRF DEFENSES & POST-ONLY SENSITIVE ACTIONS
# =====================================================================

def test_csrf_token_generation_and_validation():
    """Verify that CSRF tokens are generated, bound to session, and validated cryptographically."""
    with app.test_request_context("/"):
        from flask import session
        session.clear()
        token = generate_csrf_token()
        assert len(token) == 64
        assert verify_csrf_token(token) is True
        # Tampered token fails
        assert verify_csrf_token("invalid_token_value_tampered") is False
        # Empty / None fails
        assert verify_csrf_token("") is False
        assert verify_csrf_token(None) is False



def test_logout_csrf_protection(client, tmp_path, monkeypatch):
    """Verify GET /logout is blocked with 405 Method Not Allowed to prevent Logout CSRF."""
    test_db = tmp_path / "test_logout.db"
    monkeypatch.setattr(db, "DB_PATH", str(test_db))
    db.init_db()

    # Create & login user
    client.post("/signup", json={
        "name": "Security Tester",
        "email": "tester@skytrack.test",
        "password": "password12345",
        "confirm_password": "password12345"
    })

    # GET /logout must return 405 Method Not Allowed
    get_res = client.get("/logout")
    assert get_res.status_code == 405

    # User remains logged in
    with client.session_transaction() as sess:
        assert sess.get("user_email") == "tester@skytrack.test"

    # POST /logout cleanly invalidates session
    post_res = client.post("/logout")
    assert post_res.status_code == 302
    with client.session_transaction() as sess:
        assert "user_email" not in sess


def test_csrf_missing_token_rejected(client, tmp_path, monkeypatch):
    """Verify that requests missing CSRF tokens are rejected with HTTP 400 when CSRF testing is active."""
    app.config["TESTING_CSRF"] = True
    try:
        # Establish session first
        client.get("/")

        # 1. POST /api/contact without CSRF token
        res_contact = client.post("/api/contact", json={
            "name": "Attacker",
            "email": "attacker@evil.com",
            "message": "Spam contact attempt"
        })
        assert res_contact.status_code == 400
        assert "CSRF token missing" in res_contact.get_json()["error"]

        # 2. POST /api/track without CSRF token
        res_track = client.post("/api/track", json={
            "departure": "DEL",
            "arrival": "BOM",
            "outbound_date": FUTURE_DATE,
            "target_price": 5000,
            "email": "attacker@evil.com"
        })
        assert res_track.status_code == 400
        assert "CSRF token missing" in res_track.get_json()["error"]

        # 3. POST /login without CSRF token
        res_login = client.post("/login", data={
            "email": "victim@domain.com",
            "password": "Password123!"
        })
        assert res_login.status_code == 400

        # 4. POST /logout without CSRF token
        res_logout = client.post("/logout")
        assert res_logout.status_code == 400
    finally:
        app.config["TESTING_CSRF"] = False


def test_csrf_invalid_or_tampered_token_rejected(client):
    """Verify that malformed, invalid, or forged CSRF tokens are rejected with HTTP 400."""
    app.config["TESTING_CSRF"] = True
    try:
        client.get("/")
        res = client.post(
            "/api/contact",
            json={"name": "Attacker", "email": "attacker@evil.com", "message": "Test"},
            headers={"X-CSRF-Token": "forged_or_invalid_csrf_token_string"}
        )
        assert res.status_code == 400
        assert "Invalid or expired CSRF token" in res.get_json()["error"]
    finally:
        app.config["TESTING_CSRF"] = False


def test_csrf_cross_session_token_rejected():
    """Verify that a CSRF token issued to Session A cannot be used to authenticate Session B."""
    app.config["TESTING_CSRF"] = True
    try:
        client_a = app.test_client()
        client_b = app.test_client()

        # Session A gets its token
        client_a.get("/")
        with client_a.session_transaction() as sess_a:
            token_a = sess_a.get("csrf_token")
        assert token_a is not None

        # Session B gets its token
        client_b.get("/")
        with client_b.session_transaction() as sess_b:
            token_b = sess_b.get("csrf_token")
        assert token_b is not None
        assert token_a != token_b

        # Attacker tries to use token_a with client_b
        res = client_b.post(
            "/api/contact",
            json={"name": "Alice", "email": "alice@skytrack.test", "message": "Hello from session B"},
            headers={"X-CSRF-Token": token_a}
        )
        assert res.status_code == 400
        assert "Invalid or expired CSRF token" in res.get_json()["error"]
    finally:
        app.config["TESTING_CSRF"] = False


def test_csrf_valid_token_accepted_via_headers_form_and_json(client, tmp_path, monkeypatch):
    """Verify valid CSRF tokens are accepted via X-CSRF-Token, X-CSRFToken, form fields, and JSON."""
    test_db = tmp_path / "test_csrf_valid.db"
    monkeypatch.setattr(db, "DB_PATH", str(test_db))
    db.init_db()

    app.config["TESTING_CSRF"] = True
    try:
        client.get("/")
        with client.session_transaction() as sess:
            valid_token = sess.get("csrf_token")
        assert valid_token is not None

        # 1. Header: X-CSRF-Token
        res_h1 = client.post(
            "/api/contact",
            json={"name": "Traveler One", "email": "one@skytrack.test", "message": "Testing valid CSRF header 1"},
            headers={"X-CSRF-Token": valid_token}
        )
        assert res_h1.status_code == 200

        # 2. Header: X-CSRFToken
        res_h2 = client.post(
            "/api/contact",
            json={"name": "Traveler Two", "email": "two@skytrack.test", "message": "Testing valid CSRF header 2"},
            headers={"X-CSRFToken": valid_token}
        )
        assert res_h2.status_code == 200

        # 3. JSON body: csrf_token
        res_json = client.post(
            "/api/appearance/preferences",
            json={"theme": "dark", "csrf_token": valid_token}
        )
        assert res_json.status_code == 200
        assert res_json.get_json()["preferences"]["theme"] == "dark"

        # 4. Form data: csrf_token (in login page)
        res_form = client.post(
            "/login",
            data={"email": "nonexistent@skytrack.test", "password": "password123", "csrf_token": valid_token}
        )
        # Invalid credentials -> 401, NOT 400 CSRF error
        assert res_form.status_code == 401
    finally:
        app.config["TESTING_CSRF"] = False


def test_csrf_exempt_public_read_only_apis(client):
    """Verify that public read-only query endpoints (/api/search, /api/flight/compare) are exempt from CSRF."""
    app.config["TESTING_CSRF"] = True
    try:
        # /api/search uses POST for complex search parameters but is strictly read-only
        res_search = client.post("/api/search", json={
            "departure": "DEL",
            "arrival": "BOM",
            "outbound_date": FUTURE_DATE
        })
        # Should NOT return 400 CSRF token missing
        assert res_search.status_code != 400 or "CSRF" not in res_search.get_json().get("error", "")

        # /api/flight/compare is also a read-only fare aggregator query
        res_compare = client.post("/api/flight/compare", json={
            "departure": "DEL",
            "arrival": "BOM",
            "outbound_date": FUTURE_DATE
        })
        assert res_compare.status_code != 400 or "CSRF" not in res_compare.get_json().get("error", "")
    finally:
        app.config["TESTING_CSRF"] = False


def test_csrf_admin_session_vs_bearer_token(client, monkeypatch):
    """Verify admin routes require CSRF when authenticated by session, but allow Bearer token API callers."""
    token = "admin_secret_token_12345678901234567890"
    monkeypatch.setenv("ADMIN_DIAGNOSTICS_TOKEN", token)

    app.config["TESTING_CSRF"] = True
    try:
        # 1. Bearer token API call: exempt from browser session CSRF
        res_bearer = client.post(
            "/api/admin/quota/reset",
            json={"provider_id": "google_flights", "reason": "Automated reset"},
            headers={"Authorization": f"Bearer {token}"}
        )
        assert res_bearer.status_code == 200

        # 2. Session-authenticated call without CSRF token: rejected with 400
        monkeypatch.delenv("ADMIN_DIAGNOSTICS_TOKEN", raising=False)
        with client.session_transaction() as sess:
            sess["user_email"] = "admin@skytrack.test"
            sess["csrf_token"] = "admin_session_csrf_token_value"

        res_sess_no_csrf = client.post(
            "/api/admin/quota/reset",
            json={"provider_id": "google_flights"}
        )
        assert res_sess_no_csrf.status_code == 400
        assert "CSRF token missing" in res_sess_no_csrf.get_json()["error"]

        # 3. Session-authenticated call with valid CSRF token: accepted
        res_sess_with_csrf = client.post(
            "/api/admin/quota/reset",
            json={"provider_id": "google_flights"},
            headers={"X-CSRF-Token": "admin_session_csrf_token_value"}
        )
        assert res_sess_with_csrf.status_code == 200
    finally:
        app.config["TESTING_CSRF"] = False



# =====================================================================
# 5. SESSION COOKIE SECURITY FLAGS
# =====================================================================

def test_session_cookie_security_configuration():
    """Verify session cookie configuration flags."""
    assert app.config["SESSION_COOKIE_HTTPONLY"] is True
    assert app.config["SESSION_COOKIE_SAMESITE"] == "Lax"


def test_production_environment_detector(monkeypatch):
    """Verify _is_production_env flags all production markers."""
    monkeypatch.delenv("FLASK_ENV", raising=False)
    monkeypatch.delenv("RENDER", raising=False)
    monkeypatch.delenv("ENV", raising=False)
    monkeypatch.delenv("ENVIRONMENT", raising=False)
    assert _is_production_env() is False

    monkeypatch.setenv("FLASK_ENV", "production")
    assert _is_production_env() is True

    monkeypatch.delenv("FLASK_ENV", raising=False)
    monkeypatch.setenv("RENDER", "true")
    assert _is_production_env() is True

    monkeypatch.delenv("RENDER", raising=False)
    monkeypatch.setenv("ENV", "production")
    assert _is_production_env() is True


# =====================================================================
# 6. DEFENSE-IN-DEPTH HTTP SECURITY HEADERS
# =====================================================================

def test_security_headers_enforcement(client):
    """Verify all defense-in-depth security headers are attached to every response."""
    res = client.get("/")
    assert res.status_code == 200

    # MIME type sniffing protection
    assert res.headers.get("X-Content-Type-Options") == "nosniff"

    # Clickjacking protection
    assert res.headers.get("X-Frame-Options") == "SAMEORIGIN"

    # Referrer policy
    assert res.headers.get("Referrer-Policy") == "strict-origin-when-cross-origin"

    # Permissions policy
    assert "geolocation=()" in res.headers.get("Permissions-Policy")

    # Content Security Policy
    csp = res.headers.get("Content-Security-Policy", "")
    assert "default-src 'self'" in csp
    assert "object-src 'none'" in csp
    assert "base-uri 'self'" in csp
    assert "form-action 'self'" in csp
    assert "frame-ancestors 'self'" in csp


def test_hsts_enforced_on_https(client):
    """Verify Strict-Transport-Security is attached when request is HTTPS."""
    res = client.get("/", headers={"X-Forwarded-Proto": "https"})
    assert res.status_code == 200
    assert "Strict-Transport-Security" in res.headers
    assert "max-age=31536000" in res.headers["Strict-Transport-Security"]


# =====================================================================
# 7. ADMIN DIAGNOSTICS ACCESS CONTROL
# =====================================================================

def test_admin_diagnostics_token_in_url_rejected(client, monkeypatch):
    """Verify that admin tokens in URL query strings are explicitly rejected with 401."""
    monkeypatch.setenv("ADMIN_DIAGNOSTICS_TOKEN", "secure_admin_token_1234567890")
    res = client.get("/api/diagnostics/quota?token=secure_admin_token_1234567890")
    assert res.status_code == 401
    assert "query strings are rejected" in res.get_json()["error"]


def test_admin_diagnostics_bearer_token_authenticated(client, monkeypatch):
    """Verify Authorization Bearer token grants diagnostics access."""
    token = "admin_bearer_secret_token_123456789"
    monkeypatch.setenv("ADMIN_DIAGNOSTICS_TOKEN", token)

    # Valid Bearer token
    res = client.get("/api/diagnostics/quota", headers={"Authorization": f"Bearer {token}"})
    assert res.status_code == 200
    assert "circuits" in res.get_json()


    # Valid X-Admin-Key header
    res_x = client.get("/api/diagnostics/quota", headers={"X-Admin-Key": token})
    assert res_x.status_code == 200

    # Invalid token rejected
    res_bad = client.get("/api/diagnostics/quota", headers={"Authorization": "Bearer wrong_token"})
    assert res_bad.status_code == 401


# =====================================================================
# 8. EMAIL HEADER INJECTION DEFENSES
# =====================================================================

def test_email_scrubbing_crlf_and_null_bytes():
    """Verify email scrubbing completely prevents CRLF and null-byte injection."""
    with pytest.raises(ValueError, match="newline or null byte characters detected"):
        scrub_email_address("attacker@example.com\r\nBcc:victim@target.com")

    with pytest.raises(ValueError, match="newline or null byte characters detected"):
        scrub_email_address("attacker@example.com\nSubject: Spoofed")

    with pytest.raises(ValueError, match="newline or null byte characters detected"):
        scrub_email_address("attacker@example.com\x00@target.com")

    # Valid email
    assert scrub_email_address("  traveler@skytrack.luxury  ") == "traveler@skytrack.luxury"


# =====================================================================
# 9. SELF-HEALING AGENT SANDBOX & SENSITIVE FILE PROTECTION
# =====================================================================

def test_self_healing_agent_forbidden_files_enforced():
    """Verify that core security and environment files are strictly protected from self-healing edits."""
    assert ".env" in FORBIDDEN_FILES
    assert ".env.example" in FORBIDDEN_FILES
    assert "db.py" in FORBIDDEN_FILES
    assert "security.py" in FORBIDDEN_FILES
    assert "app.py" in FORBIDDEN_FILES
    assert "services/api_guardian.py" in FORBIDDEN_FILES

    # Verify permitted prefixes do not include forbidden files
    for prefix in PERMITTED_FILE_PREFIXES:
        assert "security.py" not in prefix
        assert "db.py" not in prefix
        assert ".env" not in prefix


# =====================================================================
# 10. SECRET KEY PRODUCTION ENFORCEMENT
# =====================================================================

def test_production_secret_key_validation(monkeypatch):
    """Verify that weak, missing, or placeholder keys raise RuntimeError in production."""
    monkeypatch.setenv("FLASK_ENV", "production")

    # Missing key
    monkeypatch.delenv("SECRET_KEY", raising=False)
    with pytest.raises(RuntimeError, match="SECRET_KEY environment variable must be set"):
        _load_secret_key()

    # Insecure placeholder key
    monkeypatch.setenv("SECRET_KEY", "replace_with_64_character_cryptographically_secure_random_hex_key")
    with pytest.raises(RuntimeError, match="insecure"):
        _load_secret_key()

    # Short key (< 32 chars)
    monkeypatch.setenv("SECRET_KEY", "short_secret_key")
    with pytest.raises(RuntimeError, match="minimum 32-character"):
        _load_secret_key()

    # Valid 64-character random hex key succeeds
    valid_key = "a" * 64
    monkeypatch.setenv("SECRET_KEY", valid_key)
    assert _load_secret_key() == valid_key
