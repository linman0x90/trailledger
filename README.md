# TrailLedger

A community trail map for neighbors who walk and hike around Mason County, WA.
Record trails with GPS, see elevation, leave notes and geotagged photos, and log
when each trail was last maintained.

Runs on iPhone, Android and the web from one Expo (React Native) codebase.

## Status

- [x] Map centered on Mason County with shaded relief (all platforms) and 3D terrain (web)
- [x] Shows your location
- [ ] Record a trail with GPS and show its elevation profile
- [ ] Notes and geotagged photos pinned along trails
- [ ] Maintenance log (last maintained date, work done)
- [ ] Shared accounts and sync (Supabase)
- [ ] Offline map downloads

## Running it

Requires Node 20.19+.

```bash
npm install
npm run web          # open in a browser
npx expo run:android # build and run on an Android device/emulator
npx expo run:ios     # build and run on iOS (needs a Mac), or use EAS Build
```

The map uses MapLibre Native, which is not included in Expo Go, so phones need a
development build (`npx expo run:android`, or `npx eas-cli@latest build --profile development`).

### Android phone, built on Windows

One-time setup, all per-user (no admin):

- Java 17 (Temurin zip) unpacked in `%LOCALAPPDATA%\Programs\jdk17`
- Android command-line tools in `%LOCALAPPDATA%\Android\Sdk\cmdline-tools\latest`, then
  `android sdk install platform-tools platforms/android-37.0 build-tools/37.0.0 ndk/27.1.12297006 cmake/3.31.6`
  (versions from `node_modules/react-native/gradle/libs.versions.toml`)
- On the phone: Developer options → USB debugging on; plug in and tap Allow

Then, with the phone plugged in:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\android.ps1
```

It installs the app and starts the dev server; code changes reload on the phone.
CMake 3.31.6 is needed because the ninja in the default CMake 3.22.1 fails on the
long paths react-native-worklets creates under this folder.

## Map data

- Basemap: [OpenFreeMap](https://openfreemap.org) (OpenStreetMap data), no API key
- Elevation: [AWS Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) (USGS 3DEP), no API key

## Project layout

- `src/app/` – screens (Expo Router)
- `src/components/trail-map.tsx` – native map; `trail-map.web.tsx` – web map
- `src/lib/map-style.ts` – basemap + elevation style
- `src/lib/region.ts` – the area the app covers
