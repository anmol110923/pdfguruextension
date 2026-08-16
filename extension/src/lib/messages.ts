export type AddResult =
  | { ok: true; count: number }
  | { ok: false; error: string };

export type ExtensionMessage =
  | { type: "CAPTURE_VISIBLE_TAB" }
  | { type: "COLLECTION_UPDATED"; count: number }
  | { type: "GET_COUNT" };

export function userFacingError(code: string) {
  switch (code) {
    case "unsupported":
      return "That file type isn’t supported. Use PNG, JPG, or WEBP.";
    case "too-large":
    case "too-many-pixels":
      return "This image is too large to process. Try a smaller screenshot.";
    case "unreadable":
      return "This image couldn’t be processed.";
    case "not-an-image":
      return "That doesn’t look like an image we can add.";
    case "protected":
      return "This image is protected and can’t be added.";
    case "cors":
      return "This image couldn’t be fetched from the page.";
    case "empty-collection":
      return "Add at least one image before generating a PDF.";
    case "capture-failed":
      return "This tab can’t be captured. Try a regular webpage.";
    case "storage":
      return "Couldn’t save the image on this device.";
    case "pdf-failed":
      return "PDF generation failed. Try fewer or smaller images.";
    default:
      return "Something went wrong. Please try again.";
  }
}
