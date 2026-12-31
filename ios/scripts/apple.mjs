// Apple calls for one approved internal build. Use only Node standard libraries.
// Never print Apple responses, account details, JWTs or diagnostics in a public job.
import { createPrivateKey, sign } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';

const bundle = 'com.hafnium49.ball8';
const origin = 'https://api.appstoreconnect.apple.com';
const groupName = 'Ball8 iPhone Owner';
const ref = (type, id) => ({ type, id });
const attributes = (item) => item?.attributes ?? {};

class ReleaseError extends Error {}
function check(ok, reason) {
  if (!ok) throw new ReleaseError(reason);
}

export function client({ keyID, issuer, pem }, send = fetch) {
  const key = createPrivateKey(pem);
  check(
    key.asymmetricKeyType === 'ec' && key.asymmetricKeyDetails.namedCurve === 'prime256v1',
    'Expected an Apple team signing key.',
  );
  const encode = (data) => Buffer.from(JSON.stringify(data)).toString('base64url');
  function authorization() {
    const now = Math.floor(Date.now() / 1000);
    const head = encode({ alg: 'ES256', kid: keyID, typ: 'JWT' });
    const claims = encode({ iss: issuer, iat: now, exp: now + 300, aud: 'appstoreconnect-v1' });
    const payload = head + '.' + claims;
    const signature = sign('sha256', Buffer.from(payload), { key, dsaEncoding: 'ieee-p1363' });
    return 'Bearer ' + payload + '.' + signature.toString('base64url');
  }
  return async (path, query = {}, data) => {
    check(/^\/[a-zA-Z0-9/-]+$/.test(path), 'Unexpected Apple API path.');
    const url = new URL('/v1' + path, origin);
    url.search = new URLSearchParams(query);
    const options = {
      method: data ? 'POST' : 'GET',
      redirect: 'error',
      headers: { Authorization: authorization(), 'Content-Type': 'application/json' },
      body: data ? JSON.stringify({ data }) : undefined,
    };
    for (let attempt = 0; ; attempt++) {
      const response = await send(url, { ...options, signal: AbortSignal.timeout(30000) });
      if (!data && attempt < 3 && (response.status === 429 || response.status >= 500)) {
        await sleep(5000 * (attempt + 1));
        continue;
      }
      check(
        response.ok,
        'Apple ' +
          path.split('/')[1] +
          ' request failed (HTTP ' +
          response.status +
          '). Check team key access and any pending agreements.',
      );
      if (response.status === 204) return;
      const json = await response.json();
      check(
        !json.links?.next && json.data != null,
        'Apple returned incomplete results. Distribution paused.',
      );
      return json.data;
    }
  };
}

async function waitFor(read, attempts, pause, message) {
  for (let i = 0; i < attempts; i++) {
    const value = await read();
    if (value) return value;
    if (i === 0) console.log(message);
    if (i + 1 < attempts) await pause(30000);
  }
  throw new ReleaseError(message + ' Rerun this same job after Apple is ready.');
}

async function appRecord(api, pause) {
  const read = async () => {
    const apps = await api('/apps', { 'filter[bundleId]': bundle });
    check(
      apps.length <= 1 && apps.every((a) => a.id && attributes(a).bundleId === bundle),
      'Apple returned a different or ambiguous app record.',
    );
    return apps[0];
  };
  const existing = await read();
  if (existing) return existing;
  const ids = await api('/bundleIds', { 'filter[identifier]': bundle });
  check(ids.length <= 1, 'Multiple App IDs matched the game.');
  const item =
    ids[0] ??
    (await api(
      '/bundleIds',
      {},
      {
        type: 'bundleIds',
        attributes: { identifier: bundle, platform: 'IOS', name: 'Be the Ball 8' },
      },
    ));
  check(
    attributes(item).identifier === bundle && ['IOS', 'UNIVERSAL'].includes(attributes(item).platform),
    'App ID registration did not return the expected iPhone identifier.',
  );
  return waitFor(
    read,
    41,
    pause,
    'Waiting up to 20 minutes for the app record at https://appstoreconnect.apple.com/apps ' +
      'using iOS, Be the Ball 8, English (US), com.hafnium49.ball8 and BALL8-001.',
  );
}

async function owner(api) {
  const users = await api('/users', {
    'filter[roles]': 'ACCOUNT_HOLDER',
    'fields[users]': 'roles,username',
  });
  const { username, roles } = attributes(users[0]);
  check(
    users.length === 1 && roles?.includes('ACCOUNT_HOLDER') && /^[^@\s]+@[^@\s]+$/.test(username),
    'Could not identify a single Apple Account Holder. No other recipient is allowed.',
  );
  return username.toLowerCase();
}

async function members(api, group, email) {
  const list = await api('/betaGroups/' + group.id + '/betaTesters', { 'fields[betaTesters]': 'email' });
  check(
    list.length <= 1 && list.every((t) => attributes(t).email?.toLowerCase() === email),
    'A group would make the build available to someone other than the Account Holder.',
  );
  return list;
}

