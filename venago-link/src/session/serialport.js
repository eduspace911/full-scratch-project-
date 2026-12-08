const {SerialPort} = require('serialport');
const ansi = require('ansi-string');

const Session = require('./session');
const Arduino = require('../upload/arduino');
const Microbit = require('../upload/microbit');
const usbId = require('../lib/usb-id');

const fs = require('fs');
const path = require('path');
const {spawn} = require('child_process');

const PERIPHERAL_UNPLUG_CHECK_INTERVAL = 100;

class SerialportSession extends Session {
    constructor (socket, userDataPath, toolsPath) {
        super(socket);

        this.userDataPath = userDataPath;
        this.toolsPath = toolsPath;

        this._type = 'serialport';
        this.peripheral = null;
        this.peripheralParams = null;
        this.services = null;
        this.reportedPeripherals = {};
        this.connectStateDetectorTimer = null;
        this.peripheralsScanorTimer = null;
        this.isRead = false;
        this.isInDisconnect = false;
        this.tool = null;
        this.uploadLogPath = null;
        this.compiledProgram = null;
    }

    async didReceiveCall (method, params, completion) {
        switch (method) {
        case 'discover':
            this.discover(params);
            completion(null, null);
            break;
        case 'connect':
            await this.connect(params);
            completion(null, null);
            break;
        case 'disconnect':
            await this.disconnect();
            completion(null, null);
            break;
        case 'updateBaudrate':
            completion(await this.updateBaudrate(params), null);
            break;
        case 'write':
            completion(await this.write(params), null);
            break;
        case 'read':
            await this.read(params);
            completion(null, null);
            break;
        case 'compile':
            try {
                completion(await this.compile(params), null);
            } catch (error) {
                completion(null, error.message);
            }
            break;
        case 'upload': {
            completion(await this.upload(params), null);
            break;
        }
        case 'uploadFirmware':
            completion(await this.uploadFirmware(params), null);
            break;
        case 'abortUpload':
            completion(await this.abortUpload(), null);
            break;
        case 'getServices':
            completion((this.services || []).map(service => service.uuid), null);
            break;
        case 'pingMe':
            completion('willPing', null);
            this.sendRemoteRequest('ping', null, result => {
                console.log(`Got result from ping: ${result}`);
            });
            break;
        default:
            throw new Error('Method not found');
        }
    }

    discover (params) {
        if (this.services) {
            throw new Error('cannot discover when connected');
        }

        const {filters} = params;

        if (!Array.isArray(filters.pnpid) || filters.pnpid.length < 1) {
            throw new Error('discovery request must include filters');
        }

        this.reportedPeripherals = {};
        this.lastPeripheralListKey = null;

        if (this.peripheralsScanorTimer) {
            clearInterval(this.peripheralsScanorTimer);
        }
        const scan = () => {
            SerialPort.list().then(peripheral => {
                this.onAdvertisementReceived(peripheral, filters);
            })
                .catch(err => console.warn(`Serial port scan failed: ${err.message}`));
        };
        scan();
        this.peripheralsScanorTimer = setInterval(scan, 500);
    }

    /**
     * Puzzle Code: describe a serial port for the editor's connection menu.
     * Bluetooth serial ports (HC-05 / HC-06, ESP32 Classic Bluetooth) appear as COM ports
     * after pairing. On Windows a paired device can have an outgoing port (this PC connects
     * to the module: what HC-05 / HC-06 / ESP32 use) and an incoming port (address
     * 000000000000: the other device, e.g. a phone app, connects to this PC). Incoming
     * ports are listed too, labelled as such, so a paired phone can be used for testing.
     * @param {object} device - entry from SerialPort.list().
     * @return {?object} port info, or null if the port should not be listed.
     */
    describePort (device) {
        const vendorId = String(device.vendorId).toUpperCase();
        const productId = String(device.productId).toUpperCase();
        const pnpid = `USB\\VID_${vendorId}&PID_${productId}`;
        const text = `${device.pnpId || ''} ${device.path || ''} ${device.manufacturer || ''} ${device.friendlyName || ''}`;
        const isBluetooth = /BTHENUM|bluetooth|rfcomm/i.test(text);
        const isIncoming = isBluetooth && /_0{12}[_&]|&0{12}_/i.test(device.pnpId || '');

        let boardName = usbId[pnpid];
        if (!boardName) {
            if (isIncoming) {
                boardName = 'Bluetooth – incoming (the other device connects to this PC)';
            } else {
                boardName = isBluetooth ? 'Bluetooth device' : (device.manufacturer || 'Unknown device');
            }
        }
        return {
            pnpid,
            info: {
                peripheralId: device.path,
                name: `${boardName} (${device.path})`,
                path: device.path,
                boardName,
                transport: isBluetooth ? 'bluetooth' : 'serial',
                incoming: isIncoming,
                known: !!usbId[pnpid]
            }
        };
    }

