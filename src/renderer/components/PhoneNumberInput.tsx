/*
 * Copyright © 2026 Ghostbyte. All rights reserved.
 */

import React, { useMemo } from 'react';
import {
  COUNTRY_CALLING_CODES,
  DEFAULT_CALLING_COUNTRY_CODE,
  DEFAULT_CALLING_DIAL_CODE,
  findCallingCodeByIso,
} from '@shared/callingCodes';
import { formatContactNumber } from '@shared/profile';

interface PhoneNumberInputProps {
  countryCode: string;
  dialCode: string;
  localNumber: string;
  onChange: (next: {
    contactCountryCode: string;
    contactDialCode: string;
    contactLocalNumber: string;
    contactNumber: string;
  }) => void;
  error?: string | null;
  marginBottom?: number;
}

function getMobilePlaceholder(dialCode: string): string {
  if (dialCode === '+63') return '917 123 4567';
  if (dialCode === '+971') return '50 123 4567';
  if (dialCode === '+1') return '555 234 5678';
  if (dialCode === '+44') return '7700 900123';
  if (dialCode === '+65') return '9123 4567';
  if (dialCode === '+81') return '90 1234 5678';
  if (dialCode === '+966') return '50 123 4567';
  return 'Mobile number';
}

export const PhoneNumberInput: React.FC<PhoneNumberInputProps> = ({
  countryCode,
  dialCode,
  localNumber,
  onChange,
  error,
  marginBottom = 10,
}) => {
  const effectiveCountryCode = countryCode || DEFAULT_CALLING_COUNTRY_CODE;
  const effectiveDialCode =
    dialCode || findCallingCodeByIso(effectiveCountryCode)?.dialCode || DEFAULT_CALLING_DIAL_CODE;

  const formattedPreview = useMemo(
    () => formatContactNumber(effectiveDialCode, localNumber),
    [effectiveDialCode, localNumber],
  );

  const handleCountryCodeChange = (iso: string) => {
    const picked = findCallingCodeByIso(iso);
    const nextIso = picked?.code ?? DEFAULT_CALLING_COUNTRY_CODE;
    const nextDial = picked?.dialCode ?? DEFAULT_CALLING_DIAL_CODE;
    onChange({
      contactCountryCode: nextIso,
      contactDialCode: nextDial,
      contactLocalNumber: localNumber,
      contactNumber: formatContactNumber(nextDial, localNumber),
    });
  };

  const handleLocalNumberChange = (nextLocal: string) => {
    onChange({
      contactCountryCode: effectiveCountryCode,
      contactDialCode: effectiveDialCode,
      contactLocalNumber: nextLocal,
      contactNumber: formatContactNumber(effectiveDialCode, nextLocal),
    });
  };

  return (
    <div className="field" style={{ marginBottom }}>
      <label style={{ justifyContent: 'space-between' }}>
        <span>
          Mobile / Contact Number <span className="field-req">*</span>
        </span>
        {formattedPreview && (
          <span className="mono muted" style={{ fontSize: 10.8, fontWeight: 500 }}>
            {formattedPreview}
          </span>
        )}
      </label>
      <div style={{ display: 'flex', gap: 6, alignItems: 'stretch' }}>
        <select
          className="select"
          style={{ width: 168, flexShrink: 0, fontSize: 12.5 }}
          value={effectiveCountryCode}
          onChange={(e) => handleCountryCodeChange(e.target.value)}
          aria-label="Country Calling Code"
          title="Country calling code (independent of address country; defaults to Philippines +63)"
        >
          {COUNTRY_CALLING_CODES.map((opt) => (
            <option key={opt.code} value={opt.code}>
              {opt.dialCode} · {opt.name} ({opt.code})
            </option>
          ))}
        </select>
        <input
          className="input"
          style={{ flex: 1, minWidth: 0 }}
          type="tel"
          value={localNumber}
          onChange={(e) => handleLocalNumberChange(e.target.value)}
          placeholder={getMobilePlaceholder(effectiveDialCode)}
          aria-label="Mobile number"
        />
      </div>
      {error && <span style={{ fontSize: 11.2, color: 'var(--kaizen-red)' }}>{error}</span>}
    </div>
  );
};
