<div align="center">
  <img src="assets/brand/qaizen-logo-256.png" alt="QAizen Logo" width="96" height="96" />
  <h1>QAizen</h1>
  <p>
    <strong>Offline-first desktop workspace for planning, executing, and documenting Quality Assurance work.</strong>
  </p>
  <p>
    Built around the <strong>Plan → Do → Check → Act</strong> continuous improvement cycle — with local SQLite storage, AES-256-GCM at-rest encryption, Windows Security lock, and confidentiality-aware PDF reporting.
  </p>

  <p>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="License: MIT" /></a>
    <img src="https://img.shields.io/badge/Electron-35-47848F?logo=electron&logoColor=white" alt="Electron 35" />
    <img src="https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black" alt="React 19" />
    <img src="https://img.shields.io/badge/TypeScript-5.8-3178C6?logo=typescript&logoColor=white" alt="TypeScript 5.8" />
    <img src="https://img.shields.io/badge/Database-SQLite%20(WASM)-003B57?logo=sqlite&logoColor=white" alt="SQLite WASM" />
    <img src="https://img.shields.io/badge/Platform-Windows-0078D6?logo=windows&logoColor=white" alt="Windows" />
  </p>

  <p>
    <a href="#key-features">Features</a> •
    <a href="#security--privacy">Security &amp; Privacy</a> •
    <a href="#tech-stack">Tech Stack</a> •
    <a href="#getting-started">Getting Started</a> •
    <a href="#project-structure">Project Structure</a> •
    <a href="#documentation">Documentation</a> •
    <a href="#license">License</a>
  </p>
</div>

---

## Overview

**QAizen** is a local-first Windows desktop application designed for Quality Assurance engineers, testers, and QA interns who need a structured, private workspace to manage real testing projects while building clean, sanitized accomplishment reports.

Every QA project lives in its own isolated workspace and self-contained SQLite database (`project.db`) alongside a whole-app **MyKaizen** portfolio hub that aggregates your daily accomplishment reports, STAR achievements, and continuous improvement ideas across projects.

---

## Key Features

### 1. Isolated QA Project Workspaces (`Plan → Do → Check → Act`)
- **Projects Hub:** Organize work across **Active Projects**, **Archived Projects** (reversible anytime), and a **30-Day Recycle Bin** with countdown badges, restore support, and explicit confirmation before permanent purge.
- **Plan — Setup, Intake & Traceability:** Project presets, Modules, User Roles (auto-creating linked Access Checklist items), Technical Documentation checklist, Milestones, a live **Go / No-Go Readiness Check**, and a **Requirement Traceability Matrix**.
- **Plan — Test Cases (`TC-001`):** Fixed 14 QA test type groups (`Frontend-UI`, `Functional`, `Backend`, `API`, `Database`, `Negative-Validation`, `Security`, `Compatibility`, `Usability`, `Accessibility`, `Performance`, `Integration`, `Smoke-Regression`, `Documentation-Review`), priority/status tracking, and non-reusable IDs.
- **Do — Test Runs (`RUN-001`):** Execute `Smoke`, `Regression`, `Retest`, or `Full Run` passes per build with instant `Pass / Fail / Blocked / Not Run` controls, inline execution notes, **per-result and run-level media attachments**, and one-click bug creation directly from failed cases.
- **Check & Act — Bugs, Retest & Lessons Learned:** Structured defect tracking (`BUG-001`) with severity/priority guides, a dedicated **Retest and Regression** queue, and **Lessons Learned** records.
- **Clone for New Build / Version:** Start a fresh independent project for the next release in two modes:
  - **Failed & Blocked Only (Retest Carry-Over):** Clones Modules, Roles, Requirements, Failed/Blocked/Unexecuted cases, and unclosed bugs while summarizing previously **Passed** cases as a baseline reference note.
  - **All Active Test Cases (Full Regression):** Clones all non-deprecated test cases with 0 old runs and 0 closed bugs for regression verification, while advancing ID counters cleanly so new feature test cases never collide.

### 2. Whole-App MyKaizen Accomplishment Portfolio
- **Accomplishment Reports:** Daily accomplishment reporting scoped to a single project or combined across all projects, with one-click offline auto-fill (and optional AI summarization) pulled strictly from that date's saved QA activity.
- **Achievements (STAR Format):** Track Daily STAR wins and automatically synced **Completed Project Achievements** with resume-bullet summaries.
- **Portfolio Growth & Kaizen Ideas:** Track skills/tools practiced over time, log improvement ideas, and record weekly reflections.

