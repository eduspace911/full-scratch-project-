const http = require('http');
const url = require('url');
const {Server} = require('ws');
const Emitter = require('events');
const path = require('path');
const fs = require('fs');
const {spawn} = require('child_process');
const fetch = require('node-fetch');
const clc = require('cli-color');
const AvrSimulatorBuilder = require('./simulate/avr-build');

/** Largest sketch accepted by the simulator build endpoint. */
const MAX_SIMULATOR_CODE = 512 * 1024;

/**
 * Default user-data directory (session cache, uploaded projects, etc.).
 * Kept a sibling of the bridge so multiple installs share the same cache.
 */
const DEFAULT_USER_DATA_PATH = path.join(__dirname, '../../.venagoLinkData');

/**
 * Default location of hardware toolchains (arduino-cli, avr-gcc, etc.).
 * Downloaded on first run from the venago-tools GitHub release.
 */
const DEFAULT_TOOLS_PATH = path.join(__dirname, '../tools');

const DEFAULT_HOST = '0.0.0.0';
const DEFAULT_PORT = 20111;

/**
 * Marker used by an already-running Puzzle Code Link to identify itself over HTTP.
 * If a second copy starts on the same port, they can recognise each other
 * and the second one backs off gracefully.
 */
const SERVER_NAME = 'venago-link-server';

/**
 * Wait interval when the port is already held by another Puzzle Code Link instance.
 */
const REOPEN_INTERVAL = 1000 * 1;

/**
 * WebSocket sub-routes exposed by the bridge.
 * NOTE: The `/openblock/*` paths are a protocol contract with the Puzzle Code editor
 * (which inherits them from the upstream Scratch/OpenBlock VM). Do not rename
 * without a coordinated change in the VM's `scratch-link-websocket.js`.
 */
const ROUTERS = {
    '/openblock/serialport': require('./session/serialport') // eslint-disable-line global-require
};

/**
 * Puzzle Code Link — local hardware bridge.
 * Speaks WebSocket to the browser editor on one side and USB serial to
 * connected boards on the other.
 */
class PuzzleCodeLink extends Emitter {
    /**
     * @param {string} userDataPath - the directory to save user data / cache.
     * @param {string} toolsPath - the directory of build and flash tools.
     */
    constructor (userDataPath, toolsPath) {
        super();

        this.userDataPath = path.join(userDataPath || DEFAULT_USER_DATA_PATH, 'link');
        this.toolsPath = toolsPath || DEFAULT_TOOLS_PATH;

        this._port = DEFAULT_PORT;
        this._host = DEFAULT_HOST;
        this._httpServer = http.createServer();
        this._socketServer = new Server({server: this._httpServer});

        this._socketServer.on('connection', (socket, request) => {
            const {pathname} = url.parse(request.url);
            const Session = ROUTERS[pathname];
            let session;
            if (Session) {
                session = new Session(socket, this.userDataPath, this.toolsPath);
                console.info(clc.blackBright('  → new editor connected'));
                this.emit('new-connection');
            } else {
                return socket.close();
            }
            const dispose = () => {
                if (session) {
                    session.dispose();
                    session = null;
                }
            };
            socket.on('close', dispose);
            socket.on('error', dispose);
        })
            .on('error', e => {
                if (e.code !== 'EADDRINUSE') {
                    console.error(clc.red(`ERR!: ${e}`));
                }
            });
    }

    isSameServer (host, port) {
        return new Promise((resolve, reject) => {
            fetch(`http://${host}:${port}`)
                .then(res => res.text())
                .then(text => {
                    if (text === SERVER_NAME) {
                        return resolve(true);
                    }
                    return resolve(false);
                })
                .catch(err => reject(err));
        });
    }

    /**
     * If the toolchain isn't yet downloaded, fetch it from the venago-tools
     * (currently: openblockcc/openblock-tools) GitHub release. Runs once,
     * on first launch, before opening the WebSocket port. Silently no-ops if
     * tools already exist.
     * @returns {Promise<void>}
     */
    ensureToolsDownloaded () {
        return new Promise((resolve, reject) => {
            // Consider tools present if the folder exists and is non-empty.
            let toolsReady = false;
            try {
                toolsReady = fs.existsSync(this.toolsPath) &&
                    fs.readdirSync(this.toolsPath).length > 0;
            } catch (e) { /* fall through and download */ }

            if (toolsReady) return resolve();

            console.info('');
            console.info(clc.yellow('  ⚙  First-time setup — downloading hardware toolchains'));
            console.info(clc.blackBright('     This is a one-time download (~200 MB). May take a few minutes.'));
            console.info('');

            const scriptDir = path.join(__dirname, '..', 'script');
            const runScript = name => new Promise((res, rej) => {
                const p = spawn(process.execPath, [path.join(scriptDir, name)], {
                    stdio: 'inherit',
                    cwd: path.join(__dirname, '..')
                });
                p.on('exit', code => code === 0 ? res() : rej(new Error(`${name} exited with ${code}`)));
                p.on('error', rej);
            });

            runScript('download-tools.js')
                .then(() => runScript('download-firmwares.js'))
                .then(() => {
                    console.info(clc.green('\n  ✓ Toolchains ready.\n'));
                    resolve();
                })
                .catch(reject);
        });
    }

