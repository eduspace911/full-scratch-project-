#!/usr/bin/env node
const PuzzleCodeLink = require('../src/index');

// Keep Puzzle Code Link running when one request fails (e.g. a port that is busy or unplugged).
process.on('unhandledRejection', reason => {
    console.warn('Puzzle Code Link: request failed:', reason && reason.message ? reason.message : reason);
});

const link = new PuzzleCodeLink();
link.listen();

link.on('ready', () => {
    /* handled by the branded banner in src/index.js */
});

link.on('address-in-use', () => {
    console.info('Address in use.');
});
