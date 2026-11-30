# Quick-Site-Design — Entwicklernotizen

Copyright © 2026 Haoran Li · GNU GPL v3 oder später

Kurzreferenz für die Weiterarbeit. Die verbindlichen Regeln und die Einzelheiten je Funktion stehen in [CLAUDE.md](CLAUDE.md).

---

## Aufbau

`index.html` wird aus vier Quelldateien zusammengesetzt:

| Datei | Inhalt |
|---|---|
| `src/shell_head.html` | HTML-Gerüst, komplettes CSS, Einbindung von `lib/` |
| `src/app.js` | Szene, Gelände, Bausteine, Geometrie, Objektverwaltung |
| `src/ui.js` | Bedienoberfläche, Formulare, Dateiimport, Sprachen |
| `src/boot.js` | Startsequenz und Renderschleife |

```bash
python3 build.py
```

Der Build entfernt die Node-Exportblöcke am Ende von `app.js` und `ui.js`.
Beide Dateien liegen im Browser deshalb im selben Scope und teilen sich ihre
Variablen (`scene`, `TERRAIN`, `objects`, `activeTool`, `SETTINGS`).

**Bibliotheken** liegen lokal in `lib/`: three.js r128, OrbitControls r128,
geotiff.js 2.1.3, web-ifc 0.0.79 (nur IFC-Import, lazy geladen, MPL-2.0), laz-perf 0.0.7 (nur LAZ, Apache-2.0); dazu das BeTA2007-Gitter als Daten. Alle mit der GPLv3 verträglich. Bewusst kein CDN, damit
beim Aufruf keine Besucherdaten an Dritte gehen — das hält die
Datenschutzerklärung kurz. Die Dateien liegen unverändert im Repository; Herkunft
in `lib/LIESMICH.txt`, Prüfsummen in `lib/SHA256SUMS`. **Version nicht wechseln**, die Anwendung ist gegen
three.js r128 gebaut.

**Rechtliche Seiten** `impressum.html` und `datenschutz.html` liegen neben
`index.html` und werden nicht mitgebaut. Ändert sich etwas an den geladenen
Fremdinhalten, muss die Datenschutzerklärung nachgezogen werden. Sie beschreibt
keine CDN-Verbindung, aber zwei zuschaltbare Dienste: die OSM-Karte (Kacheln von
`tile.openstreetmap.org`) und die Adresssuche (Photon).

**Abhängigkeit Photon.** `photon.komoot.io` ist laut README von komoot/photon ein
öffentlicher Demo-Server: Nutzung erlaubt, solange die Anfragen „in vernünftigem Rahmen“
bleiben; starke Nutzung wird gedrosselt oder gesperrt, keine Zusage zur Verfügbarkeit,
Änderungen ohne Ankündigung. Zu Serverstandort und Speicherdauer macht Komoot dort keine
Angaben (die Datenschutzerklärung sagt das offen). Fällt die Suche aus, bleiben
Koordinateneingabe und alles andere nutzbar. Bei vielen Nutzern: eigene Photon-Instanz
(für Deutschland und Österreich deutlich kleiner als die 95 GB der Weltdatei) oder anderer Dienst.

**Namensnennung.** Die Beispieldaten stehen unter CC BY 4.0. `showAttribution`
blendet Herausgeber und Lizenz ein, solange sie geladen sind, und wieder aus,
sobald eigene Daten hereinkommen. Beim Austausch der Beispieldaten muss
`DEMO_ATTRIBUTION` in `ui.js` mitgeändert werden.

---

## Tests

```bash
node test/test.js            # Kernlogik gegen three-stub.js
node test/test-ui.js         # app.js + ui.js im gemeinsamen Scope, DOM-Stub
node test/validate-html.js   # fertige Datei: Struktur, IDs, Syntax, Laufzeit
```

Alle drei müssen grün sein. `test/three-stub.js` bildet die genutzte
Three.js-Teilmenge nach und wirft bei Fehlbedienung, `test/xml-stub.js` ist ein
`DOMParser`-Ersatz.

---

## Festlegungen, die nicht verhandelbar sind

Jeder dieser Punkte war schon einmal Fehlerursache.

**Achsen:** `+x = Ost`, `-z = Nord`, `y` = Meter über `TERRAIN.zmin`. Nord auf
`+z` ergibt von oben ein Spiegelbild.

**Maßstab:** 1 Einheit = 1 Meter, keine Überhöhung.

**Kein Startgelände.** Die Seite startet leer, Bausteine bleiben gesperrt, bis
eine Datei geladen ist.

**Kein `localStorage`/`sessionStorage`.** Einstellungen gelten nur für die
Sitzung.

**Krandrehung:** `g.rotation.y = baseRot`, `slew.rotation.y = rot - baseRot`.
So bleibt der Auslegerwinkel absolut, unabhängig vom Fundament.

**Platzierung** über `pointerdown`/`pointerup`, nicht `click`. Mit
Bewegungstoleranz 5 px, Wiederholungssperre 250 ms, nur linke Maustaste. Sonst
entstehen doppelte Objekte.

**Gebäude brauchen `side: THREE.DoubleSide`.** LOD2-Wandpolygone sind
uneinheitlich gewickelt; sonst fehlt die Hälfte der Wände.

