// The whole integration against the fake Gladys of the SDK
// (`@gladysassistant/integration-sdk/testing`), which checks the discovered
// devices, the states and the scene events like the host API does, and a
// fake Sankéo serving real (reduced) open data.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { validateWidgetContent } from '@gladysassistant/integration-sdk';

import { createApp, SCENE_ACTIONS, ACTIONS, IDLE_INTERVAL_MS } from '../src/app.js';
import { WIDGETS } from '../src/widgets.js';
import { TRIGGERS } from '../src/events.js';
import { formatTime } from '../src/time.js';
import {
  fakeSankeo,
  storePath,
  silent,
  encodeFeed,
  NOW,
  TZ,
  GTFS_URL,
  TRIP_UPDATES_URL,
  GTFS_ETAG,
} from './helpers/fixtures.js';

const CONFIG = {
  stop_1: 'Castillet',
  stop_1_line: 'ligne A',
  stop_1_direction: 'Languedoc',
  stop_2: 'gare tgv',
  stop_3: 'Nulle part',
  // A field of an older form: Sankéo has no traffic, it is ignored.
  lines: 'A, B',
  interval: '60',
  language: 'fr',
};
const URLS = { gtfsUrl: GTFS_URL, tripUpdatesUrl: TRIP_UPDATES_URL };
const PREFIX = 'ext:test-integration';
const CASTILLET_A = `${PREFIX}:stop:castillet_a_languedoc`;
const GARE = `${PREFIX}:stop:gare-tgv`;
const MINUTE = 60 * 1000;
const TRIP_UPDATES = 'trip_updates';

/**
 * @description The integration, connected to a fake Gladys and a fake Sankéo.
 * @param {object} [options] - `{ config, path, logger, tripUpdates }`:
 * `tripUpdates` the feed of the first reading (the real one by default).
 * @returns {Promise<object>} `{ gladys, app, api, clock, path }`.
 */
async function startApp({
  config = CONFIG,
  path = storePath(),
  logger = silent,
  tripUpdates = null,
} = {}) {
  const clock = { now: NOW };
  const api = fakeSankeo();
  if (tripUpdates) {
    api.state.tripUpdates = tripUpdates;
  }
  const gladys = createFakeGladys({ config });
  const app = createApp(gladys, {
    fetch: api,
    ...URLS,
    storePath: path,
    now: () => clock.now,
    timeZone: TZ,
    timers: false,
    logger,
  });
  await gladys.connect();
  await app.whenReady();
  return { gladys, app, api, clock, path };
}

/**
 * @description A trip update written like Sankéo writes it: the time and
 * the delay of its platform, the service day of the run.
 * @param {object} passage - The passage it updates.
 * @param {object} [fields] - `{ delay }` in minutes, or `{ cancelled }`.
 * @returns {object} For encodeFeed().
 */
const updateOf = (passage, { delay = 0, cancelled = false } = {}) => ({
  tripId: passage.trip.split('@')[0],
  startDate: passage.trip.split('@')[1],
  routeId: passage.lineId,
  cancelled,
  stops: cancelled
    ? []
    : [
        {
          stopId: passage.platform,
          time: Math.round((passage.scheduled + delay * MINUTE) / 1000),
          delay: Math.round(delay * 60),
        },
      ],
});

const created = async (gladys, externalId) => {
  const device = gladys.fake.discoveredDevices.find((d) => d.external_id === externalId);
  assert.ok(device, `${externalId} is offered`);
  await gladys.fake.deviceCreated(device);
  return device;
};
const eventsOf = (gladys, key) => gladys.fake.sceneEvents.filter((event) => event.key === key);
const realtimeReads = (app) => app.api.requests.byEndpoint[TRIP_UPDATES] ?? 0;

