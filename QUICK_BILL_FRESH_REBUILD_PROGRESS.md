# QUICK BILL — Complete Fresh Rebuild Progress Tracker

**Target Firebase Project**: `spherical-minutia-pcbh2`  
**Target Firestore Database ID**: `ai-studio-quicklinephonepo-a7240f14-d0ab-47d0-87a5-2dd67366de60`  
**Sole Preserved Super Admin**: `gdrasel04@gmail.com`  
**Single-Shop Target**: `branch_1` — `Quick Line Phone`  
**Forbidden Old Project**: `quick-line-phone-main` (must never be referenced or connected)

---

## Stages

- [x] **Stage 0: Repo Audit & Architecture Verification**
  - Verified all Firebase configs (`firebase-applet-config.json`, `.firebaserc`, `src/firebase.ts`, `src/services/authService.ts`, `src/services/publicInvoiceReader.ts`, `src/utils/publicInvoiceLinks.ts`) point exclusively to `spherical-minutia-pcbh2`.
  - Identified remaining 2 UI text occurrences of `quick-line-phone-main` in `src/modules/Users/UsersView.tsx`.
  - Mapped all obsolete reset/checkpoint/reset-lock/legacy-queue symbols and multi-shop switcher UI points.
  - Verified `firestore.rules` compatibility for clean `v4` cloud sync doc isolation (`manifest_v4_*` and `shard_v4_*`).

- [x] **Stage 1: Configuration, Old Project Reference Removal & SW Cache Bump**
  - Update `src/config/appMode.ts` (`singleShopUiConversionEnabled: true`, single-shop metadata, remove old Phase 2A reset plan constants).
  - Replace `quick-line-phone-main` text in `src/modules/Users/UsersView.tsx` with dynamic `firebaseConfig.projectId`.
  - Bump Workbox & PWA Service Worker caches (`-v3` -> `-v4`, evicting `-v3`).

- [x] **Stage 2: Remove Obsolete Reset/Checkpoint System & Isolate Cloud/Local Fresh State**
  - Update `src/services/shardedSync.ts` to isolate v4 manifest/shard doc IDs from any pre-rebuild legacy cloud docs in `spherical-minutia-pcbh2`.
  - Remove reset-lock/checkpoint logic from `src/services/publicInvoiceService.ts`, `src/services/storage.ts`, `src/services/syncService.ts`, and `src/AuthenticatedApp.tsx`.
  - Add one-time clean local cutover (`quickbill_fresh_rebuild_v4_done`) + default `branch_1` (`Quick Line Phone`) baseline in `storage.ts`, preserving `subscription_plans` and Super Admin `gdrasel04@gmail.com`.

- [x] **Stage 3: Remove Reset UI & Convert Navigation/Management UI to Single-Shop Mode**
  - Clean `src/modules/Backup/BackupView.tsx` (remove Complete Fresh Start Factory Cleanup panel/modals/checkpoints while keeping Backup/Restore, IDB, PWA, Cloud Sync Health, and Sync Circuit Breaker).
  - Update `src/modules/Users/UsersView.tsx` (remove leftover `factoryReset*` modal/handlers; hide multi-shop Add/Create Shop & All-Shops Switcher UI when `APP_MODE_CONFIG.singleShopUiConversionEnabled` is true while keeping Licenses, Plans & Features, Staff Limits, Custom Features, Custom Roles, and Staff CRUD intact).
  - Update `src/components/common/Header.tsx` & `src/components/common/FirebaseAuthModal.tsx` (remove reset-lock/legacy-queue badges; show clean `Quick Line Phone` single-shop badge).

- [x] **Stage 4: Repo-Wide Verification & Final Report**
  - Run repo-wide greps verifying zero references to `quick-line-phone-main` and removed reset/checkpoint code.
  - Run `compile_applet` and `lint_applet` together and verify production build cleanliness.
