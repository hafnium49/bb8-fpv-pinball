import { after, before, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, verify } from 'node:crypto';
import { client, release } from './apple.mjs';

// Do not present mock delivery messages as real deployment results in CI.
before(() => mock.method(console, 'log', () => {}));
after(() => mock.restoreAll());

const input = { number: '6', version: '1.0', created: '2026-05-03T00:00:00Z', phase: 'prepare' };
const bundleId = 'com.hafnium49.ball8';
const owner = { attributes: { username: 'owner@example.invalid', roles: ['ACCOUNT_HOLDER'] } };
const app = { id: 'app', attributes: { bundleId } };
const build = {
  id: 'six',
  attributes: {
    version: '6',
    uploadedDate: '2026-05-03T00:05:00Z',
    expired: false,
    processingState: 'VALID',
    usesNonExemptEncryption: false,
    buildAudienceType: 'INTERNAL_ONLY',
  },
};
const complete = { ...input, phase: 'finish' };
const pause = async () => {};

function store() {
  const s = {
    apps: [app],
    users: [owner],
    groups: [],
    testers: [],
    groupTesters: [],
    assigned: [],
    ids: [],
    builds: [],
    writes: [],
  };
  s.call = async (path, query, data) => {
    if (!data) {
      switch (path) {
        case '/apps':
          assert.equal(query['filter[bundleId]'], bundleId);
          return s.apps;
        case '/users':
          assert.equal(query['filter[roles]'], 'ACCOUNT_HOLDER');
          return s.users;
        case '/bundleIds':
          assert.equal(query['filter[identifier]'], bundleId);
          return s.ids;
        case '/apps/app/betaGroups':
          return s.groups;
        case '/betaGroups/group/betaTesters':
          return s.groupTesters;
        case '/betaTesters':
          assert.equal(query['filter[email]'], owner.attributes.username);
          return s.testers;
        case '/betaGroups/group/relationships/builds':
          return s.assigned;
        case '/builds':
          assert.equal(query['filter[app]'], app.id);
          assert.equal(query['filter[version]'], input.number);
          assert.equal(query['filter[preReleaseVersion.version]'], input.version);
          assert.equal(query['filter[preReleaseVersion.platform]'], 'IOS');
          return s.builds;
      }
    } else {
      s.writes.push(path);
      switch (path) {
        case '/bundleIds':
          assert.equal(data.attributes.identifier, bundleId);
          assert.equal(data.attributes.platform, 'IOS');
          s.ids.push(data);
          return data;
        case '/betaGroups':
          assert.equal(data.attributes.isInternalGroup, true);
          assert.equal(data.attributes.hasAccessToAllBuilds, false);
          assert.equal(data.relationships.app.data.id, app.id);
          s.groups.push({ ...data, id: 'group' });
          return s.groups[0];
        case '/betaTesters':
          assert.equal(data.attributes.email, owner.attributes.username);
          assert.deepEqual(data.relationships.betaGroups.data, [{ type: 'betaGroups', id: 'group' }]);
          s.groupTesters.push({ ...data, id: 'owner' });
          return s.groupTesters[0];
        case '/betaGroups/group/relationships/betaTesters':
          assert.deepEqual(data, [{ type: 'betaTesters', id: 'owner' }]);
          s.groupTesters.push(s.testers[0]);
          return;
        case '/betaGroups/group/relationships/builds':
          assert.deepEqual(data, [{ type: 'builds', id: 'six' }]);
          s.assigned.push(data[0]);
          return;
      }
    }
    assert.fail('Unexpected API request to ' + path);
  };
  return s;
}

