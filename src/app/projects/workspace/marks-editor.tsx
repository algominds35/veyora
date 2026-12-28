"use client";

import { Trash2, X } from "lucide-react";
import { createContext, useContext, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { centreOf } from "@/engine/geometry";
import type { Point } from "@/engine/schema";
import type { MarkInput } from "@/generation/corrections";
import type { MarkKind, PropertyModel, RoomKind } from "@/generation/model";
import { buildingsOf, type StructureBuilding } from "@/generation/structure";
import { Button, Field, inputClass } from "@/ui/controls";
import { splitIntoFloors } from "@/generation/split-floors";
import { ROOM_LABELS, type Correct } from "./editors";

type Subject = { key: string; kind: MarkKind; targetId?: string; label: string; group: string };
type Shape = { key: string; label: string; points: Point[] };
type Existing = Shape & { kind: MarkKind; targetId: string; detail?: string; roomKind?: RoomKind; suggested?: boolean };

const OUTSIDE = ["exterior", "aerial", "master_plan", "surroundings"];
const NEW_FEATURE: Subject = { key: "feature", kind: "feature", label: "A detail worth pointing out", group: "Other" };
const NEW_ROOM: Subject = { key: "room", kind: "room", label: "Another room", group: "Rooms" };

function subjectsFor(model: PropertyModel, assetId: string, buildings: StructureBuilding[]): Subject[] {
  const plan = model.plans.find((entry) => entry.assetId === assetId);
  if (plan) {
    return [
      ...plan.rooms.map((room, index) => ({
        key: `room/${index}`,
        kind: "room" as const,
        targetId: String(index),
        label: room.name,
        group: "Rooms",
      })),
      NEW_ROOM,
    ];
  }
  const image = model.images.find((entry) => entry.assetId === assetId);
  if (!OUTSIDE.includes(image?.category ?? "")) {
    return [NEW_FEATURE];
  }
  const several = buildings.length > 1;
  const subject = (kind: MarkKind, targetId: string, label: string, group: string): Subject => ({
    key: `${kind}/${targetId}`,
    kind,
    targetId,
    label,
    group,
  });
  const places = [
    ...(several ? buildings.map(({ id, name }) => subject("building", id, name, "Buildings")) : []),
    ...model.amenities.map(({ id, name }) => subject("amenity", id, name, "Amenities")),
  ];
  // A panorama is a place to look around in, so only whole places are marked in it.
  const homes = image?.projection
    ? []
    : [
        ...buildings.flatMap(({ name, floors }) =>
          floors
            .toReversed()
            .map(({ id, label }) => subject("floor", id, several ? `${name}, ${label}` : label, "Floors")),
        ),
        ...model.residences.map(({ id, name }) => subject("residence", id, name, "Residences")),
      ];
  return [...places, ...homes, NEW_FEATURE];
}

function existingMarks(model: PropertyModel, assetId: string, subjects: Subject[]): Existing[] {
  const plan = model.plans.find((entry) => entry.assetId === assetId);
  if (plan) {
    return plan.rooms.map((room, index) => ({
      key: `room/${index}`,
      kind: "room",
      targetId: String(index),
      label: room.name,
      roomKind: room.kind,
      points: room.polygon ?? [{ x: room.x, y: room.y }],
    }));
  }
  return model.marks
    .filter((mark) => mark.assetId === assetId)
    .flatMap((mark) => {
      const key = `${mark.kind}/${mark.targetId}`;
      const label = mark.kind === "feature" ? mark.label : subjects.find((entry) => entry.key === key)?.label;
      return label
        ? [{ key, kind: mark.kind, targetId: mark.targetId, label, detail: mark.detail, suggested: mark.suggested, points: mark.polygon ?? [mark.position] }]
        : [];
    });
}

const shapeInput = (points: Point[]): Pick<MarkInput, "position" | "polygon"> =>
  points.length >= 3 ? { position: centreOf(points), polygon: points } : { position: points[0]! };

const near = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y) < 1e-6;

