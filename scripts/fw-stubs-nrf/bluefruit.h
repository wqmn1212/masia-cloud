// 펌웨어 문법 검사용 가짜 Adafruit nRF52 (Bluefruit · HardwarePWM · ADC) 헤더 — g++ -fsyntax-only 전용
#pragma once
#include <Arduino.h>
#define HWPWM_MODULE_NUM 4
#define AR_INTERNAL_3_0 5
#define CHR_PROPS_READ 0x02
#define CHR_PROPS_WRITE 0x08
#define CHR_PROPS_NOTIFY 0x10
#define BLE_GAP_ADV_FLAGS_LE_ONLY_GENERAL_DISC_MODE 0x06
enum SecureMode_t { SECMODE_NO_ACCESS, SECMODE_OPEN };
class HardwarePWM { public: bool addPin(uint8_t) { return true; } void setClockDiv(uint8_t) {} void setMaxValue(uint16_t) {} bool writePin(uint32_t, uint16_t, bool = false) { return true; } };
extern HardwarePWM* HwPWMx[];
void analogReadResolution(uint8_t);
void analogReference(uint8_t);
uint32_t analogRead(uint32_t);
void tone(uint8_t, unsigned int, unsigned long = 0);
void noTone(uint8_t);
class BLEUuid { public: BLEUuid(const uint8_t[16]) {} };
class BLECharacteristic;
typedef void (*write_cb_t)(uint16_t, BLECharacteristic*, uint8_t*, uint16_t);
class BLECharacteristic { public: BLECharacteristic(BLEUuid) {} void setProperties(uint8_t) {} void setPermission(SecureMode_t, SecureMode_t) {} void setMaxLen(uint16_t) {} void setWriteCallback(write_cb_t) {} int begin() { return 0; } uint16_t write(const void*, uint16_t) { return 0; } uint16_t write(const char*) { return 0; } bool notify(const void*, uint16_t) { return true; } };
class BLEService { public: BLEService(BLEUuid) {} int begin() { return 0; } };
struct BLEPeriph { void setConnectCallback(void (*)(uint16_t)) {} void setDisconnectCallback(void (*)(uint16_t, uint8_t)) {} };
struct BLEAdv { void addFlags(uint8_t) {} void addTxPower() {} void addService(BLEService&) {} void addName() {} void restartOnDisconnect(bool) {} void start(uint16_t) {} };
struct AdafruitBluefruit { BLEPeriph Periph; BLEAdv Advertising; BLEAdv ScanResponse; void begin() {} void setName(const char*) {} };
extern AdafruitBluefruit Bluefruit;
