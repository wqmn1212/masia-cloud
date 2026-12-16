import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useLeaveGuard } from '@/lib/useLeaveGuard';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Loader2, Save, Workflow, Sparkles, Box, ListChecks, CircuitBoard, Bluetooth, FlaskConical, Check, Activity, Presentation } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/use-toast';
import { useAuth } from '@/lib/AuthContext';
import { protoKeys, useProtoProject, actorName, errorText } from '@/lib/prototypeApi';
import { useProtoConcepts, conceptKey } from '@/lib/conceptApi';
import { randomBase, pinUuids } from '@/lib/devkit/ble';
import { pinPlan, pinProblems } from '@/lib/devkit/features';
import ConceptStep from '@/components/prototype/develop/ConceptStep';
import CadStep from '@/components/prototype/develop/CadStep';
import MoldDesignStep from '@/components/prototype/develop/MoldDesignStep';
import StepFileView, { stepFilesOf } from '@/components/prototype/develop/StepFileView';
import RealMoldStep from '@/components/prototype/realmold/RealMoldStep';
import FeaturesStep from '@/components/prototype/develop/FeaturesStep';
import CircuitStep from '@/components/prototype/develop/CircuitStep';
import BleStep from '@/components/prototype/develop/BleStep';
import TestStep from '@/components/prototype/develop/TestStep';
import SimWorkspace from '@/components/prototype/develop/SimWorkspace';
import MeetingBar from '@/components/prototype/develop/MeetingBar';
import ProtoCardLink from '@/components/prototype/develop/ProtoCardLink';

const STEPS = [
  { key: 'concept', label: '스케치·컨셉', icon: Sparkles },
  { key: 'cad', label: '3D 도면', icon: Box },
  { key: 'features', label: '기능 정의', icon: ListChecks },
  { key: 'circuit', label: '회로 설계', icon: CircuitBoard },
  { key: 'ble', label: '블루투스·앱', icon: Bluetooth },
  { key: 'sim', label: '동작 시뮬레이션', icon: Activity },
  { key: 'test', label: '시험·양산', icon: FlaskConical },
];

const asciiName = (t) => `AEGIS-${String(t || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 10).toUpperCase() || 'PROTO'}`;
const initialDev = (project) => ({
  device_name: asciiName(project.title), mcu: 'esp32c3', supply_v: 5, features: [], cad: null,
  ...(project.dev || {}),
});

