"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ACESFilmicToneMapping,
  Box3,
  Color,
  DirectionalLight,
  Fog,
  Mesh,
  PerspectiveCamera,
  PMREMGenerator,
  Raycaster,
  Scene,
  Spherical,
  Vector2,
  Vector3,
  WebGLRenderer,
  type Material,
  type MeshStandardMaterial,
  type Object3D,
} from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { approach, CAMERA_MS } from "../camera";
import type { ModelMedia } from "../navigation";
import { placeLabel, ViewerFrame, ViewerLabels, type ViewerProps } from "./ViewerFrame";

type ModelViewerProps = ViewerProps & {
  model: ModelMedia;
  /** Colour of a part, such as its availability. */
  tint: (hotspotId: string) => string | undefined;
  /** Share of the frame's width that text covers on the left. */
  covered: number;
};

const CLICK_SLOP = 6;
const MOVE_MS = 1500;
/** The direction buyers first see a building from: its front, a little from the side and above. */
const FIRST_LOOK = new Spherical(1, 1.24, 0.5);
const FLYOVER_START = new Spherical(1.72, 0.78, FIRST_LOOK.theta - 0.62);

const ease = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

/** The name a part has in the file. The loader rewrites names that contain spaces. */
const nameOf = (node: Object3D): string => (node.userData.name as string | undefined) ?? node.name;

type Stage = {
  frameParts: (focus: string[], immediately?: boolean) => void;
  paint: () => void;
  invalidate: () => void;
  zoom: (factor: number) => void;
};

