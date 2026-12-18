# GoPanda Vision

**GoPanda Vision** is GoPanda's customer app for AI-powered 3D room scanning and renovation planning, with interior
design and material planning to come. The repository, bundle IDs and schemes keep the technical name
`gopanda-ai-planner`, and the backend routes stay `/api/planner`.

A customer signs in with their **existing GoPanda customer account** (same sign-in as gopanda-mobile) and then:

1. describes a renovation project (title, description, postcode, budget range, start, standard),
2. plans it with the AI assistant, which asks follow-up questions, proposes trades (plumber, electrician, tiler,
   carpenter, demolition …), drafts tender texts, suggests measurements and shows an indicative estimate,
3. measures rooms with a LiDAR scan (Apple RoomPlan), a guided ARCore capture, by typing them in, by **drawing them on
   a grid** (any shape, with doors and windows) or by **importing a floor-plan photo** (AI suggests rooms and sizes),
4. adds photos and video,
5. **redesigns rooms with AI** (AI design tab): restyle a room photo in a preset style (Modern, Scandinavian,
   Minimalist, Industrial, Vintage, Luxury, Japandi, Boho, Coastal, Farmhouse, Mid-century, Classic), replace an object
   ("replace the table with an aquarium", optionally marked on the photo), match a reference picture or an inspiration
   gallery picture, or generate from a free prompt; regenerate, favourite, compare before/after, share,
6. **furnishes rooms** (Furnish tab): ~40 catalogue pieces placed in the measured rooms, dragged in the 2D plan, rotated,
   resized, recoloured, duplicated and deleted, plus wall paint and floor material per room, all shown in 3D,
7. collects favourites on **design boards** (by room, style or project, compared side by side),
8. sees the rooms in 3D (all floors stacked or one floor at a time, dollhouse cutaway) and as a 2D floor plan,
9. edits the trades, chooses which ones to publish as Panda Anbud requests (free), confirms on a screen that shows
   exactly what providers will see, and then follows each request.

Product rules, enforced in the UI:
- **The AI suggests and the customer decides.** Every AI action is a card the customer accepts or ignores. Nothing is
  published without the confirmation screen (`acknowledged: true`).
- **Measurements are never shown as verified unless a professional verified them.** Every value shows its source
  (LiDAR scan, camera measurement, manual, AI suggestion …) and status. Critical values (doors, windows, ceiling
  height, every scanned value) are marked "må kontrollmåles".
- **Estimates are always "veiledende" (indicative).** With no data there is no price, and the app says why.
- Only CLEAN photos and video that the customer chose to share reach providers. Address and budget stay hidden
  until the customer selects a provider.
- **AI designs are illustrations**, labelled "AI-illustrasjon", never technical drawings or offers. Furnishing is a
  design layer and never changes measurements. Plan-import rooms are AI suggestions added as unconfirmed values.
- **Backend phase 2 needed:** the design studio, inspiration gallery, layout sync and plan import call routes in the
  contract's "Design studio, furnishing and plan import" section. Until the server has them (and `/config` reports
  `designEnabled` / `planImportEnabled`), the app shows "not switched on yet"; furnishing is kept on the device and
  boards always live on the device. Hand-drawn rooms need nothing new (normal MANUAL capture upload).
- **Not built yet:** Material Finder / product catalogue with real products and prices (awaiting approval),
  subscriptions/paywall, AR furniture placement.

The API contract is in [`docs/planner-api-contract.md`](docs/planner-api-contract.md). It includes the binding
"Geometry definitions" that the backend and every client implement identically.

| | Development | Preview (TEST) | Production |
|---|---|---|---|
| Name | GoPanda Vision DEV | GoPanda Vision TEST | GoPanda Vision |
| Bundle ID / package | `com.gopanda.aiplanner` | `com.gopanda.aiplanner.preview` | `com.gopanda.aiplanner` |
| Scheme | `gopanda-ai-planner-dev` | `gopanda-ai-planner-test` | `gopanda-ai-planner` |
| EAS profile / channel | `development` | `preview` | `production` |

The variant comes from `APP_VARIANT` (set per profile in `eas.json`; unset means development).

## Layout

```
App.tsx                      sign-in gate → projects → new project / project workspace
src/api/                     planner API client + contract types (every route in plannerApi.ts)
src/auth/                    customer sign-in, copied from gopanda-mobile src/auth (origin noted in each file)
src/geometry/                PURE TS: PlanGeometry v1, area formulas, validation, RoomPlan/ARCore/manual converters,
                             3D mesh description, 2D floor plan (shareable with web/admin; no React, no three)
src/three/                   three.js adapter (buildScene), orbit camera + label projection, ModelViewer (expo-gl +
                             @react-three/fiber/native), FloorPlanView (react-native-svg)
src/capture/                 capture method choice, ARCore result parser, capture upload (submitCapture), device glue
src/upload/queue.ts          persistent SAS upload queue (resume + retry with back-off)
src/design/                  PURE TS: design styles + request builder, design boards store, furniture catalogue + layout
                             operations (place, move, rotate, scale, finishes, parse), hand-drawn rooms → PlanGeometry
src/planner/                 view logic: badges, publish preview, estimate, forms, error texts, floor names
src/state/                   API + upload queue, design boards (device), project geometry + furnishing layout hooks
src/screens/                 screens and workspace tabs (planning, rooms, AI design, furnish, 3D, media, trades), boards
src/i18n/                    nb (primary) and en
modules/roomplan/            local Expo module, Swift: Apple RoomPlan (iOS 17+, LiDAR)
modules/arcore-room/         local Expo module, Kotlin: ARCore guided capture (Android)
tests/                       node:test unit tests via tsx
```

