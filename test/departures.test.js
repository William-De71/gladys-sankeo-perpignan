import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  directionTerms,
  serviceStart,
  indexTripUpdates,
  applyRealtime,
  buildPassages,
  minutesLeft,
  upcomingPassages,
  cancelledPassages,
  routeOf,
  EARLY_LIMIT_S,
  FROZEN_RUN,
  frozenStart,
} from '../src/departures.js';
import { decodeFeed } from '../src/gtfs-rt.js';
import {
  NOW,
  TRIP_UPDATES,
  encodeFeed,
  paris,
  passage,
  fixturePassages,
  GTFS_ZIP,
} from './helpers/fixtures.js';
import { readGtfs } from '../src/gtfs.js';
import { groupStops } from '../src/network.js';

const MINUTE = 60 * 1000;
const index = (tripUpdates) => indexTripUpdates(decodeFeed(encodeFeed({ tripUpdates })));
// The platforms of Castillet: towards the west and south (the A, the 2, the
// C…), towards the east (the 1, the B…); a platform of Catalogne before.
const CASTILLET_1 = 'PEcast1';
const CASTILLET_2 = 'PEcast2';
const CATALOGNE = 'PEcptc2';

test('GTFS times count from noon minus 12 hours, even when the clocks change', () => {
  assert.equal(serviceStart('20261208'), Date.parse('2026-12-07T23:00:00Z'));
  // 25 October 2026: back to winter time at 03:00. Noon minus 12 hours is
  // 01:00 summer time, not midnight.
  assert.equal(serviceStart('20261025'), Date.parse('2026-10-24T23:00:00Z'));
  // The time of the fixture is 16:50:03 of the service day of the 8th.
  assert.equal(paris('16:50:03'), NOW);
  assert.deepEqual(directionTerms('Le Soler | Roseraie'), ['le soler', 'roseraie']);
  assert.deepEqual(directionTerms(''), []);
});

