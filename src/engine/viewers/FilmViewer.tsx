"use client";

import { useEffect, useRef } from "react";

type FilmViewerProps = {
  src: string;
  poster: string;
  alt: string;
  reduced: boolean;
  onReady: () => void;
  onFail: () => void;
};

/** Plays an approved cinematic film. The still stays underneath as the fallback. */
export function FilmViewer({ src, poster, alt, reduced, onReady, onFail }: FilmViewerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (reduced) {
      video.pause();
      onReady();
      return;
    }
    const play = video.play();
    if (play) play.catch(() => onReady());
  }, [src, reduced, onReady]);

  return (
    <div className="relative h-full w-full bg-ink">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={poster} alt="" className="absolute inset-0 h-full w-full object-cover" />
      <video
        ref={videoRef}
        data-testid="cinematic-film"
        src={src}
        poster={poster}
        aria-label={`${alt}. Cinematic film, not a 3D model.`}
        muted
        playsInline
        loop
        preload="auto"
        className="relative h-full w-full object-cover"
        onLoadedData={onReady}
        onError={onFail}
      />
      <p className="absolute bottom-4 left-4 z-10 rounded-full bg-ink/70 px-3 py-1 text-[12px] text-paper">
        Cinematic film. Not a 3D model. Switch to Picture to select a place.
      </p>
    </div>
  );
}
