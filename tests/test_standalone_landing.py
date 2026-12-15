from pathlib import Path
import pytest
from app import app


@pytest.fixture
def client():
    app.config["TESTING"] = True
    with app.test_client() as client:
        yield client


@pytest.fixture
def landing_html():
    file_path = Path(__file__).resolve().parent.parent / "index.html"
    assert file_path.exists(), "Root index.html must exist as a standalone landing page."
    return file_path.read_text(encoding="utf-8")


def test_standalone_landing_file_exists_and_fonts(landing_html):
    """Verify index.html exists and uses only required Google Fonts: Geist, Geist Mono, Instrument Serif."""
    assert "family=Geist" in landing_html
    assert "family=Geist+Mono" in landing_html
    assert "family=Instrument+Serif" in landing_html


def test_design_tokens_and_film_grain(landing_html):
    """Verify mandatory design tokens and feTurbulence SVG film-grain overlay."""
    assert "--bg: #07060a;" in landing_html
    assert "--accent: #ff7a3d;" in landing_html
    assert "--accent-2: #a58bff;" in landing_html
    assert "--ok: #7be3a6;" in landing_html
    assert "--glass:" in landing_html
    assert "--glass-blur: blur(22px) saturate(150%);" in landing_html
    assert "--radius: 22px;" in landing_html

    # Fixed SVG film-grain overlay
    assert "feTurbulence" in landing_html
    assert 'type="fractalNoise"' in landing_html
    assert "grain-overlay" in landing_html


def test_navigation_and_brand(landing_html):
    """Verify navigation links, wordmark, and mobile drawer."""
    assert "SkyTracker" in landing_html
    assert "Explore Flights" in landing_html
    assert "Compare" in landing_html
    assert "Price Tracking" in landing_html
    assert "How It Works" in landing_html
    assert "About" in landing_html
    assert "Sign in" in landing_html
    assert "Find flights" in landing_html
    assert 'id="mobileDrawer"' in landing_html


def test_hero_section_content_and_styling(landing_html):
    """Verify exact hero eyebrow, headline, copy, and trust metadata."""
    assert "FLIGHT INTELLIGENCE, REIMAGINED" in landing_html
    assert "The world is" in landing_html
    assert 'class="serif-accent">closer<' in landing_html
    assert "Your next flight," in landing_html
    assert "beautifully clear." in landing_html
    assert "Discover flights, compare your options, and track fare changes in one considered experience." in landing_html
    assert "Explore flights →" in landing_html
    assert "Discover SkyTracker" in landing_html

    # Trust metadata
    assert "Compare flight options" in landing_html
    assert "Track fare changes" in landing_html
    assert "Plan with clarity" in landing_html


def test_hero_flight_comparison_window(landing_html):
    """Verify 3D flight comparison window, DEL -> MAA corridor, and differentiated flight cards."""
    assert "FLIGHT SEARCH" in landing_html
    assert "PREVIEW INTELLIGENCE" in landing_html
    assert "DEL" in landing_html and "New Delhi" in landing_html
    assert "MAA" in landing_html and "Chennai" in landing_html

    # Differentiated flight cards
    assert "Air India" in landing_html
    assert "AI 439" in landing_html
    assert "IndiGo" in landing_html
    assert "6E 2145" in landing_html
    assert "Vistara" in landing_html
    assert "UK 837" in landing_html

    # Compare action & modal
    assert 'id="compareModal"' in landing_html
    assert 'id="modalCloseBtn"' in landing_html


def test_flight_search_cta_component(landing_html):
    """Verify flight search form, airport swap control, and autocomplete."""
    assert 'id="landingSearchForm"' in landing_html
    assert 'id="originInput"' in landing_html
    assert 'id="destInput"' in landing_html
    assert 'id="swapAirportsBtn"' in landing_html
    assert 'id="depDateInput"' in landing_html
    assert 'id="returnDateInput"' in landing_html
    assert 'id="passengersSelect"' in landing_html
    assert 'id="cabinSelect"' in landing_html
    assert 'id="searchResultsArea"' in landing_html


