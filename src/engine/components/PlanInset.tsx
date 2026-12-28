import { Map as MapIcon } from "lucide-react";
import type { ShowroomIndex } from "../index-config";
import type { FloorPlan, Hotspot, Room } from "../schema";

type PlanInsetProps = {
  index: ShowroomIndex;
  plan: FloorPlan;
  room: Room;
  onPlan: () => void;
  onHotspot: (hotspot: Hotspot) => void;
};

/** Shows where the buyer is standing, and leads back to the plan. */
export function PlanInset({ index, plan, room, onPlan, onHotspot }: PlanInsetProps) {
  const asset = index.assets.get(plan.assetId);
  const hotspots = index.scenes.get(plan.sceneId)?.hotspots ?? [];
  if (!asset) {
    return null;
  }
  return (
    <div className="w-32 overflow-hidden rounded-sm bg-paper text-ink shadow-xl @3xl:w-56">
      <div className="relative hidden @3xl:block">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={asset.src} alt="" className="block w-full mix-blend-multiply" draggable={false} />
        <svg className="absolute inset-0 h-full w-full" viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden>
          {hotspots.map((hotspot) => {
            const here = hotspot.target.roomId === room.id;
            return hotspot.polygon ? (
              <polygon
                key={hotspot.id}
                points={hotspot.polygon.map((point) => `${point.x * 1000},${point.y * 1000}`).join(" ")}
                className={`cursor-pointer transition-[fill-opacity] ${here ? "" : "hover:[fill-opacity:0.25]"}`}
                fill="var(--accent)"
                fillOpacity={here ? 0.55 : 0}
                onClick={() => onHotspot(hotspot)}
              />
            ) : null;
          })}
        </svg>
        {hotspots
          .filter((hotspot) => !hotspot.polygon && hotspot.target.roomId === room.id)
          .map((hotspot) => (
            <span
              key={hotspot.id}
              aria-hidden
              className="absolute size-3 -translate-1/2 rounded-full border-2 border-paper bg-accent"
              style={{ left: `${hotspot.position.x * 100}%`, top: `${hotspot.position.y * 100}%` }}
            />
          ))}
      </div>
      <button
        type="button"
        onClick={onPlan}
        className="flex min-h-11 w-full items-center justify-center gap-2 px-3 text-sm @3xl:min-h-10 @3xl:border-t @3xl:border-[var(--line)]"
      >
        <MapIcon size={15} aria-hidden /> Floor plan
      </button>
    </div>
  );
}
