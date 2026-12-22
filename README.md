# DA50 Performance

Offline takeoff, climb and landing performance web app for the Diamond DA50. **Design draft: all performance figures in `src/perfdata.ts` are invented demo values. Not for flight.** The AFM always takes precedence.

- Run: `npm install`, `npm run dev`. Test: `npm test`. Build: `npm run build`.
- Deploy: push to `main`, then in the repository choose Settings > Pages > Source: GitHub Actions.
- iPhone: open the page in Safari, Share > Add to Home Screen, open it once from the icon while online.
- METAR: enter your own CheckWX key in the app. It stays in that device's storage. Never commit a key.
- Directions in the fields are magnetic. METAR wind is true and gets converted with the local variation.
- Airfields: OurAirports (public domain, no guarantee of accuracy). Update: `node scripts/build-airports.mjs <folder with the CSV files>`. Lengths are physical, not TORA.

## Definitions
- DER: end of the TORA. Reserve (takeoff) = TORA − takeoff run. Reserve (landing) = LDA − landing distance over 50 ft.
- Colours: green = distance over 50 ft × safety factor fits. Amber = fits only without the factor, or 50 ft is reached past the DER. Red = lift-off past the DER.
- Total gradient: from 16 ft above the DER to the altitude, straight ahead. "Actual takeoff" counts the runway left after the takeoff distance, "Lift-off at DER" does not.
- Wind model: doubles and veers 30° right from the surface to 2000 ft AGL, constant above.
- Climb tables: Vy and Vclimb only, there is no AFM climb table for V50.