**Auswahlrahmen** aus `userData.selBox`, nicht `THREE.BoxHelper` — der ignoriert
Instanz-Matrizen und liegt bei Containerblöcken falsch.

**`showRoadNodes` ruft `dropNodeGroup()`**, nicht `clearRoadNodes()`, sonst geht
bei jedem Neuaufbau die Knotenauswahl verloren.

**Esc prüft zuerst den aktiven Knoten**, sonst verschwindet die Objektauswahl
gleich mit.

**Detailstufe „Original"** kommt als `maxGrid === 0`. Ein `||`-Fallback macht
daraus die Voreinstellung — der Sonderfall muss ausdrücklich geprüft werden.

**`FIELD_ORDER[type] || 9`** ist eine Falle: `select` hat Rang 0, der
Kurzschluss macht daraus 9. Deshalb `fieldRank()`.

---

## Wichtige Funktionen

```
app.js
  buildTerrain / gridTiles            Gelände aufbauen und rastern
  readTiffTiles / parseCityGML        Dateien einlesen
  triangulateBuildingRings            Gebäudeflächen (konkav, mit Löchern) zerlegen
  reprojectTerrain / reprojectRings   Umrechnen ins Bezugssystem des Projekts
  buildIfc / buildDxf / buildStl      Export (IFC, DXF, STL für den 3D-Druck)
  ifcReadModel / ifcCombine / ifcElementProps   IFC-Import, mehrere Dateien, Bauteilangaben
  readLasTile / lasHeader             Punktwolken (LAS, LAZ) zu einem Höhenraster
  parseGeoJsonFootprints / parseShapefileSet / readGpkgFootprints
                                      2D-Gebäude (GeoJSON, Shapefile, GeoPackage) mit Attributen
  footprintRings                      Grundrisse + gewählte Höhen -> Flächen (Quader mit Flachdach)
  buildBuildingsMesh                  ein Mesh für alle Gebäude
  getHeightAt / worldToUTM            Höhe und Koordinaten
  containerLayout / buildContainer    Containeranlage samt Verbindungsbau
  buildTowerCrane / buildMobileCrane  Krane
  filletPath / buildRoad / roadInfo   Baustraße
  osmMapPlan / setOsmMap / crsToLonLat  Karte (OpenStreetMap) auf dem Gelände, nur auf Schalter
  sweepSemiTruck / checkSemiTruck     Schleppkurve Sattelzug, Prüfung gegen die Fahrbahnbreite
  computeRoad / autoRoadSlope         Längsneigung, Böschung (1:n), Auftrag/Abtrag
  raycastPivot / orbitAround          Drehen um den angeklickten Punkt
  computePit / buildPit / pitHoleShader  Baugrube, Mengen, Loch im Gelände
  chunkGeometry / updateTerrainLod    Gelände-Kacheln mit Detailstufe nach Zoom
  showRoadNodes / moveRoadNode        Stützpunkte bearbeiten
  addObject / rebuildObject / moveObject / removeObject
  selectObjects / frameObjects / focusOnPoint / updateControls
  setTopView / refreshTopView         Draufsicht, erlischt beim Drehen
  faceNorth / northAngle / cameraTilt Nordrichtung und Neigung
  computeStats / radiusConflicts      Kennzahlen und Warnungen

ui.js
  SCHEMAS / sortFields / buildForm    Parameterformulare
  selectTool / showObjectEditor / showGroupEditor
  handleDemFiles / handleGmlFiles     Dateiimport
  loadDemo / demoRequested            Beispieldaten über ?demo=1
  showAttribution                     Namensnennung der Beispieldaten
  markRoadRadius                      Warnung am Radiusregler
  renderOverview / buildGroups        Geräteübersicht
  STRINGS / T / applyLanguage         Sprachen
  applySettings / buildTweakPanel     Darstellung
```

---

## Datenlage Krane

- **Mobilkrane:** 24 Liebherr LTM von 35 t bis 750 t, alle Werte aus den Original-Datenblättern. Nicht belegte Felder stehen
  auf `null`; die Oberfläche lässt den Reglerbereich dann offen, statt einen Anschlag zu erfinden.
- **Turmdrehkran:** ein generisches Modell (`TOWER_LIMITS`), kein Herstellerkatalog.

Abstützmaße und Fahrzeuglängen sind schematisch und dienen der Darstellung.

---

## Bekannte Grenzen

- Gebäude (CityGML, CityJSON, 2D) lassen sich erst nach dem Geländemodell laden
- 2D-Gebäude sind reines LoD1 (Quader mit Flachdach); Shapefile und GeoJSON werden ganz gelesen (höchstens 300 MB), GeoPackage nur im Ausschnitt um das Gelände
- STL: nur Gelände und Gebäude; Brücken fehlen, am Rand angeschnittene Gebäude entfallen; Gebäude mit größeren Lücken in den Daten bleiben offen
- Das Gelände wird auf höchstens `GRID_MAX` (1400) Stützpunkte je Achse gerastert;
  gezeichnet wird je nach Zoom gröber (Kachel-LOD, `updateTerrainLod`)
- Einstellungen überleben kein Neuladen
- Die 2D-Ansicht ist eine perspektivische Kamera von oben, keine echte
  Orthogonalprojektion. Sie ist eine Rücksetzung, kein Modus: `refreshTopView`
  löscht den Zustand, sobald die Neigung 3° überschreitet
