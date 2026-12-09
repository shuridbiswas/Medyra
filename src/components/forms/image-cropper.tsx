"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { MAX_ZOOM, centred, cropRect, moveCrop, type Crop, type Size } from "@/lib/crop";
import { cn } from "@/lib/utils";

/**
 * Drag to position, slide to resize. Reports the cropped copy as a JPEG, or null while it is being
 * made. Redrawing also drops the original's hidden metadata, such as where a photo was taken.
 * `onResult` and `onError` must be stable (state setters are).
 */
export function ImageCropper({
  file,
  aspect,
  outputWidth,
  round,
  onResult,
  onError,
}: {
  file: File;
  aspect: number;
  outputWidth: number;
  round?: boolean;
  onResult: (cropped: File | null) => void;
  onError: (message: string) => void;
}) {
  const image = useRef<HTMLImageElement | null>(null);
  const drag = useRef<{ x: number; y: number } | null>(null);
  const [size, setSize] = useState<Size | null>(null);
  const [crop, setCrop] = useState<Crop>({ zoom: 1, x: 0, y: 0 });

  // The address of the picked file lives exactly as long as the preview does.
  const attach = useCallback(
    (el: HTMLImageElement | null) => {
      if (!el) return;
      image.current = el;
      const url = URL.createObjectURL(file);
      el.src = url;
      return () => URL.revokeObjectURL(url);
    },
    [file],
  );

  useEffect(() => {
    const source = image.current;
    if (!size || !source) return;
    let stale = false;
    onResult(null);
    const timer = setTimeout(() => {
      const rect = cropRect(size, aspect, crop);
      const canvas = document.createElement("canvas");
      // Never enlarge a small picture.
      canvas.width = Math.max(1, Math.round(Math.min(outputWidth, rect.width)));
      canvas.height = Math.max(1, Math.round(canvas.width / aspect));
      const context = canvas.getContext("2d");
      if (!context) return onError("Your browser couldn't prepare that picture.");
      context.fillStyle = "#fff"; // JPEG has no transparency.
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(source, rect.x, rect.y, rect.width, rect.height, 0, 0, canvas.width, canvas.height);
      canvas.toBlob(
        (blob) => {
          if (stale) return;
          if (blob) onResult(new File([blob], "picture.jpg", { type: "image/jpeg" }));
          else onError("Your browser couldn't prepare that picture.");
        },
        "image/jpeg",
        0.9,
      );
    }, 150);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [size, crop, aspect, outputWidth, onResult, onError]);

  const rect = size ? cropRect(size, aspect, crop) : null;

  /** Pointer distances are on screen; the crop is measured in picture pixels. */
  const move = (dx: number, dy: number, frame: HTMLElement) => {
    if (!size) return;
    setCrop((c) => {
      const perPixel = cropRect(size, aspect, c).width / (frame.clientWidth || 1);
      return moveCrop(size, aspect, c, dx * perPixel, dy * perPixel);
    });
  };

  return (
    <div className="space-y-3">
      <div
        role="group"
        aria-label="Position the picture. Drag it, or use the arrow keys."
        tabIndex={0}
        className={cn(
          "relative w-full cursor-grab touch-none overflow-hidden border border-border bg-maroon-50 select-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none active:cursor-grabbing",
          round ? "max-w-56 rounded-full" : "rounded-xl",
        )}
        style={{ aspectRatio: aspect }}
        onPointerDown={(e) => {
          drag.current = { x: e.clientX, y: e.clientY };
          e.currentTarget.setPointerCapture?.(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (!drag.current) return;
          // Dragging the picture right moves the frame left over it.
          move(drag.current.x - e.clientX, drag.current.y - e.clientY, e.currentTarget);
          drag.current = { x: e.clientX, y: e.clientY };
        }}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
        onKeyDown={(e) => {
          const step: Record<string, [number, number]> = {
            ArrowLeft: [10, 0],
            ArrowRight: [-10, 0],
            ArrowUp: [0, 10],
            ArrowDown: [0, -10],
          };
          const by = step[e.key];
          if (!by) return;
          e.preventDefault();
          move(by[0], by[1], e.currentTarget);
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          ref={attach}
          alt="Preview of how your picture will look"
          draggable={false}
          onLoad={(e) => {
            const next = { width: e.currentTarget.naturalWidth, height: e.currentTarget.naturalHeight };
            setSize(next);
            setCrop(centred(next));
          }}
          onError={() => onError("That picture couldn't be read. Try a JPEG, PNG or WebP image.")}
          className="pointer-events-none absolute max-w-none"
          style={
            size && rect
              ? {
                  width: `${(size.width / rect.width) * 100}%`,
                  left: `${(-rect.x / rect.width) * 100}%`,
                  top: `${(-rect.y / rect.height) * 100}%`,
                }
              : { visibility: "hidden" }
          }
        />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex min-w-48 flex-1 items-center gap-2 text-sm text-maroon-900">
          Size
          <input
            type="range"
            min={1}
            max={MAX_ZOOM}
            step={0.01}
            value={crop.zoom}
            disabled={!size}
            onChange={(e) => setCrop((c) => ({ ...c, zoom: Number(e.target.value) }))}
            className="w-full accent-maroon-700"
          />
        </label>
        <Button
          type="button"
          variant="outline"
          className="h-9 px-3 text-sm"
          disabled={!size}
          onClick={() => size && setCrop((c) => ({ ...centred(size), zoom: c.zoom }))}
        >
          Centre
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">Drag the picture to position it.</p>
    </div>
  );
}
