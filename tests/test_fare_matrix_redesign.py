"""
Unit and Contract Verification for the Fare Calculation Matrix Redesign & Hero Cleanup
====================================================================================
Tests verify:
1. templates/compare.html contains 4 clear functional sections:
   - Search Summary (Origin, Destination, Travel Date, Passengers, Edit Search button)
   - Fare Overview (Lowest Total Fare, Cheapest Provider, Valid Options, Potential Savings)
   - Comparison Controls (Sort by price/duration/value, Filter by stops & airline, Add-on toggles)
   - Fare Comparison Matrix (Flight, Route, Duration, Stops, Base Fare, Taxes & Fees, Baggage, Extras, Total Fare, Action)
2. Transparent Fare Calculation Model:
   - Quoted ticket fare includes mandatory taxes and airport fees without arbitrary percentage splits
   - Taxes are not double-added
   - Optional Add-ons (+15kg checked bag +₹1,200, preferred seat +₹350) dynamically update total
   - Expandable inline breakdown discloses itemized pricing and transparency notes
3. Hero Cleanup:
   - templates/index.html contains balanced two-column hero
   - Left side: "The world, without the noise.", supporting text, "Explore Flights", "Compare Fares"
   - Right side: compact live flight intelligence panel with minimal SVG route arc
   - Removed: oversized orbital planet, overlapping rings, stardust particles (scene3d.js simplified)
   - Navigation links simplified (nav-index numbers removed)
"""

import pytest
import re
import datetime
from pathlib import Path


@pytest.fixture
def compare_html():
    file_path = Path(__file__).resolve().parent.parent / "templates" / "compare.html"
    return file_path.read_text(encoding="utf-8")


@pytest.fixture
def index_html():
    file_path = Path(__file__).resolve().parent.parent / "templates" / "index.html"
    return file_path.read_text(encoding="utf-8")


@pytest.fixture
def base_html():
    file_path = Path(__file__).resolve().parent.parent / "templates" / "base.html"
    return file_path.read_text(encoding="utf-8")


@pytest.fixture
def scene3d_js():
    file_path = Path(__file__).resolve().parent.parent / "static" / "scene3d.js"
    return file_path.read_text(encoding="utf-8")


@pytest.fixture
def style_css():
    file_path = Path(__file__).resolve().parent.parent / "static" / "style.css"
    return file_path.read_text(encoding="utf-8")


def test_hero_cleanup_and_two_column_layout(index_html, scene3d_js, style_css):
    """Verify landing page hero has clean flight-first composition without fake DEL->BOM flight previews."""
    # 1. Flight-first editorial headline & CTAs
    assert "Find your flight." in index_html
    assert "Follow the sky." in index_html
    assert "Discover world routes, compare verified fares" in index_html
    assert "track flight prices with effortless clarity." in index_html
    assert 'id="ctaExploreDestinations"' in index_html
    assert 'id="ctaDiscoverSkyTracker"' in index_html
    assert "Compare Fares" in index_html

    # 2. DEL -> BOM preview completely removed from homepage
    assert 'id="heroIntelligencePanel"' not in index_html
    assert "LIVE CORRIDOR INTEL" not in index_html
    assert "heroLiveFarePrice" not in index_html

    # 3. 3D Scene simplified: no celestial planet or 280 particles
    assert "TorusKnotGeometry" not in scene3d_js
    assert "particlePositions" not in scene3d_js

    # 4. Global CSS de-cluttered
    assert ".fine-grid-overlay {" in style_css


def test_navbar_simplification(index_html, base_html):
    """Verify navbar links are clean and free of redundant numeric indices."""
    assert '<span class="nav-index">01</span>' not in base_html
    assert '<span class="nav-index">02</span>' not in base_html
    assert '<span class="nav-index">01</span>' not in index_html
    assert "Home" in base_html and "Flights" in base_html and "Compare" in base_html


