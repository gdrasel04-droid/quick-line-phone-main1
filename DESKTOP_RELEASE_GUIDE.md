# QUICK BILL — Windows Desktop Build & GitHub Release Guide

This project is pre-configured for:
- **GitHub Releases Repository:** `gdrasel04-droid/quick-line-phone-main1`
- **Live Cloudflare Web URL:** `https://quick-line-phone-main1.pages.dev/`

---

## 1. Build Windows Setup & Portable EXE

On your Windows PC (in the project root folder):

1. Double-click **`BUILD-PORTABLE-EXE.bat`** (or run it in Command Prompt).
2. Enter the new version number when prompted (for example `1.0.0` or `1.0.1`, or press **Enter** to keep the current version).
   - Both `electron-app/package.json` and `electron-app/desktop-release.config.json` update automatically.
   - The script builds the web app, bundles `electron-app/app-dist/`, embeds `electron-app/assets/icon.ico`, and packages the Windows executables.
3. Once finished, verify these **3 files** inside `electron-app/release/`:
   - `latest.yml`
   - `QUICK-BILL-Portable-<version>.exe`
   - `QUICK-BILL-Setup-<version>.exe`

---

## 2. Publish on GitHub Releases (Auto-Update + Login Download Button)

1. Open:
   `https://github.com/gdrasel04-droid/quick-line-phone-main1/releases/new`
2. Set **Choose a tag** to `v<version>` matching your build (for example `v1.0.1`).
3. Set **Release title** (for example `QUICK BILL v1.0.1`).
4. Drag and drop **all 3 files** from `electron-app/release/`:
   - `latest.yml` *(required for automatic in-app updates)*
   - `QUICK-BILL-Portable-<version>.exe`
   - `QUICK-BILL-Setup-<version>.exe` *(used by the Login Page "Download PC App" button and auto-updater)*
5. Ensure **"Set as the latest release"** is checked, then click **Publish release**.

Once published:
- Browser users clicking **Download PC App** on the Login page download `QUICK-BILL-Setup-<version>.exe` directly.
- Existing installed Windows Desktop App users automatically detect the new release (via `latest.yml`) on startup or when clicking **Check for Desktop Updates** in **Settings → Shop Details**.

---

## 3. Optional Cloudflare Pages Environment Variables

Default settings already point to `gdrasel04-droid/quick-line-phone-main1`, so public releases work out of the box.
If you ever switch repositories or use a private repository, configure these in **Cloudflare Pages → Settings → Environment variables**:

- `GITHUB_RELEASE_REPO`: `gdrasel04-droid/quick-line-phone-main1`
- `VITE_GITHUB_REPO`: `gdrasel04-droid/quick-line-phone-main1`
- `GITHUB_TOKEN`: *(only required if the GitHub repository is Private)*
