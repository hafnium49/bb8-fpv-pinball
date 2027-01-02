"""Input validation shared with the pinned TestFlight workflow."""
import re

REPO = "hafnium49/bb8-fpv-pinball"
# Internal builds come from this branch. The ios.yml launcher upload must name it too.
BRANCH = "main"
BUNDLE = "com.hafnium49.ball8"
ENVIRONMENT = "ball8-testflight"
SECRET = "BALL8_APPLE_SIGNING"
TAG = "ball8-internal-"


def require(condition, message):
    if not condition:
        raise SystemExit(message)


def signing_values(value):
    header, _, pem = value.strip().replace("\r\n", "\n").partition("\n")
    ids = header.split()
    require(len(ids) == 3 and all(re.fullmatch("[A-Z0-9]{10}", v) for v in ids[:2])
            and re.fullmatch(r"[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}", ids[2]),
            f"Check the team ID, key ID and issuer ID in the {ENVIRONMENT} environment secret.")
    require(re.fullmatch(r"-----BEGIN PRIVATE KEY-----\n[A-Za-z0-9+/=\n]+\n-----END PRIVATE KEY-----", pem),
            "The environment secret must include the complete Apple team key in PEM format.")
    return (*ids, pem + "\n")
