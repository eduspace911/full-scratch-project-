#include <Arduino.h>
#include <ArduinoGraphics.h>
#include <Arduino_LED_Matrix.h>
// Venago simulator: function prototypes
void setup();
void loop();
ArduinoLEDMatrix matrix;
byte frame[8][12] = { 0 };
void setup() {
  matrix.begin();
  matrix.textFont(Font_4x6);
  matrix.beginText(0, 1, 0xFFFFFF);
  matrix.textScrollSpeed(100);
}
void loop() {
  matrix.loadFrame((const uint32_t[]){ 0x19819, 0x80000001, 0x81f8000 });
  delay(500);
  matrix.println((const char[]){"Hi"});
  matrix.endText(SCROLL_LEFT);
  frame[1][2] = 1; matrix.renderBitmap(frame, 8, 12);
}