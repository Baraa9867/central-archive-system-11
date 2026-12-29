# Central Archive v10.5 — change and validation report

## Changes in this package

- `UploadDropzone.tsx`: document persistence is now awaited. A queue item is marked `completed` only after the App callback confirms that the document row was saved in Supabase.
- `UploadDropzone.tsx`: disables the false-success path when Google Drive sync is switched off or the selected storage provider is not Google Drive.
- `UploadDropzone.tsx`: surfaces the actual caught error message instead of replacing all errors with a generic message.
- `App.tsx`: `handleDocumentCreated` now returns an explicit `{ ok, errorMessage }` result.
- `googleDrive.ts`: Drive token cache and in-flight token requests are separated by Google account login hint, avoiding cross-account token reuse in one browser tab.
- `googleDrive.ts`: lookup by stable `jobId` is no longer restricted to the current month folder; hash-only lookup remains scoped to the current month folder.
- `scripts/static-check.mjs`: adds static assertions for the upload-persistence contract and per-account token cache.
- Added `.env.example` with blank placeholders and `.gitignore` rules for local secrets/build outputs.

## Checks actually run in this environment

- `node scripts/static-check.mjs` — passed.
- `tsc --noEmit` — could not be completed because project dependencies are not installed; TypeScript reported missing `react`, `lucide-react`, `@supabase/supabase-js`, and `tesseract.js` modules/types. The npm install attempt timed out, so no successful typecheck or Vite build is claimed.

## Important remaining limitations

- No live Supabase or Google Drive OAuth integration test was run.
- The upload flow still calls the existing `ca_reserve` and `ca_release` RPCs directly. It does not implement a durable `upload_jobs` state machine or server-side reconciliation for an ambiguous network timeout during reservation.
- If the Drive upload succeeds but the Supabase document insert fails, the Drive file may remain as an orphan and the reservation may remain until the database's existing cleanup behavior applies. This package does not add a cleanup worker or modify database functions.
- Drive `appProperties.ca_sha256` is metadata written by this application; this code does not download the Drive object and independently recompute its SHA-256.
- Database migrations are included as project files but were not executed or changed. Do not run them against the existing production database as part of this package update.

## Release status

Suitable for a GitHub code review / staging build after dependencies are installed. **Not certified production-ready** until `npm run check` succeeds in a normal Node environment and the Supabase + Google Drive integration is tested with non-business test files and a dedicated test account.
