'use strict';
/* Tests für src/app.js: reine Berechnungen sowie die Bausteine über
   three-stub.js. Kein Browser nötig. Aufruf: node test/test.js */

global.window = { innerWidth: 1024, innerHeight: 768, devicePixelRatio: 1 };
global.THREE = require('./three-stub.js');
global.DOMParser = require('./xml-stub.js').DOMParser;

const assert = require('assert');
const app = require('../src/app.js');

let pass = 0, fail = 0;
function test(name, fn) {
  try {
    fn();
    pass++;
    console.log('  ok   ' + name);
  } catch (e) {
    fail++;
    console.log('  FEHL ' + name);
    console.log('        ' + e.message);
  }
}

function freshScene() {
  app.initScene({ appendChild: function () {} });
  app.initSharedResources();
  app.resetState();
}

/* ---------- Achsen: +x = Ost, -z = Nord ---------- */

test('worldToUTM ohne Gelände: +x = Ost, -z = Nord', function () {
  app.resetState();
  assert.deepStrictEqual(app.worldToUTM(10, -5), { e: 10, n: 5 });
});

test('worldToUTM/utmToWorld sind zueinander invers, sobald ein Gelände geladen ist', function () {
  freshScene();
  const t = app.terrainFromEmbedded({
    n: 4, heights: new Array(16).fill(1000), scale: 100,
    zmin: 500, zmax: 520, width: 40, depth: 40,
    originE: 692000, originN: 5336000, epsg: 25832
  });
  app.buildTerrain(t);
  const utm = app.worldToUTM(12, -7);
  assert.deepStrictEqual(utm, { e: 692012, n: 5336007 });
  const back = app.utmToWorld(utm.e, utm.n);
  assert.strictEqual(back.x, 12);
  assert.strictEqual(back.z, -7);
});

test('Gelände: der schwarze Sockel liegt tiefer und wird in der Tiefe nach hinten geschoben, damit er am Rand nicht mit dem Gelände flimmert', function () {
  freshScene();
  const mk = function (w) {
    const t = app.terrainFromEmbedded({ n: 4, heights: new Array(16).fill(0), scale: 100, zmin: 500, zmax: 520, width: w, depth: w, originE: 692000, originN: 5336000, epsg: 25832 });
    app.buildTerrain(t);
    return app.getScene().children.filter(function (c) { return c.material && c.material.polygonOffset && c.geometry && c.geometry.kind === 'BoxGeometry' && c.geometry.params[0] === w; })[0];
  };
  const small = mk(200), big = mk(4000);
  assert.ok(small && big, 'Sockel mit polygonOffset gefunden');
  assert.ok(small.material.polygonOffsetFactor > 0 && small.material.polygonOffsetUnits > 0, 'positiver Versatz schiebt nach hinten');
  const top = function (m) { return m.position.y + m.geometry.params[1] / 2; };
  assert.ok(top(small) <= -0.2 + 1e-9, 'Oberseite unter dem tiefsten Gelände: ' + top(small));
  assert.ok(top(big) < top(small) - 1, 'große Kachel: größerer Abstand (' + top(big) + ' statt ' + top(small) + ')');
});

/* ---------- Gelände: Verschmelzen, Lücken, Detailstufe "Original" ---------- */

function makeTile(opts) {
  const W = opts.W, H = opts.H;
  const band = new Float32Array(W * H);
  for (let i = 0; i < band.length; i++) band[i] = opts.value === undefined ? 500 + (i % 7) : opts.value;
  return Object.assign({
    originX: 0, originY: H * (opts.resY || 1),
    W: W, H: H, resX: opts.resX || 1, resY: opts.resY || 1,
    band: band, nodata: null, epsg: 25832, name: opts.name || 'test.tif'
  }, opts.overrides || {});
}

test('gridTiles: maxGrid === 0 verwendet die Originalauflösung, kein "||"-Fallback auf MAX_GRID', function () {
  const tile = makeTile({ W: 500, H: 500 });
  const full = app.gridTiles([tile], 0);
  assert.strictEqual(full.nx, 500, 'bei 0 darf nicht vereinfacht werden');
  assert.strictEqual(full.simplified, false);

  const reduced = app.gridTiles([tile], 100);
  assert.ok(reduced.nx < 500, 'bei einer echten Zahl > 0 muss vereinfacht werden');
});

test('gridTiles: zwei überlappende Kacheln unterschiedlicher Auflösung verschmelzen', function () {
  const a = makeTile({ W: 100, H: 100, resX: 1, resY: 1, value: 500 });
  const b = makeTile({ W: 50, H: 50, resX: 2, resY: 2, value: 520,
    overrides: { originX: 20, originY: 100 } });
  const merged = app.gridTiles([a, b], 0);
  assert.ok(merged.nx > 0 && merged.nz > 0);
  assert.ok(merged.zmin <= 500 && merged.zmax >= 500);
});

test('fillGaps: isolierte Lücke wird aus den Nachbarn gemittelt, unerreichbare Zellen bekommen den Fallback', function () {
  const nx = 3, nz = 3;
  const arr = new Float32Array([
    1, 2, 3,
    4, NaN, 6,
    7, 8, 9
  ]);
  const filled = app.fillGaps(arr, nx, nz, -1);
  assert.strictEqual(filled, 1);
  assert.strictEqual(arr[4], (2 + 4 + 6 + 8 + 1 + 3 + 7 + 9) / 8);

  const allGap = new Float32Array(nx * nz).fill(NaN);
  app.fillGaps(allGap, nx, nz, -42);
  assert.ok(allGap.every(function (v) { return v === -42; }));
});

/* ---------- CityGML ---------- */

test('parseCityGML: Polygon/exterior/posList wird zu einem Ring', function () {
  const gml =
    '<CityModel xmlns:gml="http://www.opengis.net/gml">' +
    '<gml:Polygon><gml:exterior><gml:LinearRing>' +
    '<gml:posList>692000 5336000 500 692010 5336000 500 692010 5336010 500</gml:posList>' +
    '</gml:LinearRing></gml:exterior></gml:Polygon>' +
    '</CityModel>';
  const rings = app.parseCityGML(gml);
  assert.strictEqual(rings.length, 1);
  assert.deepStrictEqual(rings[0], [692000, 5336000, 500, 692010, 5336000, 500, 692010, 5336010, 500]);
});

test('parseCityGML: ohne Polygon greift der LinearRing-Fallback', function () {
  const gml = '<Surface><gml:LinearRing><gml:posList>0 0 0 1 0 0 1 1 0</gml:posList></gml:LinearRing></Surface>';
  const rings = app.parseCityGML(gml);
  assert.strictEqual(rings.length, 1);
});

test('parseCityGML: fehlerhaftes XML wirft eine verständliche Meldung', function () {
  assert.throws(function () { app.parseCityGML('<a><b></a>'); }, /gültiges XML/);
});

test('parseCityGML: ohne Gebäudeflächen wirft eine verständliche Meldung', function () {
  assert.throws(function () { app.parseCityGML('<CityModel></CityModel>'); }, /Gebäudeflächen/);
});

test('detectAxisOrder: erkennt vertauschte Rechts-/Hochwerte', function () {
  const originE = 692000, originN = 5336000;
  const direct = [[692005, 5336005, 500]];
  const swapped = [[5336005, 692005, 500]];
  assert.strictEqual(app.detectAxisOrder(direct, originE, originN).swap, false);
  assert.strictEqual(app.detectAxisOrder(swapped, originE, originN).swap, true);
});

/* ---------- Bausteine ---------- */

test('containerLayout: eine Reihe hat keinen Verbindungsbau, zwei Reihen schon', function () {
  const one = app.containerLayout(Object.assign(app.defaultContainerParams(), { rows: 1 }));
  assert.strictEqual(one.link, null);
  const two = app.containerLayout(Object.assign(app.defaultContainerParams(), { rows: 2 }));
  assert.ok(two.link !== null);
  assert.strictEqual(two.count, 2 * app.defaultContainerParams().cols * app.defaultContainerParams().levels);
});

test('Kranmodelle: 24 Mobilkrane, Turmdrehkran ist ein generisches Modell ohne Katalog', function () {
  assert.strictEqual(app.CRANE_MODELS.length, 24);
  assert.strictEqual(app.TOWER_MODELS, undefined, 'kein Modellkatalog mehr für den Turmdrehkran');
});

test('CRANE_MODELS: axles stimmt mit der Achszahl aus der Modellbezeichnung überein (z. B. "-9.1" = 9 Achsen)', function () {
  app.CRANE_MODELS.forEach(function (m) {
    const match = m.name.match(/-(\d+)\.\d+$/);
    assert.ok(match, m.name + ': keine "-N.M"-Achsbezeichnung gefunden');
    assert.strictEqual(m.axles, parseInt(match[1], 10), m.name + ': axles passt nicht zur Bezeichnung');
  });
});

test('buildMobileCrane: Anzahl der Räder folgt der echten Achszahl, nicht der alten chassisL/3,2-Schätzung', function () {
  freshScene();
  // Die alte Schätzformel ergab für LTM 1750-9.1 (chassisL≈21,75) nur 7
  // Achsen statt der echten 9 - genau der vom Nutzer gemeldete Fehler.
  const m = app.CRANE_MODELS.find(function (x) { return x.id === 'ltm1750'; });
  const p = app.defaultMobileParams();
  p.model = m.id;
  const g = app.buildMobileCrane(p);
  const wheels = g.children.find(function (c) { return c.count === m.axles * 2; });
  assert.ok(wheels, 'InstancedMesh mit ' + (m.axles * 2) + ' Rädern (9 Achsen) nicht gefunden');
});

test('TOWER_LIMITS: Radius/Hakenhöhe bis 0 herunterregelbar, Hakenhöhe bis 120 m, Turmbreite 1–3,5 m (auf Wunsch angepasst)', function () {
  // radius.max stammt weiterhin aus den 34 früheren Herstellermodellen
  // (siehe Git-Historie); die übrigen Grenzen wurden auf ausdrücklichen
  // Wunsch erweitert (min auf 0, hookHeight.max auf 120, mastWidth auf
  // den ganzen Bereich 1–3,5 m statt nur 1,6–1,8 m).
  assert.deepStrictEqual(app.TOWER_LIMITS.radius, { min: 0, max: 91.4, def: 69.7 });
  assert.deepStrictEqual(app.TOWER_LIMITS.hookHeight, { min: 0, max: 120, def: 69.5 });
  assert.deepStrictEqual(app.TOWER_LIMITS.mastWidth, { min: 1, max: 3.5, def: 1.7 });
  ['radius', 'hookHeight', 'mastWidth'].forEach(function (key) {
    const l = app.TOWER_LIMITS[key];
    assert.ok(l.min <= l.def && l.def <= l.max, key + ': def liegt nicht zwischen min und max');
  });
});

test('defaultTowerParams: keine Modellwahl mehr, Vorgabewerte kommen aus TOWER_LIMITS', function () {
  const p = app.defaultTowerParams();
  assert.strictEqual(p.model, undefined);
  assert.strictEqual(p.hookHeight, app.TOWER_LIMITS.hookHeight.def);
  assert.strictEqual(p.radius, app.TOWER_LIMITS.radius.def);
  assert.strictEqual(p.mastWidth, app.TOWER_LIMITS.mastWidth.def);
});

test('buildTowerCrane: Hakenhöhe und Ausladung folgen dem Regler bis nahe 0, statt heimlich bei einem alten Mindestwert zu bleiben', function () {
  freshScene();
  const p = app.defaultTowerParams();
  p.hookHeight = 0;
  p.radius = 0;
  const g = app.buildTowerCrane(p);
  assert.ok(g.userData.hookHeight < 1, 'Hakenhöhe sollte der Vorgabe 0 sichtbar folgen, nicht bei 8 m verharren');
  assert.ok(g.userData.radius < 1, 'Ausladung sollte der Vorgabe 0 sichtbar folgen, nicht bei 10 m verharren');
});

test('Baustraße: filletPath rundet Ecken und meldet den engsten Radius', function () {
  const pts = [{ x: 0, z: 0 }, { x: 20, z: 0 }, { x: 20, z: 20 }];
  const res = app.filletPath(pts, 5);
  assert.ok(res.minRadius <= 5 + 1e-6);
  assert.ok(res.path.length >= 3);
});

/* ---------- Szene: Krandrehung, Gebäude-Material, Auswahlrahmen, Stützpunkte ---------- */

test('Krandrehung (Turmdrehkran): g.rotation.y = baseRot, slew.rotation.y = rot - baseRot', function () {
  freshScene();
  const p = app.defaultTowerParams();
  p.baseRot = 30; p.rot = 100;
  const g = app.buildTowerCrane(p);
  assert.strictEqual(g.rotation.y, 30 * Math.PI / 180);
  const slew = g.children.find(function (c) { return c.name === 'slew'; });
  assert.ok(slew, 'slew-Gruppe fehlt');
  assert.strictEqual(slew.rotation.y, (100 - 30) * Math.PI / 180);
});

test('Krandrehung (Mobilkran): g.rotation.y = baseRot, slew.rotation.y = rot - baseRot', function () {
  freshScene();
  const p = app.defaultMobileParams();
  p.baseRot = 15; p.rot = 200;
  const g = app.buildMobileCrane(p);
  assert.strictEqual(g.rotation.y, 15 * Math.PI / 180);
  const slew = g.children.find(function (c) { return c.name === 'slew'; });
  assert.ok(slew, 'slew-Gruppe fehlt');
  assert.strictEqual(slew.rotation.y, (200 - 15) * Math.PI / 180);
});

test('Gebäude: MAT.building steht auf THREE.DoubleSide', function () {
  freshScene();
  const t = app.terrainFromEmbedded({
    n: 4, heights: new Array(16).fill(1000), scale: 100,
    zmin: 500, zmax: 520, width: 40, depth: 40,
    originE: 692000, originN: 5336000, epsg: 25832
  });
  app.buildTerrain(t);
  const e0 = 692000, n0 = 5336000;
  const ring = [e0 - 3, n0 - 3, 0, e0 + 3, n0 - 3, 0, e0 + 3, n0 + 3, 0];
  const mesh = app.buildBuildingsMesh([ring]);
  assert.strictEqual(mesh.material.side, global.THREE.DoubleSide);
});

test('Auswahlrahmen: aus userData.selBox aufgebaut, nicht aus einem BoxHelper', function () {
  freshScene();
  const obj = app.addObject('tower', 5, 5, app.defaultTowerParams());
  assert.ok(obj.group.userData.selBox, 'buildTowerCrane muss userData.selBox setzen');
  app.selectObjects([obj.id], false);
  app.updateSelectionBoxes();
  const box = app.getScene().children.find(function (c) { return c.name === '__selection'; });
  assert.ok(box, 'Auswahlrahmen wurde nicht zur Szene hinzugefügt');
  assert.strictEqual(box.kind, undefined); // LineSegments/Object3D, kein Geometrie-Objekt
});

test('showRoadNodes ruft dropNodeGroup auf: die Knotenauswahl bleibt beim Neuaufbau erhalten', function () {
  freshScene();
  const p = app.defaultRoadParams();
  p.points = [{ x: 0, z: 0 }, { x: 10, z: 0 }, { x: 10, z: 10 }];
  const obj = app.addObject('road', 0, 0, p);
  app.setActiveNode(1);
  app.showRoadNodes(obj);
  assert.strictEqual(app.activeRoadNode(), 1);
  app.showRoadNodes(obj); // erneuter Aufbau, z. B. nach dem Verschieben eines Punkts
  assert.strictEqual(app.activeRoadNode(), 1, 'dropNodeGroup darf die Knotenauswahl nicht löschen');
});

test('clearRoadNodes (anders als showRoadNodes) setzt die Knotenauswahl zurück', function () {
  freshScene();
  const p = app.defaultRoadParams();
  p.points = [{ x: 0, z: 0 }, { x: 10, z: 0 }];
  const obj = app.addObject('road', 0, 0, p);
  app.setActiveNode(0);
  app.showRoadNodes(obj);
  app.clearRoadNodes();
  assert.strictEqual(app.activeRoadNode(), null);
});

test('radiusConflicts: zwei Kräne mit sich überschneidenden Arbeitsradien werden gemeldet', function () {
  freshScene();
  const a = app.addObject('tower', 0, 0, app.defaultTowerParams());
  const b = app.addObject('tower', 5, 0, app.defaultTowerParams());
  const conflicts = app.radiusConflicts();
  assert.strictEqual(conflicts.length, 1);
  assert.deepStrictEqual([conflicts[0].a, conflicts[0].b].sort(), [a.id, b.id].sort());
});

/* ---------- IFC-Export: Rechteckauswahl, Georeferenz, STEP-Struktur ---------- */

function terrainForExportTests() {
  freshScene();
  const t = app.terrainFromEmbedded({
    n: 40, heights: new Array(1600).fill(1000), scale: 100,
    zmin: 500, zmax: 520, width: 200, depth: 200,
    originE: 692000, originN: 5336000, epsg: 25832
  });
  app.buildTerrain(t);
  return t;
}

/* Sammelt alle in einem IFC-STEP-Text definierten #IDs und prüft, dass
   jede Referenz (#123) auf eine davon zeigt – deckt kaputte Verweise
   zuverlässig auf, ohne eine echte Schema-Validierung zu sein. */
