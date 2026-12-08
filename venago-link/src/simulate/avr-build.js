/**
 * Puzzle Code Simulator build: compile an Arduino sketch for a virtual Arduino Uno (ATmega328P)
 * using avr-gcc directly (no arduino-cli needed) and return the Intel HEX program that the
 * editor runs in its in-browser AVR simulator (avr8js).
 *
 * - The Arduino core is compiled once and cached (core.a).
 * - Libraries named in #include lines are found in the AVR core libraries and in
 *   tools/Arduino/libraries, compiled once and cached.
 * - Function prototypes are added like the Arduino IDE does, so functions may be used
 *   before they are defined.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const {spawn} = require('child_process');

const MCU = 'atmega328p';
const DEFINES = ['-DF_CPU=16000000L', '-DARDUINO=10819', '-DARDUINO_AVR_UNO', '-DARDUINO_ARCH_AVR'];
const C_FLAGS = ['-c', '-g', '-Os', '-w', '-ffunction-sections', '-fdata-sections', `-mmcu=${MCU}`];
const CPP_FLAGS = C_FLAGS.concat(['-std=gnu++11', '-fpermissive', '-fno-exceptions',
    '-fno-threadsafe-statics', '-Wno-error=narrowing']);
const S_FLAGS = ['-c', '-g', '-x', 'assembler-with-cpp', `-mmcu=${MCU}`];
const SOURCE_EXT = /\.(c|cpp|S)$/;
const MAX_LOG = 6000;

const run = (cmd, args, cwd) => new Promise(resolve => {
    const p = spawn(cmd, args, {cwd, windowsHide: true});
    let out = '';
    p.stdout.on('data', d => (out += d));
    p.stderr.on('data', d => (out += d));
    p.on('error', err => resolve({code: -1, out: err.message}));
    p.on('exit', code => resolve({code, out}));
});

const listSources = (dir, recursive) => {
    const result = [];
    if (!fs.existsSync(dir)) return result;
    for (const entry of fs.readdirSync(dir, {withFileTypes: true})) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            if (recursive && !/^(examples|extras|test|tests|docs)$/i.test(entry.name)) {
                result.push(...listSources(full, true));
            }
        } else if (SOURCE_EXT.test(entry.name)) {
            result.push(full);
        }
    }
    return result;
};

const findIncludes = text => {
    const names = new Set();
    const re = /^\s*#\s*include\s*[<"]([^>"]+)[>"]/gm;
    let m;
    while ((m = re.exec(text))) names.add(m[1]);
    return [...names];
};

/**
 * Arduino-style prototypes for functions defined at top level, inserted after the
 * last #include line, so blocks' custom functions can be called before their definition.
 * @param {string} code sketch code
 * @returns {string} code with prototypes
 */
