import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CURATED_PLACES,
  PLACES,
  PLACE_MAP,
  findRegionPlace,
  searchPlaces
} from '../../前端代码/src/data/places.js';
import { CITY_SAMPLES } from '../../前端代码/src/data/cities.js';
import { REGION_PLACES } from '../../前端代码/src/data/regions.js';
import { SCENE_MAP } from '../../前端代码/src/data/scenes.js';
import { DIALECT_MAP } from '../../前端代码/src/data/dialects.js';

test('at least 50 curated places with complete editorial fields', () => {
  assert.ok(CURATED_PLACES.length >= 50, String(CURATED_PLACES.length));
  for (const place of CURATED_PLACES) {
    assert.ok(place.id && place.name, 'id/name');
    assert.ok(place.lat >= 18 && place.lat <= 54, `${place.id} lat`);
    assert.ok(place.lon >= 73 && place.lon <= 135, `${place.id} lon`);
    assert.ok(place.history.length > 30, `${place.id} history`);
    assert.ok(place.culture.length > 25, `${place.id} culture`);
    assert.ok(place.intro.length > 25, `${place.id} intro`);
    assert.ok(place.poem?.text, `${place.id} poem`);
    assert.ok(Array.isArray(place.sceneAffinity) && place.sceneAffinity.length > 0, `${place.id} scenes`);
    if (place.recommendedDialect) assert.ok(DIALECT_MAP[place.recommendedDialect], `${place.id} dialect`);
  }
});

test('333 prefecture-level cities have basic facts and no invented history', () => {
  assert.equal(CITY_SAMPLES.length, 333);
  assert.equal(new Set(CITY_SAMPLES.map((city) => city.province)).size, 27);
  for (const city of CITY_SAMPLES) {
    assert.ok(city.isCity, `${city.id} isCity`);
    assert.ok(city.id.startsWith('city-'), `${city.id} id`);
    assert.ok(city.name && city.province && city.city, `${city.id} names`);
    assert.ok(city.lat >= 3 && city.lat <= 54, `${city.id} lat`);
    assert.ok(city.lon >= 73 && city.lon <= 135, `${city.id} lon`);
    assert.ok(city.intro.length > 20, `${city.id} intro`);
    assert.equal(city.history, '', `${city.id} history should stay empty`);
    assert.equal(city.poem, null, `${city.id} poem should stay empty`);
    assert.ok(Array.isArray(city.sceneAffinity) && city.sceneAffinity.length > 0, `${city.id} scenes`);
  }
  assert.equal(PLACES.length, CURATED_PLACES.length + CITY_SAMPLES.length + REGION_PLACES.length);
});

test('province regions cover all 34 provincial-level areas', () => {
  assert.equal(REGION_PLACES.length, 34);
  for (const region of REGION_PLACES) {
    assert.ok(region.isRegion, `${region.id} isRegion`);
    assert.ok(region.id.startsWith('region-'), `${region.id} id`);
    assert.ok(region.name && region.province && region.subtitle, `${region.id} names`);
    assert.ok(region.lat >= 18 && region.lat <= 54, `${region.id} lat`);
    assert.ok(region.lon >= 73 && region.lon <= 135, `${region.id} lon`);
    assert.ok(region.intro.includes(region.name), `${region.id} intro`);
    assert.equal(region.history, '', `${region.id} history should stay empty`);
    assert.equal(region.poem, null, `${region.id} poem should stay empty`);
  }
  assert.equal(findRegionPlace('浙江')?.id, 'region-zhejiang');
  assert.equal(findRegionPlace('浙江省')?.id, 'region-zhejiang');
  assert.equal(findRegionPlace('zhejiang')?.id, 'region-zhejiang');
  assert.equal(findRegionPlace('北京')?.id, 'region-beijing');
  assert.equal(findRegionPlace('杭州'), null, 'city name must not confirm as a province');
});

test('all ids unique, map complete', () => {
  const ids = new Set(PLACES.map((p) => p.id));
  assert.equal(ids.size, PLACES.length);
  for (const place of PLACES) assert.equal(PLACE_MAP[place.id], place);
});

test('scene affinities point at real scenes', () => {
  for (const place of PLACES) {
    for (const id of place.sceneAffinity) assert.ok(SCENE_MAP[id], `${place.id} -> ${id}`);
  }
});

test('search matches Chinese names, province and pinyin aliases', () => {
  assert.equal(searchPlaces('西湖')[0].id, 'westlake');
  assert.ok(searchPlaces('杭州').some((p) => p.id === 'westlake'));
  assert.ok(searchPlaces('huangshan').some((p) => p.id === 'huangshan'));
  assert.ok(searchPlaces('浙江').length >= 2);
  assert.equal(searchPlaces('洛阳')[0].id, 'city-luoyang');
  assert.equal(searchPlaces('quanzhou')[0].id, 'city-quanzhou');
  assert.equal(searchPlaces('浙江')[0].id, 'region-zhejiang');
  assert.equal(searchPlaces('zhejiang')[0].id, 'region-zhejiang');
  assert.equal(searchPlaces('呼和浩特')[0].id, 'city-hohhot');
  assert.equal(searchPlaces('hohhot')[0].id, 'city-hohhot');
  assert.equal(searchPlaces('不存在的火星地名').length, 0);
});

test('search limit is respected', () => {
  assert.equal(searchPlaces('', 5).length, 5);
  assert.ok(searchPlaces('山', 3).length <= 3);
});
