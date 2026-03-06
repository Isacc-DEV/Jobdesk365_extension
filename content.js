// Content script for FlyBid extension autofill

const TOKEN_KEY = 'authToken';
const API_BASE_KEY = 'apiBaseUrl';
const DEBUG_ALERT_LABEL_MATCH = false;
const AUTOFILL_FIELDS = Array.isArray(globalThis.AUTOFILL_DATA?.data?.fields)
  ? globalThis.AUTOFILL_DATA.data.fields
  : [];
let matchedLabelAlertKeys = new Set();

// Get API base URL from storage
async function getApiBase() {
  const result = await chrome.storage.local.get([API_BASE_KEY]);
  return result[API_BASE_KEY] || 'http://localhost:4000';
}

// Listen for autofill messages
chrome.runtime.onMessage.addListener(async (message, sender, sendResponse) => {
  if (message.type === 'AUTOFILL') {
    try {
      // Check if extension context is still valid
      if (!chrome.runtime?.id) {
        console.error('Extension context invalidated');
        return false;
      }

      let profile = message.profile;
      
      // If only profileId is provided, fetch profile from backend
      if (!profile && message.profileId) {
        profile = await fetchProfile(message.profileId);
      }
      
      if (profile) {
        await performAutofill(profile);
        sendResponse({ success: true });
      } else {
        sendResponse({ success: false, error: 'No profile found' });
      }
    } catch (error) {
      console.error('Autofill error:', error);
      // Only send response if context is still valid
      try {
        if (chrome.runtime?.id) {
          sendResponse({ success: false, error: error.message });
        }
      } catch (e) {
        // Context invalidated, ignore
      }
    }
    return true; // Keep channel open for async response
  }
  return false;
});

// Fetch profile from backend
async function fetchProfile(profileId) {
  try {
    // Check if extension context is still valid
    if (!chrome.runtime?.id) {
      throw new Error('Extension context invalidated');
    }

    const result = await chrome.storage.local.get([TOKEN_KEY]);
    const token = result[TOKEN_KEY];
    
    if (!token) {
      throw new Error('Not authenticated');
    }

    const apiBase = await getApiBase();
    const response = await chrome.runtime.sendMessage({
      type: 'API_FETCH',
      endpoint: '/extension/profiles',
      method: 'GET',
      apiBase,
      token
    });

    if (!response) {
      throw new Error('No response from extension background worker');
    }

    if (!response.ok) {
      const detail = response?.error
        || (typeof response?.data === 'string' ? response.data : '')
        || `status ${response.status}`;
      throw new Error(`Failed to fetch profile: ${detail}`);
    }

    const profiles = Array.isArray(response.data)
      ? response.data
      : Array.isArray(response.data?.items)
      ? response.data.items
      : [];

    // Find the profile by ID
    return profiles.find(p => p.id === profileId) || null;
  } catch (error) {
    console.error('Failed to fetch profile:', error);
    return null;
  }
}

