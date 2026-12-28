"use client";

import { ArrowLeft, ArrowRight } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BookingPanel, hasContact, whatsappUrl } from "../components/BookingPanel";
import { BackButton, FloorList, FloorSwitcher, ResidenceCards } from "../components/BuildingPanels";
import { HotspotLabels, HotspotRegions, type HotspotCaption } from "../components/HotspotLayer";
import { PlanInset } from "../components/PlanInset";
import { PlanPanel } from "../components/PlanPanel";
import type { StageFrame } from "../components/SceneStage";
import { SceneTransition } from "../components/SceneTransition";
import { ShowroomHeader } from "../components/ShowroomHeader";
import { floorSummary, formatArea } from "../format";
import { projectNormalizedPoint } from "../geometry";
import { indexShowroom } from "../index-config";
import {
  galleryScenes,
  hasFloorRegions,
  hotspotView,
  mediaForView,
  planForRoom,
  residenceEntryView,
  residencesForView,
  residenceView,
  roomHasImage,
  roomsOnPlan,
  upcomingImages,
  type View,
} from "../navigation";
import type { Hotspot, Point, Room, ShowroomConfig } from "../schema";
import type { ModeSelection } from "../visualization-mode";

type ImageCinematicShowroomProps = {
  config: ShowroomConfig;
  modeSelection: ModeSelection;
  embedded: boolean;
  fullscreen: boolean;
  onToggleFullscreen: () => void;
};

const CENTER: Point = { x: 0.5, y: 0.5 };

