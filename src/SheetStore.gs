/**
 * Google Sheets storage layer for the Competitor Price Tracker.
 * All read/write operations to the backing spreadsheet go through here.
 */

/**
 * Gets or creates a named sheet within the backing spreadsheet.
 */
function getOrCreateSheet(sheetName, ss) {
  ss = ss || getBackingSpreadsheet();
  let sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    sheet = ss.insertSheet(sheetName);
  }
  return sheet;
}

/**
 * Initializes all three sheets with headers.
 */
function initializeSheets(ss) {
  ss = ss || getBackingSpreadsheet();

  // Competitors sheet
  const compSheet = getOrCreateSheet(SHEET_COMPETITORS, ss);
  if (compSheet.getLastRow() === 0) {
    compSheet.appendRow([
      'competitor_id', 'name', 'category', 'base_url',
      'product_urls', 'css_selectors', 'active', 'notes'
    ]);
    compSheet.getRange(1, 1, 1, 8).setFontWeight('bold').setBackground(COLOR_HEADER).setFontColor(COLOR_HEADER_TEXT);
    compSheet.setFrozenRows(1);
  }

  // PriceHistory sheet
  const priceSheet = getOrCreateSheet(SHEET_PRICE_HISTORY, ss);
  if (priceSheet.getLastRow() === 0) {
    priceSheet.appendRow([
      'timestamp', 'competitor_id', 'product_url', 'product_name',
      'price', 'previous_price', 'price_change', 'change_percent',
      'extraction_method', 'http_status', 'confidence'
    ]);
    priceSheet.getRange(1, 1, 1, 11).setFontWeight('bold').setBackground(COLOR_HEADER).setFontColor(COLOR_HEADER_TEXT);
    priceSheet.setFrozenRows(1);
  }

  // FetchLog sheet
  const logSheet = getOrCreateSheet(SHEET_FETCH_LOG, ss);
  if (logSheet.getLastRow() === 0) {
    logSheet.appendRow([
      'timestamp', 'competitor_id', 'url', 'http_status',
      'extraction_method', 'success', 'error_message',
      'response_time_ms', 'content_length'
    ]);
    logSheet.getRange(1, 1, 1, 9).setFontWeight('bold').setBackground(COLOR_HEADER).setFontColor(COLOR_HEADER_TEXT);
    logSheet.setFrozenRows(1);
  }

  // Remove the default "Sheet1" if it exists and is empty
  const defaultSheet = ss.getSheetByName('Sheet1');
  if (defaultSheet && defaultSheet.getLastRow() === 0 && ss.getSheets().length > 1) {
    ss.deleteSheet(defaultSheet);
  }
}

/**
 * Records a price data point to the PriceHistory sheet.
 */
function recordPrice(competitorId, productUrl, productName, price, method, confidence, httpStatus) {
  const ss = getBackingSpreadsheet();
  const sheet = getOrCreateSheet(SHEET_PRICE_HISTORY, ss);

  // Get the previous price for this product to calculate change
  const previousPrice = getLatestPriceForProduct(competitorId, productUrl);
  const priceChange = previousPrice !== null ? price - previousPrice : 0;
  const changePercent = previousPrice !== null && previousPrice > 0
    ? priceChange / previousPrice
    : 0;

  sheet.appendRow([
    now(),
    competitorId,
    productUrl,
    productName,
    price,
    previousPrice !== null ? previousPrice : '',
    priceChange,
    changePercent,
    method,
    httpStatus || 200,
    confidence || 'medium'
  ]);
}

/**
 * Gets the most recent price for a specific product URL.
 */
function getLatestPriceForProduct(competitorId, productUrl) {
  const ss = getBackingSpreadsheet();
  const sheet = ss.getSheetByName(SHEET_PRICE_HISTORY);
  if (!sheet || sheet.getLastRow() <= 1) return null;

  const data = sheet.getDataRange().getValues();
  // Search from bottom (most recent) up
  for (let i = data.length - 1; i >= 1; i--) {
    if (data[i][1] === competitorId && data[i][2] === productUrl) {
      return data[i][4]; // price column
    }
  }
  return null;
}

/**
 * Gets the latest prices for all products of a competitor.
 * Returns an array of {productUrl, productName, price, method, confidence, timestamp}.
 */
function getLatestPrices(competitorId) {
  const ss = getBackingSpreadsheet();
  const sheet = ss.getSheetByName(SHEET_PRICE_HISTORY);
  if (!sheet || sheet.getLastRow() <= 1) return [];

  const data = sheet.getDataRange().getValues();
  const latestByProduct = {};

  for (let i = 1; i < data.length; i++) {
    if (data[i][1] !== competitorId) continue;
    const url = data[i][2];
    const timestamp = data[i][0];
    if (!latestByProduct[url] || timestamp > latestByProduct[url].timestamp) {
      latestByProduct[url] = {
        productUrl: url,
        productName: data[i][3],
        price: data[i][4],
        previousPrice: data[i][5],
        priceChange: data[i][6],
        changePercent: data[i][7],
        method: data[i][8],
        confidence: data[i][10],
        timestamp: timestamp
      };
    }
  }

  return Object.values(latestByProduct);
}

