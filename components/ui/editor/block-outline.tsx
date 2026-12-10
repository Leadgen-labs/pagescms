"use client";

import { useId, useState, type DragEvent, type ReactNode } from "react";
import { ChevronDown, ChevronRight, GripVertical, Move, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

export type OutlineSide = "before" | "after" | "inside";
export type OutlineItem = { id: string; label: string; detail?: string; icon: ReactNode; isContainer?: boolean;
  movable?: boolean; children?: OutlineItem[] };
type Labels = { title: string; close: string; move: string; cancel: string; destination: string; rejected: string; empty: string;
  placement: string; before: string; after: string };

export function BlockOutline({ items, selected, labels, disabled, onClose, onSelect, onMove, revision }: {
  items: OutlineItem[]; selected?: string; labels: Labels; disabled?: boolean;
  revision?: object;
  onClose: () => void; onSelect: (id: string) => void; onMove: (source: string, target: string, side: OutlineSide) => boolean;
}) {
  const heading = useId();
  const [closed, setClosed] = useState<Set<string>>(() => new Set());
  const [pendingMove, setPendingMove] = useState<{ id: string; revision?: object }>();
  const [pendingDrag, setPendingDrag] = useState<{ id: string; revision?: object }>();
  const keyboardMove = pendingMove?.revision === revision ? pendingMove?.id : undefined;
  const drag = pendingDrag?.revision === revision ? pendingDrag?.id : undefined;
  const setDrag = (id?: string) => setPendingDrag(id ? { id, revision } : undefined);
  const setKeyboardMove = (id?: string) => setPendingMove(id ? { id, revision } : undefined);
  const [landing, setLanding] = useState<{ id: string; side: OutlineSide }>();
  const [rejected, setRejected] = useState(false);
  const [placement, setPlacement] = useState<"before" | "after">("before");
  const chosen = (list: OutlineItem[]): OutlineItem | undefined => {
    for (const item of list) {
      if (item.id === selected) return item;
      const child: OutlineItem | undefined = item.children && chosen(item.children);
      if (child) return child;
    }
  };
  const active = chosen(items);
  const canMove = !disabled && active && active.movable !== false;
  function finish(source: string, target: string, side: OutlineSide) {
    const success = onMove(source, target, side);
    setRejected(!success);
    if (success) setKeyboardMove(undefined);
  }
  function direction(event: DragEvent<HTMLElement>, item: OutlineItem): OutlineSide {
    if (item.isContainer) return "inside";
    const rect = event.currentTarget.getBoundingClientRect();
    const y = (event.clientY - rect.top) / rect.height;
    return y < .5 ? "before" : "after";
  }
  function rows(list: OutlineItem[]) {
    return <ul className="space-y-0.5">{list.map(item => {
      const extra = Boolean(item.children?.length);
      const expanded = !closed.has(item.id);
      const movable = !disabled && item.movable !== false;
      return <li key={item.id}>
        <div className={cn("flex min-w-0 items-center rounded-md border-y-2 border-transparent",
          selected === item.id && "bg-accent text-accent-foreground",
          landing?.id === item.id && (landing.side === "before" ? "border-t-primary" : landing.side === "after" ? "border-b-primary" : "bg-accent ring-1 ring-primary"))}
          onDragOver={event => {
            if (!drag || drag === item.id || disabled) return;
            event.preventDefault();
            event.dataTransfer.dropEffect = "move";
            setLanding({ id: item.id, side: direction(event, item) });
          }}
          onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setLanding(undefined); }}
          onDrop={event => {
            if (!drag || disabled || drag === item.id) return;
            event.preventDefault();
            finish(drag, item.id, direction(event, item));
            setDrag(undefined);
            setLanding(undefined);
          }}>
          {extra ? <Button type="button" size="icon" variant="ghost" className="size-7 shrink-0" aria-label={item.label}
            aria-expanded={expanded} onClick={() => setClosed(previous => {
              const next = new Set(previous);
              if (!next.delete(item.id)) next.add(item.id);
              return next;
            })}>{expanded ? <ChevronDown /> : <ChevronRight />}</Button>
            : <span aria-hidden="true" className="w-7 shrink-0" />}
          <button type="button" className="flex min-w-0 flex-1 items-center gap-1.5 rounded px-1 py-1.5 text-left text-sm hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
            aria-current={selected === item.id ? "true" : undefined} disabled={keyboardMove === item.id}
            onClick={() => keyboardMove ? finish(keyboardMove, item.id, item.isContainer ? "inside" : placement) : onSelect(item.id)}>
            <span className="grid size-4 shrink-0 place-items-center [&_svg]:size-4" aria-hidden="true">{item.icon}</span>
            <span className="min-w-0 truncate" title={item.detail || item.label}>{item.detail || item.label}</span>
          </button>
          {movable && <span className="cursor-grab px-1.5 text-muted-foreground" aria-hidden="true" draggable
            onDragStart={event => {
              event.dataTransfer.setData("text/plain", item.id);
              event.dataTransfer.effectAllowed = "move";
              setDrag(item.id);
              setKeyboardMove(undefined);
              setRejected(false);
            }} onDragEnd={() => { setDrag(undefined); setLanding(undefined); }}>
            <GripVertical className="size-4" />
          </span>}
        </div>
        {extra && expanded && <div className="ml-3 border-l pl-1">{rows(item.children!)}</div>}
      </li>;
    })}</ul>;
  }
  return <nav aria-labelledby={heading} className="min-w-0 rounded-lg border bg-background p-2"
    onKeyDown={event => { if (event.key === "Escape" && keyboardMove) { event.stopPropagation(); setKeyboardMove(undefined); setRejected(false); } }}>
    <div className="flex items-center gap-1">
      <h2 id={heading} className="mr-auto px-1 text-sm font-semibold">{labels.title}</h2>
      {(canMove || keyboardMove) && <Button type="button" size="icon" variant="ghost" className="size-8"
        aria-label={keyboardMove ? labels.cancel : labels.move} title={keyboardMove ? labels.cancel : labels.move}
        aria-pressed={!!keyboardMove} onClick={() => {
          setKeyboardMove(keyboardMove ? undefined : active?.id);
          setRejected(false);
          setPlacement("before");
        }}><Move /></Button>}
      <Button type="button" size="icon" variant="ghost" className="size-8" aria-label={labels.close} title={labels.close}
        onClick={onClose}><X /></Button>
    </div>
    {(keyboardMove || rejected) && <p role="status" className="px-1 pb-1 text-sm text-muted-foreground">
      {rejected ? labels.rejected : labels.destination}
    </p>}
    {keyboardMove && <select value={placement} className="mb-1 h-8 max-w-full rounded-md border bg-background px-2 text-sm"
      aria-label={labels.placement} onChange={event => setPlacement(event.target.value === "after" ? "after" : "before")}>
      <option value="before">{labels.before}</option>
      <option value="after">{labels.after}</option>
    </select>}
    <div className="max-h-64 overflow-auto lg:max-h-[65vh]">
      {items.length ? rows(items) : <p className="px-1 py-2 text-sm text-muted-foreground">{labels.empty}</p>}
    </div>
  </nav>;
}
