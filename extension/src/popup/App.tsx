import {
  DndContext,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { SortableContext, arrayMove, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useCallback, useEffect, useRef, useState } from "react";
import { ACCEPT_ATTR } from "../../../shared/constants";
import { generatePdf, downloadBlob } from "../../../shared/pdf";
import { defaultPdfSettings, type PdfSettings } from "../../../shared/types";
import { slugifyFilename } from "../../../shared/utils";
import {
  addFiles,
  clearCollection,
  loadCollection,
  removeFromCollection,
  reorderCollection,
  revokeCollectionUrls,
  type CollectionItem,
} from "../lib/collection";
import { userFacingError } from "../lib/messages";

type View = "home" | "collection" | "generate";

function Logo() {
  return (
    <span className="logo" aria-hidden>
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none">
        <path
          d="M7 3.5h7.2L19 8.3V20a1.5 1.5 0 0 1-1.5 1.5h-10A1.5 1.5 0 0 1 6 20V5a1.5 1.5 0 0 1 1.5-1.5Z"
          stroke="currentColor"
          strokeWidth="1.8"
        />
        <path d="M14 3.5V8h5" stroke="currentColor" strokeWidth="1.8" />
      </svg>
    </span>
  );
}

function Header({ onHome }: { onHome?: () => void }) {
  return (
    <header className="header">
      <button className="btn-ghost" onClick={onHome} aria-label="PDFguru home" type="button">
        <Logo />
      </button>
      <div className="brand">
        <strong>PDFguru</strong>
        <span>Screenshot to PDF</span>
      </div>
    </header>
  );
}

function SortableItem({
  item,
  index,
  onPreview,
  onRemove,
}: {
  item: CollectionItem;
  index: number;
  onPreview: (item: CollectionItem) => void;
  onRemove: (id: string) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition } = useSortable({ id: item.id });
  return (
    <div
      ref={setNodeRef}
      className="item"
      style={{ transform: CSS.Transform.toString(transform), transition }}
    >
      <span className="handle" {...attributes} {...listeners} title="Drag to reorder">
        ⋮⋮
      </span>
      <button type="button" className="btn-ghost" onClick={() => onPreview(item)} style={{ padding: 0 }}>
        <img src={item.thumbnailUrl} alt="" />
      </button>
      <div className="item-meta">
        <strong>
          {index + 1}. {item.name}
        </strong>
        <span className="muted">
          {item.width}×{item.height}
        </span>
      </div>
      <button type="button" className="btn-ghost" onClick={() => onRemove(item.id)}>
        Remove
      </button>
    </div>
  );
}

export function App() {
  const [view, setView] = useState<View>("home");
  const [items, setItems] = useState<CollectionItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<CollectionItem | null>(null);
  const [settings, setSettings] = useState<PdfSettings>(defaultPdfSettings);
  const [progress, setProgress] = useState<{ label: string; value: number } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));

  const refresh = useCallback(async () => {
    const next = await loadCollection();
    setItems((current) => {
      revokeCollectionUrls(current);
      return next;
    });
  }, []);

  useEffect(() => {
    void refresh().catch(() => setError(userFacingError("storage")));
    const onMessage = (message: { type?: string; error?: string }) => {
      if (message.type === "COLLECTION_UPDATED") {
        void refresh();
        setNotice("Image added to your collection.");
      }
      if (message.type === "ADD_FAILED" && message.error) {
        setError(message.error);
      }
    };
    chrome.runtime.onMessage.addListener(onMessage);
    return () => chrome.runtime.onMessage.removeListener(onMessage);
  }, [refresh]);

  useEffect(() => {
    return () => revokeCollectionUrls(items);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function onPickFiles(fileList: FileList | null) {
    if (!fileList?.length) return;
    setBusy(true);
    setError(null);
    try {
      const result = await addFiles(Array.from(fileList));
      await refresh();
      if (result.errors.length) {
        setError(userFacingError(result.errors[0].reason));
      } else {
        setNotice(`${result.added} image${result.added === 1 ? "" : "s"} added.`);
      }
      if (result.added) setView("collection");
    } catch {
      setError(userFacingError("unreadable"));
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function onCapture() {
    setBusy(true);
    setError(null);
    try {
      const response = await chrome.runtime.sendMessage({ type: "CAPTURE_VISIBLE_TAB" });
      if (!response?.ok) {
        setError(response?.error || userFacingError("capture-failed"));
        return;
      }
      await refresh();
      setNotice("Screenshot added to your collection.");
      setView("collection");
    } catch {
      setError(userFacingError("capture-failed"));
    } finally {
      setBusy(false);
    }
  }

  async function onDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = items.findIndex((item) => item.id === active.id);
    const newIndex = items.findIndex((item) => item.id === over.id);
    const next = arrayMove(items, oldIndex, newIndex);
    setItems(next);
    await reorderCollection(next.map((item) => item.id));
  }

  async function onRemove(id: string) {
    const removed = items.find((item) => item.id === id);
    await removeFromCollection(id);
    setItems((current) => current.filter((item) => item.id !== id));
    if (removed) {
      URL.revokeObjectURL(removed.originalUrl);
      URL.revokeObjectURL(removed.thumbnailUrl);
    }
  }

  async function onClear() {
    revokeCollectionUrls(items);
    await clearCollection();
    setItems([]);
    setNotice("Collection cleared.");
    setView("home");
  }

  async function onGenerate() {
    if (!items.length) {
      setError(userFacingError("empty-collection"));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const blob = await generatePdf(items, settings, (state) => {
        const value = state.total ? Math.round((state.current / state.total) * 100) : 0;
        setProgress({
          label: state.phase === "preparing" ? "Preparing images…" : "Building PDF…",
          value,
        });
      });
      downloadBlob(blob, slugifyFilename(settings.title || "PDFguru notes"));
      setNotice("PDF downloaded.");
      setProgress(null);
    } catch (error) {
      const code = error instanceof Error && error.message === "empty-collection" ? "empty-collection" : "pdf-failed";
      setError(userFacingError(code));
      setProgress(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="app">
      <Header onHome={() => setView("home")} />
      <main className="main">
        {error ? <p className="banner banner-error">{error}</p> : null}
        {notice && !error ? <p className="banner banner-ok">{notice}</p> : null}

        <input
          ref={fileRef}
          type="file"
          accept={ACCEPT_ATTR}
          multiple
          hidden
          onChange={(event) => void onPickFiles(event.target.files)}
        />

        {view === "home" ? (
          <>
            <p className="tagline">Turn screenshots into clean PDFs.</p>
            {items.length > 0 ? (
              <div className="ready">
                {items.length} image{items.length === 1 ? "" : "s"} ready
              </div>
            ) : null}
            <div className="grid-actions">
              <button className="btn btn-secondary" type="button" disabled={busy} onClick={() => fileRef.current?.click()}>
                Add Images
              </button>
              <button className="btn btn-secondary" type="button" disabled={busy} onClick={() => void onCapture()}>
                Capture Screenshot
              </button>
              <button className="btn btn-secondary" type="button" onClick={() => setView("collection")}>
                View Collection
              </button>
              <button className="btn btn-primary" type="button" disabled={busy} onClick={() => setView("generate")}>
                Generate PDF
              </button>
            </div>
            <a className="footer-link" href="https://anmol110923.github.io/pdfguru/create" target="_blank" rel="noreferrer">
              Open full editor
            </a>
          </>
        ) : null}

        {view === "collection" ? (
          <>
            <div className="row">
              <p className="tagline" style={{ margin: 0 }}>
                {items.length} image{items.length === 1 ? "" : "s"}
              </p>
              <button className="btn btn-ghost" type="button" onClick={() => fileRef.current?.click()}>
                Add more
              </button>
            </div>
            {items.length === 0 ? (
              <p className="empty">No images yet. Add files, capture a tab, or right-click an image on the web.</p>
            ) : (
              <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={(event) => void onDragEnd(event)}>
                <SortableContext items={items.map((item) => item.id)} strategy={verticalListSortingStrategy}>
                  <div className="collection">
                    {items.map((item, index) => (
                      <SortableItem
                        key={item.id}
                        item={item}
                        index={index}
                        onPreview={setPreview}
                        onRemove={(id) => void onRemove(id)}
                      />
                    ))}
                  </div>
                </SortableContext>
              </DndContext>
            )}
            <div className="stack" style={{ marginTop: 12 }}>
              <button className="btn btn-primary btn-block" type="button" onClick={() => setView("generate")}>
                Generate PDF
              </button>
              <button className="btn btn-danger btn-block" type="button" onClick={() => void onClear()}>
                Clear Collection
              </button>
            </div>
          </>
        ) : null}

        {view === "generate" ? (
          <>
            <p className="tagline">Create a PDF from {items.length} image{items.length === 1 ? "" : "s"}.</p>
            <div className="field">
              <label htmlFor="title">Title</label>
              <input
                id="title"
                value={settings.title}
                placeholder="Study notes"
                onChange={(event) => setSettings((current) => ({ ...current, title: event.target.value }))}
              />
            </div>
            <div className="field">
              <label htmlFor="pageSize">Page size</label>
              <select
                id="pageSize"
                value={settings.pageSize}
                onChange={(event) =>
                  setSettings((current) => ({
                    ...current,
                    pageSize: event.target.value as PdfSettings["pageSize"],
                  }))
                }
              >
                <option value="a4">A4</option>
                <option value="letter">Letter</option>
                <option value="original">Fit to image</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="quality">Image fitting / quality</label>
              <select
                id="quality"
                value={settings.quality}
                onChange={(event) =>
                  setSettings((current) => ({
                    ...current,
                    quality: event.target.value as PdfSettings["quality"],
                  }))
                }
              >
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="compressed">Compressed</option>
              </select>
            </div>
            {progress ? (
              <>
                <p className="muted">{progress.label}</p>
                <div className="progress">
                  <span style={{ width: `${progress.value}%` }} />
                </div>
              </>
            ) : null}
            <div className="stack">
              <button className="btn btn-primary btn-block" type="button" disabled={busy} onClick={() => void onGenerate()}>
                {busy ? "Generating…" : "Download PDF"}
              </button>
              <button className="btn btn-secondary btn-block" type="button" onClick={() => setView("collection")}>
                Back to collection
              </button>
            </div>
          </>
        ) : null}
      </main>

      {preview ? (
        <div className="preview" onClick={() => setPreview(null)} role="presentation">
          <img src={preview.originalUrl} alt={preview.name} />
        </div>
      ) : null}
    </div>
  );
}