### 3. Professional PDF Exports & Confidentiality Safeguards
- **4 Export Modes:**
  - **Project QA Report PDF** (with section toggles & build filter)
  - **Date-Range Summary PDF** (e.g., This Week / Last Week Mon–Fri / custom dates)
  - **Single-Day PDF** with 3 layered summary depths at normal readable font sizes (**Compact 1 · 1 Page**, **Compact 2 · 2 Pages**, and **Expanded**)
  - **Achievement / STAR PDF**
- **Strict Internal vs. Portfolio-Safe Separation:**
  - **Internal (Full):** Supports opt-in **Attached Media & Screenshots Checklist** (thumbnails or large images) and optional **Password-Protected PDF** encryption for secure sharing.
  - **Portfolio-Safe:** Hard-excludes confidential entries and **100% of attached media/screenshots** in both UI and backend, masks URLs/emails/credentials/custom terms, and requires an explicit 8-item confirmation checklist before saving.
- **Automatic Author & Centered Sign-Off:** Automatically fills **Author Name** from your required Profile and offers an optional centered **Sign-Off & Acknowledgment** block (Intern / QA Tester & Supervisor / Reviewer).

### 4. Smart Media & Performance
- **Automatic High-Resolution Image Reduction:** Downscales raster screenshots/photos exceeding **1920px** (width or height) and compresses heavy images (> 450 KB) to crisp JPEG on attach while keeping small lossless screenshots, animated GIFs, and SVGs intact.
- **RAM-Only In-App Lightbox:** Inspect encrypted screenshots full-size inside QAizen without writing decrypted copies to disk, backed by a bounded 80-item LRU thumbnail cache.
- **Optimized Storage & Rendering:** SQLite performance indexes (Project v5 / MyKaizen v2 migrations), coalesced disk writes with Windows file-lock retry, debounced PDF previews, and lazy-loaded route chunks.

### 5. Required Profile, Cascading Address API & Standalone Calling Codes
- **Required Startup Profile:** Separated **First / Middle / Last Name** (auto-synced to report Author Name), Email, and **Mobile Number** with an independent built-in world **Country Calling Code** dropdown (defaults to Philippines `+63`, supports `+971`, `+1`, `+44`, `+65`, and 190+ countries offline).
- **Dropdown-Only Cascading Address API:** Starts from **Country** down to **Region → Province → City / Municipality → Barangay** (Philippines via PSA PSGC API) or **State / Province → City** (Global via CountriesNow API) with **automatic Postal / ZIP Code** resolution (`use-postal-ph`, PSGC, Zippopotam.us, OpenStreetMap Photon/Nominatim) and local 30-day disk caching.

### 6. Optional Opt-In Groq AI Drafting
- QAizen works **100% offline** with no AI required.
- When opted in, Groq API keys are encrypted locally via Windows DPAPI (`safeStorage`) with SHA-256 hash fingerprints displayed instead of plaintext, per-project explicit consent, live sensitive-data masking preview before sending, and manual review checkboxes before saving any AI draft.

---

## Security & Privacy

| Layer | Protection |
| --- | --- |
| **App Access Lock** | Enforced in Electron's main process using **Windows Security** (Windows Hello fingerprint, face, PIN, or Windows password), `Ctrl+L` instant lock, lock on Windows Sleep/Lock Screen, and configurable inactivity auto-lock. |
| **At-Rest Data Encryption** | Optional **AES-256-GCM Vault (`QENC1`)** encrypting SQLite databases, registry, profile, and evidence files on disk. Daily working key protected by Windows DPAPI (`%APPDATA%\QAizen\vault.json`); downloadable checksummed `QZN-...` **Master Recovery Key** for new PCs or reinstalls, plus key verification and key rotation. RAM keys and caches are zeroed on Lock. |
| **Encrypted PDF Sharing** | Optional per-export offline PDF password protection (`@pdfsmaller/pdf-encrypt-lite`), strictly separate from your Vault Recovery Key. |
| **Role Governance & HWID** | Every copy defaults to a locked **Quality Assurance** role; role changes require an offline-verified **Ed25519** Developer / System Maintenance Role Key. Includes a persistent UUID + salted SHA-256 **Hashed Windows Device Identity (HWID)** (no raw serials exposed; decoupled from encryption keys) ready for future cloud sync. |

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| **Desktop Runtime** | Electron 35 (sandboxed preload, `contextIsolation: true`) |
| **Frontend** | React 19, TypeScript 5.8, Vite 6, Lucide React |
| **Local Database** | SQLite via `sql.js` (WebAssembly) with versioned migrations |
| **Security & Crypto** | Node `crypto` (AES-256-GCM, Ed25519, SHA-256), Electron `safeStorage` (Windows DPAPI), `@pdfsmaller/pdf-encrypt-lite` |
| **Address & Postal** | `use-postal-ph` (PhilPost directory), PSGC Cloud API, CountriesNow API, Zippopotam.us, OpenStreetMap Photon/Nominatim |
| **Bundling & Testing** | Vite (renderer), esbuild (Electron main & preload), Vitest |