test('uses a five-minute team token and refuses redirects, other hosts and sensitive error output', async () => {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const api = client(
    { keyID: 'TEST', issuer: 'fake', pem: privateKey.export({ type: 'pkcs8', format: 'pem' }) },
    async (url, options) => {
      assert.equal(url.origin, 'https://api.appstoreconnect.apple.com');
      assert.equal(url.pathname, '/v1/apps');
      assert.equal(options.redirect, 'error');
      const [head, payload, sig] = options.headers.Authorization.slice(7).split('.');
      assert(
        verify(
          'sha256',
          Buffer.from(head + '.' + payload),
          { key: publicKey, dsaEncoding: 'ieee-p1363' },
          Buffer.from(sig, 'base64url'),
        ),
      );
      const claims = JSON.parse(Buffer.from(payload, 'base64url'));
      assert.equal(claims.exp - claims.iat, 300);
      assert.equal(claims.aud, 'appstoreconnect-v1');
      return new Response('private data', { status: 403 });
    },
  );
  await assert.rejects(api('/apps'), (e) => /403/.test(e.message) && !/private data/.test(e.message));
  await assert.rejects(api('https://untrusted.invalid/'), /path/);
});

test('registers a missing App ID exactly once and resumes when the record appears', async () => {
  const s = store();
  s.apps = [];
  assert.equal(
    await release(s.call, input, async () => {
      s.apps.push(app);
    }),
    'upload',
  );
  assert.deepEqual(s.writes, ['/bundleIds']);
  assert.equal(await release(s.call, input, pause), 'upload');
  assert.deepEqual(s.writes, ['/bundleIds']);
});

test('never uploads when an app record is absent, unrelated or ambiguous', async () => {
  const s = store();
  s.apps = [];
  s.ids = [{ attributes: { identifier: bundleId, platform: 'IOS' } }];
  await assert.rejects(release(s.call, input, pause), /app record/);
  s.apps = [{ id: 'x', attributes: { bundleId: 'other' } }];
  await assert.rejects(release(s.call, input, pause), /ambiguous/);
  s.apps = [app, app];
  await assert.rejects(release(s.call, input, pause), /ambiguous/);
  assert.deepEqual(s.writes, []);
});

test('waits for processing, assigns only this build to the owner, and can resume with no duplicate invite', async () => {
  const s = store();
  s.builds = [{ ...build, attributes: { ...build.attributes, processingState: 'PROCESSING' } }];
  assert.equal(await release(s.call, input, pause), 'resume');
  assert.equal(
    await release(s.call, complete, async () => {
      s.builds = [build];
    }),
    'delivered',
  );
  assert.equal(await release(s.call, complete, pause), 'delivered');
  assert.deepEqual(s.writes, ['/betaGroups', '/betaTesters', '/betaGroups/group/relationships/builds']);
});

test('reuses the Account Holder tester when available', async () => {
  const s = store();
  s.testers = [{ id: 'owner', attributes: { email: owner.attributes.username } }];
  s.builds = [build];
  await release(s.call, complete, pause);
  assert.deepEqual(s.writes, [
    '/betaGroups',
    '/betaGroups/group/relationships/betaTesters',
    '/betaGroups/group/relationships/builds',
  ]);
});

test('rejects other users, external groups and ambiguous account ownership before upload', async () => {
  const s = store();
  s.users = [owner, owner];
  await assert.rejects(release(s.call, input, pause), /single Apple/);
  s.users = [owner];
  s.groups = [{ id: 'group', attributes: { isInternalGroup: true, hasAccessToAllBuilds: true } }];
  s.groupTesters = [{ attributes: { email: 'other@example.invalid' } }];
  await assert.rejects(release(s.call, input, pause), /other than/);
  s.groups = [{ id: 'group', attributes: { name: 'Ball8 iPhone Owner', isInternalGroup: false } }];
  await assert.rejects(release(s.call, input, pause), /must be internal/);
  assert.deepEqual(s.writes, []);
});

test('refuses to assign a stale, invalid, expired, unconfirmed or store-eligible build', async () => {
  const s = store();
  for (const change of [
    { version: '5' },
    { expired: true },
    { processingState: 'INVALID' },
    { uploadedDate: '2026-03-01T00:00:00Z' },
    { buildAudienceType: 'APP_STORE_ELIGIBLE' },
    { buildAudienceType: undefined },
    { usesNonExemptEncryption: null },
  ]) {
    s.builds = [{ ...build, attributes: { ...build.attributes, ...change } }];
    await assert.rejects(release(s.call, complete, pause));
    assert.deepEqual(s.writes, []);
  }
});
