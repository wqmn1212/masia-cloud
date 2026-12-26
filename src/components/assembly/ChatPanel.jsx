import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, ArrowUp, Check, FileSpreadsheet, FileText, Loader2, Paperclip, ScanText, Square, Undo2, X } from 'lucide-react';
import { ACCEPT } from '@/lib/assembly/chatFiles';
import { SIZE_FROM } from '@/lib/assembly/partData';

const mm = (v) => (Math.round(v * 100) / 100).toLocaleString('ko-KR');
const pill = 'rounded-full border bg-card px-3 py-1 text-caption hover:border-primary active:bg-secondary disabled:opacity-50';
const small = 'flex items-center gap-1 rounded-md border bg-card px-2.5 py-1 text-caption font-medium hover:border-primary active:bg-secondary disabled:opacity-50';
const SAY = { empty: ['80 x 50 x 25 케이스를 만들어 줘', '40 x 30 x 1.6 기판을 넣어 줘'], full: ['M2 나사 4개를 구멍에 넣어 줘', '오른쪽 면에 USB-C 구멍을 뚫어 줘', '기판 위에 5 mm 빨간 LED 를 놓아 줘', '잘라서 속을 보여 줘'], one: ['이 부품을 위로 2 mm 올려 줘', '이 부품을 하나 더 놓아 줘', '이 부품을 옆으로 90도 돌려 줘'] };

/** 부품표에서 넣은 줄: 누르면 그 부품을 보여 준다 */
function BomRows({ rows, note, onFocus }) {
  const [all, setAll] = useState(false), put = rows.filter((r) => r.placed), rest = rows.filter((r) => !r.placed), show = all ? put : put.slice(0, 6);
  return (
    <div className="space-y-1.5">
      <ul className="divide-y rounded-lg border bg-card">
        {show.map((r, i) => { const from = SIZE_FROM[r.from]; return (
          <li key={i}><button type="button" onClick={() => onFocus(r.ids)} className="flex w-full items-start gap-2 px-2.5 py-2 text-left hover:bg-secondary/60 active:bg-secondary">
            <span className="min-w-0 flex-1"><span className="block truncate text-caption font-medium">{r.name}</span><span className="block text-micro tabular-nums text-muted-foreground">{r.size?.map(mm).join(' × ')} mm{from ? <span className={from.rough ? 'font-medium text-warning-text' : ''}> · {from.ko}</span> : ''}{[r.where, r.note].filter(Boolean).map((t) => ` · ${t}`).join('')}</span></span>
            <span className="shrink-0 text-caption font-semibold tabular-nums">{r.placed}개</span>
          </button></li>
        ); })}
      </ul>
      {put.length > 6 && <button type="button" onClick={() => setAll(!all)} className="text-caption font-medium text-primary">{all ? '줄이기' : `나머지 ${put.length - 6}종 더 보기`}</button>}
      {put.some((r) => SIZE_FROM[r.from]?.rough) && <p className="text-micro text-warning-text">어림 크기는 이름만 보고 잡은 크기입니다. 부품을 눌러 실제 크기로 고쳐 주세요.</p>}
      {!!rest.length && <details className="rounded-lg border bg-card px-2.5 py-1.5"><summary className="cursor-pointer text-caption text-muted-foreground">넣지 않은 {rest.length}줄</summary><ul className="mt-1 space-y-1">{rest.map((r, i) => <li key={i} className="text-micro"><span className="font-medium">{r.name}</span><span className="text-muted-foreground"> · {r.note || '제품 속 부품이 아님'}</span></li>)}</ul></details>}
      {note && <p className="text-micro text-muted-foreground">{note}</p>}
    </div>
  );
}

