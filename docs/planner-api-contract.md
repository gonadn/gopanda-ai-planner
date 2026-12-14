# Panda AI Planner – API contract v1 (phase 1)

Backend: joserver (`planner/` module, schema `planner`, db script 157). Clients: the separate **GoPanda AI Planner** app
(repo gopanda-ai-planner), gopanda-mobile + GoPanda web (read-only plan view when creating or viewing a tender),
Panda Anbud Partner app (provider view), Panda Admin.

Product rules (UC-PA-007 + user decisions 2026-12-13):
- The AI suggests; the customer decides. AI never publishes, never confirms measurements, never accepts offers, never
  changes agreements, never claims technical approval. Work that needs authorised/qualified professionals is flagged.
- Measurements: integer millimetres. Areas are computed by the server, never by the AI. Source CUSTOMER | PROVIDER |
  AI_SUGGESTED; status UNCONFIRMED | CUSTOMER_CONFIRMED | PRO_VERIFIED. AI_SUGGESTED is always UNCONFIRMED.
- One project → several trade requests (one pandaservices.ServiceRequest per chosen service); or one TOTAL_CONTRACTOR
  request. The TOTAL_CONTRACTOR category exists but is disabled until compliance approval.
- Publishing is free for customers (the request fee is WAIVED for planner-published requests).
- Estimates are indicative ranges only, from admin-set ServiceDefinition EstimateFrom/EstimateTo; no data → no price,
  with an explanation.
- Media is private. Upload → QUARANTINED → scan → CLEAN | BLOCKED | FAILED. Only CLEAN media is ever readable, and only
  CLEAN + shareWithProviders media reaches providers. EXIF/GPS is stripped from photos.
- Malware scanning: `MALWARE_SCAN_MODE` = `mock` (local/dev/test/staging, default outside production) | `defender`
  (production, mandatory). Production refuses uploads unless Defender for Storage is verified enabled.
- AI image analysis is OFF by default (admin setting `imageAnalysisEnabled`).
- Retention: room photos/video are deleted 90 days after the project is closed (admin setting `mediaRetentionDays`).

Auth: the existing GoPanda CUSTOMER account and tokens (same sign-in as gopanda-mobile). All `/api/planner/*` customer
routes require a customer token; every object is owner-checked (404 if it is not yours).

Errors: `{ "error": { "code": "snake_case", "message": "..." } }`. Common codes: `not_found`, `validation_failed`,
`version_conflict` (409), `planner_disabled` (503), `not_installed` (503, before db 157), `media_not_clean`,
`upload_too_large`, `unsupported_media_type`, `malware_scanning_unavailable` (503), `ai_unavailable`.

## Customer

```
GET    /api/planner/config
       → { enabled, imageAnalysisEnabled, maxPhotoBytes, maxVideoBytes, maxMediaPerProject, mediaRetentionDays,
           categories: [{ code, name, enabled, services: [{ code, name, estimate: {from,to}|null }] }] }

POST   /api/planner/projects            { clientRequestId, title, description?, postcode?, city?, addressLine?,
                                          budgetFromNok?, budgetToNok?, desiredStart?, standard?: "BASIC"|"STANDARD"|"PREMIUM" }
GET    /api/planner/projects            → { items: ProjectSummary[] }
GET    /api/planner/projects/:id        → Project (full, see below)
PATCH  /api/planner/projects/:id        { rowVersion, ...same fields }        409 version_conflict
DELETE /api/planner/projects/:id        only DRAFT/PLANNING (soft delete + media deletion)

POST   /api/planner/projects/:id/rooms  { name, floor?, roomType? }  → Room
PATCH  /api/planner/rooms/:id           { name?, floor?, roomType? }
DELETE /api/planner/rooms/:id
POST   /api/planner/rooms/:id/measurements  { kind: "LENGTH"|"WIDTH"|"HEIGHT"|"DOOR"|"WINDOW", valueMm, widthMm?, heightMm?, label? }
       (DOOR/WINDOW use widthMm + heightMm) → Room (with recomputed areas)
POST   /api/planner/measurements/:id/confirm   (customer confirms an UNCONFIRMED value)
DELETE /api/planner/measurements/:id

POST   /api/planner/projects/:id/media/upload-url  { kind: "PHOTO"|"VIDEO", contentType, bytes, roomId? }
       → { mediaId, uploadUrl, method: "PUT", headers: { "x-ms-blob-type": "BlockBlob", "Content-Type": ... }, expiresAt }
POST   /api/planner/media/:id/complete             → Media (status QUARANTINED, then CLEAN/BLOCKED/FAILED)
PATCH  /api/planner/media/:id                      { description?, shareWithProviders?, markup? (JSON: rectangles/points in 0..1) }
DELETE /api/planner/media/:id

GET    /api/planner/projects/:id/assistant         → { conversationId|null, messages: [{ id, role, text, actions, createdAt }] }
POST   /api/planner/projects/:id/assistant         { text, mediaIds? } → { reply: Message, actions: Action[] }
       Action kinds (the client shows them as cards the customer accepts or ignores; accepting calls the normal endpoints):
         { kind: "ask", questions: string[] }
         { kind: "propose_trades", trades: [{ serviceCode, title, reason, requiresAuthorisedProfessional }] }
         { kind: "draft_description", tradeId|null, text }
         { kind: "suggest_measurement", roomId|null, measurement: { kind, valueMm|widthMm|heightMm }, reason }
         { kind: "estimate", estimate: Estimate }

POST   /api/planner/projects/:id/trades            { serviceCode }  → Trade (source CUSTOMER)
POST   /api/planner/projects/:id/trades/accept     { serviceCodes: string[] }  (accept AI proposals → Trades, source AI)
PATCH  /api/planner/trades/:id                     { selected?, title?, description?, answers?, mediaIds? }
DELETE /api/planner/trades/:id

GET    /api/planner/projects/:id/estimate          → Estimate
POST   /api/planner/projects/:id/publish           { tradeIds: string[], clientRequestId, acknowledged: true }
       → { project: Project, requests: [{ tradeId, requestId, reference }] }   idempotent on clientRequestId
```

