import React, { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { upload } from '@/components/prototype/tooling/toolingApi';
import { errorText } from '@/lib/prototypeApi';

export default function ToolingForm({ title, action, send, fields=[], check, file, extra={}, disabled=false }) {
  const [busy,setBusy]=useState(false), [error,setError]=useState('');
  const submit=async e=>{
    e.preventDefault(); const form=e.currentTarget, data=Object.fromEntries(new FormData(form));
    setBusy(true);setError('');
    try { const attachment=data.file?.size ? await upload(data.file) : null; await send(action,{...data,...extra,file:undefined,upload:attachment,checked:data.checked==='on',decision:e.nativeEvent.submitter?.value || undefined});form.reset(); }
    catch(e){setError(errorText(e));}finally{setBusy(false);}
  };
  return <form onSubmit={submit} className="rounded-lg border bg-muted/20 p-4 space-y-3">
    <h4 className="font-semibold">{title}</h4>
    <div className="grid gap-3 sm:grid-cols-2">{fields.map(([name,label,type,choices])=><label className={type==='memo'?'sm:col-span-2 text-label':'text-label'} key={name}>{label}
      {type==='memo'?<Textarea name={name} required maxLength={1500} />:type==='select'?<select className="block h-10 w-full rounded-md border bg-background px-2" name={name} required defaultValue=""><option value="">선택</option>{choices.map(([id,text])=><option key={id} value={id}>{text}</option>)}</select>:<Input name={name} type={type || 'text'} required maxLength={240} step={name==='amount'?'any':undefined} min={type==='number'?1:undefined} />}</label>)}
      {file && <label className="sm:col-span-2 text-label">{file}<Input type="file" name="file" required accept=".pdf,.png,.jpg,.jpeg,.webp,.xlsx,.csv,.txt,.step,.stp,.stl,.zip" /></label>}
    </div>
    {check && <label className="flex items-start gap-2 text-label"><input type="checkbox" name="checked" required className="mt-1" />{check}</label>}
    {error && <p role="alert" className="text-label text-destructive">{error}</p>}
    <div className="flex flex-wrap gap-2">{['review','approve'].includes(action) ? <><Button disabled={busy||disabled} value="pass">승인</Button><Button disabled={busy||disabled} value="revise" variant="outline">수정 요청</Button></> : <Button disabled={busy||disabled}>{busy?'저장 중…':title}</Button>}</div>
  </form>;
}