    onAdvertisementReceived (peripheral, filters) {
        if (!peripheral) return;
        const listAll = filters.pnpid.includes('*');
        const current = {};
        peripheral.forEach(device => {
            const port = this.describePort(device);
            if (!port) return;
            if (!listAll && !filters.pnpid.includes(port.pnpid)) return;
            current[device.path] = port.info;
            const isNew = !this.reportedPeripherals[device.path];
            this.reportedPeripherals[device.path] = device;
            if (isNew) {
                this.sendRemoteRequest('didDiscoverPeripheral', port.info);
            }
        });

        // Puzzle Code: send the complete list whenever it changes, so unplugged ports disappear
        // from the editor's port menu.
        const key = Object.keys(current).sort()
            .join('|');
        if (key !== this.lastPeripheralListKey) {
            this.lastPeripheralListKey = key;
            Object.keys(this.reportedPeripherals).forEach(path => {
                if (!current[path]) delete this.reportedPeripherals[path];
            });
            this.sendRemoteRequest('didUpdatePeripheralList', {peripherals: Object.values(current)});
        }
    }

    connect (params, isConnectAfterUpload = false) {
        return new Promise((resolve, reject) => {
            if (this.peripheral && this.peripheral.isOpen === true) {
                return reject(new Error('already connected to peripheral'));
            }

            const {peripheralId, peripheralConfig} = params;
            const peripheral = this.reportedPeripherals[peripheralId];

            if (!peripheral) {
                return reject(new Error(`invalid peripheral ID: ${peripheralId}`));
            }
            // Remember the USB chip, e.g. 303A = the board's own Espressif USB port.
            this.connectedVendorId = String(peripheral.vendorId || '').toUpperCase();

            if (this.peripheralsScanorTimer) {
                clearInterval(this.peripheralsScanorTimer);
                this.peripheralsScanorTimer = null;
            }

            const port = new SerialPort({
                path: peripheral.path,
                baudRate: peripheralConfig.config.baudRate,
                dataBits: peripheralConfig.config.dataBits,
                stopBits: peripheralConfig.config.stopBits,
                autoOpen: false
            });

            const rts = (typeof peripheralConfig.config.rts === 'undefined') ?
                true : peripheralConfig.config.rts;

            const dtr = (typeof peripheralConfig.config.dtr === 'undefined') ?
                true : peripheralConfig.config.dtr;

            try {
                port.open(openErr => {
                    if (openErr) {
                        if (isConnectAfterUpload === true) {
                            this.sendRemoteRequest('uploadError', {
                                message: ansi.red + openErr.message
                            });
                            this.sendRemoteRequest('peripheralUnplug', null);
                        }

                        if (openErr.message.includes('Access denied')) {
                            this.sendRemoteRequest('connectError', {
                                message: 'Access denied'
                            });
                        }

                        if (openErr.message.includes('Open (SetCommState): Unknown error code 31')) {
                            this.sendRemoteRequest('connectError', {
                                message: 'Unknown error code 31'
                            });
                        }

                        return reject(new Error(openErr));
                    }

                    port.set({rts: rts, dtr: dtr}, setErr => {
                        if (setErr) {
                            if (isConnectAfterUpload === true) {
                                this.sendRemoteRequest('peripheralUnplug', null);
                            }
                            return reject(new Error(setErr));
                        }

                        this.peripheral = port;
                        this.peripheralParams = params;

                        this.connectStateDetectorTimer = setInterval(() => {
                            if (this.peripheral.isOpen === false) {
                                clearInterval(this.connectStateDetectorTimer);
                                this.disconnect();
                                this.sendRemoteRequest('peripheralUnplug', null);
                            }
                        }, PERIPHERAL_UNPLUG_CHECK_INTERVAL);

                        port.on('data', rev => {
                            this.onMessageCallback(rev);
                        });

                        port.on('error', error => {
                            console.log('Puzzle Code Link Error:', error);
                            this.disconnect();
                            this.sendRemoteRequest('peripheralUnplug', null);
                        });

                        resolve();
                    });
                });
            } catch (err) {
                reject(err);
            }
        });
    }

