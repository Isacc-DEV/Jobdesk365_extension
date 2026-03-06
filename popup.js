// Configuration
const TOKEN_KEY = 'authToken';
const API_BASE_KEY = 'apiBaseUrl';
const QA_ANSWER_HISTORY_KEY = 'qaAnswerHistoryByProfile';
const QA_ANSWER_HISTORY_LIMIT = 8;

// Get API base URL from storage or use default
async function getApiBase() {
  const result = await chrome.storage.local.get([API_BASE_KEY]);
  return result[API_BASE_KEY] || 'http://localhost:4000';
}

async function setApiBase(url) {
  await chrome.storage.local.set({ [API_BASE_KEY]: url });
}

function normalizeMonthYear(monthRaw, yearRaw) {
  const month = Number(monthRaw);
  if (!Number.isInteger(month) || month < 1 || month > 12) return null;
  if (!/^(\d{2}|\d{4})$/.test(String(yearRaw))) return null;
  const year = String(yearRaw).slice(-2);
  return `${String(month).padStart(2, '0')}/${year}`;
}

function normalizeResumeDate(rawValue, allowPresent = false) {
  if (rawValue === null || rawValue === undefined) return '';
  const value = String(rawValue).trim();
  if (!value) return '';
  if (allowPresent && value.toLowerCase() === 'present') return 'Present';

  let match = value.match(/^(\d{1,2})\/(\d{2})$/);
  if (match) return normalizeMonthYear(match[1], match[2]) || value;

  match = value.match(/^(\d{1,2})\/(\d{4})$/);
  if (match) return normalizeMonthYear(match[1], match[2]) || value;

  match = value.match(/^(\d{4})-(\d{1,2})$/);
  if (match) return normalizeMonthYear(match[2], match[1]) || value;

  match = value.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:T.*)?$/);
  if (match) return normalizeMonthYear(match[2], match[1]) || value;

  match = value.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2})$/);
  if (match) return normalizeMonthYear(match[1], match[3]) || value;

  match = value.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (match) return normalizeMonthYear(match[1], match[3]) || value;

  return value;
}

function formatResumeDateRange(startDate, endDate) {
  const startLabel = normalizeResumeDate(startDate, false);
  const endLabel = normalizeResumeDate(endDate, true);
  return [startLabel, endLabel].filter(Boolean).join(' - ');
}

// DOM Elements
const loginScreen = document.getElementById('login-screen');
const mainScreen = document.getElementById('main-screen');
const emailInput = document.getElementById('email');
const passwordInput = document.getElementById('password');
const loginBtn = document.getElementById('login-btn');
const loginError = document.getElementById('login-error');
const logoutBtn = document.getElementById('logout-btn');
const profileSelect = document.getElementById('profile-select');
const autofillBtn = document.getElementById('autofill-btn');
const checkBtn = document.getElementById('check-btn');
const generateResumeBtn = document.getElementById('generate-resume-btn');
const messageDiv = document.getElementById('message');
const jobDescriptionInput = document.getElementById('job-description-input');
const resumeResultDiv = document.getElementById('resume-result');
const resumeResultContent = document.getElementById('resume-result-content');
const closeResumeResultBtn = document.getElementById('close-resume-result');
const tabProfileBtn = document.getElementById('tab-profile');
const tabBaseResumeBtn = document.getElementById('tab-base-resume');
const tabGenerateBtn = document.getElementById('tab-generate');
const tabContentProfile = document.getElementById('tab-content-profile');
const tabContentBaseResume = document.getElementById('tab-content-base-resume');
const tabContentGenerate = document.getElementById('tab-content-generate');
const profileInfoContent = document.getElementById('profile-info-content');
const resumesContent = document.getElementById('resumes-content');
const questionInput = document.getElementById('question-input');
const getAnswerBtn = document.getElementById('get-answer-btn');
const answerResult = document.getElementById('answer-result');

// State
let currentToken = null;
let currentUser = null;
let profiles = [];
let currentProfileId = null;
let currentProfile = null;
let latestGeneratedResume = null;

// Initialize
async function init() {
  // Check if user is logged in
  const token = await getStoredToken();
  if (token) {
    currentToken = token;
    try {
      await fetchUser();
      if (currentUser) {
        showMainScreen();
        await loadProfiles();
      } else {
        showLoginScreen();
      }
    } catch (error) {
      showLoginScreen();
    }
  } else {
    showLoginScreen();
  }
}

