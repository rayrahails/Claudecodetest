/**
 * Central configuration for the Competitor Price Tracker add-on.
 */

// Sheet name constants
const SHEET_COMPETITORS = 'Competitors';
const SHEET_PRICE_HISTORY = 'PriceHistory';
const SHEET_FETCH_LOG = 'FetchLog';

// Spreadsheet property key (stored in PropertiesService)
const PROP_SHEET_ID = 'trackingSheetId';
const PROP_ALERT_EMAIL = 'alertEmail';
const PROP_ALERT_THRESHOLD = 'alertThresholdPercent';
const PROP_ALERTS_ENABLED = 'alertsEnabled';

// Fetch settings
const MAX_FETCH_PER_RUN = 30;
const FETCH_TIMEOUT_MS = 10000;
const RETRY_COUNT = 2;
const RETRY_BASE_DELAY_MS = 1000;

// Data retention
const PRICE_HISTORY_RETENTION_DAYS = 90;
const FETCH_LOG_RETENTION_DAYS = 30;

// Trigger interval
const TRIGGER_INTERVAL_HOURS = 4;
const TRIGGER_HANDLER_FUNCTION = 'runScheduledFetch';

// Price display
const COLOR_PRICE_INCREASE = '#FFCDD2'; // light red
const COLOR_PRICE_DECREASE = '#C8E6C9'; // light green
const COLOR_PRICE_UNCHANGED = '#F5F5F5'; // light gray
const COLOR_HEADER = '#1565C0';          // dark blue
const COLOR_HEADER_TEXT = '#FFFFFF';      // white

// Default competitors for Florida gift basket market
const DEFAULT_COMPETITORS = [
  {
    id: 'edible_arrangements',
    name: 'Edible Arrangements',
    category: 'national',
    baseUrl: 'https://www.ediblearrangements.com',
    productUrls: [
      'https://www.ediblearrangements.com/fruit-gifts/chocolate-dipped-fruit-box-5370',
      'https://www.ediblearrangements.com/fruit-gifts/confetti-berry-cupcakes-5542',
      'https://www.ediblearrangements.com/fruit-gifts/celebration-dipped-fruit-5169'
    ],
    cssSelectors: {
      priceClass: '.product-price',
      nameClass: '.product-name'
    },
    active: true,
    notes: 'National chain, 50+ FL locations'
  },
  {
    id: '1800baskets',
    name: '1-800-Baskets.com',
    category: 'national',
    baseUrl: 'https://www.1800baskets.com',
    productUrls: [
      'https://www.1800baskets.com/gourmet-gift-baskets/premier-favorites-basket-104942',
      'https://www.1800baskets.com/gourmet-gift-baskets/wine-country-bounty-basket-104965',
      'https://www.1800baskets.com/gourmet-gift-baskets/snack-attack-gift-basket-176381'
    ],
    cssSelectors: {
      priceClass: '.product-price-amount',
      nameClass: '.product-detail-title'
    },
    active: true,
    notes: '1-800-Flowers family brand'
  },
  {
    id: 'harry_and_david',
    name: 'Harry & David',
    category: 'national',
    baseUrl: 'https://www.harryanddavid.com',
    productUrls: [
      'https://www.harryanddavid.com/h/gift-baskets/deluxe-favorites-gift-basket',
      'https://www.harryanddavid.com/h/gift-baskets/classic-favorites-gift-basket',
      'https://www.harryanddavid.com/h/fruit-gifts/premium-pears-fruit-gift'
    ],
    cssSelectors: {
      priceClass: '.price-sales',
      nameClass: '.product-name'
    },
    active: true,
    notes: 'National, ships to FL'
  },
  {
    id: 'orlando_gift_baskets',
    name: 'Orlando Gift Baskets',
    category: 'local',
    baseUrl: 'https://www.orlandogiftbaskets.com',
    productUrls: [
      'https://www.orlandogiftbaskets.com/product/florida-sunshine-basket/',
      'https://www.orlandogiftbaskets.com/product/gourmet-snack-basket/',
      'https://www.orlandogiftbaskets.com/product/wine-cheese-gift-basket/'
    ],
    cssSelectors: {
      priceClass: '.woocommerce-Price-amount',
      nameClass: '.product_title'
    },
    active: true,
    notes: 'Local Central FL business'
  },
  {
    id: 'joyces_baskets',
    name: "Joyce's Baskets",
    category: 'local',
    baseUrl: 'https://www.joycesbaskets.com',
    productUrls: [
      'https://www.joycesbaskets.com/product/tropical-fruit-basket/',
      'https://www.joycesbaskets.com/product/gourmet-gift-tower/',
      'https://www.joycesbaskets.com/product/spa-relaxation-basket/'
    ],
    cssSelectors: {
      priceClass: '.product-price',
      nameClass: '.product-title'
    },
    active: true,
    notes: 'Local Miami business'
  }
];

/**
 * Returns the list of competitors, merging defaults with any user customizations
 * stored in the Competitors sheet.
 */
function getCompetitors() {
  try {
    const sheetCompetitors = getCompetitorConfig();
    if (sheetCompetitors && sheetCompetitors.length > 0) {
      return sheetCompetitors;
    }
  } catch (e) {
    // Sheet not set up yet, use defaults
  }
  return DEFAULT_COMPETITORS;
}

/**
 * Returns only active competitors.
 */
function getActiveCompetitors() {
  return getCompetitors().filter(c => c.active);
}