// Perform autofill
async function performAutofill(profile) {
  const baseInfo = profile.base_info || {};
  const personalInfo = mergeProfileBlocks(
    baseInfo,
    baseInfo.personal_info || {},
    profile.personal_info || {}
  );
  const additionalInfo = mergeProfileBlocks(
    baseInfo,
    baseInfo.additional_info || {},
    profile.additional_info || {}
  );
  const resume = profile.resume || profile.base_resume || {};
  matchedLabelAlertKeys = new Set();
  
  await waitForAutofillTargets();

  const fieldValues = buildFieldValues(profile, personalInfo, additionalInfo, baseInfo, resume);
  let filledCount = 0;

  // Some SPA forms hydrate late; retry once if first pass fills nothing.
  for (let attempt = 0; attempt < 2; attempt += 1) {
    filledCount += fillFields(fieldValues);
    filledCount += fillTextareas(additionalInfo.cover_letter || additionalInfo.coverLetter || '');
    if (filledCount > 0) break;
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  
  // Trigger final sweep for controlled frameworks (React/Vue/etc.).
  triggerChangeEvents();
}

function mergeProfileBlocks(...blocks) {
  const merged = {};
  blocks.forEach((block) => {
    if (!block || typeof block !== 'object' || Array.isArray(block)) return;
    Object.assign(merged, block);
  });
  return merged;
}

function isPotentiallyVisible(element) {
  if (!element || typeof element !== 'object') return false;
  if (element.disabled) return false;
  if (element.tagName === 'INPUT' && element.type === 'hidden') return false;
  if (element.getAttribute('aria-hidden') === 'true') return false;
  return element.getClientRects().length > 0;
}

async function waitForAutofillTargets(maxAttempts = 20, intervalMs = 150) {
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const candidates = document.querySelectorAll('input, textarea, select');
    const visibleCandidates = Array.from(candidates).filter(isPotentiallyVisible);
    if (visibleCandidates.length >= 2) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
}

function buildFieldValues(profile, personalInfo, additionalInfo, baseInfo, resume) {
  const fullNameValue = getFullName(profile, personalInfo, baseInfo, resume);

  let firstNameValue = pickValue(personalInfo, [
    'first_name',
    'firstName',
    'given_name',
    'givenName'
  ]) || pickValue(baseInfo, [
    'first_name',
    'firstName',
    'given_name',
    'givenName'
  ]);
  let secondNameValue = pickValue(personalInfo, [
    'second_name',
    'secondName',
    'last_name',
    'lastName',
    'family_name',
    'familyName',
    'surname'
  ]) || pickValue(baseInfo, [
    'second_name',
    'secondName',
    'last_name',
    'lastName',
    'family_name',
    'familyName',
    'surname'
  ]);

  // If only full name exists, derive first/last for split-name forms.
  if (fullNameValue && (!firstNameValue || !secondNameValue)) {
    const parts = String(fullNameValue)
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    if (!firstNameValue && parts.length > 0) {
      firstNameValue = parts[0];
    }
    if (!secondNameValue && parts.length > 1) {
      secondNameValue = parts.slice(1).join(' ');
    }
  }

  return {
    'First Name': firstNameValue,
    'Last Name': secondNameValue,
    'Full Name': fullNameValue,
    'Email': getEmail(personalInfo, additionalInfo, baseInfo, resume),
    'Phone': getPhone(personalInfo),
    'Country': pickValue(personalInfo, ['country', 'country_name', 'countryName']),
    'Address 1': pickValue(personalInfo, ['address', 'street_address', 'streetAddress', 'address1', 'address_line_1', 'addressLine1']),
    'City': pickValue(personalInfo, ['city']),
    'State / Region': pickValue(personalInfo, ['state', 'province', 'region']),
    'Post Code': pickValue(personalInfo, ['zip', 'postal_code', 'postalCode', 'postcode']),
    'Current Location': getCurrentLocation(personalInfo, additionalInfo),
    'Current Company': getCurrentCompany(profile, resume),
    'Current Title': getCurrentTitle(profile, resume),
    'LinkedIn URL': pickValue(additionalInfo, ['linkedin', 'linkedInURL', 'linkedInUrl', 'linkedinUrl', 'linkedin_url']) || pickValue(personalInfo, ['linkedin', 'linkedInURL', 'linkedInUrl', 'linkedinUrl', 'linkedin_url']),
    'GitHub URL': pickValue(additionalInfo, ['github', 'githubURL', 'githubUrl', 'github_url']) || pickValue(personalInfo, ['github', 'githubURL', 'githubUrl', 'github_url']),
    'Portfolio / Website': pickValue(additionalInfo, ['website', 'portfolio', 'websiteUrl', 'website_url']) || pickValue(personalInfo, ['website', 'portfolio', 'websiteUrl', 'website_url']),
    'Password': pickValue(additionalInfo, ['password'])
  };
}

// Fill fields with matchers and label text from autofill dataset.
function fillFields(fieldValues) {
  let filled = 0;
  AUTOFILL_FIELDS.forEach((field) => {
    const value = toTextValue(fieldValues[field.name]);
    if (!value) return;

    filled += fillBySelectors(field.matchers, value);
    filled += fillByLabelText(field.name, field.labels, value);
  });
  return filled;
}

function fillBySelectors(selectors, value) {
  const uniqueSelectors = Array.from(new Set(Array.isArray(selectors) ? selectors : []));
  let filled = 0;
  uniqueSelectors.forEach((selector) => {
    try {
      const elements = document.querySelectorAll(selector);
      elements.forEach((element) => {
        if (fillElement(element, value)) {
          filled += 1;
        }
      });
    } catch (error) {
      console.warn('Invalid selector in autofill config:', selector, error);
    }
  });
  return filled;
}

function fillByLabelText(fieldName, labels, value) {
  const targetLabels = Array.isArray(labels)
    ? Array.from(
        new Set(
          labels
            .flatMap((label) => buildLabelVariants(label))
            .filter(Boolean)
        )
      )
    : [];

  if (!targetLabels.length) return 0;

  const labelElements = document.querySelectorAll('label');
  let filled = 0;
  labelElements.forEach((label) => {
    const domLabelVariants = buildLabelVariants(label.textContent || '');
    if (!domLabelVariants.length) return;

    const matched = domLabelVariants.some((domVariant) =>
      targetLabels.some((targetVariant) => isLabelMatch(domVariant, targetVariant))
    );
    if (!matched) return;

    const targets = getLabelTargets(label);
    if (targets.length > 0) {
      alertLabelMatchOnce(fieldName, label.textContent || '', targets.length);
    }

    targets.forEach((element) => {
      if (fillElement(element, value)) {
        filled += 1;
      }
    });
  });

  return filled;
}

function alertLabelMatchOnce(fieldName, labelText, targetCount) {
  if (!DEBUG_ALERT_LABEL_MATCH) return;
  const normalizedField = String(fieldName || '').trim();
  const normalizedLabel = String(labelText || '').replace(/\s+/g, ' ').trim();
  if (!normalizedField || !normalizedLabel) return;

  const key = `${normalizedField}::${normalizedLabel}`;
  if (matchedLabelAlertKeys.has(key)) return;
  matchedLabelAlertKeys.add(key);

  try {
    alert(
      `[FlyBid] Label matched\nField: ${normalizedField}\nLabel: ${normalizedLabel}\nTargets: ${targetCount}`
    );
  } catch (error) {
    console.warn('Failed to show label debug alert:', error);
  }
}

function getLabelTargets(label) {
  const elements = new Set();

  if (label.htmlFor) {
    const input = document.getElementById(label.htmlFor);
    if (input) {
      elements.add(input);
    }
  }

  label.querySelectorAll('input, textarea, select').forEach((input) => {
    elements.add(input);
  });

  // Conservative fallback: only pick a direct adjacent/single local field.
  if (elements.size === 0) {
    const nextSibling = label.nextElementSibling;
    if (nextSibling && nextSibling.matches('input, textarea, select')) {
      elements.add(nextSibling);
    }
  }

  if (elements.size === 0 && label.parentElement) {
    const localInputs = label.parentElement.querySelectorAll('input, textarea, select');
    if (localInputs.length === 1) {
      elements.add(localInputs[0]);
    }
  }

  return Array.from(elements);
}

function fillElement(element, value) {
  if (!element || element.disabled || element.readOnly || !isPotentiallyVisible(element)) {
    return false;
  }

  if (element.type === 'checkbox' || element.type === 'radio') {
    return false;
  }

  if (element.tagName === 'SELECT') {
    return setSelectValue(element, value);
  }

  if (typeof element.value === 'string' && element.value.trim() !== '') {
    return false;
  }

  setElementValue(element, value);
  dispatchFieldEvents(element, value);
  return true;
}

function setSelectValue(select, value) {
  const target = normalizeText(value);
  if (!target) return false;

  const options = Array.from(select.options || []);
  const matchedOption = options.find((option) => {
    const optionValue = normalizeText(option.value);
    const optionText = normalizeText(option.text);
    return (
      optionValue === target ||
      optionText === target ||
      optionText.includes(target) ||
      target.includes(optionText)
    );
  });

  if (!matchedOption) return false;
  if (select.value === matchedOption.value) return false;

  setElementValue(select, matchedOption.value);
  dispatchFieldEvents(select, matchedOption.value);
  return true;
}

function setElementValue(element, value) {
  const stringValue = String(value);
  const prototype = Object.getPrototypeOf(element);
  const descriptor = prototype ? Object.getOwnPropertyDescriptor(prototype, 'value') : null;
  const setter = descriptor && typeof descriptor.set === 'function' ? descriptor.set : null;

  if (setter) {
    setter.call(element, stringValue);
    return;
  }

  element.value = stringValue;
}

function dispatchFieldEvents(element, value = '') {
  const text = String(value || '');
  try {
    element.dispatchEvent(new InputEvent('input', { bubbles: true, data: text, inputType: 'insertText' }));
  } catch {
    element.dispatchEvent(new Event('input', { bubbles: true }));
  }
  element.dispatchEvent(new Event('change', { bubbles: true }));
  element.dispatchEvent(new Event('blur', { bubbles: true }));
}

// Fill textareas
function fillTextareas(text) {
  if (!text) return 0;
  
  const textareas = document.querySelectorAll('textarea');
  let filled = 0;
  textareas.forEach(textarea => {
    if (!textarea.value && !textarea.disabled && isPotentiallyVisible(textarea)) {
      // Check if it's likely a cover letter or additional info field
      const name = (textarea.name || '').toLowerCase();
      const id = (textarea.id || '').toLowerCase();
      const placeholder = (textarea.placeholder || '').toLowerCase();
      
      if (name.includes('cover') || name.includes('letter') || name.includes('additional') ||
          id.includes('cover') || id.includes('letter') || id.includes('additional') ||
          placeholder.includes('cover') || placeholder.includes('letter')) {
        setElementValue(textarea, text);
        dispatchFieldEvents(textarea, text);
        filled += 1;
      }
    }
  });

  return filled;
}

function getResumeProfileBlock(resume) {
  if (!resume || typeof resume !== 'object') return {};
  const profileBlock = resume.Profile || resume.profile || {};
  return profileBlock && typeof profileBlock === 'object' ? profileBlock : {};
}

function getResumeContactBlock(resume) {
  const profileBlock = getResumeProfileBlock(resume);
  const contactBlock = profileBlock.contact || resume.contact || {};
  return contactBlock && typeof contactBlock === 'object' ? contactBlock : {};
}

// Get full name with fallbacks across extension/base/resume shapes.
function getFullName(profile, personalInfo, baseInfo, resume) {
  const firstName = pickValue(personalInfo, [
    'first_name',
    'firstName',
    'given_name',
    'givenName'
  ]) || pickValue(baseInfo, [
    'first_name',
    'firstName',
    'given_name',
    'givenName'
  ]);
  const secondName = pickValue(personalInfo, [
    'second_name',
    'secondName',
    'last_name',
    'lastName',
    'family_name',
    'familyName',
    'surname'
  ]);

  if (firstName && secondName) {
    return `${firstName} ${secondName}`;
  }

  if (firstName) {
    return firstName;
  }

  return (
    pickValue(personalInfo, ['name', 'full_name', 'fullName']) ||
    pickValue(baseInfo, ['name', 'full_name', 'fullName']) ||
    pickValue(getResumeProfileBlock(resume), ['name', 'full_name', 'fullName']) ||
    pickValue(profile, ['name', 'profile_name']) ||
    ''
  );
}

// Get phone number
function getPhone(personalInfo) {
  if (typeof personalInfo.phone === 'string') {
    return personalInfo.phone;
  }
  if (personalInfo.phone && typeof personalInfo.phone === 'object') {
    const countryCode = personalInfo.phone.countryCode || personalInfo.phone.country_code || '';
    const number = personalInfo.phone.number || personalInfo.phone.phone || personalInfo.phone.value || '';
    return `${countryCode} ${number}`.trim();
  }

  const fallbackCountryCode = personalInfo.phoneCountryCode || personalInfo.phone_country_code || '';
  const fallbackNumber = personalInfo.phoneNumber || personalInfo.phone_number || '';
  if (fallbackCountryCode || fallbackNumber) {
    return `${fallbackCountryCode} ${fallbackNumber}`.trim();
  }

  return '';
}

function getEmail(personalInfo, additionalInfo, baseInfo, resume) {
  return (
    pickValue(personalInfo, ['email', 'email_address', 'emailAddress']) ||
    pickValue(additionalInfo, ['email', 'email_address', 'emailAddress']) ||
    pickValue(baseInfo, ['email', 'email_address', 'emailAddress']) ||
    pickValue(getResumeContactBlock(resume), ['email', 'email_address', 'emailAddress']) ||
    pickValue(resume, ['email', 'email_address', 'emailAddress']) ||
    ''
  );
}

function getCurrentLocation(personalInfo, additionalInfo) {
  const explicitLocation =
    pickValue(additionalInfo, ['current_location', 'currentLocation', 'location']) ||
    pickValue(personalInfo, ['current_location', 'currentLocation', 'location']);

  if (explicitLocation) return explicitLocation;

  const country = pickValue(personalInfo, ['country', 'country_name', 'countryName']);
  if (country) return country;

  const locationParts = [
    pickValue(personalInfo, ['city']),
    pickValue(personalInfo, ['state', 'province', 'region']),
    country
  ].filter(Boolean);

  return locationParts.join(', ');
}

function getCurrentCompany(profile, resume) {
  return (
    pickValue(profile, ['current_company', 'currentCompany']) ||
    pickValue(getLatestExperience(resume), ['company', 'companyTitle', 'employer'])
  );
}

function getCurrentTitle(profile, resume) {
  return (
    pickValue(profile, ['current_title', 'currentTitle']) ||
    pickValue(getLatestExperience(resume), ['role', 'roleTitle', 'title', 'position'])
  );
}

function getLatestExperience(resume) {
  const workExperience = Array.isArray(resume.workExperience)
    ? resume.workExperience
    : Array.isArray(resume.work_experience)
    ? resume.work_experience
    : [];
  return workExperience[0] || {};
}

function pickValue(source, keys) {
  if (!source || typeof source !== 'object') return '';
  for (const key of keys) {
    const rawValue = source[key];
    const value = toTextValue(rawValue);
    if (value) return value;
  }
  return '';
}

function toTextValue(value) {
  if (value === undefined || value === null) return '';
  if (typeof value === 'object') return '';
  const text = String(value).trim();
  return text;
}

function normalizeText(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeLabelText(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[_\/-]+/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function buildLabelVariants(value) {
  const raw = String(value || '').replace(/\u00a0/g, ' ').trim();
  if (!raw) return [];

  const variants = new Set();
  const addVariant = (candidate) => {
    const normalized = normalizeLabelText(candidate);
    if (normalized) {
      variants.add(normalized);
    }
  };

  addVariant(raw);

  const outerStripped = raw
    .replace(/^[\s:;,.!?()[\]{}\-–—]+/, '')
    .replace(/[\s:;,.!?()[\]{}\-–—]+$/, '');
  if (outerStripped && outerStripped !== raw) {
    addVariant(outerStripped);
  }

  const colonPattern = /:\s*([^:]{2,}?)\s*:/g;
  let colonMatch;
  while ((colonMatch = colonPattern.exec(raw)) !== null) {
    addVariant(colonMatch[1]);
  }

  if (raw.endsWith(':')) {
    addVariant(raw.slice(0, -1));
  }
  if (raw.startsWith(':')) {
    addVariant(raw.slice(1));
  }

  const bracketPattern = /^\s*[\(\[\{]\s*([^\)\]\}]+?)\s*[\)\]\}]\s*$/;
  const bracketMatch = raw.match(bracketPattern);
  if (bracketMatch && bracketMatch[1]) {
    addVariant(bracketMatch[1]);
  }

  return Array.from(variants);
}

