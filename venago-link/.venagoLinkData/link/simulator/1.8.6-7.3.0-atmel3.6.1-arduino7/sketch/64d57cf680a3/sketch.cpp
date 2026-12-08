#include <Arduino.h>
#define IRAM_ATTR
#include <ESP32Servo.h>
#include <ESP32PWM.h>
// Venago simulator: function prototypes
void IRAM_ATTR isr();
void setup();
void loop();
Servo servo_23;
ESP32PWM pwm_5;
void IRAM_ATTR isr() {}
void setup() { servo_23.attach(9); pwm_5.attachPin(5, 490, 8); }
void loop() { servo_23.write(90); pwm_5.write(128); }