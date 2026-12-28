"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  fitImageBox,
  type FittedImageBox,
  type ImageAlign,
  type ImageFit,
  type Size,
} from "../geometry";
import type { Point } from "../schema";

type SceneStageProps = {
  src: string;
  alt: string;
  fit?: ImageFit;
  align?: ImageAlign;
  focalPoint?: Point;
  className?: string;
  /** Lets a drawing on white sit directly on the page colour. */
  blend?: boolean;
  /** Called once the picture can be shown. */
  onReady?: () => void;
  children?: (box: FittedImageBox, container: Size) => ReactNode;
};

function readNaturalSize(node: HTMLImageElement | null): Size | null {
  if (!node || node.naturalWidth <= 0 || node.naturalHeight <= 0) {
    return null;
  }
  return { width: node.naturalWidth, height: node.naturalHeight };
}

export function SceneStage({
  src,
  alt,
  fit = "cover",
  align = "center",
  focalPoint,
  className,
  blend = false,
  onReady,
  children,
}: SceneStageProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const [container, setContainer] = useState<Size>({ width: 0, height: 0 });
  const [image, setImage] = useState<Size>({ width: 0, height: 0 });

  const ready = useRef(onReady);

  useEffect(() => {
    ready.current = onReady;
  }, [onReady]);

  useEffect(() => {
    const node = containerRef.current;
    if (!node) {
      return;
    }

    const update = () => {
      setContainer({ width: node.clientWidth, height: node.clientHeight });
    };

    update();
    const observer = new ResizeObserver(update);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const measured = readNaturalSize(imageRef.current);
    setImage(measured ?? { width: 0, height: 0 });
    if (measured) {
      ready.current?.();
    }
  }, [src]);

  const box = fitImageBox(container, image, fit, align, focalPoint);

  return (
    <div ref={containerRef} className={`relative overflow-hidden bg-ink ${className ?? ""}`}>
      {/* Native img keeps SVG plans and measured natural size aligned with hotspots. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        ref={imageRef}
        src={src}
        alt={alt}
        onLoad={(event) => {
          const measured = readNaturalSize(event.currentTarget);
          if (measured) {
            setImage(measured);
          }
          onReady?.();
        }}
        onError={onReady}
        className={`absolute max-w-none select-none ${blend ? "mix-blend-multiply" : ""}`}
        style={{
          left: box.offsetX,
          top: box.offsetY,
          width: box.renderedWidth || "100%",
          height: box.renderedHeight || "100%",
        }}
        draggable={false}
      />
      {children?.(box, container)}
    </div>
  );
}