    onMessageCallback (rev) {
        const params = {
            encoding: 'base64',
            message: rev.toString('base64')
        };

        if (this.isRead) {
            this.sendRemoteRequest('onMessage', params);
        }
    }

    updateBaudrate (params) {
        return new Promise((resolve, reject) => {
            if (this.isInDisconnect) {
                return resolve();
            }

            this.peripheralParams.peripheralConfig.config.baudRate = params.baudRate;

            this.peripheral.update(params, err => {
                if (err) {
                    return reject(
                        new Error(`Error while attempting to update baudrate: ${err.message}`)
                    );
                }

                const rts = (typeof this.peripheralParams.peripheralConfig.config.rts === 'undefined') ?
                    true : this.peripheralParams.peripheralConfig.config.rts;

                const dtr = (typeof this.peripheralParams.peripheralConfig.config.dtr === 'undefined') ?
                    true : this.peripheralParams.peripheralConfig.config.dtr;

                this.peripheral.set({rts: rts, dtr: dtr}, setErr => {
                    if (setErr) {
                        this.sendRemoteRequest('peripheralUnplug', null);
                        return reject(new Error(setErr));
                    }

                    return resolve();
                });
            });
        });
    }

    write (params) {
        return new Promise((resolve, reject) => {
            const {message, encoding} = params;
            const buffer = Buffer.from(message, encoding);

            try {
                if (!this.isInDisconnect) {
                    this.peripheral.write(buffer, 'binary', err => {
                        if (err) {
                            return reject(
                                new Error(`Error while attempting to write: ${err.message}`)
                            );
                        }
                    });

                    this.peripheral.drain(() => resolve(buffer.length));
                }

                return resolve();
            } catch (err) {
                return reject(err);
            }
        });
    }

    read () {
        this.isRead = true;
    }

    disconnect () {
        this.isInDisconnect = true;

        return new Promise((resolve, reject) => {
            if (this.peripheral && this.peripheral.isOpen === true) {
                if (this.connectStateDetectorTimer) {
                    clearInterval(this.connectStateDetectorTimer);
                    this.connectStateDetectorTimer = null;
                }

                const peripheral = this.peripheral;

                try {
                    peripheral.pause();

                    peripheral.flush(() => {
                        peripheral.close(error => {
                            if (error) {
                                this.isInDisconnect = false;
                                return reject(Error(error));
                            }

                            this.isInDisconnect = false;
                            return resolve();
                        });
                    });
                } catch (err) {
                    this.isInDisconnect = false;
                    return reject(err);
                }
            } else {
                return resolve();
            }
        });
    }

