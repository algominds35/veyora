"use client";

import { ArrowLeft, ArrowRight, X } from "lucide-react";
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AVAILABILITY_COLORS, AvailabilityLegend } from "./components/AvailabilityDot";
import { BookingPanel, whatsappUrl, type ContactIntent } from "./components/BookingPanel";
import { BackButton, BuildingSwitcher, FloorList, FloorSwitcher, ResidenceCards } from "./components/BuildingPanels";
import { HotspotLabels, HotspotRegions } from "./components/HotspotLayer";
import type { HotspotCaption } from "./components/HotspotPill";
import { ModeSwitch } from "./components/ModeSwitch";
import { PlanPanel } from "./components/PlanPanel";
import { RoomStrip } from "./components/RoomStrip";
import { SceneStage, type StageFrame } from "./components/SceneStage";
import { FilmViewer } from "./viewers/FilmViewer";
import { SceneTransition, type Movement } from "./components/SceneTransition";
import { ShowroomHeader } from "./components/ShowroomHeader";
import { hasMap, MapDialog, MiniMap } from "./components/ShowroomMap";
import { CAMERA_MS, loadPicture, motionMs, travelDirection } from "./camera";
import { floorAvailability, floorMarker, floorSummary, formatArea } from "./format";
import { projectNormalizedPoint, type Rect } from "./geometry";
import { indexShowroom } from "./index-config";
import {
  floorsOf,
  galleryScenes,
  hotspotToward,
  isStepBack,
  mediaForView,
  placeOf,
  planForRoom,
  residenceEntryView,
  residencesForView,
  residencesOf,
  residenceView,
  roomHasImage,
  roomsOnPlan,
  targetView,
  upcomingImages,
  type SceneMedia,
  type View,
} from "./navigation";
import type { Hotspot, Point, Room, ShowroomConfig, VisualizationMode } from "./schema";
import { useReducedMotion } from "./use-reduced-motion";
import { useWebgl } from "./use-webgl";
import { modeForMedia, modesForMedia } from "./visualization-mode";

// Most showrooms are pictures, so the 3D code is only fetched when a view needs it.
const PanoramaViewer = lazy(() => import("./viewers/PanoramaViewer"));
const ModelViewer = lazy(() => import("./viewers/ModelViewer"));

type ShowroomExperienceProps = {
  config: ShowroomConfig;
  embedded: boolean;
  fullscreen: boolean;
  onToggleFullscreen: () => void;
};

const CENTER: Point = { x: 0.5, y: 0.5 };

type Step = { view: View; movement: Movement; arriveFrom?: Point };

const isBuildingView = (view: View) => view.kind === "exterior" || view.kind === "floors" || view.kind === "residences";

const wait = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