test('real time: the estimate of the platform closest to the timetable', () => {
  const scheduled = paris('16:55');
  const at = (minutes) => (scheduled + minutes * MINUTE) / 1000;
  const updates = index([
    {
      // A loop calls twice at one platform.
      tripId: '1',
      startDate: '20261208',
      stops: [
        { stopId: CASTILLET_1, time: at(-40), delay: 0 },
        { stopId: CATALOGNE, time: at(-5), delay: 0 },
        { stopId: CASTILLET_1, time: at(3), delay: 180 },
        { stopId: CASTILLET_1, time: at(2), delay: 120 },
      ],
    },
    { tripId: '2', startDate: '20261208', cancelled: true },
    // A skipped platform (no time: a diversion).
    { tripId: '3', startDate: '20261208', stops: [{ stopId: CASTILLET_1, skipped: true }] },
    // A platform left out in the middle of a run: the platform before gives
    // its delay.
    {
      tripId: '4',
      startDate: '20261208',
      stops: [{ stopId: CATALOGNE, time: at(-5) + 30, delay: 30 }],
    },
  ]);
  assert.equal(updates.get('1').startDate, '20261208');
  assert.deepEqual(applyRealtime(updates.get('1'), CASTILLET_1, scheduled, NOW), {
    at: scheduled + 2 * MINUTE,
    realtime: true,
    cancelled: false,
    passed: false,
  });
  assert.equal(applyRealtime(updates.get('2'), CASTILLET_1, scheduled, NOW).cancelled, true);
  // A cancelled trip of today says nothing of tomorrow.
  assert.equal(
    applyRealtime(updates.get('2'), CASTILLET_1, scheduled + 24 * 60 * MINUTE, NOW).cancelled,
    false,
  );
  assert.equal(
    applyRealtime(updates.get('3'), CASTILLET_1, scheduled + MINUTE, NOW).cancelled,
    true,
  );
  // No update, or one of another day: the timetable only.
  assert.deepEqual(applyRealtime(undefined, CASTILLET_1, scheduled, NOW), {
    at: scheduled,
    realtime: false,
    cancelled: false,
    passed: false,
  });
  assert.equal(
    applyRealtime(updates.get('1'), CASTILLET_1, scheduled + 24 * 60 * MINUTE, NOW).realtime,
    false,
  );
  assert.deepEqual(applyRealtime(updates.get('4'), CASTILLET_2, scheduled, NOW), {
    at: scheduled + 30000,
    realtime: true,
    cancelled: false,
    passed: false,
  });
  // A platform missing from the update of a run under way with no delay
  // before it, due within half an hour, is passed.
  const missing = index([{ tripId: '5', stops: [{ stopId: CATALOGNE, time: at(-5) }] }]);
  assert.deepEqual(applyRealtime(missing.get('5'), CASTILLET_2, scheduled, NOW), {
    at: scheduled,
    realtime: false,
    cancelled: false,
    passed: true,
  });
  // Due later, it keeps its timetable.
  assert.deepEqual(applyRealtime(missing.get('5'), CASTILLET_2, scheduled + 35 * MINUTE, NOW), {
    at: scheduled + 35 * MINUTE,
    realtime: false,
    cancelled: false,
    passed: false,
  });
  // The run of another day (21 hours later) says nothing of it.
  assert.equal(
    applyRealtime(missing.get('5'), CASTILLET_2, scheduled + 21 * 60 * MINUTE, NOW).passed,
    false,
  );
  // A time without a delay (Sankéo always sends both): the time is the
  // estimate.
  const timeOnly = index([{ tripId: '7', stops: [{ stopId: CATALOGNE, time: at(2) }] }]);
  assert.deepEqual(timeOnly.get('7').stops, [
    { stopId: CATALOGNE, at: scheduled + 2 * MINUTE, delay: null, skipped: false },
  ]);
  assert.deepEqual(applyRealtime(timeOnly.get('7'), CATALOGNE, scheduled, NOW), {
    at: scheduled + 2 * MINUTE,
    realtime: true,
    cancelled: false,
    passed: false,
  });
  // A start_date that is no date is ignored.
  assert.equal(index([{ tripId: '6', startDate: 'soon' }]).get('6').startDate, '');
  // A platform sent as NO_DATA (none at Sankéo, seen elsewhere on Mecatran)
  // carries nothing: left out.
  const noData = indexTripUpdates({
    tripUpdates: [
      {
        tripId: '8',
        startDate: '20261208',
        cancelled: false,
        delay: null,
        stops: [
          { stopId: CATALOGNE, arrival: null, departure: null, skipped: false, noData: true },
          {
            stopId: CASTILLET_1,
            arrival: null,
            departure: { time: at(1), delay: 60 },
            skipped: false,
            noData: false,
          },
        ],
      },
    ],
  });
  assert.deepEqual(noData.get('8').stops, [
    { stopId: CASTILLET_1, at: scheduled + MINUTE, delay: 60, skipped: false },
  ]);
});

test('a frozen forecast and a far too early estimate are no estimates', () => {
  const scheduled = paris('17:10');
  const at = (minutes) => (scheduled + minutes * MINUTE) / 1000;
  assert.equal(FROZEN_RUN, 3);
  assert.equal(frozenStart([10, 10, 20]), null);
  assert.equal(frozenStart([10, 20, 20, 20, 20]), 2);
  assert.equal(frozenStart([10, 20, null, 20, 20]), 3);
  assert.equal(frozenStart([]), null);
  const updates = index([
    {
      // From one platform on, every platform at the instant of the one
      // before (seen at Möbius on Mecatran: 15 platforms at one instant):
      // the estimates stop at the first repeated instant, the last real
      // delay (-5 s) carries on.
      tripId: 'frozen',
      startDate: '20261208',
      stops: [
        { stopId: 'P1', time: NOW / 1000, delay: -5 },
        { stopId: 'P2', time: NOW / 1000, delay: -65 },
        { stopId: 'P3', time: NOW / 1000, delay: -1205 },
      ],
    },
    {
      // Two platforms close together at one instant: a reading (the first
      // platform of a run of the 3 and the next one, in the fixture).
      tripId: 'pair',
      startDate: '20261208',
      stops: [
        { stopId: 'P1', time: NOW / 1000, delay: 0 },
        { stopId: 'P2', time: NOW / 1000, delay: -30 },
        { stopId: 'P3', time: NOW / 1000 + 41, delay: -25 },
      ],
    },
    {
      // More than EARLY_LIMIT_S ahead of the timetable.
      tripId: 'early',
      startDate: '20261208',
      stops: [{ stopId: 'P4', time: at(-11), delay: -EARLY_LIMIT_S - 60 }],
    },
    {
      // A few minutes early: a reading.
      tripId: 'ahead',
      startDate: '20261208',
      stops: [{ stopId: 'P4', time: at(-4), delay: -240 }],
    },
  ]);
  assert.deepEqual(updates.get('frozen').stops, [
    { stopId: 'P1', at: NOW, delay: -5, skipped: false },
    { stopId: 'P2', at: null, delay: null, skipped: false },
    { stopId: 'P3', at: null, delay: null, skipped: false },
  ]);
  assert.ok(updates.get('pair').stops.every((stop) => stop.at !== null));
  // P3 due at 17:10: the delay of P1, not gone at 16:50:03.
  assert.deepEqual(applyRealtime(updates.get('frozen'), 'P3', scheduled, NOW), {
    at: scheduled - 5000,
    realtime: true,
    cancelled: false,
    passed: false,
  });
  assert.deepEqual(updates.get('early').stops, [
    { stopId: 'P4', at: null, delay: null, skipped: false },
  ]);
  assert.equal(applyRealtime(updates.get('early'), 'P4', scheduled, NOW).at, scheduled);
  assert.equal(
    applyRealtime(updates.get('ahead'), 'P4', scheduled, NOW).at,
    scheduled - 4 * MINUTE,
  );
  assert.equal(EARLY_LIMIT_S, 600);
});

