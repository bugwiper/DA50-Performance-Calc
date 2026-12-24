# DA50 Performance

Offline-Web-App (PWA) für Start-, Steig- und Landeleistung der Diamond DA50. Ziel: GitHub Pages, auf dem iPhone/iPad als Homescreen-App, offline nutzbar. Privates Projekt eines IFR-Piloten.

**Status (24.12.2026): AFM-Werte übernommen, vom Nutzer noch nicht gegengelesen (`verified: false`).** Solange das so ist, steht der Warnhinweis in den Einstellungen unter „Data“ (vom Nutzer so entschieden).

## Befehle
- `npm install`, `npm run dev`, `npm test`, `npm run build`
- Flugplatzdaten neu bauen: `node scripts/build-airports.mjs <Ordner mit airports.csv und runways.csv von OurAirports>`

## Release
- Veröffentlicht wird nur durch ein GitHub-Release `vX.Y.Z` (Version vorher in `package.json` setzen, committen, pushen, `gh release create` mit kurzen Änderungsnotizen). Ein Push auf `main` testet nur.
- Jedes Release braucht einen Eintrag in `src/changelog.ts` (Englisch, für den Nutzer verständlich). Er erscheint nach dem Update als „What’s new“.
- Start bei 0.1.0. 1.0.0 erst, wenn die AFM-Werte gegengelesen sind (Vorschlag).

## Aufbau
- `src/calc.ts`: reiner Rechenkern ohne DOM. Hier gehört alle Rechenlogik hin, mit Tests in `test/`.
- `src/perfdata.ts`: Korrekturfaktoren, Geschwindigkeiten, Limits (mit AFM-Seite)
- `src/afm.json`, `public/poh/`: Tabellen, Markierungspositionen und Seitenbilder, erzeugt mit `python3 scripts/build-afm.py poh/POH_DA50.pdf` (braucht poppler). Nicht von Hand ändern.
- `src/poh.ts`: Overlay mit markierten AFM-Seiten
- `src/metar.ts`: METAR-Parser, Abruf von CheckWX (mit Schlüssel) oder vom Iowa Environmental Mesonet
- `src/airports.ts`, `public/airports.json`: Flugplätze (OurAirports)
- `src/main.ts`, `src/style.css`, `index.html`: Oberfläche, kein Framework
- `scripts/make-sw.mjs`: erzeugt den Service Worker beim Build
- `src/update.ts`: Versionsanzeige und Update-Prüfung (bei jedem Öffnen und per Knopf). Version aus `package.json`, Datum und Commit aus Git (`vite.config.ts`, auch als `version.json`). `version.json` darf nicht in den Offline-Cache.
- Oberfläche der App: Englisch. Zustand liegt im localStorage unter `da50v2`; gespeicherte Daten bei Änderungen weiter lesbar halten.

## Sicherheitsregeln
- Nie über den oberen Tabellenrand extrapolieren, sondern kein Ergebnis zeigen. Unterhalb des kleinsten Tabellenwerts gilt der kleinste Wert (konservativ).
- Strecken aufrunden, Gradienten und Steigraten abrunden.
- Rücken- und Seitenwind auf ganze kt aufrunden, Gegenwind abrunden.
- Handbuchwerte nie schätzen oder aus dem Gedächtnis ergänzen. Unleserliches nachfragen. Übernommene Tabellen dem Nutzer zum Gegenlesen vorlegen, erst danach `verified: true`.
- Fehlende Eingaben ergeben eine klare Meldung und nie ein altes Ergebnis.

## Entschieden
**Allgemein**
- Live-Rechnung, kein Calculate-Button. Kein Feld für einen geforderten Gradienten.
- Tabs oben: Aircraft, Takeoff, Landing, Einstellungen. Handy: 2 Spalten, Tablet: 4 Spalten.
- Schnelle Eingabe ist zentral. Leitfall: Der Lotse fragt bei der Clearance, ob 3 kt Rückenwind gehen und ob 4 % Steiggradient noch erreicht werden.

