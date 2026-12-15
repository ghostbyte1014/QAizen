# QAizen Architecture & Storage Reference

## 1. Process Isolation & Security Boundary

QAizen is built on **Electron 35** with strict renderer isolation:

- **Main Process (`src/main/`):** Owns all filesystem I/O, SQLite (`sql.js`) databases, Windows Security authentication, AES-256-GCM encryption (`DataVault`), Ed25519 role verification, PDF rendering (`printToPDF`), high-resolution image reduction (`nativeImage`), Address API requests, and optional Groq API calls.
- **Preload Bridge (`src/main/preload.ts`):** Exposes a strictly typed `window.qaizen` surface via `contextBridge` with `contextIsolation: true` and `nodeIntegration: false`.
- **Renderer (`src/renderer/`):** Pure React 19 + TypeScript UI split into lazy-loaded chunks via Vite `manualChunks`. No direct filesystem, SQLite, or raw secret access exists in renderer memory.

---

## 2. Local Data Layout

All user data stays inside the Windows user profile (`%APPDATA%\QAizen` in packaged builds, or `.qaizen-data` when configured):

```text
<dataDir>/
├── app-state.json            # Theme, accepted Terms version, Windows lock & AI consent flags
├── vault.json                # AES-256-GCM vault metadata + Windows DPAPI-wrapped master key
├── device-identity.json      # Persistent device UUID + salted SHA-256 hardware fingerprint
├── profile.json              # User profile (encrypted when Vault is active)
├── registry.json             # Project index & Recycle Bin metadata (encrypted when Vault is active)
├── secrets.json              # Optional Groq API key (DPAPI-encrypted + SHA-256 display hash)
├── address-cache.json        # 30-day cache of public geographic address & postal lists
├── mykaizen/
│   ├── mykaizen.db           # Whole-app MyKaizen SQLite DB (encrypted when Vault is active)
│   ├── evidence/             # Daily Report & Achievement media (encrypted when Vault is active)
│   └── exports/daily/        # Generated personal accomplishment & achievement PDFs
└── projects/
    └── <project-slug>/
        ├── project.db        # Isolated per-project SQLite DB (encrypted when Vault is active)
        ├── evidence/         # Project, Test Run, Test Result & Bug media (encrypted when Vault is active)
        ├── notes/
        └── exports/          # Project QA Report PDFs
```

---

## 3. Database Migrations & Indexing

SQLite databases run inside WebAssembly (`sql.js`) with atomic temp-file writes and 4-step Windows `EPERM`/`EBUSY` retry backoff:

- **Per-Project Schema (`src/main/db/migrations.ts`, Migrations v1–v5):**
  - `project_meta`, `id_counters`, `modules`, `roles`, `access_items`, `requirements`, `test_cases`, `test_runs`, `test_results`, `bugs`, `evidence`, `project_intake`, `document_items`, `milestones`, `lessons_learned`.
  - Migration **v4** adds explicit testing start/end dates (`start_date`, `end_date`).
  - Migration **v5** adds date and foreign-key indexes (`idx_requirements_created`, `idx_test_cases_created`, `idx_test_runs_date`, `idx_test_results_case`, `idx_test_results_executed`, `idx_bugs_run`, `idx_bugs_created`, `idx_bugs_updated`).
- **Whole-App MyKaizen Schema (`src/main/db/kaizenMigrations.ts`, Migrations v1–v2):**
  - `daily_logs`, `achievements`, `kaizen_ideas`, `weekly_reviews`, `evidence`.
  - Migration **v2** adds date, project, and active-record indexes (`idx_mk_daily_date_proj`, `idx_mk_ach_date_proj`, `idx_mk_evidence_link`).
- **Memory & Flush Efficiency:** Bulk operations use `deferSaves()` write coalescing; locking, archiving, or deleting a project evicts its WASM database handle from RAM.

---

## 4. Cryptography, Authentication & Governance

### Windows Security App Lock (`src/main/security/windowsAuth.ts`)
- Enforced inside the main process before unlocking data access.
- Supports Windows Hello (fingerprint, face, PIN) and Windows account password via native Windows Security prompts.
- Locks automatically on Windows Lock Screen / Sleep, configurable inactivity timeout, or manual `Ctrl+L`.