### Shapes

```
Project { id, reference, title, description, postcode, city, addressLine, budgetFromNok, budgetToNok, desiredStart,
          standard, status: "DRAFT"|"PLANNING"|"PUBLISHED"|"IN_PROGRESS"|"CLOSED", rowVersion, createdAt, updatedAt,
          rooms: Room[], media: Media[], trades: Trade[], estimate: Estimate|null }
Room    { id, name, floor, roomType, measurements: Measurement[], floorAreaM2|null, wallAreaM2|null, openingsAreaM2|null }
Measurement { id, kind, valueMm|null, widthMm|null, heightMm|null, label, source, status, createdAt }
Media   { id, roomId|null, kind, contentType, bytes, status: "PENDING_UPLOAD"|"QUARANTINED"|"CLEAN"|"BLOCKED"|"FAILED",
          description, shareWithProviders, markup|null, url|null (short-lived read SAS, CLEAN only),
          thumbnailUrl|null, createdAt }
Trade   { id, serviceCode, categoryCode, title, description, answers, mediaIds, source: "AI"|"CUSTOMER", selected,
          requiresAuthorisedProfessional, requestId|null, requestStatus|null, createdAt }
Estimate { currency: "NOK", ranges: [{ serviceCode, from|null, to|null, basis }], totalFrom|null, totalTo|null,
           assumptions: string[], uncertainty: "LOW"|"MEDIUM"|"HIGH", missingData: string[], indicative: true }
```

## Plan view for tenders (gopanda-mobile + web, customer owner)

```
GET /api/panda-services/requests/:id      existing response gains  planner: PlanView|null
PlanView { projectId, reference, title, description, rooms (with areas + measurements and their status),
           media (CLEAN only, read URLs), trade { title, description }, estimate|null }
```

## Provider (Panda Anbud Partner app)

```
GET  /api/panda-services/merchant/requests/:id      existing response gains  planner: ProviderPlanView|null
     ProviderPlanView = PlanView without addressLine, budget and non-shared media; address stays hidden until selection.
GET  /api/panda-services/merchant/requests/:id/questions
POST /api/panda-services/merchant/requests/:id/questions   { text }   question BEFORE an offer (eligible merchants only)
Customer side: GET /api/panda-services/requests/:id/questions ; POST /api/panda-services/requests/:id/questions/:qid/answer { text }
```

## Admin (Panda Admin, PandaAdmin to write, pandacontributer to read)

```
GET/PUT /api/admin/planner/settings   { enabled, imageAnalysisEnabled, maxPhotoBytes, maxVideoBytes, maxMediaPerProject,
                                        mediaRetentionDays, supportedCategories: string[], promptTemplateVersion }
GET     /api/admin/planner/usage      anonymised counts + AI tokens/cost per day (no photos, no personal data)
GET     /api/admin/planner/errors     technical errors (codes, counts, last seen; no personal data)
GET     /api/admin/planner/malware    scan mode, Defender status, counts CLEAN/BLOCKED/FAILED, scanned GB this month
```

