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
import { BookingPanel, hasContact, whatsappUrl } from "../components/BookingPanel";
import { HotspotLayer } from "../components/HotspotLayer";
import { SceneStage } from "../components/SceneStage";
import { formatArea, formatAvailability, formatPrice, residenceFacts } from "../format";
import { indexShowroom } from "../index-config";
import {
  galleryScenes,
  hasUnplacedResidences,
  hotspotView,
  mediaForView,
  residenceEntryView,
  roomHasImage,
  residencesForView,
  residenceView,
  type View,
} from "../navigation";
import type { Hotspot, Residence, Room, ShowroomConfig } from "../schema";
import type { ModeSelection } from "../visualization-mode";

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
    view.kind === "residences" && view.floorId ? index.floors.get(view.floorId) : undefined;
  const canBook = hasContact(config);
  const fictional = Boolean(config.specs.fictionalNotice);
  const residenceEntry = residenceEntryView(config);
  const firstAmenityId = config.amenities[0]?.id;
  const gallery = useMemo(() => galleryScenes(config), [config]);
  const galleryIndex =
    view.kind === "gallery" ? gallery.findIndex((scene) => scene.id === view.sceneId) : -1;
  const { areaUnit } = config.specs;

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

  function show(next: View) {
    setView(next);
    setMenuOpen(false);
  }

  function goExterior() {
    show({ kind: "exterior" });
  }

  function openBooking() {
    setBookingOpen(true);
    setMenuOpen(false);
  }

  function openResidence(residence: Residence) {
    show(residenceView(residence));
  }

  function openRoom(room: Room) {
    show({ kind: "room", residenceId: room.residenceId, roomId: room.id });
  }

  function handleHotspot(hotspot: Hotspot) {
    setActiveHotspotId(hotspot.id);
    const next = hotspotView(hotspot, config, index);
    if (next) {
      show(next);
    }
  }

  const navigation = [
    { label: "Overview", onSelect: goExterior },
    ...(residenceEntry
      ? [{ label: "Residences", onSelect: () => show(residenceEntry) }]
      : []),
    ...(firstAmenityId
      ? [
          {
            label: "Amenities",
            onSelect: () => show({ kind: "amenities", amenityId: firstAmenityId }),
          },
        ]
      : []),
    ...(gallery[0]
      ? [
          {
            label: "Gallery",
            onSelect: () => show({ kind: "gallery", sceneId: gallery[0]!.id }),
          },
        ]
      : []),
    ...(canBook ? [{ label: "Book viewing", onSelect: openBooking }] : []),
  ];

  const media = mediaForView(view, config, index);
  const roomsForResidence = currentResidence
    ? currentResidence.roomIds
        .map((id) => index.rooms.get(id))
        .filter((room): room is Room => Boolean(room))
    : [];
  const pictured = roomsForResidence.filter((room) => roomHasImage(room, index));
  const roomIndex = currentRoom ? pictured.findIndex((room) => room.id === currentRoom.id) : -1;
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
            blend={planView}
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
            <p className="max-w-xs px-6 text-center text-sm leading-6 text-muted">
              {planView
                ? "No floor plan has been supplied for this residence."
                : "No image has been supplied for this view."}
            </p>
          </div>
        )}
        {planView ? null : (
          <>
            {view.kind === "exterior" || explorerView ? (
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-ink/70 via-ink/20 to-transparent" />
            ) : null}
            <div
              className={`pointer-events-none absolute inset-0 bg-gradient-to-t ${
                view.kind === "exterior" || explorerView
                  ? "from-ink/90 via-ink/25 to-ink/35"
                  : "from-ink/85 via-ink/5 via-45% to-ink/40"
              }`}
            />
          </>
        )}
      </div>

      <header className={`relative z-20 flex items-start justify-between gap-4 px-4 py-4 md:px-8 md:py-6 ${planView || explorerView ? "order-first" : ""} ${planView ? "bg-paper/90" : explorerView ? "bg-ink/80 lg:bg-transparent" : ""}`}>
        <div>
          <p className="text-[11px] tracking-[0.28em] uppercase">{config.branding.wordmark}</p>
          {config.specs.fictionalNotice ? (
            <p className={`mt-1 text-xs ${planView ? "text-muted" : "text-paper/70"}`}>
              {config.specs.fictionalNotice}
            </p>
          ) : null}
        </div>
        <nav className="hidden items-center gap-6 text-xs tracking-[0.18em] uppercase md:flex">
          {navigation.map((item) => (
            <button key={item.label} type="button" onClick={item.onSelect}>
              {item.label}
            </button>
          ))}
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
            className="absolute top-16 right-4 z-30 grid min-w-48 gap-3 border border-white/15 bg-ink/94 p-4 text-sm tracking-[0.14em] text-paper uppercase md:hidden"
          >
            {navigation.map((item) => (
              <button key={item.label} type="button" onClick={item.onSelect}>
                {item.label}
              </button>
            ))}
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
            {config.specs.locationLabel ? (
              <p className="text-xs tracking-[0.22em] text-accent-soft uppercase">
                {config.specs.locationLabel}
              </p>
            ) : null}
            <h1 className="mt-3 font-serif text-5xl leading-[0.95] md:text-7xl">
              {config.branding.displayName}
            </h1>
            {config.description ? (
              <p className="mt-4 max-w-md text-sm leading-7 text-paper/90 md:text-base">
                {config.description}
              </p>
            ) : null}
            <dl className="mt-5 flex flex-wrap gap-x-8 gap-y-3 text-xs tracking-[0.12em] uppercase">
              {[
                { label: "Residences", value: config.specs.residenceCount },
                { label: "Buildings", value: config.specs.buildingCount },
                { label: "Completion", value: config.specs.completionLabel },
              ]
                .filter((spec) => spec.value !== undefined)
                .map((spec) => (
                  <div key={spec.label} className="min-w-[7.5rem]">
                    <dt className="text-paper/55">{spec.label}</dt>
                    <dd className="mt-1">{spec.value}</dd>
                  </div>
                ))}
            </dl>
            <div className="mt-6 flex flex-wrap gap-3">
              {residenceEntry ? (
                <button
                  type="button"
                  onClick={() => show(residenceEntry)}
                  className="bg-accent px-5 py-3 text-xs tracking-[0.18em] uppercase"
                >
                  Explore residences
                </button>
              ) : null}
              {canBook ? (
                <button
                  type="button"
                  onClick={openBooking}
                  className="border border-paper/40 px-5 py-3 text-xs tracking-[0.18em] uppercase"
                >
                  Book viewing
                </button>
              ) : null}
              {config.contact.whatsapp ? (
                <a
                  href={whatsappUrl(config)}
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
                {view.kind === "floors" ? "Choose a floor" : (currentFloor?.label ?? "All residences")}
              </h2>
              {view.kind === "floors" ? (
                <p className="mt-3 text-sm leading-6 text-paper/75">
                  {media && media.hotspots.length > 0
                    ? "Select a floor on the building, or choose one from the list."
                    : "Choose a floor from the list to see its residences."}
                </p>
              ) : (
                <p className="mt-3 text-sm leading-6 text-paper/75">
                  Select a residence to see its details.
                </p>
              )}
            </div>
            <aside className="pointer-events-auto border border-white/15 bg-ink/72 p-4 backdrop-blur-md">
              {view.kind === "floors" ? (
                <ul className="grid gap-2">
                  {config.floors
                    .slice()
                    .sort((a, b) => b.level - a.level)
                    .map((floor) => (
                      <li key={floor.id}>
                        <button
                          type="button"
                          onClick={() => show({ kind: "residences", floorId: floor.id })}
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
                  {hasUnplacedResidences(config) ? (
                    <li>
                      <button
                        type="button"
                        onClick={() => show({ kind: "residences" })}
                        className="w-full border border-white/10 px-3 py-3 text-left text-sm"
                      >
                        All residences
                      </button>
                    </li>
                  ) : null}
                </ul>
              ) : (
                <ul className="grid gap-2">
                  {residencesForView(config, index, view.floorId).map((residence) => {
                    const details = [
                      ...residenceFacts(residence, areaUnit),
                      ...(formatPrice(residence) ? [formatPrice(residence)] : []),
                    ];
                    return (
                      <li key={residence.id}>
                        <button
                          type="button"
                          onClick={() => openResidence(residence)}
                          className="w-full border border-white/10 px-3 py-3 text-left"
                        >
                          <div className="flex items-center justify-between gap-3">
                            <span className="font-serif text-xl">{residence.name}</span>
                            {residence.availability ? (
                              <span className="text-[11px] tracking-[0.14em] uppercase">
                                {formatAvailability(residence.availability)}
                              </span>
                            ) : null}
                          </div>
                          {details.length > 0 ? (
                            <p className="mt-1 text-xs text-paper/70">{details.join(" · ")}</p>
                          ) : null}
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
            <aside className="pointer-events-auto max-h-none overflow-visible border border-[var(--line)] bg-paper/96 p-3 text-ink md:max-h-[calc(100dvh-8rem)] md:overflow-y-auto md:p-4">
              <button
                type="button"
                onClick={() => setView({ kind: "residences", floorId: currentResidence.floorId })}
                className="mb-3 inline-flex items-center gap-2 text-xs tracking-[0.16em] uppercase"
              >
                <ArrowLeft size={14} /> Residences
              </button>
              {currentResidence.typeLabel ? (
                <p className="text-xs tracking-[0.18em] text-accent uppercase">
                  {currentResidence.typeLabel}
                </p>
              ) : null}
              <h2 className="mt-2 font-serif text-2xl md:text-3xl">{currentResidence.name}</h2>
              {residenceFacts(currentResidence, areaUnit).length > 0 ? (
                <p className="mt-2 text-sm text-muted">
                  {residenceFacts(currentResidence, areaUnit).join(" · ")}
                </p>
              ) : null}
              {currentResidence.availability ? (
                <p className="mt-1 text-sm">{formatAvailability(currentResidence.availability)}</p>
              ) : null}
              {formatPrice(currentResidence) ? (
                <p className="mt-1 text-sm">
                  {formatPrice(currentResidence)}
                  {currentResidence.price === undefined
                    ? ""
                    : fictional
                      ? " fictional asking price"
                      : " asking price"}
                </p>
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
                          view.planId === planId ? "border-accent bg-accent text-paper" : "border-[var(--line)]"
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
                    {roomHasImage(room, index) ? (
                      <button
                        type="button"
                        onClick={() => openRoom(room)}
                        className="flex w-full items-center justify-between gap-3 border border-[var(--line)] px-3 py-2 text-left text-sm"
                      >
                        {room.name}
                        <ArrowRight size={14} aria-hidden />
                      </button>
                    ) : (
                      <p className="flex justify-between gap-3 px-3 py-2 text-sm text-muted">
                        <span>{room.name}</span>
                        {room.areaSqm ? <span>{formatArea(room.areaSqm, areaUnit)}</span> : null}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
              {canBook ? (
                <button
                  type="button"
                  onClick={openBooking}
                  className="mt-4 w-full bg-accent px-4 py-3 text-xs tracking-[0.16em] text-paper uppercase"
                >
                  Book viewing
                </button>
              ) : null}
              {media && media.hotspots.length > 0 ? (
                <p className="mt-3 hidden text-xs leading-5 text-muted md:block">
                  Select a room on the plan or from the list.
                </p>
              ) : null}
            </aside>
          </section>
        ) : null}

        {view.kind === "room" && currentResidence && currentRoom ? (
          <section className="pointer-events-auto flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <div>
              <button
                type="button"
                onClick={() => openResidence(currentResidence)}
                className="mb-3 inline-flex items-center gap-2 text-xs tracking-[0.16em] uppercase"
              >
                <ArrowLeft size={14} />{" "}
                {currentResidence.floorPlanIds.length > 0 ? "Floor plan" : "Residence"}
              </button>
              <p className="text-xs tracking-[0.18em] text-accent-soft uppercase">
                {currentResidence.name}
              </p>
              <h2 className="mt-2 font-serif text-4xl md:text-5xl">{currentRoom.name}</h2>
              {currentRoom.areaSqm ? (
                <p className="mt-2 text-sm text-paper/75">{formatArea(currentRoom.areaSqm, areaUnit)}{fictional ? " fictional area" : ""}</p>
              ) : null}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={roomIndex <= 0}
                onClick={() => {
                  const previous = pictured[roomIndex - 1];
                  if (previous) openRoom(previous);
                }}
                className="border border-paper/30 p-3 disabled:opacity-40"
                aria-label="Previous room"
              >
                <ArrowLeft size={16} />
              </button>
              <span className="px-2 text-xs tracking-[0.16em] uppercase">
                {roomIndex + 1} / {pictured.length}
              </span>
              <button
                type="button"
                disabled={roomIndex >= pictured.length - 1}
                onClick={() => {
                  const next = pictured[roomIndex + 1];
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
              {canBook ? (
                <button
                  type="button"
                  onClick={openBooking}
                  className="bg-accent px-4 py-3 text-xs tracking-[0.16em] uppercase"
                >
                  Book viewing
                </button>
              ) : null}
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
            <aside className="pointer-events-auto border border-white/15 bg-ink/72 p-4 backdrop-blur-md">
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

        {view.kind === "gallery" && galleryIndex >= 0 ? (
          <section className="pointer-events-auto flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <div>
              <button
                type="button"
                onClick={goExterior}
                className="mb-3 inline-flex items-center gap-2 text-xs tracking-[0.16em] uppercase"
              >
                <ArrowLeft size={14} /> Exterior
              </button>
              <h2 className="font-serif text-4xl md:text-5xl">{gallery[galleryIndex]!.title}</h2>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={galleryIndex === 0}
                onClick={() => show({ kind: "gallery", sceneId: gallery[galleryIndex - 1]!.id })}
                className="border border-paper/30 p-3 disabled:opacity-40"
                aria-label="Previous image"
              >
                <ArrowLeft size={16} />
              </button>
              <span className="px-2 text-xs tracking-[0.16em] uppercase">
                {galleryIndex + 1} / {gallery.length}
              </span>
              <button
                type="button"
                disabled={galleryIndex === gallery.length - 1}
                onClick={() => show({ kind: "gallery", sceneId: gallery[galleryIndex + 1]!.id })}
                className="border border-paper/30 p-3 disabled:opacity-40"
                aria-label="Next image"
              >
                <ArrowRight size={16} />
              </button>
            </div>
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
