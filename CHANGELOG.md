# Änderungsprotokoll

Alle nennenswerten Änderungen an Quick-Site-Design, neueste zuerst. Das Format folgt
[Keep a Changelog](https://keepachangelog.com/de/1.1.0/); die Fassungen heißen nach dem Datum
(Jahr-Monat-Tag), weil es keine festen Versionsnummern gibt. Englische Fassung:
[CHANGELOG.en.md](CHANGELOG.en.md).

Kategorien: **Neu**, **Geändert**, **Behoben**, **Entfernt**, **Rechtliches und Datenschutz**.

## 2026-12-30

### Geändert
- **Nicht klassifizierte Punktwolken** ergeben kein Geländemodell mehr (bisher tiefster Punkt je Zelle), sondern werden als **Punktwolke in RGB** gezeigt: Punktgröße per Klick einstellbar, Bausteine stehen auf dem angeklickten Punkt, Messen von Punkt zu Bausteinen. Kein Export in diesem Modus.

### Neu
- **Punktwolke von Hand ausrichten:** verschieben (X, Y, Z), drehen (um Z) oder über zwei Passpunkte, deren Ziele angeklickt oder als Koordinaten eingetippt werden.

## 2026-12-12

### Neu
- **Gebäude anklicken:** ein kleines Fenster zeigt die höhenrelevanten Angaben (Gebäudehöhe, Dachform, Geschosse, Boden, Traufe, höchster Punkt, Gelände am Fuß, Datenquellen), das Haus wird hervorgehoben.

## 2026-12-08

### Neu
- **Container auf dem Bauwerk:** Containeranlagen lassen sich wie Krane und Pumpe auf das IFC-Bauwerk stellen (Klick darauf oder Häkchen „Auf dem Bauwerk“).

### Rechtliches und Datenschutz
- **Klarer Hinweis zum Start:** Quick-Site-Design ersetzt weder AutoCAD noch Revit (Startfenster, README und Benutzeranleitung).

## 2026-12-04

### Neu
- **Fläche messen:** Das Messen kennt neben der Strecke ein Polygon mit Fläche (waagerecht und am Gelände) und Umfang.
- **Autobetonpumpe:** durchsichtige **Reichweitenkugel** (Halbkreis des Reichweitendiagramms um die Drehachse gedreht), **beweglicher Mast mit Gelenken** (Drehung, Ausladung und Höhe der Spitze; Armlängen aus den Typenblättern, wo genannt) und Aufstellen **auf dem IFC-Bauwerk**, zum Beispiel auf einer Brückenfahrbahn.
- **Arbeitsbereich der Krane:** durchsichtiger Zylinder mit dem Arbeitsradius bis zur Höhe des Radiuskreises (Turmdrehkran und Mobilkran).
- **Krane auf dem Bauwerk:** Turmdrehkran und Mobilkran lassen sich ebenso auf das IFC-Bauwerk stellen (Klick darauf oder Häkchen „Auf dem Bauwerk“).

## 2026-12-01

### Geändert
- **Anleitung:** neuer Hinweis zur Genauigkeit der Gebäudehöhen (LoD2 etwa 1 m, nur eine Bodenhöhe je Gebäude).

### Neu
- **Baustelleneinrichtung nach der BAuA-Gliederung:** **Autobetonpumpe** (8 Modelle von Putzmeister und SANY, Werte aus den Typenblättern; Reichweitenkreise, Reichhöhe, Abstützung), **Bauzaun**, **Flächen** (Lager-, Stell-, Arbeitsfläche) und eine **Nutzung** für Containeranlagen (Büro, Sanitär, Aufenthalt, Magazin, Bauwagen, Abfall). Im DXF eigene Layer; in der Anleitung Verweise auf die Checklisten der BAuA.
- **Bausteine in der Baugrube:** Container, Mobil- und Turmdrehkran stehen auf der Sohle bzw. Böschung der Grube (bisher auf dem alten Gelände darüber) und folgen ihr, wenn sich die Grube ändert.

## 2026-11-30

### Neu
- **Export als STL für den 3D-Druck:** Gelände mit einstellbarer Bodendicke und Gebäude als geschlossene Körper in Millimetern, Maßstab oder längste Seite wählbar; ohne Brücken, Bausteine und IFC.
- **Export als DXF:** zusätzlich zu IFC ein 2D-Lageplan (Höhenlinien mit Höhenzahlen, Gebäudeumrisse, Straße, Baugrube, Kranradien, Container) oder ein 3D-Modell; je Art ein Layer. Die Karte heißt jetzt „Export“.
- **Benutzeranleitung als PDF** im Ordner `docs`, deutsch und englisch.

### Behoben
- **Gebäude richtig gezeichnet:** L- und U-förmige Dächer und Wände spannten Flächen über ihren Umriss hinaus (in den Beispieldaten rund jede zehnte Fläche), Innenhöfe waren zugedeckt. Betraf auch den IFC- und den 3D-DXF-Export.
- **Dachfarbe:** Steile Dachflächen (Mansarden) sind jetzt als Dach gefärbt, wenn die Datei Dach und Wand unterscheidet.

### Geändert
- **Größe nach Bildschirm:** Auf Full HD jetzt 14 px Text und 350 px breite Fenster (bisher 12 und 220), auf Laptops stufenlos kleiner. Unter „Darstellung“ änderbar, mit „An Bildschirm anpassen“.

## 2026-11-29

### Geändert
- **Hilfe nach Arbeitsablauf:** Ort wählen, Dateien laden, Ansicht, Bauwerk (IFC), Bausteine, Mengen, Karte und Export, Tastatur; die Anleitung vom Start steht oben.

### Behoben
- **UTM-Zone am Pin:** Sie richtet sich in Deutschland jetzt nach dem Bundesland statt nach dem Längengrad (Zone 33: Berlin, Brandenburg, Mecklenburg-Vorpommern, Sachsen; sonst 32), und die Zeile nennt Zone und EPSG-Code deutlich.

### Neu
- **Anleitung beim Start:** die vier Schritte in einem Fenster in der Mitte, dahinter unscharf; „Verstanden“ lässt es in die „Hilfe“ fliegen, wo man es wiederfindet.
- Die Klapp-Dreiecke im Datenfenster sind größer.
- **Mehrere Filter für IFC:** mit „+“ weitere Bedingungen, verknüpft mit UND oder ODER.

## 2026-11-27

### Neu
- **IFC-Bauteil anklicken:** Fenster mit Klasse, Name, Typ, Material, Lage und allen Eigenschaften und Mengen; das Bauteil wird hervorgehoben.
- **Filtern nach jedem Attribut mit Mengen:** oben im Bauteilfenster (Attribute von A bis Z, „ist“ oder „enthält“, Wert von Hand änderbar) oder per Klick auf eine Zeile; dazu Anzahl, Volumen, Oberfläche und die Mengen aus der IFC.
- **Isolieren und Ausblenden** je Bauteil oder ganze Datei, mit „Alles anzeigen“.
- **Filter zurücksetzen** hebt nur den Filter auf.
- Mit geladenem IFC-Bauwerk lässt sich die Ansicht auch von unten drehen; dabei wird nur das Bauwerk leicht aufgehellt.
- **IFC dazulegen:** Eine neue Auswahl kommt zum geladenen Bauwerk, statt es zu ersetzen.

### Geändert
- **Große IFC flüssiger:** Das Anklicken und Drehen der Ansicht auf einem großen Bauwerk blockiert nicht mehr (die Geometrie liegt in Raumblöcken).

### Neu
- **Mehrere IFC-Dateien zugleich:** Teile eines Bauwerks (Überbau, Unterbau, Behelfe) werden zu einem Bauwerk zusammengefasst und gemeinsam platziert.
- Einzelne Kleinteile weit weg vom Bauwerk (etwa ein Marker auf Höhe 0) verschieben die Mitte für Pfeile, Drehzentrum und Kamera nicht mehr.

### Behoben
- **IFC-Import, Längeneinheit:** Maßgeblich ist jetzt die Einheit des Projekts (`IfcProject.UnitsInContext`), nicht die erste Längeneinheit in der Datei. Bisher konnte ein Bauwerk aus einer Datei mit weiteren Einheiten (etwa Dezimeter in Revit-Dateien) in falscher Größe erscheinen.
- **Verschieben der Ansicht war nach nahem Heranzoomen zäh:** Die Geschwindigkeit richtet sich jetzt nach dem Punkt unter dem Mauszeiger.
- **Heranzoomen blieb stehen:** Das Mausrad hörte 12 m vor dem Drehzentrum auf, auch wenn das Gesehene weit entfernt war. Jetzt wandert das Zentrum mit, bis 3 m vor das, was in der Bildmitte steht.
- **Alte Gauß-Krüger-Nummern:** EPSG:31462 bis 31465 (zum Beispiel `31463` in Revit-IFC-Dateien) und die Fassungen 5676 bis 5679 werden jetzt wie 31466 bis 31469 verstanden.

### Neu
- **Bezugssystem (KBS) wählen:** Im Datenfenster lässt sich ein Koordinatensystem wählen oder ein EPSG-Code eintippen; Gelände und Gebäude werden dorthin umgerechnet (etwa UTM nach Gauß-Krüger), mit Angabe der Genauigkeit. Höhen bleiben unverändert, Bausteine werden bei einem Wechsel nach Rückfrage entfernt.
- **Genauer mit BeTA2007:** Zwischen Gauß-Krüger Deutschland (DHDN) und ETRS89 rechnet die Anwendung jetzt mit dem BeTA2007-Gitter der AdV (etwa 1 m statt etwa 3 m), auch beim IFC-Export und für die Karte.
- **IFC mit Landeskoordinaten ohne Georeferenz** wird automatisch platziert, wenn die Koordinaten im Gelände liegen.
- Gebäudedateien, die ein anderes Bezugssystem nennen als das Gelände, werden umgerechnet.
- **Rote Warnung**, wenn ein IFC-Bauwerk in einem anderen Bezugssystem liegt als das Gelände (bleibt auch nach dem Ausrichten von Hand).

### Geändert
- **„Entfernen“ bei allen Daten:** Auch das Gelände hat jetzt den Knopf; er steht bei Gelände, Gebäude und Bauwerk immer oben rechts. Beim Gelände wird nach einer Rückfrage alles entfernt, weil alles daran hängt.

### Neu
- **IFC verschieben und drehen:** Neben dem Ausrichten mit vier Punkten gibt es „Schieben & Drehen“: Pfeile in der Mitte des Bauwerks (X Ost, Y Nord, Z Höhe) verschieben es jeweils nur in dieser Richtung, ein Ring dreht es um die Hochachse durch seine Mitte. Verschiebung und Drehung stehen in vier Feldern und lassen sich eintippen (statt wie bisher nur „Höhe ±“).
  Der Knopf „Manuell platzieren“ heißt jetzt „4 Punkte ausrichten“.

## 2026-11-22

### Geändert
- **IFC-Export dreht nicht mehr nach Norden, das Rechteck folgt dem Bildschirm:** Beim Start des Rechtecks wechselt die Ansicht in die Draufsicht, behält aber ihre Blickrichtung (auch beim Einrahmen danach). Das aufgezogene Rechteck richtet sich nach dem Bildschirm,
  ist bei gedrehter Ansicht also gegen Norden gedreht; der Export schneidet genau diese Fläche aus (Gelände, Gebäude, Bausteine, mit glatten Kanten). Die Koordinaten im IFC bleiben achsenparallel im Bezugssystem. Bei Norden oben ändert sich nichts. Die Taste „2D“ dreht wie bisher Norden nach oben.
- **Datenfenster übersichtlicher:** Gelände, Gebäude und Bauwerk sind einklappbar (Klick auf die Überschrift, ▾/▸). Eine geladene Datei klappt von selbst zu und zeigt nur noch die Statuszeile;
  Fehler und leere Abschnitte bleiben offen, ebenso die 2D-Einstellungen der Gebäude. Die Auswahl des Bezugssystems für XYZ und LAS erscheint nur noch, wenn sie gebraucht wird.

### Neu
- **Reset:** Ein Knopf unter „Leeren“ setzt alles zurück (Gelände, Gebäude, Bauwerk, Bausteine; die Seite lädt neu, ohne ?demo=1). Eine Rückfrage kommt vorher, Abbrechen ist vorgewählt, Esc bricht ab.
  „Leeren“ fragt jetzt ebenfalls zurück (mit der Zahl der Bausteine) und meldet „keine Bausteine“, wenn es nichts zu löschen gibt.
- **Punktwolken (LAS und LAZ) als Geländemodell:** Aus den Geländepunkten (Klasse 2, dazu Wasser) wird ein Höhenraster gemittelt, kleine Lücken werden gefüllt, Vegetation, Gebäude und Rauschen fallen weg
  (ohne Klassifizierung gilt der tiefste Punkt je Zelle). Bezugssystem aus der Datei (GeoKey oder WKT), sonst Wahl wie bei XYZ. Wolken über 3 km brauchen einen Pin (nur der Ausschnitt wird gerastert).
  Neue Bibliothek `laz-perf` (Apache-2.0, nur für LAZ, wird erst dabei geladen). Geprüft im Browser mit 4,2 Mio. Punkten (25 MB LAZ): unter 2 Sekunden. LAS 1.2 und LAZ 1.2 und 1.4 sind getestet.

- **INSPIRE-Gebäude (GML, 2D):** Der ČÚZK-Export „Gebäude“ (RÚIAN, `bu-ext2d`) wird erkannt und als Grundrisse geladen, nicht mehr fälschlich als CityGML gelesen (die Polygone haben nur zwei Koordinaten je Punkt,
  bei EPSG:4258 in der Reihenfolge Breite, Länge). Geschosszahl und Höhe werden übernommen, wo sie befüllt sind; geprüft an einer Datei mit 1163 Grundrissen (14 MB, ohne Höhen): 1,3 Sekunden.

### Behoben
- **Flimmern am Rand des schwarzen Blocks:** Gelände und Sockel kämpften aus der Ferne (ab etwa 1,5 km) um dieselben Pixel, weil der Sockel nur 0,2 m unter dem tiefsten Gelände lag. Der Sockel liegt nach Kachelgröße tiefer und wird in der Tiefe nach hinten geschoben.

### Geändert
- **Tschechien:** Das DMR 5G im ETRS89 (LAZ-Kacheln 2 × 2 km, kostenlos, CC BY 4.0, Koordinaten laut Seite UTM 33N) ist eingetragen; es lässt sich direkt laden. Bei LAS/LAZ zählt Klasse 8 (Modell-Schlüsselpunkte, wie in NRW) als Gelände,
  wenn es keine Klasse 2 gibt; die Rasterweite folgt dem Geländeanteil einer Stichprobe (geprüft an einer NRW-Datei: 0,3 Mio. Punkte auf 4 km², Raster 5 m).
- **Dänemark:** Das Höhenmodell ist als GeoTIFF eingetragen (laut Hinweis; die Seite lädt per Skript und ließ sich hier nicht auslesen). Datenschutzerklärung: nennt jetzt fünf Bibliotheken.

## 2026-11-21

### Geändert
- **Frankreich und Spanien:** Der Hinweis „nicht überall“ ist jetzt genau. Frankreich: MNT LiDAR HD ist Stand 6. September 2026 zu rund 78 % der Fläche veröffentlicht, Guyane gehört nicht zum Programm; ein neuer Link
  zeigt die Abdeckung nach Gemeinde. Spanien: MDT02 (2. Abdeckung) gibt es für ganz Spanien in Blättern; Ceuta, Melilla und Alborán stammen aus Luftbildern. Die **Kanaren** (REGCAN95, EPSG:4082 und 4083)
  werden jetzt erkannt (Karte, Umrechnung; gegen GDAL auf unter 1 mm geprüft). Datenschutzerklärung: die Angabe zum Rechteck auf der Startkarte entfernt.

### Neu
- **2D-Gebäudedaten (GeoPackage, Shapefile, GeoJSON):** Grundrisse mit Attributen lassen sich als Gebäude laden (Quader mit Flachdach, Innenhöfe bleiben frei). Nach dem Laden wählt man Gelände- und
  Gebäudehöhe aus den Attributen (über Grund oder absolut, mit Faktor) oder gibt feste Werte an; Bezugssystem aus der Datei, änderbar. GeoPackage auch über 2 GB: gelesen wird nur der Ausschnitt um das
  Gelände (R-Baum). Geprüft an der BEV-Datei „DLM Bauwerke“ (2,5 GB): Wien, 1 km², 1058 Gebäude in unter einer Sekunde.
- **Prag und andere Städte:** Ein 3D-Stadtmodell der Stadt steht jetzt bei den Gebäudemodellen, und der Hinweis „kein Gebäudemodell geprüft“ entfällt dann.
- **Gebäudemodelle weiterer Länder (Suche nach „LoD“):** Estland (LoD2, ganz Estland, CityGML), Polen (LoD1 ganz Polen, LoD2 teilweise, CityGML 2.0), Finnland (LoD2, CityGML,
  bisher Beispielgebiete) und Flandern (3D GRB, LoD1, Shapefile/KML, nur dort) sind eingetragen, dazu 3D-Stadtmodelle für Helsinki, Prag, Bordeaux und Clermont-Ferrand. Die Gruppe
  heißt jetzt „Gebäudemodell (LoD1/LoD2)“; wo das Format nicht ladbar ist, sagt ein Hinweis das. In den übrigen Ländern fand die Suche keines.
- **Österreich: Gebäudemodell des Bundes.** Jeder Ort in Österreich nennt jetzt das BEV-Modell „DLM Bauwerke“ (ganz Österreich, Blockmodell LoD1 mit Höhen, GeoPackage, CC BY 4.0).
  Ein Hinweis sagt, dass es nicht direkt ladbar ist (die Anwendung liest CityGML und CityJSON). Der Satz „kein landesweites Gebäudemodell“ entfällt.

### Behoben
- **Italien:** Der Link zum Südtiroler Höhenmodell erschien für ganz Italien. Jetzt nur noch für Orte in der Provinz Bozen (Abgleich über den Landkreis, den Photon liefert);
  das Trentino (gleiche Region) und der Rest Italiens zeigen ihn nicht.
- **Belgien:** Die Höhenmodelle von Flandern und Wallonien erschienen für ganz Belgien. Jetzt zeigt jeder Ort nur das seiner Region (Abgleich über die Provinz);
  Brüssel bekommt keines der beiden, sondern den Hinweis, dass kein offenes Geländemodell geprüft wurde.

## 2026-11-20

### Neu
- **Stadtgeoportale:** Für 76 Hauptstädte und Großstädte der EU (in 22 Ländern) nennt die Anwendung zusätzlich zu den Seiten des Landes die Geoportale und Open-Data-Portale
  der Stadt, zum Beispiel für Wien den Geodatenviewer der Stadtvermessung. Eigene Tabelle `GEO_CITIES`, auch als Tabelle in der README; Links erscheinen unter der
  Adressleiste und im Fenster am Pin der Startkarte. Jeder Link wurde aufgerufen; Städte ohne belegbaren Link (zum Beispiel Budapest, Bukarest, Sevilla) fehlen.

### Geändert
- **Mausrad zoomt linear:** Jeder Rastenschritt ändert den Abstand um dieselbe Strecke (ein Sechzigstel der Geländekante, mindestens 5 m), nicht mehr um denselben
  Prozentsatz; nahe am Gelände wird der Schritt nicht mehr winzig.

### Behoben
- **Bezugssystem für XYZ:** Die Auswahl wirkte nur beim ersten Mal. Wechselt man das System (oder den EPSG-Code) nach dem Laden, liest die Anwendung die XYZ-Dateien
  neu und das Gelände wandert an den neuen Ort.

### Entfernt
- **Bereich wählen** auf der Startkarte (Rechteck aufziehen mit Größen- und UTM-Anzeige) ist weg. Die Karte bleibt bei Pin und Adresse; für sehr große Rasterdateien
  gilt weiter das 1000-m-Fenster um den Pin.

## 2026-11-19

### Rechtliches und Datenschutz
- Lizenz einheitlich **GPL Version 3 oder später** (Programmkopf, Impressum, README, Beitragshinweise); der
  Programmkopf nennt die SPDX-Kennung `GPL-3.0-or-later`.

### Neu
- **Anderen Ort wählen:** Wer in der Adressleiste einen Ort wählt, bevor die Karte geladen ist, sieht ihn im Kasten („Karte am Ort laden“) und kommt mit einem Klick dorthin.
  Ist schon ein Gelände geladen (zum Beispiel die Demo) und der Ort liegt außerhalb, öffnet sich die Karte dort wieder; „Zurück zum Gelände“ oder Esc führt zurück.
- **Nationale Bezugssysteme der EU:** Karte, Umrechnung und IFC-Export kennen jetzt die Systeme von Schweden, Finnland, Polen, Slowenien, Luxemburg, Portugal,
  Lettland, Litauen, Griechenland, Kroatien, Irland, Frankreich, Belgien, Estland, den Niederlanden, Tschechien und der Slowakei (an GDAL/PROJ auf wenige Millimeter
  geprüft). Neu sind dafür der Breitenursprung bei Gauß-Krüger, die Lambert-Kegelprojektion, die schiefe stereographische Abbildung (RD New) und Krovak (S-JTSK). Die IFC-Zielliste
  enthält sie.
- **Große GeoTIFF direkt lesen:** Dateien über 300 MB (zum Beispiel das BEV-Höhenraster, 7,9 GB) werden nicht ganz gelesen, sondern nur der Ausschnitt
  um den gewählten Ort (Pin, Rechteck oder Adresse auf der Startkarte). Beim BEV-Raster rund 5 MB und eine halbe Sekunde für 1 × 1 km; die Werte
  stimmen mit GDAL überein. Kein Zuschneiden mit GDAL mehr nötig.
- **EPSG:3035 (ETRS89-LAEA):** Karte, Umrechnung und IFC-Export kennen das Bezugssystem der BEV-Raster (auf 1 cm gegen GDAL geprüft).
- **CityJSON:** Gebäude lassen sich auch als CityJSON laden (CityJSON 1.x und 2.0, CityJSONSeq, Merkmalslisten wie die der 3DBAG-Schnittstelle). Je
  Bauteil gilt die höchste Detailstufe; Grundrisse und Gelände fallen weg. Damit lassen sich die niederländischen 3DBAG-Gebäude laden.
- **Geoportale der EU:** Die Adresssuche und die Startkarte nennen jetzt für alle Länder der EU die Seiten der Landesvermessung für
  das Geländemodell (und Gebäudemodelle, wo es sie gibt: Luxemburg, Niederlande, Frankreich teilweise). Länder ohne bekanntes offenes
  Geländemodell tragen einen Hinweis statt eines geratenen Links. Die Suche und das Erkennen von Koordinaten gelten für die ganze EU.
- **Startkarte** (für Österreich: fertiger `gdal_translate`-Befehl zum Zuschneiden großer Dateien mit Kopieren-Knopf, Pin mit Fenster und den Links zu den Geoportalen, nur dort; unter der Adressleiste nur bei Eingabe, weiches Zoomen ohne leere Flächen und ohne Aufblitzen, grobe Kacheln als Unterlage, Verschieben auch mit Mittel- und rechter Taste): Ohne Gelände zeigt die Seite eine OSM-Karte. Kacheln laden erst nach dem Klick „Karte laden“. Ort anklicken oder
  Rechteck aufziehen nennt Größe und UTM-Werte; die Links zu Gelände- und Gebäudedaten des Landes erscheinen in der Adressleiste.
- **Achslinie** (Felder verschwinden beim Herauszoomen für alle Abschnitte einer Straße gleichzeitig): Jede fertige Straße zeigt ihre Mittellinie. Über der Linie steht die Längsneigung je Abschnitt, darunter die
  Länge (zwei Nachkommastellen); beide lassen sich eintippen. Verschiedene Neigungen zeigt das Eigenschaftsfenster als
  „variabel“, der Regler macht sie wieder einheitlich. Die Länge verschiebt den Endpunkt, die folgenden Punkte rücken mit.
- **Messen:** Werkzeug in der Leiste. Punkte auf Gelände und Gebäuden anklicken; an jeder Strecke stehen
  die waagerechte Länge und der Höhenunterschied (zwei Nachkommastellen). Das Fenster nennt Summen
  (waagerecht und im Raum), Höhenunterschied, Gefälle in Prozent sowie die Höhen von Start und Ende.
- Änderungsprotokoll (diese Datei) und Link dazu im Hilfefenster.
- Dateien für die Mitarbeit: Beitragshinweise, Verhaltenskodex, Sicherheitshinweise, Vorlagen für
  Fehlermeldungen und Änderungsvorschläge, Drittlizenzen.

### Sicherheit
- **Content Security Policy** in `index.html`: nur eigene Dateien, das Programm-Skript über seine Prüfsumme (kein
  `unsafe-inline`), Fremdserver nur für Kartenkacheln (OSM) und die Adresssuche (Photon).
- Die Bibliotheken in `lib/` haben Prüfsummen (`lib/SHA256SUMS`); ein Test erkennt Veränderungen.
- CityGML-Dateien über 300 MB werden vor dem Lesen abgelehnt.

### Behoben
- Achslinie: die zweite Nachkommastelle der Länge verdeckte das „m“. Die Felder passen ihre Breite jetzt dem Text an.
- Straße/Baugrube: Nach dem Versetzen eines Stützpunkts verschob ein Klick irgendwo auf der Karte die ganze Straße,
  wenn zuvor „Verschieben“ angeklickt war. Der Verschiebemodus endet jetzt, sobald ein Stützpunkt angefasst wird.
- Nach dem Anklicken eines Punkts ließ sich manchmal nicht mehr zoomen: die Kamerafahrt zum Punkt konnte bei kleinem
  Gelände nie ankommen und zog die Kamera zurück. Das Mausrad beendet die Fahrt jetzt, und das Fahrtziel liegt immer im
  erlaubten Zoombereich.
- Messen: die Vorschau zur Maus ruckelte. Sie folgt jetzt jeder Mausbewegung und verschiebt nur ein Linienstück und
  einen Punkt; der genaue Punkt auf Gebäuden wird nachgezogen, sobald die Maus kurz steht.

### Geändert
- Achslinie: Neigung und Länge dezenter (kleinere Schrift, durchscheinender Hintergrund, Neigung in Gelb); beim Überfahren treten sie hervor.
- **Schleppkurve Sattelzug:** Maße und Wenderadien jetzt aus dem Export „Sattelzug 16,5“ von Autodesk Vehicle Tracking
  (ersetzt das Luzerner Blatt). Das Modell trifft dessen Radien auf wenige Zentimeter; das Heck schwingt beim Einlenken
  in der Vorlage etwas weiter aus (siehe Anleitung).
- Baugrube: die Tiefe reicht jetzt bis −100 m (vorher −30 m).
- Hilfefenster: „Schließen“ bleibt oben stehen, nur der Text scrollt.
- Kein Nebel mehr beim Herauszoomen; der Hintergrund hinter dem Gelände ist hell.
- Nur noch die dunkle Oberfläche; die Wahl „hell/dunkel“ entfällt.
- Linke Spalte: Adresseingabe und Übersicht scrollen nie, nur das Datenfenster; die Fußzeile mit
  Urheber, Quelltext und Impressum bleibt immer sichtbar.
- Karte (OpenStreetMap) hat einen eigenen Knopf unten links.
- Hinweise und Meldungen stehen einheitlich oben in der Mitte (12 px).

## 2026-11-17

### Neu
- Hinweis „wird verarbeitet / gerendert“ beim Laden großer Gebäudemodelle und IFC-Dateien.
- IFC-Export: Gebäude werden am Rechteck glatt und gerade abgeschnitten.

### Rechtliches und Datenschutz
- Haftungsausschluss in Impressum, README, Anleitung und Hilfe.
- Datenschutzerklärung: Übermittlung in die USA (Data Privacy Framework), ins Vereinigte Königreich
  (Angemessenheitsbeschluss), Hinweis zu Photon, bis zu 144 Karten-Kacheln.

## 2026-11-16

### Neu
- IFC-Export enthält auf Wunsch Straßen, Baugruben, Krane und Container als eigene Bauteile, mit Farben.
- IFC-Export in ein anderes Koordinatensystem umrechnen (UTM, Gauß-Krüger, Österreich; bei DHDN/MGI
  nur auf etwa 1 bis 2 m genau).
- Beim Zeichnen von Straße und Baugrube steht an jeder Strecke die waagerechte Länge.

### Geändert
- Manuelle IFC-Platzierung: Punkte abwechselnd am Bauwerk und im Gelände (A, A, B, B).
- Besserer Textkontrast, deckendere Fenster, schnelleres Verschieben mit Mitte und rechter Taste.
- Karte: feinere Zoomstufe, die Beschriftung wirkt kleiner.

### Behoben
- Beim Linksklick verdrehte sich die Ansicht kurz und schwang zurück.

## 2026-11-14

### Neu
- **IFC-Import:** Bauwerke als IFC-Datei einlesen. Mit Georeferenz und gleichem Bezugssystem wie das
  Gelände automatisch platziert, sonst von Hand über zwei Punktpaare. web-ifc wird erst beim ersten
  Import nachgeladen.

## 2026-11-13

### Neu
- **Adressleiste** mit Ortsvorschlägen (Photon) und Links zu Geländemodell und Gebäudemodell des Landes;
  Koordinaten lassen sich direkt eintippen.
- Hilfe-Knopf, Kurzhilfe und Benutzeranleitung (Deutsch und Englisch).
- IFC-Export: absolute Koordinaten wählbar, vollständigeres Bezugssystem und Lage der Baustelle.

### Geändert
- Alle Links öffnen in einem neuen Tab.
- Die Zeichenvorschau folgt dem Gelände.

## 2026-11-12

### Neu
- **Baugrube** als neues Werkzeug; Baustraße und Baugrube mit Rechtsklick abschließen, „Punkt
  hinzufügen“, Böschungswinkel.
- **Schleppkurve Sattelzug** prüfen (Blatt 736.107.2, Kanton Luzern).
- **Karte** (OpenStreetMap) als Grundlage auf dem Gelände (Schalter, standardmäßig aus).
- XYZ-Dateien einlesen, mit Wahl des Bezugssystems; Grenzen für sehr große GeoTIFF.
- Tabelle der Geoportale: Formate, Spalte Gebäudemodell, Österreich.
- Übersicht mit Gesamtmengen für Straßen und Baugruben.
- Weitere Liebherr-Mobilkrane aus den Datenblättern.

## 2026-11-11

### Neu
- Baustraße mit Längsneigung und wählbarer Böschung, Abtrag und Auftrag.
- Gelände: Detailstufe passt sich automatisch dem Zoom an.
- Schieberegler mit Zahlenfeld zum Eintippen.
- IFC Export als Karte in der Werkzeugleiste.

### Behoben
- Ansicht dreht sich nicht mehr beim Verschieben; Container-Editor repariert; Punktfenster zittert nicht.

## 2026-09-17

### Neu
- Turmdrehkran als generisches Modell, Mobilkrane mit echter Achszahl und Maßen.

## 2026-09-16

### Neu
- **IFC-Export** von Gelände und Gebäuden über ein Rechteck in der Draufsicht.
- Namensnennung für die Beispieldaten (CC BY 4.0).

## 2026-09-15

- Erste veröffentlichte Fassung: Gelände (GeoTIFF) und Gebäude (CityGML) laden, Container, Turmdrehkran und
  Mobilkran setzen, Kranradien prüfen. GPLv3.
