import { aiTranslate } from '@/lib/aiAssist';

export default async function translateChangedFields(jobs) {
  if (!jobs.length) return {};
  return aiTranslate(jobs.map((job, index) => ({ key: `text${index}`, text: job.value, lang: job.target.endsWith('_cn') ? 'zh' : 'ko' })));
}