export function ShowroomExperience({ config, embedded, fullscreen, onToggleFullscreen }: ShowroomExperienceProps) {
  const index = useMemo(() => indexShowroom(config), [config]);
  const [step, setStep] = useState<Step>({ view: { kind: "exterior" }, movement: { back: false } });
  const [contact, setContact] = useState<ContactIntent | null>(null);
  const [mapOpen, setMapOpen] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [featureId, setFeatureId] = useState<string | null>(null);
  const [wide, setWide] = useState(false);
  const [chosen, setChosen] = useState<{ building?: VisualizationMode; interior?: VisualizationMode }>({
    building: config.preferredMode === "realtime_3d" ? "realtime_3d" : undefined,
  });
  const [failed, setFailed] = useState<string[]>([]);
  const webgl = useWebgl();
  const reduced = useReducedMotion();
  const scrollerRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<StageFrame | null>(null);
  const busy = useRef(false);
  const queued = useRef<{ next: View; toward?: Point } | null>(null);
  const showRef = useRef<(next: View, toward?: Point) => void>(() => {});
  const [moving, setMoving] = useState(false);
  const [openingQuiet, setOpeningQuiet] = useState(true);
  const [push, setPush] = useState<Point[] | undefined>();
  const [texts, setTexts] = useState<Rect[]>([]);
  /** On a wide screen the overview is written over the picture, so its labels have to know where. */
  const measureTexts = useCallback(
    (section: HTMLElement | null) => {
      if (!section || !wide) {
        return;
      }
      const observer = new ResizeObserver(() => {
        const origin = scrollerRef.current!.getBoundingClientRect();
        const range = document.createRange();
        setTexts(
          [...section.children].map((child) => {
            range.selectNodeContents(child);
            const { left, top, right, bottom } = range.getBoundingClientRect();
            return { left: left - origin.left, top: top - origin.top, right: right - origin.left, bottom: bottom - origin.top };
          }),
        );
      });
      observer.observe(section);
      observer.observe(scrollerRef.current!);
      return () => {
        observer.disconnect();
        setTexts([]);
      };
    },
    [wide],
  );
  const keepFrame = useCallback((frame: StageFrame) => {
    frameRef.current = frame;
  }, []);
  const { view } = step;

  useEffect(() => {
    scrollerRef.current?.scrollTo({ top: 0 });
    // The next pictures are fetched early so that a transition never fades to an empty frame.
    for (const src of upcomingImages(view, config, index)) {
      new Image().src = src;
    }
  }, [view, config, index]);

  useEffect(() => {
    const node = scrollerRef.current;
    if (!node) {
      return;
    }
    const observer = new ResizeObserver(() => setWide(node.clientWidth >= 1024));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const media = withoutFailed(mediaForView(view, config, index), failed);
  const planView = view.kind === "plan";
  const buildingView = isBuildingView(view);
  const setting = buildingView ? "building" : "interior";
  const modes = modesForMedia(media, { webgl });
  const mode = modeForMedia(media, { webgl }, chosen[setting]);
  const hotspots =
    mode === "panorama"
      ? (media?.panorama?.hotspots ?? [])
      : mode === "realtime_3d"
        ? (media?.model?.regions ?? []).map((region) => region.hotspot)
        : (media?.hotspots ?? []);
  const activeTarget = hotspots.find((hotspot) => hotspot.id === activeId)?.target;
  const feature = hotspots.find((hotspot) => hotspot.id === featureId);

  const place = placeOf(view, config, index);
  const { building, floor, residence, room } = place;
  const rooms = (residence?.roomIds ?? []).flatMap((id) => index.rooms.get(id) ?? []);
  const pictured = rooms.filter((entry) => roomHasImage(entry, index));
  const roomPlan = room ? planForRoom(room, index) : null;
  const planAsset = index.assets.get(roomPlan?.plan.assetId ?? "");
  const gallery = galleryScenes(config);
  const galleryIndex = view.kind === "gallery" ? gallery.findIndex((scene) => scene.id === view.sceneId) : -1;
  const amenity = index.amenities.get(place.amenityId ?? "");
  const residenceEntry = residenceEntryView(config);
  const firstAmenityId = config.amenities[0]?.id;
  const mapped = hasMap(config);
  const { disclaimer } = config.specs;
  // A long legal note would crowd every screen, so it stays with the overview and the forms.
  const shortNote = disclaimer && disclaimer.length <= 120 ? disclaimer : undefined;
  const opensOnPicture = hotspots.length > 0;
  const floorResidences = view.kind === "residences" ? residencesForView(config, index, view.floorId) : [];

  const Title = embedded ? "h3" : "h1";
  const Heading = embedded ? "h4" : "h2";
  const Main = embedded ? "div" : "main";

  function polygonFor(next: View): Point[] | undefined {
    const match = (key: "roomId" | "residenceId" | "floorId" | "buildingId" | "amenityId", id: string | undefined) =>
      id ? hotspots.find((hotspot) => hotspot.target[key] === id)?.polygon : undefined;
    if (next.kind === "room") return match("roomId", next.roomId);
    if (next.kind === "plan") return match("residenceId", next.residenceId);
    if (next.kind === "residences") return match("floorId", next.floorId);
    if (next.kind === "floors") return match("buildingId", next.buildingId);
    if (next.kind === "amenities") return match("amenityId", next.amenityId);
    return undefined;
  }

  function travelFor(from: View, to: View): Point | undefined {
    if (from.kind !== "room" || to.kind !== "room") {
      return undefined;
    }
    const start = planForRoom(index.rooms.get(from.roomId)!, index)?.hotspot?.position;
    const end = planForRoom(index.rooms.get(to.roomId)!, index)?.hotspot?.position;
    if (start && end) {
      return travelDirection(start, end);
    }
    const order = pictured.findIndex((room) => room.id === to.roomId) - pictured.findIndex((room) => room.id === from.roomId);
    return { x: order >= 0 ? 0.22 : -0.22, y: 0 };
  }

  async function runShow(next: View, toward?: Point) {
    busy.current = true;
    setMoving(true);
    try {
      const back = isStepBack(view, next);
      const nextMedia = withoutFailed(mediaForView(next, config, index), failed);
      const samePicture = mode === "image_cinematic" && Boolean(nextMedia?.src) && nextMedia?.src === media?.src;
      const polygon = !back ? polygonFor(next) : undefined;
      if (polygon && !samePicture && mode === "image_cinematic" && !reduced) {
        setPush(polygon);
        await wait(motionMs(CAMERA_MS.push, reduced));
        setPush(undefined);
      }
      if (nextMedia?.src) {
        await loadPicture(nextMedia.src);
      }
      const frame = frameRef.current;
      let origin: Point | undefined;
      if (toward && mode === "image_cinematic" && frame && frame.container.width > 0) {
        const point = projectNormalizedPoint(toward, frame.box);
        origin = { x: point.x / frame.container.width, y: point.y / frame.container.height };
      } else if (toward) {
        origin = CENTER;
      }
      const left = back ? hotspotToward(mediaForView(next, config, index)?.hotspots ?? [], place) : undefined;
      setActiveId(null);
      setFeatureId(null);
      setStep({
        view: next,
        movement: { toward: origin, back, travel: travelFor(view, next) },
        arriveFrom: left?.position,
      });
      await wait(motionMs(samePicture ? CAMERA_MS.travel : CAMERA_MS.travel, reduced));
    } finally {
      busy.current = false;
      setMoving(false);
      const nextTask = queued.current;
      queued.current = null;
      if (nextTask) {
        showRef.current(nextTask.next, nextTask.toward);
      }
    }
  }

  /** `toward` is a point on the current picture that the camera moves into. */
  function show(next: View, toward?: Point) {
    if (busy.current) {
      queued.current = { next, toward };
      return;
    }
    void runShow(next, toward);
  }
  useEffect(() => {
    showRef.current = show;
  });

  function selectHotspot(hotspot: Hotspot) {
    if (hotspot.kind === "feature") {
      setFeatureId(hotspot.id === featureId ? null : hotspot.id);
      return;
    }
    const next = targetView(hotspot.target, config, index);
    if (next) {
      show(next.kind === "plan" || next.kind === "room" ? { ...next, floorId: floor?.id } : next, hotspot.position);
    }
  }

  function openRoom(next: Room) {
    const toward = hotspots.find((hotspot) => hotspot.target.roomId === next.id);
    show({ kind: "room", residenceId: next.residenceId, roomId: next.id, floorId: floor?.id }, toward?.position);
  }

  function pointAt(key: "floorId" | "residenceId" | "roomId", id: string | null) {
    setActiveId(id ? (hotspots.find((hotspot) => hotspot.target[key] === id)?.id ?? null) : null);
  }

  function caption(hotspot: Hotspot): HotspotCaption {
    const { floorId, residenceId, buildingId } = hotspot.target;
    if (hotspot.kind === "floor" && floorId) {
      const target = index.floors.get(floorId);
      const homes = residencesForView(config, index, floorId);
      return {
        title: target?.label ?? hotspot.label,
        detail: floorSummary(homes),
        marker: target && floorMarker(target.level),
        availability: floorAvailability(homes),
      };
    }
    if (hotspot.kind === "building" && buildingId) {
      const homes = residencesOf(config, buildingId);
      return { title: hotspot.label, detail: homes.length > 0 ? floorSummary(homes) : undefined };
    }
    const target = hotspot.kind === "residence" ? index.residences.get(residenceId ?? "") : undefined;
    return target
      ? { title: target.name, availability: target.availability, marker: target.unitNumber }
      : { title: hotspot.label };
  }

  function tint(hotspot: Hotspot | undefined): string | undefined {
    const status = hotspot?.kind === "residence" ? index.residences.get(hotspot.target.residenceId ?? "")?.availability : undefined;
    return status && AVAILABILITY_COLORS[status];
  }

  const navigation = [
    { label: "Overview", current: view.kind === "exterior", onSelect: () => show({ kind: "exterior" }) },
    ...(residenceEntry
      ? [
          {
            label: "Residences",
            current: ["floors", "residences", "plan", "room"].includes(view.kind),
            onSelect: () => show(residenceEntry),
          },
        ]
      : []),
    ...(firstAmenityId
      ? [
          {
            label: "Amenities",
            current: view.kind === "amenities",
            onSelect: () => show({ kind: "amenities", amenityId: firstAmenityId }),
          },
        ]
      : []),
    ...(gallery[0]
      ? [
          {
            label: "Gallery",
            current: view.kind === "gallery",
            onSelect: () => show({ kind: "gallery", sceneId: gallery[0]!.id }),
          },
        ]
      : []),
    { label: "Book viewing", current: false, onSelect: () => setContact("viewing") },
  ];

  const specs = [
    { label: "Residences", value: config.specs.residenceCount },
    { label: "Buildings", value: config.specs.buildingCount },
    { label: "Completion", value: config.specs.completionLabel },
  ].filter((spec) => spec.value !== undefined);

  const neighbours = floorsOf(config, floor?.buildingId);
  const floorSwitcher =
    view.kind === "residences" && floor && neighbours.length > 1 ? (
      <FloorSwitcher
        floors={neighbours}
        currentId={floor.id}
        onSelect={(floorId) => show({ kind: "residences", floorId })}
      />
    ) : null;

  // Keeps text readable over a picture. Drawn under the labels, so it does not dim them.
  const shade = planView ? null : (
    <>
      <div
        className={`pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-ink/55 to-transparent ${buildingView ? "hidden @5xl:block" : ""}`}
      />
      {buildingView ? (
        <div className="pointer-events-none absolute inset-0 hidden bg-[radial-gradient(ellipse_62%_78%_at_0%_100%,color-mix(in_srgb,var(--ink)_82%,transparent),transparent)] @5xl:block" />
      ) : (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-96 bg-gradient-to-t from-ink/80 to-transparent" />
      )}
    </>
  );

  const labels = { activeId, onActivate: setActiveId, onSelect: selectHotspot, caption };
  const viewer = {
    ...labels,
    alt: media?.alt ?? config.branding.displayName,
    shade,
    pageScrolls: (embedded && !fullscreen) || (buildingView && !wide),
  };
  const drop = (src: string) => setFailed((known) => [...known, src]);

  function scene(onReady: () => void): ReactNode {
    if (mode === "panorama" && media?.panorama) {
      const { src, start, hotspots: marked } = media.panorama;
      return (
        <PanoramaViewer src={src} start={start} hotspots={marked} {...viewer} onReady={onReady} onFail={() => drop(src)} />
      );
    }
    if (mode === "realtime_3d" && media?.model) {
      const { model } = media;
      return (
        <ModelViewer
          model={model}
          tint={(id) => tint(hotspots.find((hotspot) => hotspot.id === id))}
          covered={wide ? 0.26 : 0}
          {...viewer}
          onReady={onReady}
          onFail={() => drop(model.src)}
        />
      );
    }
    if (mode === "cinematic_film" && media?.cinematic && media.src) {
      return (
        <FilmViewer
          src={media.cinematic.src}
          poster={media.src}
          alt={media.alt}
          reduced={reduced}
          onReady={onReady}
          onFail={() => drop(media.cinematic!.src)}
        />
      );
    }
    if (!media?.src) {
      return <NoPicture onReady={onReady} plan={planView} />;
    }
    return (
      <SceneStage
        src={media.src}
        alt={media.alt}
        fit={planView ? "contain" : "cover"}
        focalPoint={media.focalPoint}
        focus={media.focus}
        focusAnchor={wide ? { x: 0.5, y: 0.42 } : CENTER}
        // A phone is too narrow to come closer and still show a whole floor.
        focusCoverage={wide ? 0.94 : 1.25}
        closeUp={feature?.position}
        arriveFrom={step.arriveFrom}
        establish={view.kind === "exterior"}
        push={push}
        pannable={!planView && !buildingView && !feature}
        blend={planView}
        className={`h-full w-full ${planView ? "bg-paper" : "bg-ink"}`}
        onReady={onReady}
        onFrame={keepFrame}
        overlay={
          <HotspotRegions
            hotspots={hotspots}
            activeId={activeId}
            onActivate={setActiveId}
            onSelect={selectHotspot}
            spotlight={media.focus}
            tone={planView ? "plan" : "photo"}
            tint={tint}
          />
        }
      >
        {(frame, still) => (
          <>
            {shade}
            <HotspotLabels hotspots={hotspots} {...labels} activeId={activeId ?? featureId} frame={frame} still={still} texts={view.kind === "exterior" ? texts : undefined} />
          </>
        )}
      </SceneStage>
    );
  }

  const sceneKey =
    mode === "panorama"
      ? `panorama:${media?.panorama?.src}`
      : mode === "realtime_3d"
        ? `model:${media?.model?.src}`
        : `picture:${media?.src ?? view.kind}`;

  const openingToken = `${view.kind}:${sceneKey}:${mode}`;
  const [quietToken, setQuietToken] = useState(openingToken);
  if (openingToken !== quietToken) {
    setQuietToken(openingToken);
    setOpeningQuiet(view.kind === "exterior");
  }

  useEffect(() => {
    if (!openingQuiet || view.kind !== "exterior" || reduced) {
      return;
    }
    const timer = window.setTimeout(() => {
      if (!busy.current) {
        setOpeningQuiet(false);
      }
    }, mode === "realtime_3d" ? CAMERA_MS.flyover : CAMERA_MS.establish);
    return () => window.clearTimeout(timer);
  }, [openingQuiet, view.kind, reduced, mode]);

  const cameraMoving = moving || (openingQuiet && view.kind === "exterior" && !reduced);
  const quiet = cameraMoving ? "opacity-20" : "opacity-100";
  const hush = `transition-opacity duration-500 ${quiet}`;

  const contactButtons = (
    <>
      <button type="button" onClick={() => setContact("viewing")} className="min-h-11 flex-1 rounded-sm bg-accent px-3 text-sm whitespace-nowrap text-paper">
        Book viewing
      </button>
      <button type="button" onClick={() => setContact("enquiry")} className="min-h-11 flex-1 rounded-sm bg-paper px-3 text-sm text-ink">
        Enquire
      </button>
    </>
  );

  const planButton = residence ? (
    <button
      type="button"
      onClick={() => show(roomPlan ? { kind: "plan", residenceId: residence.id, planId: roomPlan.plan.id, floorId: floor?.id } : residenceView(residence, floor?.id))}
      className="min-h-11 flex-1 rounded-sm bg-paper px-3 text-sm whitespace-nowrap text-ink"
    >
      {roomPlan ? "Floor plan" : "Residence details"}
    </button>
  ) : null;

  const miniMap =
    mapped && !planView && view.kind !== "floors" ? (
      <MiniMap
        config={config}
        index={index}
        place={place}
        onGo={show}
        onExpand={() => setMapOpen(true)}
        plan={
          roomPlan && planAsset && residence
            ? {
                src: planAsset.src,
                hotspots: index.scenes.get(roomPlan.plan.sceneId)?.hotspots ?? [],
                here: roomPlan.hotspot,
                onRoom: selectHotspot,
                onOpen: () => show({ kind: "plan", residenceId: residence.id, planId: roomPlan.plan.id, floorId: floor?.id }),
              }
            : undefined
        }
      />
    ) : null;

  return (
    <>
      <div
        ref={scrollerRef}
        className={`h-full overflow-x-hidden overflow-y-auto ${buildingView || planView ? "bg-paper" : "bg-ink"}`}
      >
        <div
          data-visualization-mode={mode}
          data-view={view.kind}
          data-camera-moving={cameraMoving ? "true" : "false"}
          className="relative flex min-h-full flex-col @5xl:block"
        >
          <div
            className={
              planView
                ? "relative mt-16 h-[min(48cqh,76cqw)] shrink-0 @5xl:absolute @5xl:top-20 @5xl:right-8 @5xl:bottom-6 @5xl:left-[23rem] @5xl:mt-0 @5xl:h-auto"
                : buildingView
                  ? "relative mt-16 h-[46cqh] shrink-0 @3xl:h-[56cqh] overflow-hidden @5xl:absolute @5xl:inset-0 @5xl:mt-0 @5xl:h-auto"
                  : "absolute inset-0 overflow-hidden"
            }
          >
            {mode !== "image_cinematic" && mode !== "cinematic_film" && media?.src ? (
              // Stays in view while a panorama or model loads, so the screen is never empty.
              <div data-testid="while-loading" className="absolute inset-0">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={media.src}
                  alt=""
                  className="h-full w-full object-cover"
                  style={{ objectPosition: `${(media.focalPoint?.x ?? 0.5) * 100}% ${(media.focalPoint?.y ?? 0.5) * 100}%` }}
                />
                {shade}
              </div>
            ) : null}
            <SceneTransition sceneKey={sceneKey} movement={step.movement}>
              {(onReady) => <Suspense fallback={null}>{scene(onReady)}</Suspense>}
            </SceneTransition>
            <div
              className={`absolute left-1/2 z-10 -translate-x-1/2 @5xl:left-8 @5xl:translate-x-0 ${hush} ${buildingView ? "bottom-3 @5xl:top-20 @5xl:bottom-auto" : "top-20"}`}
            >
              <ModeSwitch modes={modes} current={mode} onSelect={(next) => setChosen({ ...chosen, [setting]: next })} />
            </div>
          </div>

          <div className={hush}>
            <ShowroomHeader
              wordmark={config.branding.wordmark}
              notice={config.specs.fictionalNotice ?? (wide ? shortNote : undefined)}
              items={navigation}
              onHome={() => show({ kind: "exterior" })}
              onMap={mapped ? () => setMapOpen(true) : undefined}
              onPaper={planView || (buildingView && !wide)}
              fullscreen={fullscreen}
              onToggleFullscreen={onToggleFullscreen}
            />
          </div>

          {wide && floorSwitcher ? <div className={`absolute top-24 right-8 z-10 ${hush}`}>{floorSwitcher}</div> : null}

          {miniMap || view.kind === "room" ? (
            <aside
              className={`absolute right-8 bottom-8 z-20 hidden w-60 ${hush} ${buildingView ? "@5xl:block" : "@3xl:block"}`}
            >
              {miniMap}
              {view.kind === "room" ? (
                <div className="mt-2 flex gap-2">
                  {planAsset ? null : planButton}
                  {contactButtons}
                </div>
              ) : null}
            </aside>
          ) : null}

          {/* Only the controls take clicks, so the building stays clickable between them. */}
          <Main
            className={`${hush} ${
              buildingView
                ? "relative z-10 px-4 py-5 text-ink @3xl:px-8 @5xl:pointer-events-none @5xl:absolute @5xl:inset-x-0 @5xl:bottom-0 @5xl:py-8 @5xl:text-paper"
                : planView
                  ? "relative z-10 @5xl:static"
                  : "pointer-events-none absolute inset-x-0 bottom-0 z-10 px-4 py-5 text-paper @3xl:py-8 @3xl:pr-[18.5rem] @3xl:pl-8 [&_a]:pointer-events-auto [&_button]:pointer-events-auto"
            }`}
          >
            {feature ? <FeatureCard feature={feature} onClose={() => setFeatureId(null)} /> : null}

            {view.kind === "exterior" ? (
              <section ref={measureTexts} className="@5xl:max-w-md">
                {config.specs.locationLabel ? <p className="text-sm opacity-85">{config.specs.locationLabel}</p> : null}
                <Title className="mt-2 font-serif text-[2.75rem] leading-[0.98] tracking-[-0.01em] text-balance">
                  {config.branding.displayName}
                </Title>
                {config.description ? (
                  <p className="mt-3 max-w-md text-[15px] leading-6 opacity-90 @5xl:max-w-xs">{config.description}</p>
                ) : null}
                {specs.length > 0 ? (
                  <dl className="mt-4 flex flex-wrap gap-x-8 gap-y-2">
                    {specs.map((spec) => (
                      <div key={spec.label}>
                        <dt className="text-[13px] opacity-75">{spec.label}</dt>
                        <dd>{spec.value}</dd>
                      </div>
                    ))}
                  </dl>
                ) : null}
                <div className="mt-5 flex flex-wrap gap-2 text-[15px] @5xl:[&>*]:pointer-events-auto">
                  {residenceEntry ? (
                    <button
                      type="button"
                      onClick={() => show(residenceEntry)}
                      className="rounded-sm bg-accent px-5 py-3 text-paper"
                    >
                      Explore residences
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => setContact("viewing")}
                    className="rounded-sm border border-current/40 px-5 py-3"
                  >
                    Book viewing
                  </button>
                  {config.contact.whatsapp ? (
                    <a href={whatsappUrl(config)} className="rounded-sm border border-current/40 px-5 py-3">
                      WhatsApp
                    </a>
                  ) : null}
                </div>
                {opensOnPicture ? (
                  <p className="mt-4 text-sm opacity-85">
                    {hotspots.some((hotspot) => hotspot.kind === "building")
                      ? "Select a building or a place to go there."
                      : "Select any floor on the building to look inside."}
                  </p>
                ) : null}
                {disclaimer && !(wide && shortNote) ? (
                  <p className="mt-4 line-clamp-3 max-w-xs text-[12px] leading-4 opacity-75">{disclaimer}</p>
                ) : null}
              </section>
            ) : null}

            {view.kind === "floors" ? (
              <section className="@5xl:flex @5xl:items-end @5xl:justify-between @5xl:gap-8">
                <div className="@5xl:max-w-sm @5xl:[&_button]:pointer-events-auto">
                  <BackButton onClick={() => show({ kind: "exterior" })}>Overview</BackButton>
                  {config.buildings.length > 1 ? (
                    <div className="mt-3">
                      <BuildingSwitcher
                        buildings={config.buildings}
                        currentId={building?.id}
                        onSelect={(buildingId) => show({ kind: "floors", buildingId })}
                      />
                    </div>
                  ) : null}
                  <Heading className="mt-3 font-serif text-4xl @5xl:text-5xl">Choose a floor</Heading>
                  <p className="mt-2 text-[15px] leading-6 opacity-85">
                    {opensOnPicture
                      ? "Select a floor on the building, or choose one from the list."
                      : "Choose a floor from the list to see its residences."}
                  </p>
                </div>
                <div className="mt-4 rounded-sm border border-[var(--line)] bg-paper text-ink @5xl:pointer-events-auto @5xl:mt-0 @5xl:max-h-[calc(100cqh-9rem)] @5xl:w-80 @5xl:shrink-0 @5xl:overflow-y-auto @5xl:border-0 @5xl:shadow-xl">
                  <FloorList
                    config={config}
                    index={index}
                    buildingId={config.buildings.length > 1 ? building?.id : undefined}
                    activeFloorId={activeTarget?.floorId}
                    onPoint={(id) => pointAt("floorId", id)}
                    onSelect={(floorId) =>
                      show(
                        { kind: "residences", floorId },
                        hotspots.find((hotspot) => floorId && hotspot.target.floorId === floorId)?.position,
                      )
                    }
                  />
                </div>
              </section>
            ) : null}

            {view.kind === "residences" ? (
              <section className="@5xl:pr-72">
                <div className="@5xl:[&>button]:pointer-events-auto">
                  <BackButton onClick={() => show(floor ? { kind: "floors", buildingId: floor.buildingId } : { kind: "exterior" })}>
                    {floor ? "All floors" : "Overview"}
                  </BackButton>
                  <Heading className="mt-2 font-serif text-4xl @5xl:text-5xl">
                    {floor?.label ?? "All residences"}
                  </Heading>
                  <div className="mt-2">
                    <AvailabilityLegend statuses={floorResidences.map((entry) => entry.availability)} />
                  </div>
                </div>
                {wide ? null : <div className="my-4">{floorSwitcher}</div>}
                <div className="mt-4 @5xl:pointer-events-auto @5xl:max-h-[60cqh] @5xl:w-fit @5xl:max-w-full @5xl:overflow-y-auto">
                  <ResidenceCards
                    residences={floorResidences}
                    areaUnit={config.specs.areaUnit}
                    activeId={activeTarget?.residenceId}
                    onPoint={(id) => pointAt("residenceId", id)}
                    onSelect={(next) =>
                      show(
                        residenceView(next, view.floorId),
                        hotspots.find((hotspot) => hotspot.target.residenceId === next.id)?.position,
                      )
                    }
                  />
                </div>
              </section>
            ) : null}

            {view.kind === "plan" && residence ? (
              <PlanPanel
                config={config}
                index={index}
                residence={residence}
                rooms={roomsOnPlan(rooms, view.planId, residence, index)}
                planId={view.planId}
                activeRoomId={activeTarget?.roomId}
                hasRegions={hotspots.length > 0}
                heading={Heading}
                onBack={() => show({ kind: "residences", floorId: floor?.id })}
                onPlan={(planId) => show({ kind: "plan", residenceId: residence.id, planId, floorId: floor?.id })}
                onPoint={(id) => pointAt("roomId", id)}
                onRoom={openRoom}
                onContact={setContact}
              />
            ) : null}

            {view.kind === "room" && residence && room ? (
              <section>
                <p className="text-sm text-paper/85">{residence.name}</p>
                <Heading className="mt-1 font-serif text-4xl @3xl:text-5xl">{room.name}</Heading>
                <p className="mt-1.5 text-sm text-paper/85">
                  {room.areaSqm
                    ? `${formatArea(room.areaSqm, config.specs.areaUnit)}${config.specs.fictionalNotice ? " (fictional)" : ""}. `
                    : ""}
                  {mode === "panorama" ? "Drag to look all the way around." : "Drag to look around."}
                </p>
                {room.representative && mode === "image_cinematic" ? (
                  <p className="mt-1 max-w-md text-[13px] leading-5 text-paper/85">
                    Representative picture. The {room.name.toLowerCase()} of this home may look different.
                  </p>
                ) : null}
                <RoomStrip rooms={pictured} currentId={room.id} index={index} onSelect={openRoom} />
                <div className="mt-3 flex gap-2 @3xl:hidden">
                  {planButton}
                  {contactButtons}
                </div>
              </section>
            ) : null}

            {view.kind === "amenities" ? (
              <section>
                <Heading className="font-serif text-4xl @3xl:text-5xl">{amenity?.name ?? "Amenities"}</Heading>
                {amenity?.summary ? (
                  <p className="mt-2 max-w-md text-[15px] leading-6 text-paper/90">{amenity.summary}</p>
                ) : null}
                <ul className="pointer-events-auto mt-4 flex gap-2 overflow-x-auto pb-1">
                  {config.amenities.map((entry) => (
                    <li key={entry.id}>
                      <button
                        type="button"
                        aria-pressed={entry.id === amenity?.id}
                        onClick={() => show({ kind: "amenities", amenityId: entry.id })}
                        className={`rounded-sm px-4 py-2.5 text-sm whitespace-nowrap ${entry.id === amenity?.id ? "bg-paper text-ink" : "bg-ink/55"}`}
                      >
                        {entry.name}
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}

            {galleryIndex >= 0 ? (
              <section>
                <Heading className="font-serif text-4xl @3xl:text-5xl">{gallery[galleryIndex]!.title}</Heading>
                <GalleryStepper
                  position={galleryIndex}
                  count={gallery.length}
                  onStep={(next) => show({ kind: "gallery", sceneId: gallery[next]!.id })}
                />
              </section>
            ) : null}
          </Main>
        </div>
      </div>
      {mapOpen ? (
        <MapDialog config={config} index={index} place={place} onGo={show} onClose={() => setMapOpen(false)} />
      ) : null}
      {contact ? (
        <BookingPanel config={config} residence={residence} intent={contact} onClose={() => setContact(null)} />
      ) : null}
    </>
  );
}

/** A panorama or model that could not be drawn is left out, so the other ways of looking remain. */
function withoutFailed(media: SceneMedia | null, failed: string[]): SceneMedia | null {
  return (
    media && {
      ...media,
      panorama: media.panorama && failed.includes(media.panorama.src) ? undefined : media.panorama,
      model: media.model && failed.includes(media.model.src) ? undefined : media.model,
      cinematic: media.cinematic && failed.includes(media.cinematic.src) ? undefined : media.cinematic,
    }
  );
}

function NoPicture({ plan, onReady }: { plan: boolean; onReady: () => void }) {
  useEffect(onReady, [onReady]);
  return (
    <div className="flex h-full items-center justify-center bg-paper text-ink">
      <p className="max-w-xs px-6 text-center text-sm leading-6 text-muted">
        {plan ? "No floor plan has been supplied for this residence." : "There is no picture of this view to show."}
      </p>
    </div>
  );
}

function FeatureCard({ feature, onClose }: { feature: Hotspot; onClose: () => void }) {
  return (
    <div role="status" className="pointer-events-auto mb-5 flex max-w-sm items-start gap-3 rounded-sm bg-paper p-4 text-ink shadow-xl">
      <div className="flex-1">
        <p className="font-serif text-lg leading-tight">{feature.label}</p>
        {feature.detail ? <p className="mt-1.5 text-sm leading-5 text-muted">{feature.detail}</p> : null}
      </div>
      <button type="button" onClick={onClose} aria-label="Close detail" className="-m-2 flex size-9 items-center justify-center">
        <X size={16} />
      </button>
    </div>
  );
}

function GalleryStepper({ position, count, onStep }: { position: number; count: number; onStep: (next: number) => void }) {
  const button = "flex size-11 items-center justify-center rounded-sm bg-ink/55 disabled:opacity-40";
  return (
    <div className="mt-4 flex items-center gap-2">
      <button type="button" disabled={position <= 0} onClick={() => onStep(position - 1)} className={button} aria-label="Previous image">
        <ArrowLeft size={16} />
      </button>
      <button type="button" disabled={position >= count - 1} onClick={() => onStep(position + 1)} className={button} aria-label="Next image">
        <ArrowRight size={16} />
      </button>
      <span className="px-2 text-sm tabular-nums">
        {position + 1} of {count}
      </span>
    </div>
  );
}
