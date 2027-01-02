"""Offline tests against the actual packaged launcher. No real credentials or network."""
import contextlib
from io import StringIO
import json
import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch
import zipimport

package = str(Path(__file__).resolve().parents[1] / 'artifacts/Ball8-TestFlight-Setup.pyz')
sys.path.insert(0, package)
launcher = {"__name__": "fixture"}
exec(zipimport.zipimporter(package).get_code('__main__'), launcher)
setup = launcher['setup']
sha = launcher['COMMIT']
key = '-----BEGIN PRIVATE KEY-----\nZmFrZUtleQ==\n-----END PRIVATE KEY-----'
team = 'TEAM000000'
issuer = '00000000-0000-0000-0000-000000000000'
suffix = setup.TAG + sha


class Tests(unittest.TestCase):
    def setUp(self):
        env = patch.dict(os.environ)
        env.start()
        self.addCleanup(env.stop)
        for name in ('GH_TOKEN', 'GITHUB_TOKEN'):
            os.environ.pop(name, None)
        self.account = dict(login=setup.OWNER, id=1)
        self.exists = self.secret = self.tag = False
        self.head = sha
        self.trusted = True
        self.changes = []
        self.log = StringIO()
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.path = Path(tmp.name) / 'AuthKey_KEY0000000.p8'
        self.path.write_text(key)

    def fixture(self, *args, data=None):
        self.assertNotIn(key, repr(args))
        if args[0] == 'secret':
            self.assertIn('--env', args)
            self.assertIn('ball8-testflight', args)
            if args[1] == 'list':
                return json.dumps([dict(name=setup.SECRET)] if self.secret else [])
            self.assertEqual(args[1], 'set')
            self.assertEqual(data, f"{team} KEY0000000 {issuer}\n{key}")
            self.assertTrue(self.exists and self.trusted and not self.secret)
            self.changes.append('store')
            self.secret = True
            return ''
        self.assertEqual(args[0], 'api')
        route, method = args[1], args[3]
        if method == 'GET':
            if route == 'user':
                obj = self.account
            elif route.endswith('/git/ref/heads/main'):
                obj = {'object': {'sha': self.head}}
            elif route.startswith(setup.BASE+'?'):
                obj = dict(total_count=int(self.exists), environments=[{'name':setup.ENVIRONMENT}] if self.exists else [])
            elif route == setup.TARGET:
                obj = dict(protection_rules=[dict(type='required_reviewers', reviewers=[
                           dict(type='User',reviewer=self.account)])] if self.trusted else [],
                           deployment_branch_policy=dict(custom_branch_policies=True))
            elif route == setup.POLICIES:
                obj = dict(total_count=1,branch_policies=[setup.TAG_RULE])
            elif '/actions/runs?' in route:
                obj = dict(workflow_runs=[dict(head_sha=sha,path='.github/workflows/'+w,conclusion='success')
                                          for w in ('ios.yml','ci.yml')])
            elif route.endswith('/git/matching-refs/tags/'+suffix):
                obj = [dict(ref='refs/tags/'+suffix)] if self.tag else []
            else:
                self.fail(route)
            return json.dumps(obj)
        if route == setup.TARGET:
            self.assertEqual(method,'PUT')
            self.assertFalse(self.exists)
            self.assertTrue(json.loads(data)['deployment_branch_policy']['custom_branch_policies'])
            self.assertEqual(json.loads(data)['reviewers'], [{'type':'User','id':1}])
            self.exists=True
            self.changes.append('env')
        elif route == setup.POLICIES:
            self.assertEqual(json.loads(data),dict(type='tag',name='ball8-internal-*'))
            self.changes.append('policy')
        elif route.endswith('/git/refs'):
            self.assertTrue(self.secret)
            self.assertEqual(json.loads(data),dict(ref='refs/tags/'+suffix,sha=sha))
            self.changes.append('tag')
            self.tag=True
        else:
            self.fail(route)
        return '{}'

    def attempt(self, answers):
        with patch.object(setup,'gh',side_effect=self.fixture), patch('builtins.input',side_effect=answers), \
                patch.dict(launcher, choose_file=lambda:self.path), patch('webbrowser.open') as opened, \
                contextlib.redirect_stdout(self.log):
            launcher['run']()
            return opened.called

    def tearDown(self):
        self.assertNotIn('ZmFrZUtleQ==',self.log.getvalue())

    def test_connect_and_repeat(self):
        self.assertTrue(self.attempt([team,issuer,'START']))
        self.assertEqual(self.changes,['env','policy','store','tag'])
        self.changes.clear()
        self.assertTrue(self.attempt(['START']))
        self.assertEqual(self.changes,[])

    def test_cancel(self):
        self.assertFalse(self.attempt([team,issuer,'']))
        self.assertEqual(self.changes,[])

    def test_missing_approval(self):
        self.exists,self.trusted=True,False
        with self.assertRaises(SystemExit):
            self.attempt([])
        self.assertEqual(self.changes,[])

    def test_wrong_commit(self):
        self.head='b'*40
        with self.assertRaises(SystemExit):
            self.attempt([])
        self.assertEqual(self.changes,[])

    def test_wrong_owner(self):
        self.account['login']='elsewhere'
        with self.assertRaises(SystemExit):
            self.attempt([])
        self.assertEqual(self.changes,[])

    def test_bad_apple_id(self):
        with self.assertRaises(SystemExit):
            self.attempt([team,'bad','START'])
        self.assertEqual(self.changes,[])

    def test_environment_token_not_used(self):
        with patch.dict(os.environ,GH_TOKEN='fixture'), patch('subprocess.run') as run:
            with self.assertRaises(SystemExit):
                self.attempt([])
            run.assert_not_called()

    def test_commit_changed_while_selecting_the_key(self):
        self.exists = self.secret = True
        self.head = 'a' * 40
        with patch.object(setup, 'gh', side_effect=self.fixture), self.assertRaises(SystemExit):
            setup.request_build(sha)
        self.assertEqual(self.changes, [])