// Storage helpers
async function getStoredToken() {
  const result = await chrome.storage.local.get([TOKEN_KEY]);
  return result[TOKEN_KEY] || null;
}

async function setStoredToken(token) {
  await chrome.storage.local.set({ [TOKEN_KEY]: token });
}

async function removeStoredToken() {
  await chrome.storage.local.remove([TOKEN_KEY]);
}

async function getQaAnswerHistoryMap() {
  const result = await chrome.storage.local.get([QA_ANSWER_HISTORY_KEY]);
  const map = result[QA_ANSWER_HISTORY_KEY];
  if (!map || typeof map !== 'object' || Array.isArray(map)) {
    return {};
  }
  return map;
}

function normalizeAnswerHistoryList(value) {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => String(item || '').trim())
    .filter(Boolean)
    .slice(-QA_ANSWER_HISTORY_LIMIT);
}

async function getQaAnswerHistory(profileId) {
  if (!profileId) return [];
  const historyMap = await getQaAnswerHistoryMap();
  return normalizeAnswerHistoryList(historyMap[profileId]);
}

async function appendQaAnswerHistory(profileId, answer) {
  if (!profileId) return;
  const normalizedAnswer = String(answer || '').trim();
  if (!normalizedAnswer) return;

  const historyMap = await getQaAnswerHistoryMap();
  const existing = normalizeAnswerHistoryList(historyMap[profileId]);
  const next = [...existing, normalizedAnswer].slice(-QA_ANSWER_HISTORY_LIMIT);
  historyMap[profileId] = next;

  await chrome.storage.local.set({ [QA_ANSWER_HISTORY_KEY]: historyMap });
}

// Screen management
function showLoginScreen() {
  loginScreen.classList.remove('hidden');
  mainScreen.classList.add('hidden');
}

function showMainScreen() {
  loginScreen.classList.add('hidden');
  mainScreen.classList.remove('hidden');
}

// API helpers
async function apiFetch(endpoint, options = {}) {
  const apiBase = await getApiBase();
  const url = `${apiBase}${endpoint}`;
  const headers = {
    'Content-Type': 'application/json',
    ...(currentToken ? { Authorization: `Bearer ${currentToken}` } : {}),
    ...(options.headers || {})
  };

  try {
    const response = await fetch(url, {
      ...options,
      headers
    });

    if (response.status === 401) {
      await removeStoredToken();
      currentToken = null;
      showLoginScreen();
      throw new Error('Unauthorized');
    }

    if (!response.ok) {
      const text = await response.text();
      let errorMessage = text || `Request failed (${response.status})`;
      try {
        const json = JSON.parse(text);
        errorMessage = json.error || json.message || errorMessage;
      } catch {
        // Not JSON, use text as is
      }
      throw new Error(errorMessage);
    }

    if (response.status === 204) {
      return null;
    }

    return await response.json();
  } catch (error) {
    console.error('API error:', error);
    // Provide more helpful error messages
    if (error.message === 'Failed to fetch' || error.name === 'TypeError') {
      throw new Error(`Cannot connect to backend at ${apiBase}. Make sure the server is running.`);
    }
    throw error;
  }
}

// Login
async function handleLogin() {
  const email = emailInput.value.trim();
  const password = passwordInput.value;

  if (!email || !password) {
    showMessage('Email and password are required.', 'error');
    return;
  }

  loginBtn.disabled = true;
  loginError.textContent = '';

  try {
    const data = await apiFetch('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password })
    });

    if (data.token) {
      currentToken = data.token;
      await setStoredToken(data.token);
      await fetchUser();
      showMainScreen();
      await loadProfiles();
      emailInput.value = '';
      passwordInput.value = '';
      loginError.textContent = '';
    } else {
      loginError.textContent = 'Invalid response from server.';
    }
  } catch (error) {
    const errorMsg = error.message || 'Unable to sign in.';
    loginError.textContent = errorMsg;
    console.error('Login error:', error);
  } finally {
    loginBtn.disabled = false;
  }
}

// Fetch user
async function fetchUser() {
  try {
    const data = await apiFetch('/auth/me');
    currentUser = data.user || data;
  } catch (error) {
    console.error('Failed to fetch user:', error);
    currentUser = null;
  }
}

