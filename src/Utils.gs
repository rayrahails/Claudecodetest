/**
 * Shared utility functions for the Competitor Price Tracker.
 */

/**
 * Formats a number as US currency string.
 */
function formatCurrency(amount) {
  if (amount === null || amount === undefined || isNaN(amount)) return 'N/A';
  return '$' + Number(amount).toFixed(2);
}

/**
 * Formats a Date object as a human-readable timestamp.
 */
function formatDate(date) {
  if (!date) return 'N/A';
  if (typeof date === 'string') date = new Date(date);
  return Utilities.formatDate(date, Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm:ss');
}

/**
 * Formats a decimal as a percentage string with sign.
 */
function formatPercent(decimal) {
  if (decimal === null || decimal === undefined || isNaN(decimal)) return 'N/A';
  const sign = decimal >= 0 ? '+' : '';
  return sign + (decimal * 100).toFixed(1) + '%';
}

/**
 * Logs an error to the FetchLog sheet and console.
 */
function logError(context, error) {
  console.error('[' + context + '] ' + error.message);
  try {
    logFetch('system', context, 0, 'error', false, error.message, 0, 0);
  } catch (e) {
    // If logging itself fails, just console.error
    console.error('Failed to log error to sheet: ' + e.message);
  }
}

/**
 * Retries a function with exponential backoff.
 * Only retries on 5xx errors or timeouts, not on 4xx.
 */
function retry(fn, maxAttempts, delayMs) {
  maxAttempts = maxAttempts || RETRY_COUNT;
  delayMs = delayMs || RETRY_BASE_DELAY_MS;

  let lastError;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return fn();
    } catch (e) {
      lastError = e;
      // Don't retry on 4xx client errors
      if (e.message && /4\d{2}/.test(e.message)) {
        throw e;
      }
      if (attempt < maxAttempts) {
        Utilities.sleep(delayMs * attempt);
      }
    }
  }
  throw lastError;
}

/**
 * Returns the backing Google Spreadsheet for price tracking data.
 * Throws if no spreadsheet has been configured yet.
 */
function getBackingSpreadsheet() {
  const sheetId = PropertiesService.getUserProperties().getProperty(PROP_SHEET_ID);
  if (!sheetId) {
    throw new Error('Tracking spreadsheet not configured. Run "Setup Tracking Sheet" first.');
  }
  return SpreadsheetApp.openById(sheetId);
}

/**
 * Simple string hash for deduplication purposes.
 */
function hashString(str) {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash = hash & hash; // Convert to 32-bit integer
  }
  return Math.abs(hash).toString(36);
}

/**
 * Extracts a product name from a URL (fallback when scraping doesn't find one).
 */
function productNameFromUrl(url) {
  try {
    const path = url.split('/').pop().split('?')[0];
    return path
      .replace(/[-_]/g, ' ')
      .replace(/\d+$/, '')
      .trim()
      .split(' ')
      .map(w => w.charAt(0).toUpperCase() + w.slice(1))
      .join(' ') || 'Unknown Product';
  } catch (e) {
    return 'Unknown Product';
  }
}

/**
 * Returns the current timestamp as a Date object.
 */
function now() {
  return new Date();
}
