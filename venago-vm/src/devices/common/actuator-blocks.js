/**
 * Puzzle Code shared "Actuators" block category, laid out like PictoBlox:
 *
 *   connect motor [1] direction 1 [2] direction 2 [4] & PWM [3]
 *   run motor [1] in direction [forward] with speed [100] %
 *   [free] motor [1]
 *   set servo on [11] to [30] angle
 *   turn relay at pin [7] [ON]
 *   run BLDC motor on [11] at [30] % speed
 *
 * and, on boards with the Uno header layout, the "Arduino Motor Driver Shield (U)" category
 * (L293D shield with a 74HC595, Adafruit Motor Shield v1 compatible):
 *
 *   run motor [1] [forward] with speed [90] %
 *   [free] motor [1]
 *
 * Attached to every Arduino-framework board when it is loaded (ExtensionManager.loadDeviceURL),
 * right after the Sensors category. Category ids `actuator` and `motorShield`, so opcodes become
 * `arduino_actuator_<opcode>` / `arduino_motorShield_<opcode>`; the C++ generators are in
 * venago-gui/src/lib/actuator-generators.js. Icons: category-icons.js.
 *
 * The first version's blocks (setServo, runMotor, stopMotor, playTone, stopTone) are kept,
 * hidden from the palette, so projects that use them still load.
 *
 * Stage (realtime) mode: motor, servo, relay and BLDC run live over Firmata; the shield needs
 * its shift register, so its blocks are Upload-only.
 */
const formatMessage = require('format-message');

const ArgumentType = require('../../extension-support/argument-type');
const BlockType = require('../../extension-support/block-type');
const ProgramModeType = require('../../extension-support/program-mode-type');

const CATEGORY_ID = 'actuator';
const SHIELD_ID = 'motorShield';
const UPLOAD = [ProgramModeType.UPLOAD];

const msg = (id, defaultText) => formatMessage({
    id: `venago.actuator.${id}`,
    default: defaultText,
    description: `Puzzle Code actuator block: ${id}`
});

const firstValue = (menu, fallback) => {
    if (menu && menu.length > 0) return menu[0].value;
    return fallback;
};
const pickDefault = (menu, preferred, fallback) => {
    if (menu && menu.some(item => item.value === preferred)) return preferred;
    return firstValue(menu, fallback);
};

const MOTORS = ['1', '2', '3', '4'];

const directionMenu = () => ({
    items: [
        {text: msg('direction.forward', 'forward'), value: 'forward'},
        {text: msg('direction.backward', 'backward'), value: 'backward'}
    ]
});
const stopModeMenu = () => ({
    items: [
        {text: msg('stop.free', 'free'), value: 'free'},
        {text: msg('stop.brake', 'brake'), value: 'brake'}
    ]
});

/**
 * Build the actuator block metadata for a board.
 * @param {object} device - the board's block object (provides PINS_MENU / PWM_PINS_MENU).
 * @return {{blocks: Array, menus: object}} block list and menus.
 */