test('two stops become two devices; unknown names are reported', async (t) => {
  const { gladys, api } = await startApp();
  t.after(() => gladys.fake.shutdown());
  assert.deepEqual(
    gladys.fake.discoveredDevices.map((device) => [device.external_id, device.name]),
    [
      [CASTILLET_A, 'Sankéo Castillet (A → Languedoc)'],
      [GARE, 'Sankéo Gare TGV'],
    ],
  );
  const status = gladys.fake.connectionStatus;
  assert.equal(status.connected, true);
  assert.equal(
    status.message.fr,
    'Connecté au réseau Sankéo : 2 arrêt(s), temps réel lu toutes les 60 s. Inconnu ou ambigu : Nulle part.',
  );
  // The timetable once, the real time of both stops in one request; no alert.
  assert.deepEqual(
    api.calls.map((call) => call.path),
    [GTFS_URL, TRIP_UPDATES_URL],
  );
  // The first readings are a baseline: nothing fires.
  assert.deepEqual(gladys.fake.sceneEvents, []);
});

test('created devices get their states, sent again after the creation', async (t) => {
  const { gladys, app, api, clock } = await startApp();
  t.after(() => gladys.fake.shutdown());
  await created(gladys, CASTILLET_A);
  await created(gladys, GARE);
  const [next] = app.getSnapshot('castillet_a_languedoc').passages;
  assert.deepEqual(
    [next.trip, next.destination, next.realtime],
    ['0_21292853@20261208', 'Languedoc', true],
  );
  assert.equal(gladys.fake.lastState(`${CASTILLET_A}:wait`), Math.floor((next.at - NOW) / MINUTE));
  assert.equal(gladys.fake.lastState(`${CASTILLET_A}:next`), 'A → Languedoc · 4 min');
  // 34 s early: an early bus counts 0.
  assert.equal(gladys.fake.lastState(`${CASTILLET_A}:delay`), 0);
  assert.equal(gladys.fake.lastState(`${CASTILLET_A}:following`), 13);
  // Gare TGV: the 26 at the platform, 4 min late, then the C.
  assert.equal(
    gladys.fake.lastState(`${GARE}:next`),
    '26 → Chefdebien · À l’approche (+4 min de retard)',
  );
  assert.equal(gladys.fake.lastState(`${GARE}:following`), 3);
  // The bus gets four minutes late.
  api.state.tripUpdates = encodeFeed({
    timestamp: (NOW + MINUTE) / 1000,
    tripUpdates: [updateOf(next, { delay: 4 })],
  });
  clock.now += MINUTE;
  await app.readStops();
  assert.equal(gladys.fake.lastState(`${CASTILLET_A}:delay`), 4);
  assert.match(gladys.fake.lastState(`${CASTILLET_A}:next`), /\(\+4 min de retard\)$/);
});

test('departure soon: fired close to its mark, once, between two readings too', async (t) => {
  // The A towards Languedoc of 16:55, announced 10 minutes ahead
  // at the first reading (a baseline: nothing fires).
  const { gladys, app, api, clock } = await startApp({
    config: {
      stop_1: 'Castillet',
      stop_1_line: 'A',
      stop_1_direction: 'Languedoc',
      language: 'en',
    },
    tripUpdates: encodeFeed({
      tripUpdates: [
        {
          tripId: '0_21292853',
          startDate: '20261208',
          routeId: 'A',
          stops: [{ stopId: 'PEcast1', time: (NOW + 10 * MINUTE) / 1000, delay: 303 }],
        },
      ],
    }),
  });
  t.after(() => gladys.fake.shutdown());
  const [passage] = app.getSnapshot('castillet_a_languedoc').passages;
  assert.equal(passage.trip, '0_21292853@20261208');
  clock.now += MINUTE;
  const at = clock.now + 12 * MINUTE;
  api.state.tripUpdates = encodeFeed({
    timestamp: clock.now / 1000,
    tripUpdates: [updateOf(passage, { delay: (at - passage.scheduled) / MINUTE })],
  });
  await app.readStops({ force: true });
  const ours = () =>
    eventsOf(gladys, TRIGGERS.DEPARTURE_SOON).filter(
      (event) => event.data.time === formatTime(at, TZ),
    );
  assert.deepEqual(ours(), []);
  // Seven minutes later, without a reading: the 5-minute mark (between readings).
  clock.now += 7 * MINUTE + 10000;
  await app.checkReminders();
  assert.deepEqual(
    ours().map((event) => [event.data.minutes, event.data.line, event.data.destination]),
    [['5', 'A', 'Languedoc']],
  );
  assert.equal(ours()[0].data.stop, CASTILLET_A);
  assert.match(
    ours()[0].data.summary,
    new RegExp(`^A towards Languedoc leaves Castillet in 5 min \\(${formatTime(at, TZ)}`),
  );
  await app.checkReminders();
  await app.readStops({ force: true });
  assert.equal(ours().length, 1);
});

