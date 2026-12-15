/*
 * Copyright © 2026 Ghostbyte. All rights reserved.
 */

import {
  COUNTRY_CALLING_CODES,
  DEFAULT_CALLING_COUNTRY_CODE,
  DEFAULT_CALLING_DIAL_CODE,
  findCallingCodeByDial,
  findCallingCodeByIso,
} from './callingCodes';
import type {
  SaveUserProfileInput,
  UserProfile,
  UserProfileAddress,
} from './types';

export const EMPTY_USER_ADDRESS: UserProfileAddress = {
  countryCode: '',
  country: '',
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
};

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const DIAL_CODE_REGEX = /^\+\d{1,4}$/;
const PHONE_ALLOWED_REGEX = /^[+\d()\-\s.]+$/;
const LOCAL_PHONE_ALLOWED_REGEX = /^[\d()\-\s.]+$/;

function cleanPart(value: string | undefined | null): string {
  return (value ?? '').trim().replace(/\s+/g, ' ');
}

export function normalizeDialCode(value: string | undefined | null): string {
  const digits = (value ?? '').replace(/[^\d]/g, '');
  if (!digits) return '';
  return `+${digits.slice(0, 4)}`;
}

export function getFallbackDialCodeForCountry(countryCode: string | undefined | null): string {
  return findCallingCodeByIso(countryCode)?.dialCode ?? '';
}

export function formatContactNumber(
  dialCode: string | undefined | null,
  localNumber: string | undefined | null,
): string {
  const cleanDial = normalizeDialCode(dialCode);
  let cleanLocal = cleanPart(localNumber);
  if (cleanDial && cleanLocal) {
    // Strip duplicated dial code if pasted into the local number box (e.g. "+63 917..." -> "917...")
    const dialDigits = cleanDial.slice(1);
    const dupRe = new RegExp(`^\\+?${dialDigits}[\\s\\-().]*`);
    if (dupRe.test(cleanLocal)) {
      const stripped = cleanLocal.replace(dupRe, '').trim();
      if (stripped.replace(/\D/g, '').length >= 6) {
        cleanLocal = stripped;
      }
    }
    // Trim single trunk leading '0' for standard mobile formats (e.g., 0917... -> 917..., 050... -> 50...)
    const digitsOnly = cleanLocal.replace(/\D/g, '');
    if (cleanLocal.startsWith('0') && digitsOnly.length >= 9) {
      cleanLocal = cleanLocal.slice(1).trim();
    }
  }
  if (!cleanDial) return cleanLocal;
  if (!cleanLocal) return '';
  return `${cleanDial} ${cleanLocal}`;
}

export function parseContactParts(input: {
  contactCountryCode?: string | null;
  contactDialCode?: string | null;
  contactLocalNumber?: string | null;
  contactNumber?: string | null;
}): {
  contactCountryCode: string;
  contactDialCode: string;
  contactLocalNumber: string;
  contactNumber: string;
} {
  let dialCode = normalizeDialCode(input.contactDialCode);
  let localNumber = cleanPart(input.contactLocalNumber);
  let countryCode = cleanPart(input.contactCountryCode).toUpperCase();
  const rawFull = cleanPart(input.contactNumber);

  // If countryCode is provided without dialCode, look up its calling code cleanly
  if (countryCode && !dialCode) {
    const byIso = findCallingCodeByIso(countryCode);
    if (byIso) dialCode = byIso.dialCode;
  }

  // Backfill from combined contactNumber (e.g., "+63 917 123 4567" or "+971 50 123 4567")
  if ((!dialCode || !localNumber) && rawFull) {
    // Match longest known dial code first so "+971" or "+1242" matches accurately before "+1"
    const sortedCodes = [...COUNTRY_CALLING_CODES].sort(
      (a, b) => b.dialCode.length - a.dialCode.length,
    );
    const matchedCode = sortedCodes.find((c) => rawFull.startsWith(c.dialCode));
    if (matchedCode) {
      if (!dialCode) dialCode = matchedCode.dialCode;
      if (!countryCode) countryCode = matchedCode.code;
      if (!localNumber) {
        localNumber = cleanPart(rawFull.slice(matchedCode.dialCode.length).replace(/^[\s\-]+/, ''));
      }
    } else {
      const generic = rawFull.match(/^(\+\d{1,4})[\s\-]*(.*)$/);
      if (generic) {
        if (!dialCode) dialCode = normalizeDialCode(generic[1]);
        if (!localNumber) localNumber = cleanPart(generic[2]);
      } else if (!localNumber) {
        localNumber = rawFull;
      }
    }
  }

  // Default to Philippines (+63) if no calling code is specified yet
  if (!dialCode && !countryCode) {
    countryCode = DEFAULT_CALLING_COUNTRY_CODE;
    dialCode = DEFAULT_CALLING_DIAL_CODE;
  } else if (!countryCode && dialCode) {
    const hit = findCallingCodeByDial(dialCode);
    if (hit) countryCode = hit.code;
  }

  const formatted =
    dialCode && localNumber ? formatContactNumber(dialCode, localNumber) : rawFull;

  return {
    contactCountryCode: countryCode,
    contactDialCode: dialCode,
    contactLocalNumber: localNumber,
    contactNumber: formatted,
  };
}

export function isPhilippinesAddress(address?: Partial<UserProfileAddress> | null): boolean {
  const code = cleanPart(address?.countryCode).toUpperCase();
  const country = cleanPart(address?.country).toLowerCase();
  return code === 'PH' || country === 'philippines';
}