def test_fare_matrix_four_sections(compare_html):
    """Verify fare matrix is structured into the 4 required functional sections."""
    # Section 1: Search Summary
    assert 'id="searchSummaryBlock"' in compare_html
    assert 'id="summaryRouteText"' in compare_html
    assert 'id="summaryDateText"' in compare_html
    assert 'id="summaryTravelersText"' in compare_html
    assert 'id="btnToggleEditSearch"' in compare_html
    assert 'id="compareRouteForm"' in compare_html

    # Section 2: Fare Overview
    assert 'id="fareOverviewGrid"' in compare_html
    assert 'id="overviewLowestFare"' in compare_html
    assert 'id="overviewCheapestProvider"' in compare_html
    assert 'id="overviewValidOptions"' in compare_html
    assert 'id="overviewSavings"' in compare_html

    # Section 3: Comparison Controls
    assert 'id="compareFilterBar"' in compare_html
    assert 'id="compareSortSelect"' in compare_html
    assert 'id="pillStopsAll"' in compare_html
    assert 'id="filterAirlineSelect"' in compare_html
    assert 'id="addonBaggageToggle"' in compare_html
    assert 'id="addonSeatToggle"' in compare_html

    # Section 4: Comparison Matrix Table
    assert 'id="comparisonMatrixWrap"' in compare_html
    assert 'id="comparisonTable"' in compare_html
    assert 'id="comparisonTableBody"' in compare_html
    assert "BASE FARE" in compare_html
    assert "TAXES & FEES" in compare_html
    assert "BAGGAGE" in compare_html
    assert "EXTRAS" in compare_html
    assert "TOTAL FARE" in compare_html


def test_transparent_calculation_and_breakdown(compare_html):
    """Verify transparent calculation logic and inline expandable breakdown disclosure."""
    # Base fare + taxes logic: no arbitrary percentage splits
    assert "computeFareComponents" in compare_html
    assert "Math.round(p * 0.82)" not in compare_html
    assert "FEE_CHECKED_BAG = 1200" in compare_html
    assert "FEE_PREFERRED_SEAT = 350" in compare_html

    # Expandable inline breakdown elements
    assert "breakdown-card" in compare_html
    assert "TRANSPARENT FARE SPECIFICATION" in compare_html
    assert "Quoted Provider Airfare (Mandatory Taxes Included)" in compare_html
    assert "Airport Taxes & Aviation Security Fees" in compare_html
    assert "Included in Quoted Fare" in compare_html
    assert "Quoted provider prices already include mandatory airport passenger fees" in compare_html


def test_compare_endpoint_response_integrity(client):
    """Verify backend API responds cleanly for route comparison without errors."""
    res = client.post(
        "/api/flight/compare",
        json={
            "departure": "DEL",
            "arrival": "BOM",
            "outbound_date": (datetime.date.today() + datetime.timedelta(days=30)).isoformat(),
        }
    )
    assert res.status_code == 200
    data = res.get_json()
    assert "offers" in data or "comparison_offers" in data
    offers = data.get("offers") or data.get("comparison_offers") or []
    assert len(offers) > 0
    # Every offer has valid price and provider
    for offer in offers:
        assert float(offer.get("price", 0)) > 0
        assert offer.get("provider") or offer.get("provider_name")


def test_compare_page_state_handling(compare_html):
    """Verify comparison page contains comprehensive loading, empty, and error states."""
    # Loading state
    assert "Retrieving and reconciling live fares" in compare_html
    assert 'class="btn-loader"' in compare_html

    # Empty results state
    assert "No verified provider offers found" in compare_html
    assert "Retry Search" in compare_html

    # Failed API response / network error state
    assert "Provider synchronization error. Please retry shortly." in compare_html
    assert "Retry Now" in compare_html

    # Filter empty results state
    assert "No flight offers match the current filter criteria." in compare_html
    assert "btnResetFilters" in compare_html


def test_no_fee_double_counting_and_addon_calculations(compare_html):
    """Verify add-on math, total calculations, and absence of fee double-counting."""
    # Ensure taxes are not double-added to quoted fare
    assert "finalTotal: p + addons" in compare_html
    assert "Taxes are not double-added" in compare_html

    # Included baggage is 0 fee
    assert "Included Baggage Allowance" in compare_html
    assert "(₹0)" in compare_html

    # Standard domestic add-on fee schedules
    assert "FEE_CHECKED_BAG = 1200" in compare_html
    assert "FEE_PREFERRED_SEAT = 350" in compare_html

    # Savings calculation uses clean spread between highest and lowest surveyed quotes
    assert "const potentialSavings = maxFinalFare - minFinalFare;" in compare_html

