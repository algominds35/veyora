"use client";

import { AnimatePresence, motion } from "framer-motion";
import gsap from "gsap";
import {
  ArrowLeft,
  ArrowRight,
  Expand,
  Menu,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { BookingPanel } from "../components/BookingPanel";
import { HotspotLayer } from "../components/HotspotLayer";
import { SceneStage } from "../components/SceneStage";
import { formatArea, formatAvailability, formatPrice } from "../format";
import { indexShowroom } from "../index-config";
import type { Hotspot, Point, Residence, Room, ShowroomConfig } from "../schema";
import type { ModeSelection } from "../visualization-mode";

type View =
  | { kind: "exterior" }
  | { kind: "floors"; floorId?: string }
  | { kind: "residences"; floorId: string }
  | { kind: "plan"; residenceId: string; planId: string }
  | { kind: "room"; residenceId: string; roomId: string }
  | { kind: "amenities"; amenityId: string };

type ImageCinematicShowroomProps = {
  config: ShowroomConfig;
  modeSelection: ModeSelection;
};

export function ImageCinematicShowroom({
  config,
  modeSelection,
}: ImageCinematicShowroomProps) {
  const index = useMemo(() => indexShowroom(config), [config]);
  const [view, setView] = useState<View>({ kind: "exterior" });
  const [menuOpen, setMenuOpen] = useState(false);
  const [bookingOpen, setBookingOpen] = useState(false);
  const [activeHotspotId, setActiveHotspotId] = useState<string | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const [widePlan, setWidePlan] = useState(false);

  useEffect(() => {
    const media = window.matchMedia("(min-width: 1024px)");
    const update = () => setWidePlan(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  const currentResidence =
    view.kind === "plan" || view.kind === "room"
      ? index.residences.get(view.residenceId)
      : undefined;
  const currentRoom = view.kind === "room" ? index.rooms.get(view.roomId) : undefined;
  const currentFloor =
    view.kind === "residences"
      ? index.floors.get(view.floorId)
      : view.kind === "floors" && view.floorId
        ? index.floors.get(view.floorId)
        : undefined;

  useEffect(() => {
    const node = stageRef.current;
    if (!node || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return;
    }
    gsap.fromTo(
      node,
      { opacity: 0.35, scale: 1.03 },
      { opacity: 1, scale: 1, duration: 0.8, ease: "power2.out" },
    );
  }, [view]);

  function goExterior() {
    setView({ kind: "exterior" });
    setMenuOpen(false);
  }

  function openFloor(floorId: string) {
    setView({ kind: "residences", floorId });
    setMenuOpen(false);
  }

  function openResidence(residence: Residence) {
    const planId = residence.floorPlanIds[0];
    if (!planId) {
      return;
    }
    setView({ kind: "plan", residenceId: residence.id, planId });
    setMenuOpen(false);
  }

  function openRoom(room: Room) {
    setView({ kind: "room", residenceId: room.residenceId, roomId: room.id });
  }

  function handleHotspot(hotspot: Hotspot) {
    setActiveHotspotId(hotspot.id);
    if (hotspot.target.floorId) {
      openFloor(hotspot.target.floorId);
      return;
    }
    if (hotspot.target.roomId) {
      const room = index.rooms.get(hotspot.target.roomId);
      if (room) {
        openRoom(room);
      }
      return;
    }
    if (hotspot.target.sceneId === "scene-floors") {
      setView({ kind: "floors" });
    }
  }

  const media = resolveMedia(view, index, config);
  const roomsForResidence = currentResidence
    ? currentResidence.roomIds
        .map((id) => index.rooms.get(id))
        .filter((room): room is Room => Boolean(room))
    : [];
  const roomIndex = currentRoom
    ? roomsForResidence.findIndex((room) => room.id === currentRoom.id)
    : -1;
  const planView = view.kind === "plan";
  const explorerView = view.kind === "floors" || view.kind === "residences";

  return (
    <div
      data-visualization-mode={modeSelection.mode}
      className={`relative min-h-dvh overflow-x-hidden ${
        planView
          ? "flex flex-col overflow-y-auto bg-paper text-ink md:block md:overflow-hidden"
          : explorerView
            ? "flex flex-col overflow-y-auto bg-ink text-paper lg:block lg:overflow-hidden"
            : "bg-ink text-paper"
      }`}
    >
      <div
        ref={stageRef}
        className={
          planView
            ? "relative h-[34dvh] shrink-0 md:absolute md:top-24 md:right-4 md:bottom-14 md:left-[348px] md:h-auto"
            : explorerView
              ? "relative h-[28dvh] shrink-0 md:h-[34dvh] lg:absolute lg:inset-0 lg:h-auto"
              : "absolute inset-0"
        }
      >
        {media ? (
          <SceneStage
            src={media.src}
            alt={media.alt}
            fit={view.kind === "plan" ? "contain" : "cover"}
            align={view.kind === "plan" && !widePlan ? "start" : "center"}
            focalPoint={media.focalPoint}
            className={`h-full w-full ${planView ? "bg-paper" : ""}`}
          >
            {(box, container) =>
              media.hotspots.length > 0 ? (
                <HotspotLayer
                  hotspots={media.hotspots}
                  box={box}
                  container={container}
                  activeId={activeHotspotId}
                  onSelect={handleHotspot}
                />
              ) : null
            }
          </SceneStage>
        ) : (
          <div className="flex h-full items-center justify-center bg-paper text-ink">
            Scene media is unavailable.
          </div>
        )}
        {planView ? null : (
          <>
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[rgba(22,18,14,0.72)] via-[rgba(22,18,14,0.28)] to-transparent" />
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[rgba(22,18,14,0.9)] via-[rgba(22,18,14,0.34)] to-[rgba(22,18,14,0.38)]" />
          </>
        )}
      </div>

      <header className={`relative z-20 flex items-start justify-between gap-4 px-4 py-4 md:px-8 md:py-6 ${planView || explorerView ? "order-first" : ""} ${planView ? "bg-paper/90" : explorerView ? "bg-ink/80 lg:bg-transparent" : ""}`}>
        <div>
          <p className="text-[11px] tracking-[0.28em] uppercase">{config.branding.wordmark}</p>
          <p className={`mt-1 text-xs ${planView ? "text-muted" : "text-paper/70"}`}>{config.specs.fictionalNotice}</p>
        </div>
        <nav className="hidden items-center gap-6 text-xs tracking-[0.18em] uppercase md:flex">
          <button type="button" onClick={goExterior}>
            Residence
          </button>
          <button type="button" onClick={() => setView({ kind: "floors" })}>
            Floors
          </button>
          <button
            type="button"
            onClick={() =>
              setView({ kind: "amenities", amenityId: config.amenities[0]?.id ?? "" })
            }
          >
            Amenities
          </button>
          <button type="button" onClick={() => setBookingOpen(true)}>
            Book viewing
          </button>
        </nav>
        <button
          type="button"
          className="md:hidden"
          onClick={() => setMenuOpen((open) => !open)}
          aria-label={menuOpen ? "Close menu" : "Open menu"}
        >
          {menuOpen ? <X size={22} /> : <Menu size={22} />}
        </button>
      </header>

      <AnimatePresence>
        {menuOpen ? (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="absolute top-16 right-4 z-30 grid min-w-48 gap-3 border border-white/15 bg-[rgba(22,18,14,0.94)] p-4 text-sm tracking-[0.14em] text-paper uppercase md:hidden"
          >
            <button type="button" onClick={goExterior}>
              Residence
            </button>
            <button type="button" onClick={() => { setView({ kind: "floors" }); setMenuOpen(false); }}>
              Floors
            </button>
            <button
              type="button"
              onClick={() => {
                setView({ kind: "amenities", amenityId: config.amenities[0]?.id ?? "" });
                setMenuOpen(false);
              }}
            >
              Amenities
            </button>
            <button type="button" onClick={() => { setBookingOpen(true); setMenuOpen(false); }}>
              Book viewing
            </button>
          </motion.div>
        ) : null}
      </AnimatePresence>

      <main className={`pointer-events-none relative z-10 flex flex-col px-4 pb-5 md:px-8 md:pb-8 ${
        planView
          ? "min-h-0 flex-1 justify-start overflow-y-auto pt-3 md:min-h-[calc(100dvh-5.5rem)] md:justify-start md:overflow-visible md:pt-6 lg:justify-end lg:pt-0"
          : explorerView
            ? "min-h-0 flex-1 justify-start overflow-y-auto pt-4 lg:min-h-[calc(100dvh-5.5rem)] lg:justify-end lg:overflow-visible lg:pt-0"
            : "min-h-[calc(100dvh-5.5rem)] justify-end"
      }`}>
        {view.kind === "exterior" ? (
          <section className="pointer-events-auto max-w-xl">
            <p className="text-xs tracking-[0.22em] text-copper-soft uppercase">
              {config.specs.locationLabel}
            </p>
            <h1 className="mt-3 font-serif text-5xl leading-[0.95] md:text-7xl">
              {config.branding.displayName}
            </h1>
            <p className="mt-4 max-w-md text-sm leading-7 text-paper/90 md:text-base">
              {config.description}
            </p>
            <dl className="mt-5 flex flex-wrap gap-x-8 gap-y-3 text-xs tracking-[0.12em] uppercase">
              <div className="min-w-[7.5rem]">
                <dt className="text-paper/55">Residences</dt>
                <dd className="mt-1">{config.specs.residenceCount}</dd>
              </div>
              <div className="min-w-[7.5rem]">
                <dt className="text-paper/55">Building</dt>
                <dd className="mt-1">{config.specs.buildingCount}</dd>
              </div>
              <div className="min-w-[7.5rem]">
                <dt className="text-paper/55">Status</dt>
                <dd className="mt-1">{config.specs.completionLabel}</dd>
              </div>
            </dl>
            <div className="mt-6 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => setView({ kind: "floors" })}
                className="bg-copper px-5 py-3 text-xs tracking-[0.18em] uppercase"
              >
                Explore residences
              </button>
              <button
                type="button"
                onClick={() => setBookingOpen(true)}
                className="border border-paper/40 px-5 py-3 text-xs tracking-[0.18em] uppercase"
              >
                Book viewing
              </button>
              {config.contact.whatsapp ? (
                <a
                  href={`https://wa.me/${config.contact.whatsapp}`}
                  className="border border-paper/40 px-5 py-3 text-xs tracking-[0.18em] uppercase"
                >
                  WhatsApp
                </a>
              ) : null}
            </div>
          </section>
        ) : null}

        {view.kind === "floors" || view.kind === "residences" ? (
          <section className="grid gap-4 md:grid-cols-[minmax(0,1fr)_320px] md:items-end">
            <div className="pointer-events-auto max-w-lg">
              <button
                type="button"
                onClick={goExterior}
                className="mb-4 inline-flex items-center gap-2 text-xs tracking-[0.16em] uppercase"
              >
                <ArrowLeft size={14} /> Exterior
              </button>
              <h2 className="font-serif text-3xl md:text-4xl lg:text-5xl">
                {view.kind === "floors" ? "Choose a floor" : currentFloor?.label}
              </h2>
              {view.kind === "floors" ? (
                <p className="mt-3 text-sm leading-6 text-paper/75">
                  Floor plates on this facade are flagged for review and are not selectable here.
                  Choose a floor from the list.
                </p>
              ) : (
                <p className="mt-3 text-sm leading-6 text-paper/75">
                  Select a residence to open its floor plan.
                </p>
              )}
            </div>
            <aside className="pointer-events-auto border border-white/15 bg-[rgba(22,18,14,0.72)] p-4 backdrop-blur-md">
              {view.kind === "floors" ? (
                <ul className="grid gap-2">
                  {config.floors
                    .slice()
                    .sort((a, b) => b.level - a.level)
                    .map((floor) => (
                      <li key={floor.id}>
                        <button
                          type="button"
                          onClick={() => openFloor(floor.id)}
                          className="flex w-full items-center justify-between border border-white/10 px-3 py-3 text-left text-sm"
                        >
                          <span>{floor.label}</span>
                          <span className="text-paper/60">
                            {floor.residenceIds.length}{" "}
                            {floor.residenceIds.length === 1 ? "residence" : "residences"}
                          </span>
                        </button>
                      </li>
                    ))}
                </ul>
              ) : (
                <ul className="grid gap-2">
                  {(currentFloor?.residenceIds ?? []).map((residenceId) => {
                    const residence = index.residences.get(residenceId);
                    if (!residence) {
                      return null;
                    }
                    return (
                      <li key={residence.id}>
                        <button
                          type="button"
                          onClick={() => openResidence(residence)}
                          className="w-full border border-white/10 px-3 py-3 text-left"
                        >
                          <div className="flex items-center justify-between gap-3">
                            <span className="font-serif text-xl">{residence.unitNumber}</span>
                            <span className="text-[11px] tracking-[0.14em] uppercase">
                              {formatAvailability(residence.availability)}
                            </span>
                          </div>
                          <p className="mt-1 text-xs text-paper/70">
                            {residence.bedrooms} bedrooms · {formatArea(residence.interiorSqm)}
                            {formatPrice(residence) ? ` · ${formatPrice(residence)}` : ""}
                          </p>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </aside>
          </section>
        ) : null}

        {view.kind === "plan" && currentResidence ? (
          <section className="grid gap-4 md:grid-cols-[280px_minmax(0,1fr)] md:items-end">
            <aside className="pointer-events-auto max-h-none overflow-visible border border-[var(--line)] bg-[rgba(243,238,228,0.96)] p-3 text-ink md:max-h-[calc(100dvh-8rem)] md:overflow-y-auto md:p-4">
              <button
                type="button"
                onClick={() => setView({ kind: "residences", floorId: currentResidence.floorId })}
                className="mb-3 inline-flex items-center gap-2 text-xs tracking-[0.16em] uppercase"
              >
                <ArrowLeft size={14} /> Residences
              </button>
              <p className="text-xs tracking-[0.18em] text-copper uppercase">{currentResidence.typeLabel}</p>
              <h2 className="mt-2 font-serif text-2xl md:text-3xl">{currentResidence.name}</h2>
              <p className="mt-2 text-sm text-muted">
                {currentResidence.bedrooms} bedrooms · {currentResidence.bathrooms} bathrooms ·{" "}
                {formatArea(currentResidence.interiorSqm)}
              </p>
              <p className="mt-1 text-sm">{formatAvailability(currentResidence.availability)}</p>
              {formatPrice(currentResidence) ? (
                <p className="mt-1 text-sm">{formatPrice(currentResidence)} fictional asking price</p>
              ) : null}
              {currentResidence.floorPlanIds.length > 1 ? (
                <div className="mt-4 flex gap-2">
                  {currentResidence.floorPlanIds.map((planId) => {
                    const plan = index.floorPlans.get(planId);
                    return (
                      <button
                        key={planId}
                        type="button"
                        onClick={() => setView({ kind: "plan", residenceId: currentResidence.id, planId })}
                        className={`border px-3 py-2 text-xs tracking-[0.12em] uppercase ${
                          view.planId === planId ? "border-copper bg-copper text-paper" : "border-[var(--line)]"
                        }`}
                      >
                        {plan?.levelLabel}
                      </button>
                    );
                  })}
                </div>
              ) : null}
              <ul className="mt-4 grid gap-2 pb-2">
                {roomsForResidence.map((room) => (
                  <li key={room.id}>
                    <button
                      type="button"
                      onClick={() => openRoom(room)}
                      className="w-full border border-[var(--line)] px-3 py-2 text-left text-sm"
                    >
                      {room.name}
                    </button>
                  </li>
                ))}
              </ul>
              <button
                type="button"
                onClick={() => setBookingOpen(true)}
                className="mt-4 w-full bg-copper px-4 py-3 text-xs tracking-[0.16em] text-paper uppercase"
              >
                Book viewing
              </button>
              <p className="mt-3 hidden text-[11px] leading-5 tracking-[0.12em] text-muted uppercase md:block">
                Select a room on the plan. Hotspots stay aligned when the viewport changes.
              </p>
            </aside>
          </section>
        ) : null}

        {view.kind === "room" && currentResidence && currentRoom ? (
          <section className="pointer-events-auto flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <div>
              <button
                type="button"
                onClick={() =>
                  setView({
                    kind: "plan",
                    residenceId: currentResidence.id,
                    planId: currentResidence.floorPlanIds[0] ?? "",
                  })
                }
                className="mb-3 inline-flex items-center gap-2 text-xs tracking-[0.16em] uppercase"
              >
                <ArrowLeft size={14} /> Floor plan
              </button>
              <p className="text-xs tracking-[0.18em] text-copper-soft uppercase">
                {currentResidence.unitNumber}
              </p>
              <h2 className="mt-2 font-serif text-4xl md:text-5xl">{currentRoom.name}</h2>
              {currentRoom.areaSqm ? (
                <p className="mt-2 text-sm text-paper/75">{formatArea(currentRoom.areaSqm)} fictional area</p>
              ) : null}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={roomIndex <= 0}
                onClick={() => {
                  const previous = roomsForResidence[roomIndex - 1];
                  if (previous) openRoom(previous);
                }}
                className="border border-paper/30 p-3 disabled:opacity-40"
                aria-label="Previous room"
              >
                <ArrowLeft size={16} />
              </button>
              <span className="px-2 text-xs tracking-[0.16em] uppercase">
                {roomIndex + 1} / {roomsForResidence.length}
              </span>
              <button
                type="button"
                disabled={roomIndex >= roomsForResidence.length - 1}
                onClick={() => {
                  const next = roomsForResidence[roomIndex + 1];
                  if (next) openRoom(next);
                }}
                className="border border-paper/30 p-3 disabled:opacity-40"
                aria-label="Next room"
              >
                <ArrowRight size={16} />
              </button>
              <button
                type="button"
                onClick={() => {
                  void document.documentElement.requestFullscreen?.();
                }}
                className="border border-paper/30 p-3"
                aria-label="Fullscreen"
              >
                <Expand size={16} />
              </button>
              <button
                type="button"
                onClick={() => setBookingOpen(true)}
                className="bg-copper px-4 py-3 text-xs tracking-[0.16em] uppercase"
              >
                Book viewing
              </button>
            </div>
          </section>
        ) : null}

        {view.kind === "amenities" ? (
          <section className="grid gap-4 md:grid-cols-[minmax(0,1fr)_300px] md:items-end">
            <div className="pointer-events-auto">
              <button
                type="button"
                onClick={goExterior}
                className="mb-3 inline-flex items-center gap-2 text-xs tracking-[0.16em] uppercase"
              >
                <ArrowLeft size={14} /> Exterior
              </button>
              <h2 className="font-serif text-4xl md:text-5xl">
                {index.amenities.get(view.amenityId)?.name ?? "Amenities"}
              </h2>
              <p className="mt-3 max-w-md text-sm leading-6 text-paper/75">
                {index.amenities.get(view.amenityId)?.summary}
              </p>
            </div>
            <aside className="pointer-events-auto border border-white/15 bg-[rgba(22,18,14,0.72)] p-4 backdrop-blur-md">
              <ul className="grid gap-2">
                {config.amenities.map((amenity) => (
                  <li key={amenity.id}>
                    <button
                      type="button"
                      onClick={() => setView({ kind: "amenities", amenityId: amenity.id })}
                      className="w-full border border-white/10 px-3 py-3 text-left text-sm"
                    >
                      {amenity.name}
                    </button>
                  </li>
                ))}
              </ul>
            </aside>
          </section>
        ) : null}

      </main>

      {bookingOpen ? (
        <BookingPanel
          config={config}
          residence={currentResidence}
          onClose={() => setBookingOpen(false)}
        />
      ) : null}
    </div>
  );
}

function resolveMedia(
  view: View,
  index: ReturnType<typeof indexShowroom>,
  config: ShowroomConfig,
): { src: string; alt: string; hotspots: Hotspot[]; focalPoint?: Point } | null {
  if (view.kind === "exterior") {
    const scene = index.scenes.get(config.entrySceneId);
    const asset = scene?.mediaAssetId ? index.assets.get(scene.mediaAssetId) : undefined;
    return asset
      ? { src: asset.src, alt: asset.alt, hotspots: scene?.hotspots ?? [], focalPoint: asset.focalPoint }
      : null;
  }

  if (view.kind === "floors" || view.kind === "residences") {
    const scene = index.scenes.get("scene-floors");
    const asset = scene?.mediaAssetId ? index.assets.get(scene.mediaAssetId) : undefined;
    return asset
      ? {
          src: asset.src,
          alt: asset.alt,
          hotspots: view.kind === "floors" ? (scene?.hotspots ?? []) : [],
          focalPoint: asset.focalPoint,
        }
      : null;
  }

  if (view.kind === "plan") {
    const plan = index.floorPlans.get(view.planId);
    const scene = plan ? index.scenes.get(plan.sceneId) : undefined;
    const asset = plan ? index.assets.get(plan.assetId) : undefined;
    return asset
      ? { src: asset.src, alt: asset.alt, hotspots: scene?.hotspots ?? [], focalPoint: asset.focalPoint }
      : null;
  }

  if (view.kind === "room") {
    const room = index.rooms.get(view.roomId);
    const scene = room ? index.scenes.get(room.sceneId) : undefined;
    const asset = scene?.mediaAssetId ? index.assets.get(scene.mediaAssetId) : undefined;
    return asset ? { src: asset.src, alt: asset.alt, hotspots: [], focalPoint: asset.focalPoint } : null;
  }

  const amenity = index.amenities.get(view.amenityId);
  const asset = amenity ? index.assets.get(amenity.assetId) : undefined;
  return asset ? { src: asset.src, alt: asset.alt, hotspots: [], focalPoint: asset.focalPoint } : null;
}