test('departure cancelled: fired once per trip of the next hour, kept across a restart', async (t) => {
  const path = storePath();
  const config = { stop_1: 'Castillet', stop_1_line: 'B', language: 'fr' };
  const { gladys, app, api, clock } = await startApp({ config, path });
  t.after(() => gladys.fake.shutdown());
  const passage = app
    .getSnapshot('castillet_b')
    .passages.filter((entry) => entry.destination === 'Roseraie')[0];
  assert.equal(formatTime(passage.scheduled, TZ), '16:59');
  api.state.tripUpdates = encodeFeed({ tripUpdates: [updateOf(passage, { cancelled: true })] });
  await app.readStops({ force: true });
  await app.readStops({ force: true });
  const cancelled = eventsOf(gladys, TRIGGERS.DEPARTURE_CANCELLED);
  assert.deepEqual(
    cancelled.map((event) => [event.data.line, event.data.time, event.data.stop]),
    [['B', '16:59', `${PREFIX}:stop:castillet_b`]],
  );
  assert.equal(cancelled[0].data.summary, 'Le B de 16:59 vers Roseraie à Castillet est supprimé.');
  // Shown in the widget, left out of the waits.
  const widget = await gladys.fake.widgetGet(WIDGETS.DEPARTURES, { settings: {}, language: 'fr' });
  assert.deepEqual(
    widget.data.content.components[2].items
      .filter((item) => item.label === 'B → Roseraie')
      .map((item) => [item.value, item.color]),
    [['supprimé 16:59 · 25 min · 43 min', 'warning']],
  );
  // A restart on the same /data: nothing replayed, nothing downloaded again.
  const second = createFakeGladys({ config });
  t.after(() => second.fake.shutdown());
  const calls = api.calls.length;
  clock.now += MINUTE;
  const restarted = createApp(second, {
    fetch: api,
    ...URLS,
    storePath: path,
    now: () => clock.now,
    timeZone: TZ,
    timers: false,
    logger: silent,
  });
  await second.connect();
  await restarted.whenReady();
  await restarted.readStops({ force: true });
  assert.deepEqual(eventsOf(second, TRIGGERS.DEPARTURE_CANCELLED), []);
  assert.deepEqual(
    api.calls.slice(calls).map((call) => call.path),
    [TRIP_UPDATES_URL, TRIP_UPDATES_URL],
  );
});

test('a platform skipped at the first reading: a cancelled passage, a baseline', async (t) => {
  // The B towards Roseraie of 16:59 skipping Castillet (a diversion),
  // written like Sankéo writes it (no time, the service day). The feed holds
  // no other update: the others keep their timetable.
  const { gladys, app } = await startApp({
    config: {
      stop_1: 'Castillet',
      stop_1_line: 'B',
      stop_1_direction: 'Roseraie',
      language: 'fr',
    },
    tripUpdates: encodeFeed({
      tripUpdates: [
        {
          tripId: '0_21309061',
          startDate: '20261208',
          routeId: 'B',
          stops: [{ stopId: 'PEcast2', skipped: true }],
        },
      ],
    }),
  });
  t.after(() => gladys.fake.shutdown());
  const stop = `${PREFIX}:stop:castillet_b_roseraie`;
  await created(gladys, stop);
  assert.deepEqual(
    app
      .getSnapshot('castillet_b_roseraie')
      .passages.map((p) => [p.destination, formatTime(p.scheduled, TZ), p.cancelled]),
    [
      ['Roseraie', '16:59', true],
      ['Roseraie', '17:16', false],
      ['Roseraie', '17:34', false],
      ['Roseraie', '17:50', false],
    ],
  );
  // Left out of the waits: the next bus is the one of 17:16, by the timetable.
  assert.equal(gladys.fake.lastState(`${stop}:next`), 'B → Roseraie · 25 min (théorique)');
  // Already cancelled at the first reading: no event.
  await app.readStops({ force: true });
  assert.deepEqual(eventsOf(gladys, TRIGGERS.DEPARTURE_CANCELLED), []);
  const widget = await gladys.fake.widgetGet(WIDGETS.DEPARTURES, { settings: {}, language: 'fr' });
  assert.deepEqual(
    widget.data.content.components[2].items.map((item) => [item.label, item.value]),
    [['B → Roseraie', 'supprimé 16:59 · 25 min · 43 min']],
  );
});

