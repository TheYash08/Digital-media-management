const API_BASE_URL = '/api';
// The free Neon database pauses after 5 idle minutes and the Vercel function
// sleeps too; the first request after a pause can take several seconds while
// both wake up. Give requests enough time, and retry reads once.
const DEFAULT_TIMEOUT_MS = 20000;
const RETRY_DELAY_MS = 1000;

export const getStoredToken = () => {
  return localStorage.getItem('obsidian_token');
};

export const setStoredToken = (token) => {
  if (token) {
    localStorage.setItem('obsidian_token', token);
  } else {
    localStorage.removeItem('obsidian_token');
  }
};

const isRetryable = (error) => error.name === 'AbortError' || error instanceof TypeError || error.status >= 500;

// Requests that add or remove stored files: the storage meter looks again after them.
const CHANGES_STORAGE = /^(POST .*\/complete|DELETE \/(files|reviews|tasks|clients)\/|(POST|DELETE) \/storage\/deleted)/;

export async function request(endpoint, options = {}) {
  const method = (options.method || 'GET').toUpperCase();
  const retries = options.retries ?? (method === 'GET' ? 1 : 0);
  try {
    return await sendRequest(endpoint, options);
  } catch (error) {
    if (retries > 0 && !options.signal && isRetryable(error)) {
      await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
      return request(endpoint, { ...options, retries: retries - 1 });
    }
    throw error;
  }
}

async function sendRequest(endpoint, options = {}) {
  const token = getStoredToken();
  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...options.headers
  };

  const { timeout = DEFAULT_TIMEOUT_MS, retries, ...fetchOptions } = options;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeout);

  try {
    const response = await fetch(`${API_BASE_URL}${endpoint}`, {
      ...fetchOptions,
      headers,
      signal: options.signal || controller.signal
    });
    clearTimeout(timeoutId);

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      const errorMsg = data.message || `Request failed with status ${response.status}`;
      const error = new Error(errorMsg);
      error.status = response.status;
      error.data = data;
      throw error;
    }

    if (CHANGES_STORAGE.test(`${fetchOptions.method} ${endpoint}`)) window.dispatchEvent(new Event('storage-changed'));
    return data;
  } catch (error) {
    clearTimeout(timeoutId);
    if (error.name === 'AbortError' && !options.signal) {
      console.warn(`Request to ${endpoint} timed out after ${timeout}ms`);
      const timeoutError = new Error('The server is taking too long to respond. Please try again.');
      timeoutError.name = 'AbortError';
      throw timeoutError;
    } else {
      console.error(`API Error on ${endpoint}:`, error);
    }
    throw error;
  }
}

export default {
  get: (endpoint, params = {}, options = {}) => {
    const query = new URLSearchParams();
    Object.keys(params).forEach(key => {
      if (params[key] !== undefined && params[key] !== null && params[key] !== '') {
        query.append(key, params[key]);
      }
    });
    const queryString = query.toString() ? `?${query.toString()}` : '';
    return request(`${endpoint}${queryString}`, { method: 'GET', ...options });
  },
  post: (endpoint, body, options = {}) => request(endpoint, { method: 'POST', body: JSON.stringify(body), ...options }),
  patch: (endpoint, body, options = {}) => request(endpoint, { method: 'PATCH', body: JSON.stringify(body), ...options }),
  put: (endpoint, body, options = {}) => request(endpoint, { method: 'PUT', body: JSON.stringify(body), ...options }),
  delete: (endpoint, options = {}) => request(endpoint, { method: 'DELETE', ...options })
};

