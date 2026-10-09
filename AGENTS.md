# BetterTabs / 栖签 Agent Guide

## Project intent

This repository is a Manifest V3 tab-archiving browser extension inspired by OneTab. The product name shown to users is **栖签**, while the historical `BetterTab` bookmark names, marker URLs, metadata format, and backup format are compatibility contracts and must not be renamed casually.

The extension supports Chrome/Edge and Firefox. It is intentionally local-first: archived tabs are ordinary browser bookmarks, browser bookmark sync provides same-browser cross-device sync, and there is no application server, telemetry, remote script, or external favicon request.

## Stack and entry points

- React 19 + TypeScript 5.9 + Vite 7.
- Tailwind CSS 4, small local shadcn-style primitives, Radix Dialog/Slot, CVA, and Lucide icons.
- `index.html` -> `src/main.tsx` -> `src/App.tsx` is the library, popup, and options UI.
- `src/background.ts` only registers the background service in `src/service.ts`.
- `public/manifest.json` is the Chromium/Edge source manifest.
- Node.js 22.12+ is the documented minimum. Use the committed `package-lock.json` with `npm ci`.

## Architecture map

- `src/model.ts`: shared types, defaults, URL safety, portable metadata encoding, OneTab text import/export, JSON backup import/export, and offline HTML export.
- `src/repository.ts`: the data and browser-API layer. It discovers bookmark roots, reconstructs snapshots, performs bookmark mutations, archives/restores tabs, preserves native tab groups, and imports data.
- `src/messages.ts`: the complete UI/background message union, runtime validation, size limits, and trusted extension-page check.
- `src/service.ts`: serialized background command dispatcher plus action, context-menu, command, omnibox, install, and startup listeners.
- `src/diagnostics.ts`: real-browser destructive-but-isolated self-test. It creates uniquely named temporary bookmarks and a test window, then verifies and removes only those IDs.
- `src/App.tsx`: the main UI and interaction state. There is no router; query parameters select popup/search behavior, `#settings` opens settings, and a single modal state selects dialogs.
- `src/demo.ts`: browser-page preview adapter and local sample data. Outside an extension origin, UI requests are handled here and persisted under localStorage key `bettertab-demo`; this path must never touch real tabs/bookmarks.
- `src/components/ui.tsx`: local Button and Modal primitives.
- `src/styles.css`: all application styling and responsive/popup layouts.
- `src/test/chrome.ts`: in-memory Chrome API fixture used by unit tests.
- `src/repository.test.ts`: storage, archive, restore, ordering, import/export, and data-safety tests.
- `src/service.test.ts`: message trust/validation, serialized dispatch, browser events, portability, and Edge behavior tests.
- `scripts/build-firefox.mjs`: copies the Chromium build, rewrites the Firefox manifest, and rebundles the background script as IIFE.
- `scripts/package-github.mjs`: packages both browser builds and writes SHA-256 checksums.
- `docs/TESTING.md`: authoritative manual Chrome/Edge/Firefox acceptance checklist.
- `docs/IMPLEMENTATION-STATUS.md`: implemented behavior, known limitations, and outstanding real-browser validation.
- `docs/RELEASE.md`: release artifacts, signing constraints, and publication checks.

## Storage model and compatibility contracts

Bookmarks, not React state or extension storage, are the source of truth for archived content.

```text
browser bookmark area
└── BetterTab root folder
    ├── root marker bookmark: https://bettertab.invalid/root/v1
    └── archive group folder
        ├── metadata bookmark: https://bettertab.invalid/meta/v1#<encoded JSON>
        └── ordinary URL bookmarks (archived tabs)
```

- `ROOT`, `ROOT_URL`, `META_TITLE`, `META_URL`, metadata version `1`, and backup format/version in `src/model.ts` are persisted compatibility boundaries.
- A root can be found by its legacy title or portable marker, so a renamed root remains readable. Multiple roots are displayed; never silently merge or delete them.
- Prefer a writable bookmark parent with `syncing=true`; otherwise use the browser's ordinary/unfiled area and report the status honestly. Firefox cannot expose the same sync-state signal.
- Bookmark node IDs are device-local. Metadata uses a UUID for portable group identity and item state is keyed by URL.
- A group is a bookmark folder. Logical `folder` classification is metadata, although nested folders manually created in the bookmark manager are traversed and exposed.
- Actual links remain visible if metadata is absent or corrupt. Corrupt metadata fails closed as locked so destructive actions cannot silently delete data.
- Settings, `lastError`, and the latest diagnostic report use `chrome.storage.local`; archived tabs and synced group/item state do not.
- Restoring the last item intentionally leaves an empty group so its note and metadata survive.
- Same-URL items inside one group share metadata state because `Meta.items` is keyed by URL. Preserve this known limitation unless performing an explicit data migration.

## Safety invariants

These rules are more important than matching a UI interaction exactly:

1. Archive writes and verifies every bookmark before closing any source tab.
2. Immediately before closing, re-read each source tab and close it only if its URL has not changed.
3. A partial bookmark-write failure leaves source tabs open and keeps partial saved data for recovery.
4. A partial restore failure may leave opened tabs, but retains the entire archive. Remove archived items only after all requested tabs open successfully.
5. Duplicate, pinned, excluded, unsupported, and inaccessible tabs stay open.
6. Locked groups allow only the explicit unlock patch; otherwise they reject edits, moves, trash, and permanent deletion. Restoring a locked group always retains its bookmarks.
7. Deletion moves content to metadata-backed trash. Permanent deletion is allowed only for unlocked trashed groups without child folders.
8. Never remove a folder tree merely because its shape is unexpected. Nested folders block group deletion.
9. Only `http:`, `https:`, `file:`, and `ftp:` URLs are archivable/importable. Reserved `bettertab.invalid` URLs and executable/internal schemes are rejected as user items.
10. Validate an entire text/JSON import before its first write; escape titles and URLs in offline HTML.
11. Treat UI messages as hostile input: keep `validateMessage` exhaustive, bounded, and aligned with the TypeScript union. Accept messages only from this extension's exact `index.html` origin/path.
12. Keep background writes serialized through `enqueue`; this prevents races such as duplicate root creation.
13. Never imply that a successful local bookmark write proves remote sync completion.