test('the start_date of an update: another service day is not corrected', () => {
  const timetable = {
    services: { W: ['20261208'] },
    trips: { t1: ['A', 'W', 'Languedoc', 0] },
    rows: [['t1', CASTILLET_1, (16 * 60 + 55) * 60]],
  };
  const update = (startDate) =>
    index([
      {
        tripId: 't1',
        startDate,
        stops: [{ stopId: CASTILLET_1, time: (paris('16:55') + 3 * MINUTE) / 1000, delay: 180 }],
      },
    ]);
  const today = buildPassages({
    timetable,
    stop: { ids: [CASTILLET_1] },
    realtime: update('20261208'),
    now: NOW,
  });
  assert.deepEqual(
    today.map((p) => [p.trip, p.realtime, p.delay]),
    [['t1@20261208', true, 3]],
  );
  // The update of the run of the 7th: today keeps its timetable.
  const other = buildPassages({
    timetable,
    stop: { ids: [CASTILLET_1] },
    realtime: update('20261207'),
    now: NOW,
  });
  assert.deepEqual(
    other.map((p) => [p.trip, p.realtime]),
    [['t1@20261208', false]],
  );
});

test('the real feed: a time and a delay per platform, every platform kept', async () => {
  const updates = indexTripUpdates(decodeFeed(TRIP_UPDATES));
  assert.equal(updates.size, 72);
  // The A towards Languedoc due at 16:55 at Castillet: 34 s early.
  const bus = updates.get('0_21292853');
  assert.equal(bus.startDate, '20261208');
  assert.deepEqual(
    bus.stops.find((stop) => stop.stopId === CASTILLET_1),
    { stopId: CASTILLET_1, at: 1796745266000, delay: -34, skipped: false },
  );
  // Every platform of the run, from its first one (Tecnosud), already left.
  assert.equal(bus.stops.length, 33);
  assert.deepEqual(bus.stops[0], {
    stopId: 'PEtec24',
    at: 1796743620000,
    delay: 0,
    skipped: false,
  });
  // A run of the A cut short at its start: its first six platforms skipped.
  assert.deepEqual(
    updates
      .get('0_21292856')
      .stops.filter((stop) => stop.skipped)
      .map((stop) => stop.stopId),
    ['PEtec24', 'PEtecn6', 'PEfauc2', 'PEribe2', 'PEjuga2', 'PEcote2'],
  );
  // Two platforms in a row at one instant are no frozen forecast: the 6
  // (0_21292575) keeps its 30 estimates, 14 min late at Gare TGV.
  const six = updates.get('0_21292575').stops;
  assert.equal(six.filter((stop) => stop.at !== null).length, 30);
  assert.deepEqual(six.at(-1), {
    stopId: 'PEgare1',
    at: 1796745842000,
    delay: 842,
    skipped: false,
  });
  // Nothing dropped as far too early in this reading.
  assert.ok([...updates.values()].every((u) => u.stops.every((s) => s.skipped || s.at !== null)));
  const castillet = await fixturePassages('Castillet');
  const timetable = await fixturePassages('Castillet', { realtime: false });
  assert.equal(timetable.length, 27);
  assert.ok(timetable.every((p) => !p.realtime && p.delay === 0 && !p.cancelled));
  // Four buses due before now are still to come, late.
  assert.equal(castillet.length, 31);
  assert.equal(castillet.filter((p) => p.scheduled < NOW).length, 4);
});