export function normalizeUserAddress(
  input?: Partial<UserProfileAddress> | null,
): UserProfileAddress {
  const country = cleanPart(input?.country);
  let countryCode = cleanPart(input?.countryCode).toUpperCase();
  if (!countryCode && country.toLowerCase() === 'philippines') {
    countryCode = 'PH';
  }
  return {
    countryCode,
    country,
    regionCode: cleanPart(input?.regionCode),
    region: cleanPart(input?.region),
    provinceCode: cleanPart(input?.provinceCode),
    province: cleanPart(input?.province),
    cityCode: cleanPart(input?.cityCode),
    city: cleanPart(input?.city),
    barangayCode: cleanPart(input?.barangayCode),
    barangay: cleanPart(input?.barangay),
    postalCode: cleanPart(input?.postalCode),
    street: cleanPart(input?.street),
  };
}

export function formatProfileFullName(parts?: {
  firstName?: string | null;
  middleName?: string | null;
  lastName?: string | null;
} | null): string {
  if (!parts) return '';
  return [cleanPart(parts.firstName), cleanPart(parts.middleName), cleanPart(parts.lastName)]
    .filter(Boolean)
    .join(' ');
}

export function formatProfileAddress(address?: Partial<UserProfileAddress> | null): string {
  const norm = normalizeUserAddress(address);
  const postal = norm.postalCode && norm.postalCode !== 'N/A' ? norm.postalCode : '';
  const provinceClean = norm.province;
  const regionClean =
    norm.region && norm.region.toLowerCase() !== provinceClean.toLowerCase() && !provinceClean.includes('(NCR)')
      ? norm.region
      : '';
  const provinceWithPostal = [provinceClean, postal].filter(Boolean).join(' ');
  const parts = [
    norm.street,
    norm.barangay,
    norm.city,
    provinceWithPostal,
    regionClean,
    norm.country,
  ].filter(Boolean);
  return parts.join(', ');
}

export function isValidEmailAddress(email: string): boolean {
  return EMAIL_REGEX.test(cleanPart(email));
}

export function isValidContactNumber(contactNumber: string): boolean {
  const cleaned = cleanPart(contactNumber);
  if (!cleaned || !PHONE_ALLOWED_REGEX.test(cleaned)) return false;
  const digitCount = cleaned.replace(/\D/g, '').length;
  return digitCount >= 7 && digitCount <= 15;
}

export type ProfileFieldErrorKey =
  | 'firstName'
  | 'lastName'
  | 'email'
  | 'contactDialCode'
  | 'contactNumber'
  | 'address.country'
  | 'address.region'
  | 'address.province'
  | 'address.city'
  | 'address.barangay'
  | 'address.postalCode';

export interface ProfileValidationResult {
  valid: boolean;
  errors: Partial<Record<ProfileFieldErrorKey, string>>;
  firstError: string | null;
}

export function validateUserProfileInput(input: SaveUserProfileInput): ProfileValidationResult {
  const errors: Partial<Record<ProfileFieldErrorKey, string>> = {};
  const firstName = cleanPart(input.firstName);
  const lastName = cleanPart(input.lastName);
  const email = cleanPart(input.email);
  const addr = normalizeUserAddress(input.address);
  const isPh = isPhilippinesAddress(addr);
  const contact = parseContactParts({
    contactCountryCode: input.contactCountryCode,
    contactDialCode: input.contactDialCode,
    contactLocalNumber: input.contactLocalNumber,
    contactNumber: input.contactNumber,
  });

  if (!firstName) {
    errors.firstName = 'First name is required.';
  }
  if (!lastName) {
    errors.lastName = 'Last name is required.';
  }
  if (!email) {
    errors.email = 'Email address is required.';
  } else if (!isValidEmailAddress(email)) {
    errors.email = 'Enter a valid email address (e.g., name@example.com).';
  }

  if (!contact.contactDialCode || !DIAL_CODE_REGEX.test(contact.contactDialCode)) {
    errors.contactDialCode = 'Select a country calling code (e.g., +63, +971).';
  }
  if (!contact.contactLocalNumber) {
    errors.contactNumber = 'Mobile / contact number is required.';
  } else if (
    !LOCAL_PHONE_ALLOWED_REGEX.test(contact.contactLocalNumber) ||
    contact.contactLocalNumber.replace(/\D/g, '').length < 6 ||
    !isValidContactNumber(contact.contactNumber)
  ) {
    errors.contactNumber = 'Enter a valid mobile number (7–15 digits including country code).';
  }

  if (!addr.country) {
    errors['address.country'] = 'Select a country.';
  }
  if (isPh && !addr.region) {
    errors['address.region'] = 'Select a Philippine region.';
  }
  if (!addr.province) {
    errors['address.province'] = isPh ? 'Select a province.' : 'Select a state or province.';
  }
  if (!addr.city) {
    errors['address.city'] = isPh ? 'Select a city or municipality.' : 'Select a city.';
  }
  if (isPh && !addr.barangay) {
    errors['address.barangay'] = 'Select a barangay.';
  }
  if (!addr.postalCode) {
    errors['address.postalCode'] = 'Postal / ZIP code is required (auto-filled after selecting city/barangay).';
  }

  const values = Object.values(errors);
  return {
    valid: values.length === 0,
    errors,
    firstError: values[0] ?? null,
  };
}

export function isUserProfileComplete(profile?: Partial<UserProfile> | null): boolean {
  if (!profile || !profile.profileCompleted) return false;
  return validateUserProfileInput({
    firstName: profile.firstName ?? '',
    middleName: profile.middleName ?? '',
    lastName: profile.lastName ?? '',
    email: profile.email ?? '',
    contactCountryCode: profile.contactCountryCode ?? '',
    contactDialCode: profile.contactDialCode ?? '',
    contactLocalNumber: profile.contactLocalNumber ?? '',
    contactNumber: profile.contactNumber ?? '',
    address: profile.address ?? EMPTY_USER_ADDRESS,
  }).valid;
}