## Room capture and 3D (user decision 2026-12-13: "use the best available")

Capture methods, best first. Every method writes the SAME canonical geometry (PlanGeometry v1), so the 3D model is
identical on the AI Planner app, gopanda-mobile, web, the partner app and admin:

| Method | Devices | How |
|---|---|---|
| `ROOMPLAN` | iPhone/iPad with LiDAR, iOS 17+ | Apple RoomPlan (RoomCaptureSession + StructureBuilder for several rooms). Walls, doors, windows, openings and objects with dimensions. Raw CapturedRoom JSON + USDZ are archived. |
| `ARCORE_GUIDED` | ARCore-certified Android | Native ARCore session: detect the floor plane, the user aims at each wall-floor corner in order, then the ceiling height and each door/window. Depth API used when available to snap to walls. |
| `LASER` | Bluetooth laser meter (phase 2) | Leica DISTO (via Leica partner programme), Bosch GLM later. Overrides a single measurement with millimetre precision. |
| `MANUAL` | any device | Typed lengths, widths, heights, doors and windows. |

Accuracy is never assumed: every measurement carries `source`, `uncertaintyMm` (from the method; RoomPlan/ARCore values are
estimates until our own field tests against a laser meter set them) and `status`. Critical dimensions are flagged
"must be checked on site". Nothing scanned is shown as verified.

```
PlanGeometry v1 (JSON, metres, right-handed, y up, floor at y=0)
{ "version": 1, "units": "m", "source": "ROOMPLAN"|"ARCORE_GUIDED"|"MANUAL",
  "capturedAt": ISO, "device": { "model", "os", "appVersion" },
  "rooms": [{
    "id", "name", "floorIndex", "ceilingHeight",
    "floorPolygon": [[x,z],...],                       // closed, counter-clockwise
    "walls": [{ "id", "start": [x,z], "end": [x,z], "height", "thickness" }],
    "openings": [{ "id", "wallId", "type": "DOOR"|"WINDOW"|"OPENING", "offset", "width", "height", "sillHeight" }],
    "objects": [{ "id", "category", "position": [x,y,z], "rotationY", "size": [w,h,d] }],   // RoomPlan objects (bathtub, toilet, sink, cabinet, …)
    "confidence": "HIGH"|"MEDIUM"|"LOW"
  }] }
```

Endpoints (added to the customer API):
```
POST /api/planner/rooms/:id/captures/upload-url  { method, files: [{ name: "capturedRoom.json"|"room.usdz"|"geometry.json", contentType, bytes }] }
     → { captureId, uploads: [{ name, uploadUrl, headers, expiresAt }] }   (private container, scanned like media)
POST /api/planner/captures/:id/complete          { geometry: PlanGeometry }
     → Room: geometry stored as a new immutable version; derived measurements (wall lengths, ceiling height, door and
       window sizes, floor/wall areas) created with source = capture method, status UNCONFIRMED
GET  /api/planner/projects/:id/model             → { geometry: PlanGeometry (all rooms, latest versions), version }
```

The server computes areas and derived measurements from the geometry (pure, unit-tested functions). The 3D view is
built from PlanGeometry with three.js (web: @react-three/fiber; apps: expo-gl + three), the same builder code in every
client, so a wall is the same length everywhere.

## Geometry definitions (binding for backend and every client)

- `floorPolygon` is counter-clockwise = its signed shoelace area over [x,z] is POSITIVE. Clients normalise before sending;
  the server rejects (validation_failed) a self-intersecting polygon and reverses a clockwise one.
- Opening `offset` = distance in metres along the wall from `wall.start` to the opening's NEAR edge (the edge closest to
  start). The opening spans [offset, offset + width] along the wall; it must fit inside the wall length.
- Floor area (m²) = |shoelace area of floorPolygon|.
- Wall gross area = Σ (wall length × wall height); openings area = Σ (opening width × opening height);
  wall net area = gross − openings.
- Manual rooms without geometry: floor = LENGTH × WIDTH; walls gross = 2 × (LENGTH + WIDTH) × HEIGHT; openings from DOOR /
  WINDOW measurements (widthMm × heightMm).
- Round to 2 decimals only in the final response; compute in full precision. Lengths in measurements are integer mm
  (round half away from zero).