function privateGroup(group) {
  const a = attributes(group);
  check(
    group.id &&
      a.name === groupName &&
      a.isInternalGroup === true &&
      a.hasAccessToAllBuilds === false &&
      !a.publicLinkEnabled &&
      !a.publicLink,
    'The dedicated group must be internal, without a public link or automatic distribution.',
  );
}

async function audience(api, app, email) {
  const groups = await api('/apps/' + app.id + '/betaGroups');
  const own = groups.filter((g) => attributes(g).name === groupName);
  check(own.length <= 1, 'Multiple owner groups found.');
  for (const g of groups) {
    const a = attributes(g);
    if (a.name === groupName) privateGroup(g);
    if (a.isInternalGroup !== false && (a.hasAccessToAllBuilds !== false || a.name === groupName)) {
      await members(api, g, email);
    }
  }
  return own[0];
}

async function assign(api, app, build, email, pause) {
  let group = await audience(api, app, email);
  if (!group) {
    group = await api(
      '/betaGroups',
      {},
      {
        type: 'betaGroups',
        attributes: { name: groupName, isInternalGroup: true, hasAccessToAllBuilds: false },
        relationships: { app: { data: ref('apps', app.id) } },
      },
    );
  }
  privateGroup(group);
  const root = '/betaGroups/' + group.id;
  const current = await members(api, group, email);
  if (!current.length) {
    const testers = await api('/betaTesters', {
      'filter[email]': email,
      'fields[betaTesters]': 'email',
    });
    check(
      testers.length <= 1 && testers.every((t) => attributes(t).email?.toLowerCase() === email),
      'Apple returned a different or ambiguous beta tester.',
    );
    if (testers.length) {
      await api(root + '/relationships/betaTesters', {}, [ref('betaTesters', testers[0].id)]);
    } else {
      await api(
        '/betaTesters',
        {},
        {
          type: 'betaTesters',
          attributes: { email },
          relationships: { betaGroups: { data: [ref('betaGroups', group.id)] } },
        },
      );
    }
  }
  await waitFor(
    async () => (await members(api, group, email)).length === 1,
    5,
    pause,
    'Waiting for Apple to confirm owner membership.',
  );
  const assigned = async () =>
    (await api(root + '/relationships/builds', { limit: 200 })).some((b) => b.id === build.id);
  if (!(await assigned())) await api(root + '/relationships/builds', {}, [ref('builds', build.id)]);
  await waitFor(assigned, 5, pause, 'Waiting for Apple to confirm group assignment.');
  console.log('Verified the internal-only build and its assignment to the Account Holder group.');
}

export async function release(api, { number, version, phase, created }, pause = sleep) {
  check(
    ['prepare', 'finish'].includes(phase) &&
      /^[1-9]\d{0,3}$/.test(number) &&
      /^[0-9]+(?:\.[0-9]+){1,2}$/.test(version) &&
      Number.isFinite(Date.parse(created)),
    'Expected an approved workflow run, build number and marketing version.',
  );
  const app = await appRecord(api, pause);
  const email = await owner(api);
  await audience(api, app, email);
  const find = async () => {
    const builds = await api('/builds', {
      'filter[app]': app.id,
      'filter[version]': number,
      'filter[preReleaseVersion.version]': version,
      'filter[preReleaseVersion.platform]': 'IOS',
    });
    check(builds.length <= 1, 'Apple returned multiple matching builds.');
    if (!builds.length) return null;
    const a = attributes(builds[0]);
    check(
      a.version === number && Date.parse(a.uploadedDate) >= Date.parse(created) && a.expired === false,
      'Build number in use by an earlier upload or the build has expired.',
    );
    check(['PROCESSING', 'VALID'].includes(a.processingState), 'Apple rejected the uploaded build.');
    return builds[0];
  };
  if (phase === 'prepare') return (await find()) ? 'resume' : 'upload';
  const processed = await waitFor(
    async () => {
      const b = await find();
      return attributes(b).processingState === 'VALID' && b;
    },
    61,
    pause,
    'Waiting for Apple to process this iPhone build.',
  );
  check(
    attributes(processed).buildAudienceType === 'INTERNAL_ONLY' &&
      attributes(processed).usesNonExemptEncryption === false,
    'Apple did not confirm the internal-only audience and encryption status.',
  );
  await assign(api, app, processed, email, pause);
  return 'delivered';
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const input = JSON.parse(readFileSync(0, 'utf8'));
    const result = await release(client(input), input);
    if (result === 'resume') process.exitCode = 2;
  } catch (error) {
    console.error(
      error instanceof ReleaseError
        ? error.message
        : 'Apple verification failed. Check network and team key format.',
    );
    process.exitCode = 1;
  }
}