test('without an estimate: the timetable, said so, no delay published', async (t) => {
  const { gladys, app, api } = await startApp({
    config: {
      stop_1: 'Castillet',
      stop_1_line: 'A',
      stop_1_direction: 'Languedoc',
      language: 'fr',
    },
  });
  t.after(() => gladys.fake.shutdown());
  const stop = CASTILLET_A;
  await created(gladys, stop);
  const delays = () =>
    gladys.fake.states.filter((state) => state.device_feature_external_id === `${stop}:delay`)
      .length;
  const published = delays();
  assert.equal(published, 1);
  api.state.tripUpdates = encodeFeed({ tripUpdates: [] });
  await app.readStops({ force: true });
  assert.equal(gladys.fake.lastState(`${stop}:next`), 'A → Languedoc · 4 min (théorique)');
  assert.equal(delays(), published);
});

test('one request for every stop; quiet stops every 10 minutes', async (t) => {
  const { gladys, app, clock } = await startApp({
    config: {
      stop_1: 'Castillet',
      stop_2: 'Gare TGV',
      stop_2_line: '6',
      interval: '30',
      added_stops: [
        { stop: 'arago-bompas', line: '', direction: '' },
        { stop: 'arago-st-esteve', line: '2', direction: '' },
      ],
    },
  });
  t.after(() => gladys.fake.shutdown());
  assert.equal(app.getStops().length, 4);
  // The stored stop code and route id, read back.
  assert.equal(app.getStops()[3].name, 'Arago (St-Estève) (2)');
  const before = realtimeReads(app);
  clock.now += 31 * 1000;
  await app.readStops();
  assert.equal(realtimeReads(app), before + 1, 'four devices, one request');
  // The 15 only ends at Castillet in the fixture (an arrival, never a
  // departure): nothing in the next half hour, read every 10 minutes.
  const quietStop = await startApp({
    config: { stop_1: 'Castillet', stop_1_line: '15' },
  });
  t.after(() => quietStop.gladys.fake.shutdown());
  const quiet = realtimeReads(quietStop.app);
  quietStop.clock.now += MINUTE;
  await quietStop.app.readStops();
  assert.equal(realtimeReads(quietStop.app), quiet);
  quietStop.clock.now += IDLE_INTERVAL_MS;
  await quietStop.app.readStops();
  assert.equal(realtimeReads(quietStop.app), quiet + 1);
});

test('the open data down: a clear status; without real time, the timetable', async (t) => {
  const { gladys, app, api, clock } = await startApp();
  t.after(() => gladys.fake.shutdown());
  await created(gladys, CASTILLET_A);
  api.state.fail = 503;
  clock.now += 2 * MINUTE;
  await app.readStops();
  assert.equal(gladys.fake.connectionStatus.connected, false);
  assert.match(gladys.fake.connectionStatus.message.en, /do not answer \(trip_updates: HTTP 503\)/);
  // The timetable kept in /data still gives the departures.
  assert.match(gladys.fake.lastState(`${CASTILLET_A}:next`), /\(théorique\)$/);
  api.state.fail = null;
  clock.now += 2 * MINUTE;
  await app.readStops();
  assert.equal(gladys.fake.connectionStatus.connected, true);
  assert.doesNotMatch(gladys.fake.lastState(`${CASTILLET_A}:next`), /théorique/);
  // The real time alone failing (the timetable is kept): the status says it,
  // the timetable meanwhile.
  api.state.failRealtime = 502;
  clock.now += 2 * MINUTE;
  await app.readStops();
  assert.equal(gladys.fake.connectionStatus.connected, false);
  assert.match(gladys.fake.lastState(`${CASTILLET_A}:next`), /\(théorique\)$/);
});

