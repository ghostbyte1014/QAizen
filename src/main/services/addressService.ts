/*
 * Copyright © 2026 Ghostbyte. All rights reserved.
 */

import fs from 'node:fs';
import path from 'node:path';
import usePostalPH from 'use-postal-ph';
import { getFallbackDialCodeForCountry, normalizeDialCode } from '@shared/profile';
import type {
  AddressCityOption,
  AddressCountryOption,
  AddressOption,
  AddressPostalLookupInput,
  AddressPostalResolution,
  AddressProvinceLookupResult,
} from '@shared/types';
import { writeFileAtomicSync } from '../security/dataVault';
import type { FetchLike } from './aiService';

interface CountriesNowCountryRaw {
  name: string;
  iso2?: string;
  iso3?: string;
  states?: Array<{ name: string; state_code?: string }>;
}

interface CountriesNowDialRaw {
  name?: string;
  code?: string;
  dial_code?: string;
}

interface AddressDiskCache {
  updatedAt: string;
  countries?: Array<{
    code: string;
    name: string;
    dialCode?: string;
    states: AddressOption[];
  }>;
  phRegions?: AddressOption[];
  phProvincesByRegion: Record<string, AddressOption[]>;
  citiesByKey: Record<string, AddressCityOption[]>;
  phBarangaysByCity: Record<string, AddressOption[]>;
  postalByKey: Record<string, AddressPostalResolution>;
}

interface PostalPhEntry {
  location: string;
  municipality: string;
  post_code: number | string;
  region: string;
}

const CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const USER_AGENT = 'QAizen/0.1 (Ghostbyte Desktop App)';

let cachedPostalPhRows: PostalPhEntry[] | null = null;

function getPostalPhRows(): PostalPhEntry[] {
  if (cachedPostalPhRows) return cachedPostalPhRows;
  try {
    const postal = usePostalPH();
    const list = postal.fetchDataLists({}) as { data?: PostalPhEntry[] };
    cachedPostalPhRows = Array.isArray(list?.data) ? list.data : [];
  } catch {
    cachedPostalPhRows = [];
  }
  return cachedPostalPhRows;
}

