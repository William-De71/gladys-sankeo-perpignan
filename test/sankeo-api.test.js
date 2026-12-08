import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

import {
  API_KEY,
  createSankeoClient,
  fingerprint,
  USER_AGENT,
  GTFS_URL,
  TRIP_UPDATES_URL,
} from '../src/sankeo-api.js';
import {
  fakeSankeo,
  GTFS_ZIP,
  GTFS_ETAG,
  makeZip,
  GTFS_URL as TEST_GTFS_URL,
  TRIP_UPDATES_URL as TEST_TRIP_UPDATES_URL,
} from './helpers/fixtures.js';

const urls = {
  gtfsUrl: TEST_GTFS_URL,
  tripUpdatesUrl: TEST_TRIP_UPDATES_URL,
};

test('the official feeds of Sankéo by default', () => {
  // Mecatran, with the public key Sankéo publishes with its dataset.
  assert.equal(API_KEY, '612f606b5e3b0a3e6e1f441a2c4a050f6a345b55');
  assert.equal(
    GTFS_URL,
    `https://eur.mecatran.com/utw/ws/gtfsfeed/static/perpignan?apiKey=${API_KEY}`,
  );
  assert.equal(
    TRIP_UPDATES_URL,
    `https://eur.mecatran.com/utw/ws/gtfsfeed/realtime/perpignan?apiKey=${API_KEY}`,
  );
  assert.match(USER_AGENT, /^gladys-sankeo-perpignan\//);
});

test('the timetable, then null on a 304 to If-None-Match; the feed decoded', async () => {
  const fetch = fakeSankeo();
  const api = createSankeoClient({ fetch, ...urls });
  const answer = await api.gtfs();
  // The version is the ETag of Mecatran, marked as such.
  assert.equal(answer.version, `etag:${GTFS_ETAG}`);
  assert.equal(answer.zip.length, GTFS_ZIP.length);
  assert.equal(fetch.calls[0].headers['if-none-match'], undefined);
  // Unchanged: the ETag sent back as received (no quotes), a 304.
  assert.equal(await api.gtfs(`etag:${GTFS_ETAG}`), null);
  assert.equal(fetch.calls[1].headers['if-none-match'], GTFS_ETAG);
  assert.equal(fetch.calls[1].headers['if-modified-since'], undefined);
  // A new zip of the night, a new ETag: read again.
  fetch.state.zip = makeZip({ 'agency.txt': 'agency_id\n1\n' });
  fetch.state.etag = 'mecatran-perpignan-databundle-gtfs-16119-1796783424105-70064900';
  const changed = await api.gtfs(`etag:${GTFS_ETAG}`);
  assert.equal(changed.version, `etag:${fetch.state.etag}`);
  assert.equal((await api.tripUpdates()).tripUpdates.length, 72);
  assert.deepEqual(api.requests.byEndpoint, { gtfs: 3, trip_updates: 1 });
  assert.equal(api.requests.notModified, 1);
  assert.deepEqual(
    fetch.calls.map((call) => call.path),
    [TEST_GTFS_URL, TEST_GTFS_URL, TEST_GTFS_URL, TEST_TRIP_UPDATES_URL],
  );
  assert.ok(fetch.calls.every((call) => call.headers['user-agent'] === USER_AGENT));
});

test('a server with Last-Modified only: If-Modified-Since', async () => {
  const fetch = fakeSankeo();
  fetch.state.etag = '';
  fetch.state.lastModified = 'Tue, 08 Dec 2026 02:30:00 GMT';
  const api = createSankeoClient({ fetch, ...urls });
  assert.equal((await api.gtfs()).version, 'Tue, 08 Dec 2026 02:30:00 GMT');
  assert.equal(await api.gtfs('Tue, 08 Dec 2026 02:30:00 GMT'), null);
  assert.equal(fetch.calls[1].headers['if-modified-since'], 'Tue, 08 Dec 2026 02:30:00 GMT');
  assert.equal(fetch.calls[1].headers['if-none-match'], undefined);
});

test('a server without ETag nor Last-Modified: the SHA-1, compared after download', async () => {
  const fetch = fakeSankeo();
  fetch.state.etag = '';
  const api = createSankeoClient({ fetch, ...urls });
  const answer = await api.gtfs();
  const sha1 = createHash('sha1').update(GTFS_ZIP).digest('hex');
  assert.equal(answer.version, sha1);
  assert.equal(fingerprint(GTFS_ZIP), sha1);
  // A SHA-1 is neither an ETag nor a date: no conditional header, the zip
  // compared once received.
  assert.equal(await api.gtfs(sha1), null);
  assert.equal(fetch.calls[1].headers['if-modified-since'], undefined);
  assert.equal(fetch.calls[1].headers['if-none-match'], undefined);
  assert.equal(api.requests.notModified, 1);
  fetch.state.zip = makeZip({ 'agency.txt': 'agency_id\n1\n' });
  assert.notEqual((await api.gtfs(sha1)).version, sha1);
});

test('errors: unreachable, busy, invalid', async () => {
  const fetch = fakeSankeo();
  const api = createSankeoClient({ fetch, ...urls });
  fetch.state.fail = 'network';
  await assert.rejects(api.tripUpdates(), { kind: 'unreachable', message: 'ECONNREFUSED' });
  fetch.state.fail = 503;
  await assert.rejects(api.tripUpdates(), { kind: 'busy', status: 503 });
  fetch.state.fail = 404;
  await assert.rejects(api.gtfs(), { kind: 'invalid' });
  fetch.state.fail = null;
  fetch.state.tripUpdates = Buffer.from('<html>oops</html>');
  await assert.rejects(api.tripUpdates(), { kind: 'invalid' });
  assert.equal(api.requests.failed, 4);
});