test('widgets: followed stops, a typed stop; valid in every language', async (t) => {
  const { gladys } = await startApp();
  t.after(() => gladys.fake.shutdown());
  for (const language of ['en', 'fr', 'de', 'es']) {
    const answers = [
      await gladys.fake.widgetGet(WIDGETS.DEPARTURES, { settings: {}, language }),
      await gladys.fake.widgetGet(WIDGETS.DEPARTURES, {
        settings: { stops: [CASTILLET_A, GARE] },
        language,
      }),
      await gladys.fake.widgetGet(WIDGETS.DEPARTURES, {
        settings: { stop_name: 'Gare TGV', line: '6' },
        language,
      }),
    ];
    for (const answer of answers) {
      assert.equal(answer.success, true);
      assert.deepEqual(validateWidgetContent(answer.data.content), [], language);
    }
  }
  const typed = await gladys.fake.widgetGet(WIDGETS.DEPARTURES, {
    settings: { stop_name: 'Gare TGV', line: '6' },
    language: 'fr',
  });
  const [heading, , status] = typed.data.content.components;
  assert.equal(heading.text, 'Gare TGV (6)');
  assert.deepEqual(
    status.items.map((item) => [item.label, item.value]),
    // The 6 ending at the station is an arrival: only the ones leaving.
    [['6 → Templiers', '14 min · 36 min']],
  );
  const unknown = await gladys.fake.widgetGet(WIDGETS.DEPARTURES, {
    settings: { stop_name: 'Gare TGV', line: 'Z9' },
    language: 'en',
  });
  assert.equal(unknown.data.content.components[0].text, 'Unknown or ambiguous: Z9.');
});

test('scene action: the next departures of a stop', async (t) => {
  const { gladys } = await startApp();
  t.after(() => gladys.fake.shutdown());
  const next = await gladys.fake.sceneAction(SCENE_ACTIONS.GET_NEXT_DEPARTURES, {
    stop: GARE,
  });
  assert.equal(next.success, true);
  const { outputs } = next.data;
  assert.deepEqual(
    [outputs.found, outputs.line, outputs.destination, outputs.minutes, outputs.realtime],
    [true, '26', 'Chefdebien', 0, true],
  );
  assert.equal(outputs.delay_minutes, 4);
  // The C towards Sankéo follows.
  assert.equal(
    outputs.summary,
    'Prochain passage à Gare TGV : 26 vers Chefdebien à l’approche. Le suivant dans 3 min.',
  );
  // No device given: the first stop.
  const first = await gladys.fake.sceneAction(SCENE_ACTIONS.GET_NEXT_DEPARTURES, {});
  assert.equal(first.data.outputs.stop_name, 'Castillet (A → Languedoc)');
  assert.deepEqual(Object.values(SCENE_ACTIONS), ['get_next_departures']);
});

