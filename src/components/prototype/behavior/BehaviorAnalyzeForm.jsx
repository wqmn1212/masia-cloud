import React, { useRef, useState } from 'react';
import { Loader2, Sparkles, Paperclip } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { toast } from '@/components/ui/use-toast';
import { uploadProtoFile, addProtoFiles, errorText } from '@/lib/prototypeApi';
import { analyzeBehavior } from '@/lib/behavior/behaviorApi';

const SOURCE = /\.(png|jpe?g|webp|pdf|html?|txt|md|csv|json)$/i;

// 동작 설명·자료(기획서, 버튼 조작 설명, 참고 시뮬레이터 HTML 등)를 주면 AI 가 기능을 분석해 시뮬레이터를 만든다.
// base 가 있으면 그 버전을 고쳐 새 버전을 만든다.
export default function BehaviorAnalyzeForm({ project, user, base, onDone, onFilesChanged }) {
  const [brief, setBrief] = useState('');
  const [picked, setPicked] = useState([]);
  const [busy, setBusy] = useState('');
  const inputRef = useRef(null);
  const files = (project.files || []).filter((f) => SOURCE.test(f.name || ''));
  const toggle = (id) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id].slice(-6)));

  const upload = async (list) => {
    const ok = [...list].filter((f) => SOURCE.test(f.name) && f.size <= 20 * 1024 * 1024).slice(0, 5);
    if (!ok.length) return toast({ title: '이미지·PDF·HTML·글 파일(20MB 이하)만 올릴 수 있습니다', variant: 'destructive' });
    setBusy('upload');
    try {
      const added = await Promise.all(ok.map((f) => uploadProtoFile(f, user, { category: 'REFERENCE', note: '작동 시뮬레이터 자료' })));
      await addProtoFiles(project.id, added);
      setPicked((p) => [...p, ...added.map((f) => f.id)].slice(-6));
      onFilesChanged?.();
    } catch (e) { toast({ title: errorText(e), variant: 'destructive' }); }
    setBusy('');
  };

  const run = async () => {
    setBusy('ai');
    try {
      const sim = await analyzeBehavior({ projectId: project.id, brief, fileIds: picked, basedOnId: base?.id }, () => toast({ title: '분석이 길어지고 있습니다. 끝나면 자동으로 표시됩니다.' }));
      setBrief(''); setPicked([]);
      onDone(sim);
      toast({ title: `작동 시뮬레이터 v${sim.version_no}을 만들었습니다` });
    } catch (e) { toast({ title: errorText(e), variant: 'destructive' }); }
    setBusy('');
  };

  return (
    <div className="space-y-3">
      <Textarea value={brief} onChange={(e) => setBrief(e.target.value)} rows={5} disabled={!!busy}
        placeholder={base ? '바꿀 동작을 적으세요. 예: 전원은 한 번만 눌러도 꺼지게, 정전 뒤에는 꺼진 상태로 복구' : '이 제품의 작동 방식을 적으세요. 예: 윗면 터치 버튼 5개(전원·수면·조절 모드·+·−), 전원 두 번 누르면 꺼짐, 수면 모드에서 23시부터 30분 동안 서서히 어두워짐, 바닥 버튼 10초 누르면 블루투스 초기화…'} />
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-label font-semibold">참고 자료</p>
          <span className="text-caption text-muted-foreground">기획서·조작 설명·사진·참고 시뮬레이터 HTML (최대 6개)</span>
          <Button size="sm" variant="outline" className="ml-auto" disabled={!!busy} onClick={() => inputRef.current?.click()}>
            {busy === 'upload' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Paperclip className="w-4 h-4" />}자료 올리기
          </Button>
          <input ref={inputRef} type="file" multiple hidden accept=".png,.jpg,.jpeg,.webp,.pdf,.html,.htm,.txt,.md,.csv,.json" onChange={(e) => { upload(e.target.files); e.target.value = ''; }} />
        </div>
        {files.length ? (
          <div className="flex flex-wrap gap-1.5">
            {files.map((f) => (
              <button key={f.id} type="button" onClick={() => toggle(f.id)} disabled={!!busy}
                className={`rounded-full border px-2.5 py-1 text-caption ${picked.includes(f.id) ? 'border-primary bg-primary/10 text-primary' : 'text-muted-foreground hover:border-primary/40'}`}>{f.name}</button>
            ))}
          </div>
        ) : <p className="text-caption text-muted-foreground">올린 자료가 없습니다. 설명만으로도 만들 수 있습니다.</p>}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={run} disabled={!!busy || (!brief.trim() && !picked.length)}>
          {busy === 'ai' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}{base ? '고쳐서 새 버전 만들기' : '기능 분석하고 시뮬레이터 만들기'}
        </Button>
        {busy === 'ai' && <span className="text-caption text-muted-foreground">AI 가 기능을 분석하고 있습니다 (1~3분)</span>}
      </div>
    </div>
  );
}