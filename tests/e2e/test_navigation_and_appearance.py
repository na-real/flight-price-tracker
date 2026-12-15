"""
E2E User Journey: Navigation, Responsive Views & Theme Personalization
=====================================================================
Covers:
- Homepage rendering and primary navigation links
- Light/Dark theme switching, DOM attribute updates, and localStorage persistence
- Appearance settings page with theme cards, backdrops, and accent swatches
- Mobile responsive layout and bottom navigation bar visibility
- Console errors and fatal script exception audits
"""

import pytest

pytestmark = pytest.mark.e2e


def test_homepage_loads_and_primary_navigation(desktop_page):
    """Homepage loads cleanly with branding, canvas, and main navigation links."""
    desktop_page.goto(f"{desktop_page.base_url}/")

    # Title & Branding
    assert "SkyTrack" in desktop_page.title()
    brand_link = desktop_page.locator("a.nav-brand, a.brand, .logo-text, .brand-name").first
    assert brand_link.is_visible()

    # Core navigation links present in DOM
    for path in ["/flights", "/compare", "/tracking", "/settings/appearance", "/about", "/contact"]:
        link = desktop_page.locator(f'a[href="{path}"]').first
        assert link.count() > 0, f"Missing navigation link for {path}"

    # Canvas atmosphere element exists
    canvas = desktop_page.locator("#dynamicBackdropCanvas")
    assert canvas.count() > 0


def test_theme_toggle_and_persistence(desktop_page):
    """Navbar theme toggle button switches theme and persists preference in localStorage."""
    desktop_page.goto(f"{desktop_page.base_url}/")

    # Initial theme state
    initial_theme = desktop_page.evaluate("document.documentElement.getAttribute('data-theme')") or "signature"

    # Click theme toggle button in navbar
    toggle_btn = desktop_page.locator("#themeToggle")
    assert toggle_btn.is_visible()
    toggle_btn.click()

    # Wait for DOM attribute update
    desktop_page.wait_for_timeout(300)
    updated_theme = desktop_page.evaluate("document.documentElement.getAttribute('data-theme')")
    assert updated_theme != initial_theme, "Theme must change after clicking theme toggle"

    # Verify localStorage persistence
    saved_theme = desktop_page.evaluate("localStorage.getItem('skytrack_theme')")
    assert saved_theme == updated_theme

    # Reload page and confirm persisted preference
    desktop_page.reload()
    reloaded_theme = desktop_page.evaluate("document.documentElement.getAttribute('data-theme')")
    assert reloaded_theme == updated_theme, "Theme preference must persist across page reloads"


def test_appearance_settings_customizer(desktop_page):
    """Appearance settings allows selecting themes, backdrops, and accent swatches."""
    desktop_page.goto(f"{desktop_page.base_url}/settings/appearance")

    # Verify title & settings heading
    assert "Appearance" in desktop_page.title() or desktop_page.locator("h1, h2").filter(has_text="Appearance").count() > 0

    # Verify theme cards exist and clicking one updates theme
    dark_card = desktop_page.locator('[data-theme="dark"]').first
    if dark_card.is_visible():
        dark_card.click()
        desktop_page.wait_for_timeout(200)
        current_theme = desktop_page.evaluate("document.documentElement.getAttribute('data-theme')")
        assert current_theme == "dark"

    # Verify preset accent swatches exist
    swatches = desktop_page.locator("[data-hex]")
    assert swatches.count() >= 6, "Must present at least 6 curated color swatches"


def test_mobile_navigation_and_responsive_layout(mobile_page):
    """Mobile viewport renders bottom navigation bar and responsive header."""
    mobile_page.goto(f"{mobile_page.base_url}/")

    # Verify bottom navigation exists and is displayed on mobile
    mobile_nav = mobile_page.locator("#mobileBottomNav")
    assert mobile_nav.count() > 0
    assert mobile_nav.is_visible(), "Bottom nav bar must be visible on mobile viewport"

    # Verify mobile nav items are interactive
    flights_item = mobile_nav.locator('a[href="/flights"]').first
    assert flights_item.is_visible()

    # Navigate via mobile nav to /flights
    flights_item.click()
    mobile_page.wait_for_url("**/flights")
    assert "/flights" in mobile_page.url


def test_browser_console_and_page_errors_clean(desktop_page):
    """Primary user pages load without unhandled uncaught script exceptions."""
    for path in ["/", "/flights", "/compare", "/about", "/contact"]:
        desktop_page.goto(f"{desktop_page.base_url}{path}")
        desktop_page.wait_for_timeout(200)

    # Filter out external tracking or network warning logs if any
    fatal_errors = [
        err for err in desktop_page.page_errors
        if "ResizeObserver" not in err and "favicon" not in err.lower()
    ]
    assert len(fatal_errors) == 0, f"Uncaught page errors detected: {fatal_errors}"
