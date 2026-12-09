import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ImageCard } from "@/features/profile/components/edit/image-card";

const drawImage = vi.fn();

beforeEach(() => {
  URL.createObjectURL = vi.fn(() => "blob:test");
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    fillRect: vi.fn(),
    drawImage,
  } as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((done) =>
    done(new Blob(["cropped"], { type: "image/jpeg" })),
  );
});
afterEach(() => {
  vi.restoreAllMocks();
  drawImage.mockClear();
});

const idle = { status: "idle" as const };

/** jsdom does not decode pictures, so say how big this one is. */
function load(width: number, height: number) {
  const img = screen.getByAltText("Preview of how your picture will look");
  Object.defineProperty(img, "naturalWidth", { value: width, configurable: true });
  Object.defineProperty(img, "naturalHeight", { value: height, configurable: true });
  fireEvent.load(img);
}

describe("ImageCard", () => {
  it("lets the member resize and centre, then uploads only the cropped copy", async () => {
    const upload = vi.fn(async () => idle);
    render(
      <ImageCard id="photo" label="Profile photo" shape="avatar" currentSrc={null} fallback="No photo" upload={upload} remove={async () => idle} />,
    );
    const save = screen.getByRole("button", { name: "Save picture" });
    expect(save).toBeDisabled();

    await userEvent.upload(screen.getByLabelText("Profile photo"), new File(["original"], "me.png", { type: "image/png" }));
    load(1000, 500);
    await waitFor(() => expect(save).toBeEnabled());
    expect(drawImage.mock.calls.at(-1)?.slice(1, 5)).toEqual([250, 0, 500, 500]);

    fireEvent.change(screen.getByRole("slider", { name: "Size" }), { target: { value: "2" } });
    await waitFor(() => expect(drawImage.mock.calls.at(-1)?.slice(1, 5)).toEqual([375, 125, 250, 250]));
    await waitFor(() => expect(save).toBeEnabled());

    await userEvent.click(save);
    await waitFor(() => expect(upload).toHaveBeenCalled());
    const sent = (upload.mock.calls[0] as unknown as [unknown, FormData])[1].get("image") as File;
    expect([sent.name, sent.type]).toEqual(["picture.jpg", "image/jpeg"]);
  });

  it("refuses other file types and says why", async () => {
    render(
      <ImageCard id="photo" label="Profile photo" shape="avatar" currentSrc={null} fallback="No photo" upload={async () => idle} remove={async () => idle} />,
    );
    await userEvent.upload(screen.getByLabelText("Profile photo"), new File(["x"], "a.gif", { type: "image/gif" }), { applyAccept: false });
    expect(screen.getByRole("alert")).toHaveTextContent("Use a JPEG, PNG or WebP image.");
    expect(screen.getByRole("button", { name: "Save picture" })).toBeDisabled();
  });

  it("offers to resize the picture already saved", () => {
    render(
      <ImageCard id="cover" label="Cover image" shape="cover" currentSrc="/c.jpg" fallback="No cover" upload={async () => idle} remove={async () => idle} />,
    );
    expect(screen.getByRole("button", { name: "Resize or centre" })).toBeInTheDocument();
  });
});
