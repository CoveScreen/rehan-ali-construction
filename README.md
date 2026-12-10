# Rehan Ali Construction — first release

A React, TypeScript, and Vite website built from the approved frontend prototype. It includes an illustrative 3D concept explorer and a Node.js enquiry API that emails submissions through SMTP when configured.

## Run locally

Requirements: Node.js 20+ and npm.

```powershell
npm install
Copy-Item .env.example .env
npm run dev
```

Open the Vite URL printed in the terminal. The enquiry form returns an explicit “not configured” error until valid SMTP settings are added to `.env`. Never commit `.env` or paste secret values into source files.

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

The current form can deliver to the configured SMTP recipient even while public contact details are withheld, but it is not operational until the SMTP credentials, verified sender, and recipient are configured. No credentials are included in this repository.

## Concept explorer limitations

The procedural 3D model and generated room layout are illustrative interface demos, not architectural, structural, CAD/BIM, engineering, permit, or construction plans. Dimensions, room positions, materials, and staged construction are not validated. Obtain qualified design and engineering review before using any real project information to make construction decisions.

The site uses no external portfolio imagery, avatar, analytics, or unverified testimonials. Its neutral visual identity is a starting point until approved company branding and assets are available.

## Checks

```powershell
npm test
npm run build
```
