"""Offline checks for the CloakBrowser worker, using a fake browser."""
import cloakFetcher as cf

URL = cf.ALLOWED_PREFIX + "1"
launches, closed, pages_closed = [], [], []


class Response:
    def __init__(self, status):
        self.status = status

    def header_value(self, _name):
        return "60" if self.status == 429 else None


class Page:
    status, url = 200, URL

    def goto(self, _url, **_kwargs):
        if Page.status is None:
            raise TimeoutError("slow")
        return Response(Page.status)

    def content(self):
        return "<html>Supercharger</html>"

    def close(self):
        pages_closed.append(1)


class Browser:
    def __init__(self, proxy):
        self.proxy = proxy

    def is_connected(self):
        return True

    def new_context(self):
        return self

    def new_page(self):
        return Page()

    def close(self):
        closed.append(self.proxy)


def fake_launch(headless, proxy, locale):
    launches.append(proxy)
    return Browser(proxy)


def fetch(status, proxy=None, url=URL):
    Page.status = status
    return cf.handle(session, {"id": 7, "url": url, "proxy": proxy})


session = cf.BrowserSession(fake_launch)
for bad in ("https://example.com/", "http://www.tesla.com/findus/location/supercharger/1"):
    assert fetch(200, url=bad)["error"] == "unsupported_target"
assert launches == [], "Rejected targets must not launch a browser"

ok = fetch(200)
assert (ok["id"], ok["status"], ok["error"]) == (7, 200, None) and "Supercharger" in ok["html"]
denied = fetch(403)
assert denied["status"] == 403 and denied["html"] == "", "Denials are reported, not hidden"
assert fetch(429)["retryAfter"] == "60"
failed = fetch(None)
assert failed["status"] == 0 and failed["error"].startswith("TimeoutError")
assert launches == [None], "The browser is reused while the proxy is unchanged"
assert len(pages_closed) == 4, "Pages are closed on success and on failure"

fetch(200, proxy="http://p:1")
assert launches == [None, "http://p:1"] and closed == [None], "A proxy change relaunches the browser"
session.close()
assert closed == [None, "http://p:1"]
print("CloakBrowser worker tests passed.")