// Load profiles
async function loadProfiles() {
  try {
    profiles = await apiFetch('/extension/profiles');
    updateProfileSelect();
  } catch (error) {
    showMessage('Failed to load profiles: ' + error.message, 'error');
    profileSelect.innerHTML = '<option value="">Error loading profiles</option>';
  }
}

function updateProfileSelect() {
  profileSelect.innerHTML = '';
  
  if (profiles.length === 0) {
    profileSelect.innerHTML = '<option value="">No profiles available</option>';
    currentProfileId = null;
    currentProfile = null;
    updateButtons();
    clearProfileInfo();
    clearResumes();
    resetGenerateState();
    return;
  }

  profiles.forEach(profile => {
    const option = document.createElement('option');
    option.value = profile.id;
    option.textContent = profile.profile_name || profile.name || 'Unnamed Profile';
    profileSelect.appendChild(option);
  });

  // Restore selected profile, or default to first profile.
  chrome.storage.local.get(['currentProfileId'], async (result) => {
    const storedId = result.currentProfileId;
    const hasStored = storedId && profiles.some((profile) => profile.id === storedId);
    const nextProfileId = hasStored ? storedId : profiles[0]?.id;

    if (!nextProfileId) {
      currentProfileId = null;
      updateButtons();
      clearProfileInfo();
      clearResumes();
      resetGenerateState();
      return;
    }

    profileSelect.value = nextProfileId;
    if (currentProfileId !== nextProfileId) {
      currentProfileId = nextProfileId;
      updateButtons();
      await handleProfileChange();
    } else {
      await loadProfileData();
      displayProfileInfo();
      displayResumes();
    }
  });
}

// Profile selection
async function handleProfileChange() {
  currentProfileId = profileSelect.value;
  chrome.storage.local.set({ currentProfileId });
  resetGenerateState();
  updateButtons();
  
  if (currentProfileId) {
    currentProfile = profiles.find(p => p.id === currentProfileId);
    if (currentProfile) {
      await loadProfileData();
      displayProfileInfo();
      displayResumes();
    }
  } else {
    currentProfile = null;
    clearProfileInfo();
    clearResumes();
  }
}

// Load full profile data
async function loadProfileData() {
  if (!currentProfileId) return;
  
  try {
    // Try to fetch full profile data, but fall back to list data if it fails
    try {
      const profile = await apiFetch(`/extension/profiles/${currentProfileId}`);
      currentProfile = profile;
    } catch (error) {
      // If single profile fetch fails (e.g., due to role restrictions), use data from list
      currentProfile = profiles.find(p => p.id === currentProfileId);
    }
  } catch (error) {
    console.error('Failed to load profile data:', error);
    // Fall back to list data
    currentProfile = profiles.find(p => p.id === currentProfileId);
  }
}

