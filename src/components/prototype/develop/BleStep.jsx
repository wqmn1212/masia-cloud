import React, { useMemo } from 'react';
import { Bluetooth, FileCode2, FileText, Smartphone, KeyRound } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CopyButton, DownloadButton, CodeView, CommandLine } from '@/components/prototype/develop/DevBits';
import BleTester from '@/components/prototype/develop/BleTester';
import FlashCard from '@/components/prototype/develop/FlashCard';
import { buildGatt, pinUuids, firmwareSketch, protocolDoc, randomBase, bytesHex, encodeValue, TYPE_LABEL } from '@/lib/devkit/ble';
import { MCUS, pinLabel } from '@/lib/devkit/features';

const ACCESS = { read: '읽기', write: '쓰기', notify: '알림' };

// 5단계: 블루투스 통신 규격 → ESP32 펌웨어 뼈대 → 앱 개발팀 문서 → 웹 블루투스로 실제 장치 시험
export default function BleStep({ project, dev, change, dirty, user, onSaved }) {
  const ready = !!dev.uuid_base;
  const fixed = useMemo(() => (ready ? pinUuids(dev) : null), [dev, ready]);
  const gatt = useMemo(() => (fixed ? buildGatt(fixed) : null), [fixed]);
  const fw = useMemo(() => (fixed ? firmwareSketch(fixed) : ''), [fixed]);
  // 앱 개발용 코드 묶음: Swift(CoreBluetooth)·Kotlin(BluetoothGatt) 장치 클래스 + 통신 문서
  const downloadSdk = async () => {
    const [{ sdkFiles }, { makeZip }, { downloadBlob }] = await Promise.all([import('@/lib/devkit/sdkgen'), import('@/lib/zipStore'), import('@/lib/devkit/conceptExport')]);
    const enc = new TextEncoder();
    downloadBlob(new Blob([makeZip(sdkFiles(fixed, doc).map((f) => ({ name: `${base}-app-sdk/${f.name}`, data: enc.encode(f.text) })))], { type: 'application/zip' }), `${base}-app-sdk.zip`);
  };
  const doc = useMemo(() => (fixed ? protocolDoc(fixed, { title: project.title }) : ''), [fixed, project.title]);
  const base = dev.device_name || 'device';

  if (!(dev.features || []).length) return <Card title="블루투스·앱" icon={Bluetooth}><p className="text-caption text-muted-foreground">3단계에서 기능을 먼저 추가하세요. 기능마다 앱에서 읽고 쓰는 블루투스 항목이 하나씩 생깁니다.</p></Card>;
  if (!ready) {
    return (
      <Card title="블루투스 UUID 만들기" icon={KeyRound}>
        <p className="text-caption text-muted-foreground">이 제품만의 서비스 UUID 를 만들고 기능마다 특성 UUID 를 붙입니다. 저장하면 고정되어, 기능 이름·순서를 바꿔도 앱과 펌웨어가 계속 맞습니다.</p>
        <Button size="sm" onClick={() => change({ uuid_base: randomBase() })}><KeyRound className="w-4 h-4" />UUID 만들기</Button>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      {dirty && <p className="rounded-lg bg-warning/10 px-4 py-2 text-caption text-warning-text">저장하지 않은 변경이 있습니다. 펌웨어·문서를 내보내기 전에 ‘설정 저장’을 눌러 UUID 를 고정하세요.</p>}
      <Card title="통신 규격 (GATT)" icon={Bluetooth} tag={gatt.device_name}>
        <div className="grid gap-2 text-caption sm:grid-cols-2">
          <CommandLine label="서비스 UUID" cmd={gatt.service} />
          <CommandLine label="펌웨어 버전 (읽기)" cmd={gatt.info.uuid} />
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-caption">
            <thead className="text-left text-muted-foreground"><tr><th className="py-1.5 pr-2 font-medium">#</th><th className="py-1.5 pr-2 font-medium">기능</th><th className="py-1.5 pr-2 font-medium">특성 UUID</th><th className="py-1.5 pr-2 font-medium">동작</th><th className="py-1.5 pr-2 font-medium">형식</th><th className="py-1.5 pr-2 font-medium">값</th><th className="py-1.5 font-medium">예 (바이트)</th></tr></thead>
            <tbody>
              {gatt.chars.map((c) => {
                const ex = c.type === 'bytes' ? null : c.kind === 'temp' ? 25.3 : Math.min(c.max, c.max > 1 ? 50 : 1);
                return (
                  <tr key={c.uuid} className="border-t align-top">
                    <td className="py-1.5 pr-2 tabular-nums">{c.index}</td>
                    <td className="py-1.5 pr-2 font-medium">{c.name}{Number.isInteger(c.pin) && <span className="block text-micro font-normal text-muted-foreground">{pinLabel(dev.mcu, c.pin)}</span>}</td>
                    <td className="py-1.5 pr-2 font-mono text-micro">{c.uuid}</td>
                    <td className="py-1.5 pr-2">{c.access.map((a) => ACCESS[a]).join('·')}</td>
                    <td className="py-1.5 pr-2" title={TYPE_LABEL[c.type]}>{c.type}{c.scale !== 1 ? ` ×${c.scale}` : ''}</td>
                    <td className="py-1.5 pr-2 text-muted-foreground">{c.desc}</td>
                    <td className="py-1.5 font-mono text-micro">{ex == null ? '자유' : `${ex} → ${bytesHex(encodeValue(c, ex))}`}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title={`${{ nrf52: 'nRF52840', stm32: 'STM32' }[MCUS[dev.mcu]?.family] || 'ESP32'} 펌웨어`} icon={FileCode2} tag={(MCUS[dev.mcu] || MCUS.esp32c3).board}
          actions={<><CopyButton text={fw} /><DownloadButton text={fw} name={`${base}.ino`} variant="default" /></>}>
          {MCUS[dev.mcu]?.family && <p className="rounded-lg bg-warning/10 px-3 py-2 text-caption text-warning-text">{MCUS[dev.mcu].family === 'stm32' ? 'STM32 는 블루투스가 없어 앱 대신 시리얼 명령으로 동작합니다. ' : 'Adafruit nRF52 코어(Bluefruit) 스케치입니다. '}버튼·안전 조건·표시등·뷰티 출력은 같고, 무선 업데이트·센서 보정 저장·시계·수면 일정은 ESP32 펌웨어에만 있습니다.</p>}
          {!MCUS[dev.mcu]?.family && <p className="text-caption text-muted-foreground">Arduino-ESP32 코어 3.x 스케치입니다. 핀 설정·블루투스·센서 알림과 동작 시뮬레이션의 규칙(버튼·안전 조건·표시등)에, 조명 제품이면 다이얼(돌리기·짧게·길게), 감마 감광·디더링, 수면 일정, 시계(RTC)·시간 표시까지 들어 있습니다. 앱에서 시각 맞추기·센서 보정·응답 시간 확인도 됩니다.</p>}
          <CodeView text={fw} maxH="max-h-[440px]" />
        </Card>
        <Card title="앱 개발팀용 통신 문서" icon={FileText}
          actions={<><CopyButton text={doc} /><DownloadButton text={doc} name={`${base}-ble-protocol.md`} type="text/markdown" variant="default" /><Button size="sm" variant="outline" onClick={downloadSdk}>iOS·Android 코드 받기</Button></>}>
          <p className="text-caption text-muted-foreground">고객사·외주 앱 개발팀에 넘기는 문서입니다. UUID 표, 값 형식, 연결 순서, Web Bluetooth·Flutter 예시 코드가 들어 있습니다. “iOS·Android 코드 받기”는 같은 UUID·바이트 형식으로 만든 Swift·Kotlin 장치 클래스 묶음(zip)입니다.</p>
          <CodeView text={doc} maxH="max-h-[440px]" />
        </Card>
      </div>

      <FlashCard project={project} dev={fixed} sketch={fw} user={user} onSaved={onSaved} />

      <Card title="장치 시험 (웹 블루투스)" icon={Smartphone}>
        <p className="text-caption text-muted-foreground">펌웨어를 올린 시제품에 이 화면에서 바로 연결해 값을 보내고 알림을 받습니다. 장치가 없으면 가상 장치로 앱 화면과 통신 흐름을 먼저 확인할 수 있습니다.</p>
        <BleTester gatt={gatt} calibration={dev.calibration || {}} onCalibration={(calibration) => change({ calibration })} />
      </Card>
    </div>
  );
}
