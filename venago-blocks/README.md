# Venago Blocks

The Blockly/OpenBlock block rendering package used by the Venago editor.

This package is forked from `openblock-blocks`. It remains named `openblock-blocks` in `package.json` because `venago-gui` imports it by that package name.

GitHub repo: https://github.com/Venago-Innovations/scratch_packaged

Recommended local folder name: `venago-blocks`

## Role In The System

`venago-blocks` renders the Scratch-style blocks and workspace. It is not started as a separate service. It is bundled into `venago-gui` by Webpack.

Important areas:

- `core/colours.js` contains source color constants.
- `blockly_compressed_*.js` and `blocks_compressed_*.js` contain compiled Blockly bundles.
- `dist/` contains compiled files consumed by the GUI.
- `shim/` exposes the compiled bundles to Webpack.

## Current Venago Status

Already present:

- Venago palette updates in source color files
- Venago palette updates in compiled bundles
- compatibility with `venago-gui` through the inherited `openblock-blocks` package name

Important limitation:

- The GUI loads compiled bundles, not only `core/colours.js`.
- If colors or Blockly internals change, source and compiled files must stay in sync.

## Build

For a normal fresh clone used by `venago-gui`, install dependencies without running the inherited build lifecycle:

```bash
npm install --ignore-scripts
```

The compiled Blockly bundles are committed, so this is enough for the editor to run.

The inherited build command is:

```bash
npm run prepublish
```

Checked on 2026-07-25:

- rebuild failed on this machine because the script expects `python`/Python 2
- `python3` exists, but the OpenBlock/Blockly build script explicitly requires Python 2
- the existing compiled bundles are present and usable, but the build process should be modernized or Python 2 should be provided before deeper Blockly work
- fresh clone dependency install passed with `npm install --ignore-scripts`

## Upstream Credit

Based on the MIT-licensed OpenBlock Blocks project:

https://github.com/openblockcc/openblock-blocks