const makeActuatorBlocks = device => {
    const digitalPins = device.PINS_MENU || [];
    const pwmPins = (device.PWM_PINS_MENU && device.PWM_PINS_MENU.length) ? device.PWM_PINS_MENU : digitalPins;
    const pwm = (preferred, fallback) => pickDefault(pwmPins, preferred, firstValue(pwmPins, fallback));
    const digital = (preferred, fallback) => pickDefault(digitalPins, preferred, firstValue(digitalPins, fallback));

    const blocks = [
        {
            opcode: 'connectMotor',
            text: msg('connectMotor', 'connect motor [MOTOR] direction 1 [DIR1] direction 2 [DIR2] & PWM [PWM]'),
            blockType: BlockType.COMMAND,
            arguments: {
                MOTOR: {type: ArgumentType.STRING, menu: 'motorNumber', defaultValue: '1'},
                DIR1: {type: ArgumentType.STRING, menu: 'actuatorDigitalPins', defaultValue: digital('2', '2')},
                DIR2: {type: ArgumentType.STRING, menu: 'actuatorDigitalPins', defaultValue: digital('4', '4')},
                PWM: {type: ArgumentType.STRING, menu: 'actuatorPwmPins', defaultValue: pwm('3', '3')}
            }
        },
        {
            opcode: 'runMotorDirection',
            text: msg('runMotorDirection', 'run motor [MOTOR] in direction [DIRECTION] with speed [SPEED] %'),
            blockType: BlockType.COMMAND,
            arguments: {
                MOTOR: {type: ArgumentType.STRING, menu: 'motorNumber', defaultValue: '1'},
                DIRECTION: {type: ArgumentType.STRING, menu: 'motorDirection', defaultValue: 'forward'},
                SPEED: {type: ArgumentType.NUMBER, defaultValue: 100}
            }
        },
        {
            opcode: 'stopMotorMode',
            text: msg('stopMotorMode', '[MODE] motor [MOTOR]'),
            blockType: BlockType.COMMAND,
            arguments: {
                MODE: {type: ArgumentType.STRING, menu: 'motorStopMode', defaultValue: 'free'},
                MOTOR: {type: ArgumentType.STRING, menu: 'motorNumber', defaultValue: '1'}
            }
        },
        '---',
        {
            opcode: 'setServoAngle',
            text: msg('setServoAngle', 'set servo on [PIN] to [ANGLE] angle'),
            blockType: BlockType.COMMAND,
            arguments: {
                PIN: {type: ArgumentType.STRING, menu: 'actuatorPwmPins', defaultValue: pwm('11', '3')},
                ANGLE: {type: ArgumentType.NUMBER, defaultValue: 30}
            }
        },
        '---',
        {
            opcode: 'setRelay',
            text: msg('setRelay', 'turn relay at pin [PIN] [STATE]'),
            blockType: BlockType.COMMAND,
            arguments: {
                PIN: {type: ArgumentType.STRING, menu: 'actuatorDigitalPins', defaultValue: digital('7', '2')},
                STATE: {type: ArgumentType.STRING, menu: 'relayState', defaultValue: 'on'}
            }
        },
        {
            opcode: 'runBldc',
            text: msg('runBldc', 'run BLDC motor on [PIN] at [SPEED] % speed'),
            blockType: BlockType.COMMAND,
            arguments: {
                PIN: {type: ArgumentType.STRING, menu: 'actuatorPwmPins', defaultValue: pwm('11', '3')},
                SPEED: {type: ArgumentType.NUMBER, defaultValue: 30}
            }
        },

        // First version's blocks: hidden, kept so saved projects still load and upload.
        {
            opcode: 'setServo',
            text: msg('setServo', 'set servo at pin [PIN] to [ANGLE] degrees'),
            blockType: BlockType.COMMAND,
            hideFromPalette: true,
            arguments: {
                PIN: {type: ArgumentType.STRING, menu: 'actuatorPwmPins', defaultValue: pwm('9', '3')},
                ANGLE: {type: ArgumentType.HALF_ANGLE, defaultValue: '90'}
            }
        },
        {
            opcode: 'runMotor',
            text: msg('runMotor', 'run DC motor IN1 [IN1] IN2 [IN2] [DIRECTION] at speed [SPEED] %'),
            blockType: BlockType.COMMAND,
            hideFromPalette: true,
            arguments: {
                IN1: {type: ArgumentType.STRING, menu: 'actuatorPwmPins', defaultValue: pwm('5', '3')},
                IN2: {type: ArgumentType.STRING, menu: 'actuatorPwmPins', defaultValue: pwm('6', '5')},
                DIRECTION: {type: ArgumentType.STRING, menu: 'motorDirection', defaultValue: 'forward'},
                SPEED: {type: ArgumentType.NUMBER, defaultValue: 100}
            }
        },
        {
            opcode: 'stopMotor',
            text: msg('stopMotor', 'stop DC motor IN1 [IN1] IN2 [IN2]'),
            blockType: BlockType.COMMAND,
            hideFromPalette: true,
            arguments: {
                IN1: {type: ArgumentType.STRING, menu: 'actuatorPwmPins', defaultValue: pwm('5', '3')},
                IN2: {type: ArgumentType.STRING, menu: 'actuatorPwmPins', defaultValue: pwm('6', '5')}
            }
        },
        {
            opcode: 'playTone',
            text: msg('playTone', 'play tone at pin [PIN] frequency [FREQ] Hz for [DURATION] ms'),
            blockType: BlockType.COMMAND,
            hideFromPalette: true,
            arguments: {
                PIN: {type: ArgumentType.STRING, menu: 'actuatorDigitalPins', defaultValue: digital('8', '2')},
                FREQ: {type: ArgumentType.NUMBER, defaultValue: 440},
                DURATION: {type: ArgumentType.NUMBER, defaultValue: 500}
            },
            programMode: UPLOAD
        },
        {
            opcode: 'stopTone',
            text: msg('stopTone', 'stop tone at pin [PIN]'),
            blockType: BlockType.COMMAND,
            hideFromPalette: true,
            arguments: {
                PIN: {type: ArgumentType.STRING, menu: 'actuatorDigitalPins', defaultValue: digital('8', '2')}
            },
            programMode: UPLOAD
        }
    ];

    const menus = {
        actuatorDigitalPins: {items: digitalPins},
        actuatorPwmPins: {items: pwmPins},
        motorNumber: {items: MOTORS},
        motorDirection: directionMenu(),
        motorStopMode: stopModeMenu(),
        relayState: {
            items: [
                {text: msg('relay.on', 'ON'), value: 'on'},
                {text: msg('relay.off', 'OFF'), value: 'off'}
            ]
        }
    };
    return {blocks, menus};
};

