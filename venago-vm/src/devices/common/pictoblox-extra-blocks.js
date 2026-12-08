/**
 * Puzzle Code: blocks PictoBlox has for Arduino-framework boards that Puzzle Code was missing
 * (checked against the PictoBlox web app's own block list):
 *
 *  - Pins:     play tone on [PIN] of note [NOTE] & beat [BEATS], get timer value, reset timer,
 *              ESP32 only: get hall sensor value, get bluetooth Mac Address
 *  - Serial:   get a number from serial, read bytes as a string from serial
 *  - "Advance Sensors" category: RFID (MFRC522), Keypad 4x4, Fingerprint R307, IMU MPU6050, DS18B20
 *  - "Stepper Motor (U)" category: A4988 driver (AccelStepper) and 28BYJ-48 (ULN2003)
 *
 * Opcodes are arduino_<category>_<opcode>; generators in venago-gui/src/lib/pictoblox-extra-generators.js.
 * Every block works after Upload.
 */
/* eslint-disable max-len */
const formatMessage = require('format-message');

const ArgumentType = require('../../extension-support/argument-type');
const BlockType = require('../../extension-support/block-type');
const ProgramModeType = require('../../extension-support/program-mode-type');

const UPLOAD = [ProgramModeType.UPLOAD];

const msg = (id, defaultText) => formatMessage({
    id: `venago.pictoblox.${id}`,
    default: defaultText,
    description: `Puzzle Code PictoBlox-style block: ${id}`
});

const label = text => ({blockType: BlockType.LABEL, text});
const block = (blockType, opcode, text, args) => ({
    opcode, text, blockType, arguments: args || {}, programMode: UPLOAD
});
const command = (opcode, text, args) => block(BlockType.COMMAND, opcode, text, args);
const reporter = (opcode, text, args) => block(BlockType.REPORTER, opcode, text, args);
const boolean = (opcode, text, args) => block(BlockType.BOOLEAN, opcode, text, args);
const field = (menu, defaultValue) => ({type: ArgumentType.STRING, menu, defaultValue});
const number = defaultValue => ({type: ArgumentType.NUMBER, defaultValue});

const named = (menuName, list) => ({
    items: list.map(([value, name]) => ({text: msg(`menu.${menuName}.${value}`, name), value}))
});
const plain = list => ({items: list.map(String)});

const NOTES = (() => {
    const names = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
    const out = [];
    for (let octave = 2; octave <= 7; octave++) names.forEach(n => out.push(`${n}${octave}`));
    return out;
})();

const pinsOf = device => {
    if (device.PINS_MENU && device.PINS_MENU.length) return device.PINS_MENU;
    return [{text: '2', value: '2'}];
};
const pick = (menu, wanted) => {
    const values = menu.map(item => {
        if (typeof item === 'object') return item.value;
        return item;
    });
    const found = wanted.find(w => values.includes(String(w)));
    return typeof found === 'string' ? found : values[0];
};

const isEsp32 = info => info.some(c => (c.blocks || []).some(b => b && /^esp32/.test(b.opcode || '')));

/* ------------------------------------------------------------------ Pins and Serial */

const addPinBlocks = (info, device) => {
    const pin = info.find(c => c.id === 'pin');
    if (!pin || (pin.blocks || []).some(b => b && b.opcode === 'pbPlayTone')) return;
    const pins = pinsOf(device);
    const blocks = [
        command('pbPlayTone', msg('playTone', 'play tone on [PIN] of note [NOTE] & beat [BEATS]'), {
            PIN: field('pbTonePins', pick(pins, ['8', 'IO13', 'GP15', 'D5', '2'])),
            NOTE: field('pbNotes', 'C4'),
            BEATS: field('pbBeats', 'half')
        }),
        reporter('pbReadTimer', msg('readTimer', 'get timer value')),
        command('pbResetTimer', msg('resetTimer', 'reset timer'))
    ];
    if (isEsp32(info)) {
        blocks.push(
            reporter('pbHallRead', msg('hallRead', 'get hall sensor value')),
            reporter('pbMacAddress', msg('macAddress', 'get bluetooth Mac Address'))
        );
    }
    pin.blocks = (pin.blocks || []).concat(blocks);
    pin.menus = Object.assign({}, pin.menus, {
        pbTonePins: {items: pins},
        pbNotes: plain(NOTES),
        pbBeats: named('beats', [['half', 'Half'], ['quarter', 'Quarter'], ['eighth', 'Eighth'],
            ['whole', 'Whole'], ['double', 'Double'], ['zero', 'Zero']])
    });
};

