# Graveyard Keeper Mini — Desktop (Electron)

Offline Windows portable build of the cemetery pixel mini-game.

## Develop

```bash
cd graveyard-desktop
npm install
npm start
```

## Build Windows portable .exe (from Linux/macOS/Windows)

```bash
cd graveyard-desktop
npm install
CSC_IDENTITY_AUTO_DISCOVERY=false npm run pack:win
```

Output: `dist/GraveyardKeeperMini-1.0.0-win-x64.exe`

Notes:

- `signAndEditExecutable` is disabled so Linux CI can cross-build without Wine.
- Game assets live in `www/` (offline fonts, no Google Fonts CDN).
