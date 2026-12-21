import React from 'react';
import { DragDropContext, Droppable, Draggable } from '@hello-pangea/dnd';
import LeadBoardCard from './LeadBoardCard';

// 문의 진행 단계 칸반 — 카드를 끌어 다른 칸에 놓으면 상태가 바뀐다 (종료 건은 목록 보기에서)
export const BOARD_COLUMNS = [
  { key: 'new', label: '새로운 문의', bar: 'bg-primary' },
  { key: 'contacted', label: '상담 중', bar: 'bg-warning' },
  { key: 'quoting', label: '견적 발행', bar: 'bg-chart-4' },
  { key: 'converted', label: '최종 계약', bar: 'bg-success' },
];

export default function LeadBoard({ leads, onOpen, onMove }) {
  const onDragEnd = ({ draggableId, destination, source }) => {
    if (!destination || destination.droppableId === source.droppableId) return;
    onMove(draggableId, destination.droppableId);
  };

  return (
    <DragDropContext onDragEnd={onDragEnd}>
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        {BOARD_COLUMNS.map((col) => {
          const items = leads.filter((l) => (l.status || 'new') === col.key);
          return (
            <div key={col.key} className="rounded-xl border bg-muted/40 flex flex-col min-h-[320px]">
              <div className="px-3 pt-3 pb-2">
                <div className={`h-1 rounded-full ${col.bar}`} />
                <div className="mt-2 flex items-center justify-between">
                  <h2 className="text-label font-semibold">{col.label}</h2>
                  <span className="text-caption text-muted-foreground">{items.length}</span>
                </div>
              </div>
              <Droppable droppableId={col.key}>
                {(provided, snapshot) => (
                  <div
                    ref={provided.innerRef}
                    {...provided.droppableProps}
                    className={`flex-1 space-y-2 px-3 pb-3 rounded-b-xl transition-colors ${snapshot.isDraggingOver ? 'bg-primary/5' : ''}`}
                  >
                    {items.map((l, i) => (
                      <Draggable key={l.id} draggableId={l.id} index={i}>
                        {(p, s) => <LeadBoardCard lead={l} provided={p} dragging={s.isDragging} onClick={() => onOpen(l.id)} />}
                      </Draggable>
                    ))}
                    {provided.placeholder}
                    {items.length === 0 && !snapshot.isDraggingOver && (
                      <p className="py-8 text-center text-caption text-muted-foreground">비어 있음</p>
                    )}
                  </div>
                )}
              </Droppable>
            </div>
          );
        })}
      </div>
    </DragDropContext>
  );
}