### At-Rest AES-256-GCM Encryption Vault (`src/main/security/dataVault.ts`)
- **Binary Envelope (`QENC1\0`):** 6-byte magic header + 12-byte random IV + 16-byte GCM authentication tag + ciphertext.
- **Two-Layer Key Protection:**
  1. **Daily Working Key:** 256-bit Master Key wrapped via Windows DPAPI (`safeStorage`) in `vault.json`.
  2. **Master Recovery Key:** Checksummed human-readable `QZN-...` text key downloaded by the user for new PCs or Windows reinstalls.
- Supports zero-data-loss activation (transparently encrypting existing plaintext files), Recovery Key verification, Master Key rotation, and full RAM zeroing + temp/cache cleanup on Lock.

### Locked Default Role & Ed25519 Maintenance Role Keys (`src/main/security/roleAuth.ts`)
- Every installation defaults to **`Quality Assurance`** (`roleKey: 'quality_assurance'`).
- Regular users cannot self-change roles; role changes require an offline-verifiable **Ed25519** signed token (`QZN-ROLE.<payload>.<signature>`), optionally bound to a specific `deviceId` and expiry date.
- Only the **public key** is compiled into the application. The developer private key stays offline in gitignored `dev-keys/`.

### Hashed Windows Device Identity (`src/main/security/deviceIdentity.ts`)
- Generates a persistent `deviceId` UUID and computes a one-way salted SHA-256 hardware fingerprint from Windows `MachineGuid` and `HardwareConfig\LastConfig` via silent `reg.exe` queries (cached in process memory).
- Strictly decoupled from the AES-256 encryption key so hardware replacements never lock local data.

---

## 5. Media Pipeline & Confidentiality Enforcement

- **Ingest Reduction (`src/main/storage/mediaCache.ts`):** Raster images exceeding `1920px` (width or height) are scaled proportionally and encoded as JPEG (`quality 84`) via Electron `nativeImage`; files within `1920px` exceeding `450 KB` are compressed when at least 10% smaller. Animated GIFs, SVGs, and non-image files remain untouched.
- **Preview Cache:** Bounded 80-item LRU cache keyed by `path|mtime|variant` (`thumb: 560px`, `large: 1100px`, `full: 1920px`), rendered in RAM via `MediaLightboxModal`.
- **Portfolio-Safe Hard Lockout (`src/main/services/exportService.ts`):** Attached media/screenshots are Internal-only and stripped unconditionally whenever `audience === 'portfolio_safe'`.
- **Password-Protected PDFs (`src/main/providers/shareDelivery.ts`):** Optional offline PDF encryption via `@pdfsmaller/pdf-encrypt-lite` using a per-export Share Password.

---

## 6. Project Lifecycle & Clone for New Version

`QaizenService.cloneProjectForNewVersion()` creates an independent SQLite project workspace from any Active, Completed, or Archived project:

- **Failed & Blocked Only (Retest Carry-Over):** Clones Modules, Roles, Access Checklist, Requirements, Failed/Blocked/Unexecuted test cases, and unclosed bugs; records all previously Passed test cases as a structured baseline reference note in `project_intake.scope_agreement_notes`.
- **All Active Test Cases (Full Regression):** Clones all non-deprecated test cases with fresh history (0 runs, 0 closed bugs) for full regression testing.
- **Safe ID Continuity:** Advances `id_counters` past the highest numeric suffix in the source project so newly added test cases, requirements, and bugs never collide with baseline notes.

---

## 7. Cloud-Ready Extension Points

QAizen is offline-first today while isolating future cloud integration behind clean provider boundaries:

- **`IdentityProvider` (`src/main/providers/identityProvider.ts`):** Currently `LocalIdentityProvider`; replaceable with a future `SupabaseIdentityProvider` using the same `UserProfile` UUID, role capabilities, and `DeviceIdentity` contract.
- **`ReportDeliveryAdapter` (`src/main/providers/shareDelivery.ts`):** Currently `LocalPdfDeliveryAdapter`; designed so future in-app encrypted report sharing can plug in alongside local PDF export without changing UI workflows.
