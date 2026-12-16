// 펌웨어 문법 검사용 가짜 STM32duino (HardwareTimer · 핀 이름 · ADC) 헤더 — g++ -fsyntax-only 전용
#pragma once
#include <Arduino.h>
typedef int PinName;
struct TIM_TypeDef { int x; };
struct TIM_HandleTypeDef { TIM_TypeDef* Instance; };
struct PinMap { int pin; void* peripheral; int function; };
extern const PinMap PinMap_PWM[];
PinName digitalPinToPinName(uint32_t);
void* pinmap_peripheral(PinName, const PinMap*);
uint32_t pinmap_function(PinName, const PinMap*);
#define STM_PIN_CHANNEL(x) ((x) & 0x1F)
enum TimerModes_t { TIMER_OUTPUT_COMPARE_PWM1 = 6 };
enum TimerFormat_t { HERTZ_FORMAT = 2 };
enum TimerCompareFormat_t { RESOLUTION_10B_COMPARE_FORMAT = 10 };
class HardwareTimer { public: HardwareTimer(TIM_TypeDef*) {} void setOverflow(uint32_t, TimerFormat_t) {} void setMode(uint32_t, TimerModes_t, uint32_t) {} void setCaptureCompare(uint32_t, uint32_t, TimerCompareFormat_t) {} void resume() {} TIM_HandleTypeDef* getHandle() { return &h; } TIM_HandleTypeDef h; };
void analogReadResolution(int);
uint32_t analogRead(uint32_t);
void tone(uint8_t, unsigned int, unsigned long = 0);
void noTone(uint8_t);
#define PA0 0
#define PA1 1
#define PA2 2
#define PA3 3
#define PA4 4
#define PA5 5
#define PA6 6
#define PA7 7
#define PA8 8
#define PA11 11
#define PA12 12
#define PA13 13
#define PA14 14
#define PA15 15
#define PB0 16
#define PB1 17
#define PB2 18
#define PB3 19
#define PB4 20
#define PB5 21
#define PB6 22
#define PB7 23
#define PB8 24
#define PB9 25
#define PB10 26
#define PB11 27
#define PB12 28
#define PB13 29
#define PB14 30
#define PB15 31
#define PC6 38
#define PC7 39
#define PD0 48
#define PD1 49
#define PD2 50
#define PD3 51
#define PF2 82
