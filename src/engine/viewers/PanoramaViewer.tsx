"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  LinearFilter,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  Scene,
  SphereGeometry,
  SRGBColorSpace,
  TextureLoader,
  Vector3,
  WebGLRenderer,
} from "three";
import type { Hotspot, Point } from "../schema";
import { clampFov, directionOf, dragTurn, turn } from "./panorama-geometry";
import { placeLabel, ViewerFrame, ViewerLabels, type ViewerProps } from "./ViewerFrame";

type PanoramaViewerProps = ViewerProps & { src: string; start?: Point; hotspots: Hotspot[] };

const START_FOV = 68;
const KEYS: Record<string, Point> = {
  ArrowLeft: { x: -0.02, y: 0 },
  ArrowRight: { x: 0.02, y: 0 },
  ArrowUp: { x: 0, y: -0.03 },
  ArrowDown: { x: 0, y: 0.03 },
};

/** Stands the buyer in the middle of a real 360° picture. */
export default function PanoramaViewer({ src, start, hotspots, pageScrolls, shade, alt, onReady, onFail, ...labels }: PanoramaViewerProps) {
  const frameRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const nodes = useRef(new Map<string, HTMLElement>());
  const zoomBy = useRef<(degrees: number) => void>(() => {});
  const redraw = useRef<() => void>(() => {});
  const latest = useRef({ hotspots, pageScrolls, onReady, onFail });
  const [compact, setCompact] = useState(false);

  useEffect(() => {
    latest.current = { hotspots, pageScrolls, onReady, onFail };
    redraw.current();
  });

  const register = useCallback((id: string, node: HTMLElement | null) => {
    if (node) nodes.current.set(id, node);
    else nodes.current.delete(id);
  }, []);

  useEffect(() => {
    const frame = frameRef.current!;
    const canvas = canvasRef.current!;
    let renderer: WebGLRenderer;
    try {
      renderer = new WebGLRenderer({ canvas, antialias: true });
    } catch {
      latest.current.onFail();
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

    const scene = new Scene();
    const camera = new PerspectiveCamera(START_FOV, 1, 0.1, 20);
    const geometry = new SphereGeometry(10, 96, 64);
    geometry.scale(-1, 1, 1);
    const material = new MeshBasicMaterial();
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let look = start ?? { x: 0.5, y: 0.5 };
    let fov = START_FOV;
    let speed: Point = { x: 0, y: 0 };
    let request = 0;
    let disposed = false;
    const point = new Vector3();

    const draw = () => {
      request = 0;
      const { clientWidth: width, clientHeight: height } = frame;
      if (Math.hypot(speed.x, speed.y) > 0.00004 && fingers.size === 0) {
        look = turn(look, speed);
        speed = { x: speed.x * 0.94, y: speed.y * 0.94 };
        invalidate();
      }
      const { x, y, z } = directionOf(look);
      camera.lookAt(x, y, z);
      camera.fov = fov;
      camera.updateProjectionMatrix();
      renderer.render(scene, camera);
      for (const hotspot of latest.current.hotspots) {
        const direction = directionOf(hotspot.position);
        point.set(direction.x, direction.y, direction.z).project(camera);
        placeLabel(
          nodes.current.get(hotspot.id),
          ((point.x + 1) / 2) * width,
          ((1 - point.y) / 2) * height,
          point.z < 1 && Math.abs(point.x) < 1.05 && Math.abs(point.y) < 1.05,
        );
      }
    };
    const invalidate = () => {
      if (!request && !disposed) request = requestAnimationFrame(draw);
    };
    redraw.current = invalidate;
    zoomBy.current = (degrees) => {
      fov = clampFov(fov + degrees);
      invalidate();
    };

    const resize = new ResizeObserver(() => {
      const { clientWidth: width, clientHeight: height } = frame;
      if (width === 0 || height === 0) return;
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      setCompact(width < 640);
      invalidate();
    });
    resize.observe(frame);

    const texture = new TextureLoader().load(
      src,
      (loaded) => {
        if (disposed) return;
        loaded.colorSpace = SRGBColorSpace;
        loaded.minFilter = LinearFilter;
        loaded.generateMipmaps = false;
        material.map = loaded;
        scene.add(new Mesh(geometry, material));
        draw();
        latest.current.onReady();
      },
      undefined,
      () => !disposed && latest.current.onFail(),
    );

    const fingers = new Map<number, Point>();
    const spread = () => {
      const [a, b] = [...fingers.values()];
      return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
    };
    const listeners = new AbortController();
    const { signal } = listeners;
    canvas.addEventListener("pointerdown", (event) => {
      if (event.button !== 0) return;
      canvas.setPointerCapture(event.pointerId);
      fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      speed = { x: 0, y: 0 };
    }, { signal });
    canvas.addEventListener("pointermove", (event) => {
      const from = fingers.get(event.pointerId);
      if (!from) return;
      const before = spread();
      fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (fingers.size > 1) {
        fov = clampFov(fov * (before / Math.max(spread(), 1)));
      } else {
        const by = dragTurn({ x: event.clientX - from.x, y: event.clientY - from.y }, frame.clientHeight, fov);
        look = turn(look, by);
        speed = calm ? speed : by;
      }
      invalidate();
    }, { signal });
    const release = (event: PointerEvent) => {
      fingers.delete(event.pointerId);
      invalidate();
    };
    canvas.addEventListener("pointerup", release, { signal });
    canvas.addEventListener("pointercancel", release, { signal });
    canvas.addEventListener("wheel", (event) => {
      if (latest.current.pageScrolls && !event.ctrlKey) return;
      event.preventDefault();
      zoomBy.current(event.deltaY * 0.04);
    }, { signal, passive: false });
    canvas.addEventListener("keydown", (event) => {
      const by = KEYS[event.key];
      if (by) look = turn(look, by);
      else if (event.key === "+" || event.key === "=") fov = clampFov(fov - 8);
      else if (event.key === "-") fov = clampFov(fov + 8);
      else return;
      event.preventDefault();
      invalidate();
    }, { signal });
    canvas.addEventListener("webglcontextlost", () => !disposed && latest.current.onFail(), { signal });

    return () => {
      disposed = true;
      cancelAnimationFrame(request);
      listeners.abort();
      resize.disconnect();
      texture.dispose();
      geometry.dispose();
      material.dispose();
      renderer.dispose();
    };
    // The starting direction only matters when a picture opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src]);

  return (
    <ViewerFrame
      label={`360° view. ${alt}.`}
      frameRef={frameRef}
      canvasRef={canvasRef}
      pageScrolls={pageScrolls}
      shade={shade}
      onZoom={(closer) => zoomBy.current(closer ? -12 : 12)}
    >
      <ViewerLabels hotspots={hotspots} compact={compact} register={register} {...labels} />
    </ViewerFrame>
  );
}