    openUploadTerminal () {
        // This terminal integration currently supports Windows only.
        if (process.platform !== 'win32') {
            return;
        }

        try {
            fs.mkdirSync(this.userDataPath, {recursive: true});

            this.uploadLogPath = path.join(
                this.userDataPath,
                'venago-upload.log'
            );

            fs.writeFileSync(
                this.uploadLogPath,
                `Puzzle Code upload started: ${new Date().toLocaleString()}\r\n`,
                'utf8'
            );

            const safeLogPath = this.uploadLogPath.replace(/'/g, "''");

            const scriptPath = path.join(
                this.userDataPath,
                'watch-venago-upload.ps1'
            );

            const script = [
                "$Host.UI.RawUI.WindowTitle = 'Puzzle Code Upload Console'",
                "Write-Host 'Puzzle Code upload output. Keep this window open while uploading.'",
                `Get-Content -LiteralPath '${safeLogPath}' -Wait -Tail 20`
            ].join('\r\n');

            fs.writeFileSync(scriptPath, script, 'utf8');

            const terminal = spawn(
                'powershell.exe',
                [
                    '-NoLogo',
                    '-NoExit',
                    '-ExecutionPolicy',
                    'Bypass',
                    '-File',
                    scriptPath
                ],
                {
                    detached: true,
                    stdio: 'ignore',
                    windowsHide: false
                }
            );

            terminal.on('error', error => {
                console.error(
                    'Unable to open Puzzle Code upload terminal:',
                    error.message
                );

                this.logUploadMessage(
                    `Unable to open terminal: ${error.message}\r\n`
                );
            });

            terminal.unref();
        } catch (error) {
            console.error(
                'Unable to prepare Puzzle Code upload terminal:',
                error.message
            );
        }
    }

    logUploadMessage (message) {
        if (!this.uploadLogPath) {
            return;
        }

        try {
            const plainMessage = String(message).replace(
                /\x1B\[[0-?]*[ -/]*[@-~]/g,
                ''
            );

            fs.appendFileSync(this.uploadLogPath, plainMessage, 'utf8');
        } catch (error) {
            console.error(
                'Unable to write Puzzle Code upload log:',
                error.message
            );
        }
    }

    /**
     * Puzzle Code: an ESP32-S2/S3/C3/C6 plugged into its own USB port (Espressif USB, VID 303A)
     * only shows Serial.print output in the terminal when "USB CDC On Boot" is enabled; with
     * the default, Serial goes to the UART pins instead. Boards with a CH340/CP2102 chip keep
     * the default.
     * @param {object} config device config from the editor
     * @return {object} config to build with
     */
    usbSerialConfig (config) {
        if (this.connectedVendorId !== '303A' || !config || !config.fqbn) return config;
        const fix = fqbn => String(fqbn).replace('CDCOnBoot=default', 'CDCOnBoot=cdc');
        const fqbn = typeof config.fqbn === 'string' ? fix(config.fqbn) :
            Object.keys(config.fqbn).reduce((all, os) => Object.assign(all, {[os]: fix(config.fqbn[os])}), {});
        return Object.assign({}, config, {fqbn});
    }

    async compile (params) {
        const {message, encoding} = params;
        const config = this.usbSerialConfig(params.config);
        const code = Buffer.from(message, encoding).toString();
        if (config.type !== 'arduino') {
            throw new Error('Standalone compilation is only supported for Arduino devices.');
        }

        const configKey = JSON.stringify(config);
        if (this.compiledProgram &&
            this.compiledProgram.code === code &&
            this.compiledProgram.configKey === configKey &&
            this.compiledProgram.peripheralPath === this.peripheral.path) {
            this.tool = this.compiledProgram.tool;
            this.sendstd(`${ansi.green_dark}Program unchanged; reusing the successful build.\n`);
            return 'Success';
        }

        const arduinoConfig = Object.assign({}, config);
        this.tool = new Arduino(
            this.peripheral.path,
            arduinoConfig,
            this.userDataPath,
            this.toolsPath,
            this.sendstd.bind(this)
        );

        this.sendRemoteRequest('setUploadAbortEnabled', true);

        try {
            const exitCode = await this.tool.build(code);
            if (exitCode !== 'Success') {
                throw new Error('Compilation aborted');
            }

            this.compiledProgram = {
                code,
                configKey,
                peripheralPath: this.peripheral.path,
                tool: this.tool
            };
            return 'Success';
        } catch (error) {
            this.tool = null;
            throw error;
        } finally {
            this.sendRemoteRequest('setUploadAbortEnabled', false);
        }
    }

    async upload (params) {
        // Open the terminal when the GUI sends an upload request.
        this.openUploadTerminal();

        const {message, encoding} = params;
        const config = this.usbSerialConfig(params.config);
        const code = Buffer.from(message, encoding).toString();

        const {baudRate} = this.peripheralParams.peripheralConfig.config;

        switch (config.type) {
        case 'arduino': {
            const compiledProgram = this.compiledProgram &&
                this.compiledProgram.code === code &&
                this.compiledProgram.configKey === JSON.stringify(config) &&
                this.compiledProgram.peripheralPath === this.peripheral.path ?
                this.compiledProgram : null;
            this.tool = compiledProgram ? compiledProgram.tool : new Arduino(
                this.peripheral.path,
                Object.assign({}, config),
                this.userDataPath,
                this.toolsPath,
                this.sendstd.bind(this),
                this.sendRemoteRequest.bind(this)
            );

            try {
                this.sendRemoteRequest('setUploadAbortEnabled', true);

                const exitCode = compiledProgram ? 'Success' : await this.tool.build(code);

                if (exitCode === 'Success') {
                    this.compiledProgram = null;
                    try {
                        this.sendstd(`${ansi.clear}Disconnect serial port\n`);
                        await this.disconnect();

                        this.sendstd(
                            `${ansi.clear}Disconnected successfully, flash program starting...\n`
                        );

                        const flashExitCode = await this.tool.flash();

                        await this.connect(this.peripheralParams, true);

                        this.sendRemoteRequest('uploadSuccess', {
                            aborted: flashExitCode === 'Aborted'
                        });
                    } catch (err) {
                        this.sendRemoteRequest('uploadError', {
                            message: ansi.red + err.message
                        });

                        this.sendRemoteRequest('peripheralUnplug', null);
                    }
                } else if (exitCode === 'Aborted') {
                    this.sendRemoteRequest('uploadSuccess', {
                        aborted: true
                    });
                }
            } catch (err) {
                this.sendRemoteRequest('uploadError', {
                    message: ansi.red + err.message
                });
            }
            break;
        }

        case 'microbit':
            this.tool = new Microbit(
                this.peripheral.path,
                config,
                this.userDataPath,
                this.toolsPath,
                this.sendstd.bind(this),
                this.sendRemoteRequest.bind(this)
            );

            try {
                this.sendRemoteRequest('setUploadAbortEnabled', true);

                await this.disconnect();

                const exitCode = await this.tool.flash(code);

                await this.connect(this.peripheralParams, true);
                await this.updateBaudrate({baudRate: 115200});

                this.sendstd(`${ansi.clear}Reset device\n`);

                await this.write({
                    message: '04',
                    encoding: 'hex'
                });

                await this.updateBaudrate({baudRate: baudRate});

                this.sendRemoteRequest('uploadSuccess', {
                    aborted: exitCode === 'Aborted'
                });
            } catch (err) {
                this.sendRemoteRequest('uploadError', {
                    message: ansi.red + err.message
                });

                this.sendRemoteRequest('peripheralUnplug', null);
            }
            break;
        }

        this.tool = null;
    }

    async uploadFirmware (params) {
        switch (params.type) {
        case 'arduino':
            this.tool = new Arduino(
                this.peripheral.path,
                params,
                this.userDataPath,
                this.toolsPath,
                this.sendstd.bind(this)
            );

            try {
                this.sendRemoteRequest('setUploadAbortEnabled', true);

                this.sendstd(`${ansi.clear}Disconnect serial port\n`);
                await this.disconnect();

                this.sendstd(
                    `${ansi.clear}Disconnected successfully, flash program starting...\n`
                );

                const flashExitCode = await this.tool.flashRealtimeFirmware();

                await this.connect(this.peripheralParams, true);

                this.sendRemoteRequest('uploadSuccess', {
                    aborted: flashExitCode === 'Aborted'
                });
            } catch (err) {
                this.sendRemoteRequest('uploadError', {
                    message: ansi.red + err.message
                });
            }
            break;
        }

        this.tool = null;
    }

    async abortUpload () {
        if (this.tool !== null) {
            this.tool.abortUpload();
        }
    }

    sendstd (message) {
        // Preserve the existing GUI upload-output behavior.
        if (this._socket) {
            this.sendRemoteRequest('uploadStdout', {
                message: message
            });
        }

        // Also write upload output to the terminal log.
        this.logUploadMessage(message);
    }

    dispose () {
        this.disconnect();
        super.dispose();

        this.socket = null;
        this.peripheral = null;
        this.peripheralParams = null;
        this.services = null;
        this.reportedPeripherals = {};

        if (this.connectStateDetectorTimer) {
            clearInterval(this.connectStateDetectorTimer);
            this.connectStateDetectorTimer = null;
        }

        if (this.peripheralsScanorTimer) {
            clearInterval(this.peripheralsScanorTimer);
            this.peripheralsScanorTimer = null;
        }
    }
}

module.exports = SerialportSession;
