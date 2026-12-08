#include <Arduino.h>
#include <Servo.h>
// Venago simulator: function prototypes
void setup();
void loop();
void blinkOnce(int ms);
Servo servo_9;
void setup() {
  Serial.begin(9600);
  pinMode(13, OUTPUT);
  servo_9.attach(9);
}
void loop() {
  blinkOnce(200);
  servo_9.write(90);
  Serial.println(analogRead(A0));
}
void blinkOnce(int ms) { digitalWrite(13, HIGH); delay(ms); digitalWrite(13, LOW); delay(ms); }