/** The picture with everything marked on it. Corners being edited can be dragged. */
function Canvas({
  src,
  marked,
  drafts,
  onAdd,
  onMove,
  onSelect,
}: {
  src: string;
  marked: Shape[];
  drafts: Shape[];
  onAdd: (point: Point) => void;
  onMove: (from: Point, to: Point) => void;
  onSelect: (key: string) => void;
}) {
  const frame = useRef<HTMLDivElement>(null);
  const dragged = useRef<Point | null>(null);

  const pointAt = (event: { clientX: number; clientY: number }): Point => {
    const box = frame.current!.getBoundingClientRect();
    const share = (value: number) => Math.min(1, Math.max(0, value));
    return { x: share((event.clientX - box.left) / box.width), y: share((event.clientY - box.top) / box.height) };
  };
  const corners = drafts
    .flatMap((draft) => draft.points)
    .filter((point, index, all) => all.findIndex((other) => near(other, point)) === index);
  const toPath = (points: Point[]) => points.map((point) => `${point.x * 1000},${point.y * 1000}`).join(" ");

  function startDrag(event: ReactPointerEvent, point: Point) {
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragged.current = point;
  }

  return (
    <div
      ref={frame}
      data-testid="marks-picture"
      onClick={(event) => onAdd(pointAt(event))}
      className="relative m-auto cursor-crosshair touch-manipulation select-none"
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt="" draggable={false} className="block max-h-[calc(100dvh-14rem)] max-w-full lg:max-h-[calc(100dvh-8rem)]" />
      <svg viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden className="absolute inset-0 size-full">
        {[...marked.map((shape) => ({ ...shape, draft: false })), ...drafts.map((shape) => ({ ...shape, draft: true }))]
          .filter((shape) => shape.points.length > 1)
          .map((shape) => (
            <polygon
              key={`${shape.key}-${shape.draft}`}
              points={toPath(shape.points)}
              vectorEffect="non-scaling-stroke"
              className={shape.draft ? "fill-white/30 stroke-white stroke-2" : "fill-accent/25 stroke-white/70"}
            />
          ))}
      </svg>
      {marked.map((shape) => {
        const { x, y } = shape.points.length >= 3 ? centreOf(shape.points) : shape.points[0]!;
        return (
          <button
            key={shape.key}
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              onSelect(shape.key);
            }}
            className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full bg-ink/75 px-2 py-0.5 text-xs whitespace-nowrap text-paper"
            style={{ left: `${x * 100}%`, top: `${y * 100}%` }}
          >
            {shape.label}
          </button>
        );
      })}
      {corners.map((point, index) => (
        <span
          key={index}
          data-corner={index}
          onClick={(event) => event.stopPropagation()}
          onPointerDown={(event) => startDrag(event, point)}
          onPointerMove={(event) => {
            if (!dragged.current) return;
            const next = pointAt(event);
            onMove(dragged.current, next);
            dragged.current = next;
          }}
          onPointerUp={() => (dragged.current = null)}
          onPointerCancel={() => (dragged.current = null)}
          className="absolute flex size-8 -translate-x-1/2 -translate-y-1/2 cursor-grab touch-none items-center justify-center"
          style={{ left: `${point.x * 100}%`, top: `${point.y * 100}%` }}
        >
          <span className="size-3 rounded-full border-2 border-accent bg-white shadow" />
        </span>
      ))}
    </div>
  );
}

