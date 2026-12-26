/**
 * Nexora Google Sheets receiver.
 * Create a Google Sheet with a tab named Leads, then paste this into Extensions > Apps Script.
 * Deploy as a Web App: Execute as Me; access Anyone (the shared secret protects the endpoint).
 * Put the deployment URL and same secret in GOOGLE_SHEETS_WEBHOOK_URL / GOOGLE_SHEETS_WEBHOOK_SECRET.
 */
const SHEET_NAME = 'Leads';
function doPost(e) {
  try {
    const payload = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    const expected = PropertiesService.getScriptProperties().getProperty('NEXORA_WEBHOOK_SECRET');
    if (!expected || payload.secret !== expected) {
      return ContentService.createTextOutput(JSON.stringify({ ok: false, error: 'Unauthorized' }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    const lead = payload.lead || {};
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    let sheet = ss.getSheetByName(SHEET_NAME);
    if (!sheet) sheet = ss.insertSheet(SHEET_NAME);
    if (sheet.getLastRow() === 0) {
      sheet.appendRow(['Lead ID','Created At','Name','Phone','Service','Language','Call Consent','Status']);
    }
    if (payload.event === 'lead.created') {
      sheet.appendRow([lead.id,lead.createdAt,lead.name,lead.phone,lead.service,lead.language,lead.callConsent ? 'Yes' : 'No',lead.status]);
    }
    return ContentService.createTextOutput(JSON.stringify({ ok: true }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ ok: false, error: String(err) }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}