export function ImageCinematicShowroom({
  config,
  modeSelection,
  embedded,
  fullscreen,
  onToggleFullscreen,
}: ImageCinematicShowroomProps) {
  const index = useMemo(() => indexShowroom(config), [config]);
  const [view, setView] = useState<View>({ kind: "exterior" });
  const [bookingOpen, setBookingOpen] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [origin, setOrigin] = useState<Point>(CENTER);
  const [wide, setWide] = useState(false);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<StageFrame | null>(null);
  const keepFrame = useCallback((frame: StageFrame) => {
    frameRef.current = frame;
  }, []);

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

  const media = mediaForView(view, config, index);
  const hotspots = media?.hotspots ?? [];
  const activeTarget = hotspots.find((hotspot) => hotspot.id === activeId)?.target;
  const residence =
    view.kind === "plan" || view.kind === "room" ? index.residences.get(view.residenceId) : undefined;
  const room = view.kind === "room" ? index.rooms.get(view.roomId) : undefined;
  const floor = view.kind === "residences" && view.floorId ? index.floors.get(view.floorId) : undefined;
  const rooms = (residence?.roomIds ?? []).flatMap((id) => index.rooms.get(id) ?? []);
  const pictured = rooms.filter((entry) => roomHasImage(entry, index));
  const roomIndex = pictured.findIndex((entry) => entry.id === room?.id);
  const roomPlan = room ? planForRoom(room, index) : null;
  const gallery = galleryScenes(config);
  const galleryIndex = view.kind === "gallery" ? gallery.findIndex((scene) => scene.id === view.sceneId) : -1;
  const amenity = view.kind === "amenities" ? index.amenities.get(view.amenityId) : undefined;
  const residenceEntry = residenceEntryView(config);
  const firstAmenityId = config.amenities[0]?.id;
  const canBook = hasContact(config);
  const floorRegions = hasFloorRegions(config);

  const planView = view.kind === "plan";
  const buildingView = view.kind === "exterior" || view.kind === "floors" || view.kind === "residences";
  const Title = embedded ? "h3" : "h1";
  const Heading = embedded ? "h4" : "h2";
  const Main = embedded ? "div" : "main";

  /** `toward` is a point on the current picture that the camera moves into. */
  function show(next: View, toward?: Point) {
    const frame = frameRef.current;
    if (toward && frame && frame.container.width > 0) {
      const point = projectNormalizedPoint(toward, frame.box);
      setOrigin({ x: point.x / frame.container.width, y: point.y / frame.container.height });
    } else {
      setOrigin(CENTER);
    }
    setActiveId(null);
    setView(next);
  }

  function selectHotspot(hotspot: Hotspot) {
    const next = hotspotView(hotspot, config, index);
    if (next) {
      show(next, hotspot.position);
    }
  }

  function openRoom(next: Room) {
    const toward = hotspots.find((hotspot) => hotspot.target.roomId === next.id);
    show({ kind: "room", residenceId: next.residenceId, roomId: next.id }, toward?.position);
  }

  function pointAt(key: "floorId" | "residenceId" | "roomId", id: string | null) {
    setActiveId(id ? (hotspots.find((hotspot) => hotspot.target[key] === id)?.id ?? null) : null);
  }

  function caption(hotspot: Hotspot): HotspotCaption {
    if (hotspot.kind === "floor" && hotspot.target.floorId) {
      const target = index.floors.get(hotspot.target.floorId);
      return {
        title: target?.label ?? hotspot.label,
        detail: floorSummary(residencesForView(config, index, hotspot.target.floorId)),
        marker: target ? String(target.level) : undefined,
      };
    }
    const target = hotspot.kind === "residence" ? index.residences.get(hotspot.target.residenceId ?? "") : undefined;
    return target
      ? { title: target.name, availability: target.availability, marker: target.unitNumber }
      : { title: hotspot.label };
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
    ...(canBook ? [{ label: "Book viewing", current: false, onSelect: () => setBookingOpen(true) }] : []),
  ];

  const specs = [
    { label: "Residences", value: config.specs.residenceCount },
    { label: "Buildings", value: config.specs.buildingCount },
    { label: "Completion", value: config.specs.completionLabel },
  ].filter((spec) => spec.value !== undefined);

  const floorSwitcher =
    floor && config.floors.length > 1 ? (
      <FloorSwitcher
        floors={config.floors}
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
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-80 bg-gradient-to-t from-ink/80 to-transparent" />
      )}
    </>
  );

  return (
    <>
      <div
        ref={scrollerRef}
        className={`h-full overflow-x-hidden overflow-y-auto ${buildingView || planView ? "bg-paper" : "bg-ink"}`}
      >
        <div
          data-visualization-mode={modeSelection.mode}
          data-view={view.kind}
          className="relative flex min-h-full flex-col @5xl:block"
        >
          <div
            className={
              planView
                ? "relative mt-16 h-[min(48cqh,76cqw)] shrink-0 @5xl:absolute @5xl:top-20 @5xl:right-8 @5xl:bottom-6 @5xl:left-[23rem] @5xl:mt-0 @5xl:h-auto"
                : buildingView
                  ? "relative mt-16 h-[46cqh] shrink-0 overflow-hidden @5xl:absolute @5xl:inset-0 @5xl:mt-0 @5xl:h-auto"
                  : "absolute inset-0 overflow-hidden"
            }
          >
            <SceneTransition
              media={media}
              origin={origin}
              plan={planView}
              align="center"
              focusAnchor={wide ? { x: 0.5, y: 0.42 } : CENTER}
              // A phone is too narrow to come closer and still show a whole floor.
              focusCoverage={wide ? 0.94 : 1.25}
              pannable={!planView && !buildingView}
              onFrame={keepFrame}
              overlay={
                <HotspotRegions
                  hotspots={hotspots}
                  activeId={activeId}
                  onActivate={setActiveId}
                  onSelect={selectHotspot}
                  spotlight={media?.focus}
                  tone={planView ? "plan" : "photo"}
                />
              }
            >
              {(frame, still) => (
                <>
                  {shade}
                  <HotspotLabels
                    hotspots={hotspots}
                    activeId={activeId}
                    onActivate={setActiveId}
                    onSelect={selectHotspot}
                    frame={frame}
                    still={still}
                    caption={caption}
                  />
                </>
              )}
            </SceneTransition>
            {media ? null : shade}
          </div>

          <ShowroomHeader
            wordmark={config.branding.wordmark}
            notice={config.specs.fictionalNotice}
            items={navigation}
            onHome={() => show({ kind: "exterior" })}
            onPaper={planView || (buildingView && !wide)}
            fullscreen={fullscreen}
            onToggleFullscreen={onToggleFullscreen}
          />

          {wide && floorSwitcher ? (
            <div className="absolute top-1/2 right-8 z-10 -translate-y-1/2">{floorSwitcher}</div>
          ) : null}

          {/* Only the controls take clicks, so the building stays clickable between them. */}
          <Main
            className={
              buildingView
                ? "relative z-10 px-4 py-5 text-ink @3xl:px-8 @5xl:pointer-events-none @5xl:absolute @5xl:inset-x-0 @5xl:bottom-0 @5xl:py-8 @5xl:text-paper"
                : planView
                  ? "relative z-10 @5xl:static"
                  : "pointer-events-none absolute inset-x-0 bottom-0 z-10 px-4 py-5 text-paper @3xl:px-8 @3xl:py-8"
            }
          >
            {view.kind === "exterior" ? (
              <section className="@5xl:max-w-md">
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
                  {canBook ? (
                    <button
                      type="button"
                      onClick={() => setBookingOpen(true)}
                      className="rounded-sm border border-current/40 px-5 py-3"
                    >
                      Book viewing
                    </button>
                  ) : null}
                  {config.contact.whatsapp ? (
                    <a href={whatsappUrl(config)} className="rounded-sm border border-current/40 px-5 py-3">
                      WhatsApp
                    </a>
                  ) : null}
                </div>
                {floorRegions ? (
                  <p className="mt-4 text-sm opacity-85">Select any floor on the building to look inside.</p>
                ) : null}
              </section>
            ) : null}

            {view.kind === "floors" ? (
              <section className="@5xl:flex @5xl:items-end @5xl:justify-between @5xl:gap-8">
                <div className="@5xl:max-w-sm @5xl:[&>button]:pointer-events-auto">
                  <BackButton onClick={() => show({ kind: "exterior" })}>Overview</BackButton>
                  <Heading className="mt-2 font-serif text-4xl @5xl:text-5xl">Choose a floor</Heading>
                  <p className="mt-2 text-[15px] leading-6 opacity-85">
                    {floorRegions
                      ? "Select a floor on the building, or choose one from the list."
                      : "Choose a floor from the list to see its residences."}
                  </p>
                </div>
                <div className="mt-4 rounded-sm border border-[var(--line)] bg-paper text-ink @5xl:pointer-events-auto @5xl:mt-0 @5xl:max-h-[calc(100cqh-9rem)] @5xl:w-80 @5xl:shrink-0 @5xl:overflow-y-auto @5xl:border-0 @5xl:shadow-xl">
                  <FloorList
                    config={config}
                    index={index}
                    activeFloorId={activeTarget?.floorId}
                    onPoint={(id) => pointAt("floorId", id)}
                    onSelect={(floorId) => show({ kind: "residences", floorId })}
                  />
                </div>
              </section>
            ) : null}

            {view.kind === "residences" ? (
              <section>
                <div className="@5xl:[&>button]:pointer-events-auto">
                  <BackButton onClick={() => show(floor ? { kind: "floors" } : { kind: "exterior" })}>
                    {floor ? "All floors" : "Overview"}
                  </BackButton>
                  <Heading className="mt-2 font-serif text-4xl @5xl:text-5xl">
                    {floor?.label ?? "All residences"}
                  </Heading>
                </div>
                {wide ? null : <div className="my-4">{floorSwitcher}</div>}
                <div className="mt-4 @5xl:pointer-events-auto @5xl:max-h-[60cqh] @5xl:w-fit @5xl:max-w-full @5xl:overflow-y-auto">
                  <ResidenceCards
                    residences={residencesForView(config, index, view.floorId)}
                    areaUnit={config.specs.areaUnit}
                    activeId={activeTarget?.residenceId}
                    onPoint={(id) => pointAt("residenceId", id)}
                    onSelect={(next) =>
                      show(
                        residenceView(next),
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
                onBack={() => show({ kind: "residences", floorId: residence.floorId })}
                onPlan={(planId) => show({ kind: "plan", residenceId: residence.id, planId })}
                onPoint={(id) => pointAt("roomId", id)}
                onRoom={openRoom}
                onBook={canBook ? () => setBookingOpen(true) : undefined}
              />
            ) : null}

            {view.kind === "room" && residence && room ? (
              <section className="flex flex-wrap items-end justify-between gap-4 [&_a]:pointer-events-auto [&_button]:pointer-events-auto [&_polygon]:pointer-events-auto">
                <div>
                  <p className="text-sm text-paper/85">{residence.name}</p>
                  <Heading className="mt-1 font-serif text-4xl @3xl:text-6xl">{room.name}</Heading>
                  <p className="mt-1.5 text-sm text-paper/85">
                    {room.areaSqm
                      ? `${formatArea(room.areaSqm, config.specs.areaUnit)}${config.specs.fictionalNotice ? " (fictional)" : ""}. `
                      : ""}
                    Drag to look around.
                  </p>
                  {pictured.length > 1 ? (
                    <Stepper
                      position={roomIndex}
                      count={pictured.length}
                      noun="room"
                      onStep={(next) => openRoom(pictured[next]!)}
                    />
                  ) : null}
                </div>
                <div className="flex items-end gap-2 @3xl:flex-col">
                  {roomPlan ? (
                    <PlanInset
                      index={index}
                      plan={roomPlan.plan}
                      room={room}
                      onPlan={() => show({ kind: "plan", residenceId: residence.id, planId: roomPlan.plan.id })}
                      onHotspot={selectHotspot}
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={() => show(residenceView(residence))}
                      className="rounded-sm bg-paper px-4 py-3 text-sm text-ink"
                    >
                      Residence details
                    </button>
                  )}
                  {canBook ? (
                    <button
                      type="button"
                      onClick={() => setBookingOpen(true)}
                      className="min-h-11 w-32 rounded-sm bg-accent text-sm @3xl:w-56"
                    >
                      Book viewing
                    </button>
                  ) : null}
                </div>
              </section>
            ) : null}

            {view.kind === "amenities" ? (
              <section className="[&_button]:pointer-events-auto">
                <Heading className="font-serif text-4xl @3xl:text-6xl">{amenity?.name ?? "Amenities"}</Heading>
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
              <section className="[&_button]:pointer-events-auto">
                <Heading className="font-serif text-4xl @3xl:text-6xl">{gallery[galleryIndex]!.title}</Heading>
                <Stepper
                  position={galleryIndex}
                  count={gallery.length}
                  noun="image"
                  onStep={(next) => show({ kind: "gallery", sceneId: gallery[next]!.id })}
                />
              </section>
            ) : null}
          </Main>
        </div>
      </div>
      {bookingOpen ? (
        <BookingPanel config={config} residence={residence} onClose={() => setBookingOpen(false)} />
      ) : null}
    </>
  );
}

function Stepper({
  position,
  count,
  noun,
  onStep,
}: {
  position: number;
  count: number;
  noun: "room" | "image";
  onStep: (next: number) => void;
}) {
  const button = "flex size-11 items-center justify-center rounded-sm bg-ink/55 disabled:opacity-40";
  return (
    <div className="mt-4 flex items-center gap-2">
      <button
        type="button"
        disabled={position <= 0}
        onClick={() => onStep(position - 1)}
        className={button}
        aria-label={`Previous ${noun}`}
      >
        <ArrowLeft size={16} />
      </button>
      <button
        type="button"
        disabled={position >= count - 1}
        onClick={() => onStep(position + 1)}
        className={button}
        aria-label={`Next ${noun}`}
      >
        <ArrowRight size={16} />
      </button>
      <span className="px-2 text-sm tabular-nums">
        {position + 1} of {count}
      </span>
    </div>
  );
}
