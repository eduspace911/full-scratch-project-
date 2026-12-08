/**
 * Puzzle Code-EduSpace Version 1 board (ESP32-S3-WROOM-1).
 *
 * For now this uses the ESP32-S3 pins and blocks. Replace PINS_MENU and the other pin menus
 * here with the board's own pin configuration when it is ready.
 */
const OpenBlockArduinoEsp32S3Device = require('../arduinoEsp32S3/arduinoEsp32S3');

class OpenBlockVenagoEduspaceV1Device extends OpenBlockArduinoEsp32S3Device {
    /**
     * @return {string} - the ID of this extension.
     */
    get DEVICE_ID () {
        return 'venagoEduspaceV1';
    }
}

module.exports = OpenBlockVenagoEduspaceV1Device;
