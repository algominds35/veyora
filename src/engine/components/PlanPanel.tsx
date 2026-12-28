import { ArrowRight } from "lucide-react";
import { formatArea, formatAvailability, formatPrice, residenceFacts } from "../format";
import { hoverHandlers } from "../hover";
import type { ShowroomIndex } from "../index-config";
import { roomHasImage } from "../navigation";
import type { Residence, Room, ShowroomConfig } from "../schema";
import { AvailabilityDot } from "./AvailabilityDot";
import type { ContactIntent } from "./BookingPanel";
import { BackButton } from "./BuildingPanels";

type PlanPanelProps = {
  config: ShowroomConfig;
  index: ShowroomIndex;
  residence: Residence;
  rooms: Room[];
  planId?: string;
  activeRoomId?: string;
  hasRegions: boolean;
  heading: "h2" | "h4";
  onBack: () => void;
  onPlan: (planId: string) => void;
  onPoint: (roomId: string | null) => void;
  onRoom: (room: Room) => void;
  onContact: (intent: ContactIntent) => void;
};

export function PlanPanel({
  config,
  index,
  residence,
  rooms,
  planId,
  activeRoomId,
  hasRegions,
  heading: Heading,
  onBack,
  onPlan,
  onPoint,
  onRoom,
  onContact,
}: PlanPanelProps) {
  const { areaUnit, fictionalNotice } = config.specs;
  const facts = residenceFacts(residence, areaUnit);
  const price = formatPrice(residence);

  return (
    <div className="px-4 pt-3 pb-6 text-ink @3xl:px-8 @5xl:absolute @5xl:top-20 @5xl:bottom-6 @5xl:left-8 @5xl:w-72 @5xl:overflow-y-auto @5xl:p-0">
      <BackButton onClick={onBack}>Residences</BackButton>
      {residence.typeLabel ? <p className="mt-3 text-sm text-accent">{residence.typeLabel}</p> : null}
      <Heading className="mt-1 font-serif text-3xl leading-tight @5xl:text-4xl">{residence.name}</Heading>
      {facts.length > 0 ? <p className="mt-2 text-sm text-muted">{facts.join(" · ")}</p> : null}
      {residence.floorsLabel ? <p className="mt-1 text-sm text-muted">{residence.floorsLabel}</p> : null}
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
        {residence.availability ? (
          <span className="flex items-center gap-1.5">
            <AvailabilityDot availability={residence.availability} />
            {formatAvailability(residence.availability)}
          </span>
        ) : null}
        {price ? (
          <span>
            {price}
            {residence.price !== undefined && fictionalNotice ? " (fictional)" : ""}
          </span>
        ) : null}
      </div>
      {residence.floorPlanIds.length > 1 ? (
        <div className="mt-4 flex gap-1" role="group" aria-label="Level">
          {residence.floorPlanIds.map((id) => (
            <button
              key={id}
              type="button"
              aria-pressed={planId === id}
              onClick={() => onPlan(id)}
              className={`rounded-sm border px-3 py-2 text-sm ${planId === id ? "border-accent bg-accent text-paper" : "border-[var(--line)]"}`}
            >
              {index.floorPlans.get(id)?.levelLabel}
            </button>
          ))}
        </div>
      ) : null}
      {hasRegions ? <p className="mt-5 text-sm text-muted">Select a room to step inside.</p> : null}
      <ul className="mt-2 divide-y divide-[var(--line)] border-y border-[var(--line)] @3xl:grid @3xl:grid-cols-2 @3xl:gap-x-8 @5xl:block">
        {rooms.map((room) => {
          const area = room.areaSqm ? formatArea(room.areaSqm, areaUnit) : null;
          return (
            <li key={room.id}>
              {roomHasImage(room, index) ? (
                <button
                  type="button"
                  onClick={() => onRoom(room)}
                  {...hoverHandlers((over) => onPoint(over ? room.id : null))}
                  onFocus={() => onPoint(room.id)}
                  onBlur={() => onPoint(null)}
                  className={`flex w-full items-center gap-3 py-2.5 text-left text-[15px] transition-colors ${activeRoomId === room.id ? "text-accent" : ""}`}
                >
                  <span className="flex-1">{room.name}</span>{" "}
                  {area ? <span className="text-[13px] text-muted">{area}</span> : null}
                  <ArrowRight size={14} aria-hidden />
                </button>
              ) : (
                <p className="flex gap-3 py-2.5 text-[15px] text-muted">
                  <span className="flex-1">{room.name}</span>
                  {area ? <span className="text-[13px]">{area}</span> : null}
                </p>
              )}
            </li>
          );
        })}
      </ul>
      {rooms.some((room) => room.representative) ? (
        <p className="mt-3 text-[13px] leading-5 text-muted">Room pictures are representative and may show another home.</p>
      ) : null}
      <div className="mt-5 flex gap-2 text-[15px]">
        <button
          type="button"
          onClick={() => onContact("viewing")}
          className="flex-1 rounded-sm bg-accent px-4 py-3 whitespace-nowrap text-paper"
        >
          Book viewing
        </button>
        <button
          type="button"
          onClick={() => onContact("enquiry")}
          className="flex-1 rounded-sm border border-current/35 px-4 py-3"
        >
          Enquire
        </button>
      </div>
    </div>
  );
}
