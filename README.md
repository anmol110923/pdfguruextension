# PDFguru Chrome Extension

Student-first Chrome extension that turns screenshots and images into clean PDFs. Processing stays in your browser — images are not uploaded to a server.

Companion website: [PDFguru](https://anmol110923.github.io/pdfguru/) ([source](https://github.com/anmol110923/pdfguru))

## Development

```bash
npm install
npm run dev
```

`npm run dev` runs Vite in watch mode. After the first output appears, load `extension/dist` in Chrome and click **Reload** on `chrome://extensions` after each change.

## Build

```bash
npm run build
```

Output: `extension/dist`. Load that folder as an unpacked extension.

## Chrome installation

1. Open `chrome://extensions`
2. Enable **Developer mode**
3. Click **Load unpacked**
4. Select the `extension/dist` directory

## Architecture

```
shared/                   PDF + image processing (jsPDF + canvas)
extension/src/popup       React popup (home, collection, generate)
extension/src/background  Manifest V3 service worker
extension/src/content     On-demand CORS fallback for “Add to PDFguru”
extension/src/lib         IndexedDB collection + messaging
```

- **Popup** — add local files, capture the visible tab, review/reorder, generate a PDF with `shared/pdf.ts`.
- **Service worker** — context menu **Add to PDFguru**, tab capture, IndexedDB writes, toolbar badge.
- **Storage** — image blobs in IndexedDB; `chrome.storage.local` holds page order only. **Clear Collection** wipes both.
- **PDF generation** — runs in the popup (needs DOM canvas APIs). Fully client-side.

### Permissions

| Permission | Why |
|------------|-----|
| `storage` | Collection order + badge count |
| `contextMenus` | “Add to PDFguru” on images |
| `activeTab` | Capture the current tab / temporary access on user gesture |
| `scripting` | CORS fallback: read an image already on the page |

No `<all_urls>`, no backend, no authentication.

## Feature test checklist

1. Popup opens with PDFguru branding and the four actions.
2. **Add Images** — select PNG/JPG/WEBP files; thumbnails and count update.
3. Reorder (drag), preview, and remove items.
4. Right-click a web image → **Add to PDFguru**.
5. **Capture Screenshot** on a normal webpage (not `chrome://`).
6. Close the popup, open another tab, reopen — collection is intact.
7. **Generate PDF** — download opens; page order matches the collection.
8. **Clear Collection** empties the list and badge.

## Publishing to the Chrome Web Store

1. Zip `extension/dist` (not the source tree).
2. Create a developer account at the [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole).
3. Upload the zip. Provide store listing screenshots, a short description, and a privacy policy stating that images stay on the device.
4. Single purpose: “Turn screenshots and images into PDFs locally.”
5. Justify permissions (context menu, local storage, active tab capture).
6. Submit for review. Increment `version` in `extension/manifest.json` for each update.

## Limitations

- Some cross-origin images cannot be read (CORS / canvas taint).
- `chrome://`, Web Store, and some PDF viewer tabs cannot be captured.
- The popup does not include the full website crop editor.
- Very large collections may hit IndexedDB quota.
