# Rehan Ali Construction — architectural workspace prototype

A React, TypeScript, Vite, and Three.js single-page experience for preparing an early construction project brief. The existing brand and Node.js enquiry API are retained alongside an editable architectural workspace.

## Run locally

Requirements: Node.js 20+ and npm.

```powershell
npm install
Copy-Item .env.example .env
npm run dev
```

Open the Vite URL printed in the terminal. In this local development preview, the proposal form only displays a request preview in the browser: it does not send email, upload data, or save contact details. Concept inputs and the project brief can be saved to this browser's local storage or exported as JSON; contact details are excluded from both. Never commit `.env` or paste secret values into source files.

The estimate uses editable placeholder rates and unitless “demo units”; it is not a currency, company price, or quote. Its simplified quantities derive from gross floor area, modelled exterior openings, and estimated finish area. The included assumptions identify significant exclusions.

## Architectural workspace

The workspace uses one versioned project document as its source for the floor plan, generated 3D scene, project summary, and indicative estimate. It supports:

- Editing the building footprint and storey height, adding/removing floors, and switching the active floor.
- Selecting, moving, splitting, resizing, renaming, retyping, changing finishes on, and safely merging/removing rooms.
- Placing, repositioning, resizing, and deleting exterior doors and windows. These openings are cut into the generated wall panels.
- Assigning preview materials, changing floor visibility, and stepping or playing through construction stages that reveal the modeled elements.
- Undo/redo, a configurable bedroom-layout preset, a configurable itemized demonstration estimate, and project brief fields.
- Saving, reopening, duplicating, and resetting projects in browser local storage; exporting versioned JSON, a text brief, or a print summary.

The walkthrough uses generated model geometry and pointer-lock first-person controls. It supports basic movement constrained by the exterior footprint, but does not implement gravity, stair navigation, or interior-wall collision. The workspace is a schematic concept tool, not professional CAD/BIM or construction documentation. Project data is local to the current browser unless a user exports it; no project database or account sync is provided.

## Enquiry email configuration

Set these variables in the local `.env` or the production server's secret/environment settings:

| Variable | Purpose |
| --- | --- |
| `SMTP_HOST` | SMTP server hostname |
| `SMTP_PORT` | SMTP port, commonly `587` or `465` |
| `SMTP_SECURE` | `true` for implicit TLS (commonly port `465`); otherwise `false` (commonly port `587`) |
| `SMTP_USER` | SMTP account username |
| `SMTP_PASSWORD` | SMTP account password or provider app password |
| `SMTP_FROM` | Sender address verified with the provider |
| `ENQUIRY_TO_EMAIL` | Confirmed business inbox that should receive enquiries |
| `PORT` | Optional server port; defaults to `3001` |
| `TRUST_PROXY_HOPS` | Optional non-negative hop count; set only to the exact trusted reverse-proxy count documented by the hosting provider |

Use an SMTP provider authorized to send from `SMTP_FROM`. The API validates the name, email and project message, limits JSON requests to 12 KB, rate-limits each client to five submissions per 15 minutes, includes a honeypot, and does not store enquiries in a database. On successful delivery, the sender's email is set as `Reply-To`; SMTP failure returns an error instead of a success response. The limiter uses in-memory state, so it is intended for a single Node process; configure a shared rate-limit store before using multiple instances.

The backend runs at port 3001 during development and Vite proxies `/api` requests to it. In production, build the site and run the Node server from the repository root:

```powershell
npm run build
npm start
```

Production hosting must run a Node.js process so the same-origin `/api/enquiries` endpoint and static `dist/` files are both served. Static-only hosting does not provide enquiry delivery. If the host sits behind a reverse proxy, configure `TRUST_PROXY_HOPS` only after confirming the exact trusted proxy topology; do not blindly trust forwarded headers. Deployment and domain/DNS configuration are intentionally not included.

## Content status before public launch

The supplied prototype had no verified company profile or real portfolio assets. This release intentionally does not invent a location, service list, credentials, testimonials, project history, email address, or phone number. Confirm and add:

- The legal business name and approved brand wording.
- Service area and verified services.
- A monitored enquiry recipient, public contact email/phone, and business hours if they should be shown.
- Any licences, registrations, or other credentials to be claimed.
- Authorized project photographs and approved project descriptions or testimonials.

Outside Vite development mode, the proposal form posts to the existing `/api/enquiries` endpoint. The current form can deliver to the configured SMTP recipient even while public contact details are withheld, but it is not operational until the SMTP credentials, verified sender, and recipient are configured. No credentials are included in this repository.

## Concept and estimate limitations

The 2D plan and procedurally generated 3D scene share the same room, floor, opening, and material inputs. The 3D view models schematic floors, partitions, exterior wall panels with door/window gaps, and a roof; it is not professional CAD/BIM, structural, engineering, permit, or construction documentation. Geometry, room layout, materials, and dimensions are not validated against building codes, site conditions, or professional specifications. The walkthrough has only simple exterior-boundary constraints, with no gravity, stair navigation, or interior-wall collision. Obtain qualified design and engineering review before using real project information to make construction decisions.

The itemized estimate is a configurable product-demo calculation only. Its unitless rates are demonstration values, not currency, location-specific costs, supplier pricing, or company-approved rates. Quantities are simplified model-derived indicators. It excludes site and ground conditions, land, design and professional fees, approvals, services, taxes, and other project-specific costs; its demonstration allowance is not a project-specific contingency. Do not use it to budget or make purchasing decisions.

The site uses no external portfolio imagery, avatar, analytics, or unverified testimonials. Its neutral visual identity is a starting point until approved company branding and assets are available.

## Checks

```powershell
npm test
npm run build
```
