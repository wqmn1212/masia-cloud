import React from 'react';
import { format } from 'date-fns';
import { Paperclip } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { retentionOver, sourceLabel } from './leadMeta';

export default function LeadBoardCard({ lead, provided, dragging, onClick }) {
  return (
    <div
      ref={provided.innerRef}
      {...provided.draggableProps}
      {...provided.dragHandleProps}
      onClick={onClick}
      className={`rounded-lg border bg-card p-3 cursor-pointer hover:border-primary/40 transition-shadow ${dragging ? 'shadow-lg ring-1 ring-primary/30' : ''}`}
    >
      <div className="flex items-start justify-between gap-2">
        <p className="text-body font-semibold truncate">{lead.company}</p>
        <span className="shrink-0 text-micro text-muted-foreground">
          {lead.created_date ? format(new Date(lead.created_date), 'MM.dd') : ''}
        </span>
      </div>
      <p className="text-caption text-muted-foreground truncate">{lead.contact_name} · {lead.email || lead.phone || '-'}</p>
      <div className="mt-2 flex flex-wrap gap-1">
        {lead.utm_source === 'guide' && <Badge className="border-0 bg-primary/10 text-primary hover:bg-primary/10 text-micro">가이드: {lead.utm_campaign}</Badge>}
        {['step_viewer', 'quote_check', 'service_page', 'home_short'].includes(lead.source) && <Badge className="border-0 bg-primary/10 text-primary hover:bg-primary/10 text-micro">{sourceLabel(lead)}</Badge>}
        {retentionOver(lead) && <Badge className="border-0 bg-warning/15 text-warning-text hover:bg-warning/15 text-micro">보관 기간 지남</Badge>}
        {(lead.categories || []).slice(0, 2).map((c) => <Badge key={c} variant="outline" className="text-micro">{c}</Badge>)}
        {lead.attachments?.length > 0 && (
          <span className="inline-flex items-center gap-1 text-micro text-muted-foreground"><Paperclip className="w-3 h-3" />{lead.attachments.length}</span>
        )}
      </div>
    </div>
  );
}