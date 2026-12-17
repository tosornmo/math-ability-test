"use client";

import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";

type Option = { id: string; label: string };

function SortItem({ option, index, length, move, disabled }: { option: Option; index: number; length: number; move: (from: number, to: number) => void; disabled: boolean }) {
  const { attributes, listeners, setNodeRef, transform, transition } = useSortable({ id: option.id, disabled });
  return <li ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className="sort-item">
    <button type="button" className="drag-handle" {...attributes} {...listeners} disabled={disabled} aria-label={`Dra ${option.label}. Bruk mellomrom og piltaster for å sortere.`}>⠿</button>
    <span className="sort-number">{index + 1}</span><span className="sort-label">{option.label}</span>
    <button type="button" className="quiet" disabled={disabled || index === 0} onClick={() => move(index, index - 1)} aria-label={`Flytt ${option.label} opp`}>↑</button>
    <button type="button" className="quiet" disabled={disabled || index === length - 1} onClick={() => move(index, index + 1)} aria-label={`Flytt ${option.label} ned`}>↓</button>
  </li>;
}

export function SortAnswer({ options, value, onChange, disabled }: { options: Option[]; value: string[]; onChange: (value: string[]) => void; disabled: boolean }) {
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const ids = value.length ? value : options.map((option) => option.id);
  const move = (from: number, to: number) => onChange(arrayMove(ids, from, to));
  function onDragEnd({ active, over }: DragEndEvent) {
    if (over && active.id !== over.id) move(ids.indexOf(String(active.id)), ids.indexOf(String(over.id)));
  }
  return <div><p className="muted small">Dra alternativene, bruk tastaturet eller pilknappene. Trykk «Bekreft rekkefølge» for å registrere den viste rekkefølgen.</p>
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        <ol className="sort-list">{ids.map((id, index) => <SortItem key={id} option={options.find((option) => option.id === id)!} index={index} length={ids.length} move={move} disabled={disabled} />)}</ol>
      </SortableContext>
    </DndContext>
    <button type="button" className="secondary" disabled={disabled} onClick={() => onChange(ids)}>Bekreft rekkefølge</button>
  </div>;
}