function MarksDialog({
  model,
  assetId,
  correct,
  onClose,
}: {
  model: PropertyModel;
  assetId: string;
  correct: Correct;
  onClose: () => void;
}) {
  const buildings = buildingsOf(model, model.facts.name?.value ?? "The building");
  const subjects = subjectsFor(model, assetId, buildings);
  const marked = existingMarks(model, assetId, subjects);
  const isPlan = model.plans.some((entry) => entry.assetId === assetId);
  const isMarked = (key: string) => marked.some((entry) => entry.key === key);
  const divisible = subjects.some((entry) => entry.kind === "floor")
    ? buildings.filter(({ floors }) => floors.length > 1 && !floors.every((floor) => isMarked(`floor/${floor.id}`)))
    : [];

  const [chosen, setChosen] = useState<string | null>(null);
  const [points, setPoints] = useState<Point[]>([]);
  const [label, setLabel] = useState("");
  const [detail, setDetail] = useState("");
  const [roomKind, setRoomKind] = useState<RoomKind>("living");
  const [dividing, setDividing] = useState<string | null>(null);
  const [floors, setFloors] = useState<Shape[]>([]);
  const [saving, setSaving] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);

  useEffect(() => {
    close.current = onClose;
  }, [onClose]);
  useEffect(() => {
    const before = document.activeElement;
    panel.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") close.current();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      if (before instanceof HTMLElement) before.focus();
    };
  }, []);

  const editing = marked.find((entry) => entry.key === chosen);
  const subject: Subject | undefined = subjects.find((entry) => entry.key === chosen) ?? (editing && { ...editing, group: "Other" });
  const building = buildings.find((entry) => entry.id === dividing);

  function choose(key: string | null) {
    const mark = marked.find((entry) => entry.key === key);
    setChosen(key);
    setDividing(null);
    setFloors([]);
    setPoints(mark?.points ?? []);
    setLabel(mark && (mark.kind === "feature" || mark.kind === "room") ? mark.label : "");
    setDetail(mark?.detail ?? "");
    setRoomKind(mark?.roomKind ?? "living");
  }

  function divide(id: string) {
    choose(null);
    setDividing(id);
  }

  async function save(marks: MarkInput[]) {
    setSaving(true);
    const saved = await correct({ type: "set_marks", assetId, marks });
    setSaving(false);
    if (saved) {
      choose(null);
    }
  }

  const named = subject?.kind === "feature" || subject?.kind === "room";
  const roomName = label.trim() || ROOM_LABELS.find(([kind]) => kind === roomKind)![1];
  const complete = points.length > 0 && points.length !== 2 && (subject?.kind !== "feature" || label.trim() !== "");

  function saveOne() {
    if (!subject) return;
    void save([
      {
        kind: subject.kind,
        targetId: subject.targetId,
        label: subject.kind === "room" ? roomName : named ? label.trim() : undefined,
        detail: detail.trim() || undefined,
        roomKind: subject.kind === "room" ? roomKind : undefined,
        ...shapeInput(points),
      },
    ]);
  }

  const drafts: Shape[] = floors.length > 0 ? floors : points.length > 0 ? [{ key: "draft", label: "", points }] : [];
  const editingShape = subject !== undefined || (building !== undefined && floors.length === 0);
  const groups = [...new Set(subjects.map((entry) => entry.group))];

  return createPortal(
    <div
      ref={panel}
      role="dialog"
      aria-modal="true"
      aria-label={isPlan ? "Mark the rooms on this plan" : "Mark what this picture shows"}
      tabIndex={-1}
      className="fixed inset-0 z-50 flex flex-col bg-paper text-ink outline-none"
    >
      <header className="flex items-center justify-between gap-4 border-b border-line px-4 py-3 md:px-6">
        <h2 className="font-serif text-2xl">{isPlan ? "Mark the rooms on this plan" : "Mark what this picture shows"}</h2>
        <button type="button" onClick={onClose} aria-label="Close" className="-m-2 flex size-11 items-center justify-center">
          <X size={20} />
        </button>
      </header>
      <div className="flex min-h-0 flex-1 flex-col lg:grid lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex shrink-0 overflow-auto bg-stone/50 p-3 lg:min-h-0 lg:p-6">
          <Canvas
            src={`/api/assets/${assetId}`}
            marked={marked.filter((entry) => entry.key !== chosen)}
            drafts={drafts}
            onAdd={(point) => {
              if (editingShape) setPoints([...points, point]);
            }}
            onMove={(from, to) => {
              const move = (list: Point[]) => list.map((point) => (near(point, from) ? to : point));
              setPoints(move);
              setFloors((current) => current.map((floor) => ({ ...floor, points: move(floor.points) })));
            }}
            onSelect={choose}
          />
        </div>
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto border-line p-4 md:p-6 lg:border-l">
          {building ? (
            <section className="space-y-3">
              <h3 className="text-sm font-medium">Divide {building.name} into floors</h3>
              {floors.length === 0 ? (
                <p className="text-sm leading-6 text-muted">
                  Click along the top edge of the homes from left to right, then along the ground from right to left. Add a
                  corner wherever the front turns, above and below.
                </p>
              ) : (
                <p className="text-sm leading-6 text-muted">
                  Check each line against your picture and drag the corners where a floor is taller or lower.
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                {floors.length === 0 ? (
                  <Button
                    size="small"
                    disabled={points.length < 4 || points.length % 2 === 1}
                    onClick={() => {
                      const levels = building.floors.toReversed();
                      const shapes = splitIntoFloors(points, levels.length);
                      setFloors(levels.map((floor, index) => ({ key: floor.id, label: floor.label, points: shapes[index]! })));
                    }}
                  >
                    Divide into {building.floors.length} floors
                  </Button>
                ) : (
                  <Button
                    size="small"
                    disabled={saving}
                    onClick={() =>
                      void save(floors.map((floor) => ({ kind: "floor", targetId: floor.key, ...shapeInput(floor.points) })))
                    }
                  >
                    Save floors
                  </Button>
                )}
                {floors.length > 0 ? (
                  <Button variant="secondary" size="small" onClick={() => setFloors([])}>
                    Change the outline
                  </Button>
                ) : (
                  <Button variant="secondary" size="small" disabled={points.length === 0} onClick={() => setPoints(points.slice(0, -1))}>
                    Undo
                  </Button>
                )}
                <Button variant="quiet" size="small" onClick={() => choose(null)}>
                  Cancel
                </Button>
              </div>
            </section>
          ) : (
            <section className="space-y-3">
              {divisible.map((entry) => (
                <Button key={entry.id} size="small" variant={chosen ? "secondary" : "primary"} onClick={() => divide(entry.id)}>
                  {buildings.length > 1 ? `Divide ${entry.name} into floors` : "Divide the building into floors"}
                </Button>
              ))}
              <Field label="What to mark">
                <select value={chosen ?? ""} onChange={(event) => choose(event.target.value || null)} className={inputClass}>
                  <option value="">Choose</option>
                  {groups.map((group) => (
                    <optgroup key={group} label={group}>
                      {subjects
                        .filter((entry) => entry.group === group)
                        .map((entry) => (
                          <option key={entry.key} value={entry.key}>
                            {entry.label}
                          </option>
                        ))}
                    </optgroup>
                  ))}
                  {editing && !subjects.some((entry) => entry.key === editing.key) ? (
                    <option value={editing.key}>{editing.label}</option>
                  ) : null}
                </select>
              </Field>
              {subject ? (
                <>
                  {subject.kind === "room" ? (
                    <Field label="Kind of room">
                      <select value={roomKind} onChange={(event) => setRoomKind(event.target.value as RoomKind)} className={inputClass}>
                        {ROOM_LABELS.map(([kind, text]) => (
                          <option key={kind} value={kind}>
                            {text}
                          </option>
                        ))}
                      </select>
                    </Field>
                  ) : null}
                  {named ? (
                    <Field label="Name">
                      <input
                        value={label}
                        maxLength={60}
                        placeholder={subject.kind === "room" ? roomName : "Oak flooring"}
                        onChange={(event) => setLabel(event.target.value)}
                        className={inputClass}
                      />
                    </Field>
                  ) : null}
                  {subject.kind === "feature" ? (
                    <Field label="Description, if you want one">
                      <textarea
                        value={detail}
                        maxLength={240}
                        rows={3}
                        onChange={(event) => setDetail(event.target.value)}
                        className={inputClass}
                      />
                    </Field>
                  ) : null}
                  <p className="text-sm leading-6 text-muted">
                    Click once on the picture to place a marker, or click each corner to outline the area.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <Button size="small" disabled={!complete || saving} onClick={saveOne}>
                      Save
                    </Button>
                    <Button variant="secondary" size="small" disabled={points.length === 0} onClick={() => setPoints(points.slice(0, -1))}>
                      Undo
                    </Button>
                    <Button variant="secondary" size="small" disabled={points.length === 0} onClick={() => setPoints([])}>
                      Start over
                    </Button>
                    <Button variant="quiet" size="small" onClick={() => choose(null)}>
                      Cancel
                    </Button>
                  </div>
                </>
              ) : null}
            </section>
          )}
          {!chosen && !dividing && marked.some((entry) => entry.suggested) ? (
            <section className="space-y-3 border-y border-line py-4">
              <p className="text-sm leading-6">
                Image analysis suggested the places below. Correct or remove any that are wrong, then approve the rest.
              </p>
              <Button size="small" onClick={() => void correct({ type: "confirm_marks", assetId })}>
                Approve these places
              </Button>
            </section>
          ) : null}
          {marked.length > 0 ? (
            <section>
              <h3 className="text-[13px] text-muted">On this {isPlan ? "plan" : "picture"}</h3>
              <ul className="mt-1 divide-y divide-line border-y border-line">
                {marked.map((entry) => (
                  <li key={entry.key} className="flex items-center gap-2 text-sm">
                    <button type="button" onClick={() => choose(entry.key)} className="flex-1 py-2 text-left hover:text-accent">
                      {entry.label}
                      {entry.suggested ? <span className="ml-2 text-muted">Suggested</span> : null}
                    </button>
                    <button
                      type="button"
                      aria-label={`Remove ${entry.label}`}
                      onClick={() => {
                        choose(null);
                        void correct({ type: "remove_mark", assetId, kind: entry.kind, targetId: entry.targetId });
                      }}
                      className="p-2 text-muted hover:text-danger"
                    >
                      <Trash2 size={15} />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      </div>
    </div>,
    document.body,
  );
}

const OpenMarks = createContext<(assetId: string) => void>(() => {});

/**
 * Holds the editor above everything that can open it. A checklist item disappears once its first
 * place is marked, and the editor has to stay open for the rest.
 */
export function MarksProvider({ model, correct, children }: { model: PropertyModel; correct: Correct; children: ReactNode }) {
  const [assetId, setAssetId] = useState<string | null>(null);
  return (
    <OpenMarks value={setAssetId}>
      {children}
      {assetId ? <MarksDialog model={model} assetId={assetId} correct={correct} onClose={() => setAssetId(null)} /> : null}
    </OpenMarks>
  );
}

/** Opens the picture so the customer can point out what buyers should be able to select on it. */
export function MarksButton({
  assetId,
  variant = "secondary",
  children,
}: {
  assetId: string;
  variant?: "primary" | "secondary";
  children: ReactNode;
}) {
  const open = useContext(OpenMarks);
  return (
    <Button variant={variant} size="small" onClick={() => open(assetId)}>
      {children}
    </Button>
  );
}
