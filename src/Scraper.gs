/**
 * Web scraping engine with 4-layer price extraction.
 * Uses UrlFetchApp to fetch competitor product pages and extracts
 * prices via JSON-LD, Open Graph, CSS selectors, and regex fallback.
 */

/**
 * Fetches prices for all active competitors.
 * Returns an array of results per competitor.
 */
function fetchAllCompetitorPrices() {
  const competitors = getActiveCompetitors();
  const results = [];

  for (const competitor of competitors) {
    try {
      const result = fetchCompetitorPrices(competitor);
      results.push(result);
    } catch (e) {
      logError('fetchAll:' + competitor.id, e);
      results.push({
        competitorId: competitor.id,
        competitorName: competitor.name,
        success: false,
        productCount: 0,
        error: e.message
      });
    }
  }

  return results;
}

/**
 * Fetches and extracts prices for all product URLs of a single competitor.
 */
function fetchCompetitorPrices(competitor) {
  const products = competitor.productUrls || [];
  let successCount = 0;

  for (const url of products) {
    try {
      const startTime = Date.now();
      const html = fetchPage(url);
      const responseTime = Date.now() - startTime;

      if (!html) {
        logFetch(competitor.id, url, 0, '', false, 'Empty response', responseTime, 0);
        continue;
      }

      const extraction = extractPrice(html, competitor);

      if (extraction.price !== null) {
        const productName = extractProductName(html) || productNameFromUrl(url);
        recordPrice(
          competitor.id,
          url,
          productName,
          extraction.price,
          extraction.method,
          extraction.confidence,
          200
        );
        logFetch(competitor.id, url, 200, extraction.method, true, '', responseTime, html.length);
        successCount++;
      } else {
        logFetch(competitor.id, url, 200, 'none', false,
          'No price found by any extraction method', responseTime, html.length);
      }
    } catch (e) {
      logError('fetch:' + competitor.id + ':' + url, e);
    }
  }

  return {
    competitorId: competitor.id,
    competitorName: competitor.name,
    success: successCount > 0,
    productCount: successCount,
    totalProducts: products.length
  };
}

/**
 * Fetches a page's HTML content via UrlFetchApp with retry logic.
 */
function fetchPage(url) {
  return retry(function() {
    const options = {
      muteHttpExceptions: true,
      followRedirects: true,
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; PriceTracker/1.0)',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.5'
      },
      validateHttpsCertificates: true
    };

    const response = UrlFetchApp.fetch(url, options);
    const responseCode = response.getResponseCode();

    if (responseCode >= 400) {
      throw new Error('HTTP ' + responseCode + ' for ' + url);
    }

    return response.getContentText();
  }, RETRY_COUNT, RETRY_BASE_DELAY_MS);
}

/**
 * Runs all 4 extraction layers in order, returns the first successful result.
 * Returns {price: number|null, method: string, confidence: string}.
 */
function extractPrice(html, competitor) {
  // Layer 1: JSON-LD structured data (highest confidence)
  const jsonLdPrice = extractPriceJsonLd(html);
  if (jsonLdPrice !== null) {
    return { price: jsonLdPrice, method: 'json_ld', confidence: 'high' };
  }

  // Layer 2: Open Graph meta tags
  const ogPrice = extractPriceOpenGraph(html);
  if (ogPrice !== null) {
    return { price: ogPrice, method: 'og_meta', confidence: 'high' };
  }

  // Layer 3: CSS selector-based extraction (competitor-specific)
  if (competitor.cssSelectors && competitor.cssSelectors.priceClass) {
    const cssPrice = extractPriceCssSelector(html, competitor.cssSelectors);
    if (cssPrice !== null) {
      return { price: cssPrice, method: 'css_selector', confidence: 'medium' };
    }
  }

  // Layer 4: Regex fallback (lowest confidence)
  const regexPrice = extractPriceRegex(html);
  if (regexPrice !== null) {
    return { price: regexPrice, method: 'regex', confidence: 'low' };
  }

  return { price: null, method: 'none', confidence: 'none' };
}