// Display profile info
function displayProfileInfo() {
  if (!currentProfile) {
    profileInfoContent.innerHTML = '<div class="empty-state">Select a profile to view information</div>';
    return;
  }

  const baseInfo = currentProfile.base_info || {};
  const personalInfo = currentProfile.personal_info || baseInfo.personal_info || {};
  const additionalInfo = currentProfile.additional_info || baseInfo.additional_info || {};
  const baseResume = currentProfile.resume || currentProfile.base_resume || {};
  const phoneObj = typeof personalInfo.phone === 'object' && personalInfo.phone ? personalInfo.phone : {};
  const phoneValue = typeof personalInfo.phone === 'string'
    ? personalInfo.phone
    : `${pickValue(phoneObj, ['countryCode', 'country_code'])} ${pickValue(phoneObj, ['number', 'phone', 'value'])}`.trim();

  let html = '';

  // Personal Information
  html += '<div class="info-section">';
  html += '<div class="info-section-title">Personal Information</div>';
  
  const personalFields = [
    { label: 'Prefix', value: pickValue(personalInfo, ['prefix', 'name_prefix']) },
    { label: 'First Name', value: pickValue(personalInfo, ['firstName', 'first_name']) },
    { label: 'Middle Name', value: pickValue(personalInfo, ['middleName', 'middle_name']) },
    { label: 'Last Name', value: pickValue(personalInfo, ['lastName', 'last_name', 'familyName', 'family_name']) },
    { label: 'Email', value: pickValue(personalInfo, ['email', 'email_address']) || pickValue(baseInfo, ['email', 'email_address']) },
    { label: 'Phone', value: phoneValue },
    { label: 'Address', value: pickValue(personalInfo, ['address', 'street_address', 'streetAddress']) },
    { label: 'City', value: pickValue(personalInfo, ['city']) },
    { label: 'State', value: pickValue(personalInfo, ['state', 'province']) },
    { label: 'Postal Code', value: pickValue(personalInfo, ['postalCode', 'postal_code']) },
    { label: 'Country', value: pickValue(personalInfo, ['country']) },
    { label: 'Nationality', value: pickValue(personalInfo, ['nationality']) },
    { label: 'Gender', value: pickValue(personalInfo, ['gender']) }
  ];

  personalFields.forEach(field => {
    if (field.value) {
      html += createInfoField(field.label, field.value);
    }
  });

  html += '</div>';

  // Social Links
  html += '<div class="info-section">';
  html += '<div class="info-section-title">Social Links</div>';
  
  const socialFields = [
    { label: 'LinkedIn', value: pickValue(personalInfo, ['linkedInURL', 'linkedinUrl', 'linkedin_url', 'linkedin']) },
    { label: 'Twitter', value: pickValue(personalInfo, ['twitterURL', 'twitterUrl', 'twitter_url', 'twitter']) },
    { label: 'Facebook', value: pickValue(personalInfo, ['facebookURL', 'facebookUrl', 'facebook_url', 'facebook']) },
    { label: 'GitHub', value: pickValue(personalInfo, ['githubURL', 'githubUrl', 'github_url', 'github']) },
    { label: 'Website', value: pickValue(personalInfo, ['website', 'websiteUrl', 'website_url']) }
  ];

  socialFields.forEach(field => {
    if (field.value) {
      html += createInfoField(field.label, field.value);
    }
  });

  html += '</div>';

  // Additional Information
  html += '<div class="info-section">';
  html += '<div class="info-section-title">Additional Information</div>';
  
  const additionalFields = [
    { label: 'Current Salary', value: pickValue(additionalInfo, ['currentSalary', 'current_salary']) },
    { label: 'Expected Salary', value: pickValue(additionalInfo, ['expectedSalary', 'expected_salary', 'desiredSalary', 'desired_salary']) },
    { label: 'Notice Period', value: pickValue(additionalInfo, ['noticePeriod', 'notice_period']) },
    { label: 'Available Date', value: pickValue(additionalInfo, ['earliestAvailableDate', 'earliest_available_date']) },
    { label: 'Cover Letter', value: pickValue(additionalInfo, ['coverLetter', 'cover_letter']), multiline: true },
    { label: 'Gender Identity', value: pickValue(additionalInfo, ['genderIdentity', 'gender_identity']) },
    { label: 'Race/Ethnicity', value: pickValue(additionalInfo, ['raceEthnicity', 'race_ethnicity']) },
    { label: 'Sexual Orientation', value: pickValue(additionalInfo, ['sexualOrientation', 'sexual_orientation']) },
    { label: 'Disability Status', value: pickValue(additionalInfo, ['disabilityStatus', 'disability_status']) },
    { label: 'Veteran Status', value: pickValue(additionalInfo, ['veteranStatus', 'veteran_status']) }
  ];

  additionalFields.forEach(field => {
    if (field.value) {
      html += createInfoField(field.label, field.value, field.multiline);
    }
  });

  html += '</div>';

  // Resume Snapshot
  if (baseResume.workExperience || baseResume.work_experience || baseResume.education) {
    html += '<div class="info-section">';
    html += '<div class="info-section-title">Resume Snapshot</div>';
    
    const workExp = baseResume.workExperience || baseResume.work_experience || [];
    if (workExp.length > 0) {
      html += '<div style="margin-bottom: 12px;">';
      html += '<div style="font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.05em; color: #6b7280; margin-bottom: 8px;">Experience</div>';
      workExp.forEach((exp, idx) => {
        html += '<div style="border: 1px solid #e5e7eb; border-radius: 6px; background: #ffffff; padding: 10px; margin-bottom: 8px;">';
        html += `<div style="font-size: 10px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.05em; color: #9ca3af; margin-bottom: 8px;">Entry ${idx + 1}</div>`;
        if (exp.company || exp.companyTitle) {
          html += createInfoField('Company', exp.company || exp.companyTitle);
        }
        if (exp.location) {
          html += createInfoField('Location', exp.location);
        }
        if (exp.startDate || exp.endDate) {
          const dates = formatResumeDateRange(exp.startDate, exp.endDate);
          html += createInfoField('Dates', dates);
        }
        html += '</div>';
      });
      html += '</div>';
    }

    const education = baseResume.education || [];
    if (education.length > 0) {
      html += '<div>';
      html += '<div style="font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.05em; color: #6b7280; margin-bottom: 8px;">Education</div>';
      education.forEach((edu, idx) => {
        html += '<div style="border: 1px solid #e5e7eb; border-radius: 6px; background: #ffffff; padding: 10px; margin-bottom: 8px;">';
        html += `<div style="font-size: 10px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.05em; color: #9ca3af; margin-bottom: 8px;">Entry ${idx + 1}</div>`;
        if (edu.institution || edu.school) {
          html += createInfoField('Institution', edu.institution || edu.school);
        }
        html += '</div>';
      });
      html += '</div>';
    }

    html += '</div>';
  }

  profileInfoContent.innerHTML = html;
  attachCopyHandlers();
}

