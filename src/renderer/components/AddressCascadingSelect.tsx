/*
 * Copyright © 2026 Ghostbyte. All rights reserved.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Loader2, RefreshCw } from 'lucide-react';
import {
  formatProfileAddress,
  isPhilippinesAddress,
  type ProfileFieldErrorKey,
} from '@shared/profile';
import type {
  AddressCityOption,
  AddressCountryOption,
  AddressOption,
  UserProfileAddress,
} from '@shared/types';

interface AddressCascadingSelectProps {
  value: UserProfileAddress;
  onChange: (next: UserProfileAddress) => void;
  errors?: Partial<Record<ProfileFieldErrorKey, string>>;
  showErrors?: boolean;
}

export const AddressCascadingSelect: React.FC<AddressCascadingSelectProps> = ({
  value,
  onChange,
  errors = {},
  showErrors = false,
}) => {
  const [countries, setCountries] = useState<AddressCountryOption[]>([]);
  const [regions, setRegions] = useState<AddressOption[]>([]);
  const [provinces, setProvinces] = useState<AddressOption[]>([]);
  const [cities, setCities] = useState<AddressCityOption[]>([]);
  const [barangays, setBarangays] = useState<AddressOption[]>([]);
  const [postalCodes, setPostalCodes] = useState<string[]>(() =>
    value.postalCode ? [value.postalCode] : [],
  );
  const [postalSource, setPostalSource] = useState<string>('');

  const [loadingCountries, setLoadingCountries] = useState(false);
  const [loadingRegions, setLoadingRegions] = useState(false);
  const [loadingProvinces, setLoadingProvinces] = useState(false);
  const [loadingCities, setLoadingCities] = useState(false);
  const [loadingBarangays, setLoadingBarangays] = useState(false);
  const [loadingPostal, setLoadingPostal] = useState(false);

  const [apiError, setApiError] = useState<string | null>(null);
  const [retryTick, setRetryTick] = useState(0);

  const valueRef = useRef(value);
  valueRef.current = value;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const isPh = isPhilippinesAddress(value);

  const errText = (key: ProfileFieldErrorKey): string | null =>
    showErrors ? (errors[key] ?? null) : null;

  // 1. Load Countries on mount / retry
  useEffect(() => {
    let active = true;
    setLoadingCountries(true);
    setApiError(null);
    void window.qaizen.address
      .getCountries()
      .then((list) => {
        if (!active) return;
        setCountries(list);
        // Backfill missing countryCode if an older saved profile only had country name
        const cur = valueRef.current;
        if (!cur.countryCode && cur.country) {
          const hit = list.find((c) => c.name.toLowerCase() === cur.country.toLowerCase());
          if (hit) {
            onChangeRef.current({ ...cur, countryCode: hit.code, country: hit.name });
          }
        }
      })
      .catch((err) => {
        if (!active) return;
        setApiError(err instanceof Error ? err.message : 'Unable to load countries.');
      })
      .finally(() => {
        if (active) setLoadingCountries(false);
      });
    return () => {
      active = false;
    };
  }, [retryTick]);

  // 2. Load PH Regions when Philippines is selected
  useEffect(() => {
    if (!isPh) {
      setRegions([]);
      return;
    }
    let active = true;
    setLoadingRegions(true);
    setApiError(null);
    void window.qaizen.address
      .getPhRegions()
      .then((list) => {
        if (!active) return;
        setRegions(list);
        const cur = valueRef.current;
        if (!cur.regionCode && cur.region) {
          const hit = list.find((r) => r.name.toLowerCase() === cur.region.toLowerCase());
          if (hit) {
            onChangeRef.current({ ...cur, regionCode: hit.code, region: hit.name });
          }
        }
      })
      .catch((err) => {
        if (!active) return;
        setApiError(err instanceof Error ? err.message : 'Unable to load Philippine regions.');
      })
      .finally(() => {
        if (active) setLoadingRegions(false);
      });
    return () => {
      active = false;
    };
  }, [isPh, retryTick]);

  // 3. Load States (Global) OR Provinces (PH, after Region is selected)
  useEffect(() => {
    if (!value.country || (isPh && !value.regionCode)) {
      setProvinces([]);
      return;
    }
    let active = true;
    setLoadingProvinces(true);
    setApiError(null);
    void window.qaizen.address
      .getStatesOrProvinces(value.countryCode, value.country, isPh ? value.regionCode : undefined)
      .then((res) => {
        if (!active) return;
        setProvinces(res.items);
        const cur = valueRef.current;
        if (res.autoSelectedSingle && res.items.length === 1) {
          const only = res.items[0];
          if (cur.provinceCode !== only.code || cur.province !== only.name) {
            onChangeRef.current({
              ...cur,
              provinceCode: only.code,
              province: only.name,
            });
          }
        } else if (!cur.provinceCode && cur.province) {
          const hit = res.items.find((p) => p.name.toLowerCase() === cur.province.toLowerCase());
          if (hit) {
            onChangeRef.current({ ...cur, provinceCode: hit.code, province: hit.name });
          }
        }
      })
      .catch((err) => {
        if (!active) return;
        setApiError(err instanceof Error ? err.message : 'Unable to load states/provinces.');
      })
      .finally(() => {
        if (active) setLoadingProvinces(false);
      });
    return () => {
      active = false;
    };
  }, [value.countryCode, value.country, isPh, value.regionCode, retryTick]);

  // 4. Load Cities / Municipalities after State / Province is selected
  useEffect(() => {
    if (!value.country || !value.province || (isPh && !value.provinceCode)) {
      setCities([]);
      return;
    }
    let active = true;
    setLoadingCities(true);
    setApiError(null);
    void window.qaizen.address
      .getCities({
        countryCode: value.countryCode,
        countryName: value.country,
        regionCode: isPh ? value.regionCode : undefined,
        provinceCode: value.provinceCode,
        provinceName: value.province,
      })
      .then((list) => {
        if (!active) return;
        setCities(list);
        const cur = valueRef.current;
        if (list.length === 1) {
          const only = list[0];
          if (cur.cityCode !== only.code || cur.city !== only.name) {
            onChangeRef.current({ ...cur, cityCode: only.code, city: only.name });
          }
        } else if (!cur.cityCode && cur.city) {
          const hit = list.find((c) => c.name.toLowerCase() === cur.city.toLowerCase());
          if (hit) {
            onChangeRef.current({ ...cur, cityCode: hit.code, city: hit.name });
          }
        }
      })
      .catch((err) => {
        if (!active) return;
        setApiError(err instanceof Error ? err.message : 'Unable to load cities.');
      })
      .finally(() => {
        if (active) setLoadingCities(false);
      });
    return () => {
      active = false;
    };
  }, [
    value.countryCode,
    value.country,
    isPh,
    value.regionCode,
    value.provinceCode,
    value.province,
    retryTick,
  ]);

  // 5. Load PH Barangays after City / Municipality is selected
  useEffect(() => {
    if (!isPh || !value.cityCode) {
      setBarangays([]);
      return;
    }
    let active = true;
    setLoadingBarangays(true);
    setApiError(null);
    void window.qaizen.address
      .getPhBarangays(value.cityCode)
      .then((list) => {
        if (!active) return;
        setBarangays(list);
        const cur = valueRef.current;
        if (list.length === 1) {
          const only = list[0];
          if (cur.barangayCode !== only.code || cur.barangay !== only.name) {
            onChangeRef.current({ ...cur, barangayCode: only.code, barangay: only.name });
          }
        } else if (!cur.barangayCode && cur.barangay) {
          const hit = list.find((b) => b.name.toLowerCase() === cur.barangay.toLowerCase());
          if (hit) {
            onChangeRef.current({ ...cur, barangayCode: hit.code, barangay: hit.name });
          }
        }
      })
      .catch((err) => {
        if (!active) return;
        setApiError(err instanceof Error ? err.message : 'Unable to load barangays.');
      })
      .finally(() => {
        if (active) setLoadingBarangays(false);
      });
    return () => {
      active = false;
    };
  }, [isPh, value.cityCode, retryTick]);

  // Selected city's direct PSGC zipCode (when available)
  const selectedCityZip = useMemo(() => {
    const match = cities.find(
      (c) => (value.cityCode && c.code === value.cityCode) || c.name === value.city,
    );
    return match?.zipCode || '';
  }, [cities, value.cityCode, value.city]);

  // 6. Automatically Resolve Postal / ZIP Code from Country + State/Province + City (+ Barangay for PH)
  useEffect(() => {
    const readyForPostal = isPh
      ? Boolean(value.country && value.province && value.city && value.barangay)
      : Boolean(value.country && value.province && value.city);

    if (!readyForPostal) {
      setPostalCodes([]);
      setPostalSource('');
      return;
    }

    let active = true;
    setLoadingPostal(true);
    void window.qaizen.address
      .resolvePostalCodes({
        countryCode: value.countryCode,
        countryName: value.country,
        regionName: value.region,
        provinceCode: value.provinceCode,
        provinceName: value.province,
        cityName: value.city,
        cityZipCode: selectedCityZip,
        barangayName: isPh ? value.barangay : undefined,
      })
      .then((res) => {
        if (!active) return;
        setPostalCodes(res.postalCodes);
        setPostalSource(res.source);
        const cur = valueRef.current;
        const keepExisting = cur.postalCode && res.postalCodes.includes(cur.postalCode);
        const nextPostal = keepExisting ? cur.postalCode : res.autoSelected;
        if (cur.postalCode !== nextPostal) {
          onChangeRef.current({ ...cur, postalCode: nextPostal });
        }
      })
      .catch(() => {
        if (!active) return;
        const fallback = selectedCityZip || 'N/A';
        setPostalCodes([fallback]);
        setPostalSource(selectedCityZip ? 'psgc' : 'none');
        const cur = valueRef.current;
        if (!cur.postalCode) {
          onChangeRef.current({ ...cur, postalCode: fallback });
        }
      })
      .finally(() => {
        if (active) setLoadingPostal(false);
      });

    return () => {
      active = false;
    };
  }, [
    isPh,
    value.countryCode,
    value.country,
    value.region,
    value.provinceCode,
    value.province,
    value.city,
    value.barangay,
    selectedCityZip,
    retryTick,
  ]);

  const handleCountryChange = (selectedCode: string) => {
    const hit = countries.find((c) => c.code === selectedCode);
    setRegions([]);
    setProvinces([]);
    setCities([]);
    setBarangays([]);
    setPostalCodes([]);
    setPostalSource('');
    onChange({
      countryCode: hit?.code ?? '',
      country: hit?.name ?? '',
      regionCode: '',
      region: '',
      provinceCode: '',
      province: '',
      cityCode: '',
      city: '',
      barangayCode: '',
      barangay: '',
      postalCode: '',
      street: '',
    });
  };

  const handleRegionChange = (selectedCode: string) => {
    const hit = regions.find((r) => r.code === selectedCode);
    setProvinces([]);
    setCities([]);
    setBarangays([]);
    setPostalCodes([]);
    setPostalSource('');
    onChange({
      ...value,
      regionCode: hit?.code ?? '',
      region: hit?.name ?? '',
      provinceCode: '',
      province: '',
      cityCode: '',
      city: '',
      barangayCode: '',
      barangay: '',
      postalCode: '',
    });
  };

  const handleProvinceChange = (selectedCode: string) => {
    const hit = provinces.find((p) => p.code === selectedCode);
    setCities([]);
    setBarangays([]);
    setPostalCodes([]);
    setPostalSource('');
    onChange({
      ...value,
      provinceCode: hit?.code ?? '',
      province: hit?.name ?? '',
      cityCode: '',
      city: '',
      barangayCode: '',
      barangay: '',
      postalCode: '',
    });
  };

  const handleCityChange = (selectedCode: string) => {
    const hit = cities.find((c) => c.code === selectedCode);
    setBarangays([]);
    setPostalCodes([]);
    setPostalSource('');
    onChange({
      ...value,
      cityCode: hit?.code ?? '',
      city: hit?.name ?? '',
      barangayCode: '',
      barangay: '',
      postalCode: '',
    });
  };

  const handleBarangayChange = (selectedCode: string) => {
    const hit = barangays.find((b) => b.code === selectedCode);
    setPostalCodes([]);
    setPostalSource('');
    onChange({
      ...value,
      barangayCode: hit?.code ?? '',
      barangay: hit?.name ?? '',
      postalCode: '',
    });
  };

  const handlePostalChange = (selectedPostal: string) => {
    onChange({
      ...value,
      postalCode: selectedPostal,
    });
  };

  const formattedPreview = useMemo(() => formatProfileAddress(value), [value]);

  const renderPostalField = () => {
    const hasMatches = postalCodes.length > 0;
    const isSingleAuto = hasMatches && postalCodes.length === 1;
    const effectiveOptions =
      value.postalCode && !postalCodes.includes(value.postalCode)
        ? [value.postalCode, ...postalCodes]
        : postalCodes;

    return (
      <div className="field" style={{ marginBottom: 10 }}>
        <label style={{ justifyContent: 'space-between' }}>
          <span>
            Postal / ZIP Code <span className="field-req">*</span>
          </span>
          {loadingPostal ? (
            <span className="badge" style={{ fontSize: 10 }}>
              <Loader2 size={10} /> Detecting...
            </span>
          ) : value.postalCode ? (
            <span className="badge badge-pass" style={{ fontSize: 10 }}>
              <CheckCircle2 size={10} />{' '}
              {postalCodes.length > 1
                ? `Auto (${postalCodes.length} codes)`
                : postalSource === 'none'
                  ? 'Auto (Not used here)'
                  : 'Auto-filled'}
            </span>
          ) : null}
        </label>
        <select
          className="select"
          value={value.postalCode}
          disabled={loadingPostal || effectiveOptions.length === 0 || isSingleAuto}
          onChange={(e) => handlePostalChange(e.target.value)}
        >
          {loadingPostal ? (
            <option value="">Detecting postal / ZIP code automatically...</option>
          ) : effectiveOptions.length === 0 ? (
            <option value="">
              {isPh
                ? 'Auto-fills after selecting Barangay'
                : 'Auto-fills after selecting City'}
            </option>
          ) : (
            effectiveOptions.map((zip) => (
              <option key={zip} value={zip}>
                {zip === 'N/A' ? 'N/A (No postal code for this area)' : zip}
              </option>
            ))
          )}
        </select>
        {errText('address.postalCode') && (
          <span style={{ fontSize: 11.2, color: 'var(--kaizen-red)' }}>
            {errText('address.postalCode')}
          </span>
        )}
      </div>
    );
  };

  // Ensure saved values remain visible in <select> while async options hydrate
  const countryOptions =
    value.countryCode && value.country && !countries.some((c) => c.code === value.countryCode)
      ? [{ code: value.countryCode, name: value.country, dialCode: '', isPhilippines: isPh }, ...countries]
      : countries;
  const regionOptions =
    value.regionCode && value.region && !regions.some((r) => r.code === value.regionCode)
      ? [{ code: value.regionCode, name: value.region }, ...regions]
      : regions;
  const provinceOptions =
    value.provinceCode && value.province && !provinces.some((p) => p.code === value.provinceCode)
      ? [{ code: value.provinceCode, name: value.province }, ...provinces]
      : provinces;
  const cityOptions =
    value.cityCode && value.city && !cities.some((c) => c.code === value.cityCode)
      ? [{ code: value.cityCode, name: value.city }, ...cities]
      : cities;
  const barangayOptions =
    value.barangayCode && value.barangay && !barangays.some((b) => b.code === value.barangayCode)
      ? [{ code: value.barangayCode, name: value.barangay }, ...barangays]
      : barangays;

  return (
    <div>
      {apiError && (
        <div
          className="alert alert-warn"
          style={{ justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: 12 }}>
            <AlertTriangle size={14} style={{ flexShrink: 0 }} />
            {apiError}
          </span>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setRetryTick((t) => t + 1)}
          >
            <RefreshCw size={12} /> Retry
          </button>
        </div>
      )}

      {/* Row 1: Country + (PH Region OR Global State/Province) */}
      <div className="form-row">
        <div className="field" style={{ marginBottom: 10 }}>
          <label>
            Country <span className="field-req">*</span>
          </label>
          <select
            className="select"
            value={value.countryCode}
            disabled={loadingCountries && countryOptions.length === 0}
            onChange={(e) => handleCountryChange(e.target.value)}
          >
            <option value="">
              {loadingCountries ? 'Loading countries...' : '-- Select Country --'}
            </option>
            {countryOptions.map((c) => (
              <option key={c.code} value={c.code}>
                {c.name}
              </option>
            ))}
          </select>
          {errText('address.country') && (
            <span style={{ fontSize: 11.2, color: 'var(--kaizen-red)' }}>
              {errText('address.country')}
            </span>
          )}
        </div>

        {isPh ? (
          <div className="field" style={{ marginBottom: 10 }}>
            <label>
              Region <span className="field-req">*</span>
            </label>
            <select
              className="select"
              value={value.regionCode}
              disabled={loadingRegions || regionOptions.length === 0}
              onChange={(e) => handleRegionChange(e.target.value)}
            >
              <option value="">
                {loadingRegions ? 'Loading Philippine regions...' : '-- Select Region --'}
              </option>
              {regionOptions.map((r) => (
                <option key={r.code} value={r.code}>
                  {r.name}
                </option>
              ))}
            </select>
            {errText('address.region') && (
              <span style={{ fontSize: 11.2, color: 'var(--kaizen-red)' }}>
                {errText('address.region')}
              </span>
            )}
          </div>
        ) : (
          <div className="field" style={{ marginBottom: 10 }}>
            <label>
              State / Province <span className="field-req">*</span>
            </label>
            <select
              className="select"
              value={value.provinceCode}
              disabled={!value.country || loadingProvinces || provinceOptions.length === 0}
              onChange={(e) => handleProvinceChange(e.target.value)}
            >
              <option value="">
                {!value.country
                  ? 'Select Country first'
                  : loadingProvinces
                    ? 'Loading states/provinces...'
                    : '-- Select State / Province --'}
              </option>
              {provinceOptions.map((p) => (
                <option key={p.code} value={p.code}>
                  {p.name}
                </option>
              ))}
            </select>
            {errText('address.province') && (
              <span style={{ fontSize: 11.2, color: 'var(--kaizen-red)' }}>
                {errText('address.province')}
              </span>
            )}
          </div>
        )}
      </div>

      {/* Row 2 & Row 3: Philippines (Province -> City/Municipality -> Barangay -> Auto ZIP) OR Global (City -> Auto ZIP) */}
      {isPh ? (
        <>
          <div className="form-row">
            <div className="field" style={{ marginBottom: 10 }}>
              <label>
                Province <span className="field-req">*</span>
              </label>
              <select
                className="select"
                value={value.provinceCode}
                disabled={!value.regionCode || loadingProvinces || provinceOptions.length === 0}
                onChange={(e) => handleProvinceChange(e.target.value)}
              >
                <option value="">
                  {!value.regionCode
                    ? 'Select Region first'
                    : loadingProvinces
                      ? 'Loading provinces...'
                      : '-- Select Province --'}
                </option>
                {provinceOptions.map((p) => (
                  <option key={p.code} value={p.code}>
                    {p.name}
                  </option>
                ))}
              </select>
              {errText('address.province') && (
                <span style={{ fontSize: 11.2, color: 'var(--kaizen-red)' }}>
                  {errText('address.province')}
                </span>
              )}
            </div>

            <div className="field" style={{ marginBottom: 10 }}>
              <label>
                City / Municipality <span className="field-req">*</span>
              </label>
              <select
                className="select"
                value={value.cityCode}
                disabled={!value.provinceCode || loadingCities || cityOptions.length === 0}
                onChange={(e) => handleCityChange(e.target.value)}
              >
                <option value="">
                  {!value.provinceCode
                    ? 'Select Province first'
                    : loadingCities
                      ? 'Loading cities & municipalities...'
                      : '-- Select City / Municipality --'}
                </option>
                {cityOptions.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.name}
                  </option>
                ))}
              </select>
              {errText('address.city') && (
                <span style={{ fontSize: 11.2, color: 'var(--kaizen-red)' }}>
                  {errText('address.city')}
                </span>
              )}
            </div>
          </div>

          <div className="form-row">
            <div className="field" style={{ marginBottom: 10 }}>
              <label>
                Barangay <span className="field-req">*</span>
              </label>
              <select
                className="select"
                value={value.barangayCode}
                disabled={!value.cityCode || loadingBarangays || barangayOptions.length === 0}
                onChange={(e) => handleBarangayChange(e.target.value)}
              >
                <option value="">
                  {!value.cityCode
                    ? 'Select City / Municipality first'
                    : loadingBarangays
                      ? 'Loading barangays...'
                      : '-- Select Barangay --'}
                </option>
                {barangayOptions.map((b) => (
                  <option key={b.code} value={b.code}>
                    {b.name}
                  </option>
                ))}
              </select>
              {errText('address.barangay') && (
                <span style={{ fontSize: 11.2, color: 'var(--kaizen-red)' }}>
                  {errText('address.barangay')}
                </span>
              )}
            </div>

            {renderPostalField()}
          </div>
        </>
      ) : (
        <div className="form-row">
          <div className="field" style={{ marginBottom: 10 }}>
            <label>
              City <span className="field-req">*</span>
            </label>
            <select
              className="select"
              value={value.cityCode}
              disabled={!value.province || loadingCities || cityOptions.length === 0}
              onChange={(e) => handleCityChange(e.target.value)}
            >
              <option value="">
                {!value.province
                  ? 'Select State / Province first'
                  : loadingCities
                    ? 'Loading cities...'
                    : '-- Select City --'}
              </option>
              {cityOptions.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.name}
                </option>
              ))}
            </select>
            {errText('address.city') && (
              <span style={{ fontSize: 11.2, color: 'var(--kaizen-red)' }}>
                {errText('address.city')}
              </span>
            )}
          </div>

          {renderPostalField()}
        </div>
      )}

      {formattedPreview && (
        <div
          style={{
            fontSize: 11.8,
            color: 'var(--ink-secondary)',
            padding: '7px 10px',
            borderRadius: 6,
            background: 'var(--bg-surface-subtle)',
            border: '1px solid var(--border-subtle)',
            marginBottom: 12,
          }}
        >
          <strong>Auto-Formatted Address:</strong> {formattedPreview}
        </div>
      )}
    </div>
  );
};