## Design studio, furnishing and plan import (phase 2, client built 2026-12-14)

Product rules (same as phase 1, plus):
- AI designs are **illustrations**, never technical drawings, quotes or approvals. The app labels every generated image
  "AI-illustrasjon". Designs never reach providers unless the customer later attaches them to a trade (not in this phase).
- Source and reference photos must be CLEAN project media owned by the customer. Generated images are private to
  the customer (short-lived read SAS like media). The server moderates prompts and results: rejected → `BLOCKED`.
- Plan import results are **suggestions** (AI_SUGGESTED, always UNCONFIRMED). Nothing is created until the customer
  accepts a room in the app, which then calls the normal room and measurement endpoints.
- Furnishing layouts are a design layer: they never change PlanGeometry, measurements or areas.

`GET /api/planner/config` gains `designEnabled: boolean` and `planImportEnabled: boolean` (absent = false).

```
GET    /api/planner/design/gallery?style=&roomType=      → { items: GalleryItem[] }   curated inspiration pictures
POST   /api/planner/projects/:id/designs   { clientRequestId, mode, variants (1–4), roomId?, roomType?, sourceMediaId?,
                                             referenceMediaId?, galleryItemId?, style?, prompt? (≤ 500), mask? }
       → Design (status QUEUED)                         idempotent on clientRequestId
       mode RESTYLE          needs sourceMediaId + style            (prompt optional)
       mode REPLACE_OBJECT   needs sourceMediaId + prompt           (mask optional: {x,y,w,h} in 0..1 of the photo)
       mode MATCH_REFERENCE  needs sourceMediaId + referenceMediaId | galleryItemId
       mode PROMPT           needs prompt                           (sourceMediaId, style optional)
GET    /api/planner/projects/:id/designs   → { items: Design[] }   newest first
GET    /api/planner/designs/:id            → Design   (clients poll every 3 s while QUEUED/RUNNING)
POST   /api/planner/designs/:id/regenerate { clientRequestId } → Design (new id, same inputs, new seed)
PATCH  /api/planner/designs/:id            { favourite? }
DELETE /api/planner/designs/:id

GET    /api/planner/projects/:id/layout    → { layout: FurnishingLayout|null, rowVersion|null }
PUT    /api/planner/projects/:id/layout    { layout: FurnishingLayout, rowVersion|null }  → { layout, rowVersion }
                                           409 version_conflict when rowVersion is stale

POST   /api/planner/projects/:id/plan-import  { mediaId }   (CLEAN photo/scan of a floor plan)
       → { rooms: [{ name, floor|null, roomType|null, lengthMm|null, widthMm|null, heightMm|null, areaM2|null }], notes: string[] }
```

Errors: `design_disabled` (503), `design_limit_reached` (429, daily quota per customer), `content_blocked`,
`media_not_clean`, `ai_unavailable`, `plan_unreadable`.

### Shapes

```
Design      { id, projectId, roomId|null, mode, style|null, roomType|null, prompt|null, sourceMediaId|null,
              referenceMediaId|null, galleryItemId|null, sourceUrl|null, status: "QUEUED"|"RUNNING"|"DONE"|"FAILED"|"BLOCKED",
              images: [{ id, url|null, thumbnailUrl|null, width|null, height|null }], favourite, errorCode|null, createdAt }
GalleryItem { id, style, roomType, title|null, imageUrl, thumbnailUrl|null }
style       MODERN | SCANDINAVIAN | MINIMALIST | INDUSTRIAL | VINTAGE | LUXURY | JAPANDI | BOHEMIAN | COASTAL | FARMHOUSE |
            MIDCENTURY | CLASSIC
roomType    LIVING_ROOM | BEDROOM | KITCHEN | BATHROOM | DINING_ROOM | OFFICE | KIDS_ROOM | HALLWAY | LAUNDRY | OUTDOOR
FurnishingLayout { version: 1,
                   items: [{ id, roomId, category, position: [x,z], elevation, rotationY, size: [w,h,d], color: "#rrggbb" }],
                   finishes: { [roomId]: { wallPaint|null, floorMaterial|null } } }
              Coordinates are the room geometry's plan [x,z] in metres; rotationY as for PlanGeometry objects.
              Max 300 items. Server validates shape and limits only (src/design/furniture.ts parseLayout is the reference).
```

Hand-drawn rooms (any polygon, drawn on a grid in the app) need no new route: the app sends them as PlanGeometry with
`source: "MANUAL"` through the normal capture upload (`captures/upload-url` + `complete`).
