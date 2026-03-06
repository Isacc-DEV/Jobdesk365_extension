// Background service worker for FlyBid extension

const TOKEN_KEY = 'authToken';
const API_BASE_KEY = 'apiBaseUrl';

async function handleApiFetch(message) {
  const stored = await chrome.storage.local.get([TOKEN_KEY, API_BASE_KEY]);
  const token = message.token || stored[TOKEN_KEY];
  const apiBase = message.apiBase || stored[API_BASE_KEY] || 'http://localhost:4000';
  const endpoint = message.endpoint || '';
  const method = message.method || 'GET';

  const headers = {
    ...(message.headers || {})
  };

  if (token && !headers.Authorization) {
    headers.Authorization = `Bearer ${token}`;
  }

  if (
    message.body !== undefined &&
    message.body !== null &&
    !headers['Content-Type'] &&
    !headers['content-type']
  ) {
    headers['Content-Type'] = 'application/json';
  }

  const init = {
    method,
    headers
  };

  if (message.body !== undefined && message.body !== null) {
    init.body = typeof message.body === 'string' ? message.body : JSON.stringify(message.body);
  }

  const response = await fetch(`${apiBase}${endpoint}`, init);
  const contentType = response.headers.get('content-type') || '';
  const data = contentType.includes('application/json')
    ? await response.json()
    : await response.text();

  return {
    ok: response.ok,
    status: response.status,
    data
  };
}

// Handle keyboard shortcut for autofill
chrome.commands.onCommand.addListener(async (command) => {
  if (command === 'trigger-autofill') {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab.id) {
      const result = await chrome.storage.local.get(['currentProfileId']);
      const profileId = result.currentProfileId;
      
      if (profileId) {
        // Get profile from storage or fetch from backend
        chrome.tabs.sendMessage(tab.id, {
          type: 'AUTOFILL',
          profileId: profileId
        }).catch(() => {
          // Content script might not be ready, ignore
        });
      }
    }
  }
});

// Handle messages from popup and content scripts
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'API_FETCH') {
    (async () => {
      try {
        const result = await handleApiFetch(message);
        sendResponse(result);
      } catch (error) {
        sendResponse({
          ok: false,
          status: 0,
          error: error?.message || 'Request failed'
        });
      }
    })();
    return true; // Keep channel open for async response
  }

  if (message.type === 'GET_PROFILE') {
    chrome.storage.local.get(['currentProfileId'], async (result) => {
      const profileId = result.currentProfileId;
      if (profileId) {
        // Return profile ID, content script will fetch from backend if needed
        sendResponse({ profileId });
      } else {
        sendResponse({ profileId: null });
      }
    });
    return true; // Keep channel open for async response
  }
  
  return false;
});

// Installation handler
chrome.runtime.onInstalled.addListener(() => {
  console.log('FlyBid extension installed');
});