const addPrototypes = code => {
    const protos = [];
    const re = /^([A-Za-z_][\w \t\*&:<>,]*?[ \t\*&])([A-Za-z_]\w*)[ \t]*\(([^()]*)\)\s*\{/gm;
    let m;
    while ((m = re.exec(code))) {
        const type = m[1].trim();
        const name = m[2];
        if (/^(if|for|while|switch|else|return|do)$/.test(name) || /^(else|return|struct|class|enum)\b/.test(type)) {
            continue;
        }
        if (/\b(struct|class|enum|typedef)\b/.test(type)) continue;
        // Default values belong only in one place; prototypes keep them out.
        protos.push(`${type} ${name}(${m[3].replace(/=[^,]*/g, '')});`);
    }
    if (protos.length === 0) return code;
    const lines = code.split('\n');
    let last = -1;
    lines.forEach((line, i) => {
        if (/^\s*#\s*include/.test(line)) last = i;
    });
    lines.splice(last + 1, 0, '// Puzzle Code simulator: function prototypes', ...protos);
    return lines.join('\n');
};

class AvrSimulatorBuilder {
    constructor (toolsPath, userDataPath) {
        const arduino = path.join(toolsPath, 'Arduino');
        const avrHardware = path.join(arduino, 'packages/arduino/hardware/avr');
        const coreVersion = fs.existsSync(avrHardware) ?
            fs.readdirSync(avrHardware).sort()
                .pop() : '';
        const gccRoot = path.join(arduino, 'packages/arduino/tools/avr-gcc');
        const gccVersion = fs.existsSync(gccRoot) ? fs.readdirSync(gccRoot).sort()
            .pop() : '';
        const exe = process.platform === 'win32' ? '.exe' : '';
        this.bin = name => path.join(gccRoot, gccVersion, 'bin', `avr-${name}${exe}`);
        this.hardware = path.join(avrHardware, coreVersion);
        this.corePath = path.join(this.hardware, 'cores/arduino');
        this.variantPath = path.join(this.hardware, 'variants/standard');
        this.libraryRoots = [
            // Simulator shims first: board-specific libraries (ESP32Servo, R4 LED matrix ...) that
            // are replaced by versions which run on the virtual board.
            path.join(__dirname, 'shims'),
            path.join(this.hardware, 'libraries'),
            path.join(arduino, 'libraries')
        ];
        this.cacheDir = path.join(userDataPath, 'simulator', `${coreVersion}-${gccVersion}`);
        this.queue = Promise.resolve();
    }

    available () {
        return fs.existsSync(this.bin('g++')) && fs.existsSync(this.corePath);
    }

    compileFile (src, obj, includes) {
        const flags = src.endsWith('.S') ? S_FLAGS : (src.endsWith('.c') ? C_FLAGS : CPP_FLAGS);
        const compiler = src.endsWith('.c') || src.endsWith('.S') ? this.bin('gcc') : this.bin('g++');
        const args = flags.concat(DEFINES, includes.map(dir => `-I${dir}`), [src, '-o', obj]);
        return run(compiler, args);
    }

    /**
     * Compile all sources of a folder into a cached archive.
     * @param {string} name cache name
     * @param {Array<string>} sources source files
     * @param {Array<string>} includes include folders
     * @returns {Promise<string>} archive path
     */
    buildArchive (name, sources, includes) {
        const dir = path.join(this.cacheDir, name);
        const archive = path.join(dir, `${name}.a`);
        if (fs.existsSync(archive)) return Promise.resolve(archive);
        fs.mkdirSync(dir, {recursive: true});
        const objects = [];
        const errors = [];
        const work = sources.map((src, i) => () => {
            const obj = path.join(dir, `${i}_${path.basename(src)}.o`);
            objects.push(obj);
            return this.compileFile(src, obj, includes).then(r => {
                if (r.code !== 0) errors.push(r.out);
            });
        });
        // Four compilers at a time.
        const pool = [];
        let next = 0;
        const worker = () => (next < work.length ? work[next++]().then(worker) : Promise.resolve());
        for (let i = 0; i < 4; i++) pool.push(worker());
        return Promise.all(pool).then(() => {
            if (errors.length) {
                throw new Error(`Could not build ${name}:\n${errors.join('\n')}`);
            }
            if (objects.length === 0) return null;
            return run(this.bin('gcc-ar'), ['rcs', archive].concat(objects)).then(r => {
                if (r.code !== 0) throw new Error(`Could not archive ${name}:\n${r.out}`);
                return archive;
            });
        });
    }

    /**
     * Find the library folder that provides a header.
     * @param {string} header e.g. Servo.h
     * @returns {?{name, src, sources}} library
     */
    findLibrary (header) {
        for (const root of this.libraryRoots) {
            if (!fs.existsSync(root)) continue;
            for (const lib of fs.readdirSync(root)) {
                const base = path.join(root, lib);
                const src = fs.existsSync(path.join(base, 'src')) ? path.join(base, 'src') : base;
                if (fs.existsSync(path.join(src, header))) {
                    const recursive = src !== base;
                    let sources = listSources(src, recursive);
                    // Prefer the AVR architecture folder; skip other architectures.
                    sources = sources.filter(f => {
                        const rel = path.relative(src, f).split(path.sep);
                        const arch = rel.indexOf('arch') === -1 ? -1 : rel.indexOf('arch') + 1;
                        return arch === -1 || rel[arch] === 'avr';
                    }).filter(f => !/[\\/](esp32|esp8266|samd|sam|stm32|nrf52|mbed|renesas|megaavr)[\\/]/i.test(
                        path.relative(src, f)));
                    const utility = path.join(src, 'utility');
                    return {name: lib.replace(/[^\w-]/g, '_'), src, utility, sources};
                }
            }
        }
        return null;
    }

    /**
     * Libraries used by the code, including libraries used by those libraries.
     * @param {string} code sketch
     * @returns {Array<object>} libraries
     */
    resolveLibraries (code) {
        const found = new Map();
        const pending = findIncludes(code);
        const seenHeaders = new Set();
        while (pending.length) {
            const header = pending.shift();
            if (seenHeaders.has(header)) continue;
            seenHeaders.add(header);
            if (fs.existsSync(path.join(this.corePath, header))) continue;
            const lib = this.findLibrary(header);
            if (!lib || found.has(lib.name)) continue;
            found.set(lib.name, lib);
            for (const file of lib.sources.concat(fs.readdirSync(lib.src)
                .filter(f => /\.h(pp)?$/.test(f))
                .map(f => path.join(lib.src, f)))) {
                pending.push(...findIncludes(fs.readFileSync(file, 'utf8')));
            }
        }
        return [...found.values()];
    }

    _build (code) {
        const started = Date.now();
        if (!this.available()) {
            return Promise.reject(new Error('The Arduino AVR compiler is not installed in Puzzle Code Link tools.'));
        }
        const libs = this.resolveLibraries(code);
        const baseIncludes = [this.corePath, this.variantPath];
        const includes = baseIncludes.concat(...libs.map(l => [l.src, l.utility].filter(d => fs.existsSync(d))));
        const hash = crypto.createHash('sha1').update(code)
            .digest('hex')
            .slice(0, 12);
        const work = path.join(this.cacheDir, 'sketch', hash);
        fs.mkdirSync(work, {recursive: true});
        const sketch = path.join(work, 'sketch.cpp');
        let source = code;
        if (!/#\s*include\s*[<"]Arduino\.h[>"]/.test(source)) source = `#include <Arduino.h>\n${source}`;
        fs.writeFileSync(sketch, addPrototypes(source));

        return this.buildArchive('core', listSources(this.corePath, false), baseIncludes)
            .then(core => Promise.all(libs.map(l => this.buildArchive(`lib_${l.name}`, l.sources, includes)))
                .then(libArchives => ({core, libArchives: libArchives.filter(Boolean)})))
            .then(({core, libArchives}) => this.compileFile(sketch, `${sketch}.o`, includes).then(r => {
                if (r.code !== 0) throw new Error(this.cleanLog(r.out, sketch));
                const elf = path.join(work, 'sketch.elf');
                const args = ['-w', '-Os', '-g', '-Wl,--gc-sections', `-mmcu=${MCU}`, '-o', elf, `${sketch}.o`]
                    .concat(libArchives, [core, '-lm']);
                return run(this.bin('gcc'), args).then(link => {
                    if (link.code !== 0) throw new Error(this.cleanLog(link.out, sketch));
                    const hex = path.join(work, 'sketch.hex');
                    return run(this.bin('objcopy'), ['-O', 'ihex', '-R', '.eeprom', elf, hex])
                        .then(() => run(this.bin('nm'), [elf]))
                        .then(nm => {
                            // RAM addresses of simulator variables (e.g. the R4 LED matrix frame).
                            this.lastSymbols = {};
                            nm.out.split('\n').forEach(line => {
                                const m = line.match(/^([0-9a-f]+)\s+\w\s+(venagoSim\w+)/i);
                                if (m) this.lastSymbols[m[2]] = parseInt(m[1], 16) & 0xFFFF;
                            });
                            return run(this.bin('size'), ['-A', elf]);
                        })
                        .then(size => {
                            const sum = section => {
                                const m = size.out.match(new RegExp(`^\\${section}\\s+(\\d+)`, 'm'));
                                return m ? parseInt(m[1], 10) : 0;
                            };
                            return {
                                hex: fs.readFileSync(hex, 'utf8'),
                                flash: sum('.text') + sum('.data'),
                                ram: sum('.data') + sum('.bss'),
                                libraries: libs.map(l => l.name).filter(n => n !== 'VenagoSimShims'),
                                symbols: this.lastSymbols,
                                ms: Date.now() - started
                            };
                        });
                });
            }));
    }

    cleanLog (out, sketch) {
        const text = out.split(sketch).join('sketch')
            .split(this.corePath).join('core');
        return text.length > MAX_LOG ? `${text.slice(0, MAX_LOG)}\n…` : text;
    }

    /**
     * Build one sketch at a time.
     * @param {string} code Arduino sketch
     * @returns {Promise<object>} {hex, flash, ram, libraries, ms}
     */
    build (code) {
        const result = this.queue.then(() => this._build(code));
        this.queue = result.catch(() => null);
        return result;
    }
}

module.exports = AvrSimulatorBuilder;
module.exports.addPrototypes = addPrototypes;
