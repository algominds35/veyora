"use client";

import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { CAMERA_MS, cameraTransition, motionMs } from "../camera";
import {
  establishBox,
  fitImageBox,
  focusBox,
  keepCovered,
  pushBox,
  regionBounds,
  zoomBox,
  type FittedImageBox,
  type ImageAlign,
  type ImageFit,
  type Size,
} from "../geometry";
import type { Point } from "../schema";
import { useReducedMotion } from "../use-reduced-motion";

export const CAMERA_TRANSITION = cameraTransition(false);

/** Movement, in pixels, before a press counts as a drag and not a click. */
const DRAG_THRESHOLD = 6;

const CLOSE_UP = 1.4;
const ARRIVAL = 1.55;

export type StageFrame = { box: FittedImageBox; container: Size };

type SceneStageProps = {
  src: string;
  alt: string;
  fit?: ImageFit;
  align?: ImageAlign;
  focalPoint?: Point;
  /** Region the camera moves to, and where in the frame it should come to rest. */
  focus?: Point[];
  focusAnchor?: Point;
  /** Share of the frame the region may fill. Above 1 its far ends run past the edges. */
  focusCoverage?: number;
  /** A detail the camera leans in to. */
  closeUp?: Point;
  /** Where the buyer comes back from. The camera starts there and pulls out. */
  arriveFrom?: Point;
  /** Slow opening move on the first picture of the property. */
  establish?: boolean;
  /** Marked region the camera pushes into before the next picture. */
  push?: Point[];
  /** Lets buyers drag to look around a picture that is larger than the frame. */
  pannable?: boolean;
  /** Lets a drawing on white sit directly on the page colour. */
  blend?: boolean;
  className?: string;
  /** Called once the picture can be shown. */
  onReady?: () => void;
  onFrame?: (frame: StageFrame) => void;
  onSettled?: () => void;
  /** Drawn on the picture and moved by the camera with it. */
  overlay?: ReactNode;
  /** Drawn over the picture at a constant size. */
  children?: (frame: StageFrame, still: boolean) => ReactNode;
};

function readNaturalSize(node: HTMLImageElement | null): Size | null {
  if (!node || node.naturalWidth <= 0 || node.naturalHeight <= 0) {
    return null;
  }
  return { width: node.naturalWidth, height: node.naturalHeight };
}