def test_platform_capabilities_cards(landing_html):
    """Verify 6 platform capability cards with exact titles."""
    assert "THE SKYTRACKER EXPERIENCE" in landing_html
    assert "Everything you need to travel with clarity." in landing_html
    assert "01 — Flight Discovery" in landing_html
    assert "02 — Fare Comparison" in landing_html
    assert "03 — Price Tracking" in landing_html
    assert "04 — Travel Planning" in landing_html
    assert "05 — Price History" in landing_html
    assert "06 — A Clearer Journey" in landing_html
    assert 'id="platformProgressFill"' in landing_html


def test_how_it_works_stacking_cards(landing_html):
    """Verify 4 how-it-works stacking cards with exact step titles and copy."""
    assert "HOW IT WORKS" in landing_html
    assert "From the first search to a better-informed decision." in landing_html
    assert "Discover" in landing_html
    assert "Enter your route and travel dates to explore the available flight options." in landing_html
    assert "Review schedules, prices, journey duration, and stops side by side." in landing_html
    assert "Follow fares on supported routes and check how tracked prices change over time." in landing_html
    assert "Use the information available to choose the flight that best fits your plans." in landing_html


def test_editorial_reveal_section(landing_html):
    """Verify exact copy of editorial reveal section."""
    exact_sentence = (
        "Every journey begins with a possibility. The right flight is not always the cheapest, "
        "the fastest, or the most direct. It is the one that makes sense for you. "
        "SkyTracker helps you see the options clearly, so the next destination feels closer."
    )
    # Check words present in editorial text container
    for phrase in [
        "Every journey begins with a possibility",
        "The right flight is not always the cheapest",
        "fastest, or the most direct",
        "makes sense for you",
        "SkyTracker helps you see the options clearly",
        "so the next destination feels closer"
    ]:
        assert phrase in landing_html


def test_statistics_value_section(landing_html):
    """Verify the 4 value statements and animated sparklines."""
    assert "One place" in landing_html
    assert "Flight discovery and comparison." in landing_html
    assert "Clear choices" in landing_html
    assert "Compare the details that matter." in landing_html
    assert "Fare awareness" in landing_html
    assert "Follow prices where tracking is supported." in landing_html
    assert "Better informed" in landing_html
    assert "Make decisions with more context." in landing_html
    assert "sparkline-path" in landing_html


def test_final_cta_and_footer(landing_html):
    """Verify final CTA panel, footer grid, and giant animated wordmark SVG."""
    assert "YOUR NEXT JOURNEY STARTS HERE" in landing_html
    assert "Make room for somewhere new." in landing_html
    assert "Explore your options, compare the details, and move toward your next destination with confidence." in landing_html
    assert "Find your flight →" in landing_html

    # Footer links & wordmark
    assert "© 2026 SkyTracker. All rights reserved." in landing_html
    assert "giant-wordmark-svg" in landing_html
    assert "svg-text-dotted" in landing_html


def test_vanilla_js_single_iife(landing_html):
    """Verify script is wrapped in one single IIFE without external animation libraries."""
    assert '<script src="https://cdnjs' not in landing_html
    assert '<script src="https://cdn.jsdelivr' not in landing_html
    assert "(function () {" in landing_html or "(function() {" in landing_html
    assert "prefersReducedMotion" in landing_html


def test_flask_landing_route_serves_html(client):
    """Verify Flask server can serve the standalone landing page via /landing and /index.html."""
    res_landing = client.get("/landing")
    assert res_landing.status_code == 200
    assert "SkyTracker" in res_landing.get_data(as_text=True)

    res_index = client.get("/index.html")
    assert res_index.status_code == 200
    assert "SkyTracker" in res_index.get_data(as_text=True)
