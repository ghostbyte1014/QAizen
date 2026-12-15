# Security Policy

## Supported Versions

| Version | Supported |
| --- | --- |
| `0.1.x` (current) | Yes |

---

## Security Architecture Summary

QAizen is built as a local-first Windows desktop application with defense-in-depth protections:

- **Windows Security Lock:** Enforced in Electron's main process using Windows Hello (fingerprint, face, PIN) or Windows account password. QAizen never accesses or stores Windows credentials or biometric templates.
- **At-Rest AES-256-GCM Encryption (`QENC1`):** Optional full-vault encryption for local SQLite databases, registry, user profile, and attached media, using Windows DPAPI (`safeStorage`) for daily unlocking and a user-downloaded checksummed `QZN-...` Master Recovery Key for cross-device recovery.
- **Confidentiality-Aware PDF Exports:** `Portfolio-safe` exports hard-block all attached screenshots/media, exclude records flagged `Confidential`, mask detected sensitive patterns, and require an explicit 8-item user confirmation checklist. (Masking and flags are aids, not guarantees — always inspect exported PDFs before external sharing.)
- **Password-Protected PDF Sharing:** Optional offline PDF password protection uses a separate per-export Share Password — **never reuse your QAizen Master Recovery Key as a PDF share password**.
- **Role Integrity:** Default role is locked to `Quality Assurance`. Role changes are verified offline with an embedded **Ed25519** public key; the private signing key (`dev-keys/`) is excluded from version control and application builds.
- **Opt-In AI Privacy:** AI features are disabled by default. When enabled, Groq API keys are encrypted locally via Windows DPAPI, displayed only as a SHA-256 hash fingerprint, never included in backups or exports, and gated by per-project consent and live outgoing text masking.
- **External Network Calls:** Only initiated for (1) geographic dropdown lookups (`psgc.cloud`, `countriesnow.space`, `zippopotam.us`, OpenStreetMap `photon`/`nominatim`, cached locally for 30 days) and (2) optional user-triggered Groq AI drafts.

---

## Operational Key Hygiene

- **Master Recovery Key (`QZN-...`):** Store your downloaded Recovery Key offline (e.g., encrypted password manager or offline USB drive). If lost and Windows is reinstalled or moved to a new PC, encrypted local data cannot be recovered.
- **Developer Signing Key (`dev-keys/role-signing-private.pem`):** Keep strictly private and backed up offline; never commit or ship it inside builds.

---

## Reporting a Vulnerability

If you discover a security vulnerability in QAizen:

1. **Do not** open a public GitHub issue containing exploit details.
2. Use GitHub's **Private Vulnerability Reporting** (Security tab → *Report a vulnerability*) or contact the maintainer privately.
3. Include a clear description of the issue, reproduction steps, affected version, and potential impact.

We will acknowledge reports promptly and work on a fix before public disclosure.
