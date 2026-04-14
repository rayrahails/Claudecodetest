/**
 * Main entry points for the Competitor Price Tracker add-on.
 */

/**
 * Creates the add-on menu when the document is opened.
 */
function onOpen(e) {
  DocumentApp.getUi()
    .createAddonMenu()
    .addItem('Open Dashboard', 'showSidebar')
    .addSeparator()
    .addItem('Fetch Prices Now', 'menuFetchPrices')
    .addItem('Insert Price Table', 'menuInsertTable')
    .addSeparator()
    .addItem('Setup Tracking Sheet', 'setupTrackingSheet')
    .addItem('Manage Triggers', 'menuManageTriggers')
    .addToUi();
}

/**
 * Runs when the add-on is installed.
 */
function onInstall(e) {
  onOpen(e);
}

/**
 * Opens the sidebar dashboard.
 */
function showSidebar() {
  const html = HtmlService.createHtmlOutputFromFile('Sidebar')
    .setTitle('Competitor Price Tracker')
    .setWidth(300);
  DocumentApp.getUi().showSidebar(html);
}

/**
 * Menu action: Fetch prices for all active competitors.
 */
function menuFetchPrices() {
  const ui = DocumentApp.getUi();
  try {
    const results = fetchAllCompetitorPrices();
    const successCount = results.filter(r => r.success).length;
    const totalProducts = results.reduce((sum, r) => sum + r.productCount, 0);
    ui.alert(
      'Fetch Complete',
      successCount + ' of ' + results.length + ' competitors fetched successfully.\n' +
      totalProducts + ' product prices recorded.',
      ui.ButtonSet.OK
    );
  } catch (e) {
    ui.alert('Error', 'Failed to fetch prices: ' + e.message, ui.ButtonSet.OK);
  }
}

/**
 * Menu action: Insert or update the price comparison table in the document.
 */
function menuInsertTable() {
  const ui = DocumentApp.getUi();
  try {
    insertPriceTable();
    ui.alert('Success', 'Price comparison table has been inserted/updated.', ui.ButtonSet.OK);
  } catch (e) {
    ui.alert('Error', 'Failed to insert table: ' + e.message, ui.ButtonSet.OK);
  }
}

/**
 * Menu action: Show trigger management info.
 */
function menuManageTriggers() {
  const ui = DocumentApp.getUi();
  const triggers = listActiveTriggers();

  if (triggers.length === 0) {
    const response = ui.alert(
      'No Active Triggers',
      'No scheduled triggers are active. Would you like to create one that fetches prices every ' +
      TRIGGER_INTERVAL_HOURS + ' hours?',
      ui.ButtonSet.YES_NO
    );
    if (response === ui.Button.YES) {
      createScheduledTrigger();
      ui.alert('Success', 'Scheduled trigger created. Prices will be fetched every ' +
        TRIGGER_INTERVAL_HOURS + ' hours.', ui.ButtonSet.OK);
    }
  } else {
    const response = ui.alert(
      'Active Triggers',
      'You have ' + triggers.length + ' active trigger(s).\n\n' +
      'Would you like to remove all scheduled triggers?',
      ui.ButtonSet.YES_NO
    );
    if (response === ui.Button.YES) {
      deleteScheduledTrigger();
      ui.alert('Success', 'All scheduled triggers have been removed.', ui.ButtonSet.OK);
    }
  }
}

/**
 * Sets up the backing Google Sheet for price tracking data (menu version with UI dialogs).
 */
function setupTrackingSheet() {
  const ui = DocumentApp.getUi();
  const props = PropertiesService.getUserProperties();
  const existingId = props.getProperty(PROP_SHEET_ID);

  if (existingId) {
    try {
      const existing = SpreadsheetApp.openById(existingId);
      const response = ui.alert(
        'Tracking Sheet Exists',
        'A tracking sheet is already configured:\n"' + existing.getName() + '"\n\n' +
        'Would you like to keep using it?',
        ui.ButtonSet.YES_NO
      );
      if (response === ui.Button.YES) {
        return;
      }
    } catch (e) {
      // Sheet was deleted or inaccessible, proceed to create new one
    }
  }

  const ss = createTrackingSheet_();

  ui.alert(
    'Setup Complete',
    'Tracking spreadsheet created: "' + ss.getName() + '"\n\n' +
    'You can find it in your Google Drive. Default competitors have been added.\n' +
    'Use "Fetch Prices Now" to start tracking.',
    ui.ButtonSet.OK
  );
}

/**
 * Sets up the backing Google Sheet (non-interactive version for sidebar calls).
 * Returns a status object instead of showing UI dialogs.
 */
function setupTrackingSheetSilent() {
  const props = PropertiesService.getUserProperties();
  const existingId = props.getProperty(PROP_SHEET_ID);

  if (existingId) {
    try {
      const existing = SpreadsheetApp.openById(existingId);
      return { success: true, message: 'Tracking sheet already configured: "' + existing.getName() + '"' };
    } catch (e) {
      // Sheet was deleted or inaccessible, create a new one
    }
  }

  const ss = createTrackingSheet_();
  return { success: true, message: 'Tracking spreadsheet created: "' + ss.getName() + '"' };
}

/**
 * Internal: creates the spreadsheet, initializes sheets, seeds competitors.
 */
function createTrackingSheet_() {
  const props = PropertiesService.getUserProperties();
  const docName = DocumentApp.getActiveDocument().getName();
  const ss = SpreadsheetApp.create('Price Tracker - ' + docName);

  props.setProperty(PROP_SHEET_ID, ss.getId());
  initializeSheets(ss);
  seedDefaultCompetitors(ss);

  return ss;
}

/**
 * Seeds the default competitors into the Competitors sheet.
 */
function seedDefaultCompetitors(ss) {
  const sheet = ss.getSheetByName(SHEET_COMPETITORS);
  if (!sheet) return;

  DEFAULT_COMPETITORS.forEach(comp => {
    sheet.appendRow([
      comp.id,
      comp.name,
      comp.category,
      comp.baseUrl,
      JSON.stringify(comp.productUrls),
      JSON.stringify(comp.cssSelectors),
      comp.active,
      comp.notes
    ]);
  });
}

/**
 * Returns sidebar data for the dashboard (called from client-side JS).
 */
function getSidebarData() {
  try {
    const competitors = getActiveCompetitors();
    const summary = buildSummary();
    const triggers = listActiveTriggers();

    return {
      competitors: summary.competitors || [],
      totalCompetitors: competitors.length,
      totalChanges: summary.totalChanges || 0,
      lastFetch: summary.lastFetch ? formatDate(summary.lastFetch) : 'Never',
      triggersActive: triggers.length > 0,
      error: null
    };
  } catch (e) {
    return {
      competitors: [],
      totalCompetitors: 0,
      totalChanges: 0,
      lastFetch: 'Never',
      triggersActive: false,
      error: e.message
    };
  }
}