test('the passages of a real stop: timetable, real time, filters', async () => {
  const castillet = await fixturePassages('Castillet');
  // Every passage of the next hour followed in real time.
  assert.equal(castillet.filter((p) => p.realtime).length, 31);
  assert.equal(castillet.filter((p) => p.cancelled).length, 0);
  assert.ok(castillet.every((p, i) => i === 0 || castillet[i - 1].at <= p.at));
  // The delay is the estimate minus the timetable.
  assert.deepEqual(
    castillet
      .slice(0, 6)
      .map((p) => [p.line, p.destination, p.realtime, p.delay, p.cancelled, minutesLeft(p, NOW)]),
    [
      ['C', 'Sankéo', true, 5, false, 0],
      ['3', 'Canet Sud', true, 1, false, 0],
      ['7', 'Diderot', true, 6, false, 0],
      ['1', 'Roseraie', true, 3, false, 1],
      ['2', 'Corneilla-la-Rivière', true, -1, false, 2],
      ['A', 'Languedoc', true, -1, false, 4],
    ],
  );
  assert.deepEqual(
    new Set(castillet.map((p) => p.line)),
    new Set(['1', '2', '3', '4', '5', '7', '26', 'A', 'B', 'C']),
  );
  assert.ok(castillet.every((p) => p.at > NOW - 30000 && p.at <= NOW + 24 * 60 * MINUTE));
  const routes = Map.groupBy(castillet, routeOf);
  assert.ok([...routes.values()].every((list) => list.length <= 8));
  // Filters: the A towards Languedoc; the 1 both ways.
  const a = await fixturePassages('Castillet', { lineId: 'A', direction: 'languedoc' });
  assert.deepEqual(
    a.map((p) => [p.trip, p.realtime, p.delay, minutesLeft(p, NOW)]),
    [
      ['0_21292853@20261208', true, -1, 4],
      ['0_21292854@20261208', true, -3, 13],
      ['0_21292855@20261208', true, -5, 22],
      ['0_21292856@20261208', true, -5, 33],
      ['0_21292857@20261208', true, 0, 47],
    ],
  );
  const one = await fixturePassages('Castillet', { lineId: '1' });
  assert.deepEqual(
    one.map((p) => [p.destination, p.platform, p.cancelled]),
    [
      ['Roseraie', CASTILLET_2, false],
      ['Orfila', CASTILLET_2, false],
      ['Roseraie', CASTILLET_2, false],
    ],
  );
  // Homonyms: the Arago of St-Estève sees the 2, the one of Bompas the 5.
  assert.deepEqual(
    new Set((await fixturePassages('Arago (St-Estève)')).map((p) => p.line)),
    new Set(['2', '142']),
  );
  assert.deepEqual(
    new Set((await fixturePassages('Arago (Bompas)')).map((p) => p.line)),
    new Set(['5', '108', '194']),
  );
  assert.deepEqual(buildPassages({ timetable: null, stop: { ids: [] }, now: NOW }), []);
});

test('a line silent for three hours: its first departure of the next 24 hours', async () => {
  const reference = await readGtfs(GTFS_ZIP);
  const stop = groupStops(reference.stops, reference.linesByStop).find(
    (s) => s.name === 'Castillet',
  );
  const { timetable } = await readGtfs(GTFS_ZIP, {
    stopIds: new Set(stop.ids),
    from: '20261207',
    to: '20261214',
  });
  // Tuesday 22:30 (the fixture holds no later evening): the first bus of
  // Wednesday.
  const list = buildPassages({ timetable, stop, now: paris('22:30') });
  assert.deepEqual(
    list.map((p) => [p.lineId, p.destination, p.trip, p.realtime, p.at]),
    [['A', 'Languedoc', '1_31292787@20261209', false, paris('29:45')]],
  );
});