/**
 * "Arduino Motor Driver Shield (U)": L293D shield on the Uno header.
 * @return {{blocks: Array, menus: object}} block list and menus.
 */
const makeShieldBlocks = () => ({
    blocks: [
        {
            opcode: 'shieldRunMotor',
            text: msg('shieldRunMotor', 'run motor [MOTOR] [DIRECTION] with speed [SPEED] %'),
            blockType: BlockType.COMMAND,
            arguments: {
                MOTOR: {type: ArgumentType.STRING, menu: 'shieldMotor', defaultValue: '1'},
                DIRECTION: {type: ArgumentType.STRING, menu: 'shieldDirection', defaultValue: 'forward'},
                SPEED: {type: ArgumentType.NUMBER, defaultValue: 90}
            },
            programMode: UPLOAD
        },
        {
            opcode: 'shieldStopMotor',
            text: msg('shieldStopMotor', '[MODE] motor [MOTOR]'),
            blockType: BlockType.COMMAND,
            arguments: {
                MODE: {type: ArgumentType.STRING, menu: 'shieldStopMode', defaultValue: 'free'},
                MOTOR: {type: ArgumentType.STRING, menu: 'shieldMotor', defaultValue: '1'}
            },
            programMode: UPLOAD
        }
    ],
    menus: {
        shieldMotor: {items: MOTORS},
        shieldDirection: directionMenu(),
        shieldStopMode: stopModeMenu()
    }
});

// The shield uses pins 3, 4, 5, 6, 7, 8, 11, 12: only boards with the Uno header layout.
const SHIELD_PINS = ['3', '4', '5', '6', '7', '8', '11', '12', 'A0'];
const hasUnoHeader = device => {
    const values = (device.PINS_MENU || []).map(item => String(item.value));
    return SHIELD_PINS.every(pin => values.includes(pin));
};

const clamp = (value, min, max) => Math.min(max, Math.max(min, Number(value) || 0));

/**
 * Stage (realtime) implementations over Firmata, through the board's peripheral.
 */
