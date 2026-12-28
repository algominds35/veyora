"use client";

import { ArrowLeft, ArrowRight } from "lucide-react";
import { useEffect, useRef } from "react";
import { imageUrl } from "../images";
import type { ShowroomIndex } from "../index-config";
import { roomAsset } from "../navigation";
import type { Room } from "../schema";

type RoomStripProps = { rooms: Room[]; currentId: string; index: ShowroomIndex; onSelect: (room: Room) => void };

/** Every room of the residence, in small pictures, with the current one marked. */
export function RoomStrip({ rooms, currentId, index, onSelect }: RoomStripProps) {
  const list = useRef<HTMLUListElement>(null);
  const position = rooms.findIndex((room) => room.id === currentId);

  useEffect(() => {
    const current = list.current?.children[position] as HTMLElement | undefined;
    // Scrolls the strip only. scrollIntoView would also move a page the showroom is embedded in.
    if (list.current && current) {
      list.current.scrollTo({
        left: current.offsetLeft - (list.current.clientWidth - current.clientWidth) / 2,
        behavior: "smooth",
      });
    }
  }, [position]);

  if (rooms.length < 2) {
    return null;
  }
  const arrow = "hidden size-11 shrink-0 items-center justify-center rounded-sm bg-ink/60 disabled:opacity-40 @3xl:flex";
  return (
    <nav aria-label="Rooms" className="mt-4 flex max-w-3xl items-center gap-2">
      <button type="button" disabled={position <= 0} onClick={() => onSelect(rooms[position - 1]!)} aria-label="Previous room" className={arrow}>
        <ArrowLeft size={16} />
      </button>
      <ul ref={list} className="relative flex min-w-0 gap-2 overflow-x-auto rounded-sm p-0.5 [scrollbar-width:none]">
        {rooms.map((room) => {
          const picture = roomAsset(room, index);
          const current = room.id === currentId;
          return (
            <li key={room.id} className="shrink-0">
              <button
                type="button"
                onClick={() => onSelect(room)}
                aria-current={current ? "true" : undefined}
                className={`relative block h-16 w-24 overflow-hidden rounded-sm bg-ink text-left outline-2 -outline-offset-2 transition-[outline-color] @3xl:h-[4.5rem] @3xl:w-28 ${current ? "outline-paper" : "outline-transparent hover:outline-paper/60"}`}
              >
                {picture ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={imageUrl(picture.src, "thumbnail")} alt="" className="h-full w-full object-cover" draggable={false} />
                ) : null}
                <span className="absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-ink/90 to-transparent px-2 pt-4 pb-1.5 text-[11px] leading-4 text-paper">
                  {room.name}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <button type="button" disabled={position >= rooms.length - 1} onClick={() => onSelect(rooms[position + 1]!)} aria-label="Next room" className={arrow}>
        <ArrowRight size={16} />
      </button>
    </nav>
  );
}
