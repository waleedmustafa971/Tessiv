from pathlib import Path
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    browser = p.chromium.launch(headless=True)
    for width in (390, 768, 1440):
        page = browser.new_page(viewport={"width": width, "height": 1000}, reduced_motion="reduce")
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.goto("http://127.0.0.1:4173", wait_until="networkidle")
        assert page.title() == "Tessiv — A clearer view of your Android."
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), f"overflow {width}"
        page.locator('a.button[href="#download"]').first.click()
        assert page.evaluate("location.hash") == "#download"
        page.get_by_text("Does Tessiv need a server or an account?", exact=True).click()
        assert page.locator(".questions details").first.get_attribute("open") is not None
        assert not errors, errors
        if width in (390, 1440):
            page.evaluate("scrollTo(0,0)")
            page.screenshot(path=str(Path(__file__).parent / f"preview-{width}.png"), full_page=True)
        page.close()
    browser.close()
print("Desktop, tablet, and mobile: no horizontal overflow, navigation, FAQ, reduced motion, and runtime checks passed.")
