"""Check the iPhone archive offline. Only an approved tag job can upload."""
import json
import os
from pathlib import Path
import plistlib
import re
import subprocess
import sys
from tempfile import TemporaryDirectory

from signing_config import BRANCH, BUNDLE, ENVIRONMENT, REPO, SECRET, TAG, require, signing_values

ROOT = Path(__file__).resolve().parents[1]
ARCHIVE = ROOT / "artifacts/ios/Ball8.xcarchive"


def options(team):
    return dict(method="app-store-connect", destination="upload", teamID=team,
                signingStyle="automatic", testFlightInternalTestingOnly=True,
                manageAppVersionAndBuildNumber=False, uploadSymbols=True)


def check_release(env):
    sha = env.get("GITHUB_SHA", "")
    require(env.get("GITHUB_ACTIONS") == "true" and env.get("GITHUB_REPOSITORY") == REPO
            and env.get("GITHUB_EVENT_NAME") == "push" and re.fullmatch("[0-9a-f]{40}", sha)
            and env.get("GITHUB_REF") == "refs/tags/" + TAG + sha,
            "Expected a commit-specific internal testing tag in the original repository.")
    return sha


def check_archive():
    app = ARCHIVE / "Products/Applications/Ball8.app"
    info = plistlib.loads((app / "Info.plist").read_bytes())
    require(info.get("CFBundleIdentifier") == BUNDLE and info.get("CFBundleSupportedPlatforms") == ["iPhoneOS"]
            and int(info["DTPlatformVersion"].split(".")[0]) >= 26,
            f"Expected {BUNDLE} built for an iPhone with the iOS 26 SDK or newer.")
    require((app / "Game/index.html").read_bytes() == (ROOT / "Ball8/Game/index.html").read_bytes(),
            "The archived game differs from the checked-in game.")
    if "GITHUB_RUN_NUMBER" in os.environ:
        require(info["CFBundleVersion"] == os.environ["GITHUB_RUN_NUMBER"],
                "Xcode archived a different build number.")
    require(info.get("ITSAppUsesNonExemptEncryption") is False,
            "Expected the game's encryption declaration in the archive.")
    help_text = subprocess.check_output(["xcodebuild", "-help"], stderr=subprocess.STDOUT, text=True)
    for name in ("testFlightInternalTestingOnly", "app-store-connect", "-authenticationKeyPath",
                 "-authenticationKeyIssuerID", "-authenticationKeyID", "-allowProvisioningUpdates"):
        require(name in help_text, f"This Xcode does not advertise support for {name}.")
    print("Verified internal-only TestFlight export support and device archive for", BUNDLE)


def merged_commit(sha):
    def git(*args):
        return subprocess.check_output(["git", *args], text=True).strip()

    head = git("rev-parse", "HEAD")
    # The request tagged the tip. Later pushes must not block that release or a rerun of it.
    # First parents leave out the commits inside a merged pull request.
    git("fetch", "--quiet", "--no-tags", "--filter=blob:none", "https://github.com/" + REPO + ".git",
        "refs/heads/" + BRANCH)
    require(head == sha and sha in git("rev-list", "--first-parent", "FETCH_HEAD").split(),
            f"Only a commit {BRANCH} has pointed to can be uploaded.")


def apple(phase, key_id, issuer, pem):
    info = plistlib.loads((ARCHIVE / "Products/Applications/Ball8.app/Info.plist").read_bytes())
    number = info["CFBundleVersion"]
    require(number == os.environ["GITHUB_RUN_NUMBER"], "Archive build number does not match this run.")
    payload = dict(phase=phase, number=number, version=info["CFBundleShortVersionString"],
                   created=os.environ["BALL8_RUN_CREATED"], keyID=key_id, issuer=issuer, pem=pem)
    # The child sends only fixed status messages to the runner. Never pass the key on argv.
    result = subprocess.run(["node", str(ROOT / "scripts/apple.mjs")],
                            input=json.dumps(payload), text=True)
    if phase == "prepare" and result.returncode == 2:
        return "resume"
    require(result.returncode == 0, "Could not confirm the requested Apple operation.")
    return "ok"


def upload(value):
    sha = check_release(os.environ)
    merged_commit(sha)
    team, key_id, issuer, pem = signing_values(value)
    if apple("prepare", key_id, issuer, pem) == "resume":
        print("Continuing the same Apple build without uploading it again.")
    else:
        merged_commit(sha)
        export(team, key_id, issuer, pem)
        print("Internal-only build uploaded. Checking Apple processing.")
    apple("finish", key_id, issuer, pem)


def export(team, key_id, issuer, pem):
    with TemporaryDirectory(prefix="ball8-", dir=os.environ["RUNNER_TEMP"]) as tmp:
        key = Path(tmp) / f"AuthKey_{key_id}.p8"
        plist = Path(tmp) / "ExportOptions.plist"
        key.touch(mode=0o600, exist_ok=False)
        key.write_text(pem, encoding="ascii")
        plist.write_bytes(plistlib.dumps(options(team)))
        # Apple diagnostics can include team details. Keep the public runner log free of them.
        result = subprocess.run([
            "xcodebuild", "-exportArchive", "-archivePath", str(ARCHIVE),
            "-exportOptionsPlist", str(plist), "-exportPath", str(Path(tmp) / "export"),
            "-allowProvisioningUpdates", "-authenticationKeyPath", str(key),
            "-authenticationKeyID", key_id, "-authenticationKeyIssuerID", issuer,
        ], stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
        if result.returncode:
            for phrase, hint in (
                (b"No suitable application records", "Verify the App Store Connect app record and bundle ID."),
                (b"agreement", "Review outstanding agreements in App Store Connect."),
                (b"authentication", "Verify the Apple team key, key ID and issuer ID."),
                (b"certificate", "Verify cloud-managed distribution signing access for the team key."),
                (b"provision", "Verify access to Certificates, Identifiers & Profiles."),
            ):
                if phrase.lower() in result.stdout.lower():
                    raise SystemExit(hint)
            raise SystemExit(f"Xcode export or upload failed ({result.returncode}). Check Apple build status before retrying.")


if __name__ == "__main__":
    secret = os.environ.pop(SECRET, "")
    require(sys.argv[1:] in (["check"], ["upload-internal"]), "Expected check or upload-internal.")
    check_archive()
    if sys.argv[1] == "upload-internal":
        upload(secret)
