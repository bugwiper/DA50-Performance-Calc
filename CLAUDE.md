# DA50 Performance

Offline-Web-App (PWA) für Start-, Steig- und Landeleistung der Diamond DA50. Ziel: GitHub Pages, auf dem iPhone/iPad als Homescreen-App, offline nutzbar. Privates Projekt eines IFR-Piloten.

**Status (22.12.2026): klickbarer UI-Entwurf. Alle Leistungswerte in `src/perfdata.ts` sind erfunden.** Solange `demo: true` gesetzt ist, muss der Warnhinweis sichtbar bleiben.

## Befehle
- `npm install`, `npm run dev`, `npm test`, `npm run build`
- Flugplatzdaten neu bauen: `node scripts/build-airports.mjs <Ordner mit airports.csv und runways.csv von OurAirports>`

## Aufbau
- `src/calc.ts`: reiner Rechenkern ohne DOM. Hier gehört alle Rechenlogik hin, mit Tests in `test/`.
- `src/perfdata.ts`: Handbuchtabellen, Korrekturen, Geschwindigkeiten (derzeit Demo)
- `src/metar.ts`: METAR-Parser und CheckWX-Abruf
- `src/airports.ts`, `public/airports.json`: Flugplätze (OurAirports)
- `src/main.ts`, `src/style.css`, `index.html`: Oberfläche, kein Framework
- `scripts/make-sw.mjs`: erzeugt den Service Worker beim Build
- Oberfläche der App: Englisch. Zustand liegt im localStorage unter `da50v2`; gespeicherte Daten bei Änderungen weiter lesbar halten.

## Sicherheitsregeln
- Nie über den oberen Tabellenrand extrapolieren, sondern kein Ergebnis zeigen. Unterhalb des kleinsten Tabellenwerts gilt der kleinste Wert (konservativ).
- Strecken aufrunden, Gradienten und Steigraten abrunden.
- Rücken- und Seitenwind auf ganze kt aufrunden, Gegenwind abrunden.
- Handbuchwerte nie schätzen oder aus dem Gedächtnis ergänzen. Unleserliches nachfragen. Übernommene Tabellen dem Nutzer zum Gegenlesen vorlegen, erst danach `demo: false`.
- Fehlende Eingaben ergeben eine klare Meldung und nie ein altes Ergebnis.

## Entschieden
**Allgemein**
- Live-Rechnung, kein Calculate-Button. Kein Feld für einen geforderten Gradienten.
- Tabs oben: Aircraft, Takeoff, Landing, Einstellungen. Handy: 2 Spalten, Tablet: 4 Spalten.
- Schnelle Eingabe ist zentral. Leitfall: Der Lotse fragt bei der Clearance, ob 3 kt Rückenwind gehen und ob 4 % Steiggradient noch erreicht werden.

**Aircraft:** Kraftstoff in Gallonen, Anzeige in kg. Sitze einzeln, Tipp auf den Namen setzt das Standardgewicht. Presets. Das Gewicht wirkt auf Start und Landung.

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

**Takeoff**
- DER = Ende der TORA. Reserve = TORA − Ground Roll.
- Grün: Strecke bis 50 ft × Faktor passt in die TORA. Gelb: passt nur ohne Faktor, oder 50 ft wird erst hinter dem DER erreicht. Rot: Abheben erst hinter dem DER.
- Faktoren in den Einstellungen: Start 1,25, Landung 1,43 (Letzteres ist ein Vorschlag, vom Nutzer noch nicht bestätigt).
- Bahngrafik füllt immer die Breite, Strecken darin maßstäblich, bei Intersection versetzt.

**Climb**
- Nur Vy und Vclimb, da das Handbuch keine Steigtabelle für V50/Vx hat. V50 nur als Referenz neben VR.
- Bis 50 ft gilt die Startstrecke aus dem Handbuch, danach die gewählte Geschwindigkeit.
- Wind: Modell (bis 2000 ft AGL doppelte Stärke und 30° Rechtsdrehung, darüber konstant) oder Bodenwind für alle Höhen.
- Werte: „Total“ ab Platz bis zur Höhe oder „At altitude“.
- Total-Gradient zählt ab 16 ft über dem DER, geradeaus. „Actual“ rechnet die restliche Bahn als Vorteil an, „DER“ nimmt Abheben am DER an. Über 50 % Anzeige „>50“.
- Zeilen: MSL bis 10.000 ft in 1000er-Schritten, dann 12.000 und 14.000 ft.

## Offen
1. Ansicht der Steigtabelle: Vergleich beider Geschwindigkeiten (derzeit Standard) oder eine Geschwindigkeit; „Actual“ behalten oder nur „DER“? Der Nutzer entscheidet nach dem Testen.
2. Handbuchtabellen fehlen: Startstrecke, Steigleistung Vy/Vclimb, Landestrecke, Geschwindigkeiten nach Masse, alle Fußnoten, Rechenbeispiele, Revisionsstand. Auch MTOM, max. Landemasse, ausfliegbarer Kraftstoff (49 gal) und Rückenwindgrenze (10 kt) am Handbuch prüfen.
3. CheckWX-Abruf ist nur mit nachgestellten Antworten getestet. Zuerst klären, ob CORS von GitHub Pages aus geht. Falls nicht: kleiner Proxy, z. B. Cloudflare Worker.
4. GPS, Installation und Offline-Betrieb auf einem echten iPhone testen.
5. Leermasse 1450 kg ist nur ein Platzhalter. Der Schwerpunkt wird nicht geprüft.

## Nächste Schritte
1. UI-Entwurf abschließen
2. Kurze Spezifikation: Formeln, Grenzen, Rundung, Testfälle
3. Handbuchdaten übernehmen und gegenlesen lassen
4. Rechenkern automatisch gegen die Handbuchbeispiele testen
5. Deployment, Offline-Test, danach einige Flüge parallel zur Handrechnung

## Vertraulich
- Ein kostenloses GitHub-Konto braucht für Pages ein öffentliches Repo. Handbuchseiten gehören deshalb nie ins Repo: Ablage in `docs/afm/`, vor dem ersten Commit in `.gitignore` eintragen.
- Übernommene Tabellen wären ebenfalls öffentlich. Vorschlag: verschlüsselt ablegen, einmalige Passworteingabe in der App. Vor dem Push mit dem Nutzer klären.
- CheckWX-Schlüssel nie in Code oder Repo. Jeder Nutzer trägt seinen eigenen in den Einstellungen ein.
