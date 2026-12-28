"use client";

import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft, ArrowRight, Expand, Menu, Shrink, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { BookingPanel, hasContact, whatsappUrl } from "../components/BookingPanel";
import { SceneTransition } from "../components/SceneTransition";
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
  upcomingImages,
  type View,
} from "../navigation";
import type { Hotspot, Point, Residence, Room, ShowroomConfig } from "../schema";
import type { ModeSelection } from "../visualization-mode";

type ImageCinematicShowroomProps = {
  config: ShowroomConfig;
  modeSelection: ModeSelection;
  embedded: boolean;
  fullscreen: boolean;
  onToggleFullscreen: () => void;
};

export function ImageCinematicShowroom({
  config,
  modeSelection,
  embedded,
  fullscreen,
  onToggleFullscreen,
}: ImageCinematicShowroomProps) {
  const index = useMemo(() => indexShowroom(config), [config]);
  const [view, setView] = useState<View>({ kind: "exterior" });
  const [menuOpen, setMenuOpen] = useState(false);
  const [bookingOpen, setBookingOpen] = useState(false);
  const [activeHotspotId, setActiveHotspotId] = useState<string | null>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [widePlan, setWidePlan] = useState(false);
  const [origin, setOrigin] = useState<Point>({ x: 0.5, y: 0.5 });

  useEffect(() => {
    const node = scrollerRef.current;
    if (!node) {
      return;
    }
    const observer = new ResizeObserver(() => setWidePlan(node.clientWidth >= 1024));
    observer.observe(node);
    return () => observer.disconnect();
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
    scrollerRef.current?.scrollTo({ top: 0 });
    // The next pictures are fetched early so that a transition never fades to an empty frame.
    for (const src of upcomingImages(view, config, index)) {
      new Image().src = src;
    }
  }, [view, config, index]);

  function show(next: View, from: Point = { x: 0.5, y: 0.5 }) {
    setOrigin(from);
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
      show(next, hotspot.position);
    }
  }

  const navigation = [
    { label: "Overview", onSelect: goExterior },
    ...(residenceEntry ? [{ label: "Residences", onSelect: () => show(residenceEntry) }] : []),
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

  const Title = embedded ? "h3" : "h1";
  const Heading = embedded ? "h4" : "h2";
  const Main = embedded ? "div" : "main";

  return (
    <>
      <div ref={scrollerRef} className="h-full overflow-x-hidden overflow-y-auto">
        <div
          data-visualization-mode={modeSelection.mode}
          className={`relative min-h-full overflow-x-hidden ${
            planView
              ? "flex flex-col overflow-y-auto bg-paper text-ink @3xl:block @3xl:overflow-hidden"
              : explorerView
                ? "flex flex-col overflow-y-auto bg-ink text-paper @5xl:block @5xl:overflow-hidden"
                : "bg-ink text-paper"
          }`}
        >
          <div
            className={
              planView
                ? "relative h-[34cqh] shrink-0 @3xl:absolute @3xl:top-24 @3xl:right-4 @3xl:bottom-14 @3xl:left-[348px] @3xl:h-auto"
                : explorerView
                  ? "relative h-[28cqh] shrink-0 @3xl:h-[34cqh] @5xl:absolute @5xl:inset-0 @5xl:h-auto"
                  : "absolute inset-0"
            }
          >
            <SceneTransition
              media={media}
              origin={origin}
              plan={planView}
              align={planView && !widePlan ? "start" : "center"}
              activeHotspotId={activeHotspotId}
              onSelect={handleHotspot}
            />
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

          <header
            className={`relative z-20 flex items-start justify-between gap-4 px-4 py-4 @3xl:px-8 @3xl:py-6 ${planView || explorerView ? "order-first" : ""} ${planView ? "bg-paper/90" : explorerView ? "bg-ink/80 @5xl:bg-transparent" : ""}`}
          >
            <div>
              <p className="text-[11px] tracking-[0.28em] uppercase">{config.branding.wordmark}</p>
              {config.specs.fictionalNotice ? (
                <p className={`mt-1 text-xs ${planView ? "text-muted" : "text-paper/70"}`}>
                  {config.specs.fictionalNotice}
                </p>
              ) : null}
            </div>
            <nav className="ml-auto hidden items-center gap-6 text-xs tracking-[0.18em] uppercase @3xl:flex">
              {navigation.map((item) => (
                <button key={item.label} type="button" onClick={item.onSelect}>
                  {item.label}
                </button>
              ))}
            </nav>
            <div className="flex shrink-0 items-center gap-4">
              <button
                type="button"
                onClick={onToggleFullscreen}
                aria-label={fullscreen ? "Exit fullscreen" : "Fullscreen"}
                className="p-1"
              >
                {fullscreen ? <Shrink size={18} /> : <Expand size={18} />}
              </button>
              <button
                type="button"
                className="@3xl:hidden"
                onClick={() => setMenuOpen((open) => !open)}
                aria-label={menuOpen ? "Close menu" : "Open menu"}
              >
                {menuOpen ? <X size={22} /> : <Menu size={22} />}
              </button>
            </div>
          </header>

          <AnimatePresence>
            {menuOpen ? (
              <motion.div
                initial={{ opacity: 0, y: -8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                className="absolute top-16 right-4 z-30 grid min-w-48 gap-3 border border-white/15 bg-ink/94 p-4 text-sm tracking-[0.14em] text-paper uppercase @3xl:hidden"
              >
                {navigation.map((item) => (
                  <button key={item.label} type="button" onClick={item.onSelect}>
                    {item.label}
                  </button>
                ))}
              </motion.div>
            ) : null}
          </AnimatePresence>

          <Main
            className={`pointer-events-none relative z-10 flex flex-col px-4 pb-5 @3xl:px-8 @3xl:pb-8 ${
              planView
                ? "min-h-0 flex-1 justify-start overflow-y-auto pt-3 @3xl:min-h-[calc(100cqh-5.5rem)] @3xl:justify-start @3xl:overflow-visible @3xl:pt-6 @5xl:justify-end @5xl:pt-0"
                : explorerView
                  ? "min-h-0 flex-1 justify-start overflow-y-auto pt-4 @5xl:min-h-[calc(100cqh-5.5rem)] @5xl:justify-end @5xl:overflow-visible @5xl:pt-0"
                  : "min-h-[calc(100cqh-5.5rem)] justify-end"
            }`}
          >
            {view.kind === "exterior" ? (
              <section className="pointer-events-auto max-w-xl">
                {config.specs.locationLabel ? (
                  <p className="text-xs tracking-[0.22em] text-accent-soft uppercase">
                    {config.specs.locationLabel}
                  </p>
                ) : null}
                <Title className="mt-3 font-serif text-5xl leading-[0.95] @3xl:text-7xl">
                  {config.branding.displayName}
                </Title>
                {config.description ? (
                  <p className="mt-4 max-w-md text-sm leading-7 text-paper/90 @3xl:text-base">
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
              <section className="grid gap-4 @3xl:grid-cols-[minmax(0,1fr)_320px] @3xl:items-end">
                <div className="pointer-events-auto max-w-lg">
                  <button
                    type="button"
                    onClick={goExterior}
                    className="mb-4 inline-flex items-center gap-2 text-xs tracking-[0.16em] uppercase"
                  >
                    <ArrowLeft size={14} /> Exterior
                  </button>
                  <Heading className="font-serif text-3xl @3xl:text-4xl @5xl:text-5xl">
                    {view.kind === "floors"
                      ? "Choose a floor"
                      : (currentFloor?.label ?? "All residences")}
                  </Heading>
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
              <section className="grid gap-4 @3xl:grid-cols-[280px_minmax(0,1fr)] @3xl:items-end">
                <aside className="pointer-events-auto max-h-none overflow-visible border border-[var(--line)] bg-paper/96 p-3 text-ink @3xl:max-h-[calc(100cqh-8rem)] @3xl:overflow-y-auto @3xl:p-4">
                  <button
                    type="button"
                    onClick={() => show({ kind: "residences", floorId: currentResidence.floorId })}
                    className="mb-3 inline-flex items-center gap-2 text-xs tracking-[0.16em] uppercase"
                  >
                    <ArrowLeft size={14} /> Residences
                  </button>
                  {currentResidence.typeLabel ? (
                    <p className="text-xs tracking-[0.18em] text-accent uppercase">
                      {currentResidence.typeLabel}
                    </p>
                  ) : null}
                  <Heading className="mt-2 font-serif text-2xl @3xl:text-3xl">
                    {currentResidence.name}
                  </Heading>
                  {residenceFacts(currentResidence, areaUnit).length > 0 ? (
                    <p className="mt-2 text-sm text-muted">
                      {residenceFacts(currentResidence, areaUnit).join(" · ")}
                    </p>
                  ) : null}
                  {currentResidence.availability ? (
                    <p className="mt-1 text-sm">
                      {formatAvailability(currentResidence.availability)}
                    </p>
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
                            onClick={() =>
                              show({ kind: "plan", residenceId: currentResidence.id, planId })
                            }
                            className={`border px-3 py-2 text-xs tracking-[0.12em] uppercase ${
                              view.planId === planId
                                ? "border-accent bg-accent text-paper"
                                : "border-[var(--line)]"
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
                            {room.areaSqm ? (
                              <span>{formatArea(room.areaSqm, areaUnit)}</span>
                            ) : null}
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
                    <p className="mt-3 hidden text-xs leading-5 text-muted @3xl:block">
                      Select a room on the plan or from the list.
                    </p>
                  ) : null}
                </aside>
              </section>
            ) : null}

            {view.kind === "room" && currentResidence && currentRoom ? (
              <section className="pointer-events-auto flex flex-col gap-4 @3xl:flex-row @3xl:items-end @3xl:justify-between">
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
                  <Heading className="mt-2 font-serif text-4xl @3xl:text-5xl">
                    {currentRoom.name}
                  </Heading>
                  {currentRoom.areaSqm ? (
                    <p className="mt-2 text-sm text-paper/75">
                      {formatArea(currentRoom.areaSqm, areaUnit)}
                      {fictional ? " fictional area" : ""}
                    </p>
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
              <section className="grid gap-4 @3xl:grid-cols-[minmax(0,1fr)_300px] @3xl:items-end">
                <div className="pointer-events-auto">
                  <button
                    type="button"
                    onClick={goExterior}
                    className="mb-3 inline-flex items-center gap-2 text-xs tracking-[0.16em] uppercase"
                  >
                    <ArrowLeft size={14} /> Exterior
                  </button>
                  <Heading className="font-serif text-4xl @3xl:text-5xl">
                    {index.amenities.get(view.amenityId)?.name ?? "Amenities"}
                  </Heading>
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
                          onClick={() => show({ kind: "amenities", amenityId: amenity.id })}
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
              <section className="pointer-events-auto flex flex-col gap-4 @3xl:flex-row @3xl:items-end @3xl:justify-between">
                <div>
                  <button
                    type="button"
                    onClick={goExterior}
                    className="mb-3 inline-flex items-center gap-2 text-xs tracking-[0.16em] uppercase"
                  >
                    <ArrowLeft size={14} /> Exterior
                  </button>
                  <Heading className="font-serif text-4xl @3xl:text-5xl">
                    {gallery[galleryIndex]!.title}
                  </Heading>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={galleryIndex === 0}
                    onClick={() =>
                      show({ kind: "gallery", sceneId: gallery[galleryIndex - 1]!.id })
                    }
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
                    onClick={() =>
                      show({ kind: "gallery", sceneId: gallery[galleryIndex + 1]!.id })
                    }
                    className="border border-paper/30 p-3 disabled:opacity-40"
                    aria-label="Next image"
                  >
                    <ArrowRight size={16} />
                  </button>
                </div>
              </section>
            ) : null}
          </Main>
        </div>
      </div>

      {bookingOpen ? (
        <BookingPanel
          config={config}
          residence={currentResidence}
          onClose={() => setBookingOpen(false)}
        />
      ) : null}
    </>
  );
}
