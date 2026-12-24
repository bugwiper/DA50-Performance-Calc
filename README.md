# DA50 Performance

Offline takeoff, climb and landing performance web app for the Diamond DA50. **Draft: the AFM values are transcribed but not yet verified, and icing conditions (S003) and the air conditioning supplement are not covered. Not for flight.** The AFM always takes precedence.

- Run: `npm install`, `npm run dev`. Test: `npm test`. Build: `npm run build`.
- Release (this is what publishes the app): raise the version with `npm version <x.y.z> --no-git-tag-version`, commit, push `main`, then `gh release create v<x.y.z> --target main --notes "..."`. A push alone only runs the tests.
- Pages setup: Settings > Pages > Source: GitHub Actions; the `github-pages` environment must allow tags `v*`.
- iPhone: open the page in Safari, Share > Add to Home Screen, open it once from the icon while online.
- METAR: with your own CheckWX key (entered in the app, stays on that device, never commit it) from CheckWX, otherwise from the Iowa Environmental Mesonet. Not an official briefing source. aviationweather.gov sends no CORS header, so it would need a proxy.
- Directions in the fields are magnetic. METAR wind is true and gets converted with the local variation.
- Airfields: OurAirports (public domain, no guarantee of accuracy). Update: `node scripts/build-airports.mjs <folder with the CSV files>`. Lengths are physical, not TORA.

## Definitions
- DER: end of the TORA. Reserve (takeoff) = TORA − takeoff run. Reserve (landing) = LDA − landing distance over 50 ft.
- Colours: green = distance over 50 ft × safety factor fits. Amber = fits only without the factor, or 50 ft is reached past the DER. Red = lift-off past the DER.
- Total gradient: from 16 ft above the DER to the altitude, straight ahead. "Actual takeoff" counts the runway left after the takeoff distance, "Lift-off at DER" does not.
- Wind model: doubles and veers 30° right from the surface to 2000 ft AGL, constant above.
- Climb tables: take-off climb (Vy 79 KIAS, flaps T/O) and cruise climb (94 KIAS, flaps UP), both at 90% power. Gradient = rate of climb / ground speed × 0.98.
- Climb to cruise: AFM time, fuel and distance tables (05-19 to 05-21, ISA), cruise value minus airfield value; ground distance corrected for the mean headwind.
- Landing with flaps LDG (05-25 to 05-27) or T/O and UP (05-28 to 05-30), vREF per flap position and mass (04-45). Go-around climb (05-31 to 05-34).
- AFM data and page images: `python3 scripts/build-afm.py <AFM.pdf>` (issue 018; check the page numbers for a new issue).