**Aircraft:** Leermasse dieser DA50: 1529 kg (Standardwert). Kraftstoff in Gallonen, Anzeige in kg. Sitze einzeln, Tipp auf den Namen setzt das Standardgewicht. Presets. Das Gewicht wirkt auf Start und Landung.

**Airport**
- Suche oder GPS, Bahn per Dropdown füllt die übrigen Felder.
- Datenbanklängen sind physische Längen, nicht TORA/LDA. Eine Korrektur wird pro Bahn gespeichert.
- Intersection Takeoff: Name und verbleibende TORA eingeben, pro Bahn speicherbar. Bei Bahn- oder Platzwechsel zurück auf Full length. Startpunkt und TORA immer beim Ergebnis anzeigen.
- Untergrund: Paved, Gras ≤5, 5–10, 10–25 cm als Auswahl; Grass wet und Soft ground als Checkboxen. Hinweis: über 25 cm nicht empfohlen.

**Wetter**
- Vorbelegung mit ISA-Standardwerten (QNH 1013, 15 °C, Windstille) ist gewollt.
- METAR lädt nach der Platzwahl, erst „Fill from METAR“ übernimmt die Werte in die Rechnung.
- Alle Richtungsfelder sind missweisend. METAR-Wind ist rechtweisend und wird mit der Ortsmissweisung umgerechnet.
- Wind als Richtung/Stärke oder direkt als Head-/Tail- und Crosswind. Rückenwind farbig hervorheben. Böen zählen für Rücken- und Seitenwind, nie als Gegenwind. VRB zählt voll als Rücken- und Seitenwind.

- Herkunft je Wetterfeld, nach Werten beurteilt: grün „METAR“, orange „manual“, grau „default“ (ISA). Rückenwind rot.
- Großer gelber Block, wenn das METAR nicht zum gewählten Platz passt (auch Nachbarstation) oder das übernommene älter als 1 h ist; dazu „⚠ WX“ oben, auch bei geladenem, nicht übernommenem METAR.
- Head-/Crosswind von Hand: Windrichtung, Stärke und Böen oben werden geleert, „Restore wind“ holt sie zurück. Nach Bahn- oder Platzwechsel muss neuer Wind eingegeben werden.

**Takeoff**
- DER = Ende der TORA. Reserve = TORA − Ground Roll.
- Grün: Strecke bis 50 ft × Faktor passt in die TORA. Gelb: passt nur ohne Faktor, oder 50 ft wird erst hinter dem DER erreicht. Rot: Abheben erst hinter dem DER.
- Faktoren in den Einstellungen: Start 1,25, Landung 1,33 (vom Nutzer am 24.12.2026 festgelegt; nicht aus dem AFM).
- Bahngrafik füllt immer die Breite, Strecken darin maßstäblich, bei Intersection versetzt.

**Climb**
- Immer nur eine Geschwindigkeit, Standard Cruise Climb (intern `vc`). Kein Vergleich nebeneinander. Knöpfe nennen die Konfiguration: „Vy 79 · Flaps T/O“, „Vy 94 · Flaps UP“ (beides Vy, je Klappenstellung; nie „best gradient“, da das nicht immer stimmt).
- Nur Vy (Flaps T/O) und Cruise Climb (Flaps UP), da das Handbuch keine Steigtabelle für V50/Vx hat. V50 nur als Referenz neben VR.
- Bis 50 ft gilt die Startstrecke aus dem Handbuch, danach die gewählte Geschwindigkeit.
- Wind: Modell (bis 2000 ft AGL doppelte Stärke und 30° Rechtsdrehung, darüber konstant) oder Bodenwind für alle Höhen.
- Werte: „Total“ ab Platz bis zur Höhe oder „At altitude“.
- Total-Gradient zählt ab 16 ft über dem DER, geradeaus. „Actual“ rechnet die restliche Bahn als Vorteil an, „DER“ nimmt Abheben am DER an. Über 50 % Anzeige „>50“.
- Zeilen: MSL bis 10.000 ft in 1000er-Schritten, dann 12.000 und 14.000 ft.