function getMeaningfulLabelTokens(label) {
  return String(label || '')
    .split(/\s+/)
    .map((token) => token.trim())
    .filter((token) => token.length >= 3);
}

function isLikelyWrapperToken(token) {
  const wrappers = new Set([
    'please',
    'enter',
    'your',
    'required',
    'optional',
    'field',
    'type',
    'here',
    'the',
    'a',
    'an',
    'of',
    'for'
  ]);

  return wrappers.has(String(token || '').trim());
}

function isSafeSingleTokenContainsMatch(domLabel, configuredLabel) {
  const configuredTokens = getMeaningfulLabelTokens(configuredLabel);
  const domTokens = getMeaningfulLabelTokens(domLabel);
  if (configuredTokens.length !== 1 || domTokens.length === 0) return false;

  const target = configuredTokens[0];
  if (!domTokens.includes(target)) return false;

  const nonTargetTokens = domTokens.filter((token) => token !== target);
  if (nonTargetTokens.length === 0) return true;
  return nonTargetTokens.every(isLikelyWrapperToken);
}

function isLabelMatch(domLabelNormalized, configuredLabelNormalized) {
  const domLabel = String(domLabelNormalized || '').trim();
  const configuredLabel = String(configuredLabelNormalized || '').trim();
  if (!domLabel || !configuredLabel) return false;

  // 1) Exact match first.
  if (domLabel === configuredLabel) return true;

  const domLength = domLabel.replace(/\s+/g, '').length;
  const configuredLength = configuredLabel.replace(/\s+/g, '').length;
  const minLength = Math.min(domLength, configuredLength);

  // 2) Safe contains match with short-label guard.
  if (minLength >= 3) {
    const domContainsConfigured = domLabel.includes(configuredLabel);
    if (domContainsConfigured) {
      if (isSafeSingleTokenContainsMatch(domLabel, configuredLabel)) return true;

      const configuredTokens = getMeaningfulLabelTokens(configuredLabel);
      if (configuredTokens.length >= 2) return true;
    }

    const configuredContainsDom = configuredLabel.includes(domLabel);
    if (configuredContainsDom) {
      // Prevent broad "First Name"/"Last Name" labels from matching plain "Name".
      if (isSafeSingleTokenContainsMatch(configuredLabel, domLabel)) return true;
    }
  }

  // 3) Token overlap / containment match.
  const domTokens = getMeaningfulLabelTokens(domLabel);
  const configuredTokens = getMeaningfulLabelTokens(configuredLabel);
  if (!domTokens.length || !configuredTokens.length) return false;

  const configuredUnique = Array.from(new Set(configuredTokens));
  const overlapCount = configuredUnique.reduce(
    (count, token) => count + (domTokens.includes(token) ? 1 : 0),
    0
  );
  const overlapRatio = overlapCount / configuredUnique.length;

  if (overlapRatio >= 0.8 && configuredUnique.length >= 2) return true;
  return configuredUnique.every((token) => domTokens.includes(token));
}

// Trigger change events for React/Vue forms
function triggerChangeEvents() {
  const inputs = document.querySelectorAll('input, textarea, select');
  inputs.forEach(input => {
    if (input.value) {
      // Create and dispatch events
      ['input', 'change', 'blur'].forEach(eventType => {
        const event = new Event(eventType, { bubbles: true, cancelable: true });
        input.dispatchEvent(event);
      });
    }
  });
}
