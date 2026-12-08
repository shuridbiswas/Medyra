/** The geometry of resizing and centring a picture inside a fixed frame. */

export const MAX_ZOOM = 4;
/** How the profile shows each picture; the editor frames use the same shapes. */
export const AVATAR_CROP = { aspect: 1, outputWidth: 512 };
export const COVER_CROP = { aspect: 3, outputWidth: 1600 };
/** The picked file may be a large phone photo: only the cropped copy is uploaded. */
export const MAX_SOURCE_BYTES = 20 * 1024 * 1024;

export type Size = { width: number; height: number };
/** `x` and `y` are the point of the picture, in its own pixels, at the centre of the frame. */
export type Crop = { zoom: number; x: number; y: number };

export const centred = (image: Size): Crop => ({ zoom: 1, x: image.width / 2, y: image.height / 2 });

const clamp = (v: number, min: number, max: number) => Math.min(Math.max(v, min), max);

/** The part of the picture inside the frame. It never reaches past an edge, so there are no gaps. */
export function cropRect(image: Size, aspect: number, crop: Crop) {
  const zoom = clamp(crop.zoom, 1, MAX_ZOOM);
  const wider = image.width / image.height > aspect;
  const width = (wider ? image.height * aspect : image.width) / zoom;
  const height = (wider ? image.height : image.width / aspect) / zoom;
  return {
    x: clamp(crop.x - width / 2, 0, image.width - width),
    y: clamp(crop.y - height / 2, 0, image.height - height),
    width,
    height,
  };
}

/** Moves the frame by a distance in picture pixels, stopping at the edges. */
export function moveCrop(image: Size, aspect: number, crop: Crop, dx: number, dy: number): Crop {
  const r = cropRect(image, aspect, crop);
  const next = cropRect(image, aspect, {
    zoom: crop.zoom,
    x: r.x + r.width / 2 + dx,
    y: r.y + r.height / 2 + dy,
  });
  return { zoom: crop.zoom, x: next.x + next.width / 2, y: next.y + next.height / 2 };
}
