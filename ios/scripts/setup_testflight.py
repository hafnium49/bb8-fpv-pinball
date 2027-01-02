"""Set up the owner's protected GitHub environment once, or verify it read-only."""
import json
import os
from pathlib import Path
import subprocess
import shutil
import sys
from urllib.parse import quote

from signing_config import BRANCH, ENVIRONMENT, REPO, SECRET, TAG, require, signing_values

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
    # Keep credentials off the command line, and never run an executable from a download folder.
    env["NoDefaultCurrentDirectoryInExePath"] = "1"
    path = os.pathsep.join(d for d in os.get_exec_path(env)
                           if os.path.isabs(d) and Path(d).resolve() != Path.cwd().resolve())
    if os.name == "nt":
        os.environ["NoDefaultCurrentDirectoryInExePath"] = "1"
    exe = shutil.which("gh", path=path)
    require(exe and Path(exe).resolve().parent != Path.cwd().resolve(), "Install GitHub CLI from https://cli.github.com first.")
    result = subprocess.run([exe, *args], input=data, capture_output=True, text=True, env=env, timeout=60)
    if args == ("api", "user", "--method", "GET"):
        require(result.returncode == 0, "Sign into GitHub CLI as hafnium49 with gh auth login, then reopen this file.")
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
    # The sole reviewer also requests the build, so GitHub must let them approve their own request.
    require(not any(rule.get("prevent_self_review") for rule in env["protection_rules"]),
            f"Turn off Prevent self-review in {ENVIRONMENT} so {OWNER} can approve the build.")
    require((env.get("deployment_branch_policy") or {}).get("custom_branch_policies"),
            "Enable selected branches and tags for the signing environment.")
    rules = api(POLICIES)
    require(rules["total_count"] == 1 and all(rules["branch_policies"][0].get(k) == v
                                               for k, v in TAG_RULE.items()),
            f"Allow only the {TAG}* tag pattern in the signing environment.")
    print("Verified the GitHub reviewer and release tag restriction.")


def setup(path, team=None, issuer=None):
    account = api("user")
    require(account["login"] == OWNER, f"Sign in to GitHub CLI as {OWNER}.")
    key_id = path.stem.removeprefix("AuthKey_")
    require(path.name == f"AuthKey_{key_id}.p8", "Use the original Apple AuthKey_<key ID>.p8 filename.")
    if team is None:
        team = input("Apple Developer team ID: ").strip()
    if issuer is None:
        issuer = input("App Store Connect issuer ID: ").strip()
    value = f"{team} {key_id} {issuer}\n" + path.read_text(encoding="ascii").strip()
    signing_values(value)
    existing = api(BASE + "?per_page=100")
    require(existing["total_count"] == len(existing["environments"]), "Review existing environments first.")
    if not any(e["name"].lower() == ENVIRONMENT for e in existing["environments"]):
        api(TARGET, "PUT", {
            "reviewers": [{"type": "User", "id": account["id"]}],
            "prevent_self_review": False,
            "deployment_branch_policy": {"protected_branches": False, "custom_branch_policies": True},
        })
        api(POLICIES, "POST", TAG_RULE)
    verify()
    names = gh("secret", "list", "--repo", REPO, "--env", ENVIRONMENT, "--json", "name")
    require(all(item["name"] != SECRET for item in json.loads(names)), "Signing secret already exists. No change.")
    gh("secret", "set", SECRET, "--repo", REPO, "--env", ENVIRONMENT, data=value)
    print(f"Stored {SECRET} in {REPO} / {ENVIRONMENT}. Setup complete.")


def request_build(expected_sha=None):
    """Create only the lightweight release tag. GitHub still requires owner review."""
    verify()
    names = gh("secret", "list", "--repo", REPO, "--env", ENVIRONMENT, "--json", "name")
    require(any(item["name"] == SECRET for item in json.loads(names)), "Missing the protected Apple key.")
    repo = f"repos/{REPO}"
    sha = api(f"{repo}/git/ref/heads/{BRANCH}")["object"]["sha"]
    require(expected_sha is None or sha == expected_sha, f"{BRANCH} has changed. No release tag created.")
    runs = api(f"{repo}/actions/runs?head_sha={sha}&event=push&branch={quote(BRANCH, safe='')}")["workflow_runs"]
    for workflow in ("ios.yml", "ci.yml"):
        run = next((r for r in runs if r["path"] == ".github/workflows/" + workflow), None)
        require(run and run["head_sha"] == sha and run["conclusion"] == "success",
                "Wait for the current branch checks to pass before requesting the internal build.")
    ref = "refs/tags/" + TAG + sha
    tags = api(f"{repo}/git/matching-refs/tags/{TAG}{sha}")
    if not any(t["ref"] == ref for t in tags):
        api(f"{repo}/git/refs", "POST", {"ref": ref, "sha": sha})
    print(f"Review the internal iPhone build for {sha[:12]} at https://github.com/{REPO}/actions")
    print("Only approve the expected commit for the Apple Account Holder.")


if __name__ == "__main__":
    if sys.argv[1:] == ["check"]:
        verify()
    elif sys.argv[1:] == ["request"]:
        request_build()
    elif len(sys.argv) == 3 and sys.argv[1] in ("setup", "setup-and-request"):
        setup(Path(sys.argv[2]).expanduser())
        if sys.argv[1] == "setup-and-request":
            request_build()
    else:
        raise SystemExit("Use check, request, or setup[-and-request] followed by the Apple team key path.")