## Request flow

In an installed extension, `src/demo.ts::request` sends a message to the background. Archive requests are supplemented with the current window ID. `src/service.ts` checks the exact sender page, validates the payload, serializes it, and delegates to `Repository`. The UI reloads a fresh bookmark-derived `Snapshot` after mutations and also debounces bookmark/storage event reloads.

In Vite web preview, the same UI calls `demoRequest` instead. Keep real and demo behavior reasonably aligned for organization features, but archive, library, bookmarks, and diagnostics are extension-only capabilities.

When adding or changing a command, update all applicable layers:

1. `Message` and `validateMessage` in `src/messages.ts`.
2. `dispatch` in `src/service.ts`.
3. `Repository`/model behavior and focused unit tests.
4. `demoRequest` if the interaction exists in web preview.
5. `App.tsx` caller and user-visible errors/success state.

When adding a setting, update `Settings`, `defaults`, `normalizeSettings`, message validation, install/startup behavior if relevant, demo normalization, UI controls, and tests for corrupted/legacy values.

## UI behavior worth preserving

- Views: all, starred, quick list, tasks, logical folder, and trash.
- Search covers group title/note and item title/URL; `/` focuses search; `bt` is the omnibox keyword.
- A `?popup=1` page starts on the quick list and exposes an explicit full-library action.
- Dragging supports item reorder, cross-group moves, bottom-drop group creation, group reorder, and merging a group's links into another group. Locked/trash restrictions still apply.
- Selection enables restore, move, copy, export, and trash across groups.
- Group/item star, quick-list, task, note, lock, category, native-tab-group, and trash state is persisted in metadata bookmarks.
- Theme supports light/dark/system. Browser name checks currently use the user agent for Firefox and Edge-specific copy/URLs.
- The extension UI is Chinese. Follow the existing product voice for visible strings and preserve accessible labels, roles, keyboard handling, and confirmation for irreversible actions.

## Browser builds

`npm run build` performs TypeScript checking, builds the UI/assets to `dist`, and bundles `src/background.ts` as an ESM MV3 service worker for Chrome/Edge.

`npm run build:firefox` first builds Chromium, copies `dist` to `dist-firefox`, removes `minimum_chrome_version`, changes the background entry to `background.scripts`, adds Gecko ID/minimum-version/data-collection metadata, and rebundles `background.js` as IIFE. Do not edit generated `dist*` files; change source or `scripts/build-firefox.mjs`.

`npm run package:github` builds both variants and creates ignored release ZIPs plus checksums. Package and manifest versions must match. Firefox's ZIP is unsigned and only suitable for temporary developer loading; a normal install requires a Mozilla-signed XPI.

## Validation commands

Run from the repository root:

```sh
npm ci
npm test
npm run check
npm run build:firefox
# Release-affecting changes:
npm run package:github
# When web-ext is available:
web-ext lint --source-dir dist-firefox
```

There is no automated DOM/UI suite. Unit tests use an in-memory API and do not prove real service-worker lifecycle, browser UI, permissions, drag/drop, native tab groups, bookmark sync, or Firefox compatibility.

For feature changes, add focused Vitest coverage for model/repository/service behavior, then manually load and exercise both outputs:

- Chrome/Edge: load unpacked `dist` from the extensions page with developer mode enabled.
- Firefox: open `about:debugging`, choose temporary add-on, and select `dist-firefox/manifest.json`.
- In each browser, inspect extension errors, run **设置与偏好 -> 运行浏览器自检**, and test the changed UI path with disposable HTTP(S) tabs/bookmarks.
- Re-run the relevant cases in `docs/TESTING.md`. Browser testing that creates or deletes tabs/bookmarks must use disposable test data, and permanent-delete checks must target IDs created for that test.
- Web preview (`npm run dev`) is useful for visual work only; it does not exercise extension APIs.

## Change checklist

- Preserve existing user changes and never rewrite unrelated files.
- Prefer small changes in the owning layer; `App.tsx` is large, but do not introduce a new state framework for a narrow feature.
- Maintain strict TypeScript and existing Prettier-compatible formatting. There is no lint script.
- For bookmark mutations, think through partial failure, current bookmark position, device-local IDs, locked/trash state, nested folders, and same-URL metadata.
- For cross-browser API changes, confirm Chrome type availability and Firefox MV3 support, then build both formats.
- If permissions change, update `public/manifest.json`, `docs/STORE-LISTING.md`, privacy wording, and manual acceptance coverage.
- If behavior or known limitations change, update `README.md`, `docs/IMPLEMENTATION-STATUS.md`, and `docs/TESTING.md` as appropriate.
- If releasing, keep `package.json`, `public/manifest.json`, any hard-coded UI version label, release scripts/docs, artifact names, and checksums consistent. Never commit signing keys, `release/private`, `dist`, `dist-firefox`, `release`, profiles, or `node_modules`.
- Do not claim complete OneTab parity: public share URLs/QR/revocation and OneTab's private encrypted cloud are intentionally not implemented.