const realtimeImplementations = {
    connectMotor: (device, args) => {
        device._puzzleCodeMotors = device._puzzleCodeMotors || {};
        device._puzzleCodeMotors[args.MOTOR] = {dir1: args.DIR1, dir2: args.DIR2, pwm: args.PWM};
    },
    runMotorDirection: (device, args) => {
        const p = device._peripheral;
        const motor = (device._puzzleCodeMotors || {})[args.MOTOR];
        if (!p || !motor || typeof p.setDigitalOutput !== 'function') return;
        const forward = args.DIRECTION !== 'backward';
        p.setDigitalOutput(motor.dir1, forward ? 'HIGH' : 'LOW');
        p.setDigitalOutput(motor.dir2, forward ? 'LOW' : 'HIGH');
        p.setPwmOutput(motor.pwm, Math.round(clamp(args.SPEED, 0, 100) * 2.55));
    },
    stopMotorMode: (device, args) => {
        const p = device._peripheral;
        const motor = (device._puzzleCodeMotors || {})[args.MOTOR];
        if (!p || !motor || typeof p.setDigitalOutput !== 'function') return;
        const level = args.MODE === 'brake' ? 'HIGH' : 'LOW';
        p.setDigitalOutput(motor.dir1, level);
        p.setDigitalOutput(motor.dir2, level);
        p.setPwmOutput(motor.pwm, args.MODE === 'brake' ? 255 : 0);
    },
    setServoAngle: (device, args) => {
        const p = device._peripheral;
        if (p && typeof p.setServoOutput === 'function') p.setServoOutput(args.PIN, clamp(args.ANGLE, 0, 180));
    },
    setRelay: (device, args) => {
        const p = device._peripheral;
        if (p && typeof p.setDigitalOutput === 'function') {
            p.setDigitalOutput(args.PIN, args.STATE === 'off' ? 'LOW' : 'HIGH');
        }
    },
    // ESC: 0-100 % speed as a 0-180 servo signal.
    runBldc: (device, args) => {
        const p = device._peripheral;
        if (p && typeof p.setServoOutput === 'function') {
            p.setServoOutput(args.PIN, Math.round(clamp(args.SPEED, 0, 100) * 1.8));
        }
    },
    setServo: (device, args) => {
        const p = device._peripheral;
        if (p && typeof p.setServoOutput === 'function') p.setServoOutput(args.PIN, clamp(args.ANGLE, 0, 180));
    },
    runMotor: (device, args) => {
        const p = device._peripheral;
        if (!p || typeof p.setPwmOutput !== 'function') return;
        const pwm = Math.round(clamp(args.SPEED, 0, 100) * 2.55);
        const forward = args.DIRECTION !== 'backward';
        p.setPwmOutput(forward ? args.IN1 : args.IN2, pwm);
        p.setPwmOutput(forward ? args.IN2 : args.IN1, 0);
    },
    stopMotor: (device, args) => {
        const p = device._peripheral;
        if (!p || typeof p.setPwmOutput !== 'function') return;
        p.setPwmOutput(args.IN1, 0);
        p.setPwmOutput(args.IN2, 0);
    },
    // Upload-only blocks.
    playTone: () => {},
    stopTone: () => {},
    shieldRunMotor: () => {},
    shieldStopMotor: () => {}
};

/**
 * Add the shared Actuators category (and the motor shield category) to a board instance.
 * @param {object} device - the board's block object.
 * @param {string} type - device framework type ('arduino', 'microbit', ...).
 * @return {object} the same device instance.
 */
const attachActuatorBlocks = (device, type) => {
    if (!device || typeof device.getInfo !== 'function' || device._puzzleCodeActuatorsAttached) return device;
    // Only the Arduino framework has generators for these blocks.
    if (type !== 'arduino') return device;
    device._puzzleCodeActuatorsAttached = true;

    const originalGetInfo = device.getInfo.bind(device);
    device.getInfo = () => {
        const info = originalGetInfo() || [];
        // A board with no blocks of its own (e.g. Arduino Uno SE) stays empty.
        if (info.length === 0 || info.some(category => category.id === CATEGORY_ID)) return info;

        const {blocks, menus} = makeActuatorBlocks(device);
        // PictoBlox colours: green Actuators, grey motor shield.
        const categories = [{
            id: CATEGORY_ID,
            name: msg('category', 'Actuators'),
            color1: '#5CB712',
            color2: '#4A9A0C',
            color3: '#3D8209',
            blocks,
            menus
        }];
        if (hasUnoHeader(device)) {
            const shield = makeShieldBlocks();
            categories.push({
                id: SHIELD_ID,
                name: msg('shieldCategory', 'Arduino Motor Driver Shield (U)'),
                color1: '#5E6670',
                color2: '#4B525A',
                color3: '#3E444B',
                blocks: shield.blocks,
                menus: shield.menus
            });
        }
        // PictoBlox order: Pins, Sensors, Actuators, ...
        const sensor = info.findIndex(c => c.id === 'sensor');
        info.splice(sensor === -1 ? 1 : sensor + 1, 0, ...categories);
        return info;
    };

    Object.keys(realtimeImplementations).forEach(name => {
        if (typeof device[name] !== 'function') {
            device[name] = args => {
                realtimeImplementations[name](device, args || {});
                return Promise.resolve();
            };
        }
    });

    return device;
};

module.exports = {
    attachActuatorBlocks,
    makeActuatorBlocks,
    CATEGORY_ID
};
