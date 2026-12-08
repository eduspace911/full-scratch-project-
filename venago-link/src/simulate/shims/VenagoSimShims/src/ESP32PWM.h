// Venago simulator shim: ESP32PWM -> analogWrite on the virtual board.
#pragma once
#include <Arduino.h>

class ESP32PWM {
public:
    ESP32PWM () : pin(-1) {}
    void attachPin (int p, double freq = 490, int bits = 8) {
        (void)freq;
        (void)bits;
        pin = p;
        pinMode(pin, OUTPUT);
    }
    void detachPin (int p) {
        (void)p;
        pin = -1;
    }
    void write (int value) {
        if (pin >= 0) analogWrite(pin, constrain(value, 0, 255));
    }
    void writeScaled (float value) {
        write((int)(value * 255));
    }
    static void allocateTimer (int timer) {
        (void)timer;
    }
private:
    int pin;
};
