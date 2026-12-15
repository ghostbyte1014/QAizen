/*
 * Copyright © 2026 Ghostbyte. All rights reserved.
 */

import { APP_NAME, COPYRIGHT_NOTICE, TERMS_VERSION } from './constants';

export interface TermsSection {
  heading: string;
  paragraphs: string[];
  bullets?: string[];
}

export const FIRST_RUN_INTRO = {
  title: `Welcome to ${APP_NAME}`,
  copyright: COPYRIGHT_NOTICE,
  body: 'QAizen keeps your work on your device. Before you start, please read the Terms and Conditions. You remain responsible for making sure that what you store and share follows your employer\'s, client\'s, and school\'s rules.',
  checkboxLabel: 'I have read and agree to the Terms and Conditions.',
  footnote: 'QAizen records the accepted Terms version and date locally on your device.',
};

export const AI_CONSENT_NOTICE = {
  title: 'Before you use AI features',
  intro:
    'AI features send the text you select to a third-party service (Groq) using your own API key. That service processes the text under its own terms and policies.',
  bullets: [
    'Do not send confidential, client, employer, or personal information unless you are permitted to.',
    'AI output can be wrong or incomplete. Always review it before saving.',
    'You can mask names, emails, and links before sending, and you can turn AI off at any time in Settings.',
  ],
  checkboxLabel: 'I understand and want to turn on AI features for this project.',
  groqTermsUrl: 'https://groq.com/terms-of-use/',
  groqDocsUrl: 'https://console.groq.com/docs/models',
};

export const TERMS_HEADER = {
  title: 'QAizen: License, Usage Terms & Privacy Notice',
  versionLabel: `Version ${TERMS_VERSION} · MIT License`,
  licenseSummary: 'MIT License (Open-source — free to use, modify, and distribute with copyright notice)',
  draftNotice:
    'QAizen is released under the MIT License. See the repository LICENSE file for full open-source terms.',
};

export const COPYRIGHT_STATEMENT = [
  COPYRIGHT_NOTICE,
  'QAizen, including its source code, interface design, documentation, templates, and artwork, is the original work of Ghostbyte and is licensed under the MIT License. "QAizen" is the name of the App; Ghostbyte makes no claim to the Japanese word "Kaizen" itself.',
  'Third-party components included in QAizen belong to their respective owners and are used under their own open-source licenses.',
];

export const TERMS_SECTIONS: readonly TermsSection[] = [
  {
    heading: '1. About QAizen & MIT License',
    paragraphs: [
      'QAizen ("the App") is an offline-first desktop application created by Ghostbyte ("the Developer") for organizing Quality Assurance work and recording accomplishments.',
      'The App is licensed under the MIT License: permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files, to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, subject to retaining the copyright and permission notice in all copies or substantial portions of the Software.',
    ],
  },
  {
    heading: '2. Your Content & Ownership',
    paragraphs: [
      'Everything you create or store in the App — including projects, requirements, test cases, test results, bug reports, accomplishment reports, achievements, attached media, and PDF exports ("Your Content") — belongs to you, subject to the policies or agreements of your employer, client, or school.',
    ],
    bullets: [
      'Your Content is stored locally on your device. The Developer does not receive, access, or collect your local data.',
      'Sample projects and built-in templates may be used freely for testing and training.',
    ],
  },
  {
    heading: '3. Confidentiality & Export Responsibilities',
    paragraphs: ['You are solely responsible for:'],
    bullets: [
      'Permission and confidentiality: ensuring you have the right to store, process, and share any information you enter into QAizen under your employer, client, or school agreements.',
      'Reviewing exports: inspecting every PDF export before sharing it. The "Portfolio-safe" flag, masking rules, and Internal-only media lockout are protective aids and do not guarantee that all confidential text has been removed.',
      'Key and backup safety: safeguarding your downloaded AES-256-GCM Master Recovery Key (if vault encryption is enabled), keeping separate backups of Your Content, and never reusing your Master Recovery Key as a PDF share password.',
    ],
  },
  {
    heading: '4. Data, Privacy & Optional Network Features',
    paragraphs: [
      'QAizen is offline-first and collects no analytics, advertising, or usage telemetry. External network requests are only made when you load geographic dropdowns (Address API lookups, cached locally for 30 days) or when you explicitly opt in to Groq AI drafting with your own API key.',
    ],
  },
  {
    heading: '5. Optional AI Features',
    paragraphs: [
      'Groq AI drafting is disabled by default and requires pasting your own API key (encrypted locally with Windows DPAPI and shown only as a SHA-256 hash) plus per-project explicit consent. Always review AI output before saving.',
    ],
  },
  {
    heading: '6. Third-Party Software & Open Data',
    paragraphs: [
      'QAizen includes third-party open-source libraries and public geographic data sources under their respective licenses. See the Third-Party Notices tab in Settings → About.',
    ],
  },
  {
    heading: '7. Warranty Disclaimer & Limitation of Liability',
    paragraphs: [
      'THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.',
    ],
  },
];