const addSerialBlocks = info => {
    const serial = info.find(c => c.id === 'serial');
    if (!serial || (serial.blocks || []).some(b => b && b.opcode === 'pbSerialNumber')) return;
    const multi = (serial.blocks || []).some(b => b && /^multiSerial/.test(b.opcode));
    const port = multi ? ' [SERIAL]' : '';
    const args = multi ? {SERIAL: field('pbSerialPort', '0')} : {};
    serial.blocks = (serial.blocks || []).concat([
        reporter('pbSerialNumber', msg(multi ? 'serialNumberPort' : 'serialNumber',
            `get a number from serial${port}`), args),
        reporter('pbSerialString', msg(multi ? 'serialStringPort' : 'serialString',
            `read bytes as a string from serial${port}`), args)
    ]);
    if (multi) serial.menus = Object.assign({}, serial.menus, {pbSerialPort: plain(['0', '1', '2'])});
};

/* ------------------------------------------------------------------ Advance Sensors */

const advanceSensorCategory = device => {
    const pins = pinsOf(device);
    const p = wanted => pick(pins, wanted);
    return {
        id: 'advanceSensor',
        name: msg('advanceSensor', 'Advance Sensors'),
        color1: '#0FBD8C',
        color2: '#0DA57A',
        color3: '#0B8E69',
        blocks: [
            label(msg('label.rfid', 'RFID Sensor')),
            command('initialiseRFID', msg('initialiseRFID', 'initialise RFID at SS Pin [SSPIN] & RST Pin [RESETPIN]'),
                {SSPIN: field('pbPins', p(['10', 'IO5', 'GP17'])), RESETPIN: field('pbPins', p(['9', 'IO22', 'GP20']))}),
            command('setMasterRFID', msg('setMasterRFID', 'set master RFID tag')),
            boolean('isMasterRFID', msg('isMasterRFID', 'is master RFID tag scanned?')),
            reporter('getFromRFID', msg('getFromRFID', 'get [RFIDCHOICE] tag ID'),
                {RFIDCHOICE: field('pbRfidChoice', 'current')}),

            label(msg('label.keypad', 'Keypad Sensor')),
            command('initialiseKeypad', msg('initialiseKeypad',
                'initialise keypad on row pins [RPIN1][RPIN2][RPIN3][RPIN4] col pins [CPIN1][CPIN2][CPIN3][CPIN4]'), {
                RPIN1: field('pbPins', p(['9', 'IO13'])),
                RPIN2: field('pbPins', p(['8', 'IO12'])),
                RPIN3: field('pbPins', p(['7', 'IO14'])),
                RPIN4: field('pbPins', p(['6', 'IO27'])),
                CPIN1: field('pbPins', p(['5', 'IO26'])),
                CPIN2: field('pbPins', p(['4', 'IO25'])),
                CPIN3: field('pbPins', p(['3', 'IO33'])),
                CPIN4: field('pbPins', p(['2', 'IO32']))
            }),
            boolean('checkKeyPressed', msg('checkKeyPressed', 'is [KEY] pressed on keypad?'),
                {KEY: field('pbKeys', '1')}),
            reporter('getKeyPressed', msg('getKeyPressed', 'get pressed key on keypad')),

            label(msg('label.fingerprint', 'Fingerprint Sensor R307')),
            command('initialiseFingerprint', msg('initialiseFingerprint',
                'initialise fingerprint sensor at RX pin [RXPIN] TX pin [TXPIN]'),
            {RXPIN: field('pbPins', p(['2', 'IO16', 'GP1'])), TXPIN: field('pbPins', p(['3', 'IO17', 'GP0']))}),
            boolean('isFingerprintConnected', msg('isFingerprintConnected', 'is fingerprint sensor connected?')),
            boolean('scanFingerprint', msg('scanFingerprint', 'scan fingerprint')),
            boolean('fingerprintToTemplate', msg('fingerprintToTemplate', 'convert fingerprint to template slot [SLOT]'),
                {SLOT: field('pbSlots', '1')}),
            boolean('createFingerprintModel', msg('createFingerprintModel', '[OPERATION1] fingerprint model'),
                {OPERATION1: field('pbFingerCreate', 'create')}),
            boolean('fingerprintModel', msg('fingerprintModel', '[OPERATION] fingerprint model for id [SLOTID]'),
                {OPERATION: field('pbFingerModel', 'store'), SLOTID: number(1)}),
            reporter('fingerprintOperation', msg('fingerprintOperation', '[OPERATION] fingerprints'),
                {OPERATION: field('pbFingerOperation', 'search')}),

            label(msg('label.imu', 'IMU Sensor - MPU6050')),
            reporter('getIMUData', msg('getIMUData', 'get [CHOICE] with weight constant [WEIGHT]'),
                {CHOICE: field('pbImu', 'filteredX'), WEIGHT: number(0.98)}),

            label(msg('label.other', 'Other Sensors')),
            reporter('getDS18B20', msg('getDS18B20', 'get temperature from DS18B20 connected to pin [PIN]'),
                {PIN: field('pbPins', p(['2', 'IO4', 'GP2']))})
        ],
        menus: {
            pbPins: {items: pins},
            pbRfidChoice: named('rfid', [['master', 'master'], ['current', 'current']]),
            pbKeys: plain(['1', '2', '3', 'A', '4', '5', '6', 'B', '7', '8', '9', 'C', '*', '0', '#', 'D']),
            pbSlots: plain(['1', '2']),
            pbFingerCreate: named('fingerCreate', [['create', 'create new']]),
            pbFingerModel: named('fingerModel', [['store', 'store'], ['load', 'load'], ['delete', 'delete']]),
            pbFingerOperation: named('fingerOperation', [['search', 'do fast search for'],
                ['matchedId', 'get id of matched'], ['confidence', 'get confidence of matched'],
                ['count', 'number of'], ['deleteAll', 'delete all']]),
            pbImu: named('imu', [
                ['filteredX', 'filtered angle in X-axis'], ['filteredY', 'filtered angle in Y-axis'],
                ['accX', 'raw accelerometer reading in X-axis'], ['accY', 'raw accelerometer reading in Y-axis'],
                ['accZ', 'raw accelerometer reading in Z-axis'], ['gyroX', 'raw gyroscope reading in X-axis'],
                ['gyroY', 'raw gyroscope reading in Y-axis'], ['gyroZ', 'raw gyroscope reading in Z-axis'],
                ['accAngleX', 'angle from accelerometer in X-axis'], ['accAngleY', 'angle from accelerometer in Y-axis'],
                ['gyroAngleX', 'angle from gyroscope in X-axis'], ['gyroAngleY', 'angle from gyroscope in Y-axis']])
        }
    };
};