function checkStepReferencesResolve(ifcText) {
  const defined = new Set();
  ifcText.split('\n').forEach(function (line) {
    const m = line.match(/^#(\d+)=/);
    if (m) defined.add(parseInt(m[1], 10));
  });
  const refs = Array.from(ifcText.matchAll(/#(\d+)/g)).map(function (m) { return parseInt(m[1], 10); });
  const missing = refs.filter(function (r) { return !defined.has(r); });
  return { definedCount: defined.size, missing: missing };
}

test('terrainGridInRect: Punkte liegen innerhalb des angefragten Rechtecks', function () {
  terrainForExportTests();
  const tris = app.terrainGridInRect(-20, -15, 20, 15);
  assert.ok(tris.length > 0);
  tris.forEach(function (tri) {
    [tri.a, tri.b, tri.c].forEach(function (p) {
      assert.ok(p[0] >= -20.01 && p[0] <= 20.01, 'x außerhalb: ' + p[0]);
      assert.ok(p[2] >= -15.01 && p[2] <= 15.01, 'z außerhalb: ' + p[2]);
    });
  });
});

test('terrainGridInRect: Rechteck außerhalb des Geländes wirft eine verständliche Meldung', function () {
  terrainForExportTests();
  assert.throws(function () { app.terrainGridInRect(1000, 1000, 1010, 1010); }, /außerhalb/);
});

test('clipTrianglesToRect: innen bleibt, außen entfällt, ein Dreieck über dem Rand wird an der Kante glatt abgeschnitten', function () {
  const inside = { a: [1, 0, 1], b: [2, 0, 1], c: [1, 0, 2] };
  const outside = { a: [100, 0, 100], b: [101, 0, 100], c: [100, 0, 101] };
  assert.deepStrictEqual(app.clipTrianglesToRect([inside, outside], 0, 0, 10, 10), [inside]);
  // langes Dach-Dreieck von x = 2 bis x = 30, Höhe steigt mit x: wird bei x = 10 gekappt, nichts ragt darüber hinaus
  const long = { a: [2, 2, 2], b: [30, 30, 2], c: [2, 2, 6] };
  const res = app.clipTrianglesToRect([long], 0, 0, 10, 10);
  assert.ok(res.length >= 1);
  let maxx = -Infinity, area = 0, onEdge = 0;
  res.forEach(function (t) {
    [t.a, t.b, t.c].forEach(function (p) { maxx = Math.max(maxx, p[0]); if (Math.abs(p[0] - 10) < 1e-9) { onEdge++; assert.ok(Math.abs(p[1] - p[0]) < 1e-9, 'Höhe wird mitgeschnitten: ' + p[1]); } });
    area += Math.abs((t.b[0] - t.a[0]) * (t.c[2] - t.a[2]) - (t.c[0] - t.a[0]) * (t.b[2] - t.a[2])) / 2;
  });
  assert.ok(Math.abs(maxx - 10) < 1e-9, 'Schnittkante genau am Rand: ' + maxx);
  assert.ok(onEdge >= 2, 'Kante liegt auf x = 10');
  // Fläche stimmt: Dreieck (x 2..30, Basis auf z: 4 bei x = 2, Spitze bei x = 30, z = 2) bis x = 10
  // Breite in z bei x: 4 * (30 - x) / 28; Integral von 2 bis 10
  const expected = 4 / 28 * ((30 * 10 - 100 / 2) - (30 * 2 - 4 / 2));
  assert.ok(Math.abs(area - expected) < 1e-6, 'Fläche ' + area + ' statt ' + expected);
  // Umlaufsinn bleibt erhalten (Vorzeichen der Fläche in der Draufsicht)
  const sign = function (t) { return Math.sign((t.b[0] - t.a[0]) * (t.c[2] - t.a[2]) - (t.c[0] - t.a[0]) * (t.b[2] - t.a[2])); };
  res.forEach(function (t) { assert.strictEqual(sign(t), sign(long)); });
  // Ecke des Rechtecks: Dreieck deckt die Ecke ab - es entsteht ein Vieleck mit allen Ecken innerhalb
  const big = { a: [-5, 0, -5], b: [20, 0, -5], c: [-5, 0, 20] };
  const corner = app.clipTrianglesToRect([big], 0, 0, 10, 10);
  corner.forEach(function (t) { [t.a, t.b, t.c].forEach(function (p) { assert.ok(p[0] >= -1e-9 && p[0] <= 10 + 1e-9 && p[2] >= -1e-9 && p[2] <= 10 + 1e-9); }); });
});

test('triangulateBuildingRings: erkennt Dach (annähernd waagerecht) und Wand', function () {
  terrainForExportTests();
  const e0 = 692000, n0 = 5336000;
  // Wand: senkrechte Fläche (zwei Höhen an derselben Position)
  const wall = [e0, n0, 505, e0 + 5, n0, 505, e0 + 5, n0, 515];
  // Dach: waagerechte Fläche
  const roof = [e0, n0, 515, e0 + 5, n0, 515, e0, n0 + 5, 515];
  const res = app.triangulateBuildingRings([wall, roof]);
  assert.strictEqual(res.triangles.length, 2);
  assert.strictEqual(res.triangles[0].isRoof, false);
  assert.strictEqual(res.triangles[1].isRoof, true);
});

/* Fläche der Dreiecke in der Draufsicht */
function planArea(tris) {
  return tris.reduce(function (sum, t) { return sum + Math.abs((t.b[0] - t.a[0]) * (t.c[2] - t.a[2]) - (t.c[0] - t.a[0]) * (t.b[2] - t.a[2])) / 2; }, 0);
}

/* Ring aus Grundrisspunkten (Meter ab 692000/5336000) in gleicher Höhe */
function flatRing(points, z) {
  const out = [];
  points.forEach(function (p) { out.push(692000 + p[0], 5336000 + p[1], z); });
  return out;
}

test('triangulateBuildingRings: ein U-förmiges Dach bleibt in seinem Umriss, egal an welcher Ecke der Ring beginnt', function () {
  terrainForExportTests();
  const u = [[0, 0], [9, 0], [9, 9], [6, 9], [6, 3], [3, 3], [3, 9], [0, 9]];          // 81 - 18 = 63 m²
  for (let start = 0; start < u.length; start++) {
    [u, u.slice().reverse()].forEach(function (shape) {
      const pts = shape.slice(start).concat(shape.slice(0, start));
      const res = app.triangulateBuildingRings([flatRing(pts.concat([pts[0]]), 515)]);
      assert.ok(Math.abs(planArea(res.triangles) - 63) < 1e-6, 'Start ' + start + ': ' + planArea(res.triangles));
    });
  }
});

test('triangulateBuildingRings: Innenhof bleibt offen, der Umlaufsinn des Außenrings bleibt erhalten', function () {
  terrainForExportTests();
  const up = function (t) { return Math.sign((t.b[2] - t.a[2]) * (t.c[0] - t.a[0]) - (t.b[0] - t.a[0]) * (t.c[2] - t.a[2])); };
  [false, true].forEach(function (reverse) {
    const outer = [[0, 0], [10, 0], [10, 10], [0, 10]], court = [[3, 3], [7, 3], [7, 7], [3, 7]];
    if (reverse) outer.reverse();
    const ring = flatRing(outer, 515);
    ring.holes = [flatRing(court, 515)];
    const res = app.triangulateBuildingRings([ring]);
    assert.ok(Math.abs(planArea(res.triangles) - 84) < 1e-6, planArea(res.triangles));
    res.triangles.forEach(function (t) {
      if (planArea([t]) > 1e-9) assert.strictEqual(up(t), reverse ? -1 : 1);
      assert.strictEqual(t.isRoof, true);
    });
  });
});

test('triangulateBuildingRings: konkave senkrechte Wand (Giebel mit Rücksprung); die Angabe der Datei geht der Neigung vor', function () {
  terrainForExportTests();
  // Wand in der Ost-Höhen-Ebene: Rechteck 10 x 6 mit Einschnitt 2 x 4 von oben = 52 m²
  const profile = [[0, 0], [10, 0], [10, 6], [6, 6], [6, 2], [4, 2], [4, 6], [0, 6]];
  const wall = [];
  profile.forEach(function (p) { wall.push(692000 + p[0], 5336000, 505 + p[1]); });
  const res = app.triangulateBuildingRings([wall]);
  const area = res.triangles.reduce(function (sum, t) {
    return sum + Math.abs((t.b[0] - t.a[0]) * (t.c[1] - t.a[1]) - (t.c[0] - t.a[0]) * (t.b[1] - t.a[1])) / 2;
  }, 0);
  assert.ok(Math.abs(area - 52) < 1e-6, area);
  // steiles Dach (Mansarde) laut Datei: Dachfarbe, obwohl es fast senkrecht steht
  wall.roof = true;
  assert.ok(app.triangulateBuildingRings([wall]).triangles.every(function (t) { return t.isRoof; }));
});

test('parseCityGML: Innenhof (gml:interior) und Dach/Wand werden gelesen und beim Umrechnen mitgenommen', function () {
  const poly = function (kind, extra) {
    return '<bldg:boundedBy><bldg:' + kind + '><bldg:lod2MultiSurface><gml:MultiSurface><gml:surfaceMember><gml:Polygon>' +
      '<gml:exterior><gml:LinearRing><gml:posList>692000 5336000 515 692010 5336000 515 692010 5336010 515 692000 5336010 515 692000 5336000 515</gml:posList></gml:LinearRing></gml:exterior>' +
      extra + '</gml:Polygon></gml:surfaceMember></gml:MultiSurface></bldg:lod2MultiSurface></bldg:' + kind + '></bldg:boundedBy>';
  };
  const hole = '<gml:interior><gml:LinearRing><gml:posList>692003 5336003 515 692003 5336007 515 692007 5336007 515 692007 5336003 515 692003 5336003 515</gml:posList></gml:LinearRing></gml:interior>';
  const rings = app.parseCityGML('<core:CityModel xmlns:core="c" xmlns:bldg="b" xmlns:gml="g"><core:cityObjectMember><bldg:Building>' +
    poly('RoofSurface', hole) + poly('WallSurface', '') + '</bldg:Building></core:cityObjectMember></core:CityModel>');
  assert.strictEqual(rings.length, 2);
  assert.strictEqual(rings[0].holes.length, 1);
  assert.strictEqual(rings[0].holes[0].length, 15);
  assert.deepStrictEqual([rings[0].roof, rings[1].roof], [true, false]);
  assert.strictEqual(rings[1].holes, undefined);
  const mid = app.crsTransformer(25832, 31468)(692005, 5336005);
  const moved = app.reprojectRings(rings, 25832, 31468, mid.e, mid.n);
  assert.strictEqual(moved[0].holes[0].length, 15);
  assert.ok(Math.abs(moved[0].holes[0][0] - app.crsTransformer(25832, 31468)(692003, 5336003).e) < 1e-6);
  assert.deepStrictEqual([moved[0].roof, moved[1].roof], [true, false]);
});

/* Binäres STL lesen: Dreiecke [[x, y, z] x 3] */
function readStl(data) {
  const view = new DataView(data), n = view.getUint32(80, true);
  assert.strictEqual(data.byteLength, 84 + n * 50);
  const out = [];
  for (let k = 0; k < n; k++) {
    out.push([0, 1, 2].map(function (v) { return [0, 1, 2].map(function (c) { return view.getFloat32(84 + k * 50 + 12 + v * 12 + c * 4, true); }); }));
  }
  return out;
}

/* Druckbar: jede Kante hat ihre Gegenkante, und das eingeschlossene Volumen ist positiv (Normalen nach außen) */
function stlCheck(tris) {
  const edges = new Map();
  let volume = 0;
  tris.forEach(function (t) {
    const k = t.map(function (p) { return p.map(function (c) { return c.toFixed(3); }).join(','); });
    for (let e = 0; e < 3; e++) {
      const a = k[e], b = k[(e + 1) % 3];
      if (a === b) continue;
      const key = a < b ? a + '|' + b : b + '|' + a;
      edges.set(key, (edges.get(key) || 0) + (a < b ? 1 : -1));
    }
    const p = t;
    volume += (p[0][0] * (p[1][1] * p[2][2] - p[1][2] * p[2][1]) - p[0][1] * (p[1][0] * p[2][2] - p[1][2] * p[2][0]) +
               p[0][2] * (p[1][0] * p[2][1] - p[1][1] * p[2][0])) / 6;
  });
  edges.forEach(function (v) { assert.strictEqual(v, 0, 'offene oder falsch gewendete Kante'); });
  return volume;
}

/* Quader als Gebäuderinge ohne Boden (wie aus 2D-Grundrissen), eine Wand absichtlich falsch herum */
function boxRings(x, y, size, z0, z1) {
  const c = [[x, y], [x + size, y], [x + size, y + size], [x, y + size]];
  const body = {}, rings = [];
  for (let i = 0; i < 4; i++) {
    const a = c[i], b = c[(i + 1) % 4];
    const wall = [692000 + a[0], 5336000 + a[1], z0, 692000 + b[0], 5336000 + b[1], z0, 692000 + b[0], 5336000 + b[1], z1, 692000 + a[0], 5336000 + a[1], z1];
    if (i === 2) { const q = []; for (let k = 3; k >= 0; k--) q.push(wall[k * 3], wall[k * 3 + 1], wall[k * 3 + 2]); rings.push(q); }
    else rings.push(wall);
  }
  rings.push(flatRing(c, z1));
  rings.forEach(function (r) { r.body = body; });
  return rings;
}

test('Bauzaun: Pfosten in Feldbreite entlang des Zugs, auf dem Gelände, Länge und Auswahlkasten', function () {
  roadTerrain(0.01);                                                  // Anstieg in +x
  const p = app.defaultFenceParams();
  p.points = [{ x: -35, z: 0 }, { x: 0, z: 0 }, { x: 0, z: 14 }];
  const f = app.addObject('fence', 0, 0, p);
  const ud = f.group.userData;
  assert.strictEqual(ud.fenceLength, 49);
  assert.strictEqual(ud.posts, 15, '10 Felder und 4 Felder zu 3,5 m, ein Pfosten mehr');
  assert.ok(f.group.children.some(function (c) { return c.count === 15; }), 'ein Pfosten je Stelle');
  assert.ok(ud.selBox.w === 35 && ud.selBox.d === 14 && ud.selBox.h === 2);
  assert.strictEqual(app.labelFor('fence', p), 'Bauzaun 49 m · 2.0 m hoch');
  // Feldbreite ändert die Pfostenzahl, Punkt hinzufügen teilt die Strecke
  p.spacing = 7; app.rebuildObject(f);
  assert.strictEqual(f.group.userData.posts, 8);
  assert.ok(app.addRoadNode(f, -17, 0) >= 0);
  assert.strictEqual(f.params.points.length, 4);
  assert.strictEqual(app.removeRoadNode(f, 1), true);
  assert.strictEqual(app.removeRoadNode(f, 1), true);
  assert.strictEqual(app.removeRoadNode(f, 0), false, 'weniger als zwei Punkte gehen nicht');
  assert.strictEqual(app.computeStats().fenceLength, app.polylineLength(f.params.points, false));
});

test('Fläche: dem Gelände folgendes Polygon, Fläche und Umfang, Art, Punkte mit Schlusskante', function () {
  roadTerrain(0.02);
  const p = app.defaultAreaParams();
  p.points = [{ x: -20, z: -10 }, { x: 20, z: -10 }, { x: 20, z: 10 }, { x: -20, z: 10 }];
  const a = app.addObject('area', 0, 0, p);
  const ud = a.group.userData;
  assert.strictEqual(ud.area, 800);
  assert.strictEqual(ud.perimeter, 120);
  const surface = a.group.children.find(function (c) { return c.name === 'areaSurface'; });
  const pos = surface.geometry.getAttribute('position');
  assert.ok(pos.count > 6 * 3, 'unterteilt, damit es dem Hang folgt');
  let minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < pos.count; i++) { minY = Math.min(minY, pos.getY(i)); maxY = Math.max(maxY, pos.getY(i)); }
  assert.ok(maxY - minY > 0.5, 'Höhenunterschied folgt dem Hang: ' + (maxY - minY));
  assert.strictEqual(app.areaUse({ use: 2 }).name, 'Arbeitsfläche');
  assert.strictEqual(app.areaUse({ use: 99 }).name, 'Lagerfläche');
  assert.strictEqual(app.labelFor('area', p), 'Lagerfläche 800 m²');
  assert.strictEqual(app.isClosedShape('area') && app.isClosedShape('pit') && !app.isClosedShape('fence'), true);
  // Punkt in die Schlusskante einfügen
  const before = p.points.length;
  assert.ok(app.addRoadNode(a, 0, 11) >= 0);
  assert.strictEqual(a.params.points.length, before + 1);
  assert.strictEqual(app.computeStats().areaTotal > 800, true);
  // Container-Nutzung: Name und Farbe
  const office = app.addObject('container', 40, 40, Object.assign(app.defaultContainerParams(), { use: 1 }));
  assert.strictEqual(app.labelFor('container', office.params).indexOf('Bürocontainer '), 0);
  assert.strictEqual(app.containerUse({ use: 99 }).name, 'Container');
});

test('Autobetonpumpe: Katalog aus den Typenblättern, Aufbau mit Drehmitte, Reichweite und Abstützung, Stand in der Grube', function () {
  assert.strictEqual(app.PUMP_MODELS.length, 8);
  app.PUMP_MODELS.forEach(function (m) {
    ['reachH', 'reach', 'depth', 'unfold', 'hose', 'supF', 'supR', 'length', 'height'].forEach(function (k) { assert.ok(m[k] > 0, m.id + ' ' + k); });
    assert.ok(m.reach < m.reachH && (!m.reachGross || m.reachGross > m.reach), m.id);
    assert.ok(m.width === null || m.width >= 2.5, m.id);
  });
  // ein Wert je Typenblatt gegengeprüft
  const sy68 = app.getPumpModel('sy68');
  assert.deepStrictEqual([sy68.reachH, sy68.reach, sy68.supF, sy68.supR, sy68.length], [67.3, 62.2, 12.3, 14.7, 15.8]);
  assert.deepStrictEqual([app.getPumpModel('bsf36').reach, app.getPumpModel('bsf36').reachGross], [28.5, 31.4]);
  roadTerrain(0);
  const p = app.addObject('pump', 0, 0, app.defaultsFor('pump'));
  const ud = p.group.userData;
  assert.strictEqual(ud.pump.id, 'bsf36');
  assert.ok(Math.abs(ud.pivot - (ud.pump.length * 0.2)) < 1e-9, 'Drehmitte 30 % hinter dem Stoßfänger');
  assert.strictEqual(ud.bbox.h, 35.6);
  assert.strictEqual(ud.bbox.w, 62.8, 'Durchmesser der Brutto-Reichweite');
  assert.strictEqual(app.labelFor('pump', p.params), 'Autobetonpumpe BSF 36-4.16 H');
  // Modellwechsel baut neu, ohne Radius: keine Kreise
  p.params.model = 'sy45'; p.params.showRadius = false;
  app.rebuildObject(p);
  assert.strictEqual(p.group.userData.pump.name, 'SY45 RZ5-165');
  const circles = p.group.children.filter(function (c) { return c.type === 'LineLoop' && c.position.x !== 0; });
  assert.strictEqual(circles.length, 0);
  // Stand in einer Grube
  const pit = app.addObject('pit', 0, 0, pitParams([{ x: -20, z: -20 }, { x: 20, z: -20 }, { x: 20, z: 20 }, { x: -20, z: 20 }], -4));
  assert.ok(Math.abs(p.group.position.y - pit.group.userData.pit.bottom) < 1e-9);
  assert.strictEqual(app.computeStats().pumps, 1);
});

test('Autobetonpumpe: Reichweitenkugel aus Reichhöhe und Reichweite, Gelenkmast erreicht die Spitze, Stand auf dem Bauwerk', function () {
  const pg = app.pumpGeometry(app.getPumpModel('bsf36'));
  assert.ok(Math.abs(pg.R - 31.4) < 1e-9 && Math.abs(pg.hc - 4.2) < 1e-9, 'Kugel: Halbmesser Brutto-Reichweite, Mitte in Reichhöhe minus Reichweite');
  assert.strictEqual(pg.arms.length, 4);
  assert.ok(Math.abs(pg.arms.reduce(function (a, b) { return a + b; }, 0) - 31.4) < 1e-9);
  assert.ok(pg.arms[0] > pg.arms[1], 'Armlängen aus dem Diagramm (8,8 m vor 7,4 m)');
  const sy32 = app.pumpGeometry(app.getPumpModel('sy32'));
  assert.ok(Math.abs(sy32.hc - 4.7) < 1e-9 && sy32.arms.length === 5 && Math.abs(sy32.arms[0] - sy32.arms[4]) < 1e-9, 'ohne Armlängen im Blatt: gleich lang');
  // Stellung: Spitze am Ziel, Arme behalten ihre Länge; außer Reichweite zeigt der Mast so weit wie möglich hin
  const pose = app.pumpBoomPose(pg.arms, pg.hc, 20, 12);
  const tip = pose.points[pose.points.length - 1];
  assert.ok(pose.reached && Math.hypot(tip[0] - 20, tip[1] - 12) < 0.05, JSON.stringify(tip));
  pose.points.forEach(function (q, i) { if (i) assert.ok(Math.abs(Math.hypot(q[0] - pose.points[i - 1][0], q[1] - pose.points[i - 1][1]) - pg.arms[i - 1]) < 1e-6); });
  const far = app.pumpBoomPose(pg.arms, pg.hc, 60, 4.2);
  const ft = far.points[far.points.length - 1];
  assert.ok(!far.reached && Math.abs(ft[0] - 31.4) < 0.05);
  roadTerrain(0);
  const p = app.addObject('pump', 0, 0, app.defaultsFor('pump'));
  const sphere = p.group.children.find(function (c) { return c.userData && c.userData.kind === 'pumpReach' && c.geometry && c.geometry.kind === 'SphereGeometry'; });
  assert.ok(sphere, 'Reichweitenkugel');
  assert.ok(Math.abs(sphere.position.y - 4.2) < 1e-9);
  assert.strictEqual(app.objectTriangles(p.group).some(function (t) { return Math.hypot(t.a[0], t.a[2]) > 20; }), false, 'Kugel und Ringe nicht im Export');
  assert.ok(p.group.children.some(function (c) { return c.name === 'boom'; }), 'Mast ausgefahren');
  p.params.boomOut = false; app.rebuildObject(p);
  assert.ok(!p.group.children.some(function (c) { return c.name === 'boom'; }));
  // auf dem Bauwerk: Höhe der Abfrage, ohne Bauwerk wieder das Gelände
  const ground = p.group.position.y;
  app.setStructureProbe(function () { return 30; });
  p.params.onStructure = true; app.rebuildObject(p);
  assert.strictEqual(p.group.position.y, 30);
  app.setStructureProbe(function () { return null; });
  app.reseatAllObjects();
  assert.strictEqual(p.group.position.y, ground);
  app.setStructureProbe(null);
});

test('Flächenmessung: waagerechte Fläche und Umfang des Polygons, Fläche am Gelände folgt dem Hang', function () {
  roadTerrain(0.1);                                                    // 10 % Anstieg in +x
  const sq = [{ x: -20, y: 0, z: -20 }, { x: 20, y: 0, z: -20 }, { x: 20, y: 0, z: 20 }, { x: -20, y: 0, z: 20 }];
  const a = app.rulerAreaStats(sq);
  assert.strictEqual(a.area, 1600);
  assert.strictEqual(a.perimeter, 160);
  assert.ok(Math.abs(a.surface - 1600 * Math.sqrt(1.01)) < 1, 'schräge Fläche: ' + a.surface);
  assert.strictEqual(app.rulerAreaStats(sq.slice(0, 2)).area, 0);
  const l = [{ x: 0, z: 0 }, { x: 10, z: 0 }, { x: 10, z: 10 }, { x: 5, z: 3 }, { x: 0, z: 10 }];
  assert.strictEqual(app.rulerAreaStats(l).area, 65, 'konkav');
});

test('Punktwolke ausrichten: verschieben und drehen um die Mitte, zurückrechnen, aus zwei Passpunktpaaren', function () {
  const c = { e: 100, n: 200 }, a = { de: 10, dn: -5, dz: 2, rot: 90 };
  const q = app.alignPoint(a, c, { e: 101, n: 200, z: 7 });
  assert.ok(Math.abs(q.e - 110) < 1e-9 && Math.abs(q.n - 196) < 1e-9 && q.z === 9, JSON.stringify(q));
  const back = app.unalignPoint(a, c, q);
  assert.ok(Math.abs(back.e - 101) < 1e-9 && Math.abs(back.n - 200) < 1e-9 && back.z === 7);
  // lokale Wolke auf Landeskoordinaten: aus zwei Paaren
  const truth = { de: 692000, dn: 5336000, dz: 500, rot: 37 }, sA = { e: 2, n: 3, z: 0 }, sB = { e: 42, n: 13, z: 1 };
  const res = app.alignFromPairs(sA, app.alignPoint(truth, c, sA), sB, app.alignPoint(truth, c, sB), c);
  ['de', 'dn', 'dz', 'rot'].forEach(function (k) { assert.ok(Math.abs(res.align[k] - truth[k]) < 1e-6, k + ' ' + res.align[k]); });
  assert.ok(Math.abs(res.dSource - res.dTarget) < 1e-9);
  assert.strictEqual(app.alignFromPairs(sA, sA, sA, sA, c), null, 'zu nah');
});

test('Krane: durchsichtiger Zylinder des Arbeitsbereichs (Radius bis zur Höhe des Radiuskreises), nicht im Export, mit dem Radius aus', function () {
  roadTerrain(0);
  [['tower', 0], ['mobile', 60]].forEach(function (c) {
    const o = app.addObject(c[0], c[1], 0, app.defaultsFor(c[0]));
    const cyl = o.group.children.find(function (k) { return k.userData && k.userData.kind === 'craneReach'; });
    assert.ok(cyl, c[0]);
    assert.strictEqual(cyl.geometry.params[0], o.group.userData.radius);
    assert.ok(Math.abs(cyl.position.y * 2 - cyl.geometry.params[2]) < 1e-9, 'steht auf dem Boden');
    assert.strictEqual(app.objectTriangles(o.group).some(function (t) { return Math.hypot(t.a[0] - o.x, t.a[2] - o.z) > o.group.userData.radius - 0.5; }), false, c[0] + ': nicht im Export');
    o.params.showRadius = false; app.rebuildObject(o);
    assert.ok(!o.group.children.some(function (k) { return k.userData && k.userData.kind === 'craneReach'; }));
  });
});

test('Krane auf dem Bauwerk: Häkchen stellt Turmdrehkran und Mobilkran auf das IFC, ohne Bauwerk darunter aufs Gelände', function () {
  roadTerrain(0);
  assert.deepStrictEqual(Object.keys(app.STRUCTURE_TYPES).sort(), ['container', 'mobile', 'pump', 'tower']);
  const box = app.addObject('container', -40, 0, app.defaultsFor('container'));
  assert.strictEqual(box.params.onStructure, false);
  app.setStructureProbe(function () { return 33; });
  box.params.onStructure = true; app.rebuildObject(box);
  assert.strictEqual(box.group.position.y, 33, 'Containeranlage auf dem Bauwerk');
  app.setStructureProbe(null); app.removeObject(box.id);
  const tower = app.addObject('tower', 0, 0, app.defaultsFor('tower'));
  const crane = app.addObject('mobile', 50, 0, app.defaultsFor('mobile'));
  assert.strictEqual(tower.params.onStructure, false);
  const ground = tower.group.position.y;
  app.setStructureProbe(function (x) { return x < 25 ? 40 : null; });
  tower.params.onStructure = true; crane.params.onStructure = true;
  app.reseatAllObjects();
  assert.strictEqual(tower.group.position.y, 40);
  assert.strictEqual(crane.group.position.y, app.getHeightAt(50, 0), 'kein Bauwerk darunter');
  assert.strictEqual(app.structureBelow(tower), true);
  assert.strictEqual(app.structureBelow(crane), false);
  app.moveObject(tower, 30, 0);
  assert.strictEqual(tower.group.position.y, ground);
  app.setStructureProbe(null);
});

test('Bausteine in der Baugrube stehen auf der Sohle bzw. der Böschung und folgen ihr, wenn sich die Grube ändert', function () {
  roadTerrain(0);                                                    // ebenes Gelände, Höhe 10 m über zmin
  const crane = app.addObject('mobile', 0, 0, app.defaultsFor('mobile'));
  const box = app.addObject('container', 40, 40, app.defaultsFor('container'));
  const y0 = crane.group.position.y;
  assert.strictEqual(y0, app.getHeightAt(0, 0));
  const pit = app.addObject('pit', 0, 0, pitParams([{ x: -20, z: -20 }, { x: 20, z: -20 }, { x: 20, z: 20 }, { x: -20, z: 20 }], -4));
  const bottom = pit.group.userData.pit.bottom;
  assert.ok(Math.abs(bottom - (y0 - 4)) < 1e-9);
  assert.ok(Math.abs(crane.group.position.y - bottom) < 1e-9, 'steht jetzt auf der Sohle: ' + crane.group.position.y);
  assert.strictEqual(box.group.position.y, y0, 'außerhalb bleibt es beim Gelände');
  // außerhalb der Grube wieder Gelände, ein Baustein wird beim Setzen in die Grube auf die Sohle gestellt
  const inside = app.addObject('container', 5, 5, app.defaultsFor('container'));
  assert.ok(Math.abs(inside.group.position.y - bottom) < 1e-9);
  app.moveObject(inside, 30, 0);
  assert.strictEqual(inside.group.position.y, y0);
  // Tiefe ändern: der Kran folgt
  pit.params.depth = -7;
  app.rebuildObject(pit);
  assert.ok(Math.abs(crane.group.position.y - (y0 - 7)) < 1e-9);
  // Böschung 45 Grad: in der Wand zwischen Oberkante und Sohle, in der Mitte auf der Sohle
  pit.params.angle = 45;
  app.rebuildObject(pit);
  const wall = app.standHeightAt(19, 0);                              // 1 m von der Oberkante
  assert.ok(Math.abs(wall - (y0 - 1)) < 1e-6, 'Böschung: ' + wall);
  assert.ok(Math.abs(app.standHeightAt(0, 0) - (y0 - 7)) < 1e-9);
  // Grube verschieben und löschen: der Kran steht wieder auf dem Gelände
  app.moveObject(pit, 100, 100);
  assert.strictEqual(crane.group.position.y, y0);
  app.moveObject(pit, 0, 0);
  assert.ok(crane.group.position.y < y0 - 6);
  app.removeObject(pit.id);
  assert.strictEqual(crane.group.position.y, y0);
});

test('STL: Gelände mit Sockel ist ein geschlossener Körper im gewählten Maßstab', function () {
  terrainForExportTests();
  const rect = { ux: 1, uz: 0, u0: -50, u1: 50, v0: -30, v1: 30 };
  const res = app.buildStl(rect, { scale: { by: 'scale', value: 500 }, base: 4 });
  assert.strictEqual(res.scale, 500);
  assert.deepStrictEqual(res.size.slice(0, 2), [200, 120]);
  const tris = readStl(res.data);
  const volume = stlCheck(tris);
  assert.ok(volume > 200 * 120 * 4 * 0.99, volume);
  const xs = [], zs = [];
  tris.forEach(function (t) { t.forEach(function (p) { xs.push(p[0]); zs.push(p[2]); }); });
  assert.strictEqual(Math.min.apply(null, zs), 0);
  assert.ok(Math.abs(Math.max.apply(null, xs) - 200) < 1e-3);
  // gleiche Größe über die Modellbreite vorgegeben
  assert.strictEqual(app.buildStl(rect, { scale: { by: 'width', value: 200 }, base: 4 }).scale, 500);
  assert.throws(function () { app.buildStl(rect, { scale: { by: 'scale', value: 100000 }, base: 4 }); }, /stlBadScale/);
  assert.throws(function () { app.buildStl(rect, { scale: { by: 'width', value: 200 }, base: 0 }); }, /stlBadBase/);
  // gedrehtes Rechteck über den Geländerand hinaus
  assert.throws(function () { app.buildStl({ ux: Math.SQRT1_2, uz: Math.SQRT1_2, u0: -140, u1: 140, v0: -140, v1: 140 }, { scale: { by: 'width', value: 200 }, base: 4 }); }, /stlOutside/);
});

test('STL: Gebäude werden geschlossene Körper (Boden ergänzt, Flächen nach außen), angeschnittene und schwebende zählen', function () {
  terrainForExportTests();
  const rect = { ux: 1, uz: 0, u0: -50, u1: 50, v0: -50, v1: 50 };            // Rechtswert 691950..692050, Hochwert 5335950..5336050
  const ground = 500 + app.getHeightAt(5, -5);
  const house = boxRings(0, 0, 10, ground + 1, ground + 9);                    // steht 1 m über dem Gelände: wird verlängert
  const onEdge = boxRings(45, 0, 10, ground, ground + 5);                      // ragt über den Rand
  const bridge = boxRings(-30, 0, 10, ground + 12, ground + 14);               // schwebt
  const plain = app.buildStl(rect, { scale: { by: 'scale', value: 1000 }, base: 3 });
  const res = app.buildStl(rect, { scale: { by: 'scale', value: 1000 }, base: 3, rings: house.concat(onEdge, bridge) });
  assert.deepStrictEqual([res.buildings, res.cut, res.floating, res.open], [2, 1, 1, 0]);
  const all = readStl(res.data), own = all.slice(plain.triangles);
  stlCheck(all);
  const volume = stlCheck(own);
  assert.ok(volume > 10 * 10 * (8 + 2), 'Haus etwa 10 x 10 x 9 mm plus Brückenstück: ' + volume);
  // gedrehtes Rechteck: Gebäude bleibt geschlossen
  const turned = app.buildStl({ ux: 0, uz: 1, u0: -50, u1: 50, v0: -50, v1: 50 }, { scale: { by: 'scale', value: 1000 }, base: 3, rings: house });
  assert.strictEqual(turned.buildings, 1);
  stlCheck(readStl(turned.data));
  // ohne Angabe des Gebäudes gruppieren gemeinsame Ecken
  house.forEach(function (r) { delete r.body; });
  assert.strictEqual(app.buildStl(rect, { scale: { by: 'scale', value: 1000 }, base: 3, rings: house }).buildings, 1);
});

test('STL: kleine Lücken der Gebäudedaten (versetzte Ecke, Ecke mitten auf einer Kante) werden geschlossen', function () {
  terrainForExportTests();
  const base = boxRings(0, 0, 10, 505, 510);
  base.push(flatRing([[0, 0], [10, 0], [10, 10], [0, 10]], 505));
  base.forEach(function (r) { r.body = base[0].body; });
  const tri = function () { return app.triangulateBuildingRings(base).triangles; };
  assert.ok(app.stlSolid(tri()).closed);
  // Dach mit zusätzlicher Ecke mitten auf einer Kante (die Wand darunter hat sie nicht) und 2 cm versetzter Ecke
  const roof = flatRing([[0, 0], [5, 0], [10, 0], [10, 10], [0, 10]], 510);
  roof[12] += 0.02;
  roof.body = base[0].body;
  base[4] = roof;
  const solid = app.stlSolid(tri());
  assert.ok(solid.closed, 'offene Kanten: ' + solid.openEdges);
  // eine große Lücke bleibt offen
  base.splice(1, 1);
  assert.ok(!app.stlSolid(tri()).closed);
});

test('STL: Brücken aus den Gebäudedaten (Funktion 53001_1800, brid:, CityJSON) bleiben weg', function () {
  terrainForExportTests();
  const gml = function (tag, fn) {
    return '<core:cityObjectMember><' + tag + '>' + (fn ? '<bldg:function>' + fn + '</bldg:function>' : '') +
      '<gml:Polygon><gml:exterior><gml:LinearRing><gml:posList>692000 5336000 515 692005 5336000 515 692005 5336005 515 692000 5336000 515</gml:posList></gml:LinearRing></gml:exterior></gml:Polygon></' + tag + '></core:cityObjectMember>';
  };
  const rings = app.parseCityGML('<core:CityModel xmlns:core="c" xmlns:bldg="b" xmlns:brid="r" xmlns:gml="g">' +
    gml('bldg:Building', '31001_1000') + gml('bldg:Building', '53001_1800') + gml('brid:Bridge') + '</core:CityModel>');
  assert.deepStrictEqual(rings.map(function (r) { return !!r.bridge; }), [false, true, true]);
  const mid = app.crsTransformer(25832, 31468)(692005, 5336005);
  assert.strictEqual(app.reprojectRings(rings, 25832, 31468, mid.e, mid.n)[1].bridge, true);
  const d = cityJsonBox(); d.CityObjects['b1-0'].type = 'BridgePart';
  assert.ok(app.parseCityJSON(JSON.stringify(d)).every(function (r) { return r.bridge; }));
  // im Export: Häuser bleiben, die Brücke fällt weg und wird gezählt
  const house = boxRings(0, 0, 10, 505, 510), deck = boxRings(-30, 0, 10, 515, 517);
  deck.forEach(function (r) { r.bridge = true; });
  const rect = { ux: 1, uz: 0, u0: -50, u1: 50, v0: -50, v1: 50 };
  const opts = { scale: { by: 'scale', value: 1000 }, base: 3, rings: house.concat(deck) };
  const res = app.buildStl(rect, opts);
  assert.deepStrictEqual([res.buildings, res.bridges], [1, 1]);
  assert.strictEqual(res.triangles, app.buildStl(rect, Object.assign({}, opts, { rings: house })).triangles);
});

test('collectExportGeometry: Gelände immer dabei, Gebäude nur innerhalb des Rechtecks', function () {
  terrainForExportTests();
  const e0 = 692000, n0 = 5336000;
  const near = [e0 - 3, n0 - 3, 505, e0 + 3, n0 - 3, 505, e0 + 3, n0 + 3, 505];
  const far = [e0 + 90, n0 + 90, 505, e0 + 96, n0 + 90, 505, e0 + 96, n0 + 96, 505];
  const geo = app.collectExportGeometry([near, far], -10, -10, 10, 10);
  assert.ok(geo.terrain.length > 0);
  assert.strictEqual(geo.buildings.length, 1, 'nur der nahe Ring sollte im Rechteck liegen');
});

test('buildIfc: erzeugt ein strukturell gültiges STEP-Dokument (alle Referenzen lösen auf)', function () {
  terrainForExportTests();
  const geo = app.collectExportGeometry(null, -10, -10, 10, 10);
  const ifc = app.buildIfc(geo, -10, -10, 25832);
  assert.ok(ifc.startsWith('ISO-10303-21;'));
  assert.ok(ifc.trim().endsWith('END-ISO-10303-21;'));
  assert.ok(ifc.indexOf('FILE_SCHEMA((\'IFC4\'))') >= 0);
  assert.ok(ifc.indexOf('IFCMAPCONVERSION') >= 0);
  const check = checkStepReferencesResolve(ifc);
  assert.deepStrictEqual(check.missing, [], 'nicht auflösbare Referenzen: ' + check.missing.join(','));
  assert.ok(check.definedCount > 0);
});

test('buildIfc: IfcMapConversion trägt die UTM-Koordinaten der Rechteck-Nordwestecke (minZ = am weitesten nördlich)', function () {
  terrainForExportTests();
  const geo = app.collectExportGeometry(null, -10, -10, 10, 10);
  const ifc = app.buildIfc(geo, -10, -10, 25832);
  const line = ifc.split('\n').find(function (l) { return l.indexOf('IFCMAPCONVERSION') >= 0; });
  // worldToUTM(-10,-10) bei originE=692000/originN=5336000
  assert.ok(line.indexOf('691990.') >= 0 && line.indexOf('5336010.') >= 0, line);
  assert.ok(ifc.indexOf('EPSG:25832') >= 0, 'IFCPROJECTEDCRS sollte den Quell-EPSG des Geländes tragen');
});

test('buildIfc: IfcMapConversion.OrthogonalHeight ist TERRAIN.zmin, nicht 0 (lokal Z=0 ist zmin, nicht 0 m ü. NHN)', function () {
  const t = terrainForExportTests(); // zmin = 500
  const geo = app.collectExportGeometry(null, -10, -10, 10, 10);
  const ifc = app.buildIfc(geo, -10, -10, 25832);
  const line = ifc.split('\n').find(function (l) { return l.indexOf('IFCMAPCONVERSION') >= 0; });
  assert.ok(line.indexOf(',' + t.zmin + '.,1.,0.,1.)') >= 0, line);
});

test('buildIfc: Achsen wie in IFC üblich - X=Ost, Y=Norden, Z=Höhe (im Szenengraphen: +x=Ost, -z=Nord, y=Höhe)', function () {
  terrainForExportTests();
  // ein einzelner Punkt reicht, um die Achszuordnung zu prüfen: 5 m Ost,
  // 3 m Höhe, 2 m nördlich (z=-2, da im Szenengraphen -z=Nord)
  const p = [5, 3, -2];
  const geo = { terrain: [{ a: p, b: [6, 3, -2], c: [5, 3, -3] }], buildings: [] };
  const ifc = app.buildIfc(geo, 0, 0, 25832);
  const line = ifc.split('\n').find(function (l) { return l.indexOf('IFCCARTESIANPOINTLIST3D') >= 0; });
  assert.ok(line.indexOf('(5.,2.,3.)') >= 0,
    'erwartet (Ost=5, Nord=2, Höhe=3): ' + line);
});

/* Zerlegt die Argumentliste einer STEP-Zeile auf oberster Ebene (Klammern
   und Zeichenketten werden respektiert). */
function stepArgs(line) {
  const body = line.slice(line.indexOf('(') + 1, line.lastIndexOf(')'));
  const args = [];
  let depth = 0, inStr = false, cur = '';
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (inStr) {
      cur += c;
      if (c === "'") { if (body[i + 1] === "'") { cur += "'"; i++; } else inStr = false; }
      continue;
    }
    if (c === "'") { inStr = true; cur += c; continue; }
    if (c === '(') depth++;
    if (c === ')') depth--;
    if (c === ',' && depth === 0) { args.push(cur); cur = ''; continue; }
    cur += c;
  }
  args.push(cur);
  return args;
}

function ifcForFormatTests() {
  terrainForExportTests();
  const e0 = 692000, n0 = 5336000;
  const ring = [e0 - 3, n0 - 3, 505, e0 + 3, n0 - 3, 505, e0 + 3, n0 + 3, 512, e0 - 3, n0 + 3, 512];
  const geo = app.collectExportGeometry([ring], -10, -10, 10, 10);
  return { geo: geo, ifc: app.buildIfc(geo, -10, -10, 25832) };
}

test('buildIfc: Datei ist reines ASCII, Umlaute stehen als \\X2\\-Escape (sonst gilt die Datei vielen Lesern als beschädigt)', function () {
  const ifc = ifcForFormatTests().ifc;
  for (let i = 0; i < ifc.length; i++) {
    assert.ok(ifc.charCodeAt(i) < 128, 'Nicht-ASCII-Zeichen an Stelle ' + i + ': ' + ifc.slice(Math.max(0, i - 20), i + 5));
  }
  assert.ok(ifc.indexOf('\\X2\\00E4\\X0\\') >= 0, 'ä muss als \\X2\\00E4\\X0\\ geschrieben sein');
});

test('buildIfc: GUIDs sind gültige 22-Zeichen-Kompressionen (erstes Zeichen 0-3) und eindeutig', function () {
  const ifc = ifcForFormatTests().ifc;
  const alphabet = /^[0-9A-Za-z_$]{22}$/;
  const guids = [];
  ifc.split('\n').forEach(function (l) {
    if (!/^#\d+=IFC(PROJECT|SITE|RELAGGREGATES|RELCONTAINEDINSPATIALSTRUCTURE|GEOGRAPHICELEMENT|BUILDINGELEMENTPROXY)\(/.test(l)) return;
    guids.push(stepArgs(l)[0].replace(/'/g, ''));
  });
  assert.ok(guids.length >= 6);
  guids.forEach(function (g) {
    assert.ok(alphabet.test(g), 'ungültiges Zeichen/Länge: ' + g);
    assert.ok('0123'.indexOf(g[0]) >= 0, 'erstes Zeichen muss 0-3 sein: ' + g);
  });
  assert.strictEqual(new Set(guids).size, guids.length, 'GUIDs müssen eindeutig sein');
});

test('buildIfc: Attributanzahl der Entitäten passt zum IFC4-Schema (IfcGeographicElement fehlte das Tag)', function () {
  const ifc = ifcForFormatTests().ifc;
  const expected = {
    IFCGEOGRAPHICELEMENT: 9, IFCBUILDINGELEMENTPROXY: 9, IFCSITE: 14, IFCPROJECT: 9,
    IFCRELAGGREGATES: 6, IFCRELCONTAINEDINSPATIALSTRUCTURE: 6, IFCMAPCONVERSION: 8,
    IFCPROJECTEDCRS: 7, IFCTRIANGULATEDFACESET: 5, IFCOWNERHISTORY: 8,
    IFCGEOMETRICREPRESENTATIONSUBCONTEXT: 10
  };
  const seen = {};
  ifc.split('\n').forEach(function (l) {
    const m = l.match(/^#\d+=([A-Z0-9]+)\(/);
    if (!m || !expected[m[1]]) return;
    seen[m[1]] = true;
    assert.strictEqual(stepArgs(l).length, expected[m[1]], m[1] + ' hat ' + stepArgs(l).length + ' statt ' + expected[m[1]] + ' Attributen');
  });
  Object.keys(expected).forEach(function (k) { assert.ok(seen[k], k + ' fehlt in der Datei'); });
});

test('buildIfc: Eckpunkte werden zusammengefasst, nicht je Dreieck wiederholt', function () {
  const r = ifcForFormatTests();
  const line = r.ifc.split('\n').find(function (l) { return l.indexOf('IFCCARTESIANPOINTLIST3D') >= 0; });
  const pointCount = (line.match(/\),\(|\(\(/g) || []).length;
  assert.ok(pointCount < r.geo.terrain.length * 3 * 0.6, 'zu viele Punkte: ' + pointCount + ' für ' + r.geo.terrain.length + ' Dreiecke');
});

test('terrainGridInRect: Dreiecke zeigen nach oben (sonst blenden IFC-Betrachter das Gelände aus)', function () {
  terrainForExportTests();
  const tris = app.terrainGridInRect(-20, -15, 20, 15);
  tris.forEach(function (t) {
    const ux = t.b[0] - t.a[0], uy = t.b[1] - t.a[1], uz = t.b[2] - t.a[2];
    const vx = t.c[0] - t.a[0], vy = t.c[1] - t.a[1], vz = t.c[2] - t.a[2];
    const ny = uz * vx - ux * vz;   // y-Komponente von u x v
    assert.ok(ny > 0, 'Normale zeigt nicht nach oben: ' + ny);
  });
});

test('buildIfc: absolute Koordinaten - Rechtswert, Hochwert und Höhe ü. NHN stehen in der Geometrie, IfcMapConversion ist Nullversatz', function () {
  terrainForExportTests();
  const e0 = 692000, n0 = 5336000;
  const ring = [e0 - 3, n0 - 3, 505, e0 + 3, n0 - 3, 505, e0 + 3, n0 + 3, 512, e0 - 3, n0 + 3, 512];
  const geo = app.collectExportGeometry([ring], -10, -10, 10, 10);
  const abs = app.buildIfc(geo, -10, -10, 25832, { coords: 'abs' });
  const loc = app.buildIfc(geo, -10, -10, 25832, { coords: 'local' });
  const pointLists = function (ifc) { return ifc.split('\n').filter(function (l) { return /IFCCARTESIANPOINTLIST3D/.test(l); }); };
  const nums = function (line) { return line.slice(line.indexOf('LIST3D(') + 7).match(/-?\d+\.?\d*/g).map(Number); };
  const absPts = nums(pointLists(abs)[0]);
  const xs = absPts.filter(function (v, i) { return i % 3 === 0; }), ys = absPts.filter(function (v, i) { return i % 3 === 1; });
  assert.ok(Math.min.apply(null, xs) > 691900 && Math.max.apply(null, xs) < 692100, 'Rechtswerte absolut');
  assert.ok(Math.min.apply(null, ys) > 5335900 && Math.max.apply(null, ys) < 5336100, 'Hochwerte absolut');
  const locPts = nums(pointLists(loc)[0]);
  assert.ok(Math.max.apply(null, locPts.filter(function (v, i) { return i % 3 === 0; })) < 100, 'lokal bleibt klein');
  assert.ok(/IFCMAPCONVERSION\(#\d+,#\d+,0\.,0\.,0\.,1\.,0\.,1\.\)/.test(abs), 'Nullversatz in IfcMapConversion');
  assert.ok(/IFCMAPCONVERSION\(#\d+,#\d+,691990\.,5336010\.,500\./.test(loc), 'lokal trägt den Versatz');
});

test('buildIfc: IfcProjectedCRS nennt Beschreibung, Datum, Abbildung und Zone, IfcSite trägt Breite, Länge und Höhe', function () {
  const { ifc } = ifcForFormatTests();
  const crs = ifc.split('\n').filter(function (l) { return /IFCPROJECTEDCRS/.test(l); })[0];
  assert.ok(crs.indexOf("'EPSG:25832'") > 0 && crs.indexOf("'ETRS89 / UTM 32N'") > 0 && crs.indexOf("'ETRS89'") > 0 &&
            crs.indexOf("'TransverseMercator'") > 0 && crs.indexOf("'32N'") > 0, crs);
  const site = ifc.split('\n').filter(function (l) { return /IFCSITE/.test(l); })[0];
  assert.ok(/\.ELEMENT\.,\(48,\d+,\d+,\d+\),\(11,\d+,\d+,\d+\),500\./.test(site), site);
  const unknown = app.buildIfc(app.collectExportGeometry([[692000, 5336000, 505, 692003, 5336000, 505, 692003, 5336003, 505]], -10, -10, 10, 10), -10, -10, 12345);
  const site2 = unknown.split('\n').filter(function (l) { return /IFCSITE/.test(l); })[0];
  assert.ok(site2.indexOf('.ELEMENT.,$,$,$') > 0, 'ohne umrechenbares System bleiben Breite und Länge leer');
  const crs2 = unknown.split('\n').filter(function (l) { return /IFCPROJECTEDCRS/.test(l); })[0];
  assert.ok(crs2.indexOf("'EPSG:12345',$,$,$,$,$,") > 0, crs2);
});

test('buildIfc: Ziel EPSG:3035 (LAEA) - Koordinaten umgerechnet, IfcProjectedCRS nennt die Lambert-Azimutal-Abbildung', function () {
  terrainForExportTests();
  const e0 = 692000, n0 = 5336000;
  const ring = [e0 - 3, n0 - 3, 505, e0 + 3, n0 - 3, 505, e0 + 3, n0 + 3, 512, e0 - 3, n0 + 3, 512];
  const geo = app.collectExportGeometry([ring], -10, -10, 10, 10);
  const ifc = app.buildIfc(geo, -10, -10, 25832, { coords: 'abs', targetEpsg: 3035 });
  const crs = ifc.split('\n').filter(function (l) { return /IFCPROJECTEDCRS/.test(l); })[0];
  assert.ok(crs.indexOf("'EPSG:3035'") > 0 && crs.indexOf('LAEA') > 0 && crs.indexOf("'LambertAzimuthalEqualArea'") > 0 && crs.indexOf('TransverseMercator') < 0, crs);
  const pts = ifc.split('\n').filter(function (l) { return /IFCCARTESIANPOINTLIST3D/.test(l); })[0];
  const nums = pts.slice(pts.indexOf('LIST3D(') + 7).match(/-?\d+\.?\d*/g).map(Number);
  assert.ok(nums[0] > 4.0e6 && nums[0] < 4.5e6 && nums[1] > 2.7e6 && nums[1] < 3.0e6, 'Koordinaten in LAEA: ' + nums[0] + ' / ' + nums[1]);
});

test('buildIfc: leerer Ausschnitt wirft eine verständliche Meldung', function () {
  terrainForExportTests();
  assert.throws(function () { app.buildIfc({ terrain: [], buildings: [] }, 0, 0, 25832); }, /Geometrie/);
});

test('crsTransformer: gleiche Ellipsoide und Mittelmeridiane ergeben nur den Versatz, Hin- und Rückweg stimmen auf Millimeter', function () {
  // ETRS89 / UTM 32N und die Zonenvariante 4647 unterscheiden sich nur im Rechtswert (+32 000 000)
  const q = app.crsTransformer(25832, 4647)(692480, 5336520);
  assert.ok(Math.abs(q.e - (692480 + 32000000)) < 0.001 && Math.abs(q.n - 5336520) < 0.001, JSON.stringify(q));
  // Zone 33 und zurück
  const to33 = app.crsTransformer(25832, 25833), back = app.crsTransformer(25833, 25832);
  const r = to33(692480, 5336520), b = back(r.e, r.n);
  assert.ok(Math.abs(b.e - 692480) < 0.001 && Math.abs(b.n - 5336520) < 0.001, 'Rückweg ' + JSON.stringify(b));
  assert.ok(r.e < 400000 && r.e > 200000, 'liegt westlich des Mittelmeridians von Zone 33: ' + r.e);
  // Bessel-Systeme (Helmert): Hin- und Rückweg stimmen, der Versatz gegenüber UTM liegt bei der bekannten Größenordnung
  [31466, 31467, 31468, 31469].forEach(function (z) {
    const f = app.crsTransformer(25832, z), g = app.crsTransformer(z, 25832);
    const p = f(692480, 5336520), s = g(p.e, p.n);
    assert.ok(Math.hypot(s.e - 692480, s.n - 5336520) < 0.005, 'EPSG:' + z + ' Rückweg ' + JSON.stringify(s));
  });
  // Gegenprobe über crsToLonLat (dessen Werte stimmen mit PROJ überein, siehe Test zur Karte): jedes Ziel
  // muss denselben Ort ergeben wie der Ausgangspunkt, bei Bessel-Systemen auf 1 m
  [[25832, 713500, 5420500], [25832, 500000, 5400000], [25833, 380000, 5800000]].forEach(function (p) {
    const g0 = app.crsToLonLat(p[0], p[1], p[2]);
    app.IFC_TARGET_CRS.forEach(function (c) {
      const t = app.crsTransformer(p[0], c)(p[1], p[2]);
      const g1 = app.crsToLonLat(c, t.e, t.n);
      const dm = Math.hypot((g1.lon - g0.lon) * 111320 * Math.cos(g0.lat * Math.PI / 180), (g1.lat - g0.lat) * 110540);
      assert.ok(dm < (app.crsTransformIsApprox(p[0], c) ? 1 : 0.02), 'EPSG:' + p[0] + ' -> ' + c + ' weicht ' + dm.toFixed(3) + ' m ab');
    });
  });
  // Österreich
  const at = app.crsTransformer(25833, 31256), at2 = app.crsTransformer(31256, 25833);
  const ap = at(600000, 5340000), as = at2(ap.e, ap.n);
  assert.ok(Math.hypot(as.e - 600000, as.n - 5340000) < 0.005, 'Österreich Rückweg');
  // nicht umrechenbar
  assert.strictEqual(app.crsTransformer(25832, 3857), null);
  assert.strictEqual(app.crsTransformer(25832, 12345), null);
  assert.strictEqual(app.crsTransformer(12345, 25832), null);
  assert.ok(app.crsTransformIsApprox(25832, 31467) && app.crsTransformIsApprox(31467, 25832) && !app.crsTransformIsApprox(25832, 25833));
  app.IFC_TARGET_CRS.forEach(function (c) { assert.ok(app.crsTransformer(25832, c), 'Ziel EPSG:' + c); assert.ok(app.crsLabel(c).indexOf('·') > 0, 'Name für ' + c); });
});

test('buildIfc: anderes Bezugssystem - alle Punkte umgerechnet, absolut, IfcProjectedCRS nennt das Ziel', function () {
  terrainForExportTests();
  const geo = app.collectExportGeometry([], -10, -10, 10, 10);
  const nums = function (ifc) {
    const l = ifc.split('\n').filter(function (x) { return /IFCCARTESIANPOINTLIST3D/.test(x); })[0];
    return l.slice(l.indexOf('LIST3D(') + 7).match(/-?\d+\.?\d*/g).map(Number);
  };
  const same = nums(app.buildIfc(geo, -10, -10, 25832, { coords: 'abs' }));
  const zone = app.buildIfc(geo, -10, -10, 25832, { coords: 'local', targetEpsg: 4647 });   // lokal wird bei anderem Ziel ignoriert
  const moved = nums(zone);
  assert.strictEqual(moved.length, same.length);
  for (let i = 0; i < same.length; i += 3) {
    assert.ok(Math.abs(moved[i] - (same[i] + 32000000)) < 0.002 && Math.abs(moved[i + 1] - same[i + 1]) < 0.002 && moved[i + 2] === same[i + 2], 'Punkt ' + i / 3);
  }
  assert.ok(/IFCMAPCONVERSION\(#\d+,#\d+,0\.,0\.,0\.,1\.,0\.,1\.\)/.test(zone), 'Nullversatz');
  const crs = zone.split('\n').filter(function (l) { return /IFCPROJECTEDCRS/.test(l); })[0];
  assert.ok(crs.indexOf("'EPSG:4647'") > 0 && crs.indexOf("'32N'") > 0, crs);
  assert.throws(function () { app.buildIfc(geo, -10, -10, 25832, { targetEpsg: 3857 }); }, /Umrechnung/);
  const gk = app.buildIfc(geo, -10, -10, 25832, { targetEpsg: 31467 });
  assert.ok(/'EPSG:31467','DHDN \/ GK 3','DHDN'/.test(gk), 'Datum DHDN');
});

test('objectTriangles: Weltkoordinaten über Gruppe und Instanzmatrizen, Linien und Darstellungshilfen bleiben draußen', function () {
  freshScene();
  const g = new THREE.Group();
  g.position.set(10, 5, -3);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 0, 0, 1]), 3));
  geo.setIndex([0, 1, 2]);
  const plain = new THREE.Mesh(geo, { color: new THREE.Color(0xff0000) });
  plain.position.set(1, 0, 0);
  g.add(plain);
  const inst = new THREE.InstancedMesh(geo, { color: new THREE.Color(0xffffff) }, 2);
  inst.setColorAt(0, new THREE.Color(0x00ff00));
  const d = new THREE.Object3D();
  d.position.set(0, 1, 0); d.updateMatrix(); inst.setMatrixAt(0, d.matrix);
  d.position.set(4, 1, 0); d.scale.set(2, 2, 2); d.updateMatrix(); inst.setMatrixAt(1, d.matrix);
  g.add(inst);
  const help = new THREE.Mesh(geo, {}); help.userData.kind = 'sweptFill'; g.add(help);
  const hidden = new THREE.Mesh(geo, {}); hidden.visible = false; g.add(hidden);
  g.add(new THREE.Line(geo, {}));
  const tris = app.objectTriangles(g);
  assert.strictEqual(tris.length, 3, 'Mesh + zwei Instanzen, sonst nichts: ' + tris.length);
  assert.deepStrictEqual(tris[0].a, [11, 5, -3], 'Gruppen- und Meshposition');
  assert.deepStrictEqual(tris[1].a, [10, 6, -3], 'Instanz 1');
  assert.deepStrictEqual(tris[1].c, [10, 6, -2]);
  assert.deepStrictEqual(tris[2].b, [16, 6, -3], 'Instanz 2 mit Maßstab 2: x = 10 + 4 + 2');
  assert.deepStrictEqual(tris[0].col, [1, 0, 0], 'Materialfarbe');
  assert.deepStrictEqual(tris[1].col, [0, 1, 0], 'Instanzfarbe mal weißes Material');
  assert.deepStrictEqual(tris[2].col, [1, 1, 1], 'Instanz ohne eigene Farbe: Material');
});

test('buildIfc: Farben - je Farbe ein Oberflächenstil, Flächen eines Bauteils mit verschiedenen Farben als getrennte Teile', function () {
  terrainForExportTests();
  const red = [0.9, 0.1, 0.1], blue = [0.1, 0.1, 0.9];
  const T = function (x, col) { return { a: [x, 1, 0], b: [x + 1, 1, 0], c: [x, 1, 1], col: col }; };
  const geo = { terrain: app.collectExportGeometry([], -10, -10, 10, 10).terrain, buildings: [],
                objects: [{ name: 'Zweifarbig', type: 'tower', triangles: [T(0, red), T(2, blue), T(4, red)] }, { name: 'Ohne', type: 'road', triangles: [T(6)] }] };
  const ifc = app.buildIfc(geo, -10, -10, 25832);
  const lines = ifc.split('\n');
  const count = function (re) { return lines.filter(function (l) { return re.test(l); }).length; };
  assert.strictEqual(count(/^#\d+=IFCCOLOURRGB\(/), 4, 'Gelände, Rot, Blau, Standardgrau');
  assert.strictEqual(count(/^#\d+=IFCSURFACESTYLE\(/), 4);
  assert.strictEqual(count(/^#\d+=IFCSURFACESTYLERENDERING\(/), 4);
  assert.strictEqual(count(/^#\d+=IFCSTYLEDITEM\(/), 4, 'eines je Fläche: Gelände, Rot, Blau, Standard');
  assert.ok(lines.some(function (l) { return /IFCCOLOURRGB\(\$,0\.9,0\.1,0\.1\)/.test(l); }), 'Rot');
  assert.strictEqual(count(/^#\d+=IFCTRIANGULATEDFACESET\(/), 4);
  assert.strictEqual(checkStepReferencesResolve(ifc).missing.length, 0);
  // Attributanzahl: Rendering 9, Stil 3, Styled Item 3, Farbe 4
  const attrs = function (re) { return stepArgs(lines.filter(function (x) { return re.test(x); })[0]).length; };
  assert.strictEqual(attrs(/IFCSURFACESTYLERENDERING/), 9);
  assert.strictEqual(attrs(/=IFCSURFACESTYLE\(/), 3);
  assert.strictEqual(attrs(/IFCSTYLEDITEM/), 3);
  assert.strictEqual(attrs(/IFCCOLOURRGB/), 4);
});

test('IFC-Export mit Bausteinen: Straße und Baugrube kommen als eigene Bauteile, nur wenn sie das Rechteck berühren', function () {
  terrainForExportTests();
  const road = app.addObject('road', 0, 0, (function () { const p = app.defaultRoadParams(); p.points = [{ x: -30, z: 0 }, { x: 30, z: 0 }]; p.width = 6; return p; })());
  const pit = app.addObject('pit', 0, 0, (function () { const p = app.defaultPitParams(); p.points = [{ x: -10, z: 20 }, { x: 10, z: 20 }, { x: 10, z: 40 }, { x: -10, z: 40 }]; return p; })());
  const far = app.addObject('road', 0, 0, (function () { const p = app.defaultRoadParams(); p.points = [{ x: 80, z: 80 }, { x: 90, z: 80 }]; p.width = 6; return p; })());
  const objs = app.collectExportObjects(-50, -10, 50, 50);
  const names = objs.map(function (o) { return o.name; });
  assert.deepStrictEqual(names, ['Baustraße ' + road.id, 'Baugrube ' + pit.id], 'die ferne Straße fehlt: ' + names.join(', '));
  objs.forEach(function (o) { assert.ok(o.triangles.length > 0, o.name + ' hat Dreiecke'); });
  const geo = app.collectExportGeometry([], -50, -10, 50, 50, true);
  assert.strictEqual(geo.objects.length, 2);
  const ifc = app.buildIfc(geo, -50, -10, 25832);
  assert.strictEqual((ifc.match(/IFCBUILDINGELEMENTPROXY\(/g) || []).length, 2);
  assert.ok(ifc.indexOf("'Baustra\\X2\\00DF\\X0\\e " + road.id + "'") > 0, 'Name mit ß als \\X2\\-Escape');
  assert.strictEqual(checkStepReferencesResolve(ifc).missing.length, 0, 'alle Verweise lösen auf');
  // ohne Bausteine und ohne Gelände nichts mehr zu schreiben
  assert.strictEqual(app.collectExportGeometry([], -50, -10, 50, 50, false).objects.length, 0);
  assert.ok(far);
});

/* ---------- Gelände: Kacheln mit Detailstufe nach Zoom ---------- */

function lodTerrain(cells) {
  freshScene();
  const n = (cells || 200) + 1, h = [];                       // 200 x 200 Zellen -> 4 x 4 Kacheln (64, 64, 64, 8)
  for (let iz = 0; iz < n; iz++) for (let ix = 0; ix < n; ix++) h.push((Math.sin(ix / 9) * 3 + Math.cos(iz / 7) * 2 + ix * 0.05) * 100 + 1000);
  const t = app.terrainFromEmbedded({
    n: n, heights: h, scale: 100, zmin: 500, zmax: 520, width: 2000, depth: 2000,
    originE: 692000, originN: 5336000, epsg: 25832
  });
  app.buildTerrain(t);
  return t;
}

function levels() { return app.getTerrainChunks().map(function (c) { return c.level; }); }

test('Gelände-LOD: Kacheln decken das Raster lückenlos ab (64er-Kacheln, Rest in der letzten)', function () {
  lodTerrain();
  const ch = app.getTerrainChunks();
  assert.strictEqual(ch.length, 16);
  assert.strictEqual(ch.filter(function (c) { return c.z0 === 0; }).reduce(function (a, c) { return a + c.cx; }, 0), 200);
  assert.strictEqual(ch.filter(function (c) { return c.x0 === 0; }).reduce(function (a, c) { return a + c.cz; }, 0), 200);
});

test('Gelände-LOD: nah volle Auflösung, weit weg gröber', function () {
  lodTerrain();
  const cam = app.getCamera();
  cam.position.set(0, 20, 0);
  app.updateTerrainLod(true);
  const near = levels();
  cam.position.set(0, 4000, 0);
  app.updateTerrainLod(true);
  const far = levels();
  assert.ok(near.some(function (l) { return l === 0; }), 'in Bodennähe muss es Kacheln mit voller Auflösung geben');
  assert.ok(far.every(function (l, i) { return l >= near[i]; }), 'weiter weg darf nie feiner werden');
  assert.ok(Math.max.apply(null, far) > 0, 'weit weg muss gröber werden: ' + far);
});

test('Gelände-LOD: nahe Kacheln sind feiner als ferne (Abstand zur Kamera)', function () {
  lodTerrain(600);                                    // 3,3 m Zellen: die ferne Ecke wird merklich gröber
  const cam = app.getCamera();
  cam.position.set(-900, 60, -900);                  // über der Nordwest-Ecke
  app.updateTerrainLod(true);
  const ch = app.getTerrainChunks();
  const first = ch[0], last = ch[ch.length - 1];
  assert.ok(first.level < last.level, 'NW-Kachel ' + first.level + ' sollte feiner sein als SO-Kachel ' + last.level);
});

test('Gelände-LOD: Hysterese - kleine Kamerabewegungen lassen die Stufen unverändert (kein Flackern)', function () {
  lodTerrain();
  const cam = app.getCamera();
  cam.position.set(300, 500, 300);
  app.updateTerrainLod(true);
  const before = levels();
  cam.position.set(300.8, 500.4, 300.6);
  app.updateTerrainLod(false);
  assert.deepStrictEqual(levels(), before);
});

test('Gelände-LOD: Höhenabfragen hängen nicht von der Stufe ab, die Eckpunkte liegen auf dem Datenraster', function () {
  const t = lodTerrain();
  const cam = app.getCamera();
  const h0 = app.getHeightAt(123.4, -456.7);
  cam.position.set(0, 6000, 0);
  app.updateTerrainLod(true);
  assert.strictEqual(app.getHeightAt(123.4, -456.7), h0);
  const c = app.getTerrainChunks()[5];
  const g = c.mesh.geometry, pos = g.attributes.position.array;
  const seg = t.w / (t.nx - 1);
  for (let i = 0; i < 20; i++) {                               // erste Eckpunkte der Kachel
    const gx = Math.round((pos[i * 3] + t.w / 2) / seg), gz = Math.round((pos[i * 3 + 2] + t.d / 2) / seg);
    if (i >= (g.attributes.position.array.length / 3) - 1) break;
    assert.ok(Math.abs(pos[i * 3 + 1] - t.rel[gz * t.nx + gx]) < 1e-4 || pos[i * 3 + 1] < t.rel[gz * t.nx + gx], 'Eckpunkt weicht vom Datenraster ab');
  }
});

test('Gelände-LOD: jede Stufe liefert gültige Indizes, keine NaN, Gelände zeigt nach oben', function () {
  lodTerrain();
  const cam = app.getCamera();
  [20, 300, 1500, 8000].forEach(function (y) {
    cam.position.set(0, y, 0);
    app.updateTerrainLod(true);
    app.getTerrainChunks().forEach(function (c) {
      const g = c.mesh.geometry, pos = g.attributes.position.array, nv = pos.length / 3, idx = g.indices;
      for (let i = 0; i < pos.length; i++) assert.ok(isFinite(pos[i]), 'NaN in Kachel');
      idx.forEach(function (k) { assert.ok(k >= 0 && k < nv, 'Index außerhalb: ' + k + ' von ' + nv); });
      // Gitterdreiecke (vor den Schürzen) zeigen nach oben
      for (let k = 0; k + 2 < idx.length; k += 3) {
        const a = idx[k] * 3, b = idx[k + 1] * 3, d = idx[k + 2] * 3;
        const ny = (pos[b + 2] - pos[a + 2]) * (pos[d] - pos[a]) - (pos[b] - pos[a]) * (pos[d + 2] - pos[a + 2]);
        if (Math.abs(pos[a + 1] - pos[b + 1]) < 1e5 && ny < -1e-6 && Math.abs(pos[a] - pos[b]) + Math.abs(pos[a + 2] - pos[b + 2]) > 0) {
          // Schürzen stehen senkrecht (ny ~ 0); alles mit deutlich negativem ny wäre ein nach unten gewendetes Gelände
          assert.ok(false, 'Dreieck zeigt nach unten (' + ny + ') bei Kamerahöhe ' + y);
        }
      }
    });
  });
});

test('Gelände-LOD: Randschürzen liegen unter der Oberfläche (verdecken Spalten zwischen Stufen)', function () {
  lodTerrain();
  app.getCamera().position.set(0, 20, 0);
  app.updateTerrainLod(true);
  const g = app.getTerrainChunks()[0].mesh.geometry, pos = g.attributes.position.array;
  const nSurface = (65) * (65);
  let lowered = 0;
  for (let i = nSurface; i < pos.length / 3; i++) {
    const hSurf = pos[i * 3 + 1];
    assert.ok(hSurf < 25, 'Schürze müsste abgesenkt sein');
    lowered++;
  }
  assert.strictEqual(lowered, 4 * 65);
});

test('Gelände-LOD: buildTerrain räumt die alten Kachelgeometrien auf', function () {
  lodTerrain();
  const old = app.getTerrainChunks().map(function (c) { return c.mesh.geometry; });
  lodTerrain();
  assert.ok(old.every(function (g) { return g.disposed === true; }));
});

/* ---------- Baustraße: Längsneigung, Böschung 1:1, Auftrag/Abtrag ---------- */

function roadTerrain(ramp) {
  // 200 x 200 m, 21 x 21 Punkte; ramp = Anstieg in m je m in +x (0 = eben)
  freshScene();
  const n = 21, h = [];
  for (let iz = 0; iz < n; iz++) for (let ix = 0; ix < n; ix++) h.push(ix * 10 * ramp * 100 + 1000);
  const t = app.terrainFromEmbedded({
    n: n, heights: h, scale: 100, zmin: 500, zmax: 520, width: 200, depth: 200,
    originE: 692000, originN: 5336000, epsg: 25832
  });
  app.buildTerrain(t);
}

function roadAlongX(slope) {
  const p = app.defaultRoadParams();
  p.points = [{ x: -50, z: 0 }, { x: 50, z: 0 }];
  p.width = 6;
  if (slope !== undefined) p.slope = slope;
  return p;
}

test('autoRoadSlope: Straße entlang einer 10-%-Rampe bekommt 10 % (Anfangs- und Endhöhe auf dem Gelände)', function () {
  roadTerrain(0.1);
  assert.ok(Math.abs(app.autoRoadSlope(roadAlongX()) - 10) < 0.2, String(app.autoRoadSlope(roadAlongX())));
});

test('autoRoadSlope: eben = 0, gegen die Rampe = negativ, begrenzt auf ±ROAD_SLOPE_MAX', function () {
  roadTerrain(0);
  assert.strictEqual(app.autoRoadSlope(roadAlongX()), 0);
  roadTerrain(0.1);
  const p = roadAlongX();
  p.points.reverse();
  assert.ok(app.autoRoadSlope(p) < -9.5);
  roadTerrain(1);                                    // 100 %
  assert.strictEqual(app.autoRoadSlope(roadAlongX()), app.ROAD_SLOPE_MAX);
});

test('addObject(road): die Neigung wird automatisch eingetragen, nicht dem Zufall überlassen', function () {
  roadTerrain(0.1);
  const obj = app.addObject('road', 0, 0, roadAlongX());
  assert.ok(Math.abs(obj.params.slope - 10) < 0.2);
  assert.ok(Math.abs(obj.group.userData.slope - obj.params.slope) < 1e-9);
});

test('Baustraße folgt der Rampe mit passender Neigung: kein Auftrag, kein Abtrag', function () {
  roadTerrain(0.1);
  const rd = app.computeRoad(Object.assign(roadAlongX(), { slope: app.autoRoadSlope(roadAlongX()) }));
  assert.ok(rd.earthworks.fill < 5 && rd.earthworks.cut < 5,
    'Auftrag ' + rd.earthworks.fill + ', Abtrag ' + rd.earthworks.cut);
});

test('Baustraße: Fläche = Länge × Breite', function () {
  roadTerrain(0);
  const rd = app.computeRoad(roadAlongX(0));
  assert.ok(Math.abs(rd.length - 100) < 1e-6);
  assert.ok(Math.abs(rd.area - 600) < 1e-6);
  assert.ok(Math.abs(app.roadInfo(roadAlongX(0)).area - 600) < 1e-6);
});

test('Auftrag: +5 % auf ebenem Gelände ergibt genau das erwartete Volumen mit Böschung 1:1', function () {
  roadTerrain(0);
  const rd = app.computeRoad(roadAlongX(5));
  // Höhe über Gelände H(s) = 0,05 s; Querschnitt = Breite*H + 2 * H²/2 (zwei 1:1-Dreiecke)
  const L = 100, w = 6;
  const expected = w * 0.05 * L * L / 2 + 0.0025 * L * L * L / 3;
  assert.ok(Math.abs(rd.earthworks.fill - expected) / expected < 0.01,
    'Auftrag ' + rd.earthworks.fill.toFixed(1) + ' statt ' + expected.toFixed(1));
  assert.ok(rd.earthworks.cut < 1e-6, 'kein Abtrag erwartet: ' + rd.earthworks.cut);
});

test('Abtrag: -5 % auf ebenem Gelände spiegelt den Auftrag (gleiche Menge, anderes Material)', function () {
  roadTerrain(0);
  const up = app.computeRoad(roadAlongX(5)), down = app.computeRoad(roadAlongX(-5));
  assert.ok(Math.abs(down.earthworks.cut - up.earthworks.fill) / up.earthworks.fill < 0.01);
  assert.ok(down.earthworks.fill < 1e-6);
});

test('Böschung 1:1: die Böschungsbreite am Streckenende entspricht der Höhe über dem Gelände', function () {
  roadTerrain(0);
  const rd = app.computeRoad(roadAlongX(5));
  const H = 0.05 * 100;
  assert.ok(Math.abs(rd.earthworks.maxReach - H) < 0.3, 'Reichweite ' + rd.earthworks.maxReach + ' statt ' + H);
  assert.strictEqual(rd.earthworks.unreached, 0);
});

test('Böschung wählbar: 1:1, 1:1.5 und 1:2 ergeben das nachgerechnete Volumen (Querschnitt = Breite*H + n*H²)', function () {
  roadTerrain(0);
  assert.deepStrictEqual(app.EMBANKMENT_CHOICES, [1, 1.5, 2]);
  const L = 100, w = 6;
  [1, 1.5, 2].forEach(function (n) {
    const p = roadAlongX(5); p.embank = n;
    const rd = app.computeRoad(p);
    const expected = w * 0.05 * L * L / 2 + n * 0.0025 * L * L * L / 3;
    assert.ok(Math.abs(rd.earthworks.fill - expected) / expected < 0.01,
      '1:' + n + ': Auftrag ' + rd.earthworks.fill.toFixed(1) + ' statt ' + expected.toFixed(1));
    assert.ok(Math.abs(rd.earthworks.maxReach - n * 5) < 0.4, '1:' + n + ': Reichweite ' + rd.earthworks.maxReach);
    assert.strictEqual(rd.earthworks.embank, n);
  });
});

test('Böschung: flachere Neigung braucht mehr Material und reicht weiter (Auftrag und Abtrag)', function () {
  roadTerrain(0);
  [5, -5].forEach(function (slope) {
    const vol = [1, 1.5, 2].map(function (n) {
      const p = roadAlongX(slope); p.embank = n;
      const ew = app.computeRoad(p).earthworks;
      return { v: slope > 0 ? ew.fill : ew.cut, reach: ew.maxReach };
    });
    assert.ok(vol[0].v < vol[1].v && vol[1].v < vol[2].v, 'Menge nicht monoton bei ' + slope + ' %: ' + JSON.stringify(vol));
    assert.ok(vol[0].reach < vol[1].reach && vol[1].reach < vol[2].reach);
  });
});

test('Böschung: ohne oder mit ungültigem Wert gilt 1:1 (alte Straßen, kaputte Eingaben)', function () {
  roadTerrain(0);
  assert.strictEqual(app.defaultRoadParams().embank, 1);
  const ref = app.computeRoad(roadAlongX(5)).earthworks.fill;
  [undefined, null, 0, -2, 'x', NaN].forEach(function (bad) {
    const p = roadAlongX(5); p.embank = bad;
    assert.strictEqual(app.computeRoad(p).earthworks.fill, ref, String(bad));
  });
});

test('Straße genau auf dem Gelände: keine Böschung, Mengen null', function () {
  roadTerrain(0);
  const g = app.buildRoad(roadAlongX(0));
  assert.ok(g.userData.earthworks.fill < 1e-9 && g.userData.earthworks.cut < 1e-9);
  assert.strictEqual(g.userData.earthworks.maxReach, 0);
});

test('Neigungsregler: stärkere Neigung -> mehr Auftrag (monoton)', function () {
  roadTerrain(0);
  const a = app.computeRoad(roadAlongX(2)).earthworks.fill;
  const b = app.computeRoad(roadAlongX(4)).earthworks.fill;
  const c = app.computeRoad(roadAlongX(8)).earthworks.fill;
  assert.ok(a < b && b < c);
});

test('Straße am Hang quer zur Fahrtrichtung: Auftrag auf der Talseite, Abtrag auf der Bergseite', function () {
  // Gelände steigt nach +x; Straße läuft in z-Richtung auf Höhe des Hangs, eben
  roadTerrain(0.1);
  const p = app.defaultRoadParams();
  p.points = [{ x: 0, z: -50 }, { x: 0, z: 50 }];
  p.width = 6;
  p.slope = 0;
  const rd = app.computeRoad(p);
  assert.ok(rd.earthworks.fill > 10, 'Auftrag fehlt: ' + rd.earthworks.fill);
  assert.ok(rd.earthworks.cut > 10, 'Abtrag fehlt: ' + rd.earthworks.cut);
});

test('Straße verschieben oder Stützpunkt ändern: Neigung wird neu aus dem Gelände abgeleitet', function () {
  roadTerrain(0.1);
  const obj = app.addObject('road', 0, 0, roadAlongX());
  obj.params.slope = 0;
  app.moveRoadNode(obj, 1, 0, 0);          // Endpunkt 50 m zurück -> kürzer, aber auch bergauf
  assert.ok(obj.params.slope > 8, 'Neigung nicht neu eingepasst: ' + obj.params.slope);
});

function overlayKinds(g) {
  return g.children.map(function (c) { return c.userData && c.userData.kind; }).filter(function (k) { return k && k !== 'roadAxis'; }).sort();
}

test('Abtrag: Böschung, eingegrabene Fahrbahn und Oberkante werden über dem Gelände sichtbar gemacht', function () {
  roadTerrain(0);
  const g = app.buildRoad(roadAlongX(-5));                  // sinkt unter das Gelände
  assert.deepStrictEqual(overlayKinds(g), ['cutCrest', 'cutOverlay', 'roadOverlay']);
});

test('Auftrag und ebene Straße brauchen keine Überlagerung (liegen über dem Gelände)', function () {
  roadTerrain(0);
  assert.deepStrictEqual(overlayKinds(app.buildRoad(roadAlongX(5))), []);
  assert.deepStrictEqual(overlayKinds(app.buildRoad(roadAlongX(0))), []);
});

test('measureScreenPos: Kameramatrizen werden VOR dem Projizieren aktualisiert (sonst hinkt die Beschriftung ein Bild hinterher)', function () {
  freshScene();
  app.setMeasureMarker(1, 2, 3);
  const cam = app.getCamera();
  const order = [];
  cam.updateMatrixWorld = function () { order.push('matrix'); };
  const origProject = THREE.Vector3.prototype.project;
  THREE.Vector3.prototype.project = function () { order.push('project'); return this; };
  try { app.measureScreenPos(); } finally { THREE.Vector3.prototype.project = origProject; }
  assert.deepStrictEqual(order, ['matrix', 'project']);
});

/* ---------- Kamera bleibt stehen, wo der Nutzer sie hingedreht hat ---------- */

function settle(n) { for (let i = 0; i < (n || 200); i++) app.updateControls(); }
function viewState() {
  const c = app.getCamera().position, t = app.getControls().target;
  return [c.x, c.y, c.z, t.x, t.y, t.z].map(function (v) { return +v.toFixed(6); });
}
function viewDir() {
  const c = app.getCamera().position, t = app.getControls().target;
  const dx = c.x - t.x, dy = c.y - t.y, dz = c.z - t.z, l = Math.sqrt(dx * dx + dy * dy + dz * dz);
  return [dx / l, dy / l, dz / l];
}

test('Verschieben: Kamera und Drehzentrum bleiben stehen (kein Anfahren, keine Drehung der Ansicht)', function () {
  roadTerrain(0);
  const obj = app.addObject('container', 10, 10, app.defaultContainerParams());
  app.selectObject(obj.id);
  settle();
  const cam = app.getCamera();
  cam.position.set(180, 90, 220);
  app.getControls().target.set(10, 5, 10);
  const before = viewState();
  app.moveObject(obj, -60, 40);
  settle();
  assert.deepStrictEqual(viewState(), before);
});

test('Straße verschieben und Stützpunkt versetzen: Ansicht bleibt, auch wenn der Editor danach neu aufgebaut wird', function () {
  roadTerrain(0);
  const obj = app.addObject('road', 0, 0, roadAlongX(0));
  app.selectObject(obj.id);
  settle();
  app.getCamera().position.set(-150, 80, 160);
  app.getControls().target.set(0, 3, 0);
  const before = viewState();
  app.moveRoadNode(obj, 1, 60, 30);
  app.selectObject(obj.id);                 // so ruft showObjectEditor() auf
  app.moveObject(obj, 5, 5);
  app.selectObject(obj.id);
  settle();
  assert.deepStrictEqual(viewState(), before);
});

test('Neue Auswahl fährt weiterhin an, dieselbe Auswahl erneut nicht', function () {
  roadTerrain(0);
  const a = app.addObject('container', 0, 0, app.defaultContainerParams());
  const b = app.addObject('container', 80, 80, app.defaultContainerParams());
  app.selectObject(a.id); settle();
  const atA = viewState();
  app.selectObject(b.id); settle();
  assert.notDeepStrictEqual(viewState(), atA, 'anderes Objekt muss angefahren werden');
  const atB = viewState();
  app.selectObject(b.id); settle();
  assert.deepStrictEqual(viewState(), atB);
});

test('frameObjects mitten in einer Kamerafahrt: Blickrichtung bleibt die des Ziels, nicht die eines Zwischenstands', function () {
  roadTerrain(0);
  const pa = roadAlongX(0); pa.points = [{ x: 300, z: 300 }, { x: 400, z: 300 }];   // weit vom Zentrum entfernt
  const a = app.addObject('road', 0, 0, pa);
  const p2 = roadAlongX(0); p2.points = [{ x: -250, z: -200 }, { x: -200, z: -260 }];
  const b = app.addObject('road', 0, 0, p2);
  app.getCamera().position.set(300, 200, 100);
  app.getControls().target.set(0, 0, 0);
  const dir0 = viewDir();
  app.frameObjects([a]);
  settle(3);                                 // Fahrt läuft noch
  app.frameObjects([b]);
  settle(400);
  const d = viewDir();
  assert.ok(Math.abs(d[0] - dir0[0]) < 1e-3 && Math.abs(d[2] - dir0[2]) < 1e-3, 'Blickrichtung hat sich gedreht: ' + dir0 + ' -> ' + d);
});

/* ---------- Baugrube ---------- */

function square(x0, z0, w, d) { return [{ x: x0, z: z0 }, { x: x0 + w, z: z0 }, { x: x0 + w, z: z0 + d }, { x: x0, z: z0 + d }]; }
function lShape() { return [{ x: 0, z: 0 }, { x: 20, z: 0 }, { x: 20, z: 10 }, { x: 10, z: 10 }, { x: 10, z: 20 }, { x: 0, z: 20 }]; }
function triArea(pts, t) {
  const a = pts[t[0]], b = pts[t[1]], c = pts[t[2]];
  return Math.abs((b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x)) / 2;
}
function pitParams(points, depth) { const p = app.defaultPitParams(); p.points = points; if (depth !== undefined) p.depth = depth; return p; }

test('Polygon: Fläche, Punkt-im-Polygon (auch konkav)', function () {
  assert.strictEqual(app.polygonArea(square(0, 0, 20, 20)), 400);
  assert.strictEqual(app.polygonArea(lShape()), 300);
  assert.strictEqual(app.polygonArea(square(0, 0, 20, 20).reverse()), 400, 'Umlaufsinn darf nichts ändern');
  const L = lShape();
  assert.ok(app.pointInPolygon(L, 5, 15));
  assert.ok(app.pointInPolygon(L, 15, 5));
  assert.ok(!app.pointInPolygon(L, 15, 15), 'Einbuchtung der L-Form liegt außerhalb');
  assert.ok(!app.pointInPolygon(L, -1, 5));
});

test('triangulatePolygon: Quadrat 2, L-Form 4 Dreiecke, Flächen summieren sich, alle zeigen nach oben', function () {
  [[square(0, 0, 20, 20), 2], [lShape(), 4], [lShape().reverse(), 4]].forEach(function (c) {
    const pts = c[0], tris = app.triangulatePolygon(pts);
    assert.strictEqual(tris.length, c[1]);
    assert.ok(Math.abs(tris.reduce(function (a, t) { return a + triArea(pts, t); }, 0) - app.polygonArea(pts)) < 1e-9, 'Flächensumme');
    tris.forEach(function (t) {
      const a = pts[t[0]], b = pts[t[1]], d = pts[t[2]];
      assert.ok((b.x - a.x) * (d.z - a.z) - (b.z - a.z) * (d.x - a.x) <= 0, 'Dreieck zeigt nach unten');
    });
  });
  assert.deepStrictEqual(app.triangulatePolygon(square(0, 0, 1, 1).slice(0, 2)), []);
});

test('triangulatePolygon: sich selbst schneidendes Polygon liefert trotzdem Dreiecke (Notlösung Fächer)', function () {
  const bow = [{ x: 0, z: 0 }, { x: 10, z: 10 }, { x: 10, z: 0 }, { x: 0, z: 10 }];
  assert.ok(app.triangulatePolygon(bow).length >= 2);
});

test('Baugrube: Standardtiefe -5 m; ebene Grube 20 x 20 m ergibt genau 2000 m³ Aushub, keine Aufschüttung', function () {
  roadTerrain(0);
  assert.strictEqual(app.defaultPitParams().depth, -5);
  const info = app.computePit(pitParams(square(-10, -10, 20, 20)));
  assert.ok(Math.abs(info.cut - 2000) < 1, 'Aushub ' + info.cut);
  assert.ok(info.fill < 1e-6);
  assert.strictEqual(info.area, 400);
  assert.ok(Math.abs(info.bottom - (info.ref - 5)) < 1e-9);
});

test('Baugrube: Sohle über dem Gelände = Aufschüttung (+2 m: 800 m³), auf Geländehöhe nichts', function () {
  roadTerrain(0);
  const up = app.computePit(pitParams(square(-10, -10, 20, 20), 2));
  assert.ok(Math.abs(up.fill - 800) < 1 && up.cut < 1e-6, up.fill + ' / ' + up.cut);
  const zero = app.computePit(pitParams(square(-10, -10, 20, 20), 0));
  assert.ok(zero.cut < 1e-6 && zero.fill < 1e-6);
});

test('Baugrube am Hang: Aushub und Aufschüttung zugleich; Aushub minus Aufschüttung = -Tiefe * Fläche', function () {
  roadTerrain(0.1);                                   // 10 % Gefälle in x
  const pts = square(-20, -20, 40, 40);
  // Gelände schwankt um +-2 m um den Mittelwert; mit -1 m liegt ein Streifen darunter (Aufschüttung)
  const info = app.computePit(pitParams(pts, -1));
  assert.ok(info.cut > 100 && info.fill > 100, 'beides erwartet: ' + info.cut + ' / ' + info.fill);
  const net = info.cut - info.fill, expected = 1 * 1600;
  assert.ok(Math.abs(net - expected) / expected < 0.01, 'Netto ' + net + ' statt ' + expected);
});

test('Baugrube: absolute Höhe der Unterkante = zmin + mittleres Gelände + Tiefe, Bezugshöhe unabhängig von der Tiefe', function () {
  roadTerrain(0);
  const a = app.computePit(pitParams(square(-10, -10, 20, 20), -5)), b = app.computePit(pitParams(square(-10, -10, 20, 20), -8));
  assert.strictEqual(a.refAbs, b.refAbs);
  assert.ok(Math.abs(a.bottomAbs - (a.refAbs - 5)) < 1e-9 && Math.abs(b.bottomAbs - (a.refAbs - 8)) < 1e-9);
  assert.ok(Math.abs(a.refAbs - (500 + 10)) < 1e-6, 'zmin 500 + 10 m: ' + a.refAbs);
});

test('buildPit: Sohle auf Unterkantenhöhe, Wände, Ober- und Unterkante; Polygone unter 3 Punkten bleiben leer', function () {
  roadTerrain(0);
  const g = app.buildPit(pitParams(square(-10, -10, 20, 20)));
  const kinds = g.children.map(function (c) { return c.userData.kind; }).sort();
  assert.deepStrictEqual(kinds, ['pitBottomLine', 'pitFloor', 'pitRim', 'pitWalls']);
  const floor = g.children.filter(function (c) { return c.userData.kind === 'pitFloor'; })[0];
  const pos = floor.geometry.attributes.position.array;
  for (let i = 1; i < pos.length; i += 3) assert.ok(Math.abs(pos[i] - g.userData.pit.bottom) < 1e-6, 'Sohle nicht eben');
  assert.strictEqual(floor.geometry.indices.length, 6, 'Quadrat = 2 Dreiecke');
  assert.ok(g.userData.bbox.w === 20 && g.userData.bbox.d === 20);
  assert.strictEqual(app.buildPit(pitParams([{ x: 0, z: 0 }, { x: 5, z: 0 }])).children.length, 0);
});

test('buildPit: Wände reichen von der Geländeoberfläche bis zur Sohle (am Hang unterschiedlich hoch)', function () {
  roadTerrain(0.1);
  const g = app.buildPit(pitParams(square(-20, -20, 40, 40), -3));
  const walls = g.children.filter(function (c) { return c.userData.kind === 'pitWalls'; })[0];
  const pos = walls.geometry.attributes.position.array, bottom = g.userData.pit.bottom;
  let minTop = Infinity, maxTop = -Infinity;
  for (let i = 0; i < pos.length; i += 6) {
    assert.ok(Math.abs(pos[i + 4] - bottom) < 1e-6, 'unterer Wandpunkt liegt nicht auf der Sohle');
    minTop = Math.min(minTop, pos[i + 1]); maxTop = Math.max(maxTop, pos[i + 1]);
  }
  assert.ok(maxTop - minTop > 3, 'am Hang müssen die Oberkanten unterschiedlich hoch liegen');
});

test('Loch im Gelände: Baugrube trägt ihr Polygon in die Shader-Uniforms ein, Entfernen und Verschieben aktualisieren sie', function () {
  roadTerrain(0);
  const u = app.getPitUniforms();
  assert.strictEqual(u.uPitCount.value, 0);
  const obj = app.addObject('pit', 0, 0, pitParams(square(-10, -10, 20, 20)));
  assert.strictEqual(u.uPitCount.value, 1);
  assert.strictEqual(u.uPitN.value[0], 4);
  assert.deepStrictEqual(Array.from(u.uPitEdges.value.slice(0, 4)), [-10, -10, 10, -10], 'erste Kante (ax, az, bx, bz)');
  assert.ok(app.pitHoleContains(0, 0) && !app.pitHoleContains(30, 0));
  app.moveObject(obj, 40, 0);
  assert.ok(app.pitHoleContains(40, 0) && !app.pitHoleContains(0, 0), 'Loch muss mit der Grube wandern');
  app.removeObject(obj.id);
  assert.strictEqual(u.uPitCount.value, 0);
  assert.ok(!app.pitHoleContains(40, 0));
  assert.ok(Array.from(u.uPitEdges.value).every(function (v) { return v === 0; }), 'Kanten müssen zurückgesetzt sein');
});

test('Loch im Gelände: höchstens 32 Ecken je Grube und 6 Gruben gleichzeitig', function () {
  roadTerrain(0);
  const many = [];
  for (let i = 0; i < 40; i++) many.push({ x: 20 * Math.cos(i / 40 * 2 * Math.PI), z: 20 * Math.sin(i / 40 * 2 * Math.PI) });
  app.addObject('pit', 0, 0, pitParams(many));
  assert.strictEqual(app.getPitUniforms().uPitN.value[0], app.PIT_MAX_POINTS);
  for (let k = 0; k < 8; k++) app.addObject('pit', 0, 0, pitParams(square(-90 + k * 20, 60, 10, 10)));
  assert.strictEqual(app.getPitUniforms().uPitCount.value, app.PIT_MAX_HOLES);
});

test('Loch im Gelände: Shader verwirft Fragmente im Polygon (Uniforms, Schleife, discard eingespritzt)', function () {
  const sh = {
    uniforms: {},
    vertexShader: '#include <common>\nvoid main() {\n#include <begin_vertex>\n}',
    fragmentShader: '#include <common>\nvoid main() {\n#include <clipping_planes_fragment>\n}'
  };
  app.pitHoleShader(sh);
  assert.ok(sh.uniforms.uPitCount && sh.uniforms.uPitN && sh.uniforms.uPitEdges);
  assert.ok(sh.vertexShader.indexOf('varying vec2 vPitXZ') >= 0 && sh.vertexShader.indexOf('vPitXZ = position.xz') >= 0);
  assert.ok(sh.fragmentShader.indexOf('uniform vec4 uPitEdges[' + (app.PIT_MAX_HOLES * app.PIT_MAX_POINTS) + ']') >= 0);
  assert.ok(sh.fragmentShader.indexOf('if (pitInside()) discard;') > sh.fragmentShader.indexOf('#include <clipping_planes_fragment>'));
});

test('Klicks im Loch: weggeschnittene Geländestücke werden übersprungen, die Sohle wird getroffen', function () {
  roadTerrain(0);
  app.addObject('pit', 0, 0, pitParams(square(-10, -10, 20, 20)));
  const terrainInside = { point: { x: 0, y: 10, z: 0 }, object: { userData: { isTerrain: true } } };
  const floor = { point: { x: 0, y: 5, z: 0 }, object: { userData: { kind: 'pitFloor' } } };
  const terrainOutside = { point: { x: 50, y: 10, z: 0 }, object: { userData: { isTerrain: true } } };
  assert.strictEqual(app.firstVisibleHit([terrainInside, floor]), floor);
  assert.strictEqual(app.firstVisibleHit([terrainOutside, floor]), terrainOutside);
  assert.strictEqual(app.firstVisibleHit([terrainInside]), null);
  assert.strictEqual(app.firstVisibleHit([]), null);
});

test('Baugrube: Stützpunkte bearbeiten wie bei der Straße (versetzen, mindestens drei bleiben), Gelände-Loch folgt', function () {
  roadTerrain(0);
  const obj = app.addObject('pit', 0, 0, pitParams(square(-10, -10, 20, 20)));
  assert.ok(app.hasNodes(obj));
  assert.ok(app.moveRoadNode(obj, 2, 30, 30));
  assert.ok(app.pitHoleContains(25, 25), 'Loch muss dem versetzten Eckpunkt folgen');
  assert.strictEqual(app.getPitHoles()[0].length, 4);
  assert.ok(app.removeRoadNode(obj, 3), 'von vier auf drei Punkte');
  assert.strictEqual(app.removeRoadNode(obj, 0), false, 'unter drei Punkten bleibt alles');
  assert.strictEqual(obj.params.slope, undefined, 'Baugruben haben keine Längsneigung');
});

/* ---------- Punkt hinzufügen (Baustraße, Baugrube) ---------- */

function openRoad() {
  const p = roadAlongX(0); p.points = [{ x: 0, z: 0 }, { x: 100, z: 0 }, { x: 100, z: 100 }]; return p;
}

test('Punkt hinzufügen (Straße): wird in die nächstgelegene Strecke an der Klickstelle eingefügt', function () {
  roadTerrain(0);
  const obj = app.addObject('road', 0, 0, openRoad());
  assert.strictEqual(app.addRoadNode(obj, 50, 10), 1);
  assert.deepStrictEqual(obj.params.points, [{ x: 0, z: 0 }, { x: 50, z: 10 }, { x: 100, z: 0 }, { x: 100, z: 100 }]);
  assert.strictEqual(app.addRoadNode(obj, 108, 60), 3, 'liegt nahe der letzten Strecke (x = 100), davor eingefügt');
  assert.strictEqual(obj.params.points[3].x, 108);
  assert.strictEqual(obj.params.points.length, 5);
});

test('Punkt hinzufügen (Straße): jenseits von Anfang oder Ende wird vorn oder hinten angehängt', function () {
  roadTerrain(0);
  const a = app.addObject('road', 0, 0, openRoad());
  assert.strictEqual(app.addRoadNode(a, -30, -5), 0);
  assert.strictEqual(a.params.points[0].x, -30);
  const b = app.addObject('road', 0, 0, openRoad());
  assert.strictEqual(app.addRoadNode(b, 100, 140), 3);
  assert.strictEqual(b.params.points[3].z, 140);
  assert.strictEqual(b.params.points.length, 4);
});

test('Punkt hinzufügen (Straße): Geometrie wird neu gebaut, Neigung neu eingepasst, Auswahl der Stützpunkte gelöst', function () {
  roadTerrain(0.1);
  const obj = app.addObject('road', 0, 0, openRoad());
  obj.params.slope = 1;
  const lenBefore = obj.group.userData.length;
  app.addRoadNode(obj, 50, 40);                          // Umweg: Strecke wird länger
  assert.ok(obj.group.userData.length > lenBefore, 'Straße muss neu gebaut sein');
  assert.notStrictEqual(obj.params.slope, 1, 'Neigung wird aus dem Gelände neu abgeleitet');
  assert.strictEqual(app.activeRoadNode(), null);
});

test('Punkt hinzufügen (Baugrube): auch die Schlusskante zählt; Loch im Gelände folgt', function () {
  roadTerrain(0);
  const obj = app.addObject('pit', 0, 0, pitParams(square(0, 0, 20, 20)));
  assert.strictEqual(app.addRoadNode(obj, 2, 10), 4, 'Schlusskante (links, vom letzten zum ersten Punkt): ans Ende');
  assert.strictEqual(obj.params.points.length, 5);
  assert.deepStrictEqual(obj.params.points[4], { x: 2, z: 10 });
  assert.strictEqual(app.getPitUniforms().uPitN.value[0], 5, 'Loch hat jetzt fünf Kanten');
  assert.strictEqual(app.addRoadNode(obj, 10, -4), 1, 'obere Kante: zwischen Punkt 0 und 1');
  assert.strictEqual(obj.params.slope, undefined);
});

test('Punkt hinzufügen (Baugrube): bei 32 Ecken gibt es -1, sonst wächst nichts; Nicht-Punktobjekte ebenso', function () {
  roadTerrain(0);
  const pts = [];
  for (let i = 0; i < app.PIT_MAX_POINTS; i++) pts.push({ x: 20 * Math.cos(i / 32 * 2 * Math.PI), z: 20 * Math.sin(i / 32 * 2 * Math.PI) });
  const obj = app.addObject('pit', 0, 0, pitParams(pts));
  assert.strictEqual(app.addRoadNode(obj, 0, 0), -1);
  assert.strictEqual(obj.params.points.length, app.PIT_MAX_POINTS);
  const c = app.addObject('container', 0, 0, app.defaultContainerParams());
  assert.strictEqual(app.addRoadNode(c, 1, 1), -1);
});

/* ---------- Baugrube: Böschungswinkel ---------- */

function frustum(h, a1, a2) { return h / 3 * (a1 + a2 + Math.sqrt(a1 * a2)); }
function pitAt(points, depth, angle) { const p = pitParams(points, depth); p.angle = angle; return p; }

test('Böschungswinkel: Standard senkrecht (90°), Winkel wird auf 20..90 begrenzt, fehlender Wert gilt als senkrecht', function () {
  roadTerrain(0);
  assert.strictEqual(app.defaultPitParams().angle, 90);
  const sq = square(-10, -10, 20, 20);
  assert.strictEqual(app.computePit(pitAt(sq, -5, 10)).angle, 20, 'unter 20° wird auf 20° gesetzt');
  assert.strictEqual(app.computePit(pitAt(sq, -5, 120)).angle, 90);
  const old = pitParams(sq, -5); delete old.angle;
  assert.strictEqual(app.computePit(old).angle, 90, 'ältere Gruben ohne Winkel bleiben senkrecht');
  assert.ok(Math.abs(app.computePit(pitAt(sq, -5, 90)).cut - 2000) < 1);
});

test('Böschungswinkel: Oberkante bleibt, Sohle wird kleiner - 45° bei 5 m Tiefe: Sohle 10 x 10, Aushub = Pyramidenstumpf', function () {
  roadTerrain(0);
  const info = app.computePit(pitAt(square(-10, -10, 20, 20), -5, 45));
  assert.ok(Math.abs(info.floorArea - 100) < 0.01, 'Sohle ' + info.floorArea);
  const expected = frustum(5, 400, 100);
  assert.ok(Math.abs(info.cut - expected) / expected < 0.01, 'Aushub ' + info.cut + ' statt ' + expected);
  assert.ok(info.fill < 1e-6 && !info.clamped);
  info.floor.forEach(function (q) { assert.ok(Math.abs(Math.abs(q.x) - 5) < 1e-9 && Math.abs(Math.abs(q.z) - 5) < 1e-9, 'Sohlecke ' + q.x + ',' + q.z); });
});

test('Böschungswinkel: 60° (Versatz 5/tan 60°) und flacher = mehr Platz verbraucht, weniger Aushub', function () {
  roadTerrain(0);
  const sq = square(-10, -10, 20, 20);
  const a60 = app.computePit(pitAt(sq, -5, 60));
  const inset = 5 / Math.tan(60 * Math.PI / 180), side = 20 - 2 * inset;
  assert.ok(Math.abs(a60.floorArea - side * side) < 0.01);
  const expected = frustum(5, 400, side * side);
  assert.ok(Math.abs(a60.cut - expected) / expected < 0.01, 'Aushub ' + a60.cut + ' statt ' + expected);
  const v = [90, 75, 60, 45, 30].map(function (a) { return app.computePit(pitAt(sq, -5, a)).cut; });
  for (let i = 1; i < v.length; i++) assert.ok(v[i] < v[i - 1], 'Aushub muss mit flacherem Winkel sinken: ' + v);
});

test('Böschungswinkel bei Aufschüttung: die Platte verjüngt sich nach oben, Menge = Pyramidenstumpf', function () {
  roadTerrain(0);
  const info = app.computePit(pitAt(square(-10, -10, 20, 20), 2, 45));
  assert.ok(Math.abs(info.floorArea - 256) < 0.01, 'Plattenoberseite 16 x 16: ' + info.floorArea);
  const expected = frustum(2, 400, 256);
  assert.ok(Math.abs(info.fill - expected) / expected < 0.01 && info.cut < 1e-6, 'Aufschüttung ' + info.fill + ' statt ' + expected);
});

test('Böschungswinkel: zu schmale Grube - Sohle läuft nicht zusammen, wirksamer Winkel ist steiler und Mengen passen dazu', function () {
  roadTerrain(0);
  const narrow = square(-3, -10, 6, 20);
  const info = app.computePit(pitAt(narrow, -5, 45));
  assert.strictEqual(info.clamped, true);
  assert.ok(info.angleEff > 45 && info.angleEff < 90, 'wirksamer Winkel ' + info.angleEff);
  assert.ok(info.floorArea > 0 && info.floorArea < info.area);
  assert.ok(app.insetValid(narrow, info.floor), 'Sohle muss ein gültiges Polygon sein');
  // Gegenprobe: dieselbe Grube mit dem wirksamen Winkel von vornherein rechnet dasselbe
  const same = app.computePit(pitAt(narrow, -5, info.angleEff));
  assert.ok(Math.abs(same.cut - info.cut) / info.cut < 0.02, same.cut + ' vs ' + info.cut);
  assert.ok(info.cut < 600, 'weniger als senkrecht (600 m³)');
});

test('Böschungswinkel: Sohle einer L-förmigen Grube bleibt gültig und liegt innerhalb der Oberkante', function () {
  roadTerrain(0);
  const L = lShape();
  const info = app.computePit(pitAt(L, -3, 50));
  assert.strictEqual(info.clamped, false);
  assert.ok(app.insetValid(L, info.floor));
  assert.ok(info.floorArea < app.polygonArea(L));
  info.floor.forEach(function (q) { assert.ok(app.pointInPolygon(L, q.x, q.z), 'Sohlecke außerhalb: ' + q.x + ',' + q.z); });
});

test('Böschungswinkel am Hang: der Versatz richtet sich nach der örtlichen Tiefe (höheres Gelände = größerer Versatz)', function () {
  roadTerrain(0.1);                                   // Gelände steigt nach +x
  const info = app.computePit(pitAt(square(-20, -20, 40, 40), -3, 45));
  const east = info.floor.filter(function (q) { return q.x > 0; }).map(function (q) { return 20 - q.x; });
  const west = info.floor.filter(function (q) { return q.x < 0; }).map(function (q) { return q.x + 20; });
  assert.ok(Math.min.apply(null, east) > Math.max.apply(null, west), 'Ost (tiefer) ' + east + ' / West ' + west);
});

test('buildPit mit Böschung: Sohle auf Unterkantenhöhe und verkleinert, Wände verbinden Oberkante und Sohlkante', function () {
  roadTerrain(0);
  const g = app.buildPit(pitAt(square(-10, -10, 20, 20), -5, 45));
  const floor = g.children.filter(function (c) { return c.userData.kind === 'pitFloor'; })[0];
  const fpos = floor.geometry.attributes.position.array;
  for (let i = 0; i < fpos.length; i += 3) {
    assert.ok(Math.abs(fpos[i + 1] - g.userData.pit.bottom) < 1e-6);
    assert.ok(Math.abs(Math.abs(fpos[i]) - 5) < 1e-6 && Math.abs(Math.abs(fpos[i + 2]) - 5) < 1e-6, 'Sohle muss 10 x 10 sein');
  }
  const walls = g.children.filter(function (c) { return c.userData.kind === 'pitWalls'; })[0];
  const w = walls.geometry.attributes.position.array;
  for (let i = 0; i < w.length; i += 6) {
    const onRim = Math.abs(Math.abs(w[i]) - 10) < 1e-6 || Math.abs(Math.abs(w[i + 2]) - 10) < 1e-6;
    assert.ok(onRim, 'oberer Wandpunkt liegt nicht auf der Oberkante');
    const onFloor = Math.abs(Math.abs(w[i + 3]) - 5) < 1e-6 || Math.abs(Math.abs(w[i + 5]) - 5) < 1e-6;
    assert.ok(onFloor && Math.abs(w[i + 3]) <= 5 + 1e-6 && Math.abs(w[i + 5]) <= 5 + 1e-6, 'unterer Wandpunkt liegt nicht auf der Sohlkante');
    assert.ok(Math.abs(w[i + 4] - g.userData.pit.bottom) < 1e-6);
  }
});

test('Böschungswinkel: das Loch im Gelände folgt der Oberkante (nicht der Sohle)', function () {
  roadTerrain(0);
  app.addObject('pit', 0, 0, pitAt(square(-10, -10, 20, 20), -5, 45));
  assert.ok(app.pitHoleContains(9, 9), 'Ecke der Oberkante gehört zum Loch');
  assert.deepStrictEqual(Array.from(app.getPitUniforms().uPitEdges.value.slice(0, 4)), [-10, -10, 10, -10]);
});

test('Baugrube: Beschriftung nennt Fläche und Tiefe', function () {
  assert.strictEqual(app.labelFor('pit', pitParams(square(0, 0, 20, 20), -5)), 'Baugrube 400 m² · -5.0 m');
});

/* ---------- Kamera: Drehen um einen angeklickten Punkt ---------- */

function camSetup(pos, tgt) {
  freshScene();
  const cam = app.getCamera();
  cam.position.set(pos[0], pos[1], pos[2]);
  app.getControls().target.set(tgt[0], tgt[1], tgt[2]);
  app.getControls().maxPolarAngle = Math.PI * 0.492;
  return { cam: cam, ctl: app.getControls() };
}

function angleBetween(a, b) {
  const d = a.x * b.x + a.y * b.y + a.z * b.z;
  return Math.acos(d / Math.sqrt((a.x * a.x + a.y * a.y + a.z * a.z) * (b.x * b.x + b.y * b.y + b.z * b.z)));
}

test('orbitAround: Abstand zum Drehpunkt und zum Drehzentrum bleiben, der Punkt bleibt an seiner Stelle im Bild', function () {
  const k = camSetup([0, 120, 140], [0, 10, 0]);
  const pivot = { x: 40, y: 6, z: -25 };
  const dir = function (p) { return { x: p.x - k.cam.position.x, y: p.y - k.cam.position.y, z: p.z - k.cam.position.z }; };
  const angBefore = angleBetween(dir(k.ctl.target), dir(pivot));
  const dPivot = k.cam.position.distanceTo(new THREE.Vector3(pivot.x, pivot.y, pivot.z));
  const dTarget = k.cam.position.distanceTo(k.ctl.target);

  app.orbitAround(pivot, 0.7, -0.2);

  const dPivot2 = k.cam.position.distanceTo(new THREE.Vector3(pivot.x, pivot.y, pivot.z));
  assert.ok(Math.abs(dPivot - dPivot2) < 1e-6, 'Abstand zum Pivot geändert');
  assert.ok(Math.abs(dTarget - k.cam.position.distanceTo(k.ctl.target)) < 1e-6, 'Abstand zum Ziel geändert');
  assert.ok(Math.abs(angBefore - angleBetween(dir(k.ctl.target), dir(pivot))) < 1e-9,
    'der Pivot ist im Bild verrutscht (Ansicht würde springen)');
});

test('orbitAround: reine Azimutdrehung ändert die Kamerahöhe nicht, der Pivot selbst bleibt unverändert', function () {
  const k = camSetup([0, 80, 100], [0, 0, 0]);
  const y0 = k.cam.position.y;
  app.orbitAround({ x: 10, y: 0, z: 10 }, Math.PI / 2, 0);
  assert.ok(Math.abs(k.cam.position.y - y0) < 1e-9);
  // Relativ zum Pivot (-10, 80, 90) -> nach +90° um Y (90, 80, 10), absolut (100, 80, 20)
  assert.ok(Math.abs(k.cam.position.x - 100) < 1e-6 && Math.abs(k.cam.position.z - 20) < 1e-6,
    'erwartet (100, 20), war (' + k.cam.position.x + ', ' + k.cam.position.z + ')');
});

test('orbitAround: Kippen wird wie in OrbitControls auf maxPolarAngle begrenzt', function () {
  const k = camSetup([0, 50, 50], [0, 0, 0]);
  app.orbitAround({ x: 0, y: 0, z: 0 }, 0, 10);          // weit unter die Horizontale
  const o = { x: k.cam.position.x, y: k.cam.position.y, z: k.cam.position.z };
  const phi = Math.acos(o.y / Math.sqrt(o.x * o.x + o.y * o.y + o.z * o.z));
  assert.ok(phi <= Math.PI * 0.492 + 1e-9, 'Kippwinkel über Grenze: ' + phi);
  assert.ok(k.cam.position.y > 0, 'Kamera darf nicht unter den Pivot tauchen');
  app.orbitAround({ x: 0, y: 0, z: 0 }, 0, -10);         // weit über die Senkrechte
  assert.ok(k.cam.position.y > 0);
});

/* ---------- Dicke Vorschaulinien (Rechteckauswahl, Baustraße zeichnen) ---------- */

test('thickLine: eine Box je Segment, geschlossen eine mehr als offen', function () {
  freshScene();
  const pts = [
    new THREE.Vector3(0, 0, 0), new THREE.Vector3(10, 0, 0),
    new THREE.Vector3(10, 0, 10), new THREE.Vector3(0, 0, 10)
  ];
  const open = app.thickLine(pts, 1, {}, false);
  assert.strictEqual(open.children.length, 3, 'offene Linie: eine Box weniger als Punkte');
  const closed = app.thickLine(pts, 1, {}, true);
  assert.strictEqual(closed.children.length, 4, 'geschlossene Linie: eine Box je Kante');
});

test('thickLine: Boxrichtung folgt dem Segment (kein linewidth-Trick, echte Geometrie)', function () {
  const along = app.thickLine([new THREE.Vector3(0, 0, 0), new THREE.Vector3(5, 0, 0)], 1, {}, false);
  assert.ok(Math.abs(along.children[0].rotation.y) < 1e-9, 'entlang +x: keine Drehung nötig');

  const across = app.thickLine([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, 5)], 1, {}, false);
  assert.ok(Math.abs(across.children[0].rotation.y - (-Math.PI / 2)) < 1e-9, 'entlang +z: 90° gedreht');
});

test('thickLine: eine Box neigt sich mit der Steigung des Segments, sodass beide Enden auf den Punkten liegen', function () {
  const up = app.thickLine([new THREE.Vector3(0, 0, 0), new THREE.Vector3(10, 10, 0)], 1, {}, false).children[0];
  assert.ok(Math.abs(up.rotation.z - Math.PI / 4) < 1e-9, 'Steigung 45 Grad');
  assert.ok(Math.abs(up.position.y - 5) < 1e-9 && Math.abs(up.position.x - 5) < 1e-9);
  assert.ok(Math.abs(up.geometry.params[0] - Math.sqrt(200)) < 1e-9, 'Länge ist die räumliche Länge');
});

test('Zeichenvorschau (Straße, Baugrube): die Linie folgt dem Gelände, auch über einen Hang zwischen zwei Punkten', function () {
  roadTerrain(0.1);                                   // 10-%-Rampe in +x
  const seg = function (grp) { return grp.children[0].children; };
  const g = app.setRoadPreview([{ x: -40, z: 0 }, { x: 40, z: 0 }], null, false);
  const boxes = seg(g);
  assert.ok(boxes.length >= 40, 'Zwischenpunkte alle 2 m, nicht nur eine Box: ' + boxes.length);
  boxes.forEach(function (b) {
    const ground = app.getHeightAt(b.position.x, b.position.z);
    assert.ok(Math.abs(b.position.y - (ground + 0.4)) < 0.15, 'Box liegt 0,4 m über dem Gelände, nicht in der Luft oder darunter');
  });
  assert.ok(Math.abs(boxes[0].rotation.z - Math.atan(0.1)) < 0.02, 'Neigung folgt dem Hang');
  // Baugrube: geschlossenes Polygon schließt sich mit der Kante zum ersten Punkt
  const poly = app.setRoadPreview([{ x: -10, z: -10 }, { x: 10, z: -10 }, { x: 10, z: 10 }], { x: -10, z: 10 }, true);
  const first = seg(poly)[0], lastBox = seg(poly)[seg(poly).length - 1];
  assert.ok(Math.hypot(lastBox.position.x - (-10), lastBox.position.z - (-10)) < 2, 'letzte Kante führt zurück zum Startpunkt');
  assert.ok(first);
  app.clearRoadPreview();
});

test('rulerStats: waagerechte und räumliche Länge, Höhenunterschied, Gefälle, absolute Höhen', function () {
  terrainForExportTests();                                    // zmin = 500
  const r = app.rulerStats([{ x: 0, y: 5, z: 0 }, { x: 3, y: 5, z: 4 }, { x: 3, y: 11, z: 4 }]);
  assert.strictEqual(r.n, 3);
  assert.ok(Math.abs(r.segments[0].h - 5) < 1e-12 && Math.abs(r.segments[0].d3 - 5) < 1e-12 && r.segments[0].dz === 0);
  assert.ok(r.segments[1].h === 0 && Math.abs(r.segments[1].d3 - 6) < 1e-12 && r.segments[1].dz === 6, 'senkrechte Strecke');
  assert.ok(Math.abs(r.horizontal - 5) < 1e-12 && Math.abs(r.slant - 11) < 1e-12);
  assert.strictEqual(r.dz, 6);
  assert.ok(Math.abs(r.directH - 5) < 1e-12 && Math.abs(r.slopePct - 120) < 1e-9);
  assert.strictEqual(r.zStart, 505);
  assert.strictEqual(r.zEnd, 511);
  // Gefälle bei rein senkrechter Messung nicht definiert, ein Punkt = nichts zu messen
  assert.strictEqual(app.rulerStats([{ x: 1, y: 0, z: 1 }, { x: 1, y: 3, z: 1 }]).slopePct, null);
  const one = app.rulerStats([{ x: 1, y: 2, z: 3 }]);
  assert.ok(one.n === 1 && one.horizontal === 0 && one.slopePct === null && one.segments.length === 0);
  assert.strictEqual(app.rulerStats([]).n, 0);
});

test('Zeichenvorschau: je Strecke die waagerechte Länge, auch am Hang, bei der Baugrube mit der schließenden Kante', function () {
  roadTerrain(0.1);                                   // 10-%-Rampe in +x: die räumliche Länge wäre größer
  app.setRoadPreview([{ x: 0, z: 0 }, { x: 30, z: 0 }, { x: 30, z: 40 }], { x: 33, z: 44 }, false);
  let l = app.getRoadPreviewLabels();
  assert.strictEqual(l.length, 3, 'zwei gesetzte Strecken und die zur Maus');
  assert.strictEqual(l[0].len.toFixed(2), '30.00', 'waagerecht, nicht entlang der Neigung');
  assert.strictEqual(l[1].len.toFixed(2), '40.00');
  assert.strictEqual(l[2].len.toFixed(2), '5.00');
  assert.ok(!l[0].live && !l[1].live && l[2].live, 'nur die Strecke zur Maus ist live');
  assert.ok(Math.abs(l[0].x - 15) < 1e-9 && Math.abs(l[0].z) < 1e-9, 'Schild in der Streckenmitte');
  // Baugrube: Dreieck mit Maus als vierter Ecke = vier Kanten, die letzte schließt zum Startpunkt
  app.setRoadPreview([{ x: 0, z: 0 }, { x: 10, z: 0 }, { x: 10, z: 10 }], { x: 0, z: 10 }, true);
  l = app.getRoadPreviewLabels();
  assert.strictEqual(l.length, 4);
  assert.strictEqual(l[3].len.toFixed(2), '10.00');
  // ohne Maus (nach dem Klick): keine live-Strecke
  app.setRoadPreview([{ x: 0, z: 0 }, { x: 3, z: 4 }], null, false);
  l = app.getRoadPreviewLabels();
  assert.strictEqual(l.length, 1);
  assert.strictEqual(l[0].len.toFixed(2), '5.00');
  assert.ok(!l[0].live);
  app.clearRoadPreview();
  assert.strictEqual(app.getRoadPreviewLabels().length, 0, 'nach dem Abbruch keine Schilder');
});

test('Kamerafahrt auf einen Punkt (Klick): Kamera und Drehzentrum bewegen sich gleich schnell, die Blickrichtung kippt zwischendurch nicht', function () {
  terrainForExportTests();
  const cam = app.getCamera(), ctl = app.getControls();
  ctl.target.set(0, 0, 0);
  cam.position.set(100, 80, 140);
  const dir = function () {
    const v = [cam.position.x - ctl.target.x, cam.position.y - ctl.target.y, cam.position.z - ctl.target.z];
    const l = Math.hypot(v[0], v[1], v[2]);
    return v.map(function (c) { return c / l; });
  };
  const d0 = dir();
  app.focusOnPoint(-60, 10, -40);
  let worst = 0;
  for (let i = 0; i < 160; i++) {
    app.updateControls();
    const d = dir();
    worst = Math.max(worst, Math.acos(Math.min(1, d0[0] * d[0] + d0[1] * d[1] + d0[2] * d[2])));
  }
  assert.ok(worst < 1e-6, 'Blickrichtung weicht um ' + (worst * 180 / Math.PI).toFixed(3) + '° ab');
  assert.ok(Math.abs(ctl.target.x - (-60)) < 1e-6 && Math.abs(ctl.target.z - (-40)) < 1e-6, 'Zentrum steht am Punkt');
});

test('Kamerafahrt auf einen Punkt: Ziel liegt im erlaubten Zoombereich, sonst zieht OrbitControls die Kamera für immer zurück und Zoomen geht nicht mehr', function () {
  terrainForExportTests();
  const cam = app.getCamera(), ctl = app.getControls();
  [{ w: 20, d: 20 }, { w: 400, d: 400 }, { w: 20000, d: 20000 }].forEach(function (size) {
    const saved = app.getTerrain();
    saved.w = size.w; saved.d = size.d;
    ctl.maxDistance = size.w * 3;          // wie frameTerrain es für das Gelände setzt
    ctl.target.set(0, 0, 0);
    cam.position.set(100, 80, 140);
    app.focusOnPoint(5, 5, 5);
    const g = app.getCameraGoals();
    const dist = Math.hypot(g.cam.x - g.focus.x, g.cam.y - g.focus.y, g.cam.z - g.focus.z);
    assert.ok(dist >= ctl.minDistance - 1e-9 && dist <= ctl.maxDistance + 1e-9,
      'Abstand ' + dist.toFixed(1) + ' m liegt nicht in [' + ctl.minDistance + ', ' + ctl.maxDistance + '] (Gelände ' + size.w + ' m)');
  });
});

test('Mausrad während der Kamerafahrt: Fahrt endet starr am Punkt, danach gewinnt der Zoom', function () {
  terrainForExportTests();
  const cam = app.getCamera(), ctl = app.getControls();
  ctl.target.set(0, 0, 0);
  cam.position.set(100, 80, 140);
  app.focusOnPoint(-60, 10, -40);
  for (let i = 0; i < 3; i++) app.updateControls();      // mitten in der Fahrt
  const off = [cam.position.x - ctl.target.x, cam.position.y - ctl.target.y, cam.position.z - ctl.target.z];
  app.settleCameraFlight();
  assert.deepStrictEqual(app.getCameraGoals(), { cam: null, focus: null }, 'keine Fahrt mehr offen');
  assert.ok(Math.abs(ctl.target.x + 60) < 1e-9 && Math.abs(ctl.target.z + 40) < 1e-9, 'Zentrum steht am Punkt');
  const off2 = [cam.position.x - ctl.target.x, cam.position.y - ctl.target.y, cam.position.z - ctl.target.z];
  off.forEach(function (c, i) { assert.ok(Math.abs(c - off2[i]) < 1e-9, 'Abstand und Richtung bleiben, nichts springt'); });
  for (let i = 0; i < 20; i++) app.updateControls();
  assert.ok(Math.abs(ctl.target.x + 60) < 1e-9, 'danach zieht nichts mehr an der Kamera');
});

/* ---------- Draufsicht: keine Trägheitsdrehung ---------- */

test('Draufsicht schaltet die OrbitControls-Trägheit aus, sonst dreht sich die Ansicht nach einer Drehgeste von selbst weiter', function () {
  terrainForExportTests(); // frameTerrain() unten braucht ein geladenes Gelände
  const controls = app.getControls();
  assert.strictEqual(controls.enableDamping, true, 'zu Beginn wie gewohnt an');

  app.setTopView();
  app.updateControls();
  assert.strictEqual(controls.enableDamping, false,
    'in der Draufsicht liegt der Polarwinkel nahe 0 - dort ist die Kugelkoordinaten-Dämpfung instabil');

  app.frameTerrain();
  app.updateControls();
  assert.strictEqual(app.isTopView(), false);
  assert.strictEqual(controls.enableDamping, true, 'außerhalb der Draufsicht wieder wie gewohnt an');
});

test('Gedrehtes Auswahlrechteck: Rahmen aus der Kamera, Ecken, Abschneiden und Berührungsprobe; bei Norden oben identisch zum achsenparallelen Rechteck', function () {
  terrainForExportTests();
  const camera = app.getCamera(), controls = app.getControls();
  controls.target.set(0, 0, 0);
  camera.position.set(0, 100, 50);                            // Kamera im Süden: Bildschirm rechts = Ost
  let f = app.groundFrameFromCamera();
  assert.ok(Math.abs(f.ux - 1) < 1e-12 && Math.abs(f.uz) < 1e-12, 'Norden oben');
  camera.position.set(50, 100, 0);                            // Kamera im Osten, blickt nach Westen: rechts = Nord
  f = app.groundFrameFromCamera();
  assert.ok(Math.abs(f.ux) < 1e-12 && Math.abs(f.uz + 1) < 1e-12, 'Osten: ' + JSON.stringify(f));
  camera.position.set(0, 100, 0);                             // genau darüber: Norden oben als Ersatz
  assert.deepStrictEqual(app.groundFrameFromCamera(), { ux: 1, uz: 0 });
  // achsenparallel = wie die vier Werte
  const A = app.orientedRect({ x: -5, z: -3 }, { x: 5, z: 3 }, { ux: 1, uz: 0 });
  assert.deepStrictEqual([A.minX, A.minZ, A.maxX, A.maxZ], [-5, -3, 5, 3]);
  // 45 Grad: ein Quadrat im Rahmen, der umschließende Kasten ist größer
  const q = Math.SQRT1_2, B = app.orientedRect({ x: 0, z: 0 }, { x: 10, z: 0 }, { ux: q, uz: q });
  assert.ok(Math.abs((B.u1 - B.u0) - 10 * q) < 1e-9 && Math.abs((B.v1 - B.v0) - 10 * q) < 1e-9, 'Quadrat mit Kante ' + 10 * q);
  assert.ok(Math.abs((B.maxX - B.minX) - 10) < 1e-9, 'umschließender Kasten 10 breit');
  // Abschneiden: ein Dreieck über die schräge Kante wird gekappt; mit Rahmen north == ohne Rahmen
  const tri = { a: [-20, 0, -20], b: [20, 0, -20], c: [0, 0, 20] };
  const N = app.orientedRect({ x: -5, z: -5 }, { x: 5, z: 5 }, { ux: 1, uz: 0 });
  assert.deepStrictEqual(JSON.stringify(app.clipTrianglesToRect([tri], -5, -5, 5, 5, N)), JSON.stringify(app.clipTrianglesToRect([tri], -5, -5, 5, 5)), 'achsenparallel identisch');
  const R = app.orientedRect({ x: -5, z: -5 }, { x: 5, z: -5 }, { ux: q, uz: q });       // gedrehtes Quadrat, Kante 7,07
  const cut = app.clipTrianglesToRect([tri], R.minX, R.minZ, R.maxX, R.maxZ, R);
  const inR = function (p) { const u = p[0] * R.ux + p[2] * R.uz, v = -p[0] * R.uz + p[2] * R.ux; return u >= R.u0 - 1e-6 && u <= R.u1 + 1e-6 && v >= R.v0 - 1e-6 && v <= R.v1 + 1e-6; };
  assert.ok(cut.length > 0 && cut.every(function (t) { return inR(t.a) && inR(t.b) && inR(t.c); }), 'alles im gedrehten Rechteck (' + cut.length + ' Teile)');
  const area = cut.reduce(function (a, t) { return a + Math.abs((t.b[0] - t.a[0]) * (t.c[2] - t.a[2]) - (t.c[0] - t.a[0]) * (t.b[2] - t.a[2])) / 2; }, 0);
  assert.ok(Math.abs(area - 50) < 1e-6, 'das ganze Quadrat (50 m²) liegt im Dreieck: ' + area);
  // Berührungsprobe: Kasten in der Ecke des umschließenden Kastens, aber außerhalb des gedrehten Rechtecks
  const D = B;
  assert.strictEqual(app.frameTouchesBox(D, D.minX, D.minX + 0.3, D.minZ, D.minZ + 0.3), false, 'Ecke des Kastens, aber nicht des Rechtecks');
  const cx = (D.corners[0][0] + D.corners[2][0]) / 2, cz = (D.corners[0][1] + D.corners[2][1]) / 2;
  assert.strictEqual(app.frameTouchesBox(D, cx - 0.5, cx + 0.5, cz - 0.5, cz + 0.5), true, 'mitten im Rechteck');
  assert.strictEqual(app.frameTouchesBox(D, 100, 101, 100, 101), false, 'weit weg');
});

test('Draufsicht für den IFC-Export dreht die Ansicht nicht nach Norden; die 2D-Taste tut es weiter', function () {
  terrainForExportTests();
  const camera = app.getCamera();
  const controls = app.getControls();
  controls.target.set(10, 0, 20);
  // Kamera östlich-südöstlich vom Zielpunkt, schräg von oben
  camera.position.set(10 + 80, 60, 20 + 40);
  app.setTopView(true);
  const g = app.getCameraGoals().cam;
  assert.ok(Math.abs(g.x - 10) < 0.002 && Math.abs(g.z - 20) < 0.002, 'fast genau darüber: ' + g.x + ' / ' + g.z);
  const h = Math.atan2(g.x - 10, g.z - 20), h0 = Math.atan2(80, 40);
  assert.ok(Math.abs(h - h0) < 1e-6, 'Richtung des Versatzes bleibt: ' + h + ' statt ' + h0);
  camera.position.set(10 + 80, 60, 20 + 40);
  app.setTopView();
  const n = app.getCameraGoals().cam;
  assert.ok(Math.abs(n.x - 10) < 1e-9 && n.z > 20 && n.z - 20 < 0.002, 'Standard: Versatz nach Süden, Norden oben');
});

/* ---------- Schleppkurve Sattelzug ---------- */

/* Leitlinie: gerade nach Osten, Bogen R rechtsrum um
   (0,0) mit Winkel alpha, danach gerade weiter. Welt: Norden = -z. */
function turnPath(R, alphaDeg, run, post) {
  const a = alphaDeg * Math.PI / 180, pts = [];
  for (let s = -run; s < 0; s += 1) pts.push({ x: s, z: -R });
  const n = Math.max(2, Math.ceil(a / 0.05));
  for (let i = 0; i <= n; i++) { const t = a * i / n; pts.push({ x: R * Math.sin(t), z: -R * Math.cos(t) }); }
  const e = pts[pts.length - 1], hx = Math.cos(a), hz = Math.sin(a);
  for (let s = 1; s <= post; s += 1) pts.push({ x: e.x + hx * s, z: e.z + hz * s });
  return pts;
}

test('Sattelzug: Maße laut Vehicle-Tracking-Zeichnung (Gesamtlänge 16,50 m, Breite 2,55 m, Zugmaschine 6,20 m, Auflieger 13,59 m)', function () {
  const v = app.SEMI_TRUCK;
  assert.ok(Math.abs(app.semiTruckLength() - 16.5) < 1e-9);
  assert.strictEqual(v.width, 2.55);
  assert.strictEqual(v.front, 1.43);
  assert.strictEqual(v.wheelbase, 3.95);
  assert.ok(Math.abs(v.front + v.wheelbase - v.kingpinAhead - 4.65) < 1e-9, 'Sattelzapfen 4,65 m hinter dem Stoßfänger');
  assert.ok(Math.abs(v.front + v.wheelbase + v.tailTractor - 6.2) < 1e-9, 'Zugmaschine 6,20 m');
  assert.ok(Math.abs(v.kingpinToFront + v.kingpinToAxle + v.axleToRear - 13.59) < 1e-9, 'Auflieger 13,59 m');
  assert.strictEqual(v.kingpinToFront, 1.74);
  assert.strictEqual(v.kingpinToAxle, 7.6, 'Mitte der drei Achsen bei 6,2 / 7,6 / 9,0 m');
  assert.ok(/Vehicle Tracking/.test(v.source));
});

test('Sattelzug: gerade Straße - das Fahrzeug braucht genau seine Breite, 1,275 m je Seite', function () {
  const path = []; for (let x = 0; x <= 100; x += 2.5) path.push({ x: x, z: 0 });
  const r = app.checkSemiTruck(path, 6);
  assert.ok(Math.abs(r.left - 1.275) < 1e-6 && Math.abs(r.right - 1.275) < 1e-6, r.left + ' / ' + r.right);
  assert.ok(Math.abs(r.need - 2.55) < 1e-6);
  assert.strictEqual(r.fits, true);
  assert.strictEqual(r.over, 0);
});

test('Sattelzug: Kreisfahrt im eingeschwungenen Zustand - Radien von Hinterachse, Sattelzapfen und Anhängerachse', function () {
  const R = 15, pts = [];
  for (let i = 0; i <= 720; i++) { const t = i * Math.PI / 180 * 3; pts.push({ x: R * Math.sin(t), z: -R * Math.cos(t) }); }
  const v = app.SEMI_TRUCK;
  const sw = app.sweepSemiTruck(pts, v, 1);
  const st = sw.steps[sw.steps.length - 200];
  // Mittelpunkt des Kreises ist (0,0); Vorderachse läuft auf R
  const rr = Math.hypot(st.r[0], st.r[1]), rk = Math.hypot(st.k[0], st.k[1]), rt = Math.hypot(st.t[0], st.t[1]);
  const eR = Math.sqrt(R * R - v.wheelbase * v.wheelbase);
  const eK = Math.sqrt(eR * eR + v.kingpinAhead * v.kingpinAhead);
  const eT = Math.sqrt(eK * eK - v.kingpinToAxle * v.kingpinToAxle);
  assert.ok(Math.abs(rr - eR) < 0.01, 'Hinterachse ' + rr + ' statt ' + eR);
  assert.ok(Math.abs(rk - eK) < 0.01, 'Sattelzapfen ' + rk + ' statt ' + eK);
  assert.ok(Math.abs(rt - eT) < 0.02, 'Anhängerachse ' + rt + ' statt ' + eT);
});

test('Sattelzug: engere Kurve braucht mehr Breite, die Prüfung kippt mit der Fahrbahnbreite', function () {
  const need = function (R) { return app.checkSemiTruck(turnPath(R, 90, 30, 30), 20).need; };
  const n10 = need(10), n20 = need(20), n60 = need(60);
  assert.ok(n10 > n20 && n20 > n60 && n60 > 2.55, n10 + ' ' + n20 + ' ' + n60);
  const tight = app.checkSemiTruck(turnPath(10, 90, 30, 30), 5);
  assert.strictEqual(tight.fits, false);
  assert.ok(tight.over > 0.2, 'Überstand ' + tight.over);
  const wide = app.checkSemiTruck(turnPath(10, 90, 30, 30), 14);
  assert.strictEqual(wide.fits, true);
  assert.strictEqual(app.checkSemiTruck([{ x: 0, z: 0 }], 6), null);
});

test('Sattelzug: Wenderadien der Vehicle-Tracking-Vorlage (äußere Karosserie 12,5 m, äußeres Rad 11,962 m, inneres Rad 5,277 m; Vollausschlag 7,028 m und 7,9 m)', function () {
  // Kreisfahrt im eingeschwungenen Zustand, Hinterachse der Zugmaschine auf Rr; Mittelpunkt (0, 0)
  function steady(Rr) {
    const v = app.SEMI_TRUCK, Rf = Math.hypot(Rr, v.wheelbase), pts = [];
    for (let i = 0; i <= 1080; i++) { const t = i * Math.PI / 180; pts.push({ x: Rf * Math.sin(t), z: -Rf * Math.cos(t) }); }
    const sw = app.sweepSemiTruck(pts, v, 1);
    const st = sw.steps[sw.steps.length - 400];
    const rad = function (q) { return Math.hypot(q[0], q[1]); };
    const half = v.width / 2;
    return {
      body: Math.max(rad(st.tr[0]), rad(st.tr[1])),                         // vordere Ecke außen
      wheel: Math.sqrt(Math.pow(rad(st.r) + half, 2) + v.wheelbase * v.wheelbase),   // Vorderrad außen
      inner: rad(st.t) - half                                                  // Auflieger innen (Ersatzachse)
    };
  }
  const a = steady(10.0);
  assert.ok(Math.abs(a.body - 12.5) < 0.03, 'Karosserie ' + a.body.toFixed(3));
  assert.ok(Math.abs(a.wheel - 11.962) < 0.03, 'äußeres Rad ' + a.wheel.toFixed(3));
  assert.ok(Math.abs(a.inner - 5.277) < 0.03, 'inneres Rad ' + a.inner.toFixed(3));
  const m = steady(4.538);                                                   // Vollausschlag laut Vorlage
  assert.ok(Math.abs(m.wheel - 7.028) < 0.03, 'äußeres Rad bei Vollausschlag ' + m.wheel.toFixed(3));
  assert.ok(Math.abs(m.body - 7.9) < 0.03, 'Wand zu Wand ' + m.body.toFixed(3));
});

test('Sattelzug: Umriss der überstrichenen Fläche ist eine geschlossene Schleife um das Fahrzeug', function () {
  const path = []; for (let x = 0; x <= 40; x += 2.5) path.push({ x: x, z: 0 });
  const loops = app.sweptOutlines(app.sweepSemiTruck(path, app.SEMI_TRUCK, 2), 0.2);
  assert.ok(loops.length >= 1);
  const big = loops.sort(function (a, b) { return b.length - a.length; })[0];
  let lo = Infinity, hi = -Infinity;
  big.forEach(function (q) { lo = Math.min(lo, q.z); hi = Math.max(hi, q.z); });
  assert.ok(Math.abs((hi - lo) - 2.55) < 0.45, 'Breite ' + (hi - lo));
});

test('Schleppkurve in der Baustraße: ohne Schalter nichts, mit Schalter Fläche und Rand; zu schmal gibt roten Rand', function () {
  roadTerrain(0);
  const base = function (width, on) {
    const p = app.defaultRoadParams();
    p.points = [{ x: -60, z: -10 }, { x: -10, z: -10 }, { x: -10, z: 50 }];
    p.radius = 10; p.width = width; p.slope = 0; p.showSwept = on;
    return app.buildRoad(p);
  };
  const off = base(6, false);
  assert.strictEqual(off.userData.swept, undefined);
  assert.ok(overlayKinds(off).indexOf('sweptFill') < 0);
  const ok = base(9, true);
  assert.ok(ok.userData.swept && ok.userData.swept.fits, JSON.stringify(ok.userData.swept));
  assert.deepStrictEqual(overlayKinds(ok).filter(function (k) { return k.indexOf('swept') === 0; }), ['sweptFill', 'sweptLine']);
  const narrow = base(4.5, true);
  assert.strictEqual(narrow.userData.swept.fits, false);
  assert.ok(narrow.userData.swept.over > 0.3);
  assert.ok(overlayKinds(narrow).indexOf('sweptOver') >= 0, 'roter Rand fehlt');
  assert.strictEqual(app.defaultRoadParams().showSwept, false);
});

/* ---------- Achslinie: Neigung und Länge je Abschnitt ---------- */

function threePointRoad(slopes) {
  roadTerrain(0);
  const p = app.defaultRoadParams();
  p.points = [{ x: -60, z: 0 }, { x: 0, z: 0 }, { x: 40, z: 0 }];
  p.radius = 1; p.width = 6; p.slope = 0;
  if (slopes) { p.sectionSlopes = slopes; p.slope = null; }
  return app.addObject('road', 0, 0, p);
}

test('Achslinie: jeder Abschnitt hat seine eigene Neigung, die Höhen folgen Abschnitt für Abschnitt', function () {
  const o = threePointRoad([5, -3]);
  const rd = app.computeRoad(o.params);
  assert.strictEqual(rd.slopeVariable, true);
  assert.strictEqual(rd.parts.length, 2);
  assert.ok(Math.abs(rd.parts[0].len - 60) < 0.05 && Math.abs(rd.parts[1].len - 40) < 0.05, rd.parts[0].len + ' / ' + rd.parts[1].len);
  const first = rd.sections[0], mid = rd.sections.reduce(function (b, c) { return Math.abs(c.f.x) < Math.abs(b.f.x) ? c : b; });
  const last = rd.sections[rd.sections.length - 1];
  assert.ok(Math.abs((mid.hr - first.hr) - 3.0) < 0.05, 'Anstieg im ersten Abschnitt ' + (mid.hr - first.hr));
  assert.ok(Math.abs((last.hr - mid.hr) - (-1.2)) < 0.05, 'Gefälle im zweiten Abschnitt ' + (last.hr - mid.hr));
  assert.deepStrictEqual(rd.parts.map(function (q) { return q.slope; }), [5, -3]);
});

test('Achslinie: die Straße trägt eine gestrichelte Mittellinie mit Querstrichen an den Punkten, sie kommt nicht ins IFC', function () {
  const o = threePointRoad();
  const axis = o.group.children.filter(function (c) { return c.userData && c.userData.kind === 'roadAxis'; });
  assert.strictEqual(axis.length, 1, 'eine Gruppe Achslinie');
  const n = axis[0].children.length;
  const L = o.group.userData.length;
  assert.ok(n >= Math.floor(L / 4) + 3, n + ' Teile für ' + L.toFixed(0) + ' m');          // Striche plus 3 Querstriche
  axis[0].children.forEach(function (c) { c.children.forEach(function (m) { assert.strictEqual(m.userData.kind, 'roadAxis'); }); });
  assert.strictEqual(app.IFC_SKIP_KINDS.roadAxis, 1);
});

test('Achslinie: einheitliche Neigung bleibt einheitlich, ein Abschnitt macht sie "variabel", Angleichen macht sie wieder einheitlich', function () {
  const o = threePointRoad();
  assert.strictEqual(app.roadSlopeVariable(o.params), false);
  assert.ok(app.setRoadSectionSlope(o, 1, 4));
  assert.strictEqual(app.roadSlopeVariable(o.params), true);
  assert.deepStrictEqual(app.roadSlopeList(o.params), [0, 4]);
  assert.strictEqual(o.group.userData.slopeVariable, true);
  assert.ok(app.setRoadSectionSlope(o, 0, 4), 'beide gleich');
  assert.strictEqual(app.roadSlopeVariable(o.params), false);
  assert.strictEqual(o.params.sectionSlopes, null);
  assert.strictEqual(o.params.slope, 4);
  app.setRoadSectionSlope(o, 0, -8);
  assert.ok(app.setRoadUniformSlope(o, 2.5), 'der Regler macht alle Abschnitte gleich');
  assert.strictEqual(app.roadSlopeVariable(o.params), false);
  assert.deepStrictEqual(app.roadSlopeList(o.params), [2.5, 2.5]);
  assert.strictEqual(o.params.sectionSlopes, null);
  assert.strictEqual(app.setRoadSectionSlope(o, 5, 1), false, 'unbekannter Abschnitt');
  app.setRoadSectionSlope(o, 0, 99);
  assert.strictEqual(app.roadSlopeList(o.params)[0], app.ROAD_SLOPE_MAX, 'auf die Grenze gekürzt');
});

test('Achslinie: Länge eines Abschnitts ändern - Endpunkt und alle folgenden wandern mit, Richtung und Neigungen bleiben', function () {
  const o = threePointRoad([2, -1]);
  assert.ok(app.setRoadSectionLength(o, 0, 80));
  const pts = o.params.points;
  assert.ok(Math.abs(pts[1].x - 20) < 0.01 && Math.abs(pts[2].x - 60) < 0.01, JSON.stringify(pts));
  assert.strictEqual(pts[1].z, 0);
  const rd = app.computeRoad(o.params);
  assert.ok(Math.abs(rd.parts[0].len - 80) < 0.02 && Math.abs(rd.parts[1].len - 40) < 0.02);
  assert.deepStrictEqual(app.roadSlopeList(o.params), [2, -1]);
  assert.ok(app.setRoadSectionLength(o, 1, 25));
  assert.ok(Math.abs(app.computeRoad(o.params).parts[1].len - 25) < 0.02);
  assert.strictEqual(app.setRoadSectionLength(o, 9, 5), false);
});

test('Achslinie: Länge mit Ausrundung - die Länge zählt entlang der gerundeten Straßenmitte', function () {
  roadTerrain(0);
  const p = app.defaultRoadParams();
  p.points = [{ x: -60, z: 0 }, { x: 0, z: 0 }, { x: 0, z: -50 }];
  p.radius = 10; p.width = 6; p.slope = 0;
  const o = app.addObject('road', 0, 0, p);
  app.setRoadSectionLength(o, 0, 50);
  assert.ok(Math.abs(app.computeRoad(o.params).parts[0].len - 50) < 0.02, String(app.computeRoad(o.params).parts[0].len));
});

test('Achslinie: Punkt einfügen teilt den Abschnitt mit gleicher Neigung, Punkt entfernen führt zwei zusammen', function () {
  const o = threePointRoad([5, -3]);
  const at = app.addRoadNode(o, -30, 0);
  assert.strictEqual(at, 1);
  assert.deepStrictEqual(app.roadSlopeList(o.params), [5, 5, -3]);
  assert.ok(app.removeRoadNode(o, 1));
  assert.deepStrictEqual(app.roadSlopeList(o.params), [5, -3]);
  app.moveRoadNode(o, 1, 10, 0);
  assert.deepStrictEqual(app.roadSlopeList(o.params), [5, -3], 'Verschieben eines Punkts lässt die Neigungen stehen');
  app.addRoadNode(o, 80, 0);                                // hinten angehängt
  assert.deepStrictEqual(app.roadSlopeList(o.params), [5, -3, -3]);
});

/* ---------- Startkarte ---------- */

test('Startkarte: Breite/Länge und Weltpixel sind zueinander invers, München liegt in Kachel 10/544/355', function () {
  const lon = 11.5755, lat = 48.1374;
  [3, 10, 15, 19].forEach(function (z) {
    const p = app.smWorldPx(lon, lat, z), q = app.smLonLat(p.x, p.y, z);
    assert.ok(Math.abs(q.lon - lon) < 1e-9 && Math.abs(q.lat - lat) < 1e-9, 'Zoom ' + z);
  });
  const p = app.smWorldPx(lon, lat, 10);
  assert.strictEqual(Math.floor(p.x / 256), 544);
  assert.strictEqual(Math.floor(p.y / 256), 355);
  const o = app.smWorldPx(0, 0, 3);
  assert.ok(Math.abs(o.x - 1024) < 1e-9 && Math.abs(o.y - 1024) < 1e-9, 'Nullpunkt in der Mitte der Weltkarte');
  assert.ok(Math.abs(app.smMetersPerPx(0, 0) - 156543.03) < 0.05, 'Äquator, Zoom 0');
  assert.ok(Math.abs(app.smMetersPerPx(48, 16) - 156543.03 * Math.cos(48 * Math.PI / 180) / 65536) < 1e-4, 'München, Zoom 16: etwa 1,6 m je Pixel');
});

test('Startkarte: sichtbare Kacheln füllen das Fenster, die Mitte liegt unter der Fenstermitte, am Rand wird umgebrochen', function () {
  const view = { lon: 11.5755, lat: 48.1374, z: 15 };
  const w = 1000, h = 700;
  const tiles = app.smTileList(view, w, h);
  assert.ok(tiles.length >= 20 && tiles.length <= 40, String(tiles.length));
  tiles.forEach(function (t) { assert.strictEqual(t.z, 15); });
  const minL = Math.min.apply(null, tiles.map(function (t) { return t.left; }));
  const maxR = Math.max.apply(null, tiles.map(function (t) { return t.left + 256; }));
  assert.ok(minL <= 0 && maxR >= w, 'Fenster ist in der Breite voll');
  const c = app.smWorldPx(view.lon, view.lat, 15);
  const hit = tiles.filter(function (t) { return t.x === Math.floor(c.x / 256) && t.y === Math.floor(c.y / 256); })[0];
  assert.ok(hit, 'Mittelkachel fehlt');
  assert.ok(Math.abs(hit.left - (Math.floor(c.x / 256) * 256 - (c.x - w / 2))) < 1e-9);
  const wrap = app.smTileList({ lon: 179.9, lat: 0, z: 3 }, 800, 400);
  assert.ok(wrap.some(function (t) { return t.x === 0; }) && wrap.some(function (t) { return t.x === 7; }), 'um die Erde herum');
  assert.strictEqual(app.smTileList({ lon: 0, lat: 84, z: 3 }, 800, 800).filter(function (t) { return t.y < 0; }).length, 0);
  assert.strictEqual(app.smTileList(view, 5000, 5000, 10).length, 10, 'Obergrenze');
});

test('Startkarte: gebrochene Zoomstufe - Kacheln der nächsten ganzen Stufe, skaliert und an der richtigen Stelle', function () {
  const view = { lon: 11.5755, lat: 48.1374, z: 15.5 };
  const w = 1000, h = 700;
  const t = app.smTileList(view, w, h);
  t.forEach(function (q) { assert.strictEqual(q.z, 16); assert.ok(Math.abs(q.scale - Math.pow(2, -0.5)) < 1e-12); });
  const c = app.smWorldPx(view.lon, view.lat, 16);
  const hit = t.filter(function (q) { return q.tx === Math.floor(c.x / 256) && q.y === Math.floor(c.y / 256); })[0];
  assert.ok(hit);
  assert.ok(Math.abs(hit.left - ((hit.tx * 256 - c.x) * hit.scale + w / 2)) < 1e-9);
  assert.ok(Math.min.apply(null, t.map(function (q) { return q.left; })) <= 0, 'füllt das Fenster links');
  assert.ok(Math.max.apply(null, t.map(function (q) { return q.left + 256 * q.scale; })) >= w, 'und rechts');
  assert.ok(Math.max.apply(null, t.map(function (q) { return q.top + 256 * q.scale; })) >= h, 'und unten');
  assert.strictEqual(app.smTileList({ lon: 0, lat: 0, z: 2.4 }, 400, 400)[0].z, 3, 'nicht unter Stufe 3');
});

test('Startkarte: Zuschneide-Befehl - 1000-m-Fenster um den Pin, in Länge/Breite für gdal_translate', function () {
  const w = app.smCutWindow({ lon: 14.0, lat: 47.5 }, 1000);
  assert.ok(Math.abs((w.n - w.s) * 111132 - 1000) < 0.5, 'Höhe 1000 m');
  assert.ok(Math.abs((w.e - w.w) * 111320 * Math.cos(47.5 * Math.PI / 180) - 1000) < 0.5, 'Breite 1000 m');
  assert.ok(Math.abs((w.w + w.e) / 2 - 14.0) < 1e-12 && Math.abs((w.s + w.n) / 2 - 47.5) < 1e-12, 'Pin in der Mitte');
  const cmd = app.gdalCutCommand(w);
  assert.ok(/^gdal_translate -projwin_srs EPSG:4326 -projwin \d+\.\d{6} \d+\.\d{6} \d+\.\d{6} \d+\.\d{6} -co COMPRESS=DEFLATE eingabe\.tif ausschnitt\.tif$/.test(cmd), cmd);
  const parts = cmd.split(' ');                       // -projwin ulx uly lrx lry = West Nord Ost Süd
  const i = parts.indexOf('-projwin');
  assert.ok(+parts[i + 1] < +parts[i + 3] && +parts[i + 2] > +parts[i + 4], 'West < Ost, Nord > Süd');
});

/* ---------- Karte (OpenStreetMap) ---------- */

test('Karte: Umrechnung ins Längen-/Breitengrad stimmt mit PROJ (pyproj 3.8) überein', function () {
  // [EPSG, Rechts, Hoch, Länge, Breite] - Referenzwerte aus pyproj; Bessel-Systeme (DHDN, MGI) hängen vom
  // Datumsübergang ab und werden auf 1 m verglichen, alle anderen auf 5 cm.
  const ref = [
    [25832, 713500, 5420500, 11.9133363, 48.9006176], [25832, 500000, 5400000, 9.0, 48.753013],
    [25833, 380000, 5800000, 13.2386841, 52.3371646], [25831, 420000, 5600000, 1.8708633, 50.5464582],
    [4647, 32501000, 5300000, 9.0133678, 47.8533412], [32632, 700000, 5000000, 11.5431235, 45.1251538],
    [3857, 1288000, 6130000, 11.5703009, 48.1389358],
    [31467, 3502000, 5400000, 9.0261611, 48.7375361], [31466, 2600000, 5600000, 7.4096916, 50.5271955],
    [31468, 4400000, 5700000, 10.5607137, 51.4258267],
    [31255, 60000, 340000, 14.1396154, 48.1955024], [31255, -20000, 300000, 13.0654009, 47.8382504],
    [31254, -100000, 230000, 9.0132367, 47.2012429], [31256, 50000, 330000, 17.0035377, 48.1065382]
  ];
  ref.forEach(function (r) {
    const g = app.crsToLonLat(r[0], r[1], r[2]);
    const dm = Math.hypot((g.lon - r[3]) * 111320 * Math.cos(r[4] * Math.PI / 180), (g.lat - r[4]) * 110540);
    const tol = (r[0] >= 31254 && r[0] <= 31469) ? 1 : 0.05;
    assert.ok(dm < tol, 'EPSG:' + r[0] + ' weicht ' + dm.toFixed(3) + ' m ab');
  });
  assert.strictEqual(app.crsToLonLat(99999, 1, 1), null);
  assert.strictEqual(app.crsGeoDefinition(4326), null, 'Grad-Systeme gehen nicht als Geländebezug durch');
});

test('EPSG:3035 (ETRS89-LAEA): Abbildung und Umkehrung stimmen mit GDAL überein (BEV-Höhenraster)', function () {
  // [Länge, Breite, Rechtswert, Hochwert] aus gdaltransform -s_srs EPSG:4326 -t_srs EPSG:3035
  const ref = [
    [16.3725, 48.2082, 4794184.3419502, 2808731.08132034], [10, 52, 4321000, 3210000], [-9.14, 38.72, 2665402.84004598, 1946531.12440811],
    [24.94, 60.17, 5145382.16170416, 4206177.50404137], [13.36, 38.12, 4617623.46279218, 1677548.38829252],
    [2.3522, 48.8566, 3760771.86483801, 2889484.8019008], [28.0, 45.0, 5727010.21361574, 2602853.37143179], [5.0, 60.0, 4041548.12525336, 4109791.65987687]
  ];
  const d = app.crsGeoDefinition(3035);
  assert.ok(d && d.laea);
  ref.forEach(function (r) {
    const f = app.laeaForward(r[1], r[0], d);
    assert.ok(Math.hypot(f.e - r[2], f.n - r[3]) < 0.01, 'vorwärts ' + r[0] + '/' + r[1] + ': ' + (f.e - r[2]).toFixed(4) + ' / ' + (f.n - r[3]).toFixed(4));
    const g = app.crsToLonLat(3035, r[2], r[3]);
    const dm = Math.hypot((g.lon - r[0]) * 111320 * Math.cos(r[1] * Math.PI / 180), (g.lat - r[1]) * 110540);
    assert.ok(dm < 0.01, 'rückwärts ' + r[0] + '/' + r[1] + ': ' + dm.toFixed(5) + ' m');
  });
  // Umrechnung in UTM über die Breite/Länge: Wien liegt in Zone 33, Madrid in Zone 30
  const toUtm = app.crsTransformer(3035, 25833), w = toUtm(4794184.3419502, 2808731.08132034);
  assert.ok(w.e > 600000 && w.e < 620000 && w.n > 5340000 && w.n < 5350000, JSON.stringify(w));
  assert.strictEqual(app.crsLabel(3035), 'EPSG:3035 · ETRS89-extended / LAEA Europe');
  assert.strictEqual(app.crsTransformIsApprox(3035, 25833), false);
});

test('Nationale Bezugssysteme der EU: Abbildung und Umkehrung stimmen mit GDAL/PROJ überein (Schweden, Finnland, Polen, Slowenien, Luxemburg, Portugal, Lettland, Litauen, Griechenland, Kroatien, Irland, Frankreich, Belgien, Estland, Niederlande, Tschechien, Slowakei)', function () {
  // EPSG -> [Länge, Breite, Rechtswert, Hochwert]; Referenz: gdaltransform -s_srs EPSG:4326 -t_srs EPSG:<code> (PROJ 9, Datumswechsel wie dort)
  const ref = {
    2100: [[23.7275, 37.9838, 475920.2652, 4203764.6992], [22.9444, 40.6401, 410590.3142, 4499055.4033], [25.1442, 35.3387, 603831.1353, 3910916.1182]],
    2154: [[2.3522, 48.8566, 652469.0227, 6862035.2594], [5.3698, 43.2965, 892390.2216, 6247035.2568], [-1.5536, 47.2184, 355577.8016, 6689723.1029]],
    2157: [[-6.2603, 53.3498, 715826.5066, 734697.5926], [-8.4756, 51.8985, 567268.8964, 571923.1316], [-9.0568, 53.2707, 529507.7638, 725006.0540]],
    2169: [[6.1296, 49.6116, 77215.8747, 75219.8411], [6.2, 49.5, 82309.2426, 62807.3838], [5.9, 49.85, 60716.5474, 101769.3733]],
    2176: [[14.9, 52.0, 5493132.7281, 5762904.4948], [15.5, 51.2, 5534944.9431, 5674017.6685]],
    2177: [[18.5, 52.0, 6534336.2589, 5763017.8337], [17.9, 51.5, 6493056.4838, 5707277.4998]],
    2178: [[21.2, 52.1, 7513703.9140, 5774044.6192], [20.6, 51.0, 7471923.1382, 5651726.6779]],
    2179: [[24.0, 51.0, 8500000.0000, 5651650.5118], [23.5, 52.5, 8466047.6090, 5818649.0696]],
    2180: [[21.0122, 52.2297, 637382.2044, 486757.2095], [19.945, 50.0647, 567613.6193, 244587.5312], [18.6466, 54.352, 477037.5994, 720936.5209]],
    3006: [[18.0686, 59.3293, 674571.8664, 6580743.0083], [11.9746, 57.7089, 319758.0201, 6400326.0362], [20.263, 67.8558, 721164.2067, 7536204.3843]],
    3059: [[24.1052, 56.9496, 506399.3118, 311780.5749], [21.0111, 56.5047, 316058.0202, 266256.1146], [26.5, 56.5, 653881.4797, 264530.7147]],
    3067: [[24.9384, 60.1699, 385611.3167, 6672118.3802], [25.4651, 65.0121, 427657.5477, 7210681.4674], [27.6783, 62.8924, 534483.5530, 6973782.5289]],
    3301: [[24.7536, 59.437, 542763.3691, 6589036.2754], [26.729, 58.3776, 659618.5075, 6474038.4781], [24.5, 58.4, 529234.0729, 6473394.8671]],
    3346: [[25.2797, 54.6872, 582510.3673, 6061948.6830], [21.1443, 55.7033, 320525.3716, 6177989.8194], [23.9, 54.9, 493585.9653, 6084885.4119]],
    3763: [[-9.1393, 38.7223, -87503.4389, -104538.8924], [-8.6291, 41.1579, -41630.6734, 165532.2638], [-7.9304, 37.0194, 18038.8330, -294012.1157]],
    3765: [[15.9819, 45.815, 459736.7617, 5075146.2567], [16.4402, 43.5081, 495164.7048, 4818688.4396], [18.0, 45.6, 617017.4202, 5052216.3204]],
    3794: [[14.5058, 46.0569, 461760.7387, 102018.9719], [15.6467, 46.5547, 549587.5483, 157431.9761], [13.7295, 45.5485, 400795.5339, 46183.7279]],
    3812: [[4.3517, 50.8503, 648798.7360, 671100.4141], [3.7174, 51.0543, 604328.1290, 693988.5177], [5.5797, 50.6326, 735668.4989, 647593.7348]],
    5514: [[14.4378, 50.0755, -741817.7721, -1044492.5575], [16.6068, 49.1951, -598248.7411, -1160744.6826], [18.2625, 49.8209, -472181.9196, -1103062.8342], [17.1077, 48.1486, -573686.6593, -1280322.0922], [18.0764, 48.8912, -494644.0095, -1204886.9583], [21.2611, 48.7164, -262580.6597, -1240038.5800], [19.1, 48.7, -421430.7705, -1232205.9465], [15.5, 49.4, -675595.7720, -1128870.0291]],
    28992: [[4.9041, 52.3676, 122096.8093, 486744.8610], [5.1214, 52.0907, 136783.7257, 455860.1394], [6.5665, 53.2194, 233769.7049, 582065.4167]],
    31370: [[4.3517, 50.8503, 148799.1702, 171100.1548], [3.7174, 51.0543, 104330.9348, 193993.7401], [5.5797, 50.6326, 235666.8360, 147582.9338]]
  };
  let n = 0;
  Object.keys(ref).forEach(function (c) {
    const d = app.crsGeoDefinition(+c);
    assert.ok(d, 'EPSG:' + c + ' fehlt');
    ref[c].forEach(function (r) {
      const f = app.lonLatToCrs(d, r[1], r[0]);
      assert.ok(Math.hypot(f.e - r[2], f.n - r[3]) < 0.05, 'EPSG:' + c + ' vorwärts ' + r[0] + '/' + r[1] + ': ' + (f.e - r[2]).toFixed(3) + ' / ' + (f.n - r[3]).toFixed(3));
      const g = app.crsToLonLat(+c, r[2], r[3]);
      const dm = Math.hypot((g.lon - r[0]) * 111320 * Math.cos(r[1] * Math.PI / 180), (g.lat - r[1]) * 110540);
      assert.ok(dm < 0.05, 'EPSG:' + c + ' rückwärts ' + r[0] + '/' + r[1] + ': ' + dm.toFixed(3) + ' m');
      n++;
    });
    assert.ok(app.crsLabel(+c).indexOf('·') > 0, 'Name für ' + c);
  });
  assert.ok(n >= 55, 'Anzahl Referenzpunkte ' + n);
  // S-JTSK: Rechts- und Hochwert sind wie bei GDAL negativ; Prag (Tschechien) und Bratislava (Slowakei) nutzen verschiedene Datumsparameter
  assert.ok(app.crsToLonLat(5514, -741817.772, -1044492.557).lon > 14.43);
  assert.notStrictEqual(app.crsGeoDefinition(5514).helmert(50.08, 14.44), app.crsGeoDefinition(5514).helmert(48.15, 17.11));
  // Umrechnung zwischen zwei nationalen Systemen über Breite/Länge: Amsterdam RD -> Lambert-93 -> zurück
  const rd = app.lonLatToCrs(app.crsGeoDefinition(28992), 52.3676, 4.9041);
  const l93 = app.crsTransformer(28992, 2154)(rd.e, rd.n), back = app.crsTransformer(2154, 28992)(l93.e, l93.n);
  assert.ok(Math.hypot(back.e - rd.e, back.n - rd.n) < 0.01, 'Rückweg RD -> L93 -> RD');
  assert.ok(app.crsTransformIsApprox(28992, 2154) && !app.crsTransformIsApprox(2154, 25832) && app.crsTransformIsApprox(2154, 5514));
});

test('Karte: ein Gelände in einem nationalen System (RD New der Niederlande, Lambert-93, SWEREF 99 TM) bekommt einen Kachelplan an der richtigen Stelle', function () {
  // [EPSG, Mitte Rechts, Mitte Hoch, erwartete Länge, Breite]: Amsterdam, Paris, Stockholm
  [[28992, 121000, 487000, 4.8939, 52.3731], [2154, 652470, 6862035, 2.3522, 48.8566], [3006, 674000, 6580000, 18.0686, 59.3293]].forEach(function (c) {
    const t = { w: 1000, d: 1000, originE: c[1], originN: c[2], epsg: c[0] };
    const plan = app.osmMapPlan(t);
    assert.ok(plan && plan.nx >= 1 && plan.ny >= 1, 'EPSG:' + c[0] + ': Kachelplan');
    const g = app.crsToLonLat(c[0], c[1], c[2]);
    assert.ok(Math.abs(g.lon - c[3]) < 0.02 && Math.abs(g.lat - c[4]) < 0.02, 'EPSG:' + c[0] + ' liegt bei ' + g.lon.toFixed(3) + '/' + g.lat.toFixed(3));
  });
});

test('Karte: Kachelplan für ein 1000-m-Gelände in EPSG:25832 - höchstens 36 Kacheln, Abbildung trifft die Mitte', function () {
  const t = { w: 1000, d: 1000, originE: 713500, originN: 5420500, epsg: 25832 };
  const plan = app.osmMapPlan(t);
  assert.ok(plan.tiles.length >= 1 && plan.tiles.length <= app.OSM_MAX_TILES, plan.tiles.length + ' Kacheln');
  assert.ok(plan.z >= 16 && plan.z <= 19, 'Zoom ' + plan.z);
  assert.ok(Math.abs(plan.center.lon - 11.9133363) < 1e-6 && Math.abs(plan.center.lat - 48.9006176) < 1e-6);
  assert.ok(plan.tiles[0].url.indexOf('https://tile.openstreetmap.org/' + plan.z + '/') === 0, plan.tiles[0].url);
  // Mitte des Geländes (0,0) liegt im Bild und genau dort, wo die Mercator-Rechnung sie hinlegt
  const u = plan.u[2], v = plan.v[2];
  assert.ok(u > 0 && u < 1 && v > 0 && v < 1, u + ' ' + v);
  const lat = plan.center.lat * Math.PI / 180;
  const mx = (plan.center.lon + 180) / 360 * Math.pow(2, plan.z), my = (1 - Math.log(Math.tan(lat) + 1 / Math.cos(lat)) / Math.PI) / 2 * Math.pow(2, plan.z);
  assert.ok(Math.abs((mx - plan.tx0) * 256 / plan.W - u) < 0.5 / plan.W, 'u der Mitte');
  assert.ok(Math.abs(1 - (my - plan.ty0) * 256 / plan.H - v) < 0.5 / plan.H, 'v der Mitte');
  // Norden ist oben im Bild: -z (Norden) vergrößert v
  assert.ok(plan.v[1] < 0, 'Süd (+z) liegt im Bild unten');
  assert.ok(plan.affineError < 0.5, 'affine Abweichung ' + plan.affineError + ' m');
});

test('Karte: sehr großes Gelände bekommt eine niedrigere Zoomstufe, unbekanntes Bezugssystem gibt null', function () {
  const small = app.osmMapPlan({ w: 1000, d: 1000, originE: 500000, originN: 5400000, epsg: 25832 });
  const big = app.osmMapPlan({ w: 40000, d: 40000, originE: 500000, originN: 5400000, epsg: 25832 });
  assert.ok(big.z < small.z && big.tiles.length <= app.OSM_MAX_TILES, big.z + ' / ' + small.z);
  assert.strictEqual(app.osmMapPlan({ w: 1000, d: 1000, originE: 0, originN: 0, epsg: 12345 }), null);
  assert.strictEqual(app.osmMapPlan(null), null);
});

test('Karte: Shader färbt das Gelände nach der Karte und behält das Baugruben-Loch', function () {
  const shader = {
    uniforms: {},
    vertexShader: '#include <common>\n#include <begin_vertex>',
    fragmentShader: '#include <common>\n#include <clipping_planes_fragment>\n#include <color_fragment>'
  };
  app.mapShader(shader);
  assert.ok(shader.fragmentShader.indexOf('uniform sampler2D uMapTex') >= 0);
  assert.ok(shader.fragmentShader.indexOf('texture2D(uMapTex, muv).rgb * uMapScale') > shader.fragmentShader.indexOf('#include <color_fragment>'), 'Karte wird gegen die Überbelichtung durch die Szenenlichter abgedunkelt');
  ['uMapOn', 'uMapScale', 'uMapTex', 'uMapU', 'uMapV'].forEach(function (k) { assert.ok(shader.uniforms[k], k); });
  const both = { uniforms: {}, vertexShader: shader.vertexShader.replace(/[\s\S]*/, '#include <common>\n#include <begin_vertex>'),
                 fragmentShader: '#include <common>\n#include <clipping_planes_fragment>\n#include <color_fragment>' };
  app.pitHoleShader(both); app.mapShader(both);
  assert.ok(both.fragmentShader.indexOf('discard') > 0 && both.fragmentShader.indexOf('uMapOn') > 0);
});

/* ---------- Größengrenzen beim Einlesen von GeoTIFFs ---------- */

function fakeTiffOf(w, h, onRead) {
  return {
    fromArrayBuffer: function () {
      return Promise.resolve({
        getImage: function () {
          return Promise.resolve({
            getWidth: function () { return w; }, getHeight: function () { return h; },
            readRasters: function () { onRead(); return Promise.resolve([new Float32Array(4)]); },
            getOrigin: function () { return [0, 0]; }, getResolution: function () { return [1, 1]; },
            getFileDirectory: function () { return {}; }, getGeoKeys: function () { return { ProjectedCSTypeGeoKey: 25832 }; }
          });
        }
      });
    }
  };
}

test('GeoTIFF: Dateien über 1 GB oder zusammen über 2 GB werden vor dem Lesen abgelehnt', function () {
  app.checkTiffFiles([{ name: 'a.tif', size: 50e6 }, { name: 'b.tif', size: 900e6 }]);
  assert.throws(function () { app.checkTiffFiles([{ name: 'gross.tif', size: 1.9e9 }]); },
    function (e) { return /gross\.tif/.test(e.message) && /1\.9 GB/.test(e.message) && /gdal_translate/.test(e.message); });
  assert.throws(function () { app.checkTiffFiles([{ name: 'a', size: 900e6 }, { name: 'b', size: 900e6 }, { name: 'c', size: 900e6 }]); },
    function (e) { return /zusammen/.test(e.message); });
  app.checkTiffFiles([{ name: 'ohne-groesse.tif' }]);
});

test('GeoTIFF: zu große Kachel wird nach den Kopfdaten abgelehnt, ohne das Raster zu entpacken', async function () {
  let reads = 0;
  global.GeoTIFF = fakeTiffOf(20000, 6000, function () { reads++; });      // 120 Mio. Pixel
  await assert.rejects(app.readTiffTile(new ArrayBuffer(0), 'bev.tif'),
    function (e) { return /120 Mio\./.test(e.message) && /gdal_translate/.test(e.message); });
  assert.strictEqual(reads, 0, 'readRasters darf nicht aufgerufen werden');
  global.GeoTIFF = fakeTiffOf(8000, 8000, function () { reads++; });       // 64 Mio. Pixel: erlaubt
  const t = await app.readTiffTile(new ArrayBuffer(0), 'ok.tif');
  assert.strictEqual(t.W, 8000);
  assert.strictEqual(reads, 1);
  delete global.GeoTIFF;
});

test('GeoTIFF: die Gesamtgrenze für mehrere Kacheln greift, bevor die dritte entpackt wird', async function () {
  let reads = 0;
  global.GeoTIFF = fakeTiffOf(8000, 8000, function () { reads++; });       // je 64 Mio., Grenze gesamt 150 Mio.
  await assert.rejects(app.readTiffTiles([
    { buffer: new ArrayBuffer(0), name: 'k1.tif' }, { buffer: new ArrayBuffer(0), name: 'k2.tif' }, { buffer: new ArrayBuffer(0), name: 'k3.tif' }]),
    function (e) { return /k3\.tif/.test(e.message) && /192 Mio\./.test(e.message); });
  assert.strictEqual(reads, 2);
  delete global.GeoTIFF;
});

/* Künstliches BEV-Raster: 50001 x 50001 Pixel in EPSG:3035, Zellwert = Spalte + Zeile / 1000 (so verrät jeder Wert seine Lage).
   fromBlob liefert nur das angeforderte Fenster; reads zählt die Aufrufe von readRasters, windows merkt sich die Fenster. */
function fakeBevTiff(state) {
  const W = 50001, H = 50001;
  return {
    fromBlob: function () {
      return Promise.resolve({
        getImage: function () {
          return Promise.resolve({
            getWidth: function () { return W; }, getHeight: function () { return H; },
            getOrigin: function () { return [4749999.5, 2850000.5, 0]; }, getResolution: function () { return [1, -1, 0]; },
            getFileDirectory: function () { return { GDAL_NODATA: '-9999' }; }, getGeoKeys: function () { return { ProjectedCSTypeGeoKey: state.epsg || 3035 }; },
            readRasters: function (o) {
              state.reads = (state.reads || 0) + 1;
              const w = o && o.window ? o.window : [0, 0, W, H];
              state.windows = (state.windows || []).concat([w]);
              const cw = w[2] - w[0], ch = w[3] - w[1], band = new Float32Array(cw * ch);
              for (let r = 0; r < ch; r++) for (let c = 0; c < cw; c++) band[r * cw + c] = (w[0] + c) + (w[1] + r) / 1000;
              return Promise.resolve([band]);
            }
          });
        }
      });
    }
  };
}

test('GeoTIFF-Ausschnitt: nur das Fenster um den Pin wird gelesen, Ursprung und Zellwerte stimmen (BEV-Kachel, EPSG:3035)', async function () {
  const st = {};
  global.GeoTIFF = fakeBevTiff(st);
  const blob = { size: 7.9e9 };
  const wien = { lon: 16.3725, lat: 48.2082 };
  const t = await app.readTiffTileWindow(blob, 'ALS_DTM.tif', { lon: wien.lon, lat: wien.lat, size: 1000 }, 0);
  assert.strictEqual(st.reads, 1);
  assert.ok(t.W >= 1000 && t.W <= 1004 && t.H >= 1000 && t.H <= 1004, t.W + ' x ' + t.H);
  assert.strictEqual(t.windowed, true);
  assert.strictEqual(t.epsg, 3035);
  assert.strictEqual(t.nodata, -9999);
  // die Mitte des Fensters ist der Pin: Rechtswert 4794184.34, Hochwert 2808731.08 (gdaltransform)
  const cx = t.originX + t.W / 2 * t.resX, cy = t.originY - t.H / 2 * t.resY;
  assert.ok(Math.abs(cx - 4794184.34) < 3 && Math.abs(cy - 2808731.08) < 3, cx + ' / ' + cy);
  // Zellwert = Spalte + Zeile/1000 der GANZEN Datei: das zeigt, dass Ursprung und Fenster zusammenpassen
  const w = st.windows[0];
  assert.strictEqual(t.band[0], w[0] + w[1] / 1000);
  assert.ok(Math.abs(t.originX - (4749999.5 + w[0])) < 1e-9 && Math.abs(t.originY - (2850000.5 - w[1])) < 1e-9);
  const col = Math.round((4794184.34 - t.originX) / t.resX - 0.5), row = Math.round((t.originY - 2808731.08) / t.resY - 0.5);
  assert.strictEqual(Math.floor(t.band[row * t.W + col]), 44184 + 0 * 1, 'Spalte des Pins in der Datei (4794184 - 4749999.5 = 44184.5)');
  delete global.GeoTIFF;
});

test('GeoTIFF-Ausschnitt: Rechteck in Länge/Breite, Ort außerhalb der Datei, zu großer Ausschnitt, ohne Ort, unbekanntes Bezugssystem', async function () {
  const st = {};
  global.GeoTIFF = fakeBevTiff(st);
  const blob = { size: 7.9e9 };
  const r = await app.readTiffTileWindow(blob, 'k.tif', { w: 16.36, e: 16.38, s: 48.20, n: 48.215 }, 0);
  assert.ok(r.W > 1400 && r.W < 1800 && r.H > 1600 && r.H < 1900, 'umschließender Kasten des gedrehten Rechtecks: ' + r.W + ' x ' + r.H);
  // Salzburg liegt nicht in dieser Kachel
  assert.strictEqual(await app.readTiffTileWindow(blob, 'k.tif', { lon: 13.055, lat: 47.8095, size: 1000 }, 0), null);
  // 50 km x 50 km sind 2,5 Mrd. Pixel
  await assert.rejects(app.readTiffTileWindow(blob, 'k.tif', { w: 15.9, e: 16.4, s: 48.15, n: 48.55 }, 0), /Mio\./);
  // ohne Ausschnitt und riesig: Hinweis auf die Karte, nichts gelesen
  const before = st.reads;
  await assert.rejects(app.readTiffTileWindow(blob, 'k.tif', null, 0), /Wähle zuerst auf der Karte einen Ort/);
  assert.strictEqual(st.reads, before, 'nichts entpackt');
  global.GeoTIFF = fakeBevTiff({ epsg: 12345 });
  await assert.rejects(app.readTiffTileWindow(blob, 'k.tif', { lon: 16.37, lat: 48.2, size: 1000 }, 0), /EPSG:12345/);
  delete global.GeoTIFF;
});

test('GeoTIFF-Ausschnitt: mehrere Dateien - nur die, in denen der Ort liegt, zählen; liegt er in keiner, kommt eine Meldung', async function () {
  const st = {};
  global.GeoTIFF = fakeBevTiff(st);
  const blob = { size: 7.9e9 };
  const win = { lon: 16.3725, lat: 48.2082, size: 1000 };
  const tiles = await app.readTiffTiles([{ blob: blob, name: 'a.tif', window: win }, { blob: blob, name: 'b.tif', window: { lon: 13.055, lat: 47.8095, size: 1000 } }]);
  assert.strictEqual(tiles.length, 1);
  assert.strictEqual(tiles[0].name, 'a.tif');
  await assert.rejects(app.readTiffTiles([{ blob: blob, name: 'x.tif', window: { lon: 13.055, lat: 47.8095, size: 1000 } }]), /keiner der Datei|in keiner/);
  // bis zum fertigen Gelände: Beschriftung nennt den Ausschnitt, Bezugssystem EPSG:3035, Größe etwa 1 km
  const ter = app.gridTiles(tiles, 1400);
  assert.ok(/Ausschnitt 100\d×100\d px/.test(ter.label), ter.label);
  assert.strictEqual(ter.epsg, 3035);
  assert.ok(ter.w >= 1000 && ter.w <= 1004 && ter.d >= 1000 && ter.d <= 1004, ter.w + ' x ' + ter.d);
  assert.ok(ter.zmax > 44000, 'Höhen sind die Zellwerte der künstlichen Datei');
  delete global.GeoTIFF;
});

/* ---------- XYZ-Textdateien ---------- */

function xyzBuf(text) { return new Uint8Array(Buffer.from(text, 'utf8')); }

test('XYZ: Kopfzeile, CRLF, Tabulator, Komma, Semikolon und Exponent werden gelesen, Textzeilen übersprungen', function () {
  const p = app.parseXyz(xyzBuf('Rechts Hoch Hoehe\r\n500000.5\t5400000.5\t100.25\r\n500001.5,5400000.5,101\r\n\r\n500002.5;5400000.5;1.5e2\r\n# Kommentar\r\n  500003.5   5400000.5   -2.5  \r\n'), 'a.xyz');
  assert.strictEqual(p.n, 4);
  assert.deepStrictEqual([p.xs[0], p.ys[0], p.zs[0]], [500000.5, 5400000.5, 100.25]);
  assert.strictEqual(p.zs[2], 150);
  assert.strictEqual(p.zs[3], -2.5);
});

test('XYZ: regelmäßiges Raster wird zur Kachel - Zellmitten, Ursprung oben links, Lücken als NoData, beliebige Reihenfolge', function () {
  // 3 Spalten (Abstand 2 m) x 2 Zeilen (Abstand 1 m), Spalte für Spalte sortiert, ein Punkt fehlt
  const pts = [[500000, 5400001, 1], [500000, 5400000, 2], [500002, 5400001, 3], [500004, 5400001, 5], [500004, 5400000, 6]];
  const t = app.readXyzTile(xyzBuf(pts.map(function (q) { return q.join(' '); }).join('\n')), 'b.xyz', 25832, 0);
  assert.strictEqual(t.W, 3); assert.strictEqual(t.H, 2);
  assert.strictEqual(t.resX, 2); assert.strictEqual(t.resY, 1);
  assert.strictEqual(t.originX, 499999);          // linke Kante = erste Zellmitte - halbe Zelle
  assert.strictEqual(t.originY, 5400001.5);
  assert.deepStrictEqual(Array.from(t.band), [1, 3, 5, 2, -9999, 6]);
  assert.strictEqual(t.nodata, -9999);
  assert.strictEqual(t.epsg, 25832);
});

test('XYZ: Fehler - kein EPSG, ESRI-ASCII-Raster, Streupunkte ohne Raster, zu viele Zeilen', function () {
  assert.throws(function () { app.readXyzTile(xyzBuf('1 2 3\n2 2 3\n1 3 3\n2 3 3\n'), 'c.xyz', null, 0); }, /Bezugssystem/);
  assert.throws(function () { app.readXyzTile(xyzBuf('ncols 4\nnrows 3\nxllcorner 1\n'), 'd.xyz', 25832, 0); }, /ESRI-ASCII/);
  let txt = ''; for (let i = 0; i < 40; i++) txt += (500000 + i * 7.3 + (i * i) % 11) + ' ' + (5400000 + i * 13.1) + ' ' + i + '\n';
  assert.throws(function () { app.readXyzTile(xyzBuf(txt), 'e.xyz', 25832, 0); }, /kein regelmäßiges Raster/);
  assert.throws(function () { app.parseXyz(new Uint8Array(Buffer.alloc(app.XYZ_MAX_POINTS + 2000, 10)), 'f.xyz'); }, /Mio\. Zeilen/);
  assert.strictEqual(app.isXyzName('A.XYZ'), true);
  assert.strictEqual(app.isXyzName('kachel.tif'), false);
});

test('XYZ: zwei Kacheln werden verschmolzen und tragen den gewählten EPSG-Code, GeoTIFF und XYZ lassen sich mischen', async function () {
  const grid = function (x0, n) { let t = ''; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) t += (x0 + i + 0.5) + ' ' + (5400000 - j - 0.5) + ' ' + (100 + i + j) + '\n'; return t; };
  const items = [{ name: 'k1.xyz', buffer: xyzBuf(grid(500000, 4)).buffer }, { name: 'k2.xyz', buffer: xyzBuf(grid(500004, 4)).buffer }];
  const tiles = await app.readTiffTiles(items, 25833);
  const t = app.gridTiles(tiles, 0);
  assert.strictEqual(t.epsg, 25833);
  assert.strictEqual(Math.round(t.w), 8);
  assert.strictEqual(Math.round(t.d), 4);
  await assert.rejects(app.readTiffTiles(items, null), /Bezugssystem/);
});

/* ---------- CityJSON ---------- */

/* Ein Haus (10 x 8 m, Traufe 5 m) als BuildingPart: LoD 1.2 mit flachem Dach (6 Flächen), LoD 2.2 mit zweigeteiltem Dach (7 Flächen).
   Koordinaten ganzzahlig mit Maßstab 0,001 und Verschiebung, wie bei 3DBAG; Lage im Gelände von roadTerrain (692000 / 5336000). */
function cityJsonBox() {
  const tr = { scale: [0.001, 0.001, 0.001], translate: [692040, 5336040, 500] };
  const P = [[0, 0, 0], [10000, 0, 0], [10000, 8000, 0], [0, 8000, 0], [0, 0, 5000], [10000, 0, 5000], [10000, 8000, 5000], [0, 8000, 5000], [5000, 0, 7000], [5000, 8000, 7000]];
  const flat = [[[0, 3, 2, 1]], [[4, 5, 6, 7]], [[0, 1, 5, 4]], [[1, 2, 6, 5]], [[2, 3, 7, 6]], [[3, 0, 4, 7]]];
  const gable = [[[0, 3, 2, 1]], [[0, 1, 5, 8, 4]], [[1, 2, 6, 5]], [[2, 3, 7, 9, 6]], [[3, 0, 4, 7]], [[4, 8, 9, 7]], [[5, 6, 9, 8]]];
  return {
    type: 'CityJSON', version: '2.0', transform: tr, metadata: { referenceSystem: 'https://www.opengis.net/def/crs/EPSG/0/25832' },
    CityObjects: {
      'b1': { type: 'Building', children: ['b1-0'], geometry: [{ type: 'MultiSurface', lod: '0', boundaries: [[[0, 1, 2, 3]]] }] },
      'b1-0': { type: 'BuildingPart', parents: ['b1'], geometry: [
        { type: 'Solid', lod: '1.2', boundaries: [flat] }, { type: 'Solid', lod: '2.2', boundaries: [gable] } ] },
      'relief': { type: 'TINRelief', geometry: [{ type: 'MultiSurface', lod: '2', boundaries: [[[0, 1, 2]]] }] }
    },
    vertices: P
  };
}

test('CityJSON: höchste Detailstufe je Bauteil, Grundriss (LoD 0) und Gelände fallen weg, Koordinaten mit Maßstab und Verschiebung', function () {
  const rings = app.parseCityJSON(JSON.stringify(cityJsonBox()));
  assert.strictEqual(rings.length, 7, 'LoD 2.2 hat 7 Flächen (LoD 1.2: 6, LoD 0 und TINRelief zählen nicht)');
  const r0 = rings[0];                                 // Boden: 0,3,2,1
  assert.deepStrictEqual(r0.slice(0, 3), [692040, 5336040, 500]);
  assert.deepStrictEqual(r0.slice(3, 6), [692040, 5336048, 500]);
  assert.ok(Math.abs(rings[1][11] - 507) < 1e-9, 'First liegt 7 m über dem Boden: ' + rings[1][11]);
  rings.forEach(function (r) { assert.ok(r.length >= 9 && r.length % 3 === 0); });
  // nur LoD 1.2 vorhanden: dann diese
  const d = cityJsonBox(); d.CityObjects['b1-0'].geometry.pop();
  assert.strictEqual(app.parseCityJSON(JSON.stringify(d)).length, 6);
});

test('CityJSON: Löcher und Flächenart hängen am Ring, MultiSolid und MultiSurface werden gelesen', function () {
  const d = cityJsonBox();
  d.vertices.push([2000, 2000, 0], [3000, 2000, 0], [3000, 3000, 0]);
  d.CityObjects['b1-0'].geometry = [{ type: 'MultiSurface', lod: '2', boundaries: [[[0, 3, 2, 1], [10, 11, 12]]] }];
  let rings = app.parseCityJSON(JSON.stringify(d));
  assert.strictEqual(rings.length, 1, 'ein Ring, das Loch hängt daran');
  assert.strictEqual(rings[0].length, 12);
  assert.strictEqual(rings[0].holes.length, 1);
  assert.strictEqual(rings[0].holes[0].length, 9);
  assert.strictEqual(rings[0].roof, undefined, 'ohne semantics keine Angabe');
  d.CityObjects['b1-0'].geometry = [{ type: 'Solid', lod: '2', boundaries: [[[[0, 3, 2, 1]], [[4, 5, 6, 7]], [[0, 1, 5, 4]]]],
    semantics: { surfaces: [{ type: 'GroundSurface' }, { type: 'RoofSurface' }, { type: 'WallSurface' }], values: [[0, 1, 2]] } }];
  assert.deepStrictEqual(app.parseCityJSON(JSON.stringify(d)).map(function (r) { return r.roof; }), [undefined, true, false]);
  d.CityObjects['b1-0'].geometry = [{ type: 'MultiSolid', lod: 2, boundaries: [[[[[0, 3, 2, 1]], [[4, 5, 6, 7]]]], [[[[0, 1, 5, 4]]]]] }];
  rings = app.parseCityJSON(JSON.stringify(d));
  assert.strictEqual(rings.length, 3, 'zwei Solids mit 2 und 1 Flächen');
});

test('CityJSON: CityJSONSeq (eine Zeile je Gebäude) und die Merkmalsliste der 3DBAG-Schnittstelle', function () {
  const d = cityJsonBox();
  const head = { type: 'CityJSON', version: '2.0', transform: d.transform, metadata: d.metadata, CityObjects: {}, vertices: [] };
  const f1 = { type: 'CityJSONFeature', id: 'b1', CityObjects: d.CityObjects, vertices: d.vertices };
  const f2 = { type: 'CityJSONFeature', id: 'b2', CityObjects: { x: { type: 'Building', geometry: [{ type: 'MultiSurface', lod: '2', boundaries: [[[0, 1, 2, 3]]] }] } }, vertices: [[0, 0, 0], [4000, 0, 0], [4000, 4000, 0], [0, 4000, 0]] };
  const seq = [head, f1, f2].map(function (o) { return JSON.stringify(o); }).join('\n') + '\n';
  const rings = app.parseCityJSON(seq);
  assert.strictEqual(rings.length, 8, '7 + 1');
  assert.deepStrictEqual(rings[7].slice(0, 3), [692040, 5336040, 500], 'Zeile 2 nutzt den Maßstab der ersten Zeile');
  const api = { type: 'FeatureCollection-ähnlich', metadata: { transform: d.transform, referenceSystem: 'x' }, features: [f1, f2] };
  assert.strictEqual(app.parseCityJSON(JSON.stringify(api)).length, 8, 'features-Liste mit transform in metadata');
});

test('CityJSON: Fehler - kein JSON, keine Gebäudeflächen; mergeCityGML erkennt CityJSON und CityGML an der ersten Zeichenfolge', function () {
  assert.throws(function () { app.parseCityJSON('{ nope'); }, /kein gültiges CityJSON/);
  assert.throws(function () { app.parseCityJSON('[1, 2]'); }, /kein gültiges CityJSON|Keine Gebäudeflächen/);
  const d = cityJsonBox(); d.CityObjects['b1-0'].geometry = []; delete d.CityObjects['relief'];
  assert.throws(function () { app.parseCityJSON(JSON.stringify(d)); }, /Keine Gebäudeflächen/);
  const m = app.mergeCityGML([{ name: 'kachel.city.json', text: JSON.stringify(cityJsonBox()) }]);
  assert.strictEqual(m.rings.length, 7);
  assert.strictEqual(m.files, 1);
  const bad = app.mergeCityGML([{ name: 'a.json', text: JSON.stringify(cityJsonBox()) }, { name: 'b.json', text: '{ kaputt' }]);
  assert.strictEqual(bad.failed.length, 1);
});

test('CityJSON: die Ringe laufen durch dieselbe Dreiecks- und Vorschaukette wie CityGML', function () {
  roadTerrain(0);
  const rings = app.parseCityJSON(JSON.stringify(cityJsonBox()));
  const res = app.triangulateBuildingRings(rings);
  assert.ok(res.used === 7 && res.skipped === 0, JSON.stringify({ u: res.used, s: res.skipped }));
  assert.ok(res.triangles.length >= 8);
  const mesh = app.buildBuildingsMesh(rings);
  assert.ok(mesh.userData.faces >= 7);
});

/* ---------- Standortsuche ---------- */

const photonSample = { features: [
  { geometry: { coordinates: [11.5771547, 48.1366223] }, properties: { name: 'Marienplatz', street: undefined, postcode: '80331', city: 'München', state: 'Bayern', countrycode: 'DE' } },
  { geometry: { coordinates: [11.5759, 48.137] }, properties: { name: 'Marienplatz', postcode: '80331', city: 'München', state: 'Bayern', countrycode: 'DE' } },
  { geometry: { coordinates: [8.5, 47.3] }, properties: { name: 'Marienplatz', city: 'Zürich', state: 'Zürich', countrycode: 'CH' } },
  { geometry: { coordinates: [11.39, 47.26] }, properties: { street: 'Maria-Theresien-Straße', housenumber: '4', postcode: '6020', city: 'Innsbruck', state: 'Tirol', countrycode: 'AT' } }
] };

test('Standortsuche: Photon-Antwort wird zu Vorschlägen - nur Deutschland und Österreich, ohne Doppelte, mit Adresse und Ort', function () {
  const r = app.parsePhoton(photonSample);
  assert.strictEqual(r.length, 2, JSON.stringify(r.map(function (x) { return x.main; })));
  assert.strictEqual(r[0].main, 'Marienplatz');
  assert.strictEqual(r[0].sub, '80331 München, Bayern');
  assert.strictEqual(r[0].state, 'Bayern');
  assert.ok(Math.abs(r[0].lat - 48.1366223) < 1e-9 && Math.abs(r[0].lon - 11.5771547) < 1e-9);
  assert.strictEqual(r[1].main, 'Maria-Theresien-Straße 4');
  assert.strictEqual(r[1].country, 'AT');
  assert.deepStrictEqual(app.parsePhoton(null), []);
});

test('Standortsuche: photonSearch fragt nur mit Suchtext, Sprache, Rahmen und Grenze - und bricht bei Fehlern ab', async function () {
  const calls = [];
  global.fetch = function (url, opt) { calls.push(url); return Promise.resolve({ ok: true, json: function () { return Promise.resolve(photonSample); } }); };
  const r = await app.photonSearch('Marienplatz München');
  assert.strictEqual(r.length, 2);
  assert.strictEqual(calls.length, 1);
  assert.ok(calls[0].indexOf('https://photon.komoot.io/api/?q=Marienplatz%20M%C3%BCnchen') === 0, calls[0]);
  assert.ok(/lang=de/.test(calls[0]) && /limit=10/.test(calls[0]) && /bbox=/.test(calls[0]));
  global.fetch = function () { return Promise.resolve({ ok: false, status: 429 }); };
  await assert.rejects(app.photonSearch('x'), /429/);
  delete global.fetch;
});

test('Standortsuche: Stadtstaaten - Berlin, Hamburg und Wien ohne state-Feld, Bremen als "Freie Hansestadt Bremen"', function () {
  const mk = function (name, city, state, cc) { return { geometry: { coordinates: [10, 52] }, properties: { name: name, city: city, state: state, countrycode: cc } }; };
  const r = app.parsePhoton({ features: [
    mk('Alexanderplatz', 'Berlin', undefined, 'DE'), mk('Rathausmarkt', 'Hamburg', undefined, 'DE'),
    mk('Marktplatz', 'Bremen', 'Freie Hansestadt Bremen', 'DE'), mk('Stephansplatz', 'Wien', undefined, 'AT'),
    mk('Marienplatz', 'München', 'Freistaat Bayern', 'DE')] });
  assert.deepStrictEqual(r.map(function (x) { return x.state; }), ['Berlin', 'Hamburg', 'Bremen', 'Wien', 'Bayern']);
  assert.strictEqual(app.parsePhoton({ features: [mk('Hauptbahnhof', 'Bremerhaven', undefined, 'DE')] })[0].state, 'Bremen');
  assert.strictEqual(r[0].sub, 'Berlin', 'Stadt und Land nicht doppelt');
  assert.ok(app.geoSourcesFor(r[0]) && app.geoSourcesFor(r[1]) && app.geoSourcesFor(r[2]) && app.geoSourcesFor(r[3]), 'für Stadtstaaten gibt es Quellen');
  assert.strictEqual(app.geoSourcesFor(r[3]).region, 'Wien');
  assert.strictEqual(app.normalizeState('', 'Dresden', 'DE'), '');
});

test('Standortsuche: Namensstamm und Treffer-Prüfung - "Ohetalbrücke" wird zu "Ohetal", Teilwörter passen', function () {
  assert.strictEqual(app.addrStem('Ohetalbrücke'), 'Ohetal');
  assert.strictEqual(app.addrStem('Ohetalbruecke Grafenau'), 'Ohetal Grafenau');
  assert.strictEqual(app.addrStem('Marienstraße'), 'Marien');
  assert.strictEqual(app.addrStem('Brücke'), null, 'zu kurz zum Abschneiden');
  assert.strictEqual(app.addrStem('Marienplatz'), 'Marien');
  assert.strictEqual(app.addrStem('München'), null);
  assert.strictEqual(app.addrNorm('Straße Ä'), 'strasse a');
  assert.strictEqual(app.addrHasMatch([{ main: 'Ohrntalbrücke', sub: 'Öhringen' }], 'Ohetalbrücke'), false);
  assert.strictEqual(app.addrHasMatch([{ main: 'Marienplatz', sub: '80331 München, Bayern' }], 'Marienplatz Münch'), true);
  assert.strictEqual(app.addrHasMatch([], 'x'), false);
});

test('Standortsuche: Koordinaten werden erkannt - Breite/Länge in mehreren Schreibweisen, UTM mit Zone oder EPSG, Gauß-Krüger, Gelände-Bezugssystem', function () {
  const near = function (c, lat, lon) { return c && Math.abs(c.lat - lat) < 1e-3 && Math.abs(c.lon - lon) < 1e-3; };
  ['48.1366, 11.5771', '48.1366 11.5771', '48,1366; 11,5771', '11.5771 48.1366', '48.1366° N, 11.5771° E'].forEach(function (q) {
    assert.ok(near(app.parseCoordinates(q), 48.1366, 11.5771), q);
  });
  assert.ok(near(app.parseCoordinates('32 692000 5336000'), 48.148, 11.581), 'UTM mit Zone');
  assert.strictEqual(app.parseCoordinates('EPSG:25832 692000 5336000').epsg, 25832);
  assert.ok(near(app.parseCoordinates('UTM 33N 380000 5800000'), 52.337, 13.239), 'UTM 33');
  assert.strictEqual(app.parseCoordinates('3500000 5400000').epsg, 31467, 'Gauß-Krüger Streifen 3');
  assert.strictEqual(app.parseCoordinates('692000 5336000'), null, 'ohne Zone und ohne Gelände unklar');
  assert.strictEqual(app.parseCoordinates('692000 5336000', 25832).epsg, 25832, 'Bezugssystem des Geländes');
  ['abc', '12 34', '', '48.1 11.5 3', '0 0', '10, 120'].forEach(function (q) { assert.strictEqual(app.parseCoordinates(q), null, q); });
  assert.strictEqual(app.parseCoordinates('48.1366, 11.5771.5'), null);
});

test('Standortsuche: photonReverse liefert Land, Bundesland und Ort, bei leerem Ergebnis null', async function () {
  const calls = [];
  global.fetch = function (url) { calls.push(url); return Promise.resolve({ ok: true, json: function () { return Promise.resolve({ features: [{ properties: { countrycode: 'de', state: 'Bayern', city: 'Perlesreut', postcode: '94157' } }] }); } }); };
  const r = await app.photonReverse(48.7844, 13.4717);
  assert.deepStrictEqual(r, { country: 'DE', state: 'Bayern', city: 'Perlesreut', postcode: '94157' });
  assert.ok(calls[0].indexOf('https://photon.komoot.io/reverse?lon=13.4717&lat=48.7844') === 0, calls[0]);
  global.fetch = function () { return Promise.resolve({ ok: true, json: function () { return Promise.resolve({ features: [] }); } }); };
  assert.strictEqual(await app.photonReverse(0, 0), null);
  delete global.fetch;
});

test('Standortsuche: Datenquellen je Land - alle 16 Länder, Links stehen in der README-Tabelle, Österreich mit Bund', function () {
  const fs = require('fs');
  const readme = fs.readFileSync(require('path').join(__dirname, '../README.md'), 'utf8');
  const states = Object.keys(app.GEO_ENTRIES);
  assert.strictEqual(states.length, 16);
  // README nennt die Hauptlinks; Ausnahmen sind Tiefenlinks, die nur hier stehen
  const onlyHere = ['https://data.geobasis-bb.de/geobasis/daten/dgm/', 'https://data.geobasis-bb.de/geobasis/daten/dgm/tif/'];
  states.forEach(function (st) {
    const e = app.GEO_ENTRIES[st];
    [e.dem, e.bldg].forEach(function (x) {
      if (x && onlyHere.indexOf(x.url) < 0) assert.ok(readme.indexOf(x.url) >= 0, st + ': ' + x.url + ' fehlt in der README');
    });
  });
  const by = app.geoSourcesFor({ country: 'DE', state: 'Bayern' });
  assert.strictEqual(by.dem[0].fmt, 'tif');
  assert.ok(by.bldg[0].url.indexOf('pn=lod2') > 0);
  assert.strictEqual(app.geoSourcesFor({ country: 'DE', state: 'Hamburg' }).dem[0].fmt, 'xyz');
  const sl = app.geoSourcesFor({ country: 'DE', state: 'Saarland' });
  assert.deepStrictEqual(sl.bldg, []);
  assert.strictEqual(sl.bldgNote, 'servicesOnly');
  const wien = app.geoSourcesFor({ country: 'AT', state: 'Wien', city: 'Wien' });
  assert.strictEqual(wien.dem.length, 3);
  assert.strictEqual(wien.bldg.length, 2, 'Wien LoD2 und der Bund (BEV LoD1)');
  const tirol = app.geoSourcesFor({ country: 'AT', state: 'Tirol', city: 'Innsbruck' });
  assert.strictEqual(tirol.bldg.length, 1, 'jedes Land Österreichs bekommt das LoD1-Modell des Bundes');
  assert.strictEqual(tirol.bldg[0].url, 'https://data.bev.gv.at/geonetwork/srv/ger/catalog.search#/metadata/b7f4843a-83d1-419a-bc87-bc2aaa83976d');
  assert.strictEqual(tirol.bldg[0].note, 'atGpkg', 'GeoPackage ist nicht ladbar: der Hinweis sagt das');
  assert.strictEqual(tirol.bldgNote, null);
  assert.strictEqual(tirol.dem[tirol.dem.length - 1].note === undefined, true);
  const linz = app.geoSourcesFor({ country: 'AT', state: 'Oberösterreich', city: 'Linz' });
  assert.strictEqual(linz.bldg[0].label, 'Linz');
  assert.strictEqual(linz.bldg.length, 2, 'Linz LoD2 und der Bund');
  assert.strictEqual(app.geoSourcesFor({ country: 'CH', state: 'Zürich' }), null);
  assert.strictEqual(app.geoSourcesFor({ country: 'DE', state: 'Atlantis' }), null);
});

test('Standortsuche: Datenquellen der übrigen EU-Länder - alle 25 Länder, Links in beiden README-Tabellen, Hinweise ohne geratene Links', function () {
  const fs = require('fs'), path = require('path');
  const readmes = ['../README.md', '../README.en.md'].map(function (f) { return fs.readFileSync(path.join(__dirname, f), 'utf8'); });
  const eu = ['BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'GR', 'HU', 'IE', 'IT', 'LV', 'LT', 'LU', 'MT', 'NL', 'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE'];
  assert.deepStrictEqual(Object.keys(app.GEO_EU).sort(), eu.slice().sort(), 'alle EU-Länder außer Deutschland und Österreich');
  const seen = {};
  eu.forEach(function (cc) {
    const e = app.GEO_EU[cc];
    assert.ok(e.name, cc + ': Name');
    (e.dem || []).concat(e.bldg || []).forEach(function (x) {
      assert.ok(/^https:\/\//.test(x.url), cc + ': nur https: ' + x.url);
      assert.ok(!seen[x.url], 'doppelter Link ' + x.url);
      seen[x.url] = true;
      assert.ok(x.label, cc + ': Bezeichnung');
      readmes.forEach(function (r, i) { assert.ok(r.indexOf(x.url) >= 0, cc + ': ' + x.url + ' fehlt in README' + (i ? '.en' : '')); });
      if (x.fmt) assert.ok(['tif', 'xyz', 'laz', 'unclear'].indexOf(x.fmt) >= 0, cc + ': Format ' + x.fmt);
    });
    // ohne Link muss ein Hinweis erklären, warum
    if (!e.dem.length) assert.strictEqual(e.demNote, 'euNoOpenDem', cc);
    if (!e.bldg.length) assert.strictEqual(e.bldgNote, 'noEuBldg', cc);
    const src = app.geoSourcesFor({ country: cc, state: '', city: '' });
    assert.ok(src && src.country === cc, cc);
  });
  const nl = app.geoSourcesFor({ country: 'NL', state: 'Utrecht', city: 'Utrecht' });
  assert.strictEqual(nl.dem[0].fmt, 'tif');
  assert.strictEqual(nl.bldg[0].note, 'euBldgNotCityGml', '3DBAG ist kein CityGML');
  const lu = app.geoSourcesFor({ country: 'LU', state: '', city: 'Luxembourg' });
  assert.strictEqual(lu.bldg.length, 1);
  assert.strictEqual(app.geoSourcesFor({ country: 'bg', state: '' }).dem.length, 0, 'Kleinbuchstaben werden erkannt');
  assert.strictEqual(app.geoSourcesFor({ country: 'GB', state: '' }), null, 'nicht in der EU');
  assert.strictEqual(app.geoSourcesFor({ country: 'CH', state: 'Zürich' }), null);
  // die Zusammenfassung im README nennt alle Länder ohne Link
  ['Bulgarien', 'Griechenland', 'Litauen', 'Ungarn'].forEach(function (n) { assert.ok(readmes[0].indexOf(n) >= 0, n); });
  ['BG', 'GR', 'LT', 'HU'].forEach(function (cc) { assert.deepStrictEqual(app.GEO_EU[cc].dem, [], cc + ': kein geratener Link'); });
  ['EE', 'FI', 'PL', 'BE'].forEach(function (cc) { assert.ok(app.GEO_EU[cc].bldg.length, cc + ': Gebäudemodell (LoD)'); });
  assert.strictEqual(app.GEO_EU.IE.dem[0].fmt, 'tif');
  assert.strictEqual(app.GEO_EU.HR.dem[0].note, 'servicesOnly', 'Kroatien: nur ein Webdienst');
});

test('Stadtgeoportale: eigene Tabelle GEO_CITIES - Links stehen in beiden README-Tabellen, Abgleich über Stadtname und Land', function () {
  const fs = require('fs'), path = require('path');
  const readmes = ['../README.md', '../README.en.md'].map(function (f) { return fs.readFileSync(path.join(__dirname, f), 'utf8'); });
  const seen = {};
  let links = 0;
  app.GEO_CITIES.forEach(function (c) {
    assert.ok(/^[A-Z]{2}$/.test(c.cc) && c.name && c.names.length && c.links.length, c.name);
    assert.ok(c.names.indexOf(c.name) >= 0, c.name + ': der Anzeigename steht auch bei den Schreibweisen');
    assert.ok(c.cc === 'DE' || c.cc === 'AT' || app.GEO_EU[c.cc], c.name + ': Land der Suche');
    c.links.forEach(function (l) {
      links++;
      assert.ok(/^https?:\/\//.test(l.url), c.name + ': ' + l.url);
      assert.ok(['map', 'data', '3d'].indexOf(l.kind) >= 0 && l.label, c.name + ': Art und Bezeichnung');
      assert.ok(!seen[l.url], 'doppelter Link ' + l.url);
      seen[l.url] = true;
      readmes.forEach(function (r, i) { assert.ok(r.indexOf(l.url) >= 0, c.name + ': ' + l.url + ' fehlt in README' + (i ? '.en' : '')); });
    });
  });
  assert.ok(app.GEO_CITIES.length >= 70 && links >= 100, app.GEO_CITIES.length + ' Städte, ' + links + ' Links');
  // Wien mit dem Link aus der Anfrage; Schreibweisen von Photon (deutsch, englisch, Landessprache, ohne Umlaute)
  const wien = app.cityPortalsFor({ country: 'AT', state: 'Wien', city: 'Wien' });
  assert.ok(wien && wien.links.some(function (l) { return l.url === 'https://www.wien.gv.at/ma41datenviewer/public/start.aspx'; }));
  [['CZ', 'Prag'], ['CZ', 'Praha'], ['PL', 'Warschau'], ['PL', 'Kraków'], ['IT', 'Mailand'], ['IT', 'Milano'], ['DE', 'Muenchen'], ['DE', 'München'],
   ['DK', 'København'], ['PT', 'Lissabon'], ['GR', 'Athen'], ['BE', 'Brüssel'], ['BE', 'Bruxelles'], ['NL', 'Den Haag'], ['FR', 'Paris']].forEach(function (x) {
    assert.ok(app.cityPortalsFor({ country: x[0], city: x[1] }), x.join(' '));
  });
  assert.strictEqual(app.cityPortalsFor({ country: 'AT', city: 'Hallein', state: 'Salzburg' }), null, 'das Land Salzburg ist nicht die Stadt');
  assert.strictEqual(app.cityPortalsFor({ country: 'BE', city: 'Essen' }), null, 'gleicher Name, anderes Land');
  assert.strictEqual(app.cityPortalsFor({ country: 'CH', city: 'Zürich' }), null);
  assert.strictEqual(app.cityPortalsFor({ country: 'AT', city: '' }), null);
  assert.strictEqual(app.cityPortalsFor(null), null);
  // geoSourcesFor bleibt unverändert: die Stadt ist eine eigene Tabelle
  assert.strictEqual(app.geoSourcesFor({ country: 'AT', state: 'Wien', city: 'Wien' }).country, 'AT');
});

test('Italien: der Südtiroler Link erscheint nur für Orte in der Provinz Bozen (Landkreis von Photon), sonst nicht', function () {
  const has = function (p) { return app.geoSourcesFor(p).dem.some(function (x) { return x.url.indexOf('natur-raum.provinz.bz.it') >= 0; }); };
  assert.strictEqual(has({ country: 'IT', state: 'Trentino-Südtirol', city: 'Bozen', county: 'Bozen' }), true, 'Bozen');
  assert.strictEqual(has({ country: 'IT', state: 'Trentino-Südtirol', city: 'Meran', county: 'Bolzano - Bozen' }), true, 'andere Schreibweise');
  assert.strictEqual(has({ country: 'IT', state: 'Trentino-Südtirol', city: 'Trient', county: 'Trient' }), false, 'Trentino liegt in derselben Region, aber nicht in Südtirol');
  assert.strictEqual(has({ country: 'IT', state: 'Lombardei', city: 'Mailand', county: 'Mailand' }), false);
  assert.strictEqual(has({ country: 'IT', state: 'Venetien', city: 'Venedig' }), false, 'ohne Landkreis kein Südtiroler Link');
  assert.strictEqual(has({ country: 'IT' }), false);
  const mi = app.geoSourcesFor({ country: 'IT', state: 'Lombardei', city: 'Mailand', county: 'Mailand' });
  assert.ok(mi.dem.length === 1 && mi.dem[0].url.indexOf('tinitaly') >= 0, 'TINITALY bleibt überall');
  assert.strictEqual(app.parsePhoton({ features: [{ geometry: { coordinates: [11.35, 46.5] }, properties: { name: 'Bozen', countrycode: 'IT', county: 'Bozen', state: 'Trentino-Südtirol' } }] })[0].county, 'Bozen');
});

test('Belgien: Flandern und Wallonien nur für Orte der jeweiligen Provinzen, Brüssel bekommt keinen der beiden Links', function () {
  const urls = function (state) { return app.geoSourcesFor({ country: 'BE', state: state, city: 'X' }).dem.map(function (x) { return x.label.split(' ')[0]; }).join(); };
  ['Antwerpen', 'Ostflandern', 'Westflandern', 'Flämisch-Brabant', 'Limburg'].forEach(function (st) { assert.strictEqual(urls(st), 'Flandern', st); });
  ['Hennegau', 'Lüttich', 'Namur', 'Luxemburg', 'Wallonisch-Brabant'].forEach(function (st) { assert.strictEqual(urls(st), 'Wallonien', st); });
  assert.strictEqual(urls('Liège'), 'Wallonien', 'Schreibweise der Landessprache');
  const bru = app.geoSourcesFor({ country: 'BE', state: 'Brüssel-Hauptstadt', city: 'Brüssel' });
  assert.deepStrictEqual(bru.dem, [], 'Brüssel: weder Flandern noch Wallonien');
  assert.strictEqual(bru.demNote, 'euNoOpenDem', 'stattdessen der Hinweis');
  assert.strictEqual(app.geoSourcesFor({ country: 'BE' }).dem.length, 0, 'ohne Provinz kein Link');
  // Länder ohne Teilgebiete bleiben unverändert, Italien mit Link kein Hinweis
  assert.strictEqual(app.geoSourcesFor({ country: 'IT', state: 'Lombardei', county: 'Mailand' }).demNote, null);
  assert.strictEqual(app.geoSourcesFor({ country: 'NL', state: 'Utrecht' }).dem.length, app.GEO_EU.NL.dem.length, 'Niederlande: alle Links');
});

test('Gebäudemodelle (Stichwort LoD): Estland, Polen, Finnland landesweit, Flandern nur dort; Länder ohne Modell behalten den Hinweis', function () {
  const b = function (p) { return app.geoSourcesFor(p); };
  assert.ok(b({ country: 'EE' }).bldg[0].label.indexOf('LoD2') > 0 && b({ country: 'EE' }).bldgNote === null);
  assert.ok(b({ country: 'PL' }).bldg[0].url.indexOf('geoportal.gov.pl') >= 0 && b({ country: 'PL' }).bldg[0].note === 'plLod2');
  assert.strictEqual(b({ country: 'FI' }).bldg[0].note, 'euPartial', 'Finnland: bisher nur Beispielgebiete');
  assert.strictEqual(b({ country: 'BE', state: 'Ostflandern' }).bldg.length, 1, 'Flandern: 3D GRB');
  assert.strictEqual(b({ country: 'BE', state: 'Ostflandern' }).bldgNote, null);
  assert.strictEqual(b({ country: 'BE', state: 'Lüttich' }).bldg.length, 0, 'Wallonien: kein Modell');
  assert.strictEqual(b({ country: 'BE', state: 'Lüttich' }).bldgNote, 'noEuBldg', 'dort bleibt der Hinweis');
  assert.strictEqual(b({ country: 'SK' }).bldgNote, 'noEuBldg');
  assert.ok(app.cityPortalsFor({ country: 'FR', city: 'Bordeaux' }).links.some(function (l) { return l.kind === '3d'; }), 'Bordeaux: 3D LoD2');
  assert.ok(app.cityPortalsFor({ country: 'FR', city: 'Clermont-Ferrand' }), 'Clermont-Ferrand');
  assert.ok(app.cityPortalsFor({ country: 'CZ', city: 'Prag' }).links.some(function (l) { return l.kind === '3d'; }), 'Prag: 3D-Modell');
  assert.ok(app.cityPortalsFor({ country: 'FI', city: 'Helsinki' }).links.filter(function (l) { return l.kind === '3d'; }).length === 2, 'Helsinki: Ansicht und Daten');
});

test('Standortsuche: Photon-Vorschläge aus der ganzen EU, Länder außerhalb fallen weg', function () {
  const mk = function (name, cc, city) { return { geometry: { coordinates: [5, 50] }, properties: { name: name, city: city, countrycode: cc } }; };
  const r = app.parsePhoton({ features: [mk('Dam', 'NL', 'Amsterdam'), mk('Louvre', 'fr', 'Paris'), mk('Prado', 'ES', 'Madrid'),
    mk('Bahnhofstrasse', 'CH', 'Zürich'), mk('Big Ben', 'GB', 'London'), mk('Wawel', 'PL', 'Kraków')] });
  assert.deepStrictEqual(r.map(function (x) { return x.country; }), ['NL', 'FR', 'ES', 'PL']);
});

test('Standortsuche: Koordinaten in der ganzen EU werden erkannt, außerhalb nicht', function () {
  const paris = app.parseCoordinates('48.8566 2.3522', null);
  assert.ok(paris && Math.abs(paris.lat - 48.8566) < 1e-9 && Math.abs(paris.lon - 2.3522) < 1e-9, JSON.stringify(paris));
  assert.ok(app.parseCoordinates('59.33 18.07', null), 'Stockholm');
  assert.ok(app.parseCoordinates('38.72 -9.14', null), 'Lissabon');
  assert.ok(app.parseCoordinates('35.9 14.5', null), 'Malta');
  assert.ok(app.parseCoordinates('EPSG:25830 440000 4474000', null), 'Madrid in UTM 30');
  assert.strictEqual(app.parseCoordinates('40.7 -74.0', null), null, 'New York liegt außerhalb');
  assert.strictEqual(app.parseCoordinates('0 0', null), null);
});

/* ---------- IFC-Import: Platzierung ---------- */

/* Wendet die Gruppen-Transformation (Drehung um y, Maßstab, Verschiebung) auf einen Punkt an */
function ifcApply(pl, o) {
  const c = Math.cos(pl.rotY), s = Math.sin(pl.rotY);
  return { x: pl.x + pl.scale * (c * o.x + s * o.z), y: pl.y + pl.scale * o.y, z: pl.z + pl.scale * (-s * o.x + c * o.z) };
}

test('IFC-Import: automatische Platzierung stimmt mit der Formel der IfcMapConversion überein (Drehung, Versatz, Koordinationsverschiebung)', function () {
  const terrain = { originE: 692500, originN: 5336500, zmin: 503.084 };
  const g = { E0: 692440, N0: 5336440, H0: 505, a: Math.cos(0.5), b: Math.sin(0.5), scale: 1, mapUnit: 1, projUnit: 1 };
  const coord = [-12, -3.5, 40];                    // Verschiebung der Koordinationsmatrix von web-ifc (y oben, z = -Nord)
  const pl = app.ifcAutoPlacement(g, coord, terrain);
  // ein Punkt im Gruppenformat (web-ifc-Ausgabe) -> Ingenieurkoordinaten -> Karte -> Szene
  const out = { x: 7, y: 2, z: -9 };
  const ux = out.x - coord[0], up = out.y - coord[1], uz = out.z - coord[2];
  const xi = ux, yi = -uz, zi = up;
  const E = g.E0 + g.a * xi - g.b * yi, N = g.N0 + g.b * xi + g.a * yi, H = g.H0 + zi;
  const want = { x: E - terrain.originE, y: H - terrain.zmin, z: terrain.originN - N };
  const got = ifcApply(pl, out);
  ['x', 'y', 'z'].forEach(function (k) { assert.ok(Math.abs(got[k] - want[k]) < 1e-6, k + ': ' + got[k] + ' statt ' + want[k]); });
});

test('IFC-Import: Einheiten - Millimeter-Projekt mit Scale 0.001 und Meter-Projekt mit Scale 1 geben dieselbe Lage', function () {
  const terrain = { originE: 0, originN: 0, zmin: 0 };
  const mm = app.ifcAutoPlacement({ E0: 100, N0: 200, H0: 5, a: 1, b: 0, scale: 0.001, mapUnit: 1, projUnit: 0.001 }, [0, 0, 0], terrain);
  const m = app.ifcAutoPlacement({ E0: 100, N0: 200, H0: 5, a: 1, b: 0, scale: 1, mapUnit: 1, projUnit: 1 }, [0, 0, 0], terrain);
  assert.ok(Math.abs(mm.scale - 1) < 1e-12 && Math.abs(m.scale - 1) < 1e-12);
  assert.ok(Math.abs(mm.x - m.x) < 1e-9 && Math.abs(mm.z - m.z) < 1e-9);
  // wörtlich gelesen: Millimeter-Projekt mit Scale 1 -> Faktor 1000 (das Bauwerk wird riesig, die Prüfung "außerhalb" meldet es)
  assert.ok(Math.abs(app.ifcAutoPlacement({ E0: 0, N0: 0, H0: 0, a: 1, b: 0, scale: 1, mapUnit: 1, projUnit: 0.001 }, [0, 0, 0], terrain).scale - 1000) < 1e-9);
});

test('IFC-Import: zwei Punkte am Bauwerk auf zwei Punkte im Gelände - Punkte treffen genau, Höhe von A liegt auf dem Gelände, Abstände werden gemeldet', function () {
  const p1 = { x: 3, y: 1.5, z: -2 }, p2 = { x: 12, y: 1.5, z: -6 };
  const t1 = { x: -40, z: 25 }, t2 = { x: -34, z: 14 };
  const heightAt = function (x, z) { return 7 + 0.1 * x; };
  const pl = app.ifcTwoPointPlacement(p1, p2, t1, t2, heightAt);
  const a = ifcApply(pl, p1), b = ifcApply(pl, p2);
  assert.ok(Math.abs(a.x - t1.x) < 1e-9 && Math.abs(a.z - t1.z) < 1e-9, 'A trifft');
  const lenM = Math.hypot(p2.x - p1.x, p2.z - p1.z), lenT = Math.hypot(t2.x - t1.x, t2.z - t1.z);
  // B liegt auf der Richtung von A nach B im Gelände, im Abstand des Bauwerks (Maßstab 1)
  assert.ok(Math.abs(Math.hypot(b.x - t1.x, b.z - t1.z) - lenM) < 1e-9);
  assert.ok(Math.abs((b.x - t1.x) / lenM - (t2.x - t1.x) / lenT) < 1e-9 && Math.abs((b.z - t1.z) / lenM - (t2.z - t1.z) / lenT) < 1e-9, 'Richtung stimmt');
  assert.ok(Math.abs(a.y - heightAt(t1.x, t1.z)) < 1e-9, 'Höhe von A = Gelände bei A');
  assert.ok(Math.abs(pl.distModel - lenM) < 1e-9 && Math.abs(pl.distTerrain - lenT) < 1e-9);
  assert.strictEqual(pl.scale, 1);
  // Drehung gegen den Uhrzeigersinn von oben (Norden = -z): Bauwerk-Richtung +x auf Gelände-Richtung -z (Norden) = 90 Grad
  const q = app.ifcTwoPointPlacement({ x: 0, y: 0, z: 0 }, { x: 5, y: 0, z: 0 }, { x: 0, z: 0 }, { x: 0, z: -5 }, function () { return 0; });
  assert.ok(Math.abs(q.rotY - Math.PI / 2) < 1e-9, 'rotY ' + q.rotY);
});

test('IFC-Import: Georeferenz wird aus IfcMapConversion und IfcProjectedCRS gelesen (EPSG-Code, Einheiten), ohne Georeferenz null', function () {
  const W = { IFCMAPCONVERSION: 1, IFCSIUNIT: 2 };
  const vec = function (a) { return { size: function () { return a.length; }, get: function (i) { return a[i]; } }; };
  const v = function (x) { return { value: x }; };
  const lines = {
    10: { Eastings: v(692440), Northings: v(5336440), OrthogonalHeight: v(505), XAxisAbscissa: v(1), XAxisOrdinate: v(0), Scale: v(0.001), TargetCRS: v(20) },
    20: { Name: v('EPSG:25832'), Description: v('ETRS89 / UTM 32N'), MapUnit: null },
    30: { UnitType: v('LENGTHUNIT'), Prefix: v('MILLI'), Name: v('METRE') }
  };
  const api = {
    GetLineIDsWithType: function (id, t) { return vec(t === 1 ? [10] : t === 2 ? [30] : []); },
    GetLine: function (id, eid) { return lines[eid]; }
  };
  const g = app.ifcReadGeoref(api, 1, W);
  assert.strictEqual(g.epsg, 25832);
  assert.strictEqual(g.E0, 692440); assert.strictEqual(g.scale, 0.001); assert.strictEqual(g.projUnit, 0.001); assert.strictEqual(g.mapUnit, 1);
  const none = { GetLineIDsWithType: function () { return vec([]); } };
  assert.strictEqual(app.ifcReadGeoref(none, 1, W), null);
  // Name ohne EPSG-Code: kein Code, aber die Zahlen sind da
  lines[20].Name = v('ETRS89 / UTM 32N'); lines[20].Description = null;
  assert.strictEqual(app.ifcReadGeoref(api, 1, W).epsg, null);
});

test('Gelände umrechnen: Raster liegt im Zielsystem, Höhen folgen der Lage (schräge Ebene), Ränder werden abgeschnitten', function () {
  const nx = 201, nz = 201, w = 1005, d = 1005, oe = 692000, on = 5336000;
  const plane = function (e, n) { return 500 + (e - oe) * 0.05 + (n - on) * 0.02; };
  const rel = new Float32Array(nx * nz);
  for (let iz = 0; iz < nz; iz++) for (let ix = 0; ix < nx; ix++) {
    rel[iz * nx + ix] = plane(oe - w / 2 + (ix + 0.5) * w / nx, on + d / 2 - (iz + 0.5) * d / nz) - 450;
  }
  const t = { nx: nx, nz: nz, w: w, d: d, originE: oe, originN: on, zmin: 450, zmax: 550, rel: rel, epsg: 25832, label: 'x' };
  const g = app.reprojectTerrain(t, 31468);
  assert.strictEqual(g.epsg, 31468);
  assert.strictEqual(g.srcEpsg, 25832);
  assert.ok(g.w < w && g.w > w * 0.85 && g.d < d && g.d > d * 0.85, g.w + ' x ' + g.d);
  const back = app.crsTransformer(31468, 25832);
  [[0, 0], [10, 20], [g.nx - 1, g.nz - 1], [g.nx >> 1, g.nz >> 1]].forEach(function (c) {
    const e = g.originE - g.w / 2 + (c[0] + 0.5) * g.w / g.nx, n = g.originN + g.d / 2 - (c[1] + 0.5) * g.d / g.nz;
    const p = back(e, n);
    const h = g.zmin + g.rel[c[1] * g.nx + c[0]];
    assert.ok(Math.abs(h - plane(p.e, p.n)) < 0.02, c + ': ' + h + ' / ' + plane(p.e, p.n));
  });
});

test('Gebäude: genanntes Bezugssystem aus CityGML/CityJSON, Ringe umrechnen (auch mit vertauschten Achsen)', function () {
  assert.strictEqual(app.buildingTextEpsg('<a srsName="urn:adv:crs:ETRS89_UTM32*DE_DHHN2016_NH">'), 25832);
  assert.strictEqual(app.buildingTextEpsg('<a srsName="urn:adv:crs:DE_DHDN_3GK4*DE_DHHN12_NH">'), 31468);
  assert.strictEqual(app.buildingTextEpsg('<a srsName="EPSG:5555">'), 25832);
  assert.strictEqual(app.buildingTextEpsg('{"metadata":{"referenceSystem":"https://www.opengis.net/def/crs/EPSG/0/7415"}}'), 28992);
  assert.strictEqual(app.buildingTextEpsg('<a>'), null);
  assert.strictEqual(app.buildingTextEpsg('<a srsName="EPSG:4326">'), null);
  const tr = app.crsTransformer(25832, 31468), a = tr(692000, 5336000), mid = tr(692005, 5336005);
  const out = app.reprojectRings([[692000, 5336000, 500, 692010, 5336000, 500, 692010, 5336010, 505]], 25832, 31468, mid.e, mid.n);
  assert.ok(Math.abs(out[0][0] - a.e) < 1e-6 && Math.abs(out[0][1] - a.n) < 1e-6 && out[0][8] === 505);
  const swapped = app.reprojectRings([[5336000, 692000, 500, 5336000, 692010, 500, 5336010, 692010, 505]], 25832, 31468, mid.e, mid.n);
  assert.ok(Math.abs(swapped[0][0] - a.e) < 1e-6 && Math.abs(swapped[0][1] - a.n) < 1e-6);
});

test('IFC ohne Georeferenz: Landeskoordinaten in der Datei, die im Gelände liegen, platzieren es; sonst Hinweis auf die Gauß-Krüger-Zone', function () {
  const bbox = { minX: -5, maxX: 5, minY: 0, maxY: 6, minZ: -4, maxZ: 4 };
  const terrain = { originE: 4468000, originN: 5333000, zmin: 500, w: 1000, d: 1000 };
  // Verschiebung der web-ifc-Koordinationsmatrix: Datei = Netz - coord (x Ost, y Höhe, -z Nord)
  const pl = app.ifcRawPlacement(bbox, [-4468100, -510, 5333050], terrain);
  assert.ok(pl && Math.abs(pl.x - 100) < 1e-6 && Math.abs(pl.y - 10) < 1e-6 && Math.abs(pl.z + 50) < 1e-6, JSON.stringify(pl));
  assert.strictEqual(app.ifcRawPlacement(bbox, [0, 0, 0], terrain), null);
  assert.strictEqual(app.ifcRawPlacement(bbox, [-4468100, -510, 5333050], { originE: 692000, originN: 5336000, zmin: 500, w: 1000, d: 1000 }), null);
  assert.strictEqual(app.ifcGuessGk(bbox, [-4468100, -510, 5333050]), 31468);
  assert.strictEqual(app.ifcGuessGk(bbox, [0, 0, 0]), null);
  assert.strictEqual(app.ifcGuessGk(bbox, [-692000, 0, 5336000]), null);
});

test('Alte Gauß-Krüger-Nummern (31462 bis 31465, 5676 bis 5679) gelten wie 31466 bis 31469', function () {
  assert.deepStrictEqual([31462, 31463, 31464, 31465, 5676, 5677, 5678, 5679, 25832, null].map(app.canonicalEpsg),
    [31466, 31467, 31468, 31469, 31466, 31467, 31468, 31469, 25832, null]);
  const a = app.crsTransformer(31463, 25832)(3479000, 5371775), b = app.crsTransformer(31467, 25832)(3479000, 5371775);
  assert.ok(Math.abs(a.e - b.e) < 1e-9 && Math.abs(a.n - b.n) < 1e-9);
  assert.strictEqual(app.buildingTextEpsg('<a srsName="EPSG:31463">'), 31467);
});

test('Mehrere IFC-Dateien: ein Modell, jede an ihrem Platz (Georeferenz oder Dateikoordinaten); anderes System und weit Entferntes bleibt weg', function () {
  const box = function () { return { minX: -5, maxX: 5, minY: -2, maxY: 2, minZ: -3, maxZ: 3 }; };
  // Datei = Netz - coord: Mitte bei (E, N, H)
  const part = function (name, e, n, h, georef) {
    return { name: name, group: new THREE.Group(), coord: [-e, -h, n], bbox: box(), triangles: 10, georef: georef };
  };
  const geo = function (epsg) { return { E0: 0, N0: 0, H0: 0, a: 1, b: 0, scale: 1, mapUnit: 1, projUnit: 1, epsg: epsg }; };
  const one = part('a', 3479000, 5371000, 400, null);
  assert.strictEqual(app.ifcCombine([one]).model, one, 'eine Datei bleibt wie sie ist');
  const res = app.ifcCombine([part('unter', 3479000, 5371000, 400, geo(31467)), part('ueber', 3479100, 5371050, 430, null),
    part('anders', 3479000, 5371000, 400, geo(25832)), part('lokal', 0, 0, 0, null)]);
  assert.strictEqual(res.used, 2);
  assert.deepStrictEqual(res.skipped.map(function (x) { return x.name + ':' + x.why; }), ['anders:crs', 'lokal:far']);
  const m = res.model;
  assert.strictEqual(m.group.children.length, 2);
  assert.strictEqual(m.triangles, 20);
  assert.strictEqual(m.georef.epsg, 31467);
  // Auf ein Gelände gesetzt, stehen beide an ihren Landeskoordinaten
  const terrain = { originE: 3479000, originN: 5371000, zmin: 380 };
  const pl = app.ifcRawPlacement(m.bbox, m.coord, Object.assign({ w: 2000, d: 2000 }, terrain));
  const sec = m.group.children[1].position;
  assert.ok(pl && Math.abs(pl.x + sec.x - 100) < 1e-6 && Math.abs(pl.y + sec.y - 50) < 1e-6 && Math.abs(pl.z + sec.z + 50) < 1e-6, JSON.stringify([pl, sec]));
  assert.ok(Math.abs(m.bbox.maxX - 105) < 1e-6 && Math.abs(m.bbox.minZ + 53) < 1e-6);
});

test('Mitte ohne Ausreißer: ein winziges Teil weit weg zählt nicht, ein normales Modell behält seine Box', function () {
  const main = new Float32Array(3000 * 3);
  for (let i = 0; i < 3000; i++) { main[i * 3] = i % 100; main[i * 3 + 1] = 400 + (i % 60); main[i * 3 + 2] = i % 20; }
  const normal = { minX: 0, maxX: 99, minY: 400, maxY: 459, minZ: 0, maxZ: 19 };
  assert.strictEqual(app.ifcCoreBox([main], normal), normal);
  const stray = new Float32Array([600, 0, 5, 600, 0.1, 5, 600, 0, 5.1]);
  const core = app.ifcCoreBox([main, stray], { minX: 0, maxX: 600, minY: 0, maxY: 459, minZ: 0, maxZ: 19 });
  assert.ok(core.minY >= 400 && core.maxX <= 99, JSON.stringify(core));
});

test('IFC-Netze in Raumblöcken: nahe Bauteile teilen sich ein Netz, ferne nicht, sehr große bekommen ein eigenes', function () {
  const at = function (x, size) { return new Float32Array([x, 0, 0, x + size, 1, 1]); };
  assert.strictEqual(app.ifcChunkKey(at(1, 2), 0), app.ifcChunkKey(at(10, 3), 1));
  assert.notStrictEqual(app.ifcChunkKey(at(1, 2), 0), app.ifcChunkKey(at(200, 2), 1));
  assert.strictEqual(app.ifcChunkKey(at(0, 120), 7), 'big7');
});

/* zwei Würfel (2 m Kante, geschlossen) und eine offene Fläche in einem Netz, wie beim IFC-Import */
function ifcCubePart() {
  const faces = [[0,2,1],[0,3,2],[4,5,6],[4,6,7],[0,1,5],[0,5,4],[1,2,6],[1,6,5],[2,3,7],[2,7,6],[3,0,4],[3,4,7]];
  const corners = [[0,0,0],[2,0,0],[2,2,0],[0,2,0],[0,0,2],[2,0,2],[2,2,2],[0,2,2]];
  const pos = [], idx = [];
  [0, 10].forEach(function (shift, n) { corners.forEach(function (c) { pos.push(c[0] + shift, c[1], c[2]); }); faces.forEach(function (f) { idx.push(f[0] + n * 8, f[1] + n * 8, f[2] + n * 8); }); });
  idx.push(0, 1, 2);                                          // offene Fläche
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  g.setIndex(new THREE.BufferAttribute(new Uint32Array(idx), 1));
  const mesh = new THREE.Mesh(g, new THREE.MeshLambertMaterial({}));
  mesh.userData.ranges = [{ end: 12, id: 1 }, { end: 24, id: 2 }, { end: 25, id: 3 }];
  const group = new THREE.Group();
  group.add(mesh);
  return { group: group, mesh: mesh };
}

test('IFC-Mengen: Volumen nur geschlossener Körper, Oberfläche, Maßstab; Isolieren zeigt nur die gewählten und stellt wieder her', function () {
  const p = ifcCubePart();
  const q = app.ifcGeometryQuantities(p, new Set([1, 2, 3]), 1);
  assert.strictEqual(q.count, 3);
  assert.strictEqual(q.closed, 2);
  assert.ok(Math.abs(q.volume - 16) < 1e-6 && Math.abs(q.area - (24 + 24 + 2)) < 1e-6, JSON.stringify(q));
  assert.ok(Math.abs(app.ifcGeometryQuantities(p, new Set([2]), 0.5).volume - 1) < 1e-6);
  app.ifcIsolate(p, new Set([2]));
  assert.strictEqual(p.group.children.length, 1);
  const sub = p.group.children[0];
  assert.ok(sub !== p.mesh && sub.userData.ranges.length === 1 && sub.userData.ranges[0].id === 2 && sub.userData.ranges[0].end === 12);
  assert.deepStrictEqual(app.ifcElementIds(p).sort(), [1, 2, 3], 'die vollen Netze zählen weiter');
  app.ifcRestore(p);
  assert.ok(p.group.children.length === 1 && p.group.children[0] === p.mesh);
});

test('IFC-Filter: Vergleich je Attribut, Mengen aus der IFC summieren', function () {
  const info = function (vol, fam) {
    return { type: 'IFCCOLUMN', name: 'S', material: 'Beton', container: 'EG', rows: [['objType', 'Stütze:30x30'], ['typeName', '30x30']],
      sets: [{ name: 'Qto', quantity: true, rows: [['NetVolume', String(vol), vol]] }, { name: 'Pset', quantity: false, rows: [['Familie', fam, null], ['Länge', '3', 3], ['Nummer', '7', 7]] }] };
  };
  const a = info(1.5, 'A'), b = info(2.5, 'B');
  assert.ok(app.ifcMatches(a, 'x.ifc', { kind: 'class', value: 'IFCCOLUMN' }));
  assert.ok(app.ifcMatches(a, 'x.ifc', { kind: 'objType', value: 'Stütze:30x30' }));
  assert.ok(app.ifcMatches(a, 'x.ifc', { kind: 'file', value: 'x.ifc' }));
  assert.ok(app.ifcMatches(a, 'x.ifc', { kind: 'prop', set: 'Pset', name: 'Familie', value: 'A' }));
  assert.ok(!app.ifcMatches(b, 'x.ifc', { kind: 'prop', set: 'Pset', name: 'Familie', value: 'A' }));
  const sums = app.ifcSumQuantities([a, b]);
  assert.deepStrictEqual(sums.map(function (s) { return s.label + '=' + s.sum + '/' + s.n; }), ['Pset · Länge=6/2', 'Qto · NetVolume=4/2']);
});

test('UTM-Zone am Pin: nach dem Bundesland (BE, BB, MV, SN in 33, sonst 32), außerhalb Deutschlands nach dem Längengrad', function () {
  const z = function (state, lon, country) { return app.placeUtmZone({ country: country || 'DE', state: state }, lon); };
  assert.strictEqual(z('Sachsen', 12.37), 33);
  assert.strictEqual(z('Mecklenburg-Vorpommern', 11.2), 33, 'westlich von 12 Grad');
  assert.strictEqual(z('Brandenburg', 11.4), 33);
  assert.strictEqual(z('Sachsen-Anhalt', 12.24), 32, 'östlich von 12 Grad');
  assert.strictEqual(z('Bayern', 13.46), 32);
  assert.strictEqual(z('Thüringen', 12.1), 32);
  assert.strictEqual(z('Berlin', 13.4), 33);
  assert.strictEqual(z('', 12.4), 33, 'Land noch unbekannt: Längengrad');
  assert.strictEqual(z('Tirol', 11.4, 'AT'), 32);
  assert.strictEqual(app.placeUtmZone(null, 8.4), 32);
});

test('DXF: Höhenlinien einer schrägen Ebene liegen an der richtigen Stelle, als ein Zug je Höhe', function () {
  const nx = 11, nz = 6, values = new Float64Array(nx * nz);
  for (let iz = 0; iz < nz; iz++) for (let ix = 0; ix < nx; ix++) values[iz * nx + ix] = 100 + ix * 0.3;     // 100 … 103
  const lines = app.contourLines(values, nx, nz, 1, function (ix, iz) { return [ix * 10, iz * 10]; });
  assert.deepStrictEqual(lines.map(function (l) { return l.level; }), [101, 102, 103], 'die tiefste Kante ist keine Linie');
  const at101 = lines.filter(function (l) { return l.level === 101; });
  assert.strictEqual(at101.length, 1, 'ein zusammenhängender Zug');
  at101[0].points.forEach(function (p) { assert.ok(Math.abs(p[0] - 10 / 0.3) < 1e-6, String(p)); });
  const zs = at101[0].points.map(function (p) { return p[1]; });
  assert.ok(Math.min.apply(null, zs) === 0 && Math.max.apply(null, zs) === 50);
  // Kuppe: geschlossene Linie
  const hill = new Float64Array(9 * 9);
  for (let iz = 0; iz < 9; iz++) for (let ix = 0; ix < 9; ix++) hill[iz * 9 + ix] = 10 - Math.hypot(ix - 4, iz - 4);
  const ring = app.contourLines(hill, 9, 9, 8, function (ix, iz) { return [ix, iz]; });
  assert.strictEqual(ring.length, 1);
  const a = ring[0].points[0], b = ring[0].points[ring[0].points.length - 1];
  assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-9, 'geschlossen');
});

test('DXF: Polylinien am Rechteck abschneiden, konvexe Hülle, Datei mit Layern und Elementen', function () {
  const planes = app.rectPlanes({ minX: 0, maxX: 10, minZ: 0, maxZ: 10 });
  const parts = app.clipPolyline([[-5, 5], [5, 5], [15, 5], [15, 8], [5, 8]], planes);
  assert.deepStrictEqual(parts, [[[0, 5], [5, 5], [10, 5]], [[10, 8], [5, 8]]]);
  assert.strictEqual(app.convexHull2d([[0, 0], [4, 0], [4, 4], [0, 4], [2, 2], [1, 3]]).length, 4);
  const w = app.dxfWriter();
  w.polyline('HOEHENLINIEN', [[1, 2], [3, 4]], 505.5, false);
  w.circle('KRAN_RADIUS', [10, 20, 0], 40);
  w.text('BESCHRIFTUNG', [0, 0, 0], 2, 'Höhe · Süd', 0);
  w.face('GELAENDE', [0, 0, 0], [1, 0, 0], [0, 1, 0]);
  const s = w.toString('Test Ö');
  assert.ok(/\r\n0\r\nSECTION\r\n2\r\nENTITIES\r\n/.test(s) && s.trim().endsWith('EOF'));
  assert.ok(s.indexOf('AC1009') > 0 && s.indexOf('Hoehe - Sued') > 0 && /^999\r\nTest Oe\r\n/.test(s));
  assert.ok(!/[^\x00-\x7f]/.test(s), 'nur ASCII');
  assert.ok(s.indexOf('POLYLINE') > 0 && s.indexOf('SEQEND') > 0 && s.indexOf('CIRCLE') > 0 && s.indexOf('3DFACE') > 0);
  assert.ok(s.indexOf('30\r\n505.500') > 0, 'Höhenlinie trägt ihre Höhe');
});

test('Drehring: Richtungswinkel in der waagerechten Ebene (Ost 0, Nord 90 Grad), null beim waagerechten Blick; Winkel auf (-180, 180]', function () {
  const c = { x: 5, y: 2, z: 5 }, down = { x: 0, y: -1, z: 0 };
  assert.ok(Math.abs(app.ringDragAngle({ x: 9, y: 30, z: 5 }, down, c)) < 1e-9);
  assert.ok(Math.abs(app.ringDragAngle({ x: 5, y: 30, z: 1 }, down, c) - Math.PI / 2) < 1e-9);
  assert.strictEqual(app.ringDragAngle({ x: 9, y: 30, z: 5 }, { x: 1, y: 0, z: 0 }, c), null);
  assert.strictEqual(app.ringDragAngle({ x: 9, y: 30, z: 5 }, { x: 0, y: 1, z: 0 }, c), null);
  assert.deepStrictEqual([app.normDeg(190), app.normDeg(-190), app.normDeg(360), app.normDeg(180), app.normDeg(-180)], [-170, 170, 0, 180, 180]);
});

test('Achse unter dem Blickstrahl: Abstand entlang der Achse, null beim Blick entlang der Achse', function () {
  const p0 = { x: 10, y: 0, z: 0 }, east = { x: 1, y: 0, z: 0 };
  const down = { x: 0, y: -1, z: 0 };
  assert.ok(Math.abs(app.axisDragParam({ x: 14, y: 50, z: 7 }, down, p0, east) - 4) < 1e-9);
  const k = Math.SQRT1_2;
  assert.ok(Math.abs(app.axisDragParam({ x: 13, y: 20, z: 20 }, { x: 0, y: -k, z: -k }, p0, east) - 3) < 1e-9);
  assert.strictEqual(app.axisDragParam({ x: 0, y: 50, z: 0 }, down, p0, { x: 0, y: 1, z: 0 }), null);
});

test('IFC-Import: liegt die Mitte des Bauwerks außerhalb des Geländes, wird das erkannt', function () {
  const model = { bbox: { minX: 0, maxX: 10, minZ: 0, maxZ: 10 }, placement: { rotY: 0, scale: 1, x: 0, y: 0, z: 0 } };
  assert.strictEqual(app.ifcInsideTerrain(model, { w: 100, d: 100 }), true);
  model.placement.x = 200;
  assert.strictEqual(app.ifcInsideTerrain(model, { w: 100, d: 100 }), false);
});

console.log(pass + ' bestanden, ' + fail + ' fehlgeschlagen');
process.exit(fail ? 1 : 0);
