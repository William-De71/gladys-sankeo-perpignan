// The traps of the Gladys core that the fake Gladys does not catch
// (community feedback, thread 11005): a device is only polled with
// should_poll AND poll_frequency, every feature needs min / max / read_only /
// has_feedback, a wrong category / type pair shows no icon nor label, and a
// single invalid field rejects the whole discovery batch.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import {
  DEVICE_FEATURE_CATEGORIES,
  DEVICE_FEATURE_TYPES,
  DEVICE_FEATURE_UNITS,
} from '@gladysassistant/integration-sdk';

import {
  stopKey,
  followedName,
  idsOf,
  parseExternalId,
  buildStopDevice,
  buildStopStates,
  DEVICE_TYPES,
} from '../src/device.js';
import { LANGUAGES } from '../src/i18n.js';
import { fakeGladys, NOW, TZ, passage } from './helpers/fixtures.js';

const CASTILLET_A = {
  stop: { code: 'castillet', name: 'Castillet' },
  line: { id: 'A', name: 'A', mode: 'bus' },
  direction: 'Languedoc',
};
CASTILLET_A.key = stopKey(CASTILLET_A.stop, CASTILLET_A.line, CASTILLET_A.direction);
CASTILLET_A.name = followedName(CASTILLET_A);
const GARE = {
  stop: { code: 'gare-tgv', name: 'Gare TGV' },
  line: null,
  direction: '',
};
GARE.key = stopKey(GARE.stop, null, '');
GARE.name = followedName(GARE);
// A name of several communes carries its commune; the line 5EX its name.
const ARAGO_5EX = {
  stop: { code: 'arago-bompas', name: 'Arago (Bompas)' },
  line: { id: '5EX', name: '5EX', mode: 'bus' },
  direction: '',
};
ARAGO_5EX.key = stopKey(ARAGO_5EX.stop, ARAGO_5EX.line, '');
ARAGO_5EX.name = followedName(ARAGO_5EX);
const PASSAGES = [
  passage({ time: '17:03:05', delay: 1 }),
  passage({ time: '17:18:05', delay: 0 }),
  passage({ time: '16:59', line: '5EX', destination: 'Ste-Marie Plage' }),
];
const forStop = (list) => list.filter((entry) => entry.lineId === 'A').sort((a, b) => a.at - b.at);

const devices = (language) => [
  buildStopDevice(fakeGladys, CASTILLET_A, language),
  buildStopDevice(fakeGladys, GARE, language),
  buildStopDevice(fakeGladys, ARAGO_5EX, language),
];

// Pairs with an icon and a label in the Gladys front (front/src/utils/consts.js).
const PAIRS = [
  [DEVICE_FEATURE_CATEGORIES.TEXT, DEVICE_FEATURE_TYPES.TEXT.TEXT, undefined],
  [
    DEVICE_FEATURE_CATEGORIES.DURATION,
    DEVICE_FEATURE_TYPES.DURATION.INTEGER,
    DEVICE_FEATURE_UNITS.MINUTES,
  ],
];
test('devices are never polled by Gladys: the integration has its own timer', () => {
  for (const device of devices('en')) {
    assert.equal(device.should_poll, false, device.external_id);
    assert.equal(device.poll_frequency, undefined);
  }
});

test('every feature carries min, max, read_only and has_feedback, in every language', () => {
  for (const language of LANGUAGES) {
    for (const device of devices(language)) {
      for (const feature of device.features) {
        for (const key of ['min', 'max']) {
          assert.equal(typeof feature[key], 'number', `${feature.external_id}.${key}`);
        }
        assert.ok(feature.min <= feature.max, feature.external_id);
        assert.equal(feature.read_only, true, feature.external_id);
        assert.equal(feature.has_feedback, false, feature.external_id);
        assert.ok(feature.name.length > 0 && feature.name.length <= 255);
      }
      const names = new Set(device.features.map((feature) => feature.name));
      assert.equal(names.size, device.features.length, 'every feature has its own name');
    }
  }
});

test('category / type / unit pairs known to the Gladys front, from the SDK constants', () => {
  for (const feature of devices('en').flatMap((device) => device.features)) {
    assert.ok(
      PAIRS.some(
        ([category, type, unit]) =>
          feature.category === category && feature.type === type && feature.unit === unit,
      ),
      `${feature.external_id}: ${feature.category}/${feature.type}/${feature.unit}`,
    );
  }
});