/* ------------------------------------------------------------------ Stepper Motor (U) */

const stepperCategory = device => {
    const pins = pinsOf(device);
    const p = wanted => pick(pins, wanted);
    return {
        id: 'stepper',
        name: msg('stepper', 'Stepper Motor (U)'),
        color1: '#5E6670',
        color2: '#4B525A',
        color3: '#3E444B',
        blocks: [
            label(msg('label.a4988', 'Stepper Motor using A4988 Driver')),
            command('initialiseA4988', msg('initialiseA4988', 'initialize stepper [STEPPER] at DIR [DIR] & STEP [STEP]'),
                {STEPPER: field('pbSteppers', '1'),
                    DIR: field('pbPins', p(['2', 'IO26'])),
                    STEP: field('pbPins', p(['3', 'IO25']))}),
            command('setA4988', msg('setA4988', 'set [OPERATION] of stepper [STEPPER] to [POSITION]'),
                {OPERATION: field('pbStepperSet', 'maxSpeed'), STEPPER: field('pbSteppers', '1'), POSITION: number(1000)}),
            command('moveA4988', msg('moveA4988', 'move stepper [STEPPER] [DIRECTION] by [QUANTITY]'),
                {STEPPER: field('pbSteppers', '1'), DIRECTION: field('pbDirection', 'clockwise'), QUANTITY: number(200)}),
            command('moveA4988To', msg('moveA4988To', 'move stepper [STEPPER] to [POSITION] position'),
                {STEPPER: field('pbSteppers', '1'), POSITION: number(0)}),
            command('runA4988', msg('runA4988', '[OPERATION] stepper [STEPPER]'),
                {OPERATION: field('pbStepperRun', 'runToTarget'), STEPPER: field('pbSteppers', '1')}),
            reporter('getA4988', msg('getA4988', 'get [OPERATION] of stepper [STEPPER]'),
                {OPERATION: field('pbStepperGet', 'currentPosition'), STEPPER: field('pbSteppers', '1')}),

            label(msg('label.28byj', '28BYJ-48 Stepper Motor')),
            command('initialise28BYJ', msg('initialise28BYJ',
                'initialise stepper [STEPPER] at IN1 [IN1] IN2 [IN2] IN3 [IN3] IN4 [IN4]'), {
                STEPPER: field('pbSteppers', '1'),
                IN1: field('pbPins', p(['8', 'IO13'])),
                IN2: field('pbPins', p(['9', 'IO12'])),
                IN3: field('pbPins', p(['10', 'IO14'])),
                IN4: field('pbPins', p(['11', 'IO27']))
            }),
            command('move28BYJ', msg('move28BYJ', 'move stepper [STEPPER] [DIRECTION] by [QUANTITY] [CHOICE] & [RPM] RPM'), {
                STEPPER: field('pbSteppers', '1'),
                DIRECTION: field('pbDirection', 'clockwise'),
                QUANTITY: number(90),
                CHOICE: field('pbStepUnit', 'degrees'),
                RPM: number(10)
            })
        ],
        menus: {
            pbPins: {items: pins},
            pbSteppers: plain(['1', '2', '3', '4']),
            pbDirection: named('direction', [['clockwise', 'clockwise'], ['anticlockwise', 'anti-clockwise']]),
            pbStepUnit: named('stepUnit', [['degrees', 'degrees'], ['steps', 'steps']]),
            pbStepperSet: named('stepperSet', [['maxSpeed', 'max speed'], ['speed', 'speed'],
                ['acceleration', 'acceleration'], ['currentPosition', 'current position']]),
            pbStepperRun: named('stepperRun', [['runToTarget', 'run to target position'],
                ['runSpeed', 'run at target speed'], ['stop', 'stop'], ['enable', 'enable'], ['disable', 'disable']]),
            pbStepperGet: named('stepperGet', [['maxSpeed', 'max speed'], ['speed', 'speed'],
                ['distanceToGo', 'distance from target position'], ['targetPosition', 'target position'],
                ['currentPosition', 'current position']])
        }
    };
};

const insertAfter = (info, ids, category) => {
    let at = -1;
    ids.forEach(id => {
        const i = info.findIndex(c => c.id === id);
        if (i > at) at = i;
    });
    info.splice(at === -1 ? info.length : at + 1, 0, category);
};

/**
 * Add the PictoBlox blocks Puzzle Code was missing (Arduino-framework boards).
 * @param {Array} info getInfo() categories (changed in place)
 * @param {object} device board
 */
const addPictobloxExtras = (info, device) => {
    addPinBlocks(info, device);
    addSerialBlocks(info);
    if (!info.some(c => c.id === 'advanceSensor')) insertAfter(info, ['sensor'], advanceSensorCategory(device));
    if (!info.some(c => c.id === 'stepper')) {
        insertAfter(info, ['actuator', 'motorShield'], stepperCategory(device));
    }
};

module.exports = {addPictobloxExtras};
