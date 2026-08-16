export function extractImageFromPage(srcUrl: string) {
  const images = Array.from(document.images);
  const match = images.find((image) => image.currentSrc === srcUrl || image.src === srcUrl);

  if (!match) {
    return { ok: false as const, reason: "not-an-image" };
  }

  if (!match.naturalWidth || !match.naturalHeight) {
    return { ok: false as const, reason: "unreadable" };
  }

  try {
    const canvas = document.createElement("canvas");
    canvas.width = match.naturalWidth;
    canvas.height = match.naturalHeight;
    const context = canvas.getContext("2d");
    if (!context) {
      return { ok: false as const, reason: "unreadable" };
    }
    context.drawImage(match, 0, 0);
    return { ok: true as const, dataUrl: canvas.toDataURL("image/png") };
  } catch {
    return { ok: false as const, reason: "protected" };
  }
}
