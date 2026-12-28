import { ArrowLeft } from "lucide-react";
import type { AreaUnit } from "../format";
import { floorMarker, floorSummary, formatAvailability, formatPrice, residenceFacts } from "../format";
import { hoverHandlers } from "../hover";
import type { ShowroomIndex } from "../index-config";
import { floorsOf, hasUnplacedResidences, residencesForView } from "../navigation";
import type { Building, Floor, Residence, ShowroomConfig } from "../schema";
import { AvailabilityDot } from "./AvailabilityDot";

export function BackButton({ children, onClick }: { children: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="-ml-1 inline-flex items-center gap-2 p-1 text-sm">
      <ArrowLeft size={15} aria-hidden /> {children}
    </button>
  );
}

const byLevel = (a: Floor, b: Floor) => b.level - a.level;

type FloorListProps = {
  config: ShowroomConfig;
  index: ShowroomIndex;
  buildingId?: string;
  activeFloorId?: string;
  onPoint: (floorId: string | null) => void;
  onSelect: (floorId: string | undefined) => void;
};

export function FloorList({ config, index, buildingId, activeFloorId, onPoint, onSelect }: FloorListProps) {
  return (
    <ul className="divide-y divide-[var(--line)]">
      {floorsOf(config, buildingId).toSorted(byLevel).map((floor) => (
        <li key={floor.id}>
          <button
            type="button"
            onClick={() => onSelect(floor.id)}
            {...hoverHandlers((over) => onPoint(over ? floor.id : null))}
            onFocus={() => onPoint(floor.id)}
            onBlur={() => onPoint(null)}
            className={`flex w-full items-baseline justify-between gap-4 px-4 py-3 text-left transition-colors @5xl:py-[7px] ${activeFloorId === floor.id ? "bg-accent text-paper" : ""}`}
          >
            <span className="font-serif text-lg leading-6">{floor.label}</span>{" "}
            <span className={`text-[13px] ${activeFloorId === floor.id ? "text-paper/85" : "text-muted"}`}>
              {floorSummary(residencesForView(config, index, floor.id))}
            </span>
          </button>
        </li>
      ))}
      {hasUnplacedResidences(config) ? (
        <li>
          <button type="button" onClick={() => onSelect(undefined)} className="w-full px-4 py-3 text-left">
            All residences
          </button>
        </li>
      ) : null}
    </ul>
  );
}

export function BuildingSwitcher({
  buildings,
  currentId,
  onSelect,
}: {
  buildings: Building[];
  currentId?: string;
  onSelect: (buildingId: string) => void;
}) {
  return (
    <nav aria-label="Buildings" className="flex flex-wrap gap-2">
      {buildings.map((building) => (
        <button
          key={building.id}
          type="button"
          onClick={() => onSelect(building.id)}
          aria-current={building.id === currentId ? "true" : undefined}
          className={`min-h-10 rounded-sm px-4 text-sm transition-colors ${building.id === currentId ? "bg-accent text-paper" : "border border-current/35"}`}
        >
          {building.name}
        </button>
      ))}
    </nav>
  );
}

/** Moves between floors without going back to the whole building. */
export function FloorSwitcher({
  floors,
  currentId,
  onSelect,
}: {
  floors: Floor[];
  currentId: string;
  onSelect: (floorId: string) => void;
}) {
  return (
    <nav
      aria-label="Floors"
      className="flex max-w-full gap-1 overflow-x-auto @5xl:max-h-[50cqh] @5xl:flex-col @5xl:overflow-y-auto @5xl:rounded-sm @5xl:bg-paper @5xl:p-1.5 @5xl:text-ink @5xl:shadow-xl"
    >
      {floors.toSorted(byLevel).map((floor) => (
        <button
          key={floor.id}
          type="button"
          onClick={() => onSelect(floor.id)}
          aria-label={floor.label}
          aria-current={floor.id === currentId ? "true" : undefined}
          className={`flex size-11 shrink-0 items-center justify-center rounded-sm tabular-nums transition-colors @5xl:size-10 ${
            floor.id === currentId ? "bg-accent text-paper" : "border border-[var(--line)] hover:bg-ink/5 @5xl:border-0"
          }`}
        >
          {floorMarker(floor.level)}
        </button>
      ))}
    </nav>
  );
}

type ResidenceCardsProps = {
  residences: Residence[];
  areaUnit?: AreaUnit;
  activeId?: string;
  onPoint: (residenceId: string | null) => void;
  onSelect: (residence: Residence) => void;
};

export function ResidenceCards({ residences, areaUnit, activeId, onPoint, onSelect }: ResidenceCardsProps) {
  return (
    <ul className="grid gap-2 @3xl:grid-cols-2 @5xl:flex @5xl:max-w-full @5xl:gap-3 @5xl:overflow-x-auto">
      {residences.map((residence) => {
        const facts = residenceFacts(residence, areaUnit);
        const price = formatPrice(residence);
        return (
          <li key={residence.id} className="@5xl:w-80 @5xl:shrink-0">
            <button
              type="button"
              onClick={() => onSelect(residence)}
              {...hoverHandlers((over) => onPoint(over ? residence.id : null))}
              onFocus={() => onPoint(residence.id)}
              onBlur={() => onPoint(null)}
              className={`h-full w-full rounded-sm border bg-paper px-4 py-3.5 text-left text-ink transition-[border-color,box-shadow] @5xl:shadow-xl ${
                activeId === residence.id ? "border-accent inset-ring inset-ring-accent" : "border-[var(--line)]"
              }`}
            >
              <span className="flex items-baseline justify-between gap-3">
                <span className="font-serif text-xl">{residence.name}</span>{" "}
                {residence.availability ? (
                  <span className="flex items-center gap-1.5 text-[13px] whitespace-nowrap">
                    <AvailabilityDot availability={residence.availability} />
                    {formatAvailability(residence.availability)}
                  </span>
                ) : null}
              </span>
              {facts.length > 0 ? (
                <span className="mt-1.5 block text-[13px] opacity-80">{facts.join(" · ")}</span>
              ) : null}
              {price ? <span className="mt-1 block text-[15px]">{price}</span> : null}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
