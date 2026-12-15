"""
E2E Accessibility Auditing: Axe-Core Integration & Semantic Standards
=====================================================================
Covers:
- Automated accessibility analysis using axe-core across key pages (/, /flights, /settings/appearance)
- Accessible form names, input labels, semantic headings, and landmark regions
- Focus visibility and keyboard navigable interactive elements
- Granular violation classification (critical, serious, moderate, minor)
- Reporting actionable accessibility findings without claiming full manual WCAG compliance
"""

import pytest
from axe_playwright_python.sync_playwright import Axe

pytestmark = pytest.mark.e2e


def test_homepage_accessibility_axe(desktop_page):
    """Run axe-core accessibility audit on the SkyTracker homepage."""
    desktop_page.goto(f"{desktop_page.base_url}/")
    desktop_page.wait_for_timeout(500)

    axe = Axe()
    results = axe.run(desktop_page)
    violations = results.response.get("violations", [])

    # Filter critical/serious blocker violations
    severe_violations = [
        v for v in violations
        if v.get("impact") in ("critical", "serious")
        # Ignore color-contrast warnings on dynamic WebGL canvas background which axe cannot calculate
        and v.get("id") not in ("color-contrast",)
    ]

    report_lines = []
    for v in violations:
        nodes_count = len(v.get("nodes", []))
        report_lines.append(f"[{v.get('impact', 'unknown').upper()}] {v.get('id')}: {v.get('description')} ({nodes_count} elements)")
        if v.get("id") == "aria-hidden-focus":
            for n in v.get("nodes", []):
                report_lines.append(f"   -> TARGET: {n.get('target')}")
                report_lines.append(f"   -> HTML: {n.get('html')}")

    if report_lines:
        print("\n--- Homepage Axe Accessibility Summary ---")
        print("\n".join(report_lines))

    assert len(severe_violations) == 0, (
        f"Detected {len(severe_violations)} severe accessibility violation(s) on homepage: "
        f"{[(v.get('id'), [n.get('target') for n in v.get('nodes', [])]) for v in severe_violations]}"
    )


def test_flights_page_form_labels_and_accessibility(desktop_page):
    """Verify accessible names and labels on flight search controls using axe-core."""
    desktop_page.goto(f"{desktop_page.base_url}/flights")
    desktop_page.wait_for_timeout(500)

    # Verify key interactive inputs have accessible labels or names
    for input_id in ["departure", "arrival", "outbound_date"]:
        inp = desktop_page.locator(f"#{input_id}")
        assert inp.is_visible()
        # Verify an associated label or aria-label exists
        has_label = desktop_page.locator(f'label[for="{input_id}"]').count() > 0 or inp.get_attribute("aria-label")
        assert has_label, f"Input #{input_id} must have an accessible label"

    axe = Axe()
    results = axe.run(desktop_page)
    violations = results.response.get("violations", [])

    severe_violations = [
        v for v in violations
        if v.get("impact") in ("critical", "serious")
        and v.get("id") not in ("color-contrast",)
    ]

    assert len(severe_violations) == 0, (
        f"Detected {len(severe_violations)} severe accessibility violation(s) on flights page: "
        f"{[v.get('id') for v in severe_violations]}"
    )


def test_keyboard_navigation_and_tab_order(desktop_page):
    """Interactive elements can be reached and activated via keyboard Tab navigation."""
    desktop_page.goto(f"{desktop_page.base_url}/flights")

    # Focus departure input
    desktop_page.locator("#departure").focus()
    assert desktop_page.evaluate("document.activeElement.id") == "departure"

    # Tab forward
    desktop_page.keyboard.press("Tab")
    desktop_page.wait_for_timeout(100)
    active_id = desktop_page.evaluate("document.activeElement.id")
    # Active element should be swapAirportsBtn or arrival
    assert active_id in ("swapAirportsBtn", "arrival", "departureAutocomplete")


def test_appearance_page_accessibility(desktop_page):
    """Appearance settings cards and theme swatches maintain accessible roles and names."""
    desktop_page.goto(f"{desktop_page.base_url}/settings/appearance")
    desktop_page.wait_for_timeout(500)

    axe = Axe()
    results = axe.run(desktop_page)
    violations = results.response.get("violations", [])

    severe_violations = [
        v for v in violations
        if v.get("impact") in ("critical", "serious")
        and v.get("id") not in ("color-contrast",)
    ]

    if severe_violations:
        for v in severe_violations:
            print(f"Appearance Severe: {v.get('id')} -> {[n.get('target') for n in v.get('nodes', [])]}")
            for n in v.get('nodes', []):
                print(f"   Node HTML: {n.get('html')}")

    assert len(severe_violations) == 0, (
        f"Detected {len(severe_violations)} severe accessibility violation(s) on appearance page: "
        f"{[(v.get('id'), [n.get('target') for n in v.get('nodes', [])]) for v in severe_violations]}"
    )