test('ids from the code of the stop, the line name and the direction; read back', () => {
  const [castillet, gare, arago] = devices('fr');
  assert.equal(castillet.external_id, 'ext:sankeo-perpignan:stop:castillet_a_languedoc');
  assert.equal(castillet.name, 'Sankéo Castillet (A → Languedoc)');
  assert.equal(castillet.model, 'Sankéo');
  assert.equal(gare.external_id, 'ext:sankeo-perpignan:stop:gare-tgv');
  assert.equal(gare.name, 'Sankéo Gare TGV');
  assert.deepEqual(
    [arago.external_id, arago.name],
    ['ext:sankeo-perpignan:stop:arago-bompas_5ex', 'Sankéo Arago (Bompas) (5EX)'],
  );
  assert.deepEqual(parseExternalId('ext:sankeo-perpignan:stop:gare-tgv:wait'), {
    type: 'stop',
    key: 'gare-tgv',
  });
  assert.deepEqual(parseExternalId('ext:sankeo-perpignan:stop:arago-bompas_5ex'), {
    type: 'stop',
    key: 'arago-bompas_5ex',
  });
  // No line device: a line id is not ours.
  assert.equal(parseExternalId('ext:sankeo-perpignan:line:a'), null);
  assert.equal(parseExternalId('something'), null);
  // Other accents or case in the direction: the same device.
  assert.equal(stopKey(CASTILLET_A.stop, CASTILLET_A.line, 'LANGUEDOC'), CASTILLET_A.key);
  assert.deepEqual(
    castillet.params.map((param) => [param.name, param.value]),
    [
      ['SANKEO_STOP', 'Castillet'],
      ['SANKEO_LINE', 'A'],
      ['SANKEO_DIRECTION', 'Languedoc'],
    ],
  );
  assert.deepEqual(
    gare.params.map((param) => param.name),
    ['SANKEO_STOP'],
  );
});

test('stop states: the next passage, the two waits and the delay', () => {
  const states = buildStopStates(fakeGladys, CASTILLET_A, forStop(PASSAGES), {
    language: 'fr',
    now: NOW,
    timeZone: TZ,
  });
  const byKey = Object.fromEntries(
    states.map((s) => [s.device_feature_external_id.split(':').pop(), s.state ?? s.text]),
  );
  // 16:50:03: the bus of 17:03, 1 min late (17:04), then the one of 17:18.
  assert.equal(byKey.wait, 14);
  assert.equal(byKey.following, 28);
  assert.equal(byKey.delay, 1);
  assert.equal(byKey.next, 'A → Languedoc · 14 min (+1 min de retard)');
  // An early one counts 0.
  const early = buildStopStates(
    fakeGladys,
    CASTILLET_A,
    [passage({ time: '17:13:05', delay: -10 })],
    {
      language: 'fr',
      now: NOW,
      timeZone: TZ,
    },
  );
  assert.equal(early.find((s) => s.device_feature_external_id.endsWith(':delay')).state, 0);
  // The timetable only: no delay published, the text says it.
  const scheduled = buildStopStates(
    fakeGladys,
    CASTILLET_A,
    [passage({ time: '16:55:05', realtime: false })],
    { language: 'en', now: NOW, timeZone: TZ },
  );
  assert.deepEqual(
    scheduled.map((s) => s.device_feature_external_id.split(':').pop()),
    ['next', 'wait'],
  );
  assert.equal(scheduled[0].text, 'A → Languedoc · 5 min (timetable)');
  // At 16:50, the first trip of the next service day (05:45 on the 9th) is
  // tomorrow on the clock.
  const morning = buildStopStates(
    fakeGladys,
    CASTILLET_A,
    [passage({ time: '29:45', realtime: false })],
    { language: 'fr', now: NOW, timeZone: TZ },
  );
  assert.equal(morning[0].text, 'A → Languedoc · demain 05:45 (théorique)');
  // Nothing announced: the waits are left untouched.
  const empty = buildStopStates(fakeGladys, GARE, [], { language: 'es', now: NOW });
  assert.deepEqual(
    empty.map((s) => s.text),
    ['Ningún paso anunciado'],
  );
});

test('the discovery batch and the states pass the checks of the fake host API', async (t) => {
  const gladys = createFakeGladys({});
  t.after(() => gladys.fake.shutdown());
  await gladys.connect();
  for (const language of LANGUAGES) {
    await gladys.publishDiscoveredDevices([
      buildStopDevice(gladys, CASTILLET_A, language),
      buildStopDevice(gladys, ARAGO_5EX, language),
    ]);
  }
  const [stop, other] = gladys.fake.discoveredDevices;
  await gladys.fake.deviceCreated(stop);
  await gladys.fake.deviceCreated(other);
  await gladys.publishStates(
    buildStopStates(gladys, CASTILLET_A, forStop(PASSAGES), { language: 'en', now: NOW }),
  );
  assert.equal(idsOf(gladys, DEVICE_TYPES.STOP, CASTILLET_A.key).device, stop.external_id);
  assert.equal(idsOf(gladys, DEVICE_TYPES.STOP, ARAGO_5EX.key).device, other.external_id);
  assert.equal(gladys.fake.lastState(`${stop.external_id}:wait`), 14);
});
