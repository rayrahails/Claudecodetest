/**
 * Inserts and updates formatted price comparison tables in the Google Doc.
 */

// Bookmark name used to locate previously inserted tables
const TABLE_BOOKMARK = 'COMPETITOR_PRICE_TABLE';
const TABLE_HEADING = 'Competitor Price Comparison';

/**
 * Main function: builds price data and inserts/replaces a table in the active document.
 */
function insertPriceTable() {
  const doc = DocumentApp.getActiveDocument();
  const body = doc.getBody();
  const tableData = buildTableData();

  if (tableData.length <= 1) {
    throw new Error('No price data available. Run "Fetch Prices Now" first.');
  }

  // Try to find and replace existing table
  const existingIndex = findExistingTable(body);

  if (existingIndex !== null) {
    // Remove old heading and table
    removeExistingTableElements(body, existingIndex);
  }

  // Determine insertion point
  let insertIndex;
  if (existingIndex !== null) {
    insertIndex = existingIndex;
  } else {
    // Insert at the cursor position, or at the end of the document
    const cursor = doc.getCursor();
    if (cursor) {
      // Walk up to a direct child of the body section
      let element = cursor.getElement();
      while (element && element.getParent() &&
             element.getParent().getType() !== DocumentApp.ElementType.BODY_SECTION) {
        element = element.getParent();
      }
      try {
        insertIndex = body.getChildIndex(element) + 1;
      } catch (e) {
        insertIndex = body.getNumChildren();
      }
    } else {
      insertIndex = body.getNumChildren();
    }
  }

  // Insert heading
  const heading = body.insertParagraph(insertIndex, TABLE_HEADING);
  heading.setHeading(DocumentApp.ParagraphHeading.HEADING2);
  heading.setAttributes({
    [DocumentApp.Attribute.FOREGROUND_COLOR]: COLOR_HEADER,
    [DocumentApp.Attribute.BOLD]: true
  });

  // Insert timestamp
  const timestamp = body.insertParagraph(insertIndex + 1,
    'Last updated: ' + formatDate(now()));
  timestamp.setAttributes({
    [DocumentApp.Attribute.FONT_SIZE]: 9,
    [DocumentApp.Attribute.FOREGROUND_COLOR]: '#999999',
    [DocumentApp.Attribute.ITALIC]: true
  });

  // Insert table
  const table = body.insertTable(insertIndex + 2, tableData);
  formatTable(table, tableData);

  // Add a bookmark for future identification
  const bookmark = doc.addBookmark(doc.newPosition(heading, 0));
  // Store the bookmark ID so we can find it later
  PropertiesService.getUserProperties().setProperty(TABLE_BOOKMARK, bookmark.getId());
}

/**
 * Builds a 2D array of table data from the latest prices.
 */
function buildTableData() {
  const competitors = getActiveCompetitors();
  const rows = [];

  // Header row
  rows.push(['Competitor', 'Product', 'Current Price', 'Previous Price', 'Change', 'Confidence']);

  for (const comp of competitors) {
    const latestPrices = getLatestPrices(comp.id);

    if (latestPrices.length === 0) {
      rows.push([comp.name, 'No data', '', '', '', '']);
      continue;
    }

    for (let i = 0; i < latestPrices.length; i++) {
      const p = latestPrices[i];
      const changeText = getChangeText(p.priceChange, p.changePercent);

      rows.push([
        i === 0 ? comp.name : '',  // Only show competitor name on first product row
        p.productName || 'Unknown',
        formatCurrency(p.price),
        p.previousPrice ? formatCurrency(p.previousPrice) : '-',
        changeText,
        (p.confidence || 'medium').charAt(0).toUpperCase() + (p.confidence || 'medium').slice(1)
      ]);
    }
  }

  return rows;
}

/**
 * Formats the change amount and percentage as a display string.
 */
function getChangeText(priceChange, changePercent) {
  if (!priceChange || priceChange === 0) return '-';

  const arrow = priceChange > 0 ? '\u25B2' : '\u25BC'; // Unicode triangles
  return arrow + ' ' + formatCurrency(Math.abs(priceChange)) +
    ' (' + formatPercent(changePercent) + ')';
}

/**
 * Applies formatting to the table: header styling, cell colors, borders.
 */