/** Draws the architect's own model. The camera travels through it instead of changing pictures. */
export default function ModelViewer({ model, tint, covered, pageScrolls, shade, alt, onReady, onFail, ...labels }: ModelViewerProps) {
  const { activeId, onActivate, onSelect } = labels;
  const frameRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const nodes = useRef(new Map<string, HTMLElement>());
  const stage = useRef<Stage | null>(null);
  const latest = useRef({ model, tint, covered, pageScrolls, activeId, onActivate, onSelect, onReady, onFail });
  const [compact, setCompact] = useState(false);
  const focusKey = model.focus.join("|");
  const regionKey = model.regions.map((region) => region.node).join("|");

  useEffect(() => {
    latest.current = { model, tint, covered, pageScrolls, activeId, onActivate, onSelect, onReady, onFail };
    stage.current?.invalidate();
  });

  const register = useCallback((id: string, node: HTMLElement | null) => {
    if (node) nodes.current.set(id, node);
    else nodes.current.delete(id);
  }, []);

  useEffect(() => stage.current?.paint(), [activeId, regionKey]);
  useEffect(() => stage.current?.frameParts(latest.current.model.focus), [focusKey, covered]);

  useEffect(() => {
    const frame = frameRef.current!;
    const canvas = canvasRef.current!;
    let renderer: WebGLRenderer;
    try {
      renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
    } catch {
      latest.current.onFail();
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.toneMapping = ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.95;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.autoUpdate = false;

    const scene = new Scene();
    const light = new PMREMGenerator(renderer);
    const environment = light.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = environment;
    scene.environmentIntensity = 0.55;
    const sun = new DirectionalLight("#fff0dc", 3.2);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.05;
    scene.add(sun, sun.target);

    const camera = new PerspectiveCamera(34, 1, 0.1, 5000);
    const controls = new OrbitControls(camera, canvas);
    controls.enablePan = false;
    controls.enableDamping = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    controls.dampingFactor = 0.08;
    controls.maxPolarAngle = Math.PI / 2 - 0.04;
    controls.rotateSpeed = 0.6;
    // The controls block every gesture on the canvas, and the page may still need to scroll.
    canvas.style.touchAction = latest.current.pageScrolls ? "pan-y" : "none";

    const parts = new Map<string, Object3D>();
    const boxes = new Map<string, Box3>();
    const own = new Map<Mesh, Material | Material[]>();
    const tinted = new Map<string, Material>();
    let root: Object3D | null = null;
    let request = 0;
    let disposed = false;
    let travel: { from: Spherical; to: Spherical; start: Vector3; end: Vector3; began: number; duration: number } | null = null;
    const glow = new Map<string, number>();
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const draw = (now: number) => {
      request = 0;
      if (travel) {
        const progress = Math.min(1, (now - travel.began) / travel.duration);
        const t = ease(Math.max(0, progress));
        const { from, to } = travel;
        controls.target.lerpVectors(travel.start, travel.end, t);
        camera.position
          .setFromSpherical(
            new Spherical(
              from.radius * (to.radius / from.radius) ** t,
              from.phi + (to.phi - from.phi) * t,
              from.theta + (to.theta - from.theta) * t,
            ),
          )
          .add(controls.target);
        camera.lookAt(controls.target);
        if (progress === 1) travel = null;
        invalidate();
      } else {
        controls.update();
      }
      controls.enabled = travel === null;
      let glowing = false;
      for (const { hotspot } of latest.current.model.regions) {
        const want = hotspot.id === latest.current.activeId ? 1 : 0;
        const now = glow.get(hotspot.id) ?? 0;
        const next = calm ? want : approach(now, want, 0.07);
        if (next !== now) {
          glow.set(hotspot.id, next);
          glowing = true;
        }
      }
      if (glowing) {
        paint();
      }
      renderer.render(scene, camera);
      placeLabels();
      if (glowing) {
        invalidate();
      }
    };
    const invalidate = () => {
      if (!request && !disposed) request = requestAnimationFrame(draw);
    };
    controls.addEventListener("change", invalidate);

    const boxOf = (name: string): Box3 | undefined => {
      const node = parts.get(name);
      if (!node) return undefined;
      const known = boxes.get(name) ?? new Box3().setFromObject(node);
      boxes.set(name, known);
      return known;
    };

    const spot = new Vector3();
    function placeLabels() {
      const { clientWidth: width, clientHeight: height } = frame;
      for (const { node, hotspot } of latest.current.model.regions) {
        const box = boxOf(node);
        if (!box) continue;
        const { min, max } = box;
        if (hotspot.kind === "floor") {
          // Floor numbers line up along the edge of the building that is furthest left on screen.
          let left = Infinity;
          let top = 0;
          for (const [x, z] of [[min.x, min.z], [min.x, max.z], [max.x, min.z], [max.x, max.z]] as const) {
            const corner = new Vector3(x, (min.y + max.y) / 2, z).project(camera);
            if (corner.x < left) [left, top] = [corner.x, corner.y];
          }
          spot.set(left, top, 0);
        } else {
          const above = hotspot.kind === "residence" ? (min.y + max.y) / 2 : max.y;
          spot.set((min.x + max.x) / 2, above, (min.z + max.z) / 2).project(camera);
        }
        placeLabel(
          nodes.current.get(hotspot.id),
          ((spot.x + 1) / 2) * width,
          ((1 - spot.y) / 2) * height,
          spot.z < 1 && Math.abs(spot.x) < 1.02 && Math.abs(spot.y) < 1.02,
        );
      }
    }

    function frameParts(focus: string[], immediately = false, duration = MOVE_MS) {
      if (!root) return;
      const { model: shown } = latest.current;
      const names = focus.length > 0 ? focus : shown.regions.map((region) => region.node);
      const area = new Box3();
      for (const name of names) {
        const box = boxOf(name);
        if (box) area.union(box);
      }
      if (area.isEmpty()) area.setFromObject(root);
      const size = area.getSize(new Vector3());
      const end = area.getCenter(new Vector3());
      const room = 1 - latest.current.covered;
      const upright = Math.tan((camera.fov * Math.PI) / 360);
      const across = upright * camera.aspect * room;
      const width = Math.hypot(size.x, size.z) * 0.86;
      const distance = Math.max(size.y / 2 / upright, width / 2 / across) * 1.12 + Math.min(size.x, size.z) / 2;

      const from = new Spherical().setFromVector3(camera.position.clone().sub(controls.target));
      const to = immediately ? FIRST_LOOK.clone() : from.clone();
      to.radius = distance;
      // Closer views come down to eye level with the part that was chosen.
      to.phi = focus.length > 0 ? Math.max(1.32, Math.min(from.phi, 1.42)) : FIRST_LOOK.phi;
      controls.minDistance = distance * 0.35;
      controls.maxDistance = distance * 2.5;
      if (immediately || !controls.enableDamping) {
        controls.target.copy(end);
        camera.position.setFromSpherical(to).add(end);
        travel = null;
      } else {
        travel = {
          from,
          to,
          start: controls.target.clone(),
          end,
          began: performance.now(),
          duration,
        };
      }
      invalidate();
    }

    /** Recolours the parts buyers can open. Materials are shared, so each colour gets a copy. */
    function paint() {
      for (const [mesh, material] of own) mesh.material = material;
      const { model: shown, activeId: active, tint: colourOf } = latest.current;
      for (const { node, hotspot } of shown.regions) {
        const lit = glow.get(hotspot.id) ?? (hotspot.id === active ? 1 : 0);
        const strength = lit > 0.01 ? 0.14 + lit * 0.28 : hotspot.kind === "residence" ? 0.14 : 0;
        const part = parts.get(node);
        if (!strength || !part) continue;
        const colour = colourOf(hotspot.id) ?? "#e9c79a";
        part.traverse((child) => {
          const mesh = child as Mesh;
          if (!mesh.isMesh) return;
          const original = own.get(mesh)!;
          mesh.material = Array.isArray(original)
            ? original.map((material) => tintedCopy(material, colour, strength))
            : tintedCopy(original, colour, strength);
        });
      }
      invalidate();
    }
    function tintedCopy(material: Material, colour: string, strength: number): Material {
      const key = `${material.uuid}${colour}${strength.toFixed(2)}`;
      let copy = tinted.get(key);
      if (!copy) {
        copy = material.clone();
        const standard = copy as MeshStandardMaterial;
        standard.color?.lerp(new Color(colour), strength);
        if (standard.emissive) {
          standard.emissive.set(colour);
          standard.emissiveIntensity = strength * 0.8;
        }
        tinted.set(key, copy);
      }
      return copy;
    }

    const ray = new Raycaster();
    function partAt(event: PointerEvent) {
      if (!root) return undefined;
      const bounds = canvas.getBoundingClientRect();
      ray.setFromCamera(
        new Vector2(
          ((event.clientX - bounds.left) / bounds.width) * 2 - 1,
          1 - ((event.clientY - bounds.top) / bounds.height) * 2,
        ),
        camera,
      );
      const hits = ray.intersectObject(root, true);
      for (const { object, distance } of hits) {
        for (let node: Object3D | null = object; node; node = node.parent) {
          const name = nameOf(node);
          const region = latest.current.model.regions.find((entry) => entry.node === name);
          if (!region) continue;
          // A railing or planter in front of a home still belongs to it. A whole building in the way does not.
          const reach = boxOf(name)!.getSize(new Vector3()).length() * 0.25;
          return distance - hits[0]!.distance <= reach ? region.hotspot : undefined;
        }
      }
      return undefined;
    }

    const listeners = new AbortController();
    const { signal } = listeners;
    let pressed: { x: number; y: number } | null = null;
    let hovered = false;
    let pending = 0;
    canvas.addEventListener("pointerdown", (event) => {
      pressed = event.isPrimary && event.button === 0 ? { x: event.clientX, y: event.clientY } : null;
      travel = null;
      controls.enabled = true;
    }, { signal, capture: true });
    canvas.addEventListener("pointerup", (event) => {
      const still = pressed && Math.hypot(event.clientX - pressed.x, event.clientY - pressed.y) < CLICK_SLOP;
      pressed = null;
      const hotspot = still ? partAt(event) : undefined;
      if (hotspot) latest.current.onSelect(hotspot);
    }, { signal });
    canvas.addEventListener("pointermove", (event) => {
      if (event.pointerType !== "mouse" || event.buttons || pending) return;
      pending = requestAnimationFrame(() => {
        pending = 0;
        const hotspot = partAt(event);
        canvas.style.cursor = hotspot ? "pointer" : "";
        if (hotspot || hovered) latest.current.onActivate(hotspot?.id ?? null);
        hovered = Boolean(hotspot);
      });
    }, { signal });
    canvas.addEventListener("pointerleave", () => {
      if (hovered) latest.current.onActivate(null);
      hovered = false;
    }, { signal });
    // Runs before the controls see the wheel, so the page can keep scrolling.
    frame.addEventListener("wheel", (event) => {
      if (latest.current.pageScrolls && !event.ctrlKey) event.stopPropagation();
    }, { signal, capture: true, passive: true });
    canvas.addEventListener("keydown", (event) => {
      const offset = new Spherical().setFromVector3(camera.position.clone().sub(controls.target));
      if (event.key === "ArrowLeft") offset.theta -= 0.15;
      else if (event.key === "ArrowRight") offset.theta += 0.15;
      else if (event.key === "ArrowUp") offset.phi = Math.max(0.2, offset.phi - 0.1);
      else if (event.key === "ArrowDown") offset.phi = Math.min(controls.maxPolarAngle, offset.phi + 0.1);
      else if (event.key === "+" || event.key === "=") return zoom(0.8);
      else if (event.key === "-") return zoom(1.25);
      else return;
      event.preventDefault();
      camera.position.setFromSpherical(offset).add(controls.target);
      invalidate();
    }, { signal });
    canvas.addEventListener("webglcontextlost", () => !disposed && latest.current.onFail(), { signal });

    function zoom(factor: number) {
      const offset = camera.position.clone().sub(controls.target);
      const length = Math.min(controls.maxDistance, Math.max(controls.minDistance, offset.length() * factor));
      camera.position.copy(controls.target).add(offset.setLength(length));
      invalidate();
    }

    const resize = new ResizeObserver(() => {
      const { clientWidth: width, clientHeight: height } = frame;
      if (width === 0 || height === 0) return;
      const first = !camera.view;
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      // Moves the building out from behind the text beside it.
      camera.setViewOffset(width, height, (-latest.current.covered * width) / 2, 0, width, height);
      setCompact(width < 640);
      if (first) frameParts(latest.current.model.focus, true);
      invalidate();
    });
    resize.observe(frame);

    const draco = new DRACOLoader().setDecoderPath("/draco/");
    const loader = new GLTFLoader().setDRACOLoader(draco).setMeshoptDecoder(MeshoptDecoder);
    loader.load(
      model.src,
      (gltf) => {
        if (disposed) return;
        root = gltf.scene;
        root.traverse((child) => {
          if (!parts.has(nameOf(child))) parts.set(nameOf(child), child);
          const mesh = child as Mesh;
          if (!mesh.isMesh) return;
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          own.set(mesh, mesh.material);
        });
        scene.add(root);

        const everything = new Box3();
        for (const { node } of latest.current.model.regions) {
          const box = boxOf(node);
          if (box) everything.union(box);
        }
        if (everything.isEmpty()) everything.setFromObject(root);
        const centre = everything.getCenter(new Vector3());
        const reach = everything.getSize(new Vector3()).length() * 0.7;
        camera.near = reach / 400;
        camera.far = reach * 60;
        // Wide ground and water fade into the background instead of ending in a hard edge.
        scene.fog = new Fog("#d5d9d8", reach * 2.4, reach * 9);
        sun.target.position.copy(centre);
        sun.position.copy(centre).add(new Vector3(-0.75, 0.8, 0.85).multiplyScalar(reach * 2));
        Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 0.1, far: reach * 5 });
        sun.shadow.camera.updateProjectionMatrix();
        renderer.shadowMap.needsUpdate = true;

        frameParts(latest.current.model.focus, true);
        if (!calm) {
          const rest = new Spherical().setFromVector3(camera.position.clone().sub(controls.target));
          const start = FLYOVER_START.clone();
          start.radius = rest.radius * FLYOVER_START.radius;
          camera.position.setFromSpherical(start).add(controls.target);
          travel = {
            from: start,
            to: rest,
            start: controls.target.clone(),
            end: controls.target.clone(),
            began: performance.now(),
            duration: CAMERA_MS.flyover,
          };
        }
        paint();
        latest.current.onReady();
      },
      undefined,
      () => !disposed && latest.current.onFail(),
    );

    stage.current = { frameParts, paint, invalidate, zoom };
    return () => {
      disposed = true;
      stage.current = null;
      cancelAnimationFrame(request);
      cancelAnimationFrame(pending);
      listeners.abort();
      resize.disconnect();
      controls.dispose();
      draco.dispose();
      for (const [mesh, material] of own) {
        mesh.geometry.dispose();
        for (const entry of [material].flat()) {
          for (const value of Object.values(entry)) if (value?.isTexture) value.dispose();
          entry.dispose();
        }
      }
      tinted.forEach((material) => material.dispose());
      environment.dispose();
      light.dispose();
      renderer.dispose();
    };
  }, [model.src]);

  return (
    <div className="h-full bg-[linear-gradient(#c4d2da,#ece5d8_62%)]">
      <ViewerFrame
        label={`3D model. ${alt}.`}
        frameRef={frameRef}
        canvasRef={canvasRef}
        pageScrolls={pageScrolls}
        shade={shade}
        onZoom={(closer) => stage.current?.zoom(closer ? 0.75 : 1.33)}
      >
        <ViewerLabels
          hotspots={model.regions.map((region) => region.hotspot)}
          compact={compact}
          register={register}
          {...labels}
        />
      </ViewerFrame>
    </div>
  );
}
