"""Set up the owner's protected GitHub environment once, or verify it read-only."""
import json
import os
from pathlib import Path
import subprocess
import sys

from testflight import ENVIRONMENT, REPO, SECRET, TAG, require, signing_values

OWNER = REPO.split("/")[0]
BASE = f"repos/{REPO}/environments"
TARGET = f"{BASE}/{ENVIRONMENT}"
POLICIES = TARGET + "/deployment-branch-policies"
TAG_RULE = {"name": TAG + "*", "type": "tag"}


def gh(*args, data=None):
    # Force github.com, keep private inputs off the command line and suppress debug traces.
    env = dict(os.environ, GH_HOST="github.com", GH_PROMPT_DISABLED="1")
    env.pop("GH_DEBUG", None)
    env.pop("DEBUG", None)
    result = subprocess.run(["gh", *args], input=data, capture_output=True, text=True, env=env)
    require(result.returncode == 0, f"GitHub CLI {args[0]} failed. Verify access to {REPO} on github.com.")
    return result.stdout


def api(path, method="GET", body=None):
    args = ["api", path, "--method", method]
    if body is not None:
        args.extend(["--input", "-"])
    return json.loads(gh(*args, data=json.dumps(body) if body is not None else None))


def verify():
    env = api(TARGET)
    reviewers = [entry for rule in env["protection_rules"] if rule["type"] == "required_reviewers"
                 for entry in rule["reviewers"]]
    require(len(reviewers) == 1 and reviewers[0]["type"] == "User"
            and reviewers[0]["reviewer"]["login"] == OWNER,
            f"Set {OWNER} as the only required reviewer of {ENVIRONMENT}.")
    require((env.get("deployment_branch_policy") or {}).get("custom_branch_policies"),
            "Enable selected branches and tags for the signing environment.")
    rules = api(POLICIES)
    require(rules["total_count"] == 1 and all(rules["branch_policies"][0].get(k) == v
                                               for k, v in TAG_RULE.items()),
            f"Allow only the {TAG}* tag pattern in the signing environment.")
    print("Verified the GitHub reviewer and release tag restriction.")


def setup(path):
    account = api("user")
    require(account["login"] == OWNER, f"Sign in to GitHub CLI as {OWNER}.")
    key_id = path.stem.removeprefix("AuthKey_")
    require(path.name == f"AuthKey_{key_id}.p8", "Use the original Apple AuthKey_<key ID>.p8 filename.")
    team = input("Apple Developer team ID: ").strip()
    issuer = input("App Store Connect issuer ID: ").strip()
    value = f"{team} {key_id} {issuer}\n" + path.read_text(encoding="ascii").strip()
    signing_values(value)
    existing = api(BASE + "?per_page=100")
    require(existing["total_count"] == len(existing["environments"]), "Review existing environments first.")
    if not any(e["name"].lower() == ENVIRONMENT for e in existing["environments"]):
        api(TARGET, "PUT", {
            "reviewers": [{"type": "User", "id": account["id"]}],
            "deployment_branch_policy": {"protected_branches": False, "custom_branch_policies": True},
        })
        api(POLICIES, "POST", TAG_RULE)
    verify()
    names = gh("secret", "list", "--repo", REPO, "--env", ENVIRONMENT, "--json", "name")
    require(all(item["name"] != SECRET for item in json.loads(names)), "Signing secret already exists. No change.")
    gh("secret", "set", SECRET, "--repo", REPO, "--env", ENVIRONMENT, data=value)
    print(f"Stored {SECRET} in {REPO} / {ENVIRONMENT}. No build or upload requested.")


if __name__ == "__main__":
    if sys.argv[1:] == ["check"]:
        verify()
    elif len(sys.argv) == 3 and sys.argv[1] == "setup":
        setup(Path(sys.argv[2]).expanduser())
    else:
        raise SystemExit("Use check, or setup followed by the path to the Apple team .p8 file.")
