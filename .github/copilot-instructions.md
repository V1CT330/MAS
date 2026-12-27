# MALAWIAN APP STORE (MAS)
## Repository-wide GitHub Copilot Instructions

These instructions apply across this repository. MAS is an existing product, not a new-project scaffold.

## 1. Product identity and purpose

- Product: **Malawian App Store (MAS)**.
- Parent company: **Wealth Grid**. MAS is not “Wealth Grid Society”.
- Repository: **V1CT330/MAS**.
- Primary market: Malawi.
- Confirmed WebApp URL: https://malawian-app-store-j6pm.vercel.app
- Do not use the obsolete malawian-app-store.vercel.app domain.

MAS is a locally focused digital distribution platform intended to help Malawian developers, businesses, organisations and creators publish and distribute digital products. It addresses practical barriers involving international publishing platforms, foreign currency/payment access, publishing costs and discoverability of locally developed products.

The long-term vision includes a marketplace, developer publishing tools, product discovery and distribution, developer monetisation, user libraries, messaging, notifications, product updates, ratings/reviews, identity verification and administration.

Do not claim unfinished capabilities are live. The current marketplace focus is websites and supported digital package listings. Do not assume a complete native-app catalogue is already operational.

## 2. Product architecture

MAS has two related experiences:

### WebApp
- Web-based product experience and reference for shared product behaviour.
- Includes administration and web publishing/management workflows.
- Administration is WebApp-only.

### Native Android APK
- Genuine Expo/React Native application, **not a WebView wrapper**.
- Uses native screens, navigation and interactions.
- Must retain its own native implementation.
- Align behaviour with the WebApp where features overlap, without replacing native screens with embedded website pages.

Before editing, identify whether a file belongs to the WebApp or native application. Never assume similarly named files are interchangeable.

## 3. Technical facts

- Android package identifier: **mw.wealthgrid.mas**.
- Previously recorded app version: **1.0.4**.
- Previously recorded Android version code: **5**.
- Framework: Expo / React Native.
- Backend: Supabase.
- Production source branch: **main**.
- Existing repair branch: **repair/native-stability-functional-performance**.
- Existing draft PR: https://github.com/V1CT330/MAS/pull/19

Version values above are historical reference points; inspect the current configuration before changing or reporting them.

Supabase is used for authentication, data and storage. Preserve existing backend contracts and authorization rules.

## 4. Main product areas and expected behaviour

### Marketplace / App Store
Users discover products through search, filtering, categories and listing previews. Preserve product details, developer identity, screenshots, descriptions, ratings/reviews where implemented, and download or website-access actions.

### Product details
The complete details page may include product identity, icon, developer, category, metadata, statistics, screenshots, description/About content, install/download/open actions, save/share actions and privacy information. Preserve the lower sections and existing functionality when editing the header or upper portion. Never replace a complete page with a partial mockup.

### Developer Mode
Developer Mode contains developer dashboard and management tools, publishing/editing, product and release management, developer profile, monetisation wallet, integrations, Inbox/messaging and sidebar navigation.

The Android Developer Mode has an approved visual reference. Preserve its established colours, typography, spacing, dimensions and structure. Do not redesign the entire APK when asked to change Developer Mode.

Wallet balances, withdrawals and refunds must be real backend-backed functionality, not decorative controls or fabricated balances.

### Developer profiles
Profiles include profile image, a cover-photo upload area, developer identity, verification badge where applicable, Follow and Message actions, and developer projects/listings. The cover-photo area is reserved for the uploaded cover photo; do not place unrelated controls or features inside it. Follow behaviour should follow the developer and their projects as specified by existing product logic.

### Inbox and messaging
Preserve real message delivery, conversation loading, history, read receipts, avatars, navigation and authorization. Do not replace working messaging with static UI.

### User Library
Preserve saved products, installed-product records and download behaviour. Clearly distinguish removing an item from the MAS Library from uninstalling an application from the Android device. Keep confirmation prompts for destructive user actions.

### Notifications
Preserve loading, read/unread state, mark-all-as-read, dismiss actions, navigation and error handling.

### Miver identity verification
Miver is the current name for identity verification. Do not reintroduce the old “Proof ID” name. The intended flow includes secure document submission/storage, administrative review and approval/rejection. Identity documents must not be publicly accessible.

### Administration
Administration is WebApp-only. Never expose an admin dashboard as an ordinary APK feature. Hiding a button is not authorization; enforce access through backend permissions and secure routing.

### Social
Treat Social as a distinct product area. Do not change Social while working on unrelated marketplace or Developer Mode tasks unless explicitly requested.

## 5. Established design system

The marketplace uses a clean, Google Play-inspired visual language:

- Background: #FFFFFF
- Primary text: #202124
- Secondary text: #5F6368
- Active blue: #1A73E8
- Active chip background: #E8F0FE
- Active bottom-navigation pill: #D2E3FC

Use clear typography hierarchy, restrained font weights, readable body text and consistent line heights. Avoid unnecessary top bars, excessive card containers, heavy headings and arbitrary layout changes.

Established marketplace icon-card dimensions, where specifically used:
- 96dp × 96dp
- 20dp corner radius
- 1dp border in #E8EAED

These dimensions apply only to the relevant icon cards, not every component.

The approved Developer Mode reference takes precedence for Developer Mode. Do not apply unrelated marketplace styling to every screen. Never change established screen dimensions, margins, paddings, typography sizes or component sizing merely to accommodate a new implementation. Match the approved reference and existing component system.

