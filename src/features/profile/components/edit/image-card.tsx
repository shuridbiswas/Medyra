"use client";

import { useActionState, useCallback, useRef, useState } from "react";
import { Camera, Crop } from "lucide-react";
import { DeleteIcon } from "@/components/icons";
import { ImageCropper } from "@/components/forms/image-cropper";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { FormStatus } from "@/features/profile/components/edit/form-parts";
import { idleState, type ProfileFormState } from "@/features/profile/schemas";
import { AVATAR_CROP, COVER_CROP, MAX_SOURCE_BYTES } from "@/lib/crop";
import { cn } from "@/lib/utils";

type Action = (
  prev: ProfileFormState,
  formData: FormData,
) => Promise<ProfileFormState>;
type RemoveAction = (prev: ProfileFormState) => Promise<ProfileFormState>;

const TYPES = ["image/jpeg", "image/png", "image/webp"];

/**
 * Choose, resize, centre, upload and remove one image. The browser uploads only the cropped copy,
 * and the server re-checks its real bytes and size.
 */
export function ImageCard({
  id,
  label,
  shape,
  currentSrc,
  fallback,
  upload,
  remove,
}: {
  id: string;
  label: string;
  shape: "avatar" | "cover";
  currentSrc: string | null;
  fallback: string;
  upload: Action;
  remove: RemoveAction;
}) {
  const [uploadState, uploadAction] = useActionState(upload, idleState);
  const [removeState, removeAction] = useActionState(remove, idleState);
  const [source, setSource] = useState<{ file: File; key: number } | null>(null);
  const [cropped, setCropped] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [handled, setHandled] = useState(uploadState);
  const picks = useRef(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const crop = shape === "avatar" ? AVATAR_CROP : COVER_CROP;

  // A saved picture closes the editor, so the new current one shows.
  if (uploadState !== handled) {
    setHandled(uploadState);
    if (uploadState.status === "success") {
      setSource(null);
      setCropped(null);
    }
  }

  function edit(file: File) {
    picks.current += 1;
    setCropped(null);
    setError(null);
    setSource({ file, key: picks.current });
  }

  function close() {
    setSource(null);
    setCropped(null);
    if (inputRef.current) inputRef.current.value = "";
  }

  const fail = useCallback((message: string) => {
    setSource(null);
    setCropped(null);
    setError(message);
  }, []);

  function onChange(file: File | undefined) {
    close();
    setError(null);
    if (!file) return;
    if (!TYPES.includes(file.type)) return setError("Use a JPEG, PNG or WebP image.");
    if (file.size > MAX_SOURCE_BYTES) return setError("Choose an image under 20 MB.");
    edit(file);
  }

  async function adjustCurrent() {
    setError(null);
    try {
      const response = await fetch(currentSrc!);
      if (!response.ok) throw new Error();
      const blob = await response.blob();
      edit(new File([blob], "current", { type: blob.type }));
    } catch {
      setError("The current picture couldn't be opened. Choose the file again instead.");
    }
  }

  const status = uploadState.status !== "idle" ? uploadState : removeState;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <Label htmlFor={id} className="text-sm font-semibold text-maroon-900">
          {label}
        </Label>
        <span className="text-xs text-muted-foreground">JPEG, PNG or WebP</span>
      </div>

      {source ? (
        <ImageCropper
          key={source.key}
          file={source.file}
          aspect={crop.aspect}
          outputWidth={crop.outputWidth}
          round={shape === "avatar"}
          onResult={setCropped}
          onError={fail}
        />
      ) : (
        <div
          className={cn(
            "flex items-center justify-center overflow-hidden border border-border bg-maroon-50 text-maroon-600",
            shape === "avatar" ? "size-28 rounded-full" : "aspect-[3/1] w-full rounded-xl",
          )}
        >
          {currentSrc ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={currentSrc} alt={`Current ${label.toLowerCase()}`} className="size-full object-cover" />
          ) : (
            <span className="flex flex-col items-center gap-1 text-xs">
              <Camera className="size-5" aria-hidden="true" />
              {fallback}
            </span>
          )}
        </div>
      )}

      <form
        action={(formData) => {
          if (!cropped) return;
          formData.set("image", cropped);
          uploadAction(formData);
        }}
        className="flex flex-wrap items-center gap-2"
      >
        <input
          ref={inputRef}
          id={id}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={(e) => onChange(e.target.files?.[0])}
          className="block min-w-0 flex-1 text-sm text-muted-foreground file:mr-3 file:cursor-pointer file:rounded-lg file:border file:border-border file:bg-surface file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-maroon-700"
        />
        <Button type="submit" className="h-9 px-4 text-sm" disabled={!cropped}>
          Save picture
        </Button>
        {source ? (
          <Button type="button" variant="ghost" className="h-9 px-3 text-sm" onClick={close}>
            Cancel
          </Button>
        ) : null}
      </form>

      {currentSrc && !source ? (
        <Button type="button" variant="outline" className="h-8 px-3 text-xs" onClick={adjustCurrent}>
          <Crop className="size-3.5" aria-hidden="true" />
          Resize or centre
        </Button>
      ) : null}

      {currentSrc ? (
        <form action={removeAction}>
          <Button
            type="submit"
            variant="ghost"
            className="h-8 px-2 text-xs text-destructive hover:text-destructive"
          >
            <DeleteIcon className="size-3.5" aria-hidden="true" />
            Remove {label.toLowerCase()}
          </Button>
        </form>
      ) : null}

      {error ? (
        <p role="alert" className="text-xs font-medium text-destructive">
          {error}
        </p>
      ) : null}
      <FormStatus state={status} />
    </div>
  );
}