function Answer({ m, busy, canUndo, onUndo, onFocus, onBump, onRetry, onChoose, onModel }) {
  return (
    <div className="space-y-1.5">
      <p className={`flex gap-1.5 whitespace-pre-wrap break-words text-label ${m.bad ? 'text-destructive' : ''}`}>{m.bad && <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />}<span className="min-w-0">{m.text}</span></p>
      {!!m.done?.length && <ul className="space-y-0.5">{m.done.map((t, i) => <li key={i} className="flex gap-1.5 text-caption text-muted-foreground"><Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success-text" /><span className="min-w-0 break-words">{t}</span></li>)}</ul>}
      {!!m.failed?.length && <ul className="space-y-0.5">{m.failed.map((t, i) => <li key={i} className="flex gap-1.5 text-caption text-warning-text"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" /><span className="min-w-0 break-words">{t}</span></li>)}</ul>}
      {!!m.rows?.length && <BomRows rows={m.rows} note={m.note} onFocus={onFocus} />}
      {!!m.ask?.length && m.ask.map((t, i) => <p key={i} className="whitespace-pre-wrap text-label">{t}</p>)}
      {m.choices?.map((c) => <div key={c.key} className="space-y-1"><p className="text-caption">{c.label} 값이 두 가지로 읽혔습니다. 지금은 {mm(c.options[0])} 로 만들었습니다. 맞는 값을 골라 주세요.</p><div className="flex flex-wrap gap-1.5">{c.options.map((v) => <button key={v} type="button" disabled={busy} onClick={() => onChoose(m, c.key, v)} className={pill}>{mm(v)}</button>)}</div></div>)}
      {m.models?.length > 0 && <div className="space-y-1"><p className="text-caption">이 파일에는 다른 모델도 있습니다. 쓰려는 모델이 따로 있으면 골라 주세요.</p><div className="flex max-h-28 flex-wrap gap-1.5 overflow-y-auto">{m.models.map((t) => <button key={t} type="button" disabled={busy} onClick={() => onModel(m, t)} className={pill}>{t}</button>)}</div></div>}
      {m.retry && <div className="flex flex-wrap gap-1.5">{m.retry.as.map((k) => <button key={k} type="button" disabled={busy} onClick={() => onRetry(m, k)} className={pill}>{{ bom: '부품표로 읽기', datasheet: '데이터시트로 읽기' }[k]}</button>)}</div>}
      {m.seen && (m.bump?.length ? <ul className="space-y-1">{m.bump.slice(0, 4).map((b, i) => <li key={i}><button type="button" onClick={() => onBump(b)} className="flex gap-1.5 text-left text-caption text-destructive"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" /><span className="min-w-0 break-words underline-offset-2 hover:underline">{b.text}</span></button></li>)}{m.bump.length > 4 && <li className="text-micro text-destructive">겹친 곳이 {m.bump.length - 4}군데 더 있습니다</li>}</ul>
        : <p className="flex items-center gap-1.5 text-caption text-success-text"><Check className="h-3.5 w-3.5" />겹친 곳 없음</p>)}
      {m.tip && <p className="text-micro text-muted-foreground">{m.tip}</p>}
      {(canUndo || m.ids?.length > 0) && <div className="flex flex-wrap gap-1.5 pt-0.5">
        {canUndo && <button type="button" disabled={busy} onClick={onUndo} className={small}><Undo2 className="h-3.5 w-3.5" />되돌리기</button>}
        {m.ids?.length > 0 && !m.rows?.length && <button type="button" onClick={() => onFocus(m.ids)} className={small}>바뀐 곳 보기</button>}
      </div>}
    </div>
  );
}

const Pick = ({ icon: Icon, title, note, accept, onTake, disabled }) => (
  <label className={`flex items-center gap-2.5 rounded-lg border bg-card px-3 py-2 ${disabled ? 'opacity-50' : 'cursor-pointer hover:border-primary active:bg-secondary'}`}>
    <Icon className="h-5 w-5 shrink-0 text-primary" /><span className="min-w-0"><span className="block text-caption font-semibold">{title}</span><span className="block text-micro text-muted-foreground">{note}</span></span>
    <input type="file" className="sr-only" disabled={disabled} accept={accept} multiple onChange={(e) => { onTake([...e.target.files]); e.target.value = ''; }} />
  </label>
);

// 채팅: 말로 도면을 고치고, 부품표나 데이터시트를 올려 부품을 바로 넣는다. 휴대폰에서는 아래에 붙어 3D 를 보면서 쓴다
export default function ChatPanel({ chat, phone = false, item, empty, last, onUndo, onFocus, onBump, onClose }) {
  const { list, busy } = chat, [text, setText] = useState(''), [over, setOver] = useState(false), box = useRef(null), input = useRef(null), end = useRef(null);
  useEffect(() => { const b = box.current, l = end.current; if (b && l) b.scrollTop = Math.min(b.scrollHeight, l.offsetTop - 8); }, [list.length, busy]);
  useEffect(() => { const t = input.current; if (!t) return; t.style.height = 'auto'; t.style.height = `${Math.min(t.scrollHeight + 2, 112)}px`; }, [text]);
  const go = () => { if (!text.trim() || busy) return; chat.send(text); setText(''); };
  const say = (t) => { setText(t); input.current?.focus(); };
  const examples = empty ? SAY.empty : item ? SAY.one : SAY.full;
  return (
    <section aria-label="채팅" data-studio-panel="" data-chat="" className={`touch-form relative flex min-h-0 flex-1 flex-col bg-card ${over ? 'ring-2 ring-inset ring-primary' : ''}`}
      onDragOver={(e) => { if (e.dataTransfer?.types?.includes('Files')) { e.preventDefault(); setOver(true); } }} onDragLeave={() => setOver(false)} onDrop={(e) => { if (!e.dataTransfer?.files?.length) return; e.preventDefault(); e.stopPropagation(); setOver(false); chat.take(e.dataTransfer.files); }}>
      {phone && <div className="flex h-11 shrink-0 items-center gap-2 border-b pl-4 pr-1"><h2 className="min-w-0 flex-1 truncate text-label font-semibold">채팅<span className="ml-2 text-caption font-normal text-muted-foreground">{item ? `고른 부품: ${item.name}` : '말로 고치거나 파일을 넣습니다'}</span></h2><button type="button" onClick={onClose} aria-label="채팅 닫기" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg active:bg-secondary"><X className="h-5 w-5" /></button></div>}
      <div ref={box} role="log" aria-label="채팅 내용" className="relative min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-3 py-3">
        {!list.length && (
          <div className="space-y-3">
            {!phone && <p className="text-caption text-muted-foreground">부품을 옮기거나 크기를 바꾸고, 새 부품을 넣는 일을 말로 할 수 있습니다. 바꾼 것은 바로 3D 에 보이고, 마음에 들지 않으면 되돌리면 됩니다.</p>}
            <div className={`grid gap-1.5 ${phone ? 'grid-cols-2' : ''}`}>
              <Pick icon={FileSpreadsheet} title="부품표 넣기" note="엑셀, CSV, PDF, 사진" accept=".xlsx,.csv,.tsv,.txt,.xls,.pdf,.png,.jpg,.jpeg,.webp" onTake={(l) => chat.take(l, 'bom')} disabled={!!busy} />
              <Pick icon={ScanText} title="데이터시트 넣기" note="PDF, 사진" accept=".pdf,.png,.jpg,.jpeg,.webp" onTake={(l) => chat.take(l, 'datasheet')} disabled={!!busy} />
            </div>
            <div className="space-y-1.5"><p className="text-micro text-muted-foreground">이렇게 말해 보세요</p><div className="flex flex-wrap gap-1.5">{examples.map((t) => <button key={t} type="button" onClick={() => say(t)} className={`${pill} text-left`}>{t}</button>)}</div></div>
          </div>
        )}
        {list.map((m, i) => (
          <div key={m.id} ref={i === list.length - 1 ? end : null} data-msg={m.who}>
            {m.who === 'me' ? <div className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-md bg-primary/10 px-3 py-2 text-label">{m.file && <p className="flex items-center gap-1.5 text-caption font-medium"><FileText className="h-4 w-4 shrink-0" /><span className="min-w-0 break-all">{m.file}</span></p>}{m.text && <p className="whitespace-pre-wrap break-words">{m.text}</p>}</div>
              : <Answer m={m} busy={!!busy} canUndo={!!m.before && last === m.before} onUndo={onUndo} onFocus={onFocus} onBump={onBump} onRetry={(x, as) => chat.take([x.retry.file], as)} onChoose={chat.choose} onModel={chat.chooseModel} />}
          </div>
        ))}
        {busy && <p role="status" className="flex items-center gap-2 text-caption text-muted-foreground"><Loader2 className="h-4 w-4 shrink-0 animate-spin text-primary" />{busy}</p>}
      </div>
      {!phone && item && <p className="shrink-0 truncate border-t px-3 py-1.5 text-micro text-muted-foreground">고른 부품: <span className="font-medium text-foreground">{item.name}</span> · ‘이 부품’이라고 말하면 됩니다</p>}
      <form className="flex shrink-0 items-end gap-1.5 border-t px-2 py-2" onSubmit={(e) => { e.preventDefault(); go(); }}>
        <label title="부품표·데이터시트·STEP 넣기" className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${busy ? 'opacity-40' : 'cursor-pointer hover:bg-secondary active:bg-secondary'}`}><Paperclip className="h-5 w-5" /><input type="file" multiple className="sr-only" aria-label="파일 넣기" disabled={!!busy} accept={ACCEPT} onChange={(e) => { chat.take([...e.target.files]); e.target.value = ''; }} /></label>
        <textarea ref={input} rows={1} value={text} maxLength={1500} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); go(); } }} enterKeyHint="send" aria-label="고칠 내용" placeholder="무엇을 바꿀까요?" className="min-h-[40px] min-w-0 flex-1 resize-none rounded-lg border bg-background px-3 py-2 text-label leading-snug outline-none focus:border-primary" />
        {busy ? <button type="button" onClick={chat.cancel} aria-label="멈추기" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border active:bg-secondary"><Square className="h-4 w-4" /></button>
          : <button type="submit" disabled={!text.trim()} aria-label="보내기" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground disabled:opacity-40"><ArrowUp className="h-5 w-5" /></button>}
      </form>
    </section>
  );
}
