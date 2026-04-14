/**
 * Time-driven trigger management for scheduled price fetching.
 */

/**
 * Creates a time-driven trigger that runs every TRIGGER_INTERVAL_HOURS hours.
 */
function createScheduledTrigger() {
  // Remove any existing triggers first to avoid duplicates
  deleteScheduledTrigger();

  ScriptApp.newTrigger(TRIGGER_HANDLER_FUNCTION)
    .timeBased()
    .everyHours(TRIGGER_INTERVAL_HOURS)
    .create();

  console.log('Created scheduled trigger: every ' + TRIGGER_INTERVAL_HOURS + ' hours');
}

/**
 * Deletes all triggers for the scheduled fetch handler.
 */
function deleteScheduledTrigger() {
  const triggers = ScriptApp.getProjectTriggers();
  let deleted = 0;

  for (const trigger of triggers) {
    if (trigger.getHandlerFunction() === TRIGGER_HANDLER_FUNCTION) {
      ScriptApp.deleteTrigger(trigger);
      deleted++;
    }
  }

  if (deleted > 0) {
    console.log('Deleted ' + deleted + ' scheduled trigger(s)');
  }
}

/**
 * The handler function that runs on each trigger fire.
 * Performs: fetch -> detect changes -> send alerts -> prune old data.
 */
function runScheduledFetch() {
  console.log('Scheduled fetch started at ' + formatDate(now()));

  try {
    // Step 1: Fetch prices for all active competitors
    const results = fetchAllCompetitorPrices();
    const successCount = results.filter(r => r.success).length;
    console.log('Fetched ' + successCount + '/' + results.length + ' competitors');

    // Step 2: Check for price changes and send alerts
    checkAndSendAlerts();

    // Step 3: Prune old data
    pruneAllData();

    console.log('Scheduled fetch completed successfully');
  } catch (e) {
    logError('runScheduledFetch', e);
    console.error('Scheduled fetch failed: ' + e.message);
  }
}

/**
 * Lists all active project triggers for display in the sidebar/menu.
 * Returns an array of trigger info objects.
 */
function listActiveTriggers() {
  const triggers = ScriptApp.getProjectTriggers();
  const triggerInfo = [];

  for (const trigger of triggers) {
    if (trigger.getHandlerFunction() === TRIGGER_HANDLER_FUNCTION) {
      triggerInfo.push({
        id: trigger.getUniqueId(),
        handler: trigger.getHandlerFunction(),
        type: trigger.getEventType().toString(),
        source: trigger.getTriggerSource().toString()
      });
    }
  }

  return triggerInfo;
}

/**
 * Toggles the scheduled trigger on/off. Called from the sidebar.
 */
function toggleTrigger() {
  const triggers = listActiveTriggers();
  if (triggers.length > 0) {
    deleteScheduledTrigger();
    return { active: false, message: 'Scheduled fetching disabled.' };
  } else {
    createScheduledTrigger();
    return { active: true, message: 'Scheduled fetching enabled (every ' + TRIGGER_INTERVAL_HOURS + ' hours).' };
  }
}
