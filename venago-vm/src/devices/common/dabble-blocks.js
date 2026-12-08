/**
 * Puzzle Code "Dabble" category, laid out like PictoBlox: blocks for the Dabble smartphone app
 * (STEMpedia), one category with a heading per app module.
 *
 * Arduino-framework boards only (category id `dabble`, opcodes `arduino_dabble_<opcode>`).
 * The generated code uses the official Dabble libraries bundled in
 * venago-link/tools/Arduino/libraries (Dabble for Uno / Nano / Mega with an HC-05 / HC-06
 * module, DabbleESP32 for the ESP32 built-in Bluetooth); generators in
 * venago-gui/src/lib/dabble-generators.js.
 *
 * Every block works after Upload (the board talks to the phone app), so they are Upload-only.
 * The grey blocks are the ones PictoBlox marks grey (baud rate, Color Detector).
 */
const formatMessage = require('format-message');

const ArgumentType = require('../../extension-support/argument-type');
const BlockType = require('../../extension-support/block-type');
const ProgramModeType = require('../../extension-support/program-mode-type');

const UPLOAD = [ProgramModeType.UPLOAD];
// Grey "(U)" blocks with purple dropdowns, like PictoBlox.
const GREY = {color1: '#5E6670', color2: '#8A1B79', color3: '#8A1B79'};

const msg = (id, defaultText) => formatMessage({
    id: `venago.dabble.${id}`,
    default: defaultText,
    description: `Puzzle Code Dabble block: ${id}`
});

const numbers = (from, to) => {
    const items = [];
    for (let n = from; n <= to; n++) items.push(String(n));
    return items;
};
// Each menu has its own message ids (the same value can mean different things in two menus).
const menu = (name, list) => ({
    items: list.map(([value, text]) => ({text: msg(`menu.${name}.${value}`, text), value}))
});

const label = text => ({blockType: BlockType.LABEL, text});
const command = (opcode, text, args, extra) => Object.assign({
    opcode, text, blockType: BlockType.COMMAND, arguments: args || {}, programMode: UPLOAD
}, extra);
const reporter = (opcode, text, args) => ({
    opcode, text, blockType: BlockType.REPORTER, arguments: args || {}, programMode: UPLOAD
});
const boolean = (opcode, text, args) => ({
    opcode, text, blockType: BlockType.BOOLEAN, arguments: args || {}, programMode: UPLOAD
});
const field = (menuName, defaultValue) => ({type: ArgumentType.STRING, menu: menuName, defaultValue});
// Grey "(U)" blocks: the drop-downs keep the Dabble purple, like PictoBlox. These menus are
// separate copies (name + 'U') shown as purple menu ovals; the generators read their value.
const menuField = (menuName, defaultValue) => ({type: ArgumentType.STRING, menu: `${menuName}U`, defaultValue});
const text = defaultValue => ({type: ArgumentType.STRING, defaultValue});
const number = defaultValue => ({type: ArgumentType.NUMBER, defaultValue});

/**
 * The Dabble category for a board.
 * @param {object} device board (pin menus)
 * @return {object} category
 */