function createInfoField(label, value, multiline = false) {
  const multilineClass = multiline ? ' multiline' : '';
  return `
    <div class="info-field">
      <div class="info-field-label">${label}</div>
      <div class="info-field-value${multilineClass}">
        ${escapeHtml(value)}
        <button class="info-field-copy" data-value="${escapeHtml(value)}" title="Copy to clipboard">📋</button>
      </div>
    </div>
  `;
}

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

function attachCopyHandlers() {
  const copyButtons = profileInfoContent.querySelectorAll('.info-field-copy');
  copyButtons.forEach(btn => {
    btn.addEventListener('click', async () => {
      const value = btn.getAttribute('data-value');
      try {
        await navigator.clipboard.writeText(value);
        btn.classList.add('copied');
        btn.textContent = '✓';
        setTimeout(() => {
          btn.classList.remove('copied');
          btn.textContent = '📋';
        }, 2000);
      } catch (error) {
        console.error('Failed to copy:', error);
      }
    });
  });
}

function clearProfileInfo() {
  profileInfoContent.innerHTML = '<div class="empty-state">Select a profile to view information</div>';
}

function pickValue(source, keys) {
  if (!source || typeof source !== 'object') return '';
  for (const key of keys) {
    const value = source[key];
    if (value !== undefined && value !== null && String(value).trim() !== '') {
      return value;
    }
  }
  return '';
}