// 개발 워크벤치: 현장 스케치 → 컨셉 → 3D 도면(SolidCraft) → 기능 → 회로 → 블루투스·앱 → 시험을 한 화면에서 잇는다
export default function PrototypeDevelop() {
  const { projectId } = useParams();
  const [params, setParams] = useSearchParams();
  const { user } = useAuth();
  const qc = useQueryClient();
  const { data: project, isLoading, error } = useProtoProject(projectId);
  const { data: concepts = [] } = useProtoConcepts(projectId);
  const { data: circuits = [] } = useQuery({ queryKey: ['circuitDesigns', 'project', projectId], queryFn: () => base44.entities.CircuitDesign.filter({ project_id: projectId }, '-updated_date', 20), enabled: !!projectId });
  const [dev, setDev] = useState(null);
  const [dirty, setDirty] = useState(false);
  useLeaveGuard(dirty, { message: '아직 저장되지 않은 변경이 있습니다 (몇 초 뒤 자동 저장됩니다). 지금 떠나면 마지막 변경이 빠집니다. 떠날까요?' });
  const [saving, setSaving] = useState(false);
  const step = STEPS.some((s) => s.key === params.get('step')) ? params.get('step') : 'concept';
  const cadParam = params.get('cad');
  const hasStepFile = !!project && stepFilesOf(project).length > 0;
  const cadTab = ['solidcraft', 'mold', 'file', 'realmold'].includes(cadParam) ? cadParam : hasStepFile ? 'file' : 'mold';
  const meeting = params.get('meeting') === '1';
  const setMeeting = (on) => setParams((p) => { const n = new URLSearchParams(p); if (on) n.set('meeting', '1'); else n.delete('meeting'); return n; }, { replace: true });
  const go = (key) => setParams((p) => { const n = new URLSearchParams(p); n.set('step', key); return n; }, { replace: true });

  useEffect(() => { if (project && !dev) setDev(initialDev(project)); }, [project]);  
  const change = (patch) => { setDev((d) => ({ ...d, ...(typeof patch === 'function' ? patch(d) : patch) })); setDirty(true); };

  const concept = useMemo(() => concepts.find((c) => c.preview?.parts?.length) || null, [concepts]);
  const plan = useMemo(() => (dev ? pinPlan(dev.features || [], dev.mcu, dev.rules) : { features: [], i2c: null }), [dev]);
  const features = plan.features;
  const view = dev ? { ...dev, features } : null;

  // 저장: 버튼, 또는 고친 뒤 4초 동안 손대지 않으면 자동 저장 (관리자가 설계 자료실에서 본다)
  const devRef = useRef(dev);
  devRef.current = dev;
  const baseRef = useRef('');
  const savingRef = useRef(false);
  const [autoAt, setAutoAt] = useState(null);
  const persist = async ({ auto = false } = {}) => {
    if (savingRef.current || !view) return;
    savingRef.current = true;
    setSaving(true);
    const snap = devRef.current;
    try {
      const base = view.uuid_base || baseRef.current || (baseRef.current = randomBase());
      const next = pinUuids({ ...view, uuid_base: base, updated_at: new Date().toISOString(), updated_by_name: actorName(user) });
      await base44.entities.ProtoProject.update(project.id, { dev: next });
      // 저장하는 사이에 또 고쳤으면 화면 값은 그대로 두고 다음 자동 저장에 맡긴다
      if (devRef.current === snap) { setDev(next); setDirty(false); }
      setAutoAt(auto ? new Date() : null);
      qc.invalidateQueries({ queryKey: protoKeys.project(projectId) });
      if (!auto) toast({ title: '개발 설정을 저장했습니다' });
    } catch (e) { if (!auto) toast({ title: errorText(e), variant: 'destructive' }); }
    savingRef.current = false;
    setSaving(false);
  };
  const save = () => persist();
  useEffect(() => {
    if (!dirty || !project) return undefined;
    const t = setTimeout(() => persist({ auto: true }), 4000);
    return () => clearTimeout(t);
  }, [dirty, dev]);

  if (isLoading || (project && !dev)) return <div className="py-24 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-muted-foreground" /></div>;
  if (error || !project) return <div className="py-24 text-center text-body text-muted-foreground">시제품을 찾을 수 없습니다. <Link to="/prototypes" className="text-primary">목록으로</Link></div>;

  const done = {
    concept: !!concept,
    cad: (project.files || []).some((f) => /\.(step|stp)$/i.test(f.name || '')),
    features: (project.dev?.features || []).length > 0,
    circuit: circuits.length > 0,
    ble: !!project.dev?.uuid_base && (project.dev?.features || []).length > 0,
    sim: Array.isArray(project.dev?.rules),
    test: ['TEST', 'IMPROVE'].includes(project.stage),
  };
  const problems = pinProblems(features, view.mcu, plan.i2c, plan.hv);
  const props = { project, concept, concepts, circuits, dev: view, change, user, dirty, onSaved: () => qc.invalidateQueries({ queryKey: protoKeys.project(projectId) }) };

  return (
    <div className="touch-roomy max-w-7xl mx-auto space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Link to={`/prototypes/${project.id}`} className="inline-flex items-center gap-1 text-label text-muted-foreground hover:text-foreground"><ArrowLeft className="w-4 h-4" />{project.title}</Link>
          <div className="mt-2 flex items-center gap-2 text-primary"><Workflow className="w-5 h-5" /><span className="text-label font-semibold">개발 워크벤치</span></div>
          <h1 className="mt-1 text-2xl font-bold tracking-tight">스케치에서 동작하는 시제품까지</h1>
          <p className="mt-1 text-caption text-muted-foreground">현장 스케치 → 컨셉 → 3D 도면 → 기능 → 회로 → 블루투스·앱 → 시험을 단계마다 이어서 진행합니다.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ProtoCardLink project={project} user={user} />
          {dirty ? <span className="text-caption text-warning-text">저장하지 않은 변경 (잠시 뒤 자동 저장)</span>
            : autoAt && <span className="text-caption text-muted-foreground">자동 저장됨 {autoAt.toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })}</span>}
          {!meeting && <Button variant="outline" onClick={() => setMeeting(true)}><Presentation className="w-4 h-4" />미팅 모드</Button>}
          <Button onClick={save} disabled={!dirty || saving}>{saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}설정 저장</Button>
        </div>
      </div>

      {meeting && <MeetingBar {...props} step={step} go={go} steps={STEPS} onClose={() => setMeeting(false)} />}

      <nav className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7" aria-label="개발 단계">
        {STEPS.map((s, i) => {
          const Icon = s.icon;
          const active = s.key === step;
          return (
            <button key={s.key} type="button" onClick={() => go(s.key)} aria-current={active ? 'step' : undefined}
              className={`relative rounded-xl border px-3 py-2.5 text-left transition-colors ${active ? 'border-primary bg-primary/5' : 'bg-card hover:border-primary/40'}`}>
              <span className="flex items-center gap-1.5 text-micro text-muted-foreground">{i + 1}단계{done[s.key] && <Check className="w-3.5 h-3.5 text-success-text" />}</span>
              <span className={`mt-0.5 flex items-center gap-1.5 text-label font-semibold ${active ? 'text-primary' : ''}`}><Icon className="w-4 h-4 shrink-0" />{s.label}</span>
            </button>
          );
        })}
      </nav>

      {problems.length > 0 && ['features', 'circuit', 'ble'].includes(step) && (
        <div className="rounded-xl border border-warning/40 bg-warning/10 px-4 py-3 text-caption text-warning-text space-y-0.5">{problems.map((p) => <p key={p}>{p}</p>)}</div>
      )}

      {step === 'concept' && <ConceptStep {...props} onNext={() => go('cad')} />}
      {step === 'cad' && (
        <div className="space-y-4">
          <div className="inline-flex rounded-lg border bg-card p-0.5" role="tablist" aria-label="3D 도면 방식">
            {[...(hasStepFile ? [['file', '실제 STEP 도면'], ['realmold', '금형 설계 (실제 STEP)']] : []), ['mold', '금형용 설계 (바로 STEP)'], ['solidcraft', 'SolidCraft 연동']].map(([k, l]) => (
              <button key={k} type="button" role="tab" aria-selected={cadTab === k} onClick={() => setParams((p) => { const n = new URLSearchParams(p); n.set('cad', k); return n; }, { replace: true })}
                className={`rounded-md px-3 py-1.5 text-label font-semibold ${cadTab === k ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'}`}>{l}</button>
            ))}
          </div>
          {cadTab === 'file' ? <StepFileView project={project} /> : cadTab === 'realmold' ? <RealMoldStep {...props} /> : cadTab === 'mold' ? <MoldDesignStep {...props} /> : <CadStep {...props} />}
        </div>
      )}
      {step === 'features' && <FeaturesStep {...props} onGo={go} />}
      {step === 'circuit' && <CircuitStep {...props} />}
      {step === 'ble' && <BleStep {...props} />}
      {step === 'sim' && <SimWorkspace {...props} onConceptChanged={() => qc.invalidateQueries({ queryKey: conceptKey(projectId) })} />}
      {step === 'test' && <TestStep {...props} />}
    </div>
  );
}