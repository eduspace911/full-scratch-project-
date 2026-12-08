/**
 * Puzzle Code: PictoBlox-style icons for every board category. The icon is shown in the category
 * menu and at the left of each block of the category. The Scratch categories that are there
 * before a board is selected (Events, Control, Operators, Variables, My Blocks) keep no icon.
 */
const Buffer = require('buffer').Buffer;

const svg = body => `data:image/svg+xml;base64,${Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40">${body}</svg>`
).toString('base64')}`;

// Yellow gear with a black rim (PictoBlox "Actuators").
const gearTeeth = Array.from({length: 8}, (v, i) =>
    `<rect x="17" y="2" width="6" height="8" rx="1.5" fill="#1F1F1F" transform="rotate(${i * 45} 20 20)"/>`
).join('');
const GEAR = svg(
    `${gearTeeth}<circle cx="20" cy="20" r="13" fill="#1F1F1F"/>` +
    '<circle cx="20" cy="20" r="10" fill="#F5E10A"/>' +
    '<circle cx="20" cy="14.5" r="2.2" fill="#1F1F1F"/><circle cx="25.2" cy="18.3" r="2.2" fill="#1F1F1F"/>' +
    '<circle cx="23.2" cy="24.5" r="2.2" fill="#1F1F1F"/><circle cx="16.8" cy="24.5" r="2.2" fill="#1F1F1F"/>' +
    '<circle cx="14.8" cy="18.3" r="2.2" fill="#1F1F1F"/>'
);

// Thermometer (Sensors).
const THERMOMETER = svg(
    '<rect x="15" y="3" width="10" height="25" rx="5" fill="#ffffff" stroke="#555" stroke-width="2"/>' +
    '<circle cx="20" cy="30" r="7" fill="#E53935" stroke="#555" stroke-width="2"/>' +
    '<rect x="18" y="12" width="4" height="16" fill="#E53935"/>' +
    '<path d="M27 9h4M27 14h3M27 19h4" stroke="#555" stroke-width="1.6"/>'
);

// Board with pin headers (the board's own Pins category).
const BOARD = svg(
    '<rect x="4" y="9" width="32" height="22" rx="3" fill="#00878F" stroke="#005C61" stroke-width="2"/>' +
    '<path d="M8 9V6M12 9V6M16 9V6M20 9V6M24 9V6M28 9V6M32 9V6" stroke="#333" stroke-width="2"/>' +
    '<path d="M10 31v3M14 31v3M18 31v3M22 31v3M26 31v3M30 31v3" stroke="#333" stroke-width="2"/>' +
    '<path d="M13 20c0-3 4-3 7 0s7 3 7 0-4-3-7 0-7 3-7 0z" fill="none" stroke="#ffffff" stroke-width="2"/>'
);

// Red LED dot matrix (Display).
const MATRIX = svg(
    `<rect x="3" y="3" width="34" height="34" rx="3" fill="#2B2B2B"/>${
        Array.from({length: 25}, (v, i) => {
            const on = [1, 3, 5, 7, 9, 10, 14, 15, 19, 21, 23, 6, 8].includes(i);
            return `<circle cx="${8 + ((i % 5) * 6)}" cy="${8 + (Math.floor(i / 5) * 6)}" r="2.2" ` +
                `fill="${on ? '#FF3B30' : '#6B2222'}"/>`;
        }).join('')}`
);

// USB plug (Serial).
const PLUG = svg(
    '<rect x="13" y="3" width="14" height="10" rx="1" fill="#9E9E9E" stroke="#555" stroke-width="1.5"/>' +
    '<rect x="16" y="6" width="3" height="3" fill="#555"/><rect x="21" y="6" width="3" height="3" fill="#555"/>' +
    '<rect x="10" y="13" width="20" height="13" rx="3" fill="#7E57C2" stroke="#4A2F8A" stroke-width="1.5"/>' +
    '<path d="M20 26v11" stroke="#4A2F8A" stroke-width="3" stroke-linecap="round"/>'
);

// Bar chart (Data).
const CHART = svg(
    '<path d="M5 35h30" stroke="#555" stroke-width="2"/>' +
    '<rect x="8" y="20" width="6" height="14" fill="#AB47BC"/>' +
    '<rect x="17" y="11" width="6" height="23" fill="#EC407A"/>' +
    '<rect x="26" y="5" width="6" height="29" fill="#7E57C2"/>'
);

// Radio waves (Wireless).
const WAVES = svg(
    '<circle cx="20" cy="28" r="3.5" fill="#1E88E5"/>' +
    '<path d="M13 21a10 10 0 0 1 14 0M8.5 16.5a16 16 0 0 1 23 0M4 12a22 22 0 0 1 32 0" ' +
    'fill="none" stroke="#1E88E5" stroke-width="3" stroke-linecap="round"/>'
);

// Terminal (Console).
const TERMINAL = svg(
    '<rect x="3" y="6" width="34" height="28" rx="3" fill="#263238" stroke="#111" stroke-width="1.5"/>' +
    '<path d="M9 14l6 5-6 5" fill="none" stroke="#7CFC00" stroke-width="2.5" stroke-linecap="round"/>' +
    '<path d="M18 26h11" stroke="#7CFC00" stroke-width="2.5" stroke-linecap="round"/>'
);

// Dabble app logo: blue loops in a white circle.
const DABBLE = svg(
    '<circle cx="20" cy="20" r="17" fill="#ffffff" stroke="#1565C0" stroke-width="2"/>' +
    '<path d="M20 20c-3-5-10-5-10 0s7 5 10 0 10-5 10 0-7 5-10 0z" fill="none" stroke="#1E88E5" ' +
    'stroke-width="3.2" stroke-linecap="round"/>'
);

// Motor (motor driver shield).
const MOTOR = GEAR;

const ICONS = {
    pin: BOARD,
    pins: BOARD,
    sensor: THERMOMETER,
    actuator: GEAR,
    motorShield: MOTOR,
    display: MATRIX,
    lcd: MATRIX,
    segment: MATRIX,
    dotMatrix: MATRIX,
    dabble: DABBLE,
    advanceSensor: THERMOMETER,
    stepper: GEAR,
    serial: PLUG,
    data: CHART,
    wireless: WAVES,
    console: TERMINAL
};

/**
 * Give every board category its icon (menu + blocks). Categories without a known id get the
 * board icon.
 * @param {Array} info - device getInfo() result (modified in place).
 * @return {Array} the same info.
 */
const applyCategoryIcons = info => {
    (info || []).forEach(category => {
        if (!category || typeof category !== 'object') return;
        const icon = ICONS[category.id] || category.blockIconURI || BOARD;
        category.blockIconURI = icon;
        category.menuIconURI = icon;
    });
    return info;
};

module.exports = {
    applyCategoryIcons,
    ICONS
};