## Run locally

```sh
npm ci
cp .env.example .env          # fill in EXPO_PUBLIC_API_URL and EXPO_PUBLIC_KEY (test API, same values as gopanda-mobile)
npx expo run:android          # or: npx expo run:ios --device   (development build; Expo Go has no RoomPlan/ARCore/GL)
npm run typecheck && npm test
npx expo export --platform android --output-dir <temp dir>   # bundle check without a device
```

`android/` and `ios/` are generated by `npx expo prebuild` or EAS (Continuous Native Generation) and are git-ignored.
Do not commit them.

## Environment variables

| Name | Where | Purpose |
|---|---|---|
| `APP_VARIANT` | eas.json per profile | development / preview / production |
| `EXPO_PUBLIC_API_URL` | `.env` locally, EAS environment variables in builds | GoPanda API root (`…/api`) |
| `EXPO_PUBLIC_KEY` | `.env` locally, EAS environment variables | Customer sign-in public key (same as gopanda-mobile) |

No secret values are committed. Set them per EAS environment, e.g.
`eas env:create --environment preview --name EXPO_PUBLIC_API_URL --value https://… --visibility plaintext`.

## One-time setup (owner)

1. **EAS project**: `@gonadns-team/gopanda-vision-app` (`extra.eas.projectId` in `app.json`, written by `eas init`).
   The slug is `gopanda-vision-app`; repo, bundle IDs and app schemes keep the technical name. Create the EAS environment
   variables above for `development`, `preview` and `production`. EAS updates switch on automatically when the
   project id exists (`app.config.ts`).
2. **Builds**: `npm run build:dev:ios` / `npm run build:dev:android` (development client for field tests),
   `npm run build:preview:android`, `npm run build:production`.
3. **Firebase / push (later)**: the app has no push yet. When it does, register `com.gopanda.aiplanner` and
   `com.gopanda.aiplanner.preview` in Firebase (Android + iOS), add `google-services.json` /
   `GoogleService-Info.plist` (or EAS file variables) and wire them in `app.config.ts`, like gopanda-anbud-partner.
4. **Google sign-in**: native Google sign-in (`src/auth/nativeGoogle.ts`, copied from gopanda-mobile) for registered
   customers. Set per EAS environment: `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` (the web client the backend checks, same
   as gopanda-mobile), `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` and `EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID`. The iOS and
   Android clients belong to one bundle ID, so `preview` (`com.gopanda.aiplanner.preview`) and
   `development`/`production` (`com.gopanda.aiplanner`) each need their own. Each Android client also needs the
   SHA-1 of the EAS keystore for that profile (`eas credentials -p android`), plus the Play app-signing SHA-1 for
   production. The iOS URL scheme is derived from the iOS client ID in `app.config.ts`, so a new iOS client ID
   needs a new build. Without the variables the Google button is hidden.
   **Apple and Vipps (later)** need the return schemes `gopanda-ai-planner(-test|-dev)://auth/social` to be
   allowed on the backend.
5. **Stores**: create the App Store Connect app (`com.gopanda.aiplanner`) and the Play Console app, with the listing
   name "GoPanda Vision", privacy declarations (camera, photos, video, LiDAR room data) and GoPanda Vision art.
   The app uses the shared GoPanda branding in `assets/branding` until then. Play listing: ARCore is
   `optional`, so the app installs on every device.

## Room capture and 3D: how it works

Every method produces the same **PlanGeometry v1** (metres, y up, floor at y = 0, counter-clockwise floor polygon).
The app validates it with the server's rules (`src/geometry/validate.ts`) before uploading, through
`POST /rooms/:id/captures/upload-url` → PUT to SAS → `POST /captures/:id/complete`. The server then creates derived
measurements with status **UNCONFIRMED**.

