import { isAcceptedMime } from "../../../shared/image-processing";
import { extractImageFromPage } from "../content/image-extract";
import { addBlob } from "../lib/collection";
import { userFacingError } from "../lib/messages";
import { getOrder, updateBadge } from "../lib/storage";

const MENU_ID = "pdfguru-add";

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: MENU_ID,
    title: "Add to PDFguru",
    contexts: ["image"],
  });
});

chrome.runtime.onStartup.addListener(async () => {
  const order = await getOrder();
  await updateBadge(order.length);
});

void getOrder().then((order) => updateBadge(order.length));

function dataUrlToBlob(dataUrl: string) {
  const [header, data] = dataUrl.split(",");
  const mime = header.match(/data:(.*?);/)?.[1] || "image/png";
  const binary = atob(data);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

async function blobFromSrc(srcUrl: string) {
  const response = await fetch(srcUrl);
  if (!response.ok) {
    throw Object.assign(new Error("cors"), { reason: "cors" });
  }
  return response.blob();
}

async function blobFromTab(tabId: number, frameId: number | undefined, srcUrl: string) {
  const target: chrome.scripting.InjectionTarget = { tabId };
  if (typeof frameId === "number") {
    target.frameIds = [frameId];
  }
  const results = await chrome.scripting.executeScript({
    target,
    func: extractImageFromPage,
    args: [srcUrl],
  });
  const result = results[0]?.result;
  if (!result?.ok) {
    throw Object.assign(new Error(result?.reason || "protected"), {
      reason: result?.reason || "protected",
    });
  }
  return dataUrlToBlob(result.dataUrl);
}

async function addFromContext(info: chrome.contextMenus.OnClickData, tab?: chrome.tabs.Tab) {
  const srcUrl = info.srcUrl;
  if (!srcUrl) {
    throw Object.assign(new Error("not-an-image"), { reason: "not-an-image" });
  }

  let blob: Blob | null = null;
  try {
    blob = await blobFromSrc(srcUrl);
  } catch {
    if (tab?.id != null) {
      blob = await blobFromTab(tab.id, info.frameId, srcUrl);
    } else {
      throw Object.assign(new Error("cors"), { reason: "cors" });
    }
  }

  const mime = blob.type || "image/png";
  if (!isAcceptedMime(mime, srcUrl)) {
    if (!mime.startsWith("image/")) {
      throw Object.assign(new Error("unsupported"), { reason: "unsupported" });
    }
  }

  const name = srcUrl.split("/").pop()?.split("?")[0] || `image-${Date.now()}.png`;
  await addBlob(blob, name);
}

async function captureVisibleTab() {
  try {
    const dataUrl = await chrome.tabs.captureVisibleTab({ format: "png" });
    const blob = dataUrlToBlob(dataUrl);
    await addBlob(blob, `screenshot-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.png`);
    return { ok: true as const };
  } catch {
    return { ok: false as const, error: userFacingError("capture-failed") };
  }
}

chrome.contextMenus.onClicked.addListener((info, tab) => {
  void addFromContext(info, tab).catch(async (error) => {
    const reason =
      error && typeof error === "object" && "reason" in error
        ? String(error.reason)
        : "unreadable";
    try {
      await chrome.runtime.sendMessage({
        type: "ADD_FAILED",
        error: userFacingError(reason),
      });
    } catch {
      // Popup closed — badge still updates on success only.
    }
  });
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === "CAPTURE_VISIBLE_TAB") {
    void captureVisibleTab().then(sendResponse);
    return true;
  }
  if (message?.type === "GET_COUNT") {
    void getOrder().then((order) => sendResponse({ count: order.length }));
    return true;
  }
  return undefined;
});
