"use client";

import { ChevronRight, Map as MapIcon, Maximize2 } from "lucide-react";
import { useState } from "react";
import type { ShowroomIndex } from "../index-config";
import { floorsOf, hotspotToward, siteMapScene, targetView, type Place, type View } from "../navigation";
import type { Hotspot, ShowroomConfig } from "../schema";
import { Dialog } from "./Dialog";

type MapProps = {
  config: ShowroomConfig;
  index: ShowroomIndex;
  place: Place;
  onGo: (view: View) => void;
};

/** There is a map as soon as there is more than one place to be. */
export function hasMap(config: ShowroomConfig): boolean {
  return siteMapScene(config) !== undefined || config.floors.length > 1 || config.amenities.length > 1;
}

const toPoints = (hotspot: Hotspot) => hotspot.polygon!.map((point) => `${point.x * 1000},${point.y * 1000}`).join(" ");

/** A picture with places on it. Used for the site and for the plan of one residence. */
function MapPicture({
  src,
  alt,
  hotspots,
  here,
  labelled = false,
  onSelect,
}: {
  src: string;
  alt: string;
  hotspots: Hotspot[];
  here?: Hotspot;
  labelled?: boolean;
  onSelect: (hotspot: Hotspot) => void;
}) {
  return (
    <div className="relative">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt={alt} className="block w-full mix-blend-multiply" draggable={false} />
      <svg className="absolute inset-0 h-full w-full" viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden>
        {hotspots.map((hotspot) =>
          hotspot.polygon ? (
            <polygon
              key={hotspot.id}
              data-map-place={hotspot.id}
              points={toPoints(hotspot)}
              className={`cursor-pointer transition-[fill-opacity] ${hotspot === here ? "" : "hover:[fill-opacity:0.3]"}`}
              fill="var(--accent)"
              fillOpacity={hotspot === here ? 0.6 : 0}
              onClick={() => onSelect(hotspot)}
            />
          ) : null,
        )}
      </svg>
      {hotspots.map((hotspot) => {
        const current = hotspot === here;
        if (!labelled && !current && hotspot.polygon) {
          return null;
        }
        const at = { left: `${hotspot.position.x * 100}%`, top: `${hotspot.position.y * 100}%` };
        return labelled ? (
          <button
            key={hotspot.id}
            type="button"
            onClick={() => onSelect(hotspot)}
            aria-current={current ? "location" : undefined}
            style={at}
            className={`absolute -translate-1/2 rounded-full px-2.5 py-1 text-[11px] leading-4 whitespace-nowrap shadow-md @3xl:px-3 @3xl:py-1.5 @3xl:text-[13px] ${current ? "bg-accent text-paper" : "bg-paper text-ink hover:bg-ink hover:text-paper"}`}
          >
            {hotspot.label}
          </button>
        ) : (
          <span
            key={hotspot.id}
            aria-hidden
            style={at}
            onClick={() => onSelect(hotspot)}
            className={`absolute -translate-1/2 cursor-pointer rounded-full border-2 border-paper shadow ${current ? "size-3.5 bg-accent" : "size-3 bg-ink/60"}`}
          />
        );
      })}
    </div>
  );
}

function SiteMap({ config, index, place, onGo, labelled }: MapProps & { labelled?: boolean }) {
  const scene = siteMapScene(config);
  const asset = index.assets.get(scene?.mediaAssetId ?? "");
  if (!scene || !asset) {
    return null;
  }
  const places = scene.hotspots.filter((hotspot) => hotspot.confidence === "verified" && hotspot.kind !== "feature");
  return (
    <MapPicture
      src={asset.src}
      alt={labelled ? asset.alt : ""}
      hotspots={places}
      here={hotspotToward(places, place)}
      labelled={labelled}
      onSelect={(hotspot) => {
        const view = targetView(hotspot.target, config, index);
        if (view) onGo(view);
      }}
    />
  );
}

/** Drawn from the floor list, so a showroom without a site plan still shows where a residence is. */
function FloorStack({ config, place, onGo }: Omit<MapProps, "index">) {
  return (
    <div className="flex gap-4">
      {config.buildings.map((building) => (
        <div key={building.id} className="min-w-0 flex-1">
          <button
            type="button"
            onClick={() => onGo({ kind: "floors", buildingId: building.id })}
            className={`mb-2 block max-w-full truncate text-left text-[13px] ${place.building?.id === building.id ? "text-accent" : ""}`}
          >
            {building.name}
          </button>
          <ol className="grid max-h-56 gap-px overflow-y-auto">
            {floorsOf(config, building.id)
              .toSorted((a, b) => b.level - a.level)
              .map((floor) => {
                const current = floor.id === place.floor?.id;
                return (
                  <li key={floor.id}>
                    <button
                      type="button"
                      onClick={() => onGo({ kind: "residences", floorId: floor.id })}
                      aria-current={current ? "location" : undefined}
                      className={`block w-full truncate px-2 py-1 text-left text-[12px] leading-4 transition-colors ${current ? "bg-accent text-paper" : "bg-ink/8 hover:bg-ink/20"}`}
                    >
                      {floor.label}
                    </button>
                  </li>
                );
              })}
          </ol>
        </div>
      ))}
    </div>
  );
}

