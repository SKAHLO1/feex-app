"""Read-only checks of a deployed Feex sandbox. Requires no credentials."""

import argparse
import json
import re
from urllib.error import HTTPError
from urllib.request import Request, urlopen


def check(url, status=200, headers=None, expected_json=None):
    try:
        response = urlopen(Request(url, headers=headers or {}), timeout=90)
    except HTTPError as error:
        response = error
    with response:
        if response.status != status or response.geturl() != url:
            raise RuntimeError(f"{url} returned {response.status}, expected {status} without a redirect")
        if expected_json is not None:
            payload = json.load(response)
            if not isinstance(payload, dict) or any(
                payload.get(key) != value for key, value in expected_json.items()
            ):
                raise RuntimeError(f"{url} returned unexpected configuration")
    print(f"PASS {status} {url}", flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("vercel_origin")
    parser.add_argument("render_origin")
    args = parser.parse_args()
    frontend, backend = args.vercel_origin, args.render_origin
    for origin, domain in [(frontend, "vercel.app"), (backend, "onrender.com")]:
        if not re.fullmatch(r"https://[a-z0-9-]+\." + re.escape(domain), origin):
            parser.error(f"Expected an exact HTTPS {domain} origin without a trailing slash")

    check(backend + "/api/v1/health/live", expected_json={"status": "ok"})
    check(backend + "/api/v1/health/ready", expected_json={"status": "ready"})
    check(frontend + "/workspace")
    check(frontend + "/api/v1/workspace/config", expected_json={
        "firebase": True, "mode": "VIBED_SANDBOX", "hosted": True,
    })
    check(frontend + "/api/v1/workspace/state", 401)
    check(backend + "/api/v1/workspace/config", 403, {"Origin": "https://invalid.example"})


if __name__ == "__main__":
    main()