const dabbleCategory = device => {
    const pins = device.PINS_MENU || [];
    const pwmPins = (device.PWM_PINS_MENU && device.PWM_PINS_MENU.length) ? device.PWM_PINS_MENU : pins;
    const pick = (list, preferred) => {
        if (list.some(item => item.value === preferred)) return preferred;
        return list.length ? list[0].value : preferred;
    };
    const blocks = [
        command('dabbleBaud', msg('baud', 'set Bluetooth baud rate to [BAUD]'),
            {BAUD: menuField('dabbleBaud', '9600')}, GREY),
        command('dabbleRefresh', msg('refresh', 'refresh data')),

        label(msg('label.led', 'LED Brightness Control Module')),
        command('dabbleLedControl', msg('ledControl', 'enable LED control')),

        label(msg('label.terminal', 'Terminal Module')),
        boolean('dabbleTerminalIs', msg('terminalIs', 'is data from terminal [TEXT]'), {TEXT: text('hi')}),
        reporter('dabbleTerminalNumber', msg('terminalNumber', 'get number from terminal')),
        command('dabbleTerminalSend', msg('terminalSend', 'send [TEXT] to terminal'), {TEXT: text('Hello!')}),

        label(msg('label.gamepad', 'Gamepad Module')),
        boolean('dabbleGamepadPressed', msg('gamepadPressed', 'is [BUTTON] pressed on gamepad?'),
            {BUTTON: field('dabbleButton', 'up')}),
        reporter('dabbleGamepadValue', msg('gamepadValue', 'get [VALUE] from gamepad'),
            {VALUE: field('dabbleJoystick', 'angle')}),

        label(msg('label.pinMonitor', 'Pin State Monitor Module')),
        command('dabblePinMonitor', msg('pinMonitor', 'enable pin state monitor')),

        label(msg('label.motor', 'Motor Control Module')),
        command('dabbleMotor', msg('motor',
            'enable motor [MOTOR] connected to DIR 1 [DIR1] DIR 2 [DIR2] & PWM [PWM]'), {
            MOTOR: field('dabbleOneTwo', '1'),
            DIR1: field('dabblePins', pick(pins, '4')),
            DIR2: field('dabblePins', pick(pins, '7')),
            PWM: field('dabblePwmPins', pick(pwmPins, '5'))
        }),
        command('dabbleServo', msg('servo', 'enable Servo [SERVO] for servo connected to [PIN]'), {
            SERVO: field('dabbleOneTwo', '1'),
            PIN: field('dabblePwmPins', pick(pwmPins, '9'))
        }),

        label(msg('label.inputs', 'Inputs Module')),
        boolean('dabbleTactile', msg('tactile', 'is tactile switch [SWITCH] pressed?'),
            {SWITCH: field('dabbleOneTwo', '1')}),
        boolean('dabbleSlide', msg('slide', 'is slide switch [SWITCH] [POSITION] ?'),
            {SWITCH: field('dabbleOneTwo', '1'), POSITION: field('dabbleSlide', 'left')}),
        reporter('dabblePot', msg('pot', 'get potentiometer [POT] value'), {POT: field('dabbleOneTwo', '1')}),

        label(msg('label.sensors', 'Phone Sensors Module')),
        reporter('dabbleSensor', msg('sensor', 'get [SENSOR] sensors reading'),
            {SENSOR: field('dabbleSensor', 'accelerometerX')}),

        label(msg('label.camera', 'Camera Module')),
        command('dabbleCameraConfig', msg('cameraConfig',
            'set camera flash to [FLASH] , quality to [QUALITY] and zoom to [ZOOM] %'), {
            FLASH: field('dabbleFlash', 'on'),
            QUALITY: field('dabbleQuality', 'high'),
            ZOOM: number(0)
        }),
        command('dabbleCameraRotate', msg('cameraRotate', 'rotate camera to [SIDE] side'),
            {SIDE: field('dabbleSide', 'rear')}),
        command('dabbleCameraAction', msg('cameraAction', '[ACTION] on camera'),
            {ACTION: field('dabbleCameraAction', 'capture')}),

        label(msg('label.color', 'Color Detector Module (U)')),
        command('dabbleColorSettings', msg('colorSettings',
            'set grid size [GRID] , calculation mode [MODE] & color scheme [SCHEME]'), {
            GRID: menuField('dabbleGrid', '1'),
            MODE: menuField('dabbleCalc', '1'),
            SCHEME: menuField('dabbleScheme', '1')
        }, GREY),
        Object.assign(reporter('dabbleColorValue', msg('colorValue',
            'get [COLOR] color value for cell row [ROW] col [COLUMN]'), {
            COLOR: menuField('dabbleColor', '1'),
            ROW: menuField('dabbleCell', '1'),
            COLUMN: menuField('dabbleCell', '1')
        }), GREY),

        label(msg('label.iot', 'IoT Module')),
        command('dabbleLoggerCreate', msg('loggerCreate', 'create [KIND] named [NAME]'),
            {KIND: field('dabbleLogKind', 'file'), NAME: text('fileName')}),
        command('dabbleLoggerLog', msg('loggerLog', 'log [COLUMN] with data [DATA]'),
            {COLUMN: text('enter column name'), DATA: text('0')}),
        command('dabbleLoggerStop', msg('loggerStop', 'stop data logger')),
        command('dabbleNotify', msg('notify', 'send notification titled [TITLE] & message [MESSAGE]'),
            {TITLE: text('title'), MESSAGE: text('message')}),
        command('dabbleNotifyClear', msg('notifyClear', 'clear notification')),

        label(msg('label.music', 'Music Module')),
        command('dabbleMusic', msg('music', '[ACTION] music file [FILE]'),
            {ACTION: field('dabbleMusicAction', 'play'), FILE: text('C4')}),
        command('dabbleMusicStop', msg('musicStop', 'stop music')),

        label(msg('label.oscilloscope', 'Oscilloscope (U)')),
        command('dabbleScopeBaud', msg('scopeBaud', 'set Bluetooth baudrate to [BAUD] for Oscilloscope'),
            {BAUD: menuField('dabbleBaud', '9600')}, GREY),
        command('dabbleScopeSend', msg('scopeSend', 'send data [DATA] on channel [CHANNEL]'),
            {DATA: number(0), CHANNEL: menuField('dabbleScopeChannel', '1')}, GREY)
    ];

    const menus = {
        dabbleBaud: {items: ['9600', '19200', '38400', '57600', '115200']},
        dabblePins: {items: pins},
        dabblePwmPins: {items: pwmPins},
        dabbleOneTwo: {items: ['1', '2']},
        dabbleButton: menu('dabbleButton', [['up', 'up'], ['down', 'down'], ['left', 'left'], ['right', 'right'],
            ['start', 'start'], ['select', 'select'], ['triangle', 'triangle'], ['circle', 'circle'],
            ['cross', 'cross'], ['square', 'square']]),
        dabbleJoystick: menu('dabbleJoystick', [['angle', 'angle'], ['radius', 'radius'], ['x', 'x position'],
            ['y', 'y position']]),
        dabbleSlide: menu('dabbleSlide', [['left', 'left'], ['right', 'right'], ['off', 'off']]),
        dabbleSensor: menu('dabbleSensor', [
            ['accelerometerX', 'accelerometer X'], ['accelerometerY', 'accelerometer Y'],
            ['accelerometerZ', 'accelerometer Z'], ['gyroscopeX', 'gyroscope X'],
            ['gyroscopeY', 'gyroscope Y'], ['gyroscopeZ', 'gyroscope Z'],
            ['magnetometerX', 'magnetometer X'], ['magnetometerY', 'magnetometer Y'],
            ['magnetometerZ', 'magnetometer Z'], ['proximity', 'proximity'], ['light', 'light'],
            ['sound', 'sound'], ['temperature', 'temperature'], ['barometer', 'barometer'],
            ['longitude', 'GPS longitude'], ['latitude', 'GPS latitude']]),
        dabbleFlash: menu('dabbleFlash', [['on', 'on'], ['off', 'off'], ['auto', 'auto']]),
        dabbleQuality: menu('dabbleQuality', [['high', 'high'], ['low', 'low']]),
        dabbleSide: menu('dabbleSide', [['rear', 'rear'], ['front', 'front']]),
        dabbleCameraAction: menu('dabbleCameraAction', [['capture', 'Capture image'], ['startVideo', 'Start video'],
            ['stopVideo', 'Stop video']]),
        dabbleGrid: menu('dabbleGrid', [['1', '1x1'], ['2', '3x3'], ['3', '5x5']]),
        dabbleCalc: menu('dabbleCalc', [['1', 'dominant'], ['2', 'average']]),
        dabbleScheme: menu('dabbleScheme', [['1', 'RGB 24 bit'], ['2', 'RGB 15 bit'], ['3', 'RGB 3 bit'],
            ['4', 'grayscale 8 bit'], ['5', 'grayscale 4 bit'], ['6', 'grayscale 1 bit']]),
        dabbleColor: menu('dabbleColor', [['1', 'red'], ['2', 'green'], ['3', 'blue']]),
        dabbleCell: {items: numbers(1, 5)},
        dabbleScopeChannel: {items: numbers(1, 4)},
        dabbleLogKind: menu('dabbleLogKind', [['file', 'File'], ['column', 'Column']]),
        dabbleMusicAction: menu('dabbleMusicAction', [['play', 'play'], ['queue', 'add to queue']])
    };

    const purpleMenus = {};
    ['dabbleBaud', 'dabbleGrid', 'dabbleCalc', 'dabbleScheme', 'dabbleColor', 'dabbleCell',
        'dabbleScopeChannel'].forEach(name => {
        purpleMenus[`${name}U`] = Object.assign({acceptReporters: true}, menus[name]);
    });
    Object.assign(menus, purpleMenus);

    return {
        id: 'dabble',
        name: msg('category', 'Dabble'),
        color1: '#A3248F',
        color2: '#8A1B79',
        color3: '#701563',
        blocks,
        menus
    };
};

/**
 * Insert the Dabble category right after the display category (before Serial).
 * @param {Array} info device getInfo() result (modified in place)
 * @param {object} device board
 */
const addDabbleCategory = (info, device) => {
    if (info.some(c => c.id === 'dabble')) return;
    let at = info.findIndex(c => c.id === 'serial');
    if (at === -1) at = info.length;
    info.splice(at, 0, dabbleCategory(device));
};

module.exports = {
    addDabbleCategory,
    dabbleCategory
};