**Climb to cruise** (vom Nutzer am 24.12.2026 freigegeben)
- AFM-Tabellen Time/Fuel/Distance (05-19 bis 05-21): Reiseflughöhe (FL) minus Platz-Druckhöhe, immer Flaps UP, 94 KIAS. Distanz mit mittlerem Gegen-/Rückenwind auf Bahnrichtung korrigiert (App-Rechnung).
- Abweichende Temperatur: AFM-Werte bleiben Hauptanzeige, darunter Zeit und Distanz aus den Steigtabellen. Fuel nur laut AFM.
- Graph unter der Steigtabelle: Höhe über Ground Distance, folgt der gewählten Geschwindigkeit.

**Landing** (vom Nutzer am 24.12.2026 gewünscht)
- Klappen LDG, T/O oder UP mit vREF je Masse. Die Wahl wird nicht gespeichert, die App startet immer mit LDG.
- Go-around-Karte: AFM-Steigrate am Platz (Flaps LDG, Fahrwerk aus, MAX), Gradient mit Ground Speed × 0,98. Kein Cruise Tab (ohne Höhenwind nicht sinnvoll).

**AFM-Rechnung (vom Nutzer entschieden)**
- Bodenzuschläge (Gras, soft, Gefälle) multiplizieren und wirken nur auf die Rollstrecke. 50-ft-Strecke = Rollstrecke mit Zuschlägen + (50 ft − Roll ohne Bodenzuschläge).
- Wind wirkt auf beide Strecken, ebenso „wet paved“ bei der Landung (+15 %).
- Landung auf Gras: wet und soft zählen je +10 %.
- Keine Rückenwindgrenze. Alles soll eingebbar sein.
- Geschwindigkeiten nach Massebereich (nächsthöherer Wert). Spritdichte 0,84 kg/l (AFM 06-11).
- Gradient = ROC / Ground Speed × 0,98; TAS aus KCAS (AFM 05-03) und Temperatur in der Höhe (2 °C/1000 ft).
- Die AFM-Seiten und Werte werden mit veröffentlicht. Späteres Hosting klärt der Nutzer mit den Stakeholdern.
- Flugzeug mit TKS (S003) und Klimaanlage (S007). TKS zählt zur Masse (Gallonen, 1,1 kg/l, Tank 8,3 gal; S003 6.4 und 2.16).

## Offen
1. Steigtabelle: „Actual“ behalten oder nur „DER“? Der Nutzer entscheidet nach dem Testen.
2. Nutzer liest die Werte über den POH-Button gegen. S003 (`poh/TKS_DA50.pdf`, Rev. 3): saubere Luft ohne Leistungsänderung. Die Eiswerte (Cruise Climb, Landung Flaps T/O) sind noch nicht in der App. S007 (Klima) fehlt noch.
3. METAR: Ist ein CheckWX-Schlüssel hinterlegt, immer CheckWX (kein Ausweichen), sonst Iowa Environmental Mesonet. Meldungen älter als 2 h werden nicht angeboten, ab 1 h hervorgehoben. CheckWX ist mit echtem Schlüssel noch nicht getestet.
4. GPS, Installation und Offline-Betrieb auf einem echten iPhone testen.
5. Der Schwerpunkt wird nicht geprüft.

## Nächste Schritte
1. UI-Entwurf abschließen
2. Kurze Spezifikation: Formeln, Grenzen, Rundung, Testfälle
3. Handbuchdaten übernehmen und gegenlesen lassen
4. Rechenkern automatisch gegen die Handbuchbeispiele testen
5. Deployment, Offline-Test, danach einige Flüge parallel zur Handrechnung

## Vertraulich
- Die PDFs in `poh/` bleiben in `.gitignore`.
- CheckWX-Schlüssel nie in Code oder Repo, auch nicht verschlüsselt. Er wird pro Gerät in den Einstellungen eingegeben.