// Display resumes
async function displayResumes() {
  if (!currentProfileId) {
    resumesContent.innerHTML = '<div class="empty-state">Select a profile to view base resume</div>';
    return;
  }

  try {
    const resume = currentProfile?.resume || currentProfile?.base_resume || null;
    if (!resume || typeof resume !== 'object') {
      const fallbackWorkExp = currentProfile?.work_experience || currentProfile?.workExperience || [];
      const fallbackEdu = currentProfile?.education || [];
      if (!fallbackWorkExp.length && !fallbackEdu.length) {
        resumesContent.innerHTML = '<div class="empty-state">No resume data available for this profile</div>';
        return;
      }

      let fallbackHtml = '';
      if (fallbackWorkExp.length) {
        fallbackWorkExp.forEach((item, index) => {
          const company = item?.company || item?.companyTitle || '';
          const role = item?.role || item?.roleTitle || '';
          const dateRange = formatResumeDateRange(item?.startDate, item?.endDate);
          const bits = [company, role, dateRange].filter(Boolean).map((value) => escapeHtml(String(value)));
          fallbackHtml += '<div class="resume-file-item">';
          fallbackHtml += `<div class="resume-file-name">Experience ${index + 1}</div>`;
          if (bits.length) {
            fallbackHtml += `<div class="resume-file-meta">${bits.join(' | ')}</div>`;
          }
          fallbackHtml += '</div>';
        });
      }
      if (fallbackEdu.length) {
        fallbackEdu.forEach((item, index) => {
          const school = item?.institution || item?.school || '';
          const degree = item?.degree || '';
          const bits = [school, degree].filter(Boolean).map((value) => escapeHtml(String(value)));
          fallbackHtml += '<div class="resume-file-item">';
          fallbackHtml += `<div class="resume-file-name">Education ${index + 1}</div>`;
          if (bits.length) {
            fallbackHtml += `<div class="resume-file-meta">${bits.join(' | ')}</div>`;
          }
          fallbackHtml += '</div>';
        });
      }
      resumesContent.innerHTML = fallbackHtml || '<div class="empty-state">No resume details available</div>';
      return;
    }

    const profileBlock = resume.Profile || resume.profile || {};
    const contactBlock = profileBlock.contact || resume.contact || {};
    const summaryText =
      (resume.summary && typeof resume.summary === 'object' ? resume.summary.text : resume.summary) || '';
    const skillsSource =
      (resume.skills && typeof resume.skills === 'object' ? resume.skills.raw : resume.skills) || [];
    const skills = Array.isArray(skillsSource)
      ? skillsSource.filter(Boolean)
      : typeof skillsSource === 'string'
        ? skillsSource.split(',').map((value) => value.trim()).filter(Boolean)
        : [];
    const workExp = resume.workExperience || resume.work_experience || [];
    const education = resume.education || [];

    let html = '';
    html += '<div class="resume-file-item">';
    html += '<div class="resume-file-name">Resume Overview</div>';
    html += '<div class="resume-file-meta">';
    html += `${escapeHtml(profileBlock.name || resume.name || '')}`;
    if (profileBlock.headline || resume.headline) {
      html += ` | ${escapeHtml(profileBlock.headline || resume.headline)}`;
    }
    html += '</div>';
    if (contactBlock.email || contactBlock.phone || contactBlock.location) {
      const contactBits = [contactBlock.email, contactBlock.phone, contactBlock.location]
        .filter(Boolean)
        .map((value) => escapeHtml(String(value)));
      html += `<div class="resume-file-meta">${contactBits.join(' | ')}</div>`;
    }
    html += '</div>';

    if (summaryText) {
      html += '<div class="resume-file-item">';
      html += '<div class="resume-file-name">Summary</div>';
      html += `<div class="info-field-value multiline">${escapeHtml(String(summaryText))}</div>`;
      html += '</div>';
    }

    if (Array.isArray(skills) && skills.length > 0) {
      html += '<div class="resume-file-item">';
      html += '<div class="resume-file-name">Skills</div>';
      html += `<div class="resume-file-meta">${escapeHtml(skills.join(', '))}</div>`;
      html += '</div>';
    }

    if (Array.isArray(workExp) && workExp.length > 0) {
      workExp.forEach((item, index) => {
        const bullets = Array.isArray(item?.bullets) ? item.bullets.filter(Boolean) : [];
        html += '<div class="resume-file-item">';
        html += `<div class="resume-file-name">Experience ${index + 1}</div>`;
        const company = item.company || item.companyTitle || '';
        const role = item.role || item.roleTitle || '';
        const dateRange = formatResumeDateRange(item.startDate, item.endDate);
        const metaBits = [company, role, dateRange].filter(Boolean).map((value) => escapeHtml(String(value)));
        if (metaBits.length) {
          html += `<div class="resume-file-meta">${metaBits.join(' | ')}</div>`;
        }
        if (bullets.length) {
          html += `<div class="resume-file-meta">${escapeHtml(bullets.join(' • '))}</div>`;
        }
        html += '</div>';
      });
    }

    if (Array.isArray(education) && education.length > 0) {
      education.forEach((item, index) => {
        html += '<div class="resume-file-item">';
        html += `<div class="resume-file-name">Education ${index + 1}</div>`;
        const school = item.institution || item.school || '';
        const degree = item.degree || '';
        const field = item.field || '';
        const date = item.date || '';
        const metaBits = [school, degree, field, date].filter(Boolean).map((value) => escapeHtml(String(value)));
        if (metaBits.length) {
          html += `<div class="resume-file-meta">${metaBits.join(' | ')}</div>`;
        }
        html += '</div>';
      });
    }

    resumesContent.innerHTML = html || '<div class="empty-state">No resume details available</div>';
  } catch (error) {
    console.error('Failed to load resumes:', error);
    resumesContent.innerHTML = '<div class="empty-state">Failed to load resumes</div>';
  }
}

function clearResumes() {
  resumesContent.innerHTML = '<div class="empty-state">Select a profile to view base resume</div>';
}

