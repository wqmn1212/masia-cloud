import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Send, Loader2, AlertTriangle, CheckCircle2, Save, Download, GitBranch, RotateCcw, MessageSquare, Ruler, FileText, PenLine, ScanEye, X, Box, Group as GroupIcon, Combine, SplitSquareHorizontal, SplitSquareVertical, Ungroup } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { toast } from '@/components/ui/use-toast';
import { errorText } from '@/lib/prototypeApi';
import DxfCanvas from '@/components/cad2d/DxfCanvas';
import parseDxf from '@/components/cad2d/dxf';
import ThreeViewEditor from './ThreeViewEditor';
const ThreeView3D = React.lazy(() => import('./ThreeView3D')); // three.js 는 3D 탭을 열 때만 불러온다
import WorkHistory from './WorkHistory';
import { useStepExport, StepNotice } from './StepExport';
import { PartToolbar, PartActions, LookPicker, PartList } from './PartTools';
import { produce, setValue, editKeys, keyLabel, setFeatureMeta, describeChanges, changeLine, PART_TYPES, PART_TYPE_LABEL, groupOf, groupFeatures, ungroup, renameGroup, mergeFeatures, splitFeature, requiredKeys, addPart, duplicateFeatures, mirrorFeatures, removeFeatures, alignFeatures, moveOnFace, moveGroup, faceInfo, cleanBrief } from '../../../base44/shared/threeView.ts';

// 채팅 도면 — 제품 외형 3면도 (서버: chatDrawing · base44/shared/threeView.ts)
// AI 는 치수표만 정리하고, 도면 좌표·검사·DXF 는 코드가 만든다. 모르는 치수가 있으면 그리지 않는다.
// 미리보기·검사는 서버와 같은 코드(threeView.ts)를 화면에서 바로 돌린다 — 값을 고치거나 부품을 끌면 즉시 다시 그린다. 저장 때 서버가 한 번 더 검사한다.
// 저장은 항상 새 번호(R01, R02…)로 쌓이고 앞 번호는 그대로 남는다.
// 바꿀 때마다(채팅·도면 화면·치수표·부품 이름·종류·기능) 작업 기록(CadWorkLog)에 그 시점 상태를 통째로 남긴다 — 언제든 불러오거나 되돌린다.