export const PRIVACY_SUMMARY = [
  {
    label: 'Where data lives',
    detail:
      'Locally on your Windows device inside your QAizen data directory (SQLite project databases, MyKaizen portfolio database, encrypted vault metadata, and local media).',
  },
  {
    label: 'What the Developer collects',
    detail: 'Nothing. QAizen has no telemetry, no analytics, no advertising, and no developer-hosted tracking.',
  },
  {
    label: 'What leaves your device',
    detail:
      'Only public geographic dropdown requests (Country/Region/Province/City/Barangay/Postal lookup, cached locally for 30 days), text you explicitly submit to optional Groq AI drafting, or files you manually export.',
  },
  {
    label: 'Windows Security & Vault encryption',
    detail:
      'Fingerprint, PIN, and Windows password verification is handled directly by Windows Security. Optional AES-256-GCM vault encryption protects local databases, profile, and media at rest.',
  },
  {
    label: 'Your control',
    detail: 'You can inspect, back up, rotate encryption keys, archive, or delete any project folder or uninstall QAizen at any time.',
  },
];

export interface ThirdPartyNotice {
  component: string;
  purpose: string;
  license: string;
  holder: string;
  source: string;
}

export const THIRD_PARTY_NOTICES: readonly ThirdPartyNotice[] = [
  {
    component: 'Electron',
    purpose: 'Desktop application runtime',
    license: 'MIT',
    holder: 'OpenJS Foundation & Electron contributors',
    source: 'https://github.com/electron/electron',
  },
  {
    component: 'React & React DOM',
    purpose: 'User interface library',
    license: 'MIT',
    holder: 'Meta Platforms, Inc. and affiliates',
    source: 'https://github.com/facebook/react',
  },
  {
    component: 'sql.js (SQLite compiled to WebAssembly)',
    purpose: 'Local SQLite database engine',
    license: 'MIT (sql.js) / Public Domain (SQLite)',
    holder: 'Ophir Lojkine & sql.js contributors',
    source: 'https://github.com/sql-js/sql.js',
  },
  {
    component: 'Lucide React',
    purpose: 'Interface icons',
    license: 'ISC',
    holder: 'Lucide Contributors',
    source: 'https://github.com/lucide-icons/lucide',
  },
  {
    component: '@pdfsmaller/pdf-encrypt-lite',
    purpose: 'Offline password-protected PDF export encryption',
    license: 'MIT',
    holder: 'PDFSmaller contributors',
    source: 'https://www.npmjs.com/package/@pdfsmaller/pdf-encrypt-lite',
  },
  {
    component: 'use-postal-ph',
    purpose: 'Philippine official PhilPost postal/ZIP code directory',
    license: 'MIT',
    holder: 'blckclov3r & contributors',
    source: 'https://github.com/blckclov3r/use-postal-ph',
  },
  {
    component: 'Open Geographic Address APIs (PSGC Cloud / PSA, CountriesNow, Zippopotam.us, OpenStreetMap Photon/Nominatim)',
    purpose: 'Cascading country, region, province, city, barangay & automatic postal/ZIP code lookups',
    license: 'Open Data / ODbL (OpenStreetMap)',
    holder: 'Respective open geographic data maintainers',
    source: 'https://psgc.cloud · https://countriesnow.space · https://www.openstreetmap.org/copyright',
  },
  {
    component: 'Vite',
    purpose: 'Frontend build tool',
    license: 'MIT',
    holder: 'VoidZero Inc. & Vite contributors',
    source: 'https://github.com/vitejs/vite',
  },
  {
    component: 'TypeScript',
    purpose: 'Static type checking and compilation',
    license: 'Apache-2.0',
    holder: 'Microsoft Corporation',
    source: 'https://github.com/microsoft/TypeScript',
  },
  {
    component: 'esbuild',
    purpose: 'Electron main & preload bundler',
    license: 'MIT',
    holder: 'Evan Wallace',
    source: 'https://github.com/evanw/esbuild',
  },
  {
    component: 'Vitest (dev/test)',
    purpose: 'Automated test runner',
    license: 'MIT',
    holder: 'Anthony Fu & Vitest contributors',
    source: 'https://github.com/vitest-dev/vitest',
  },
];