// Tab switching
function switchTab(tabName) {
  // Update tab buttons
  tabProfileBtn.classList.toggle('active', tabName === 'profile');
  tabBaseResumeBtn.classList.toggle('active', tabName === 'base-resume');
  tabGenerateBtn.classList.toggle('active', tabName === 'generate');
  
  // Update tab content
  tabContentProfile.classList.toggle('active', tabName === 'profile');
  tabContentBaseResume.classList.toggle('active', tabName === 'base-resume');
  tabContentGenerate.classList.toggle('active', tabName === 'generate');
}

function updateButtons() {
  const hasProfile = !!currentProfileId;
  autofillBtn.disabled = !hasProfile;
  checkBtn.disabled = !hasProfile;
  generateResumeBtn.disabled = !hasProfile;
  getAnswerBtn.disabled = !hasProfile;
}

// Autofill
async function handleAutofill() {
  if (!currentProfileId) return;

  const profile = profiles.find(p => p.id === currentProfileId);
  if (!profile) return;

  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab.id) return;

    const apiBase = await getApiBase();
    await chrome.tabs.sendMessage(tab.id, {
      type: 'AUTOFILL',
      profileId: currentProfileId,
      token: currentToken,
      apiBaseUrl: apiBase
    });

    showMessage('Autofill triggered', 'success');
  } catch (error) {
    showMessage('Failed to trigger autofill: ' + error.message, 'error');
  }
}

// Check success
async function handleCheck() {
  if (!currentProfileId) return;

  const profile = profiles.find(p => p.id === currentProfileId);
  if (!profile) return;

  try {
    // Fetch success labels
    const successLabels = await apiFetch('/extension/success-labels');
    const labelTexts = successLabels.map(label => label.text.toLowerCase());

    // Get current tab
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab.id || !tab.url) {
      showMessage('Unable to get current tab', 'error');
      return;
    }

    // Inject script to check page content
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: checkPageContent,
      args: [labelTexts]
    });

    const found = results[0]?.result?.found;
    const matchedLabel = results[0]?.result?.matchedLabel;

    if (found) {
      // Create application record
      const bidEntry = {
        profile_id: currentProfileId,
        profile_name: profile.profile_name || profile.name || 'Unnamed Profile',
        timestamp: new Date().toISOString(),
        applied_by: currentUser?.id
      };

      await apiFetch('/extension/applications', {
        method: 'POST',
        body: JSON.stringify({
          url: tab.url,
          bid_entry: bidEntry
        })
      });

      showMessage(`Application recorded! Matched: "${matchedLabel}"`, 'success');
    } else {
      showMessage('No success message found on this page', 'info');
    }
  } catch (error) {
    showMessage('Failed to check page: ' + error.message, 'error');
  }
}

// Function to inject into page
function checkPageContent(labelTexts) {
  const pageText = document.body.innerText.toLowerCase();
  for (const label of labelTexts) {
    if (pageText.includes(label)) {
      return { found: true, matchedLabel: label };
    }
  }
  return { found: false };
}


// Generate resume
async function handleGenerateResume() {
  if (!currentProfileId) return;

  // Check if job description is provided
  const jobDescription = jobDescriptionInput.value.trim();
  if (!jobDescription) {
    showMessage('Please enter a job description', 'error');
    jobDescriptionInput.focus();
    return;
  }

  try {
    showMessage('Generating resume...', 'info');
    generateResumeBtn.disabled = true;

    const data = await apiFetch('/ai/resume-tailor', {
      method: 'POST',
      body: JSON.stringify({
        profile_id: currentProfileId,
        job_description: jobDescription
      })
    });

    // Display resume result
    if (data && data.resume) {
      latestGeneratedResume = data.resume;

      // Persist generated resume so autofill uses latest data.
      try {
        const savedProfile = await apiFetch(`/extension/profiles/${currentProfileId}`, {
          method: 'PATCH',
          body: JSON.stringify({ resume: data.resume })
        });

        if (savedProfile && savedProfile.id) {
          profiles = profiles.map((profile) =>
            profile.id === savedProfile.id ? savedProfile : profile
          );
          if (currentProfile && currentProfile.id === savedProfile.id) {
            currentProfile = savedProfile;
          }
        }
      } catch (saveError) {
        console.error('Failed to save generated resume to profile:', saveError);
      }

      resumeResultContent.textContent = JSON.stringify(data.resume, null, 2);
      resumeResultDiv.classList.remove('hidden');
      answerResult.textContent = 'Result will appear here.';
      await downloadResumeFile(data.resume);
      displayProfileInfo();
      displayResumes();
      showMessage('Resume generated and downloaded.', 'success');
    } else {
      showMessage('Resume generated but no data returned', 'info');
    }
  } catch (error) {
    showMessage('Failed to generate resume: ' + error.message, 'error');
  } finally {
    generateResumeBtn.disabled = false;
    updateButtons();
  }
}

