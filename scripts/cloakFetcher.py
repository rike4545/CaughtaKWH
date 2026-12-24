#!/usr/bin/env python3
"""Persistent CloakBrowser worker for CaughtaKWH (opt-in transport).

Selected with SCRAPE_TRANSPORT=cloakbrowser. Speaks the same JSON-lines protocol as
scraplingFetcher.py, so block detection, cooldowns and circuit breakers in the callers
apply unchanged. A 403/429 is reported as-is: this worker never retries a denial and
never solves challenges.
"""
import json
import os
import sys
import time

ALLOWED_PREFIX = "https://www.tesla.com/findus/location/supercharger/"
TIMEOUT_MS = float(os.environ.get("CLOAKBROWSER_TIMEOUT_SECONDS") or 45) * 1000
HEADLESS = (os.environ.get("CLOAKBROWSER_HEADLESS") or "true").strip().lower() not in ("0", "false", "no")


class BrowserSession:
    """One browser at a time, relaunched only when the active proxy changes."""

    def __init__(self, launch):
        self._launch = launch
        self._browser = None
        self._context = None
        self._proxy = None

    def _context_for(self, proxy):
        if self._browser and (proxy != self._proxy or not self._browser.is_connected()):
            self.close()
        if not self._browser:
            self._browser = self._launch(headless=HEADLESS, proxy=proxy, locale="en-US")
            self._proxy = proxy
            self._context = self._browser.new_context()
        return self._context

    def fetch(self, url, proxy=None):
        page = self._context_for(proxy).new_page()
        try:
            response = page.goto(url, wait_until="domcontentloaded", timeout=TIMEOUT_MS)
            status = response.status if response else 0
            return {
                "status": status,
                "html": page.content() if 200 <= status < 300 else "",
                "finalUrl": page.url,
                "retryAfter": response.header_value("retry-after") if response else None,
            }
        finally:
            page.close()

    def close(self):
        browser, self._browser, self._context = self._browser, None, None
        if browser:
            try:
                browser.close()
            except Exception as exc:
                print(f"CloakBrowser close failed: {type(exc).__name__}", file=sys.stderr)


def handle(session, request):
    url = str(request.get("url") or "")
    result = {"id": request.get("id"), "status": 0, "html": "", "finalUrl": url, "retryAfter": None, "error": None}
    if not url.startswith(ALLOWED_PREFIX):
        return {**result, "error": "unsupported_target"}
    started = time.monotonic()
    try:
        result.update(session.fetch(url, request.get("proxy") or None))
    except Exception as exc:
        result["error"] = f"{type(exc).__name__}: {exc}"
    result["durationMs"] = round((time.monotonic() - started) * 1000)
    return result


def main():
    # Library notices must not corrupt the protocol stream, so stdout is reserved for JSON.
    protocol, sys.stdout = sys.stdout, sys.stderr
    # Fail at startup rather than reporting a setup problem as a per-station failure.
    if not (os.environ.get("CLOAKBROWSER_LICENSE_KEY") or os.environ.get("CLOAKBROWSER_BINARY_PATH")):
        sys.exit("SCRAPE_TRANSPORT=cloakbrowser needs CLOAKBROWSER_LICENSE_KEY. See docs/scrape-proxy.md.")
    from cloakbrowser import launch

    session = BrowserSession(launch)
    try:
        for raw in sys.stdin:
            protocol.write(json.dumps(handle(session, json.loads(raw)), separators=(",", ":")) + "\n")
            protocol.flush()
    finally:
        session.close()


if __name__ == "__main__":
    main()