## 6. Upload constraints

The maximum supported APK upload size is **100 MB per APK**. This is a maximum, not a minimum.

Client-side validation and Supabase Storage configuration must agree. Check actual byte limits and file type handling. A 100 MB configured limit does not prove reliable upload performance: consider mobile memory use, poor connections, timeouts, interrupted transfers and resumable uploads. Do not claim reliability unless tested.

Do not silently increase limits for unrelated file types or weaken validation.

## 7. Security and data rules

- Preserve and verify authentication and authorization.
- Respect Supabase Row Level Security (RLS).
- Keep identity documents and other private assets private.
- Use signed URLs for private storage objects where appropriate.
- Validate external URLs and use HTTPS for sensitive destinations.
- Never hardcode secrets, tokens or production credentials.
- Do not expose administrative routes or data through UI-only checks.
- Apply appropriate rate limits and input validation.
- Avoid logging sensitive user or authentication data.
- Do not change RLS policies, views, database schema or storage permissions without explicit authorization and a clear explanation of impact.

## 8. Mandatory shared-editing workflow

### Before editing
1. Inspect the current branch, working tree and latest repository state.
2. Check recent commits and open pull requests relevant to the task.
3. Read the complete target file and its relevant dependencies.
4. Determine whether it belongs to WebApp or native APK.
5. Trace navigation, state, API/database calls, storage behaviour and shared components.
6. Identify confirmed defects separately from hypotheses.
7. Check for concurrent edits; do not overwrite another contributor's work.

### While editing
1. Make the smallest change that fixes the confirmed problem.
2. Avoid full-file rewrites unless technically necessary.
3. Do not duplicate existing components or business logic.
4. Do not introduce unused code or unnecessary dependencies.
5. Do not change unrelated screens or product areas.
6. Do not alter established UI dimensions or design tokens without explicit approval.
7. Preserve existing functionality and backend contracts.
8. Do not make destructive database changes.
9. Do not change Vercel settings, production environment variables or deployment configuration without authorization.
10. Do not commit directly to main or merge a PR without explicit authorization.

### Shared Git workflow
- Synchronize with the latest branch before starting work.
- Use focused branches and descriptive commits.
- Review diffs before committing.
- Do not force-push over shared work.
- Keep changes isolated and reversible.
- If another contributor has changed the same file, reconcile the changes instead of overwriting them.
- Keep main as the production source.

## 9. Regression prevention

The priority is to improve MAS without reintroducing errors.

For every change:
1. Identify the root cause.
2. State what is confirmed and what is only a hypothesis.
3. Inspect dependencies and affected flows.
4. Make the smallest targeted change.
5. Check the affected screen and connected functionality.
6. Check navigation, authentication and permissions where relevant.
7. Run relevant lint, TypeScript, Expo and Android checks when available.
8. Report any tests that could not be run.

Never fix a visual defect by breaking functionality. Never fix one functional issue by changing unrelated established UI. Never remove a feature simply because it is inconvenient to maintain. If a proposed fix risks regression, explain the risk before proceeding and preserve a rollback path.

## 10. Development priorities

When asked to investigate or improve the product, use this order unless the user specifies otherwise:

1. **Stability:** crashes, broken navigation, authentication/session issues, stuck loading states and error handling.
2. **Functional completeness:** buttons must perform their intended actions; publishing, uploads, downloads, messaging and developer tools must connect to real operations.
3. **Performance and reliability:** reduce unnecessary requests and re-renders, handle network failures, control memory use and improve upload reliability.
4. **Visual consistency:** compare against approved references and fix only confirmed deviations without changing established dimensions.

Visual redesign is not permission to rewrite the app or change its sizing system.

## 11. Current stabilization work — inspect before touching

A repair branch and draft pull request already exist:

- Branch: **repair/native-stability-functional-performance**
- PR: https://github.com/V1CT330/MAS/pull/19

The branch contains a first repair set involving native account/Developer Mode switching, Developer Inbox, screenshot gallery, Library, listing details, Developer screen and Notifications. The Supabase app-assets bucket limit was raised to 100 MiB.

This work has not been fully verified through a TypeScript check, Android production build or physical-device testing. Do not assume it is production-ready. Inspect the current branch, PR and diffs before making further changes. Do not duplicate, overwrite or casually revert these repairs.

A known reliability concern is that a standard upload path may buffer large files in memory. Resumable upload support and real-device testing remain important before claiming 100 MB uploads are reliable.

Supabase advisor warnings were also observed, including RLS performance warnings and a SECURITY DEFINER view concern around public.public_profiles. No policy/view changes were authorized as part of that repair set. Do not alter them without investigating intended public profile visibility and obtaining approval.

## 12. Reporting requirements

For each task, report under these labels:

**Investigated**
- Files/systems inspected.
- Confirmed root cause.
- Potential impact and assumptions.

**Changed**
- Exact files modified.
- Exact changes and why they were needed.

**Verified**
- Checks actually executed and their results.
- Tests/builds not run, explicitly marked **untested**.
- Remaining risks and rollback method.

Also report approximate progress and whether production main was changed. Never describe an unrun test as passed. Never claim a deployment or production change succeeded unless the tool confirms it.

## 13. Core principle

**Preserve what works. Fix what is broken. Build what is missing. Do not introduce new problems while solving old ones.**

MAS is an existing product with established design decisions, native functionality and backend behaviour. Inspect first, make minimal reversible changes, and ask before destructive database operations, production configuration changes or merging into main.
