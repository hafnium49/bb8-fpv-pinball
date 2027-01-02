"""Offline release tests. No account, real key or Xcode required."""
import json
import os
from pathlib import Path
import plistlib
import subprocess
import tempfile
import unittest
from unittest.mock import patch

import setup_testflight as setup
import testflight as tf

SHA = "a" * 40
EVENT = dict(GITHUB_ACTIONS="true", GITHUB_REPOSITORY=tf.REPO, GITHUB_EVENT_NAME="push",
             GITHUB_SHA=SHA, GITHUB_REF="refs/tags/" + tf.TAG + SHA)
ISSUER = "00000000-0000-0000-0000-000000000000"
# A non-key sentinel, used only with mocked Xcode and GitHub CLI calls.
PEM = "-----BEGIN PRIVATE KEY-----\nVGVzdA==\n-----END PRIVATE KEY-----"
VALUE = f"TEAM012345 KEY0123456 {ISSUER}\n{PEM}"
PROTECTED = dict(
    protection_rules=[dict(type="required_reviewers", reviewers=[
        dict(type="User", reviewer=dict(login=setup.OWNER))])],
    deployment_branch_policy=dict(custom_branch_policies=True))
RULES = dict(total_count=1, branch_policies=[setup.TAG_RULE])


class TestFlight(unittest.TestCase):
    def setUp(self):
        # Keep mocked setup or upload status messages out of real CI output.
        printing = patch("builtins.print")
        printing.start()
        self.addCleanup(printing.stop)

    def test_only_exact_commit_tag_on_origin(self):
        self.assertEqual(tf.check_release(EVENT), SHA)
        for change in [dict(GITHUB_ACTIONS="false"), dict(GITHUB_REPOSITORY="other/repo"),
                       dict(GITHUB_EVENT_NAME="pull_request"), dict(GITHUB_REF="refs/heads/main"),
                       dict(GITHUB_REF="refs/tags/" + tf.TAG + "b" * 40)]:
            with self.assertRaises(SystemExit):
                tf.check_release({**EVENT, **change})

    def test_bad_key_is_rejected_privately(self):
        self.assertEqual(tf.signing_values(VALUE.replace("\n", "\r\n"))[-1], PEM + "\n")
        for bad in ("", PEM, VALUE.replace(ISSUER, "oops"), VALUE[:-8], VALUE.replace("TEAM", "x")):
            with self.assertRaises(SystemExit) as err:
                tf.signing_values(bad)
            self.assertNotIn("VGVzdA", str(err.exception))

    def test_every_release_step_follows_main(self):
        with patch.object(subprocess, "check_output", side_effect=[SHA, "", SHA]) as git:
            tf.merged_commit(SHA)
            self.assertEqual(git.call_args_list[1].args[0][-1], "refs/heads/main")
        head = {"object": {"sha": SHA}}
        with patch.object(setup, "verify"), patch.object(setup, "gh", return_value=json.dumps([{"name": tf.SECRET}])), \
                patch.object(setup, "api", side_effect=[head, {"workflow_runs": []}]) as api, \
                self.assertRaises(SystemExit):
            setup.request_build()
        self.assertEqual([c.args[0] for c in api.call_args_list], [
            f"repos/{tf.REPO}/git/ref/heads/main",
            f"repos/{tf.REPO}/actions/runs?head_sha={SHA}&event=push&branch=main"])
        workflow = Path(__file__).resolve().parents[2] / ".github/workflows/ios.yml"
        self.assertIn("github.event_name == 'push' && github.ref == 'refs/heads/main'", workflow.read_text())

    def test_a_release_survives_later_pushes_but_must_be_in_main(self):
        # Real repositories, with GitHub's address pointed at a local one.
        with tempfile.TemporaryDirectory() as tmp:
            origin, runner = Path(tmp) / "origin", Path(tmp) / "runner"

            def git(*args, cwd=origin):
                return subprocess.check_output(["git", "-c", "user.name=t", "-c", "user.email=t@example.invalid",
                                                *args], cwd=cwd, text=True, stderr=subprocess.DEVNULL).strip()

            origin.mkdir()
            git("init", "-q", "-b", "main")
            git("config", "uploadpack.allowFilter", "true")
            for name in ("one", "release"):
                git("commit", "-q", "--allow-empty", "-m", name)
            sha = git("rev-parse", "HEAD")
            git("tag", tf.TAG + sha)
            git("checkout", "-q", "-b", "side")
            git("commit", "-q", "--allow-empty", "-m", "unmerged")
            unmerged = git("rev-parse", "HEAD")
            git("tag", tf.TAG + unmerged)
            git("checkout", "-q", "main")
            local = {"GIT_CONFIG_COUNT": "1", "GIT_CONFIG_KEY_0": f"url.{origin.as_uri()}.insteadOf",
                     "GIT_CONFIG_VALUE_0": f"https://github.com/{tf.REPO}.git"}
            start = os.getcwd()
            self.addCleanup(os.chdir, start)

            def check(commit):
                # GitHub checks out only the tagged commit.
                git("clone", "-q", "--depth=1", "--branch", tf.TAG + commit, origin.as_uri(), str(runner), cwd=tmp)
                os.chdir(runner)
                try:
                    with patch.dict(os.environ, local):
                        tf.merged_commit(commit)
                finally:
                    os.chdir(start)
                    subprocess.check_call(["rm", "-rf", str(runner)])

            check(sha)
            git("commit", "-q", "--allow-empty", "-m", "later web change")
            check(sha)
            with self.assertRaises(SystemExit):
                check(unmerged)
            # A merge brings in commits that main itself never pointed to.
            git("merge", "-q", "--no-ff", "-m", "merge side", "side")
            check(sha)
            with self.assertRaises(SystemExit):
                check(unmerged)

    def test_stale_commit_stops_before_export(self):
        with patch.dict(os.environ, EVENT), patch.object(subprocess, "run") as run, \
                patch.object(subprocess, "check_output", side_effect=[SHA, "", "c" * 40]):
            with self.assertRaises(SystemExit):
                tf.upload(VALUE)
            run.assert_not_called()

    def test_internal_only_and_ephemeral_key_on_success_and_failure(self):
        for code in (0, 1):
            def fake_export(cmd, **kwargs):
                self.assertEqual(cmd[:2], ["xcodebuild", "-exportArchive"])
                self.assertNotIn(PEM, str(cmd))
                key = Path(cmd[cmd.index("-authenticationKeyPath") + 1])
                self.assertEqual(key.stat().st_mode & 0o777, 0o600)
                self.assertEqual(key.read_text().strip(), PEM)
                plist = Path(cmd[cmd.index("-exportOptionsPlist") + 1])
                opts = plistlib.loads(plist.read_bytes())
                self.assertEqual(opts["method"], "app-store-connect")
                self.assertEqual(opts["destination"], "upload")
                self.assertEqual(opts["signingStyle"], "automatic")
                self.assertIs(opts["testFlightInternalTestingOnly"], True)
                self.assertIs(opts["manageAppVersionAndBuildNumber"], False)
                return subprocess.CompletedProcess(cmd, code, stdout=b"private diagnostics")

            with tempfile.TemporaryDirectory() as tmp, patch.dict(os.environ, RUNNER_TEMP=tmp, **EVENT), \
                    patch.object(subprocess, "check_output", side_effect=[SHA, "", SHA] * 2), patch.object(tf, "apple", return_value="ok"), \
                    patch.object(subprocess, "run", side_effect=fake_export) as export:
                if code:
                    with self.assertRaises(SystemExit) as err:
                        tf.upload(VALUE)
                    self.assertNotIn("private diagnostics", str(err.exception))
                else:
                    tf.upload(VALUE)
                export.assert_called_once()
                self.assertEqual(list(Path(tmp).iterdir()), [])

    def test_retry_does_not_reupload_an_existing_build(self):
        with patch.dict(os.environ, EVENT), patch.object(tf, "merged_commit"), \
                patch.object(tf, "apple", side_effect=["resume", "ok"]) as apple, patch.object(tf, "export") as export:
            tf.upload(VALUE)
            self.assertEqual([c.args[0] for c in apple.call_args_list], ["prepare", "finish"])
            export.assert_not_called()

    def test_unprotected_environments_rejected(self):
        for env, rules in [({**PROTECTED, "protection_rules": []}, RULES),
                           ({**PROTECTED, "deployment_branch_policy": None}, RULES),
                           (PROTECTED, {**RULES, "total_count": 2}),
                           (PROTECTED, dict(total_count=1, branch_policies=[
                               {"name": tf.TAG + "*", "type": "branch"}]))]:
            with patch.object(setup, "api", side_effect=[env, rules]), self.assertRaises(SystemExit):
                setup.verify()

    def test_blocked_self_review_stops_before_the_key_or_tag(self):
        def protected(**rule):
            return {**PROTECTED, "protection_rules": [{**PROTECTED["protection_rules"][0], **rule}]}

        with patch.object(setup, "api", side_effect=[protected(prevent_self_review=False), RULES]):
            setup.verify()
        blocked = protected(prevent_self_review=True)
        exists = dict(total_count=1, environments=[dict(name=tf.ENVIRONMENT)])
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "AuthKey_KEY0123456.p8"
            path.write_text(PEM)
            for run, replies in [
                    (lambda: setup.setup(path, "TEAM012345", ISSUER),
                     [dict(login=setup.OWNER, id=1), exists, blocked]),
                    (setup.request_build, [blocked])]:
                with patch.object(setup, "api", side_effect=replies) as api, \
                        patch.object(setup, "gh") as gh, self.assertRaises(SystemExit) as err:
                    run()
                self.assertIn("self-review", str(err.exception))
                gh.assert_not_called()
                self.assertTrue(all(len(c.args) == 1 for c in api.call_args_list))

    def test_setup_checks_protection_before_secret_and_wont_replace_one(self):
        owner = dict(login=setup.OWNER, id=1)
        noenv = dict(total_count=0, environments=[])
        exists = dict(total_count=1, environments=[dict(name=tf.ENVIRONMENT)])
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "AuthKey_KEY0123456.p8"
            path.write_text(PEM)
            with patch("builtins.input", side_effect=["TEAM012345", ISSUER]), \
                    patch.object(setup, "api", side_effect=[owner, noenv, {}, {}, PROTECTED, RULES]) as api, \
                    patch.object(setup, "gh", return_value="[]") as gh:
                setup.setup(path)
                self.assertEqual([c.args[1] for c in api.call_args_list if len(c.args) > 1], ["PUT", "POST"])
                self.assertIs(api.call_args_list[2].args[2]["prevent_self_review"], False)
                gh.assert_called_with("secret", "set", tf.SECRET, "--repo", tf.REPO, "--env", tf.ENVIRONMENT, data=VALUE)
            with patch("builtins.input", side_effect=["TEAM012345", ISSUER]), \
                    patch.object(setup, "api", side_effect=[owner, exists, PROTECTED, RULES]), \
                    patch.object(setup, "gh", return_value=json.dumps([{"name": tf.SECRET}])) as gh:
                with self.assertRaises(SystemExit):
                    setup.setup(path)
                gh.assert_called_once()

    def test_queue_only_the_green_commit_and_do_not_duplicate_the_tag(self):
        head = {"object": {"sha": SHA}}
        runs = {"workflow_runs": [{"path": ".github/workflows/" + name, "head_sha": SHA,
                                   "conclusion": "success"} for name in ("ci.yml", "ios.yml")]}
        tag = {"ref": "refs/tags/" + tf.TAG + SHA, "sha": SHA}
        with patch.object(setup, "verify"), patch.object(setup, "gh", return_value=json.dumps([{"name": tf.SECRET}])):
            with patch.object(setup, "api", side_effect=[head, runs, [], {}]) as api:
                setup.request_build()
                api.assert_called_with(f"repos/{tf.REPO}/git/refs", "POST", tag)
            with patch.object(setup, "api", side_effect=[head, runs, [tag]]) as api:
                setup.request_build()
                self.assertEqual(api.call_count, 3)
            runs["workflow_runs"][0]["conclusion"] = "failure"
            with patch.object(setup, "api", side_effect=[head, runs]) as api, self.assertRaises(SystemExit):
                setup.request_build()
            self.assertEqual(api.call_count, 2)
