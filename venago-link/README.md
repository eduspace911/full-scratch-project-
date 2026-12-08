# Venago Link

**The local hardware bridge for the Venago Scratch-based STEM coding platform.**

Venago Link is a small background daemon that runs on the user's computer and lets the browser-based Venago editor talk to USB-connected hardware.

Browsers cannot directly access USB serial ports for security reasons — Venago Link is the missing piece that makes real-time hardware coding possible from the browser.

GitHub repo: https://github.com/Venago-Innovations/scratch_connectivity

Recommended local folder name: `venago-link`

## Architecture

```
Browser (Venago editor)   ←── WebSocket ──→   Venago Link (this)   ←── USB Serial ──→   Hardware
```

## Release Status

This repo currently contains source code plus prebuilt development binaries under `dist/`. A polished public installer, auto-start behavior, and code-signed release flow are still pending.

## For developers

### Prerequisites
- Node.js 18+
- npm

### Setup

```bash
npm install
npm start          # starts the bridge on ws://127.0.0.1:20111
```

On first start, Link downloads the Arduino/toolchain bundle if `tools/` is missing. Keep enough disk space free; the archive observed during clone verification was about 1 GB.

### Notes
- The bridge listens on **port 20111** by default.
- The active serial route is `ws://127.0.0.1:20111/openblock/serialport`.
- The `/openblock/serialport` route name is inherited from OpenBlock and is preserved for compatibility with `venago-vm`.
- Session data is stored under `../.venagoLinkData/link` when run from this repo layout.
- The current route table only exposes serial-port support; BLE/Bluetooth route constants exist in the VM but are not active in this Link server.
- Node 22 is the safest runtime for now. During fresh clone verification on Node 25, the inherited progress-bar code threw after the toolchain download, although the bridge process still started and served port `20111`.

## Current Venago Status

Already present:

- package name and product name are Venago Link
- local HTTP/WebSocket server on port `20111`
- serial port listing, connect, disconnect, read, and write
- Arduino firmware/code upload orchestration through `arduino-cli`
- prebuilt macOS and Windows binaries in `dist/`

Still missing for the PDF scope:

- finished Venago Board identification/handshake
- Venago-specific firmware/protocol packaging
- signed installer flow for macOS/Windows
- polished end-user device manager experience
- hardware validation with the final Venago board

### Verification

Checked on 2026-07-25:

- requiring/instantiating the server from Node succeeded
- a fresh clone started and responded on `http://127.0.0.1:20111`
- `npm run lint` failed on existing style issues in `src/index.js`

## Credits

Venago Link is built on top of the excellent open-source [`openblock-link`](https://github.com/openblockcc/openblock-link) project by the OpenBlock team, licensed under MIT.

## License

MIT © Venago Innovations Private Limited