function normalizeGeoToken(value: string | undefined | null): string {
  return (value ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\bcity\s+of\b/g, '')
    .replace(/\bmunicipality\s+of\b/g, '')
    .replace(/\bbarangay\b/g, '')
    .replace(/\bbrgy\.?\b/g, '')
    .replace(/\bcity\b/g, '')
    .replace(/\((?:capital|pob\.?|poblacion)\)/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function cleanText(value: unknown): string {
  return String(value ?? '').trim().replace(/\s+/g, ' ');
}

function sortByName<T extends { name: string }>(items: T[]): T[] {
  return [...items].sort((a, b) => a.name.localeCompare(b.name));
}

function dedupeByCode<T extends { code: string; name: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const item of items) {
    const key = `${item.code.toLowerCase()}::${item.name.toLowerCase()}`;
    if (!item.name || seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

export class AddressService {
  private readonly cachePath: string;
  private readonly fetchFn: FetchLike;
  private cache: AddressDiskCache;

  constructor(dataDir: string, fetchFn?: FetchLike) {
    this.cachePath = path.join(dataDir, 'address-cache.json');
    this.fetchFn = fetchFn ?? ((url, init) => fetch(url, init));
    this.cache = this.loadCache();
  }

  private loadCache(): AddressDiskCache {
    const empty: AddressDiskCache = {
      updatedAt: '',
      phProvincesByRegion: {},
      citiesByKey: {},
      phBarangaysByCity: {},
      postalByKey: {},
    };
    try {
      if (!fs.existsSync(this.cachePath)) return empty;
      const parsed = JSON.parse(fs.readFileSync(this.cachePath, 'utf8')) as Partial<AddressDiskCache>;
      return {
        updatedAt: parsed.updatedAt ?? '',
        countries: parsed.countries,
        phRegions: parsed.phRegions,
        phProvincesByRegion: parsed.phProvincesByRegion ?? {},
        citiesByKey: parsed.citiesByKey ?? {},
        phBarangaysByCity: parsed.phBarangaysByCity ?? {},
        postalByKey: parsed.postalByKey ?? {},
      };
    } catch {
      return empty;
    }
  }

  private saveCache(): void {
    try {
      this.cache.updatedAt = new Date().toISOString();
      writeFileAtomicSync(this.cachePath, JSON.stringify(this.cache, null, 2), 'utf8');
    } catch {
      // Non-fatal cache persistence failure
    }
  }

  private isCacheFresh(): boolean {
    if (!this.cache.updatedAt) return false;
    const ms = new Date(this.cache.updatedAt).getTime();
    return Number.isFinite(ms) && Date.now() - ms < CACHE_TTL_MS;
  }

  private async fetchJson<T>(url: string, init?: RequestInit, timeoutMs = 10_000): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const headers = new Headers(init?.headers ?? {});
      if (!headers.has('User-Agent')) {
        headers.set('User-Agent', USER_AGENT);
      }
      if (!headers.has('Accept')) {
        headers.set('Accept', 'application/json');
      }
      const res = await this.fetchFn(url, {
        ...init,
        headers,
        signal: controller.signal,
      });
      if (!res.ok) {
        throw new Error(`Address API responded with HTTP ${res.status}`);
      }
      return JSON.parse(await res.text()) as T;
    } finally {
      clearTimeout(timer);
    }
  }

  private async ensureCountriesLoaded(): Promise<NonNullable<AddressDiskCache['countries']>> {
    const hasDialCodes =
      this.cache.countries &&
      this.cache.countries.length > 0 &&
      this.cache.countries.some((c) => Boolean(c.dialCode));
    if (this.cache.countries && this.cache.countries.length > 0 && hasDialCodes && this.isCacheFresh()) {
      return this.cache.countries;
    }

    try {
      const [statesPayload, codesResult] = await Promise.all([
        this.fetchJson<{
          error?: boolean;
          data?: CountriesNowCountryRaw[];
        }>('https://countriesnow.space/api/v0.1/countries/states'),
        this.fetchJson<{
          error?: boolean;
          data?: CountriesNowDialRaw[];
        }>('https://countriesnow.space/api/v0.1/countries/codes').catch(() => null),
      ]);

      const rawList = Array.isArray(statesPayload?.data) ? statesPayload.data : [];
      if (rawList.length === 0) {
        throw new Error('Address API returned an empty country list.');
      }

      const dialByIso2 = new Map<string, string>();
      const dialByName = new Map<string, string>();
      if (Array.isArray(codesResult?.data)) {
        for (const row of codesResult.data) {
          const dial = normalizeDialCode(row.dial_code);
          if (!dial) continue;
          const iso = cleanText(row.code).toUpperCase();
          const nm = cleanText(row.name).toLowerCase();
          if (iso) dialByIso2.set(iso, dial);
          if (nm) dialByName.set(nm, dial);
        }
      }

      const normalized = sortByName(
        rawList
          .map((c) => {
            const name = cleanText(c.name);
            const code = cleanText(c.iso2 || name).toUpperCase();
            const dialCode =
              dialByIso2.get(code) ||
              dialByName.get(name.toLowerCase()) ||
              getFallbackDialCodeForCountry(code) ||
              '';
            const states = sortByName(
              dedupeByCode(
                (Array.isArray(c.states) ? c.states : [])
                  .map((s) => ({
                    code: cleanText(s.state_code || s.name),
                    name: cleanText(s.name),
                  }))
                  .filter((s) => Boolean(s.name)),
              ),
            );
            return { code, name, dialCode, states };
          })
          .filter((c) => Boolean(c.name)),
      );

      this.cache.countries = normalized;
      this.saveCache();
      return normalized;
    } catch (err) {
      if (this.cache.countries && this.cache.countries.length > 0) {
        return this.cache.countries;
      }
      throw new Error(
        `Unable to load countries from the Address API. Check your internet connection and click Retry. (${err instanceof Error ? err.message : 'Network error'})`,
      );
    }
  }

  async getCountries(): Promise<AddressCountryOption[]> {
    const countries = await this.ensureCountriesLoaded();
    return countries.map((c) => ({
      code: c.code,
      name: c.name,
      dialCode: c.dialCode || getFallbackDialCodeForCountry(c.code) || '',
      isPhilippines: c.code === 'PH' || c.name.toLowerCase() === 'philippines',
    }));
  }

  async getPhRegions(): Promise<AddressOption[]> {
    if (this.cache.phRegions && this.cache.phRegions.length > 0 && this.isCacheFresh()) {
      return this.cache.phRegions;
    }

    const endpoints = [
      'https://psgc.cloud/api/regions',
      'https://psgc.gitlab.io/api/regions/',
    ];
    let lastError: unknown;
    for (const url of endpoints) {
      try {
        const raw = await this.fetchJson<Array<{ code?: string; name?: string; regionName?: string }>>(url);
        if (!Array.isArray(raw) || raw.length === 0) continue;
        const items = dedupeByCode(
          raw.map((r) => {
            const code = cleanText(r.code);
            const name = r.regionName
              ? cleanText(`${r.regionName} (${r.name ?? ''})`)
              : cleanText(r.name);
            return { code, name };
          }),
        );
        this.cache.phRegions = items;
        this.saveCache();
        return items;
      } catch (err) {
        lastError = err;
      }
    }

    if (this.cache.phRegions && this.cache.phRegions.length > 0) {
      return this.cache.phRegions;
    }
    throw new Error(
      `Unable to load Philippine regions from PSGC API. (${lastError instanceof Error ? lastError.message : 'Network error'})`,
    );
  }

  async getStatesOrProvinces(
    countryCode: string,
    countryName: string,
    regionCode?: string,
  ): Promise<AddressProvinceLookupResult> {
    const isPh = countryCode.toUpperCase() === 'PH' || countryName.toLowerCase() === 'philippines';
    if (isPh) {
      const regCode = cleanText(regionCode);
      if (!regCode) {
        return { items: [], autoSelectedSingle: false };
      }

      const cached = this.cache.phProvincesByRegion[regCode];
      if (cached && cached.length > 0 && this.isCacheFresh()) {
        return {
          items: cached,
          autoSelectedSingle: cached.length === 1 && cached[0].code === regCode,
        };
      }

      try {
        const raw = await this.fetchJson<Array<{ code?: string; name?: string }>>(
          `https://psgc.cloud/api/regions/${encodeURIComponent(regCode)}/provinces`,
        );
        const list = sortByName(
          dedupeByCode(
            (Array.isArray(raw) ? raw : []).map((p) => ({
              code: cleanText(p.code),
              name: cleanText(p.name),
            })),
          ),
        );
        if (list.length === 0) {
          // NCR (Metro Manila) has no traditional provinces — map directly to NCR cities/municipalities
          const ncrEntry: AddressOption[] = [{ code: regCode, name: 'Metro Manila (NCR)' }];
          this.cache.phProvincesByRegion[regCode] = ncrEntry;
          this.saveCache();
          return { items: ncrEntry, autoSelectedSingle: true };
        }
        this.cache.phProvincesByRegion[regCode] = list;
        this.saveCache();
        return { items: list, autoSelectedSingle: false };
      } catch (err) {
        if (cached && cached.length > 0) {
          return {
            items: cached,
            autoSelectedSingle: cached.length === 1 && cached[0].code === regCode,
          };
        }
        throw new Error(
          `Unable to load provinces for the selected region. (${err instanceof Error ? err.message : 'Network error'})`,
        );
      }
    }

    const countries = await this.ensureCountriesLoaded();
    const match = countries.find(
      (c) =>
        c.code.toUpperCase() === countryCode.toUpperCase() ||
        c.name.toLowerCase() === countryName.toLowerCase(),
    );
    const states = match?.states ?? [];
    if (states.length === 0) {
      const fallbackName = match?.name || cleanText(countryName);
      return {
        items: fallbackName ? [{ code: countryCode.toUpperCase() || fallbackName, name: fallbackName }] : [],
        autoSelectedSingle: true,
      };
    }
    return { items: states, autoSelectedSingle: states.length === 1 };
  }

  async getCities(params: {
    countryCode: string;
    countryName: string;
    regionCode?: string;
    provinceCode?: string;
    provinceName: string;
  }): Promise<AddressCityOption[]> {
    const isPh =
      params.countryCode.toUpperCase() === 'PH' ||
      params.countryName.toLowerCase() === 'philippines';

    if (isPh) {
      const regCode = cleanText(params.regionCode);
      const provCode = cleanText(params.provinceCode);
      if (!provCode) return [];
      const cacheKey = `PH::${regCode}::${provCode}`;
      const cached = this.cache.citiesByKey[cacheKey];
      if (cached && cached.length > 0 && this.isCacheFresh()) {
        return cached;
      }

      const url =
        provCode === regCode
          ? `https://psgc.cloud/api/regions/${encodeURIComponent(regCode)}/cities-municipalities`
          : `https://psgc.cloud/api/provinces/${encodeURIComponent(provCode)}/cities-municipalities`;

      try {
        const raw = await this.fetchJson<
          Array<{ code?: string; name?: string; zip_code?: string }>
        >(url);
        const items = sortByName(
          dedupeByCode(
            (Array.isArray(raw) ? raw : []).map((c) => ({
              code: cleanText(c.code),
              name: cleanText(c.name),
              zipCode: cleanText(c.zip_code),
            })),
          ),
        );
        this.cache.citiesByKey[cacheKey] = items;
        this.saveCache();
        return items;
      } catch (err) {
        if (cached && cached.length > 0) return cached;
        throw new Error(
          `Unable to load cities/municipalities from PSGC API. (${err instanceof Error ? err.message : 'Network error'})`,
        );
      }
    }

    const country = cleanText(params.countryName);
    const state = cleanText(params.provinceName);
    if (!country || !state) return [];
    const cacheKey = `${params.countryCode.toUpperCase()}::${state.toLowerCase()}`;
    const cached = this.cache.citiesByKey[cacheKey];
    if (cached && cached.length > 0 && this.isCacheFresh()) {
      return cached;
    }

    let cityNames: string[] = [];
    try {
      const res = await this.fetchJson<{ error?: boolean; data?: string[] }>(
        'https://countriesnow.space/api/v0.1/countries/state/cities',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ country, state }),
        },
      );
      if (Array.isArray(res?.data) && res.data.length > 0) {
        cityNames = res.data;
      }
    } catch {
      // Fallback below
    }

    if (cityNames.length === 0) {
      try {
        const res = await this.fetchJson<{ error?: boolean; data?: string[] }>(
          'https://countriesnow.space/api/v0.1/countries/cities',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ country }),
          },
        );
        if (Array.isArray(res?.data) && res.data.length > 0) {
          cityNames = res.data;
        }
      } catch {
        // Fallback below
      }
    }

    if (cityNames.length === 0) {
      if (cached && cached.length > 0) return cached;
      // City-states (e.g., Singapore, Monaco) fall back cleanly to the state/country name
      cityNames = [state];
    }

    const items = sortByName(
      dedupeByCode(
        cityNames.map((n) => {
          const clean = cleanText(n);
          return { code: clean, name: clean };
        }),
      ),
    );
    this.cache.citiesByKey[cacheKey] = items;
    this.saveCache();
    return items;
  }

  async getPhBarangays(cityCode: string): Promise<AddressOption[]> {
    const code = cleanText(cityCode);
    if (!code) return [];
    const cached = this.cache.phBarangaysByCity[code];
    if (cached && cached.length > 0 && this.isCacheFresh()) {
      return cached;
    }

    try {
      const raw = await this.fetchJson<Array<{ code?: string; name?: string }>>(
        `https://psgc.cloud/api/cities-municipalities/${encodeURIComponent(code)}/barangays`,
      );
      const items = sortByName(
        dedupeByCode(
          (Array.isArray(raw) ? raw : []).map((b) => ({
            code: cleanText(b.code),
            name: cleanText(b.name),
          })),
        ),
      );
      this.cache.phBarangaysByCity[code] = items;
      this.saveCache();
      return items;
    } catch (err) {
      if (cached && cached.length > 0) return cached;
      throw new Error(
        `Unable to load barangays from PSGC API. (${err instanceof Error ? err.message : 'Network error'})`,
      );
    }
  }

  private lookupPhPostalDirectory(
    provinceName: string,
    cityName: string,
    barangayName?: string,
  ): { exact: string[]; cityWide: string[] } {
    const rows = getPostalPhRows();
    if (rows.length === 0) return { exact: [], cityWide: [] };

    const provNorm = normalizeGeoToken(provinceName);
    const cityNorm = normalizeGeoToken(cityName);
    const brgyNorm = normalizeGeoToken(barangayName);

    const exact = new Set<string>();
    const cityWide = new Set<string>();

    for (const row of rows) {
      const locNorm = normalizeGeoToken(row.location);
      const munNorm = normalizeGeoToken(row.municipality);
      const zip = cleanText(row.post_code);
      if (!zip) continue;

      // Case A (NCR & multi-ZIP cities): location = City (e.g. "Makati City"), municipality = Barangay / District
      const locMatchesCity =
        cityNorm &&
        (locNorm === cityNorm ||
          (locNorm.length >= 4 && cityNorm.length >= 4 && (locNorm.includes(cityNorm) || cityNorm.includes(locNorm))));

      if (locMatchesCity) {
        cityWide.add(zip);
        if (
          brgyNorm &&
          (munNorm === brgyNorm ||
            (brgyNorm.length >= 4 && (munNorm.includes(brgyNorm) || brgyNorm.includes(munNorm))))
        ) {
          exact.add(zip);
        }
      }

      // Case B (Provincial cities/municipalities): location = Province (e.g. "Cavite"), municipality = City/Municipality
      const locMatchesProv =
        provNorm &&
        (locNorm === provNorm ||
          (locNorm.length >= 4 && provNorm.length >= 4 && (locNorm.includes(provNorm) || provNorm.includes(locNorm))));

      if (locMatchesProv && cityNorm) {
        if (munNorm === cityNorm || munNorm.startsWith(`${cityNorm} `) || cityNorm.startsWith(`${munNorm} `)) {
          exact.add(zip);
        }
      }
    }

    return {
      exact: Array.from(exact).sort(),
      cityWide: Array.from(cityWide).sort(),
    };
  }

  private async lookupPhotonPostcodes(query: string, expectedCity?: string): Promise<string[]> {
    try {
      const data = await this.fetchJson<{
        features?: Array<{
          properties?: { postcode?: string; city?: string; name?: string; county?: string };
        }>;
      }>(`https://photon.komoot.io/api/?q=${encodeURIComponent(query)}&limit=10`, undefined, 6_500);
      const features = Array.isArray(data?.features) ? data.features : [];
      const cityNorm = normalizeGeoToken(expectedCity);
      const matched = new Set<string>();
      const fallback = new Set<string>();
      for (const f of features) {
        const pc = cleanText(f.properties?.postcode);
        if (!pc) continue;
        const fCity = normalizeGeoToken(f.properties?.city || f.properties?.county || f.properties?.name);
        if (cityNorm && fCity && (fCity.includes(cityNorm) || cityNorm.includes(fCity))) {
          matched.add(pc);
        } else {
          fallback.add(pc);
        }
      }
      return Array.from(matched.size > 0 ? matched : fallback).slice(0, 25);
    } catch {
      return [];
    }
  }

  private async lookupNominatimPostcodes(
    city: string,
    state: string,
    country: string,
  ): Promise<string[]> {
    try {
      const url = `https://nominatim.openstreetmap.org/search?format=json&city=${encodeURIComponent(city)}&state=${encodeURIComponent(state)}&country=${encodeURIComponent(country)}&addressdetails=1&limit=6`;
      const data = await this.fetchJson<Array<{ address?: { postcode?: string } }>>(url, undefined, 6_500);
      const out = new Set<string>();
      for (const row of Array.isArray(data) ? data : []) {
        const pc = cleanText(row.address?.postcode);
        if (pc) out.add(pc);
      }
      return Array.from(out).slice(0, 25);
    } catch {
      return [];
    }
  }

  async resolvePostalCodes(input: AddressPostalLookupInput): Promise<AddressPostalResolution> {
    const countryCode = cleanText(input.countryCode).toUpperCase();
    const countryName = cleanText(input.countryName);
    const provinceCode = cleanText(input.provinceCode);
    const provinceName = cleanText(input.provinceName);
    const cityName = cleanText(input.cityName);
    const barangayName = cleanText(input.barangayName);
    const cityZipCode = cleanText(input.cityZipCode);

    const isPh = countryCode === 'PH' || countryName.toLowerCase() === 'philippines';
    const cacheKey = [
      countryCode || countryName.toLowerCase(),
      provinceName.toLowerCase(),
      cityName.toLowerCase(),
      barangayName.toLowerCase(),
    ].join('::');

    const cached = this.cache.postalByKey[cacheKey];
    if (cached && cached.postalCodes.length > 0 && this.isCacheFresh()) {
      return cached;
    }

    const finalize = (postalCodes: string[], source: string): AddressPostalResolution => {
      const unique = Array.from(new Set(postalCodes.map((p) => cleanText(p)).filter(Boolean)));
      const resolvedList = unique.length > 0 ? unique : ['N/A'];
      const res: AddressPostalResolution = {
        postalCodes: resolvedList,
        autoSelected: resolvedList[0],
        source: unique.length > 0 ? source : 'none',
      };
      if (unique.length > 0) {
        this.cache.postalByKey[cacheKey] = res;
        this.saveCache();
      }
      return res;
    };

    if (isPh) {
      // 1. Exact barangay or provincial municipality match in PhilPost directory (use-postal-ph)
      const dir = this.lookupPhPostalDirectory(provinceName, cityName, barangayName);
      if (dir.exact.length > 0) {
        return finalize(dir.exact, 'philpost');
      }
      // 2. Direct PSGC Cloud city/municipality zip_code
      if (cityZipCode) {
        return finalize([cityZipCode], 'psgc');
      }
      // 3. Live Photon lookup for barangay + city (Philippines 4-digit codes)
      const query = [barangayName, cityName.replace(/^City of\s+/i, ''), 'Philippines']
        .filter(Boolean)
        .join(' ');
      const photonCodes = (await this.lookupPhotonPostcodes(query, cityName)).filter((c) =>
        /^\d{4}$/.test(c),
      );
      if (photonCodes.length > 0) {
        const merged = Array.from(new Set([...photonCodes, ...dir.cityWide]));
        return finalize(merged, 'osm_photon');
      }
      // 4. City-wide official PhilPost ZIP codes (e.g., NCR district shared ZIP codes)
      if (dir.cityWide.length > 0) {
        return finalize(dir.cityWide, 'philpost');
      }
      return finalize([], 'none');
    }

    // International postal code resolution:
    // 1. Zippopotam.us (60+ countries with official postal code lists)
    if (countryCode.length === 2 && cityName) {
      const stateCandidates = Array.from(
        new Set([provinceCode, provinceName].map((s) => cleanText(s)).filter(Boolean)),
      );
      for (const st of stateCandidates) {
        try {
          const url = `https://api.zippopotam.us/${encodeURIComponent(countryCode.toLowerCase())}/${encodeURIComponent(st)}/${encodeURIComponent(cityName)}`;
          const data = await this.fetchJson<{ places?: Array<{ 'post code'?: string }> }>(
            url,
            undefined,
            6_000,
          );
          const codes = (Array.isArray(data?.places) ? data.places : [])
            .map((p) => cleanText(p['post code']))
            .filter(Boolean);
          if (codes.length > 0) {
            return finalize(codes.slice(0, 40), 'zippopotam');
          }
        } catch {
          // Try next candidate / fallback
        }
      }
    }

    // 2. OpenStreetMap Photon API (worldwide)
    const photonQuery = [cityName, provinceName, countryName].filter(Boolean).join(' ');
    const photonCodes = await this.lookupPhotonPostcodes(photonQuery, cityName);
    if (photonCodes.length > 0) {
      return finalize(photonCodes, 'osm_photon');
    }

    // 3. OpenStreetMap Nominatim API fallback
    const nomCodes = await this.lookupNominatimPostcodes(cityName, provinceName, countryName);
    if (nomCodes.length > 0) {
      return finalize(nomCodes, 'osm_nominatim');
    }

    return finalize([], 'none');
  }
}