---

## Getting Started

### Prerequisites
- **Node.js** 20+ (22 LTS recommended)
- **Windows 10 / 11** (for native Windows Security / Windows Hello lock and DPAPI storage)

### Installation & Development

```powershell
# 1. Clone the repository
git clone https://github.com/ghostbyte1014/QAizen.git
cd QAizen

# 2. Install dependencies
npm install

# 3. Launch in development mode (Vite renderer + Electron desktop app)
npm run dev
```

### Available Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Build Electron main/preload, start Vite dev server, and launch QAizen |
| `npm run build` | Build production renderer (`dist/`) and Electron bundles (`dist-electron/`) |
| `npm run start` | Build production bundles and launch Electron |
| `npm run typecheck` | Run TypeScript type checking across renderer and Electron configs |
| `npm test` | Run the full Vitest automated test suite (`22` tests) |
| `npm run test:watch` | Run Vitest in interactive watch mode |

### Developer Maintenance Tooling (Role Keys)
To issue a signed Ed25519 Maintenance Role Key for upgrading a device from the default `Quality Assurance` role:

```powershell
node scripts/generate-role-key.mjs --role qa_manager --device <deviceId> --expires 2027-01-01T00:00:00Z
```

> **Note:** Your private signing key lives under `dev-keys/` (excluded via `.gitignore`) and must never be committed or distributed.

---

## Project Structure

```text
QAizen/
├── assets/brand/             # App icon (.ico), SVG & PNG brand marks
├── docs/
│   └── ARCHITECTURE.md       # System architecture, DB migrations & cryptography reference
├── scripts/
│   ├── build-electron.mjs    # esbuild bundler for Electron main & preload
│   ├── dev.mjs               # Development runner (Vite + Electron)
│   └── generate-role-key.mjs # Developer CLI for signing Ed25519 Role Keys
├── src/
│   ├── main/
│   │   ├── db/               # SQLite wrapper + Project (v5) & MyKaizen (v2) migrations
│   │   ├── ipc/              # Typed Electron IPC handlers
│   │   ├── providers/        # Pluggable IdentityProvider & PDF Delivery adapters
│   │   ├── security/         # DataVault (AES-256-GCM), Windows Auth, HWID, Ed25519 RoleAuth, SecretStore
│   │   ├── services/         # QaizenService, ExportService (PDF), AddressService, GroqAiService
│   │   └── storage/          # Path layout & bounded LRU MediaCache + high-res image optimizer
│   ├── renderer/
│   │   ├── components/       # Gates (Lock, Terms, Profile, Vault), Modals, Address & Phone inputs
│   │   ├── styles/           # Warm Paper & Dark themes
│   │   └── views/            # Lazy-loaded QA workflow, MyKaizen, Export & Settings views
│   └── shared/               # Shared TypeScript types, constants, roles, profile & calling codes
├── tests/
│   └── qaizenService.test.ts # Automated backend, encryption, export, clone & address tests
├── LICENSE                   # MIT License
├── SECURITY.md               # Security policy, threat model & key hygiene
└── package.json
```

---

## Documentation

- [Architecture & Storage Reference](./docs/ARCHITECTURE.md)
- [Security Policy](./SECURITY.md)
- [MIT License](./LICENSE)

---

## License

Released under the **MIT License**. See [LICENSE](./LICENSE) for full terms.

Copyright © 2026 **Ghostbyte**.