function formatTable(table, data) {
  const numRows = table.getNumRows();
  const numCols = data[0].length;

  // Format header row
  const headerRow = table.getRow(0);
  for (let j = 0; j < numCols; j++) {
    const cell = headerRow.getCell(j);
    cell.setBackgroundColor(COLOR_HEADER);
    cell.getChild(0).asText()
      .setForegroundColor(COLOR_HEADER_TEXT)
      .setBold(true)
      .setFontSize(10);
    cell.setPaddingTop(6);
    cell.setPaddingBottom(6);
    cell.setPaddingLeft(8);
    cell.setPaddingRight(8);
  }

  // Format data rows
  for (let i = 1; i < numRows; i++) {
    const row = table.getRow(i);
    const changeValue = data[i] ? data[i][4] : '';

    for (let j = 0; j < Math.min(numCols, row.getNumCells()); j++) {
      const cell = row.getCell(j);
      cell.setPaddingTop(4);
      cell.setPaddingBottom(4);
      cell.setPaddingLeft(8);
      cell.setPaddingRight(8);

      const text = cell.getChild(0).asText();
      text.setFontSize(9);

      // Color the change column
      if (j === 4 && changeValue && changeValue !== '-') {
        if (changeValue.includes('\u25B2')) {
          // Price increase — red background
          cell.setBackgroundColor(COLOR_PRICE_INCREASE);
          text.setForegroundColor('#C62828');
        } else if (changeValue.includes('\u25BC')) {
          // Price decrease — green background
          cell.setBackgroundColor(COLOR_PRICE_DECREASE);
          text.setForegroundColor('#2E7D32');
        }
      } else {
        cell.setBackgroundColor(i % 2 === 0 ? '#FAFAFA' : '#FFFFFF');
      }

      // Bold the competitor name column
      if (j === 0 && data[i] && data[i][0]) {
        text.setBold(true);
      }

      // Bold current price
      if (j === 2) {
        text.setBold(true);
      }
    }
  }

  // Set column widths
  table.setColumnWidth(0, 120); // Competitor
  table.setColumnWidth(1, 150); // Product
  table.setColumnWidth(2, 80);  // Current Price
  table.setColumnWidth(3, 80);  // Previous Price
  table.setColumnWidth(4, 110); // Change
  table.setColumnWidth(5, 70);  // Confidence
}

/**
 * Finds the index of a previously inserted table using the stored bookmark.
 */
function findExistingTable(body) {
  const bookmarkId = PropertiesService.getUserProperties().getProperty(TABLE_BOOKMARK);
  if (!bookmarkId) return findExistingTableByHeading(body);

  const doc = DocumentApp.getActiveDocument();
  const bookmark = doc.getBookmark(bookmarkId);
  if (!bookmark) return findExistingTableByHeading(body);

  const element = bookmark.getPosition().getElement();
  // Walk up to find the body-level parent
  let parent = element;
  while (parent.getParent() && parent.getParent().getType() !== DocumentApp.ElementType.BODY_SECTION) {
    parent = parent.getParent();
  }

  return body.getChildIndex(parent);
}

/**
 * Fallback: finds the table by looking for the heading text.
 */
function findExistingTableByHeading(body) {
  const numChildren = body.getNumChildren();
  for (let i = 0; i < numChildren; i++) {
    const child = body.getChild(i);
    if (child.getType() === DocumentApp.ElementType.PARAGRAPH) {
      const text = child.asParagraph().getText();
      if (text === TABLE_HEADING) {
        return i;
      }
    }
  }
  return null;
}

/**
 * Removes the heading, timestamp paragraph, and table at the given index.
 * Also cleans up the old bookmark.
 */
function removeExistingTableElements(body, startIndex) {
  // Remove the old bookmark first
  const doc = DocumentApp.getActiveDocument();
  const oldBookmarkId = PropertiesService.getUserProperties().getProperty(TABLE_BOOKMARK);
  if (oldBookmarkId) {
    try {
      const oldBookmark = doc.getBookmark(oldBookmarkId);
      if (oldBookmark) oldBookmark.remove();
    } catch (e) { /* bookmark already gone */ }
    PropertiesService.getUserProperties().deleteProperty(TABLE_BOOKMARK);
  }

  // Remove up to 3 elements: heading, timestamp, table
  const toRemove = [];
  for (let i = startIndex; i < Math.min(startIndex + 3, body.getNumChildren()); i++) {
    const child = body.getChild(i);
    const type = child.getType();
    if (type === DocumentApp.ElementType.PARAGRAPH || type === DocumentApp.ElementType.TABLE) {
      toRemove.push(child);
    }
  }

  // Remove in reverse order to preserve indices
  for (let i = toRemove.length - 1; i >= 0; i--) {
    body.removeChild(toRemove[i]);
  }
}
