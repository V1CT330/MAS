# Malawian App Store — Native Android app

This repository is the native React Native + Expo Android client for MAS. It is separate from the MAS WebApp and does not use a WebView.

## Current code status

- The app shell has User, Developer and Social modes.
- Developer dashboard data is queried from the existing MAS Supabase project for the signed-in developer.
- `src/screens/StoreScreen.tsx` contains a database-backed catalogue implementation. When Supabase is not configured, it shows an unavailable-catalogue message and clears the listing state. It does not insert sample listings.
- `index.ts` registers `NativeRoot.tsx`, which is the active runtime root. `App.tsx` is a legacy, unreferenced root and must not be treated as the source of truth for current navigation or screen wiring.
- `NativeRoot.tsx` mounts `StoreScreen` for User Mode and `SocialScreen` for Social Mode. These are native screens, not WebView routes.
- `src/screens/SocialScreen.tsx` contains database-backed Social functionality for posts, profiles, comments, connections, messages, notifications, media, investor profiles and opportunities. Production schema, storage, RLS and authenticated end-to-end behavior still require acceptance testing.
- `src/screens/DeveloperScreen.tsx` is mounted for Developer Mode. It includes the native dashboard and routes to the implemented publishing, product detail, analytics, verification, subscription, profile/settings, quality, reviews, notifications, resources, team, wallet and testing screens. Some WebApp destinations and workflows remain incomplete or explicitly unavailable in the native client; do not infer full parity from the presence of a route or screen.
- The current app shell does not intentionally route ordinary navigation to the MAS website. The Didit flow uses the MAS API endpoint to create a verification session; this is an API request, not a page handoff.
- The native Google OAuth callback is `mw.wealthgrid.mas://auth/callback`. Supabase redirect allowlisting and real-device authentication still require verification.
- Media, messaging and Social actions depend on the production Supabase schema, storage bucket policies, authenticated sessions and row-level security. They remain unverified on a real device.

## Configure the native build

1. In GitHub, open **V1CT330/MAS → Settings → Secrets and variables → Actions → Variables**.
2. Add the public client variables from the existing MAS Supabase project:
   - `EXPO_PUBLIC_SUPABASE_URL`
   - `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (or the public anon key if that is what the project currently uses)
3. These are public client values, not privileged secrets. Never add a Supabase service-role key, PayChangu secret, Didit secret or webhook secret to the Android app.
4. If these variables are absent, Supabase-backed features remain unavailable. The app must not substitute fictional users, posts or catalogue listings.
5. The OAuth redirect `mw.wealthgrid.mas://auth/callback` must be allowlisted in the existing Supabase Auth configuration. No project settings were changed as part of this code cleanup.
6. Run `npm install` and `npm run typecheck` locally before building.

## Android APK

- Latest verified production APK workflow: [GitHub Actions run 47700484637](https://github.com/V1CT330/MAS/actions/runs/47700484637), for main commit `556f43fa3501525744c00bb96834111f4ae8db62` (2026-12-06). All 21 build, signature/package verification, clean Android emulator install/launch and artifact-upload steps passed.
- Native checks: [run 47700484582](https://github.com/V1CT330/MAS/actions/runs/47700484582) — Expo configuration validation, TypeScript check and Android JavaScript bundle all passed.
- Artifact: `mas-android-release-apk`, ID `16008742838`; compressed artifact size 26,462,472 bytes; SHA-256 artifact digest `823c233f3c19c83082910d2015187b163663549ca5ee0b62243ac242f4e4e880`; expires 2026-12-20.
- The clean-emulator install and launch test passed for this exact main commit. Physical-device install/update, device-specific compatibility and real-user acceptance are not yet verified. Do not claim that all user installation failures are resolved based on emulator evidence alone.
- Package: `mw.wealthgrid.mas`; version `1.0.4`; versionCode `5`.
- Re-check the production build workflow and active Expo project identity before each release build. Production APK builds remain separate from development previews.

## Security

- Native React Native screens and controls; no WebView wrapper.
- Existing MAS Supabase backend, subject to deployed schema and row-level security.
- Provider credentials and privileged operations remain server-side.
- The native client must never mark a payment as paid or a developer as verified without server confirmation.

## Dependency and release verification

The production Android workflow uses `npm ci` against `package-lock.json`. The repository includes a controlled lockfile synchronization workflow that verifies a clean installation and native TypeScript checks before committing lockfile updates. Production APK builds remain separate from development previews.