/**
 * Gets price history for a competitor over the last N days.
 */
function getPriceHistory(competitorId, days) {
  days = days || 30;
  const ss = getBackingSpreadsheet();
  const sheet = ss.getSheetByName(SHEET_PRICE_HISTORY);
  if (!sheet || sheet.getLastRow() <= 1) return [];

  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - days);

  const data = sheet.getDataRange().getValues();
  const results = [];

  for (let i = 1; i < data.length; i++) {
    if (data[i][1] === competitorId && data[i][0] >= cutoff) {
      results.push({
        timestamp: data[i][0],
        productUrl: data[i][2],
        productName: data[i][3],
        price: data[i][4],
        previousPrice: data[i][5],
        priceChange: data[i][6],
        changePercent: data[i][7],
        method: data[i][8]
      });
    }
  }

  return results;
}

/**
 * Reads competitor configuration from the Competitors sheet.
 * Returns an array of competitor objects matching the DEFAULT_COMPETITORS format.
 */
function getCompetitorConfig() {
  const ss = getBackingSpreadsheet();
  const sheet = ss.getSheetByName(SHEET_COMPETITORS);
  if (!sheet || sheet.getLastRow() <= 1) return [];

  const data = sheet.getDataRange().getValues();
  const competitors = [];

  for (let i = 1; i < data.length; i++) {
    const row = data[i];
    if (!row[0]) continue; // skip empty rows

    competitors.push({
      id: row[0],
      name: row[1],
      category: row[2],
      baseUrl: row[3],
      productUrls: safeJsonParse(row[4], []),
      cssSelectors: safeJsonParse(row[5], {}),
      active: row[6] === true || row[6] === 'TRUE' || row[6] === 'true',
      notes: row[7] || ''
    });
  }

  return competitors;
}

/**
 * Logs a fetch attempt to the FetchLog sheet.
 */
function logFetch(competitorId, url, httpStatus, method, success, errorMsg, responseTimeMs, contentLength) {
  try {
    const ss = getBackingSpreadsheet();
    const sheet = getOrCreateSheet(SHEET_FETCH_LOG, ss);
    sheet.appendRow([
      now(),
      competitorId,
      url,
      httpStatus || 0,
      method || '',
      success,
      errorMsg || '',
      responseTimeMs || 0,
      contentLength || 0
    ]);
  } catch (e) {
    console.error('Failed to write fetch log: ' + e.message);
  }
}

/**
 * Deletes rows older than the retention period from a sheet.
 */
function pruneOldData(sheetName, retentionDays) {
  const ss = getBackingSpreadsheet();
  const sheet = ss.getSheetByName(sheetName);
  if (!sheet || sheet.getLastRow() <= 1) return 0;

  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - retentionDays);

  const data = sheet.getDataRange().getValues();
  const rowsToDelete = [];

  // Collect rows to delete (1-indexed, skip header)
  for (let i = 1; i < data.length; i++) {
    if (data[i][0] < cutoff) {
      rowsToDelete.push(i + 1); // sheet rows are 1-indexed
    }
  }

  // Delete from bottom to top to preserve row indices
  for (let i = rowsToDelete.length - 1; i >= 0; i--) {
    sheet.deleteRow(rowsToDelete[i]);
  }

  return rowsToDelete.length;
}

/**
 * Prunes both PriceHistory and FetchLog sheets.
 */
function pruneAllData() {
  const priceRows = pruneOldData(SHEET_PRICE_HISTORY, PRICE_HISTORY_RETENTION_DAYS);
  const logRows = pruneOldData(SHEET_FETCH_LOG, FETCH_LOG_RETENTION_DAYS);
  console.log('Pruned ' + priceRows + ' price history rows and ' + logRows + ' fetch log rows.');
  return { priceRows, logRows };
}

/**
 * Gets the timestamp of the most recent fetch across all competitors.
 */
function getLastFetchTime() {
  const ss = getBackingSpreadsheet();
  const sheet = ss.getSheetByName(SHEET_PRICE_HISTORY);
  if (!sheet || sheet.getLastRow() <= 1) return null;

  const lastRow = sheet.getLastRow();
  return sheet.getRange(lastRow, 1).getValue();
}

/**
 * Safely parses a JSON string, returning a default value on failure.
 */
function safeJsonParse(str, defaultValue) {
  if (!str) return defaultValue;
  if (typeof str !== 'string') return str; // already parsed
  try {
    return JSON.parse(str);
  } catch (e) {
    return defaultValue;
  }
}
