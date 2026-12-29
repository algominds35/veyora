import { Box, Clapperboard, Image as ImageIcon, Rotate3d } from "lucide-react";
import type { VisualizationMode } from "../schema";

const LABELS = {
  image_cinematic: { label: "Picture", icon: ImageIcon },
  cinematic_film: { label: "Film", icon: Clapperboard },
  panorama: { label: "360° view", icon: Rotate3d },
  realtime_3d: { label: "3D model", icon: Box },
} satisfies Record<VisualizationMode, { label: string; icon: typeof Box }>;

type ModeSwitchProps = {
  modes: VisualizationMode[];
  current: VisualizationMode;
  onSelect: (mode: VisualizationMode) => void;
};

/** Offers only the ways of looking that this view really has. */
export function ModeSwitch({ modes, current, onSelect }: ModeSwitchProps) {
  return modes.length > 1 ? (
    <div role="group" aria-label="Way of looking" className="flex gap-1 rounded-full bg-paper p-1 text-ink shadow-lg">
      {modes.map((mode) => {
        const { label, icon: Icon } = LABELS[mode];
        return (
          <button
            key={mode}
            type="button"
            aria-pressed={mode === current}
            onClick={() => onSelect(mode)}
            className={`flex min-h-9 items-center gap-1.5 rounded-full px-3.5 text-[13px] whitespace-nowrap transition-colors ${mode === current ? "bg-accent text-paper" : "hover:bg-ink/5"}`}
          >
            <Icon size={15} aria-hidden /> {label}
          </button>
        );
      })}
    </div>
  ) : null;
}
