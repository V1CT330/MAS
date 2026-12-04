# Malawian App Store — Native Android app

This repository is the native React Native + Expo Android client for MAS. It is separate from the MAS WebApp and does not use a WebView.

## Current code status

- The app shell has User, Developer and Social modes.
- Developer dashboard data is queried from the existing MAS Supabase project for the signed-in developer.
- `src/screens/StoreScreen.tsx` contains a database-backed catalogue implementation. When Supabase is not configured, it shows an unavailable-catalogue message and clears the listing state. It does not insert sample listings.
- `src/screens/SocialScreen.tsx` contains database-backed Social functionality for posts, profiles, comments, connections, messages, notifications and media.
- Important integration gap: the current `App.tsx` does not yet mount `StoreScreen` or `SocialScreen`. User Mode and Social Mode currently render placeholder content. Do not describe those screens as complete until they are connected to the app shell and tested.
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

The production build workflow and the active Expo project configuration must be checked before each build. A successful build is not a substitute for installing and testing the APK on a real Android device.

## Security

- Native React Native screens and controls; no WebView wrapper.
- Existing MAS Supabase backend, subject to deployed schema and row-level security.
- Provider credentials and privileged operations remain server-side.
- The native client must never mark a payment as paid or a developer as verified without server confirmation.


## Dependency and release verification

The production Android workflow uses `npm ci` against `package-lock.json`. The repository includes a controlled lockfile synchronization workflow that verifies a clean installation and native TypeScript checks before committing lockfile updates. Production APK builds remain separate from development previews.