async function downloadResumeFile(resume) {
  const profileName = profiles.find((profile) => profile.id === currentProfileId)?.profile_name
    || profiles.find((profile) => profile.id === currentProfileId)?.name
    || 'profile';
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const safeProfileName = sanitizeFileName(profileName);
  const fileName = `${safeProfileName}-generated-resume-${timestamp}.json`;
  const content = JSON.stringify(resume, null, 2);
  const blob = new Blob([content], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');

  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();

  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function sanitizeFileName(value) {
  return String(value || 'profile')
    .trim()
    .replace(/[<>:\"/\\|?*\u0000-\u001F]/g, '')
    .replace(/\s+/g, '-')
    .slice(0, 64) || 'profile';
}

function resetGenerateState() {
  latestGeneratedResume = null;
  resumeResultDiv.classList.add('hidden');
  resumeResultContent.textContent = '';
  questionInput.value = '';
  answerResult.textContent = 'Result will appear here.';
}

async function handleGetAnswer() {
  const question = questionInput.value.trim();
  if (!question) {
    showMessage('Please enter a question.', 'error');
    questionInput.focus();
    return;
  }

  const sourceResume = latestGeneratedResume || currentProfile?.resume || currentProfile?.base_resume;
  const hasResumeContext = (
    (typeof sourceResume === 'string' && sourceResume.trim()) ||
    (sourceResume && typeof sourceResume === 'object')
  );
  if (!hasResumeContext) {
    showMessage('Generate a resume first or select a profile with resume data.', 'error');
    return;
  }

  getAnswerBtn.disabled = true;
  try {
    const previousAnswers = await getQaAnswerHistory(currentProfileId);
    const data = await apiFetch('/ai/resume-question-answer', {
      method: 'POST',
      body: JSON.stringify({
        question,
        profile_id: currentProfileId || undefined,
        resume: sourceResume,
        previous_answers: previousAnswers
      })
    });

    const answer = typeof data?.answer === 'string' ? data.answer.trim() : '';
    if (!answer) {
      throw new Error('No answer returned from AI.');
    }

    answerResult.textContent = answer;
    await appendQaAnswerHistory(currentProfileId, answer);
  } catch (error) {
    answerResult.textContent = 'Could not generate answer.';
    showMessage('Failed to answer question: ' + error.message, 'error');
  } finally {
    getAnswerBtn.disabled = !currentProfileId;
  }
}

// Logout
async function handleLogout() {
  await removeStoredToken();
  currentToken = null;
  currentUser = null;
  profiles = [];
  currentProfileId = null;
  currentProfile = null;
  resetGenerateState();
  showLoginScreen();
}

// Message display
function showMessage(text, type = 'info') {
  messageDiv.textContent = text;
  messageDiv.className = `message ${type} show`;
  setTimeout(() => {
    messageDiv.textContent = '';
    messageDiv.className = 'message';
  }, 5000);
}


// Event listeners
loginBtn.addEventListener('click', handleLogin);
passwordInput.addEventListener('keypress', (e) => {
  if (e.key === 'Enter') handleLogin();
});
logoutBtn.addEventListener('click', handleLogout);
profileSelect.addEventListener('change', handleProfileChange);
autofillBtn.addEventListener('click', handleAutofill);
checkBtn.addEventListener('click', handleCheck);
generateResumeBtn.addEventListener('click', handleGenerateResume);
tabProfileBtn.addEventListener('click', () => switchTab('profile'));
tabBaseResumeBtn.addEventListener('click', () => switchTab('base-resume'));
tabGenerateBtn.addEventListener('click', () => switchTab('generate'));
getAnswerBtn.addEventListener('click', handleGetAnswer);
questionInput.addEventListener('keypress', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    handleGetAnswer();
  }
});
closeResumeResultBtn.addEventListener('click', () => {
  resumeResultDiv.classList.add('hidden');
});


// Initialize on load
init();
