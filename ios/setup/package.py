"""Build a reproducible setup launcher from a reviewed Git revision."""
from pathlib import Path
import subprocess
from zipfile import ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "artifacts/Ball8-TestFlight-Setup.pyz"
SOURCES = {
    "__main__.py": "setup/launcher.py",
    "setup_testflight.py": "scripts/setup_testflight.py",
    "signing_config.py": "scripts/signing_config.py",
}


def git(*args):
    return subprocess.check_output(["git", *args], cwd=ROOT)


def package():
    commit = git("rev-parse", "HEAD").decode("ascii").strip()
    # Only allow these tracked sources. A local edit must never inherit another commit's ID.
    files = {}
    for name, path in SOURCES.items():
        data = git("show", f"{commit}:./{path}")
        if data != (ROOT / path).read_bytes().replace(b"\r\n", b"\n"):
            raise SystemExit(f"Commit changes to {path} before packaging.")
        files[name] = data
    files["build_revision.py"] = f'COMMIT = "{commit}"\n'.encode("ascii")
    OUTPUT.parent.mkdir(exist_ok=True)
    with ZipFile(OUTPUT, "w") as archive:
        for name, data in files.items():
            entry = ZipInfo(name)
            entry.create_system = 3
            archive.writestr(entry, data)
    print(f"Built {OUTPUT.name} for {commit}")


if __name__ == "__main__":
    package()