const EXAMPLES = [
  '블루투스 스피커. 폭 120, 깊이 80, 높이 35 mm, 위에서 본 모서리 R8. 윗면 가운데 줄(앞에서 40)에 지름 8 버튼 3개를 X 40·60·80 에, 1.5 mm 돌출. 뒷면 가운데 바닥에서 10 높이에 USB-C 9×3.5 구멍 깊이 6',
  '원통형 가습기 지름 90, 높이 160. 윗면 가운데 분무구 지름 20 깊이 5. 앞면 높이 120 에 전원 버튼 지름 10, 2 mm 돌출',
];
const STATUS = { supplied: ['받은 값', 'bg-success/10 text-success-text'], derived: ['계산', 'bg-primary/10 text-primary'], unknown: ['모름', 'bg-destructive/10 text-destructive'] };
const FACE = { top: '윗면', bottom: '바닥면', front: '앞면', back: '뒷면', left: '왼쪽면', right: '오른쪽면' };
const rev = (n) => `R${String(n || 1).padStart(2, '0')}`;
const call = async (payload) => (await base44.functions.invoke('chatDrawing', payload)).data;
const detail = (e) => e?.response?.data?.errors || [];
const SCREEN = '화면에서 수정';
const newWorkId = () => `w_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
const applyChanges = (b, changes) => ({ ...b, features: b.features.map((f) => { const own = changes.filter((c) => c.key.startsWith(`${f.id}.`)); return own.length ? { ...f, ...Object.fromEntries(own.map((c) => [c.key.split('.')[1], c.value])) } : f; }) });

// 편집 화면이 그리다 실패해도(치수가 아직 맞지 않을 때) 페이지 전체가 멈추지 않게
class EditorBoundary extends React.Component {
  constructor(props) { super(props); this.state = { failed: false }; }
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidUpdate(prev) { if (prev.brief !== this.props.brief && this.state.failed) this.setState({ failed: false }); }
  render() { return this.state.failed ? <p className="rounded-lg border p-4 text-caption text-muted-foreground">이 치수로는 그림을 그릴 수 없습니다. 오른쪽 검사 내용을 보고 값을 고쳐 주세요.</p> : this.props.children; }
}
const EditorSafe = (props) => <EditorBoundary brief={props.brief}><ThreeViewEditor {...props} /></EditorBoundary>;
const View3DSafe = (props) => (
  <EditorBoundary brief={props.brief}>
    <React.Suspense fallback={<p className="flex h-[560px] items-center justify-center gap-1.5 rounded-lg border text-caption text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />3D 화면을 여는 중…</p>}>
      <ThreeView3D {...props} />
    </React.Suspense>
  </EditorBoundary>
);

// onSend3D: 정리한 치수를 3D 설계 탭으로 넘긴다 · openId: 주소(?drawing=)로 받은 도면을 처음에 연다
export default function ThreeViewDrawing({ onSend3D, openId = '' }) {
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState('');
  const [brief, setBrief] = useState(null);
  const [register, setRegister] = useState([]);
  const [question, setQuestion] = useState('');
  const [unsupported, setUnsupported] = useState('');
  const [errors, setErrors] = useState([]);
  const [draft, setDraft] = useState(null); // 끄는 동안의 형상 (놓으면 치수표에 반영)
  const [selected, setSelected] = useState('');
  const [picked, setPicked] = useState([]); // Shift·Ctrl 로 여러 개 고른 부품
  const [groupName, setGroupName] = useState('');
  const [viewMode, setViewMode] = useState('edit');
  const [placing, setPlacing] = useState(''); // 3D 에서 놓을 부품 (PART_PRESETS 키)
  const [step, setStep] = useState(0.5);
  const [hidden, setHidden] = useState([]); // 3D 에서 잠깐 숨긴 것 (저장하지 않음)
  const [full, setFull] = useState(false);
  const past = useRef([]), future = useRef([]); // 되돌리기 · 다시 하기 (이 화면 안에서만)
  const [, redraw] = useState(0);
  const nudge = useRef({ at: 0, timer: null, run: null });
  const [busy, setBusy] = useState('');
  const [base, setBase] = useState(null);
  const [changeNote, setChangeNote] = useState('');
  const [projectId, setProjectId] = useState('');
  const [cardId, setCardId] = useState('');
  const [projects, setProjects] = useState([]);
  const [cards, setCards] = useState([]);
  const [saved, setSaved] = useState([]);
  const endRef = useRef(null);
  const workArea = useRef(null);
  // 작업 기록
  const [logs, setLogs] = useState([]);
  const [works, setWorks] = useState([]);
  const [logState, setLogState] = useState('');
  const workRef = useRef('');
  const lastLogged = useRef(null); // 마지막으로 기록한 형상 — 다음 기록은 여기서 바뀐 것만
  const queue = useRef(Promise.resolve());

  const loadSaved = () => base44.entities.CadDrawing.list('-created_date', 30).then(setSaved).catch(() => setSaved([]));
  const loadWorks = () => base44.entities.CadWorkLog.list('-created_date', 300).then((rows) => {
    const latest = new Map();
    for (const r of rows || []) if (!latest.has(r.work_id)) latest.set(r.work_id, r);
    setWorks([...latest.values()].slice(0, 30));
  }).catch(() => setWorks([]));

  // 기록 한 줄: 바뀐 게 없으면 남기지 않는다 (시작·되돌림·채팅은 항상). 순서대로 보낸다.
  const record = (kind, next, reg, msgs, { said = '', summary = '', restored_seq = null, force = false } = {}) => {
    if (!next) return;
    clearTimeout(nudge.current.timer); nudge.current.run = null; // 이 기록에 앞의 잔 움직임까지 들어간다
    const diff = describeChanges(lastLogged.current, next);
    if (!force && !diff.changes.length && !diff.added.length && !diff.removed.length) return;
    if (!workRef.current) workRef.current = newWorkId();
    lastLogged.current = next;
    const payload = { action: 'log', work_id: workRef.current, kind, said, summary: summary || changeLine(diff) || (kind === 'chat' ? '바뀐 값 없음' : ''), ...diff, brief: next, register: reg, messages: msgs, restored_seq };
    setLogState('saving');
    queue.current = queue.current
      .then(() => call(payload))
      .then((res) => { if (res?.log) setLogs((l) => [...l.filter((x) => x.id !== res.log.id), res.log]); setLogState((s) => (s === 'failed' ? s : '')); })
      .catch(() => setLogState('failed'));
  };

  // 상태 바꾸기는 모두 여기로: 앞 상태를 쌓아 두고 되돌릴 수 있게 한다
  const remember = () => { if (brief) { past.current = [...past.current.slice(-79), { brief, register }]; } future.current = []; redraw((n) => n + 1); };
  const commit = (nb, reg, kind, opts) => { remember(); setBrief(nb); setRegister(reg); changed(); record(kind, nb, reg, messages, opts); };
  const travel = (from, to, summary) => {
    const st = from.current[from.current.length - 1];
    if (!st || busy) return;
    flush();
    from.current = from.current.slice(0, -1); to.current = [...to.current, { brief, register }];
    setBrief(st.brief); setRegister(st.register); setDraft(null); changed(); nudge.current.at = 0;
    const alive = (id) => id === 'body' || st.brief.features.some((f) => f.id === id);
    setPicked((p) => p.filter(alive)); if (selected && !alive(selected)) setSelected('');
    record('screen', st.brief, st.register, messages, { summary });
    redraw((n) => n + 1);
  };
  const undo = () => travel(past, future, '되돌리기');
  const redo = () => travel(future, past, '다시 하기');
  // 화살표로 잘게 옮긴 것은 손을 멈춘 뒤 한 줄로 남긴다
  const flush = () => { clearTimeout(nudge.current.timer); const run = nudge.current.run; nudge.current.run = null; run?.(); };
  const flushRef = useRef(flush); flushRef.current = flush;
  useEffect(() => () => flushRef.current(), []);

  useEffect(() => {
    loadSaved(); loadWorks();
    base44.entities.ProtoProject.list('-updated_date', 60).then(setProjects).catch(() => {});
    base44.entities.TaskCard.list('-updated_date', 80).then(setCards).catch(() => {});
  }, []);
  useEffect(() => { endRef.current?.scrollIntoView({ block: 'nearest' }); }, [messages.length]);

  const rows = useMemo(() => {
    if (!brief) return [];
    const have = new Map(register.map((r) => [r.key, r]));
    const need = requiredKeys(brief).map((key) => have.get(key) || { key, label: keyLabel(brief, key), value: null, status: 'unknown', source: '치수표에 없음', formula: '' });
    const needKeys = new Set(need.map((r) => r.key));
    return [...need, ...register.filter((r) => !needKeys.has(r.key))].sort((a, b) => Number(b.status === 'unknown') - Number(a.status === 'unknown'));
  }, [brief, register]);
  const unknownCount = rows.filter((r) => r.status === 'unknown').length;
  const changed = () => setErrors([]);

  // 화면에서 바로 만드는 3면도 · 검사 · DXF (서버와 같은 코드)
  const made = useMemo(() => {
    if (!brief || unknownCount > 0) return null;
    try { return produce(brief, register); } catch (e) { return { ok: false, errors: [String(e?.message || e)] }; }
  }, [brief, register, unknownCount]);
  const drawing = useMemo(() => {
    if (!made?.ok || viewMode !== 'dxf') return null;
    try { return parseDxf(new TextEncoder().encode(made.dxf)); } catch { return null; }
  }, [made, viewMode]);
  const selKeys = useMemo(() => (brief && selected ? editKeys(brief, selected) : []), [brief, selected]);
  const selFeature = selected && selected !== 'body' ? brief?.features?.find((f) => f.id === selected) || null : null;
  const selName = selected === 'body' ? '몸통' : selFeature?.name || selected;
  useEffect(() => { if (selected && brief && !selKeys.length) setSelected(''); }, [selected, brief, selKeys.length]);
  const selGroup = selFeature ? groupOf(brief, selFeature.id) : null;
  const pickedFeatures = useMemo(() => (brief ? picked.map((id) => brief.features.find((f) => f.id === id)).filter(Boolean) : []), [brief, picked]);
  const highlight = useMemo(() => [...new Set([...picked, ...(selGroup?.members || [])])], [picked, selGroup]);
  // 고르기: 그냥 클릭 = 하나만, Shift·Ctrl 클릭 = 여러 개에 더하거나 빼기 (부품만)
  const select = (tag, additive = false) => {
    const isPart = tag && tag !== 'body';
    if (additive && !isPart) return; // Shift 로 몸통·빈 곳을 눌러도 고른 부품은 그대로
    if (!additive) { setSelected(tag); setPicked(isPart ? [tag] : []); return; }
    setPicked((p) => {
      const base = p.length ? p : selected && selected !== 'body' ? [selected] : [];
      const next = base.includes(tag) ? base.filter((x) => x !== tag) : [...base, tag];
      setSelected(next[next.length - 1] || '');
      return next;
    });
  };
  const clearPick = () => { setSelected(''); setPicked([]); };

  const send = async (msg) => {
    const t = (msg ?? text).trim();
    if (!t || busy) return;
    const next = [...messages, { role: 'user', text: t }];
    setMessages(next); setText(''); setBusy('chat'); changed();
    try {
      const res = await call({ action: 'chat', messages: next, brief, register });
      res.brief = cleanBrief(res.brief);
      remember(); setBrief(res.brief); setRegister(res.register); setQuestion(res.question); setUnsupported(res.unsupported); setErrors(res.errors || []);
      const reply = [res.reply, res.question && `❓ ${res.question}`, res.unsupported && `⚠ 아직 못 그리는 부분: ${res.unsupported}`].filter(Boolean).join('\n');
      const all = [...next, { role: 'assistant', text: reply || '정리했습니다.' }];
      setMessages(all);
      record('chat', res.brief, res.register, all, { said: t, force: true });
    } catch (e) {
      setMessages(next);
      toast({ title: '정리하지 못했습니다', description: errorText(e), variant: 'destructive' });
    } finally { setBusy(''); }
  };

  const edit = (key, value) => {
    if (!brief || value === '' || !Number.isFinite(Number(value))) return;
    const out = setValue(brief, register, key, Number(value));
    commit(out.brief, out.register, 'table');
  };
  // 도면 화면에서 고친 값 — 치수표에 '화면에서 수정'으로 남긴다
  const editOnScreen = (changes) => {
    if (!changes.length) return;
    let b = brief, reg = register;
    for (const c of changes) ({ brief: b, register: reg } = setValue(b, reg, c.key, c.value, '', SCREEN));
    commit(b, reg, 'screen');
  };
  // 부품 이름·종류·기능
  const editPart = (id, patch) => {
    const out = setFeatureMeta(brief, register, id, patch, SCREEN);
    commit(out.brief, out.register, 'part');
  };
  // 묶기·합치기·나누기 — 모두 작업 기록에 남는다
  const applyPart = (nb, reg, summary) => commit(nb, reg, 'part', { summary });
  const fail = (title, out) => toast({ title, description: out.error, variant: 'destructive' });
  const names = () => pickedFeatures.map((f) => f.name).join(', ');
  const pickAll = (ids) => { setPicked(ids); setSelected(ids[ids.length - 1] || ''); };
  // 부품 추가: 3D 는 놓을 면을 클릭, 3면도는 기본 면 한가운데에 바로
  const place = (preset, face, at) => {
    const out = addPart(brief, register, preset, face, at, step);
    setPlacing('');
    if (!out.ok) { fail('추가할 수 없습니다', out); return; }
    const f = out.brief.features.find((x) => x.id === out.ids[0]);
    applyPart(out.brief, out.register, `부품 추가: ${f.name} (${FACE[f.face]})`); pickAll(out.ids);
  };
  const pickPreset = (k) => { if (viewMode === '3d') { clearPick(); setPlacing(placing === k ? '' : k); } else place(k); };
  const doDuplicate = () => { const out = duplicateFeatures(brief, register, picked); if (!out.ok) { fail('복제할 수 없습니다', out); return; } applyPart(out.brief, out.register, `부품 복제: ${names()}`); pickAll(out.ids); };
  const doMirror = (axis) => { const out = mirrorFeatures(brief, register, picked, axis); if (!out.ok) { fail('대칭으로 복사할 수 없습니다', out); return; } applyPart(out.brief, out.register, `${axis === 'x' ? '좌우' : '앞뒤'} 대칭 복사: ${names()}`); pickAll(out.ids); };
  const doRemove = () => { if (!pickedFeatures.length) return; const out = removeFeatures(brief, register, picked); applyPart(out.brief, out.register, `부품 지우기: ${names()}`); clearPick(); toast({ title: `${names()} 을(를) 지웠습니다`, description: '되돌리기(Ctrl+Z)로 살릴 수 있습니다.' }); };
  const doAlign = (along, spread = false) => {
    if (pickedFeatures.some((f) => f.face !== pickedFeatures[0].face)) { fail('맞출 수 없습니다', { error: '같은 면에 있는 부품끼리만 맞출 수 있습니다.' }); return; }
    editOnScreen(alignFeatures(brief, picked, along, spread).filter((c) => brief.features.find((f) => f.id === c.key.split('.')[0])[c.key.split('.')[1]] !== c.value));
  };
  const doNudge = (du, dv) => {
    const list = selGroup && picked.length < 2 ? brief.features.filter((f) => selGroup.members.includes(f.id)) : pickedFeatures;
    if (!list.length) return;
    const fi = faceInfo(brief, list[0].face); const delta = { [fi.u]: du, [fi.v]: dv };
    const fine = Math.min(step, 0.1);
    const moves = (list.length > 1 ? moveGroup(brief, list, delta, fine) : moveOnFace(brief, list[0], delta, fine)).filter((c) => { const [id, k] = c.key.split('.'); return list.find((f) => f.id === id)[k] !== c.value; });
    if (!moves.length) return;
    let b = brief, reg = register;
    for (const c of moves) ({ brief: b, register: reg } = setValue(b, reg, c.key, c.value, '', SCREEN));
    const now = Date.now(); if (now - nudge.current.at > 800) remember(); else future.current = [];
    nudge.current.at = now;
    setBrief(b); setRegister(reg); changed();
    clearTimeout(nudge.current.timer);
    nudge.current.run = () => record('screen', b, reg, messages);
    nudge.current.timer = setTimeout(() => flushRef.current(), 800);
  };
  const onKey = (e) => {
    if (e.target.closest?.('input, textarea, select') || e.nativeEvent.isComposing || busy) return;
    const ctrl = e.ctrlKey || e.metaKey; const k = e.key.toLowerCase();
    const arrow = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, 1], arrowdown: [0, -1] }[k];
    let done = true;
    if (ctrl && k === 'z') (e.shiftKey ? redo : undo)();
    else if (ctrl && k === 'y') redo();
    else if (ctrl && k === 'd' && picked.length) doDuplicate();
    else if ((k === 'delete' || k === 'backspace') && picked.length) doRemove();
    else if (arrow && picked.length && !ctrl) doNudge(arrow[0] * step * (e.shiftKey ? 10 : 1), arrow[1] * step * (e.shiftKey ? 10 : 1));
    else if (k === 'escape') { if (placing) setPlacing(''); else if (selected) clearPick(); else if (full) setFull(false); else done = false; }
    else done = false;
    if (done) { e.preventDefault(); e.stopPropagation(); }
  };
  const doGroup = () => {
    const nb = groupFeatures(brief, picked, groupName.trim());
    const g = groupOf(nb, picked[0]);
    applyPart(nb, register, `묶음 만들기: ${g?.name || ''} (${pickedFeatures.map((f) => f.name).join(', ')})`);
    setGroupName('');
    const last = picked[picked.length - 1];
    setSelected(last); setPicked([last]); // 묶음 정보(이름 바꾸기·풀기)가 보이게
  };
  const doMerge = () => {
    const out = mergeFeatures(brief, register, picked);
    if (!out.ok) { toast({ title: '합칠 수 없습니다', description: out.error, variant: 'destructive' }); return; }
    applyPart(out.brief, out.register, `부품 합치기: ${pickedFeatures.map((f) => f.name).join(' + ')}`);
    setSelected(picked[0]); setPicked([picked[0]]);
  };
  const doSplit = (along) => {
    const out = splitFeature(brief, register, selFeature.id, along);
    if (!out.ok) { toast({ title: '나눌 수 없습니다', description: out.error, variant: 'destructive' }); return; }
    applyPart(out.brief, out.register, `부품 나누기: ${selFeature.name} → 둘`);
    setPicked([selFeature.id]);
  };
  const doUngroup = () => applyPart(ungroup(brief, selGroup.id), register, `묶음 풀기: ${selGroup.name}`);
  const doRenameGroup = (v) => applyPart(renameGroup(brief, selGroup.id, v), register, `묶음 이름: ${selGroup.name} → ${v}`);
  const onDrag = (_id, changes) => setDraft(applyChanges(brief, changes));
  const onDrop = (_id, changes) => { setDraft(null); editOnScreen(changes); };
  // 도면 이름은 입력 중엔 기록하지 않고 칸을 벗어날 때 한 번 (몸통·투상법은 바로)
  const setBriefField = (k, v) => {
    const nb = { ...brief, [k]: v, ...(k === 'shape' && v === 'cylinder' ? { depth: brief.width, corner_r: 0 } : {}) };
    if (k !== 'title') commit(nb, register, 'setting');
    else { setBrief(nb); changed(); }
  };

  const save = async () => {
    setBusy('save');
    try {
      record('setting', brief, register, messages); // 아직 안 남긴 이름 변경 등
      await queue.current;
      if (!workRef.current) { workRef.current = newWorkId(); }
      const res = await call({ action: 'save', brief, register, messages, title: brief.title, based_on_id: base?.id || null, change_note: changeNote, project_id: projectId || null, card_id: cardId || null, work_id: workRef.current });
      if (res.log) setLogs((l) => [...l, res.log]);
      lastLogged.current = brief;
      loadWorks();
      toast({ title: `${rev(res.drawing.rev)} 저장했습니다`, description: res.warnings?.length ? res.warnings.join(' ') : res.drawing.dxf_file_name });
      setBase(res.drawing); setChangeNote('');
      loadSaved();
    } catch (e) { setErrors(detail(e).length ? detail(e) : [errorText(e)]); toast({ title: '저장하지 못했습니다', description: errorText(e), variant: 'destructive' }); }
    finally { setBusy(''); }
  };

  const download = async (d) => {
    try {
      const { url } = await call({ action: 'open', id: d.id });
      const blob = await (await fetch(url)).blob();
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = d.dxf_file_name || 'drawing.dxf'; a.click(); URL.revokeObjectURL(a.href);
    } catch (e) { toast({ title: '파일을 열지 못했습니다', description: errorText(e), variant: 'destructive' }); }
  };
  const showState = (b, reg, msgs) => {
    past.current = []; future.current = []; setPlacing(''); setHidden([]); if (!b) setFull(false);
    setBrief(b ? cleanBrief(b) : null); setRegister(reg || []); setMessages(msgs || []); // 예전 기록에는 없는 세부 값을 기본값으로 채운다
    setQuestion(''); setUnsupported(''); setErrors([]); setDraft(null); setSelected(''); setPicked([]);
  };
  const fetchLogs = (wid) => base44.entities.CadWorkLog.filter({ work_id: wid }, 'seq', 500).catch(() => []);
  const revise = async (d) => {
    flush();
    await queue.current;
    // 저장한 번호를 불러오면 그 번호를 만든 작업 기록에 이어서 쌓는다 (없으면 새 작업)
    const prior = d.work_id ? await fetchLogs(d.work_id) : [];
    workRef.current = d.work_id || newWorkId();
    setLogs(prior); lastLogged.current = null;
    setBase(d); showState(d.brief, d.register, d.messages); setChangeNote('');
    setProjectId(d.project_id || ''); setCardId(d.card_id || '');
    record('start', d.brief, d.register || [], d.messages || [], { summary: `${d.title} ${rev(d.rev)} 를 불러와 이어서 고침`, force: true });
    toast({ title: `${d.title} ${rev(d.rev)} 를 불러왔습니다`, description: '고친 뒤 저장하면 새 번호로 쌓입니다.' });
  };
  // 설계 자료실 등에서 도면 주소로 들어오면 그 도면을 연다
  useEffect(() => {
    if (!openId) return;
    base44.entities.CadDrawing.get(openId).then(revise).catch(() => toast({ title: '도면을 찾을 수 없습니다', variant: 'destructive' }));
  }, [openId]); // eslint-disable-line react-hooks/exhaustive-deps
  // 3D 설계로 넘기기: 지금 화면의 형상, 또는 저장한 번호 그대로
  const same = (d) => JSON.stringify(cleanBrief(d.brief)) === JSON.stringify(cleanBrief(brief));
  const send3D = (d = null) => {
    if (d) onSend3D({ brief: cleanBrief(d.brief), drawing: { id: d.id, title: d.title, rev: d.rev }, projectId: d.project_id || '' });
    else { flush(); onSend3D({ brief, drawing: base?.brief && same(base) ? { id: base.id, title: base.title, rev: base.rev } : { id: '', title: brief.title, rev: null }, projectId }); }
  };
  // STEP 바로 내려받기: 저장한 번호와 모양이 같을 때만 파일 이름에 번호를 붙인다
  const step3d = useStepExport();
  const stepNow = () => { flush(); step3d.run('edit', brief, base?.brief && same(base) ? base.rev : null); };
  const openWork = async (wid) => {
    flush();
    await queue.current;
    const list = await fetchLogs(wid);
    const last = list[list.length - 1];
    if (!last) { toast({ title: '기록을 찾지 못했습니다', variant: 'destructive' }); return; }
    workRef.current = wid; setLogs(list); lastLogged.current = last.brief;
    const lastSave = [...list].reverse().find((l) => l.kind === 'save' && l.drawing_id);
    setBase(lastSave ? saved.find((x) => x.id === lastSave.drawing_id) || { id: lastSave.drawing_id, title: lastSave.title, rev: lastSave.drawing_rev } : null);
    showState(last.brief, last.register, last.messages); setChangeNote('');
    toast({ title: `${last.title} 작업을 열었습니다`, description: `기록 ${list.length}줄 · 마지막: ${last.summary || ''}` });
  };
  const restore = (log) => {
    flush();
    showState(log.brief, log.register, log.messages);
    record('restore', log.brief, log.register || [], log.messages || [], { summary: `#${log.seq} 시점으로 되돌림 (그 뒤 기록은 그대로 남음)`, restored_seq: log.seq, force: true });
    toast({ title: `#${log.seq} 시점으로 되돌렸습니다`, description: '되돌린 것도 기록에 남습니다.' });
  };
  const reset = () => {
    flush();
    showState(null, [], []); setBase(null); setChangeNote(''); setProjectId(''); setCardId('');
    workRef.current = ''; lastLogged.current = null; setLogs([]); setLogState(''); loadWorks();
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,420px)_minmax(0,1fr)]">
        {/* 채팅 */}
        <section className="flex min-h-[520px] flex-col rounded-xl border bg-card">
          <div className="flex items-center gap-2 border-b px-4 py-3">
            <MessageSquare className="h-4 w-4 text-primary" />
            <p className="flex-1 text-body font-bold">1. 채팅으로 치수 정리</p>
            {(messages.length > 0 || base) && <Button variant="ghost" size="sm" onClick={reset} disabled={!!busy}><RotateCcw className="h-4 w-4" />새 도면</Button>}
          </div>
          <div className="flex-1 space-y-2 overflow-y-auto px-4 py-3" aria-live="polite">
            {!messages.length && (
              <div className="space-y-2 text-caption text-muted-foreground">
                <p>제품 크기 · 모서리 R · 버튼·포트 위치를 문장으로 적어 주세요. 모르는 치수는 AI 가 하나씩 묻고, <b>추측해서 채우지 않습니다</b>.</p>
                <p>좌표 기준: 왼쪽·앞·바닥 모서리 = 0. X 폭(왼→오) · Y 깊이(앞→뒤) · Z 높이(아래→위).</p>
                {EXAMPLES.map((ex) => <button key={ex} type="button" onClick={() => setText(ex)} className="block w-full rounded-lg border px-3 py-2 text-left text-micro hover:border-primary/50 hover:text-foreground">{ex}</button>)}
              </div>
            )}
            {messages.map((m, i) => (
              <div key={i} className={`max-w-[92%] whitespace-pre-wrap rounded-xl px-3 py-2 text-caption ${m.role === 'user' ? 'ml-auto bg-primary text-primary-foreground' : 'bg-muted'}`}>{m.text}</div>
            ))}
            {busy === 'chat' && <p className="flex items-center gap-1.5 text-caption text-muted-foreground"><Loader2 className="h-3.5 w-3.5 animate-spin" />치수표를 정리하는 중… (20~40초)</p>}
            <div ref={endRef} />
          </div>
          <div className="space-y-2 border-t p-3">
            {question && <p className="rounded-lg bg-warning/10 px-3 py-2 text-caption"><b>먼저 알려 주세요:</b> {question}</p>}
            <div className="flex gap-2">
              <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} maxLength={1500} placeholder={brief ? '답하거나 고칠 내용을 적어 주세요 (예: 모서리 R 은 6)' : '예: 폭 120 깊이 80 높이 35 스피커…'} aria-label="채팅 입력"
                onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } }} />
              <Button onClick={() => send()} disabled={!!busy || !text.trim()} className="self-end" aria-label="보내기">{busy === 'chat' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}</Button>
            </div>
          </div>
        </section>

        {/* 치수표 */}
        <section className="space-y-3 rounded-xl border bg-card p-4">
          <div className="flex flex-wrap items-center gap-2">
            <Ruler className="h-4 w-4 text-primary" />
            <p className="flex-1 text-body font-bold">2. 치수표 확인 {base && <span className="ml-1 text-caption font-normal text-muted-foreground">{base.title} {rev(base.rev)} 을 고치는 중 → 저장하면 새 번호</span>}</p>
          </div>
          {!brief ? <p className="text-caption text-muted-foreground">채팅을 보내면 여기에 치수표가 만들어집니다.</p> : (
            <>
              <div className="flex flex-wrap items-end gap-3 text-caption">
                <label className="space-y-1"><span className="font-medium">도면 이름</span><Input value={brief.title} onChange={(e) => setBriefField('title', e.target.value)} onBlur={() => record('setting', brief, register, messages)} maxLength={80} className="h-8 w-56" /></label>
                <label className="space-y-1"><span className="font-medium">몸통</span>
                  <select value={brief.shape} onChange={(e) => setBriefField('shape', e.target.value)} className="block h-8 rounded-md border bg-background px-2"><option value="box">사각 (모서리 R)</option><option value="cylinder">원통 (세운 형태)</option></select></label>
                <label className="space-y-1"><span className="font-medium">투상법</span>
                  <select value={brief.projection} onChange={(e) => setBriefField('projection', e.target.value)} className="block h-8 rounded-md border bg-background px-2"><option value="third">3각법 (KS · 국내)</option><option value="first">1각법 (GB · 중국 공장)</option></select></label>
              </div>
              {unsupported && <p className="flex items-start gap-1.5 rounded-lg bg-warning/10 px-3 py-2 text-caption"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />아직 못 그리는 부분: {unsupported} — 이 부분은 도면에 들어가지 않습니다.</p>}
              <div className="max-h-[360px] overflow-auto rounded-lg border">
                <table className="w-full text-caption">
                  <thead className="sticky top-0 z-10 bg-muted text-left"><tr><th className="px-2 py-1.5">항목</th><th className="px-2 py-1.5">값 (mm)</th><th className="px-2 py-1.5">구분</th><th className="px-2 py-1.5">근거 · 계산식</th></tr></thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={r.key} className={`border-t ${r.status === 'unknown' ? 'bg-destructive/5' : selKeys.includes(r.key) ? 'bg-primary/10' : ''}`}>
                        <td className="px-2 py-1"><span className="font-medium">{r.label || r.key}</span><span className="ml-1 text-micro text-muted-foreground">{r.key}</span></td>
                        <td className="px-2 py-1"><Input key={`${r.key}-${r.value}`} type="number" step="0.1" defaultValue={r.status === 'unknown' ? '' : r.value ?? ''} placeholder="입력" onBlur={(e) => { const v = e.target.value; if (v !== '' && (Number(v) !== r.value || r.status === 'unknown')) edit(r.key, v); }} className="h-7 w-24 tabular-nums" aria-label={`${r.label || r.key} 값`} /></td>
                        <td className="px-2 py-1"><span className={`rounded-full px-2 py-0.5 text-micro ${STATUS[r.status]?.[1] || ''}`}>{STATUS[r.status]?.[0] || r.status}</span></td>
                        <td className="px-2 py-1 text-muted-foreground">{[r.source, r.formula].filter(Boolean).join(' · ')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {brief.features?.length > 0 && (
                <p className="text-micro text-muted-foreground">부품: {brief.features.map((f) => `${f.name}(${f.type && f.type !== 'other' ? `${PART_TYPE_LABEL[f.type]}, ` : ''}${FACE[f.face]}, ${f.kind === 'round' ? `Ø${f.d}` : `${f.w}×${f.h}`}${f.protrude > 0 ? ` +${f.protrude}` : f.protrude < 0 ? ` 깊이 ${-f.protrude}` : ''})`).join(' · ')}</p>
              )}
              {errors.length > 0 && (
                <ul className="space-y-0.5 rounded-lg bg-destructive/5 px-3 py-2 text-caption text-destructive">
                  {errors.slice(0, 10).map((e) => <li key={e} className="flex items-start gap-1.5"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />{e}</li>)}
                </ul>
              )}
              {unknownCount > 0
                ? <p className="text-caption text-destructive">모르는 치수 {unknownCount}개를 채우면 아래에 3면도가 바로 그려집니다</p>
                : <p className="text-caption text-muted-foreground">값을 고치면 아래 3면도와 검사가 바로 다시 그려집니다.</p>}
            </>
          )}
        </section>
      </div>

      {/* 3면도 편집 · 검사 · 저장 */}
      {made && (
        <section ref={workArea} tabIndex={-1} onKeyDown={onKey} aria-label="도면 편집"
          onPointerDownCapture={(e) => { if (!e.target.closest('input, textarea, select, button')) workArea.current?.focus({ preventScroll: true }); }}
          className={`space-y-3 border bg-card p-4 outline-none ${full ? 'fixed inset-0 z-50 !m-0 overflow-auto' : 'rounded-xl'}`}>
          <div className="flex flex-wrap items-center gap-2">
            <p className="flex-1 text-body font-bold">3. 도면 · 검사 결과 <span className="ml-1 text-caption font-normal text-muted-foreground">{brief.projection === 'first' ? '1각법: 평면도는 정면도 아래, 왼쪽에서 본 측면도는 오른쪽' : '3각법: 평면도는 정면도 위, 오른쪽에서 본 측면도는 오른쪽'}</span></p>
            <div className="flex rounded-lg border p-0.5" role="tablist" aria-label="도면 보기 방식">
              <Button size="sm" variant={viewMode === 'edit' ? 'secondary' : 'ghost'} onClick={() => { setPlacing(''); setViewMode('edit'); }} role="tab" aria-selected={viewMode === 'edit'}><PenLine className="h-3.5 w-3.5" />3면도 편집</Button>
              <Button size="sm" variant={viewMode === '3d' ? 'secondary' : 'ghost'} onClick={() => setViewMode('3d')} role="tab" aria-selected={viewMode === '3d'}><Box className="h-3.5 w-3.5" />3D</Button>
              <Button size="sm" variant={viewMode === 'dxf' ? 'secondary' : 'ghost'} onClick={() => { setPlacing(''); setViewMode('dxf'); }} disabled={!made.ok} role="tab" aria-selected={viewMode === 'dxf'}><ScanEye className="h-3.5 w-3.5" />DXF 보기</Button>
            </div>
          </div>
          {viewMode !== 'dxf' && <PartToolbar placing={placing} onPick={pickPreset} step={step} onStep={setStep} canUndo={past.current.length > 0} canRedo={future.current.length > 0} onUndo={undo} onRedo={redo} full={full} onFull={() => setFull(!full)} />}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
            <div className={`min-w-0 self-start lg:sticky ${full ? 'lg:top-0' : 'lg:top-20'}`}>
              {viewMode === '3d'
                ? <View3DSafe brief={draft || brief} selected={selected} highlight={highlight} hidden={hidden} step={step} placing={placing} heightClass={full ? 'h-[calc(100vh-170px)] min-h-[420px]' : 'h-[560px]'} onSelect={select} onDrag={onDrag} onDrop={onDrop} onPlace={place} onPlaceEnd={() => setPlacing('')} onStep={made.ok ? stepNow : null} stepBusy={step3d.busy ? (step3d.busy.at === 'edit' ? step3d.busy.text : 'STEP') : ''} />
                : viewMode === 'edit' || !made.ok
                ? <EditorSafe brief={draft || brief} selected={selected} highlight={highlight} onSelect={select} onDrag={onDrag} onDrop={onDrop} />
                : <div className="min-h-[320px] rounded-lg border bg-white text-black">{drawing ? <DxfCanvas drawing={drawing} /> : <p className="p-4 text-caption">미리보기를 그리지 못했습니다. 파일은 정상일 수 있습니다.</p>}</div>}
              {viewMode === '3d' && step3d.info?.at === 'edit' && <div className="mt-2"><StepNotice info={step3d.info} at="edit" onClose={step3d.close} /></div>}
            </div>
            <div className="space-y-3 text-caption">
              <PartList brief={brief} picked={picked} selected={selected} hidden={hidden} onSelect={select} onHidden={setHidden} />
              {pickedFeatures.length >= 2 && (
                <div className="space-y-2 rounded-lg border border-primary/40 bg-primary/5 p-3">
                  <div className="flex items-center gap-2">
                    <p className="flex-1 font-semibold">여러 개 고름: {pickedFeatures.map((f) => f.name).join(', ')}</p>
                    <Button size="icon" variant="ghost" className="h-6 w-6" onClick={clearPick} aria-label="고르기 풀기"><X className="h-3.5 w-3.5" /></Button>
                  </div>
                  <div className="flex gap-2">
                    <Input value={groupName} onChange={(e) => setGroupName(e.target.value)} maxLength={60} placeholder="묶음 이름 (예: 조작 버튼)" className="h-7" aria-label="묶음 이름" />
                    <Button size="sm" variant="outline" onClick={doGroup}><GroupIcon className="h-3.5 w-3.5" />묶기</Button>
                  </div>
                  <PartActions count={pickedFeatures.length} onDuplicate={doDuplicate} onMirror={doMirror} onAlign={doAlign} onSpread={(a) => doAlign(a, true)} onRemove={doRemove} />
                  <Button size="sm" variant="outline" className="w-full" onClick={doMerge}><Combine className="h-3.5 w-3.5" />한 부품으로 합치기</Button>
                  <p className="text-micro text-muted-foreground">묶기 = 각 부품은 그대로 두고 함께 움직임 · 합치기 = 같은 면의 부품을 감싸는 네모 하나로 바꿈</p>
                </div>
              )}
              {pickedFeatures.length < 2 && selected && selKeys.length > 0 && (
                <div className="space-y-2 rounded-lg border border-primary/40 bg-primary/5 p-3">
                  <div className="flex items-center gap-2">
                    <p className="flex-1 font-semibold">고른 것: {selName}</p>
                    <Button size="icon" variant="ghost" className="h-6 w-6" onClick={clearPick} aria-label="고르기 풀기"><X className="h-3.5 w-3.5" /></Button>
                  </div>
                  {selFeature && (
                    <div className="space-y-2">
                      <div className="grid grid-cols-2 gap-2">
                        <label className="space-y-0.5"><span className="text-micro text-muted-foreground">부품 이름</span>
                          <Input key={`n-${selFeature.id}-${selFeature.name}`} defaultValue={selFeature.name} maxLength={60} className="h-7" aria-label="부품 이름"
                            onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== selFeature.name) editPart(selFeature.id, { name: v }); }}
                            onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} /></label>
                        <label className="space-y-0.5"><span className="text-micro text-muted-foreground">종류</span>
                          <select value={selFeature.type || 'other'} onChange={(e) => editPart(selFeature.id, { type: e.target.value })} className="block h-7 w-full rounded-md border bg-background px-2" aria-label="부품 종류">
                            {PART_TYPES.map((t) => <option key={t} value={t}>{PART_TYPE_LABEL[t]}</option>)}
                          </select></label>
                      </div>
                      <label className="block space-y-0.5"><span className="text-micro text-muted-foreground">기능 (하는 일)</span>
                        <Textarea key={`t-${selFeature.id}-${selFeature.note}`} defaultValue={selFeature.note || ''} rows={2} maxLength={300} placeholder="예: 충전 중 빨간불, 완료되면 초록불" className="min-h-0 text-caption" aria-label="부품 기능"
                          onBlur={(e) => { const v = e.target.value.trim(); if (v !== (selFeature.note || '')) editPart(selFeature.id, { note: v }); }} /></label>
                      {selFeature.type === 'touch' && <p className="text-micro text-muted-foreground">터치 버튼으로 바꾸면 돌출은 0(면과 같은 높이)으로 맞춥니다.</p>}
                      {selGroup && (
                        <div className="flex items-end gap-2 rounded-md border bg-background p-2">
                          <label className="flex-1 space-y-0.5"><span className="text-micro text-muted-foreground">묶음 ({selGroup.members.length}개 · 끌면 함께 움직임)</span>
                            <Input key={`g-${selGroup.id}-${selGroup.name}`} defaultValue={selGroup.name} maxLength={60} className="h-7" aria-label="묶음 이름 바꾸기"
                              onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== selGroup.name) doRenameGroup(v); }}
                              onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} /></label>
                          <Button size="sm" variant="ghost" onClick={doUngroup}><Ungroup className="h-3.5 w-3.5" />묶음 풀기</Button>
                        </div>
                      )}
                      <PartActions count={1} onDuplicate={doDuplicate} onMirror={doMirror} onAlign={doAlign} onRemove={doRemove} />
                      <LookPicker color={selFeature.color} finish={selFeature.finish} onChange={(p) => editPart(selFeature.id, p)} />
                      {selFeature.kind === 'rect' && (
                        <div className="grid grid-cols-2 gap-2">
                          <Button size="sm" variant="outline" onClick={() => doSplit('u')}><SplitSquareHorizontal className="h-3.5 w-3.5" />가로로 둘로 나누기</Button>
                          <Button size="sm" variant="outline" onClick={() => doSplit('v')}><SplitSquareVertical className="h-3.5 w-3.5" />세로로 둘로 나누기</Button>
                        </div>
                      )}
                    </div>
                  )}
                  {selected === 'body' && (
                    <>
                      <LookPicker color={brief.color} finish={brief.finish} onChange={(p) => setBriefField(...Object.entries(p)[0])} />
                      <label className="block space-y-0.5"><span className="text-micro text-muted-foreground">위·아래 테두리 모양</span>
                        <select value={brief.edge_type || 'round'} onChange={(e) => setBriefField('edge_type', e.target.value)} className="block h-7 w-full rounded-md border bg-background px-2"><option value="round">둥글림 (R)</option><option value="chamfer">모따기 (C)</option></select></label>
                    </>
                  )}
                  <div className="grid grid-cols-2 gap-2">
                    {selKeys.map((k) => {
                      const val = k.includes('.') ? brief.features.find((f) => f.id === k.split('.')[0])?.[k.split('.')[1]] : brief[k];
                      return (
                        <label key={k} className="space-y-0.5"><span className="text-micro text-muted-foreground">{keyLabel(brief, k).replace(`${selName} `, '')}</span>
                          <Input key={`${k}-${val}`} type="number" step={/\.n[uv]$/.test(k) ? 1 : 0.5} defaultValue={val ?? ''} className="h-7 tabular-nums" aria-label={`${keyLabel(brief, k)} 화면 값`}
                            onBlur={(e) => { const v = e.target.value; if (v !== '' && Number.isFinite(Number(v)) && Number(v) !== val) editOnScreen([{ key: k, value: Number(v) }]); }}
                            onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} /></label>
                      );
                    })}
                  </div>
                  <p className="text-micro text-muted-foreground">고친 값은 치수표에 ‘{SCREEN}’으로 남습니다.{selected === 'body' ? ' 위·아래 테두리, 상·하판 높이, 벽 두께는 0 = 없음.' : ' 단축키: 화살표 = 옮기기(Shift = 10배) · Ctrl+D 복제 · Delete 지우기 · Ctrl+Z 되돌리기. 같은 부품 여러 개는 가로·세로 개수로 만드세요.'}</p>
                </div>
              )}
              {!made.ok ? (
                <ul className="space-y-0.5 rounded-lg bg-destructive/5 px-3 py-2 text-destructive">
                  <li className="font-semibold">검사 보류 — 저장할 수 없습니다</li>
                  {(made.errors || []).slice(0, 10).map((e) => <li key={e} className="flex items-start gap-1.5"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />{e}</li>)}
                </ul>
              ) : (
                <>
                  <p className="flex items-center gap-1.5 font-semibold text-success-text">
                    <CheckCircle2 className="h-4 w-4" />코드 검사 통과 · 선 {made.report.counts.lines} · 원 {made.report.counts.circles} · 호 {made.report.counts.arcs}
                  </p>
                  <ul className="space-y-1">
                    {made.report.checks.map((c) => <li key={c.id} className="flex items-start gap-1.5">{c.ok ? <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success-text" /> : <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-destructive" />}<span><b>{c.label}</b> — {c.detail}</span></li>)}
                  </ul>
                  {made.report.round_trip && <p className="text-muted-foreground">DXF 다시 읽기: 쓴 {made.report.round_trip.written} = 읽은 {made.report.round_trip.read} · {made.report.round_trip.version} · 단위 mm</p>}
                </>
              )}
              <p className="flex items-start gap-1.5 text-muted-foreground"><FileText className="mt-0.5 h-3.5 w-3.5 shrink-0" />검토용 외형도입니다. 치수선·공차·재질 표기는 없고, AutoCAD 에서 연 확인과 설계 판단은 담당자가 합니다.</p>
            </div>
          </div>
          <div className="flex flex-wrap items-end gap-2 rounded-lg border p-3">
            <label className="space-y-1 text-caption"><span className="font-medium">시제품에 붙이기 (선택)</span>
              <select value={projectId} onChange={(e) => setProjectId(e.target.value)} className="block h-9 w-56 rounded-md border bg-background px-2"><option value="">붙이지 않음</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}</select></label>
            <label className="space-y-1 text-caption"><span className="font-medium">태스크카드에 붙이기 (선택)</span>
              <select value={cardId} onChange={(e) => setCardId(e.target.value)} className="block h-9 w-56 rounded-md border bg-background px-2"><option value="">붙이지 않음</option>{cards.map((c) => <option key={c.id} value={c.id}>{[c.client_name, c.title].filter(Boolean).join(' · ')}</option>)}</select></label>
            {base && <label className="space-y-1 text-caption"><span className="font-medium">바꾼 내용</span><Input value={changeNote} onChange={(e) => setChangeNote(e.target.value)} maxLength={300} className="h-9 w-64" placeholder="예: 버튼 3 을 10 mm 오른쪽으로" /></label>}
            <Button onClick={save} disabled={!!busy || !made.ok}>{busy === 'save' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}{base ? `새 번호로 저장 (${base.title} 다음 번호)` : 'R01 로 저장'}</Button>
            {onSend3D && <Button variant="outline" onClick={() => send3D()} disabled={!!busy || !made.ok}><Box className="h-4 w-4" />3D 설계로 넘기기 (STEP · 금형 점검)</Button>}
            <span className="text-micro text-muted-foreground">고객 화면에는 보이지 않습니다. 앞 번호는 지우지 않고 남깁니다. 저장할 때 서버가 한 번 더 검사합니다.</span>
          </div>
        </section>
      )}

      {/* 작업 기록 */}
      <WorkHistory logs={logs} works={works} workId={workRef.current} onRestore={restore} onOpenWork={openWork} state={logState} busy={!!busy} />

      {/* 저장한 도면 */}
      <section className="space-y-2 rounded-xl border bg-card p-4">
        <p className="text-body font-bold">저장한 3면도 <span className="ml-1 text-caption font-normal text-muted-foreground">최근 30개</span></p>
        {!saved.length ? <p className="text-caption text-muted-foreground">아직 없습니다.</p> : (
          <ul className="divide-y text-caption">
            {saved.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center gap-2 py-2">
                <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-micro">{rev(d.rev)}</span>
                <span className="min-w-0 flex-1 truncate font-medium">{d.title}</span>
                <span className="text-muted-foreground">{d.projection === 'first' ? '1각법' : '3각법'} · {d.check_report?.counts?.total ?? '-'}개 · {(d.created_date || '').slice(0, 10)} · {d.created_by_name}</span>
                {d.change_note && <span className="w-full text-micro text-muted-foreground">바꾼 내용: {d.change_note}{d.diff?.values?.length ? ` (값 ${d.diff.values.length}개 · 도형 +${d.diff.added} −${d.diff.removed})` : ''}</span>}
                <Button variant="outline" size="sm" onClick={() => download(d)}><Download className="h-3.5 w-3.5" />DXF</Button>
                <Button variant="outline" size="sm" onClick={() => step3d.run(d.id, { ...cleanBrief(d.brief), title: d.title }, d.rev)} disabled={!!step3d.busy} title="공장 전달용 CAD 파일 (3D 화면 모양 그대로, mm)">{step3d.busy?.at === d.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}{step3d.busy?.at === d.id ? step3d.busy.text : 'STEP'}</Button>
                <Button variant="outline" size="sm" onClick={() => revise(d)} disabled={!!busy}><GitBranch className="h-3.5 w-3.5" />고쳐서 새 번호</Button>
                {onSend3D && <Button variant="outline" size="sm" onClick={() => send3D(d)} disabled={!!busy}><Box className="h-3.5 w-3.5" />3D 설계로</Button>}
                <StepNotice info={step3d.info} at={d.id} onClose={step3d.close} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