function Breadcrumbs({ config, index, place, onGo }: MapProps) {
  const amenity = index.amenities.get(place.amenityId ?? "");
  const steps: { label: string; view: View }[] = [];
  if (place.building) {
    steps.push({ label: place.building.name, view: { kind: "floors", buildingId: place.building.id } });
  }
  if (place.floor) {
    steps.push({ label: place.floor.label, view: { kind: "residences", floorId: place.floor.id } });
  }
  if (place.residence) {
    const { id, floorPlanIds, name } = place.residence;
    steps.push({ label: name, view: { kind: "plan", residenceId: id, planId: floorPlanIds[0] } });
  }
  if (amenity) {
    steps.push({ label: amenity.name, view: { kind: "amenities", amenityId: amenity.id } });
  }
  return (
    <ol aria-label="You are here" className="flex flex-wrap items-center gap-x-1 text-[13px] leading-5">
      {steps.length === 0 ? <li className="text-muted">{config.branding.displayName}</li> : null}
      {steps.map(({ label, view }, position) => (
        <li key={label} className="flex items-center gap-1">
          {position > 0 ? <ChevronRight size={12} aria-hidden className="text-muted" /> : null}
          <button type="button" onClick={() => onGo(view)} className="underline-offset-4 hover:underline">
            {label}
          </button>
        </li>
      ))}
    </ol>
  );
}

type MiniMapProps = MapProps & {
  /** The plan of the residence the buyer is inside, with its rooms. */
  plan?: { src: string; hotspots: Hotspot[]; here?: Hotspot; onRoom: (hotspot: Hotspot) => void; onOpen: () => void };
  onExpand: () => void;
};

/** A small card that keeps answering "where am I?" while the buyer looks around. */
export function MiniMap({ plan, onExpand, ...map }: MiniMapProps) {
  const [tab, setTab] = useState<"plan" | "site">("plan");
  const showsPlan = plan !== undefined && tab === "plan";
  const drawn = siteMapScene(map.config) !== undefined;
  return (
    <section aria-label="Where you are" className="overflow-hidden rounded-sm bg-paper text-ink shadow-xl">
      <div className="flex min-h-10 items-center justify-between border-b border-[var(--line)] pl-3 text-[13px]">
        {plan ? (
          <div role="group" aria-label="Map" className="flex gap-3">
            {(["plan", "site"] as const).map((name) => (
              <button
                key={name}
                type="button"
                aria-pressed={tab === name}
                onClick={() => setTab(name)}
                className={`border-b py-1 ${tab === name ? "border-accent" : "border-transparent text-muted"}`}
              >
                {name === "plan" ? "Rooms" : "Site"}
              </button>
            ))}
          </div>
        ) : (
          <span>{drawn ? "Site map" : "Building"}</span>
        )}
        <button type="button" onClick={onExpand} aria-label="Open the map" className="flex size-10 items-center justify-center">
          <Maximize2 size={14} />
        </button>
      </div>
      {showsPlan ? (
        <MapPicture src={plan.src} alt="" hotspots={plan.hotspots} here={plan.here} onSelect={plan.onRoom} />
      ) : drawn ? (
        <SiteMap {...map} />
      ) : (
        <div className="p-3">
          <FloorStack {...map} />
        </div>
      )}
      <div className="border-t border-[var(--line)] px-3 py-2">
        <Breadcrumbs {...map} />
      </div>
      {plan ? (
        <button
          type="button"
          onClick={plan.onOpen}
          className="flex min-h-10 w-full items-center justify-center gap-2 border-t border-[var(--line)] text-sm hover:bg-ink/5"
        >
          <MapIcon size={15} aria-hidden /> Floor plan
        </button>
      ) : null}
    </section>
  );
}

/** The whole map, with every place named. */
export function MapDialog({ onClose, onGo, ...map }: MapProps & { onClose: () => void }) {
  const go = (view: View) => {
    onClose();
    onGo(view);
  };
  const { config, place } = map;
  const drawn = siteMapScene(config) !== undefined;
  return (
    <Dialog label="Map" title="Find your way" wide={drawn} onClose={onClose}>
      <div className="mt-2">
        <Breadcrumbs {...map} onGo={go} />
      </div>
      <div className={`mt-5 grid gap-6 ${drawn ? "@3xl:grid-cols-[1.9fr_1fr]" : ""}`}>
        {drawn ? (
          <div className="self-start overflow-hidden rounded-sm border border-[var(--line)]">
            <SiteMap {...map} onGo={go} labelled />
          </div>
        ) : null}
        <div className="grid content-start gap-6">
          {config.floors.length > 0 ? <FloorStack config={config} place={place} onGo={go} /> : null}
          {config.amenities.length > 0 ? (
            <div>
              <h3 className="text-[13px] text-muted">Amenities</h3>
              <ul className="mt-2 flex flex-wrap gap-2">
                {config.amenities.map((amenity) => (
                  <li key={amenity.id}>
                    <button
                      type="button"
                      onClick={() => go({ kind: "amenities", amenityId: amenity.id })}
                      aria-current={place.amenityId === amenity.id ? "location" : undefined}
                      className={`min-h-9 rounded-sm border px-3 text-[13px] ${place.amenityId === amenity.id ? "border-accent bg-accent text-paper" : "border-[var(--line)] hover:bg-ink/5"}`}
                    >
                      {amenity.name}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      </div>
    </Dialog>
  );
}
