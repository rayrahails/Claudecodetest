/**
 * Price change detection and analysis engine.
 */

/**
 * Detects price changes for a single competitor by comparing
 * the two most recent prices for each product.
 */
function detectChanges(competitorId) {
  const latestPrices = getLatestPrices(competitorId);
  const changes = [];

  for (const entry of latestPrices) {
    if (entry.previousPrice && entry.previousPrice !== '' && entry.priceChange !== 0) {
      changes.push({
        competitorId: competitorId,
        productUrl: entry.productUrl,
        productName: entry.productName,
        oldPrice: entry.previousPrice,
        newPrice: entry.price,
        delta: entry.priceChange,
        percentChange: entry.changePercent,
        direction: entry.priceChange > 0 ? 'up' : 'down',
        method: entry.method,
        confidence: entry.confidence,
        timestamp: entry.timestamp
      });
    }
  }

  return changes;
}

/**
 * Detects price changes across all active competitors.
 */
function getAllChanges() {
  const competitors = getActiveCompetitors();
  const allChanges = [];

  for (const comp of competitors) {
    const changes = detectChanges(comp.id);
    allChanges.push(...changes);
  }

  return allChanges;
}

/**
 * Builds a summary object for the sidebar dashboard.
 */
function buildSummary() {
  const competitors = getActiveCompetitors();
  const competitorSummaries = [];
  let totalChanges = 0;

  for (const comp of competitors) {
    const latestPrices = getLatestPrices(comp.id);
    const changes = detectChanges(comp.id);
    totalChanges += changes.length;

    competitorSummaries.push({
      id: comp.id,
      name: comp.name,
      category: comp.category,
      productCount: latestPrices.length,
      products: latestPrices.map(p => ({
        name: p.productName,
        price: p.price,
        previousPrice: p.previousPrice,
        priceChange: p.priceChange,
        changePercent: p.changePercent,
        method: p.method,
        confidence: p.confidence
      })),
      changes: changes,
      hasChanges: changes.length > 0
    });
  }

  let lastFetch = null;
  try {
    lastFetch = getLastFetchTime();
  } catch (e) { /* no data yet */ }

  return {
    competitors: competitorSummaries,
    totalChanges: totalChanges,
    lastFetch: lastFetch,
    totalCompetitors: competitors.length
  };
}