    /**
     * Puzzle Code Simulator: compile a sketch for the virtual Arduino Uno and answer with the
     * HEX program. POST {code} -> {hex, flash, ram, libraries, ms} or {error}.
     * @param {http.IncomingMessage} request request
     * @param {http.ServerResponse} res response
     */
    handleSimulatorCompile (request, res) {
        const headers = {
            'Access-Control-Allow-Origin': '*',
            'Access-Control-Allow-Methods': 'POST, OPTIONS',
            'Access-Control-Allow-Headers': 'Content-Type',
            'Access-Control-Allow-Private-Network': 'true',
            'Content-Type': 'application/json'
        };
        if (request.method === 'OPTIONS') {
            res.writeHead(204, headers);
            return res.end();
        }
        if (request.method !== 'POST') {
            res.writeHead(405, headers);
            return res.end(JSON.stringify({error: 'Use POST'}));
        }
        let body = '';
        let tooLarge = false;
        request.on('data', chunk => {
            body += chunk;
            if (body.length > MAX_SIMULATOR_CODE) {
                tooLarge = true;
                request.destroy();
            }
        });
        request.on('end', () => {
            if (tooLarge) return;
            let code;
            try {
                code = JSON.parse(body).code;
            } catch (e) {
                code = null;
            }
            if (typeof code !== 'string' || !code.trim()) {
                res.writeHead(400, headers);
                return res.end(JSON.stringify({error: 'No program code was sent.'}));
            }
            if (!this._simulatorBuilder) {
                this._simulatorBuilder = new AvrSimulatorBuilder(this.toolsPath, this.userDataPath);
            }
            console.info(clc.blackBright('  Simulator: building program...'));
            this._simulatorBuilder.build(code)
                .then(result => {
                    console.info(clc.green(`  ✓ Simulator build ready (${result.flash} bytes, ${result.ms} ms)`));
                    res.writeHead(200, headers);
                    res.end(JSON.stringify(result));
                })
                .catch(err => {
                    console.info(clc.yellow('  Simulator build failed (error shown in the editor)'));
                    res.writeHead(200, headers);
                    res.end(JSON.stringify({error: err.message}));
                });
        });
    }

    /**
     * Start listening for connections. Ensures the toolchain is downloaded
     * first, then binds the WebSocket + HTTP servers.
     * @param {number} port - the port to listen on.
     * @param {string} host - the host interface to listen on.
     */
    listen (port, host) {
        if (port) this._port = port;
        if (host) this._host = host;

        this._httpServer.on('request', (request, res) => {
            if (request.url === '/') {
                res.writeHead(200, {'Content-Type': 'text/html'});
                res.end(SERVER_NAME);
            } else if (request.url === '/venago/simulate/compile') {
                this.handleSimulatorCompile(request, res);
            }
        });

        this._httpServer.on('error', e => {
            this.isSameServer('127.0.0.1', this._port).then(isSame => {
                if (isSame) {
                    console.log(`Port is already used by another Puzzle Code Link, will try reopening after ${REOPEN_INTERVAL} ms`); // eslint-disable-line max-len
                    setTimeout(() => {
                        this._httpServer.close();
                        this._httpServer.listen(this._port, this._host);
                    }, REOPEN_INTERVAL);
                    this.emit('port-in-use');
                } else {
                    const info = `ERR!: error while trying to listen port ${this._port}: ${e}`;
                    console.error(clc.red(info));
                    this.emit('error', info);
                }
            });
        });

        this.ensureToolsDownloaded()
            .catch(err => {
                console.error(clc.red(`\n  ✗ Failed to download toolchains: ${err.message}`));
                console.error(clc.blackBright('    Bridge will still start — hardware may work in read-only mode.\n'));
            })
            .then(() => {
                this._httpServer.listen(this._port, '0.0.0.0', () => {
                    this.emit('ready');
                    console.info(clc.cyan('╔════════════════════════════════════════════════════════╗'));
                    console.info(clc.cyan('║                                                        ║'));
                    console.info(clc.cyan('║   ') + clc.white.bold('Puzzle Code Link') + clc.cyan('  ·  Hardware bridge is running          ║'));
                    console.info(clc.cyan('║                                                        ║'));
                    console.info(clc.cyan('╚════════════════════════════════════════════════════════╝'));
                    console.info(clc.green('  ✓ Listening on: ') + clc.white(`http://${this._host}:${this._port}`));
                    console.info(clc.green('  ✓ Ready to connect Puzzle Code Board / Arduino / compatible devices'));
                    console.info(clc.blackBright('  Keep this window open. Close it to disconnect hardware.\n'));
                });
            });
    }
}

module.exports = PuzzleCodeLink;
