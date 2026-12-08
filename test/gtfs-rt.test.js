import { test } from 'node:test';
import assert from 'node:assert/strict';

import { decodeFeed, readVarint } from '../src/gtfs-rt.js';
import { TRIP_UPDATES, NOW, encodeFeed, varint } from './helpers/fixtures.js';

test('varints, negative ones on 64 bits', () => {
  assert.deepEqual(readVarint(varint(300), 0), [300n, 2]);
  assert.equal(BigInt.asIntN(64, readVarint(varint(-44), 0)[0]), -44n);
  assert.throws(() => readVarint(Buffer.from([0x80]), 0), { kind: 'invalid' });
});

test('the real trip updates of Sankéo', () => {
  const feed = decodeFeed(TRIP_UPDATES);
  // The trip updates and the time of the fixture are one reading.
  assert.equal(feed.timestamp, NOW / 1000);
  assert.equal(feed.tripUpdates.length, 72);
  assert.deepEqual(feed.alerts, []);
  const [first] = feed.tripUpdates;
  // The trip, its route (route ids are the names: the line 4), its
  // direction and its service day (Mecatran sends a start_date always).
  assert.deepEqual(
    [first.tripId, first.routeId, first.directionId, first.startDate],
    ['0_21293106', '4', 1, '20261208'],
  );
  assert.ok(feed.tripUpdates.every((update) => update.startDate === '20261208'));
  // A time and a delay on every event; no trip cancelled.
  const events = feed.tripUpdates.flatMap((update) =>
    update.stops.flatMap((stop) => [stop.arrival, stop.departure].filter(Boolean)),
  );
  assert.equal(events.length, 3734);
  assert.ok(events.every((event) => Number.isFinite(event.time) && event.delay !== null));
  assert.ok(feed.tripUpdates.every((update) => !update.cancelled));
  // Every platform of a run, from stop_sequence 1, the ones already left
  // too (no NO_DATA at Sankéo): one run only starts at its 2nd platform.
  assert.equal(feed.tripUpdates.filter((update) => update.stops[0].sequence === 1).length, 71);
  assert.equal(feed.tripUpdates.flatMap((u) => u.stops.filter((s) => s.noData)).length, 0);
  // Skipped platforms carry no time: a run of the A cut short at its start
  // (the six platforms of Tecnosud), the 10 diverted in Le Barcarès.
  const skipped = feed.tripUpdates.flatMap((update) => update.stops.filter((stop) => stop.skipped));
  assert.equal(skipped.length, 29);
  assert.ok(skipped.every((stop) => stop.arrival === null && stop.departure === null));
  assert.deepEqual(
    feed.tripUpdates
      .find((update) => update.tripId === '0_21292856')
      .stops.filter((stop) => stop.skipped)
      .map((stop) => stop.stopId),
    ['PEtec24', 'PEtecn6', 'PEfauc2', 'PEribe2', 'PEjuga2', 'PEcote2'],
  );
  // The first platform of a run: a departure only.
  assert.deepEqual(first.stops.slice(0, 2), [
    {
      sequence: 1,
      stopId: 'CAcano1',
      arrival: null,
      departure: { delay: 74, time: 1796744234 },
      skipped: false,
      noData: false,
    },
    {
      sequence: 2,
      stopId: 'CAmass4',
      arrival: { delay: 96, time: 1796744316 },
      departure: { delay: 96, time: 1796744316 },
      skipped: false,
      noData: false,
    },
  ]);
});

test('cancelled trips, skipped stops, effects; garbage refused', () => {
  const feed = decodeFeed(
    encodeFeed({
      tripUpdates: [
        { tripId: '1', routeId: 'T1', cancelled: true },
        {
          tripId: '2',
          routeId: 'C4',
          directionId: 1,
          startDate: '20261206',
          stops: [
            { stopId: '596', time: 1796557000, delay: -30 },
            { stopId: '597', skipped: true },
          ],
        },
      ],
      alerts: [
        {
          id: 'a',
          routeIds: ['C'],
          stopIds: ['596'],
          effect: 1,
          url: 'https://x.fr',
        },
      ],
    }),
  );
  assert.equal(feed.tripUpdates[0].cancelled, true);
  const [arrival, skipped] = feed.tripUpdates[1].stops;
  assert.deepEqual(arrival.departure, { delay: -30, time: 1796557000 });
  assert.equal(feed.tripUpdates[1].startDate, '20261206');
  assert.equal(skipped.skipped, true);
  assert.equal(feed.tripUpdates[1].directionId, 1);
  assert.deepEqual(
    [feed.alerts[0].effect, feed.alerts[0].stopIds, feed.alerts[0].url],
    [1, ['596'], 'https://x.fr'],
  );
  assert.throws(() => decodeFeed(Buffer.from('<html>Bad Gateway</html>')), { kind: 'invalid' });
  assert.throws(() => decodeFeed(Buffer.alloc(0)), { kind: 'invalid' });
});
