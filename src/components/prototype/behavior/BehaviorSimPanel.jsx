import React, { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Loader2, Wand2, ListChecks, Gamepad2 } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { Textarea } from '@/components/ui/textarea';
import { Card } from '@/components/prototype/develop/DevBits';
import { protoKeys } from '@/lib/prototypeApi';
import { useBehaviorSims, behaviorKey } from '@/lib/behavior/behaviorApi';
import BehaviorAnalyzeForm from '@/components/prototype/behavior/BehaviorAnalyzeForm';
import BehaviorAnalysis from '@/components/prototype/behavior/BehaviorAnalysis';
import BehaviorRunner from '@/components/prototype/behavior/BehaviorRunner';

// 제품 맞춤 작동 시뮬레이터: 제품마다 동작 설명·자료를 AI 가 분석 → 필요한 기능 목록 + 그 제품만의 시뮬레이터(버전별)
export default function BehaviorSimPanel({ project, user }) {
  const qc = useQueryClient();
  const { data: sims = [], isLoading } = useBehaviorSims(project.id);
  const [selId, setSelId] = useState(null);
  const sim = sims.find((s) => s.id === selId) || sims[0] || null;
  const [notes, setNotes] = useState('');
  useEffect(() => { setNotes(sim?.review_notes || ''); }, [sim?.id]);

  const onDone = (s) => { qc.setQueryData(behaviorKey(project.id), (old = []) => [s, ...old.filter((x) => x.id !== s.id)]); setSelId(s.id); };
  const saveNotes = async () => {
    if (!sim || notes === (sim.review_notes || '')) return;
    const saved = await base44.entities.ProtoBehaviorSim.update(sim.id, { review_notes: notes });
    qc.setQueryData(behaviorKey(project.id), (old = []) => old.map((x) => (x.id === saved.id ? saved : x)));
  };

  if (isLoading) return <div className="py-16 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-muted-foreground" /></div>;
  const versionPicker = sims.length > 1 && (
    <select value={sim?.id} onChange={(e) => setSelId(e.target.value)} className="h-8 rounded-md border bg-card px-2 text-label">
      {sims.map((s) => <option key={s.id} value={s.id}>v{s.version_no} · {s.created_by_name || ''}</option>)}
    </select>
  );

  return (
    <div className="space-y-4">
      <Card title={sim ? '동작 바꾸기' : '이 제품의 작동 방식 분석'} icon={Wand2} tag="AI 분석"
        actions={versionPicker}>
        <p className="text-caption text-muted-foreground">제품마다 작동 방식이 다르므로, 설명과 자료를 읽고 이 제품에 필요한 기능을 뽑아 전용 시뮬레이터를 만듭니다. 분석에는 고성능 AI 를 써서 통합 크레딧이 더 듭니다.</p>
        <BehaviorAnalyzeForm project={project} user={user} base={sim} onDone={onDone} onFilesChanged={() => qc.invalidateQueries({ queryKey: protoKeys.project(project.id) })} />
      </Card>
      {sim && (
        <>
          <Card title={`${sim.title || project.title} 작동 시뮬레이터`} icon={Gamepad2} tag={`v${sim.version_no}`}>
            <BehaviorRunner key={sim.id} spec={sim.spec} />
          </Card>
          <Card title="기능 분석·검토" icon={ListChecks}>
            <BehaviorAnalysis spec={sim.spec} />
            <div className="space-y-1.5">
              <p className="text-label font-semibold">검토 메모</p>
              <Textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} onBlur={saveNotes} placeholder="시뮬레이션하며 발견한 점을 적어 두세요 (자동 저장)" />
            </div>
          </Card>
        </>
      )}
    </div>
  );
}