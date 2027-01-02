"""Local console launcher. No Git checkout or Mac is needed."""
from pathlib import Path
import json
import os
import sys
import webbrowser

import setup_testflight as setup
from signing_config import BRANCH, ENVIRONMENT, REPO, SECRET, require
from build_revision import COMMIT

ACTIONS = f"https://github.com/{REPO}/actions"


def choose_file():
    # On desktop platforms use a native picker so the key stays out of the clipboard.
    try:
        import tkinter as tk
        from tkinter.filedialog import askopenfilename
        root = tk.Tk()
        root.withdraw()
        try:
            selected = askopenfilename(parent=root, title="Select the Apple team key",
                                       filetypes=[("Apple team key", "*.p8")],
                                       initialdir=str(Path.home() / "Downloads"))
        finally:
            root.destroy()
    except Exception:
        # A file picker may be unavailable on a machine without Tk or a display.
        selected = input("Local path of AuthKey_XXXXXXXXXX.p8 (file path only) > ").strip().strip('"')
    require(selected, "Cancelled.")
    path = Path(selected).expanduser()
    require(path.is_file() and not path.is_symlink() and path.stat().st_size < 8192,
            "Choose the original Apple private key file.")
    return path


def connected():
    names = setup.api(setup.BASE + "?per_page=100")
    require(names["total_count"] == len(names["environments"]), "Could not check all environments.")
    if not any(e["name"].lower() == ENVIRONMENT for e in names["environments"]):
        return False
    setup.verify()
    secrets = setup.gh("secret", "list", "--repo", REPO, "--env", ENVIRONMENT, "--json", "name")
    return any(item["name"] == SECRET for item in json.loads(secrets))


def run():
    print("\nBE THE BALL 8    /    PRIVATE IPHONE TEST\n")
    print(f"Repository   {REPO}\nCommit       {COMMIT}\nEnvironment  {ENVIRONMENT}\n")
    print("Use your own computer with GitHub CLI signed in as hafnium49.")
    print("Apple passwords and verification codes are never needed here.\n")
    require("GH_TOKEN" not in os.environ and "GITHUB_TOKEN" not in os.environ,
            "Sign in on your computer with GitHub CLI. The launcher does not use automation tokens.")
    require(setup.api("user")["login"] == setup.OWNER, "GitHub CLI must be signed in as hafnium49.")
    require(setup.api(f"repos/{REPO}/git/ref/heads/{BRANCH}")["object"]["sha"] == COMMIT,
            f"The reviewed commit is no longer current on {BRANCH}. No changes made.")
    ready = connected()
    if ready:
        print("The signing connection exists. The existing secret will stay unchanged.")
    else:
        print("This creates the protected GitHub environment and stores your Apple team key")
        print("as an encrypted GitHub environment secret via GitHub CLI. Team keys can")
        print("access every app in the team. Keep the original file private.")
        print("Choose the original .p8 file in the file picker. Never paste its contents.")
        path = choose_file()
        team = input("Apple Developer Team ID (10 characters) > ").strip().upper()
        issuer = input("App Store Connect Issuer ID (UUID) > ").strip()
    print("\nThis requests one internal build for the Apple Account Holder.")
    print("GitHub waits for your approval before Apple registration, signing or delivery.")
    print("No App Store submission or external testers.")
    if input("Type START to continue or press Enter to cancel > ").strip() != "START":
        print("Cancelled without making changes.")
        return
    if not ready:
        setup.setup(path, team, issuer)
    setup.request_build(COMMIT)
    print("Open the matching Ball8 iPhone run. Approve only after checking the commit.")
    print("If Apple needs a new app record, the job will wait for it.")
    print("https://appstoreconnect.apple.com/apps")
    print("iOS  /  Be the Ball 8  /  English (US)  /  com.hafnium49.ball8  /  BALL8-001")
    webbrowser.open(ACTIONS)


if __name__ == "__main__":
    try:
        run()
    except (KeyboardInterrupt, EOFError):
        print("\nStopped.")
    except SystemExit as error:
        print(str(error))
        sys.exit(1)
    except Exception:
        print("Setup could not finish. Check the Apple key file and GitHub CLI permissions.")
        sys.exit(1)
    finally:
        if sys.platform == "win32" and sys.stdin.isatty():
            try:
                input("\nPress Enter to close.")
            except (EOFError, KeyboardInterrupt):
                pass
