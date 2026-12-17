"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { PointerEvent } from "react";
import { useUi } from "@/components/use-ui";
import { flatten, rectBetween } from "./capture";

type Point = [number, number];
type Stroke = { tool: "pen" | "redact"; points: Point[] };

export function ImageEditor({ source, onSave, onCancel }: {
  source: HTMLCanvasElement;
  onSave: (png: string) => void;
  onCancel: () => void;
}) {
  const t = useUi();
  const ref = useRef<HTMLCanvasElement>(null);
  const history = useRef<Stroke[]>([]);
  const active = useRef<{ pointerId: number; stroke: Stroke } | null>(null);
  const [tool, setTool] = useState<Stroke["tool"]>("pen");
  const [count, setCount] = useState(0);
  const [error, setError] = useState("");

  const paint = useCallback(() => {
    const pixels = ref.current?.getContext("2d", { alpha: false });
    if (!pixels) return;
    pixels.drawImage(source, 0, 0);
    const strokes = active.current ? [...history.current, active.current.stroke] : history.current;
    for (const { tool, points } of strokes) {
      const [x, y] = points[0];
      if (tool === "redact") {
        const [endX, endY] = points[points.length - 1];
        const rect = rectBetween(x, y, endX, endY);
        pixels.fillStyle = "#000";
        pixels.fillRect(rect.x, rect.y, Math.max(1, rect.width), Math.max(1, rect.height));
      } else {
        pixels.strokeStyle = "#e52849";
        pixels.lineCap = "round";
        pixels.lineJoin = "round";
        pixels.lineWidth = Math.max(3, source.width / 220);
        pixels.beginPath();
        pixels.moveTo(x, y);
        for (const [px, py] of points) pixels.lineTo(px, py);
        // A touch tap can produce repeated points at the same coordinates.
        // Give those marks a short segment so the round pen cap is visible.
        if (points.every(([px, py]) => px === x && py === y)) pixels.lineTo(x + 0.01, y);
        pixels.stroke();
      }
    }
  }, [source]);

  useEffect(() => { paint(); }, [paint]);

  function point(event: PointerEvent<HTMLCanvasElement>): Point {
    const { left, top, width, height } = event.currentTarget.getBoundingClientRect();
    return [
      Math.max(0, Math.min(source.width, (event.clientX - left) * source.width / width)),
      Math.max(0, Math.min(source.height, (event.clientY - top) * source.height / height)),
    ];
  }

  function finish(event: PointerEvent<HTMLCanvasElement>, keep: boolean) {
    if (active.current?.pointerId !== event.pointerId) return;
    const { stroke } = active.current;
    active.current = null;
    if (keep) {
      stroke.points.push(point(event));
      history.current.push(stroke);
      setCount(history.current.length);
    }
    paint();
  }

  return (
    <section aria-label={t("Screenshot editor")}>
      <p>{t("Mark up the screenshot or cover sensitive areas with opaque redaction.")}</p>
      <div className="webs-report-actions">
        <button aria-pressed={tool === "pen"} onClick={() => setTool("pen")}>{t("Freehand")}</button>
        <button aria-pressed={tool === "redact"} onClick={() => setTool("redact")}>{t("Redact")}</button>
        <button disabled={!count} onClick={() => {
          history.current.pop();
          setCount(history.current.length);
          paint();
        }}>{t("Undo")}</button>
      </div>
      <canvas
        ref={ref} aria-label={t("Annotate screenshot")}
        width={source.width} height={source.height}
        onPointerDown={event => {
          if (event.button !== 0 || active.current) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          active.current = { pointerId: event.pointerId, stroke: { tool, points: [point(event)] } };
          paint();
        }}
        onPointerMove={event => {
          if (active.current?.pointerId !== event.pointerId) return;
          const points = active.current.stroke.points;
          if (points.length >= 4000) points[points.length - 1] = point(event);
          else if (tool === "redact") points[1] = point(event);
          else points.push(point(event));
          paint();
        }}
        onPointerUp={event => finish(event, true)}
        onPointerCancel={event => finish(event, false)}
        onLostPointerCapture={event => finish(event, false)}
      />
      {error && <p role="alert">{t(error)}</p>}
      <div className="webs-report-actions">
        <button onClick={onCancel}>{t("Discard changes")}</button>
        <button className="webs-report-primary" onClick={() => {
          if (!ref.current || active.current) return;
          try { onSave(flatten(ref.current)); }
          catch { setError("Couldn’t flatten the screenshot. Try a smaller image."); }
        }}>{t("Use flattened screenshot")}</button>
      </div>
    </section>
  );
}
