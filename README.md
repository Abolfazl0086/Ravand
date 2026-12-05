# Ravand

Ravand 1.2 — major design integration

## Application files

- `index.html`: web application and PWA entry point.
- `app.html`: Android WebView / OTA HTML payload.
- `ravand-core.js`: readable source copy of the integration layer. The same core is embedded inline in both HTML entry points so the Android OTA payload remains self-contained.
- `sw.js`: web PWA service worker and offline shell.
- `manifest.webmanifest` and `icons/`: PWA metadata and application icons.
- `design-reference.html`: untouched copy of the supplied new design, retained as the visual reference.

## Data compatibility

The new application reads and migrates the previous `karha-v1` task/project data into `rv1`, and continues writing a compatible legacy task/project snapshot. Existing attachment blobs use the previous `karha-files` IndexedDB store. Backup import accepts both the previous v1 format and the new v2 format.

## Release metadata

- Application version: 1.2
- OTA / web shell version: 15
- PWA cache: `ravand-shell-v17`

## Android packaging note

This repository contains the Android OTA HTML payload, not the native Android Studio wrapper project. Native wrapper changes or APK builds require the Android project source separately.