/**
 * Layer 1: Extracts price from JSON-LD structured data.
 * Looks for Product schema with offers.price or offers.lowPrice.
 */
function extractPriceJsonLd(html) {
  const scriptRegex = /<script[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match;

  while ((match = scriptRegex.exec(html)) !== null) {
    try {
      let jsonText = match[1].trim();
      const parsed = JSON.parse(jsonText);

      // Handle arrays of schemas
      const schemas = Array.isArray(parsed) ? parsed : [parsed];

      for (const schema of schemas) {
        const price = extractPriceFromSchema(schema);
        if (price !== null) return price;
      }
    } catch (e) {
      // Invalid JSON, skip this block
    }
  }

  return null;
}

/**
 * Recursively searches a JSON-LD schema object for price data.
 */
function extractPriceFromSchema(schema) {
  if (!schema || typeof schema !== 'object') return null;

  // Direct Product type
  if (schema['@type'] === 'Product' || schema['@type'] === 'IndividualProduct') {
    if (schema.offers) {
      return extractPriceFromOffers(schema.offers);
    }
  }

  // Check @graph array
  if (schema['@graph'] && Array.isArray(schema['@graph'])) {
    for (const item of schema['@graph']) {
      const price = extractPriceFromSchema(item);
      if (price !== null) return price;
    }
  }

  return null;
}

/**
 * Extracts a numeric price from an offers object or array.
 */
function extractPriceFromOffers(offers) {
  if (Array.isArray(offers)) {
    // Use the first offer or the lowest price
    for (const offer of offers) {
      const price = extractPriceFromSingleOffer(offer);
      if (price !== null) return price;
    }
    return null;
  }
  return extractPriceFromSingleOffer(offers);
}

function extractPriceFromSingleOffer(offer) {
  if (!offer) return null;

  // Try direct price field
  if (offer.price !== undefined && offer.price !== null) {
    const price = parseFloat(offer.price);
    if (!isNaN(price) && price > 0) return price;
  }

  // Try lowPrice (for AggregateOffer)
  if (offer.lowPrice !== undefined) {
    const price = parseFloat(offer.lowPrice);
    if (!isNaN(price) && price > 0) return price;
  }

  // Try priceSpecification
  if (offer.priceSpecification) {
    const spec = Array.isArray(offer.priceSpecification)
      ? offer.priceSpecification[0]
      : offer.priceSpecification;
    if (spec && spec.price !== undefined) {
      const price = parseFloat(spec.price);
      if (!isNaN(price) && price > 0) return price;
    }
  }

  return null;
}

/**
 * Layer 2: Extracts price from Open Graph meta tags.
 * Looks for og:price:amount or product:price:amount.
 */
function extractPriceOpenGraph(html) {
  const patterns = [
    /<meta[^>]*property\s*=\s*["']og:price:amount["'][^>]*content\s*=\s*["']([^"']+)["'][^>]*>/i,
    /<meta[^>]*content\s*=\s*["']([^"']+)["'][^>]*property\s*=\s*["']og:price:amount["'][^>]*>/i,
    /<meta[^>]*property\s*=\s*["']product:price:amount["'][^>]*content\s*=\s*["']([^"']+)["'][^>]*>/i,
    /<meta[^>]*content\s*=\s*["']([^"']+)["'][^>]*property\s*=\s*["']product:price:amount["'][^>]*>/i
  ];

  for (const pattern of patterns) {
    const match = html.match(pattern);
    if (match) {
      const price = parseFloat(match[1].replace(/[,$]/g, ''));
      if (!isNaN(price) && price > 0) return price;
    }
  }

  return null;
}

/**
 * Layer 3: Extracts price using competitor-specific CSS class/id selectors.
 * Since Apps Script has no DOM parser, we use targeted regex patterns
 * built from the known CSS selectors for each competitor.
 */
function extractPriceCssSelector(html, selectors) {
  const priceClass = selectors.priceClass;
  if (!priceClass) return null;

  // Strip the leading dot or hash from the selector
  const selectorName = priceClass.replace(/^[.#]/, '');
  const isId = priceClass.startsWith('#');

  // Build regex patterns for common HTML structures
  const patterns = [];

  if (isId) {
    patterns.push(new RegExp('id\\s*=\\s*["\']' + escapeRegex(selectorName) + '["\'][^>]*>([^<]+)', 'i'));
  } else {
    // Match class attribute containing the selector name
    patterns.push(new RegExp('class\\s*=\\s*["\'][^"\']*\\b' + escapeRegex(selectorName) + '\\b[^"\']*["\'][^>]*>\\s*\\$?([\\d,.]+)', 'i'));
    patterns.push(new RegExp('class\\s*=\\s*["\'][^"\']*\\b' + escapeRegex(selectorName) + '\\b[^"\']*["\'][^>]*>[^<]*\\$([\\d,.]+)', 'i'));
    // Match with nested span/text
    patterns.push(new RegExp('class\\s*=\\s*["\'][^"\']*\\b' + escapeRegex(selectorName) + '\\b[^"\']*["\'][^>]*>\\s*<[^>]+>\\s*\\$?([\\d,.]+)', 'i'));
  }

  for (const pattern of patterns) {
    const match = html.match(pattern);
    if (match) {
      const price = parseFloat(match[1].replace(/[,$]/g, ''));
      if (!isNaN(price) && price > 0 && price < 10000) return price;
    }
  }

  return null;
}

/**
 * Layer 4: Broad regex fallback for price patterns.
 * Matches common price formats like $79.99, $1,299.00, etc.
 */
function extractPriceRegex(html) {
  // Remove script and style blocks to avoid false positives
  const cleaned = html
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '');

  // Match dollar amounts — look for prices near product-related context
  const contextPatterns = [
    /(?:price|cost|sale|now|was|regular)[\s\S]{0,50}\$\s*([\d,]+\.\d{2})/i,
    /\$\s*([\d,]+\.\d{2})/g
  ];

  // Try context-aware pattern first
  const contextMatch = cleaned.match(contextPatterns[0]);
  if (contextMatch) {
    const price = parseFloat(contextMatch[1].replace(/,/g, ''));
    if (!isNaN(price) && price > 0 && price < 10000) return price;
  }

  // Fall back to collecting all prices and returning the most common one
  const allPrices = [];
  let regexMatch;
  const priceRegex = /\$([\d,]+\.\d{2})/g;

  while ((regexMatch = priceRegex.exec(cleaned)) !== null) {
    const price = parseFloat(regexMatch[1].replace(/,/g, ''));
    if (!isNaN(price) && price > 1 && price < 10000) {
      allPrices.push(price);
    }
  }

  if (allPrices.length === 0) return null;

  // Return the most frequently occurring price (likely the main product price)
  const freq = {};
  let maxCount = 0;
  let mostCommon = allPrices[0];

  for (const p of allPrices) {
    freq[p] = (freq[p] || 0) + 1;
    if (freq[p] > maxCount) {
      maxCount = freq[p];
      mostCommon = p;
    }
  }

  return mostCommon;
}

/**
 * Extracts the product name from the page HTML.
 */
function extractProductName(html) {
  // Try JSON-LD
  const scriptRegex = /<script[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match;
  while ((match = scriptRegex.exec(html)) !== null) {
    try {
      const parsed = JSON.parse(match[1].trim());
      const schemas = Array.isArray(parsed) ? parsed : [parsed];
      for (const schema of schemas) {
        if ((schema['@type'] === 'Product' || schema['@type'] === 'IndividualProduct') && schema.name) {
          return schema.name;
        }
      }
    } catch (e) { /* skip */ }
  }

  // Try og:title
  const ogTitle = html.match(/<meta[^>]*property\s*=\s*["']og:title["'][^>]*content\s*=\s*["']([^"']+)["']/i);
  if (ogTitle) return ogTitle[1];

  // Try <title> tag
  const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
  if (titleMatch) {
    // Clean up common suffixes like " | Store Name" or " - Store Name"
    return titleMatch[1].split(/\s*[|\-–—]\s*/)[0].trim();
  }

  return null;
}

/**
 * Escapes special regex characters in a string.
 */
function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