export function SceneStage({
  src,
  alt,
  fit = "cover",
  align = "center",
  focalPoint,
  focus,
  focusAnchor,
  focusCoverage,
  closeUp,
  arriveFrom,
  establish = false,
  push,
  pannable = false,
  blend = false,
  className,
  onReady,
  onFrame,
  onSettled,
  overlay,
  children,
}: SceneStageProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const reduced = useReducedMotion();
  const [container, setContainer] = useState<Size>({ width: 0, height: 0 });
  const [image, setImage] = useState<Size>({ width: 0, height: 0 });
  const [pan, setPan] = useState<Point>({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const [arriving, setArriving] = useState(arriveFrom !== undefined);
  const [opening, setOpening] = useState(establish);
  const [opened, setOpened] = useState(!establish);
  const press = useRef<{ x: number; y: number; from: FittedImageBox } | null>(null);
  const ready = useRef(onReady);
  const settled = useRef(onSettled);

  useEffect(() => {
    ready.current = onReady;
  }, [onReady]);

  useEffect(() => {
    settled.current = onSettled;
  }, [onSettled]);

  useEffect(() => {
    const node = containerRef.current;
    if (!node) {
      return;
    }
    const update = () => setContainer({ width: node.clientWidth, height: node.clientHeight });
    update();
    const observer = new ResizeObserver(update);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const measured = readNaturalSize(imageRef.current);
    setImage(measured ?? { width: 0, height: 0 });
    if (measured) {
      ready.current?.();
    }
  }, [src]);

  const fitted = fitImageBox(container, image, fit, align, focalPoint);
  // A little closer than the frame, so there is always something to look around at.
  const base = pannable
    ? zoomBox(container, fitted, 1.08, focalPoint ?? { x: 0.5, y: 0.5 }, { x: 0.5, y: 0.5 })
    : fitted;
  const measured = base.renderedWidth > 0;
  const rest = push
    ? pushBox(container, base, regionBounds(push), focusAnchor)
    : focus
      ? focusBox(container, base, regionBounds(focus), { anchor: focusAnchor, coverage: focusCoverage })
      : closeUp
        ? zoomBox(container, base, CLOSE_UP, closeUp, { x: 0.5, y: 0.42 })
        : keepPanned(container, base, pan, pannable);
  const openingBox = establishBox(container, rest, focalPoint ?? { x: 0.5, y: 0.5 });
  const target =
    opening && !reduced
      ? openingBox
      : arriving && arriveFrom
        ? zoomBox(container, base, ARRIVAL, arriveFrom, { x: 0.5, y: 0.5 })
        : rest;
  const zoom = measured ? target.renderedWidth / base.renderedWidth : 1;
  const still = dragging || arriving || (opening && !reduced);
  const duration = establish && !opened ? CAMERA_MS.establish : CAMERA_MS.travel;

  useEffect(() => {
    if (!measured || !arriving) {
      return;
    }
    if (reduced) {
      setArriving(false);
      return;
    }
    // The close view has to be painted once before the camera can move away from it.
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => setArriving(false));
    });
    return () => cancelAnimationFrame(frame);
  }, [measured, arriving, reduced]);

  useEffect(() => {
    if (!measured || !opening) {
      return;
    }
    if (reduced) {
      setOpening(false);
      setOpened(true);
      return;
    }
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => setOpening(false));
    });
    return () => cancelAnimationFrame(frame);
  }, [measured, opening, reduced]);

  useEffect(() => {
    if (!establish || opening || opened || reduced) {
      return;
    }
    const timer = window.setTimeout(() => setOpened(true), CAMERA_MS.establish);
    return () => window.clearTimeout(timer);
  }, [establish, opening, opened, reduced]);

  useEffect(() => {
    onFrame?.({ box: target, container });
  });

  useEffect(() => {
    if (!measured || still) {
      return;
    }
    const timer = window.setTimeout(() => settled.current?.(), motionMs(duration, reduced));
    return () => window.clearTimeout(timer);
  }, [measured, still, duration, reduced, target.offsetX, target.offsetY, target.renderedWidth]);

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (pannable && event.isPrimary && event.button === 0) {
      press.current = { x: event.clientX, y: event.clientY, from: target };
    }
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    if (!press.current || !event.isPrimary) {
      return;
    }
    const moved = { x: event.clientX - press.current.x, y: event.clientY - press.current.y };
    if (!dragging) {
      if (Math.hypot(moved.x, moved.y) < DRAG_THRESHOLD) {
        return;
      }
      // Capturing the pointer also stops the drag from ending as a click on a hotspot.
      event.currentTarget.setPointerCapture(event.pointerId);
      setDragging(true);
    }
    setPan({
      x: press.current.from.offsetX + moved.x - base.offsetX,
      y: press.current.from.offsetY + moved.y - base.offsetY,
    });
  }

  function endDrag() {
    press.current = null;
    setDragging(false);
  }

  return (
    <div
      ref={containerRef}
      className={`relative overflow-hidden ${pannable ? `touch-pan-y ${dragging ? "cursor-grabbing" : "cursor-grab"}` : ""} ${className ?? ""}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
    >
      <div
        className={`absolute origin-top-left ${blend ? "bg-paper" : ""}`}
        style={{
          left: 0,
          top: 0,
          width: measured ? base.renderedWidth : "100%",
          height: measured ? base.renderedHeight : "100%",
          transform: `translate(${target.offsetX}px, ${target.offsetY}px) scale(${zoom})`,
          transition: still ? "none" : cameraTransition(reduced, duration),
        }}
      >
        {/* A native image reports its natural size, which hotspots are positioned against. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          ref={imageRef}
          src={src}
          alt={alt}
          onLoad={(event) => {
            const loaded = readNaturalSize(event.currentTarget);
            if (loaded) {
              setImage(loaded);
            }
            onReady?.();
          }}
          onError={onReady}
          className={`block h-full w-full max-w-none select-none ${measured ? "" : fit === "cover" ? "object-cover" : "object-contain"} ${blend ? "mix-blend-multiply" : ""}`}
          draggable={false}
        />
        {measured ? overlay : null}
      </div>
      {measured ? children?.({ box: target, container }, still) : null}
    </div>
  );
}

function keepPanned(container: Size, base: FittedImageBox, pan: Point, pannable: boolean): FittedImageBox {
  return pannable
    ? keepCovered(container, { ...base, offsetX: base.offsetX + pan.x, offsetY: base.offsetY + pan.y })
    : base;
}
