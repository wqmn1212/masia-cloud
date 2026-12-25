import React, { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Loader2, Upload } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { upload } from '@/components/prototype/tooling/toolingApi';
import { errorText } from '@/lib/prototypeApi';
import { callDrawings } from '@/components/factorydrawings/factoryDrawingsApi';

// 선택한 공장에 도면 올리기 (DWG·DXF·PDF, 25MB 이하, 비공개 저장)
export default function FactoryDrawingUpload({ companyId, onUploaded }) {
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const save = useMutation({
    mutationFn: async (file) => {
      if (!/\.(dwg|dxf|pdf)$/i.test(file.name)) throw Error('DWG·DXF·PDF 파일을 선택하세요.');
      return callDrawings('add', { company_id: companyId, note, upload: await upload(file) });
    },
    onSuccess: () => { setNote(''); setError(''); onUploaded(); },
    onError: (e) => setError(errorText(e)),
  });
  return (
    <section className="rounded-xl border bg-card p-5 space-y-3">
      <h2 className="text-title font-semibold">도면 올리기</h2>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} placeholder="메모 (품번·버전 등, 선택)" className="sm:max-w-sm" />
        <label className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-md bg-primary px-4 py-2 text-body text-primary-foreground focus-within:ring-2 ring-ring">
          {save.isPending ? <Loader2 className="size-4 animate-spin" /> : <Upload className="size-4" />}
          {save.isPending ? '저장 중…' : '파일 선택'}
          <input type="file" accept=".dwg,.dxf,.pdf" className="sr-only" disabled={save.isPending}
            onChange={(e) => { const f = e.target.files[0]; e.target.value = ''; if (f) save.mutate(f); }} />
        </label>
      </div>
      <p className="text-caption text-muted-foreground">DWG·DXF·PDF, 파일당 25MB 이하. 비공개로 저장되며 권한이 있는 팀원만 열 수 있습니다.</p>
      {error && <p role="alert" className="text-label text-destructive">{error}</p>}
    </section>
  );
}