test('a cancelled trip or a skipped platform: a cancelled passage', async () => {
  // The A of 17:06 at Castillet turned into a cancelled trip by hand, and
  // the A of 17:17 skipping Castillet (a diversion).
  const reference = await readGtfs(GTFS_ZIP);
  const stop = groupStops(reference.stops, reference.linesByStop).find(
    (s) => s.name === 'Castillet',
  );
  const { timetable } = await readGtfs(GTFS_ZIP, {
    stopIds: new Set(stop.ids),
    from: '20261207',
    to: '20261214',
  });
  const realtime = index([
    { tripId: '0_21292854', startDate: '20261208', cancelled: true },
    {
      tripId: '0_21292855',
      startDate: '20261208',
      stops: [
        { stopId: CATALOGNE, time: (paris('17:15') - 5 * MINUTE) / 1000, delay: -300 },
        { stopId: CASTILLET_1, skipped: true },
      ],
    },
  ]);
  const passages = buildPassages({ timetable, stop, realtime, now: NOW, lineId: 'A' });
  assert.deepEqual(
    cancelledPassages(passages, NOW).map((p) => [p.trip.split('@')[0], p.destination]),
    [
      ['0_21292854', 'Languedoc'],
      ['0_21292855', 'Languedoc'],
    ],
  );
  assert.equal(upcomingPassages(passages, NOW).length, passages.length - 2);
});

test('an early vehicle gone from the platform is not announced', () => {
  const timetable = {
    services: { W: ['20261208'] },
    trips: {
      t1: ['A', 'W', 'Languedoc', 0],
      t2: ['A', 'W', 'Languedoc', 0],
    },
    rows: [
      ['t1', CASTILLET_1, (16 * 60 + 52) * 60],
      ['t2', CASTILLET_1, (17 * 60 + 6) * 60],
    ],
  };
  const realtime = index([
    // t1 is ahead of its time: Castillet is already left (its estimate in
    // the past).
    { tripId: 't1', stops: [{ stopId: CASTILLET_1, time: NOW / 1000 - 60, delay: -177 }] },
    {
      tripId: 't2',
      stops: [{ stopId: CASTILLET_1, time: (NOW + 16 * MINUTE) / 1000 - 3, delay: 0 }],
    },
  ]);
  const list = buildPassages({ timetable, stop: { ids: [CASTILLET_1] }, realtime, now: NOW });
  assert.deepEqual(
    list.map((p) => [p.trip, p.realtime, p.delay]),
    [['t2@20261208', true, 0]],
  );
  // Without real time, the timetable.
  assert.equal(buildPassages({ timetable, stop: { ids: [CASTILLET_1] }, now: NOW }).length, 2);
});

test('a trip leaving from two platforms of one stop is listed once', () => {
  const timetable = {
    services: { W: ['20261208'] },
    trips: { t1: ['C', 'W', 'Sankéo', 0] },
    rows: [
      ['t1', 'PEgare1', (17 * 60 + 30) * 60],
      ['t1', 'PEgare2', (17 * 60 + 32) * 60],
    ],
  };
  const list = buildPassages({
    timetable,
    stop: { ids: ['PEgare1', 'PEgare2'] },
    now: NOW,
    lineName: (id) => id,
  });
  assert.deepEqual(
    list.map((p) => [p.line, p.platform]),
    [['C', 'PEgare2']],
  );
});

test('waits, the passages to come, the cancelled ones', () => {
  const list = [
    passage({ time: '16:49' }),
    passage({ time: '17:00', cancelled: true }),
    passage({ time: '17:02' }),
  ];
  assert.equal(minutesLeft(list[2], NOW), 11);
  assert.equal(minutesLeft(list[0], NOW), 0);
  assert.deepEqual(
    upcomingPassages(list, NOW).map((p) => p.trip),
    ['A-17:02'],
  );
  assert.deepEqual(
    cancelledPassages(list, NOW).map((p) => p.trip),
    ['A-17:00'],
  );
  assert.equal(routeOf(list[0]), 'A|languedoc');
  assert.equal(passage({ line: '1' }).lineId, '1');
  assert.equal(passage({ line: '5EX' }).lineId, '5EX');
});