| Method | Device | Implementation |
|---|---|---|
| `ROOMPLAN` | iPhone/iPad with LiDAR, iOS 17+ | `modules/roomplan/ios`: `RoomCaptureView` full screen with Avbryt / Neste rom / Ferdig. Between rooms the session stops with `stop(pauseARSession: false)`, so every room shares one ARKit world frame. Several rooms are merged with `StructureBuilder` for the USDZ. The module exports a flat JSON per room (walls, doors, windows, openings, objects with column-major transforms and dimensions), Apple's Codable `capturedRoom.json` and `room.usdz`. `src/geometry/roomplan.ts` (pure, tested) converts the flat JSON to PlanGeometry: wall endpoints from transform ± width/2, openings placed on their parent wall (nearest wall otherwise) with offset to the near edge, sill from height above the floor, objects as boxes, floor outline by chaining wall endpoints (convex hull fallback). |
| `ARCORE_GUIDED` | ARCore-capable Android | `modules/arcore-room/android`: `GuidedCaptureActivity` with a camera background (GLES OES texture), a centre reticle and four steps. (1) Wait for the floor: the lowest tracked upward plane. (2) Corners: the reticle ray is intersected with the floor plane and snapped to a Depth API point within 15 cm when depth is supported. (3) Ceiling height: a wall/depth hit 1.5–5 m above the floor, or typed. (4) Doors/windows: two bottom corners plus the typed height. `src/geometry/arcore.ts` (pure, tested) builds walls and openings. Confidence is MEDIUM with depth and LOW without. |
| `MANUAL` | every device | Length, width, ceiling height, doors and windows typed in mm, cm or m. Areas follow the contract's manual formula. The 3D view draws the room as a rectangle. |

**3D**: `src/geometry/mesh.ts` turns PlanGeometry into renderer-neutral boxes. Walls are split around openings into
pieces with a sill below and a lintel above. Floors become polygons and there is one label per wall. `src/three/` builds
three.js meshes from that and renders them with `@react-three/fiber/native` on `expo-gl`. One finger orbits and two
fingers zoom. Wall lengths are native text projected with the same camera. **2D**: `src/geometry/floorplan.ts` →
react-native-svg, with wall lengths outside each wall. Doors are brown and windows blue.

## Testing on devices (native code cannot run in CI)

Use a development build (`npm run build:dev:ios` / `build:dev:android`, or `npx expo run:ios --device` /
`npx expo run:android --device`). Fill in `.env`, sign in with a test customer, create a project and add a room.

**LiDAR iPhone** (iPhone 12 Pro or later Pro / iPad Pro, iOS 17+):
1. Rom og mål → Mål opp → "Skann med LiDAR (RoomPlan)". Camera permission: Norwegian text.
2. Scan slowly along every wall, then tap Ferdig. Check that the 3D tab shows the room, that wall lengths are plausible
   and that doors and windows sit in the right walls.
3. Repeat with "Skann flere rom": two adjacent rooms, Neste rom between them. Both rooms must line up in 3D.
4. On a non-LiDAR iPhone the RoomPlan buttons must not appear, and manual entry must be offered.
5. Xcode console: no `E_EXPORT` / `E_PROCESSING`. In the backend, the capture has `capturedRoom.json`, `room.usdz` and
   `geometry.json`.

**ARCore Android phone** (on Google's ARCore supported-devices list; a Depth API device such as a Pixel is
preferred):
1. Rom og mål → Mål opp → "Mål med kamera (ARCore)". If Google Play Services for AR is missing, the install button
   appears first.
2. Move the phone over the floor until the corner step appears. Aim at each wall-floor corner in walking order and tap
   "Legg til hjørne". Then "Ferdig med hjørner", the ceiling height (aimed or typed), and the doors/windows.
3. Check the 3D and 2D views. Test once with tracking lost (cover the camera): the add button must be disabled.
4. On a phone without ARCore only manual entry is offered.

### Field-testing accuracy against a laser meter

`UNCERTAINTY_MM` in `src/geometry/derive.ts` (RoomPlan 30 mm, ARCore 60 mm) are **planning estimates**, not measured
values. Before showing tighter numbers, replace them with field results:

1. Pick at least 5 real rooms of different kinds: a small bathroom, a bedroom, a living room, an L-shaped room, a room
   with sloped walls or clutter. Use both lighting conditions (daylight and evening).
2. Reference values: a laser meter (e.g. Leica DISTO / Bosch GLM, ±1.5–2 mm). Measure each wall length at floor
   level, the ceiling height in 2 places, and each door and window (width × height, inside the frame). Measure
   twice and use the mean.
3. Capture each room 3 times per method and device (RoomPlan on 2 LiDAR models; ARCore on one depth and one
   non-depth phone). Note the device, OS, light and operator.
4. Export the derived measurements (Rom og mål, or the backend capture) and compute per kind: mean error, and the
   95th-percentile absolute error (mm). Note any outliers (glass walls, mirrors, open doors).
5. Set `UNCERTAINTY_MM` per method to the 95th percentile. Keep "må kontrollmåles" for doors, windows and ceiling
   height regardless. Record the results in `docs/` with date and devices.

## Tests and CI

- `npm run typecheck`: `tsc --noEmit` over the app, tests and module wrappers.
- `npm test`: `node:test` via `tsx` (`tests/*.test.ts`). It covers the geometry formulas and their
  definitions (counter-clockwise normalisation, self-intersection rejection, opening bounds, half-away-from-zero
  rounding), the RoomPlan / ARCore / manual converters, the mesh and floor plan, the three.js scene, the orbit and
  label projection, the API client, the upload queue, the capture submit flow, design requests, design boards, furniture layout operations, hand-drawn rooms, the dollhouse / single-floor / furniture model options, auth session handling, config
  variants, view logic and i18n completeness.
- CI: `.github/workflows/ci.yml` (npm ci, typecheck, test on PRs and pushes to main) and `gitleaks.yml`.
