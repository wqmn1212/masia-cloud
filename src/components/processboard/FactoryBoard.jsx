import React, { useState } from 'react';
import { DragDropContext } from '@hello-pangea/dnd';
import { Factory } from 'lucide-react';
import ProcessStageColumn from '@/components/processboard/ProcessStageColumn';
import { processStageKey } from '@/lib/processBoard';

export default function FactoryBoard({ board, onOpen, onMove, saving }) {
  const [active, setActive] = useState(null);
  const byId = (id) => board.columns.flatMap((col) => col.items).find((item) => item.card.id === id);
  const onDragEnd = ({ draggableId, source, destination }) => {
    setActive(null);
    if (!destination || source.droppableId === destination.droppableId || saving) return;
    const item = byId(draggableId);
    const target = item?.milestones.find((m) => processStageKey(m) === destination.droppableId && m.status !== 'skipped');
    if (item?.current && target) onMove(item, target);
  };
  return (
    <section className="rounded-xl border bg-card/60">
      <header className="flex flex-wrap items-center gap-3 px-4 py-3 border-b">
        <div className="w-8 h-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
          <Factory className="w-4 h-4" />
        </div>
        <h2 className="text-title font-bold">{board.name}</h2>
        <span className="text-caption text-muted-foreground">진행 {board.count}건</span>
        {board.overdue > 0 && (
          <span className="text-micro font-semibold text-destructive bg-destructive/10 rounded-full px-2 py-0.5">기한 지남 {board.overdue}</span>
        )}
      </header>
      <DragDropContext onDragStart={({ draggableId }) => setActive(byId(draggableId))} onDragEnd={onDragEnd}>
        <div className="overflow-x-auto">
          <div className="flex gap-3 p-4 min-w-max">
            {board.columns.map((col) => (
              <ProcessStageColumn key={col.key} column={col} factoryName={board.name} onOpen={onOpen} active={active} saving={saving} />
            ))}
          </div>
        </div>
      </DragDropContext>
    </section>
  );
}