test('configuration actions: test, find a stop, diagnostic', async (t) => {
  const { gladys, api } = await startApp();
  t.after(() => gladys.fake.shutdown());
  const tested = await gladys.fake.action(ACTIONS.TEST_CONNECTION);
  assert.equal(tested.success, true);
  const fr = tested.data.message.fr;
  assert.match(fr, /^Open data Sankéo joint : 20 lignes, 447 arrêts/);
  assert.match(fr, /Castillet \(A → Languedoc\) : 5 passage\(s\), prochain A dans 4 min/);
  assert.match(fr, /Gare TGV : 34 passage\(s\), prochain 26 à l’approche/);
  assert.match(fr, /inconnu ou ambigu : Nulle part$/);
  // The timetable asked again with If-None-Match: a 304.
  const gtfs = api.calls.filter((call) => call.path === GTFS_URL);
  assert.equal(gtfs.length, 2);
  assert.equal(gtfs[1].headers['if-none-match'], GTFS_ETAG);
  const found = await gladys.fake.action(ACTIONS.SEARCH_STOP, { query: 'gare tgv' });
  const text = found.data.message.fr;
  assert.match(text, /^Saisissez le nom/);
  // The ids of the platforms, the lines in the order of the network.
  assert.match(
    text,
    /\n• Gare TGV \[PEgare1, PEgare2\] → 3, 4, 5EX, 5, 6, 10, 11, 21, 25, 26, B, C$/,
  );
  const short = await gladys.fake.action(ACTIONS.SEARCH_STOP, { query: 'r' });
  assert.match(short.data.message.en, /at least two letters/);
  const none = await gladys.fake.action(ACTIONS.SEARCH_STOP, { query: 'zzz' });
  assert.equal(none.data.message.en, 'No stop matches "zzz".');
  const diagnostic = await gladys.fake.action(ACTIONS.DIAGNOSTIC);
  assert.match(diagnostic.data.message.en, /Sankéo diagnostic/);
});

test('test the connection: the open data unreachable', async (t) => {
  const { gladys, api } = await startApp();
  t.after(() => gladys.fake.shutdown());
  api.state.fail = 'network';
  const tested = await gladys.fake.action(ACTIONS.TEST_CONNECTION);
  // The timetable kept answers for the lines and stops; the real time says
  // the failure.
  assert.match(tested.data.message.fr, /^Open data Sankéo joint : 20 lignes, 447 arrêts · /);
  assert.match(
    tested.data.message.fr,
    / · Open data Sankéo : l’open data du réseau Sankéo ne répond pas · /,
  );
  assert.match(tested.data.message.en, /Sankéo open data: the open data of Sankéo do not answer/);
});

test('add, list and remove stops with the buttons, beyond the three of the form', async (t) => {
  const { gladys, app } = await startApp();
  t.after(() => gladys.fake.shutdown());
  const added = await gladys.fake.action(ACTIONS.ADD_STOP, {
    stop: 'gare tgv',
    line: 'ligne 6',
  });
  assert.match(added.data.message.en, /^Stop added: Gare TGV \(6\)\. 3 stop\(s\)/);
  // Stored as resolved: the stop code and the route id of the 6.
  assert.deepEqual(gladys.fake.config.added_stops, [
    { stop: 'gare-tgv', line: '6', direction: '' },
  ]);
  assert.ok(
    gladys.fake.discoveredDevices.some(
      (device) => device.external_id === `${PREFIX}:stop:gare-tgv_6`,
    ),
  );
  const snapshot = app.getSnapshot('gare-tgv_6');
  assert.ok(snapshot.passages.length > 0);
  assert.ok(snapshot.passages.every((p) => p.lineId === '6' && p.line === '6'));
  const again = await gladys.fake.action(ACTIONS.ADD_STOP, {
    stop: 'Gare TGV',
    line: '6',
  });
  assert.match(again.data.message.en, /already followed/);
  const unknown = await gladys.fake.action(ACTIONS.ADD_STOP, { stop: 'Nowhere' });
  assert.equal(unknown.data.message.en, 'Unknown or ambiguous: Nowhere.');
  const list = await gladys.fake.action(ACTIONS.LIST_STOPS);
  assert.equal(
    list.data.message.fr,
    '4 arrêt(s) suivi(s) :\n' +
      '1. Castillet (A → Languedoc) (formulaire, arrêt 1)\n' +
      '2. Gare TGV (formulaire, arrêt 2)\n' +
      '3. Nulle part (formulaire, arrêt 3, inconnu ou ambigu)\n' +
      '4. Gare TGV (6)',
  );
  const inForm = await gladys.fake.action(ACTIONS.REMOVE_STOP, { stop: '2' });
  assert.match(inForm.data.message.en, /is stop 2 of the form/);
  const removed = await gladys.fake.action(ACTIONS.REMOVE_STOP, { stop: '4' });
  assert.match(removed.data.message.en, /^Stop removed: Gare TGV \(6\)/);
  assert.deepEqual(gladys.fake.config.added_stops, []);
  assert.equal(app.getStops().length, 2);
});
