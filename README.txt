NEXORA DIGITAL STUDIO — WEBSITE + AI CALLING STARTER (v2)

WHAT IS INCLUDED
- index.html: existing agency site retained, refreshed with a navy/electric-blue visual layer.
- demos/: four existing portfolio demo pages retained.
- admin-dashboard.html: private lead dashboard at /admin with sign-in, lead search, status updates, AI call and WhatsApp actions.
- server.js: Express backend, SQLite lead store, secure admin cookie, Vapi outbound call endpoint, optional Google Sheets and WhatsApp Cloud API.
- integrations/google-apps-script.gs: Google Sheets receiver.
- integrations/VAPI_ASSISTANT_PROMPT.md: starting prompt for a multilingual outbound assistant.
- admin-dashboard-demo.html: original visual-only demo retained for reference.

IMPORTANT STATUS
This is an implementation-ready integration scaffold, not a live connected service. Calls/messages will only work after you create provider accounts, complete any required KYC, configure real secrets in .env, deploy the backend over HTTPS, and test with numbers you control. No API keys, phone numbers, accounts, or paid services are included.

REQUIREMENTS
- Node.js 20 or later (Node 22 LTS recommended).
- Hosting that supports a persistent Node process and persistent disk for SQLite.
- A Vapi account plus an imported outbound-enabled phone number from a supported telephony provider. Vapi's free Vapi-provided numbers support inbound only; outbound calls require an imported number. Check whether your chosen telephony provider can lawfully provision an India-capable number for your use case.
- Optional Meta WhatsApp Cloud API setup and approved message template.
- Optional Google Sheet + Apps Script deployment.

RUN LOCALLY
1. Extract this folder.
2. Open a terminal in this folder.
3. Run: npm install
4. Copy .env.example to .env.
5. Generate an admin password hash:
   node -e "require('bcryptjs').hash('Choose-A-Strong-Password',12).then(console.log)"
   Put the resulting hash in ADMIN_PASSWORD_HASH. Set ADMIN_USERNAME.
6. Generate a long random JWT secret (at least 32 characters) and set JWT_SECRET.
7. Run: npm start
8. Open http://localhost:3000 and admin at http://localhost:3000/admin.

VAPI OUTBOUND CALLING
1. Create a Vapi assistant using integrations/VAPI_ASSISTANT_PROMPT.md. Configure its speech recognition and voice for Telugu, English and Hindi, then test each language.
2. Import a phone number from a supported provider into Vapi. Do not use a free Vapi number for outbound calling; the Vapi docs say those are inbound-only.
3. Copy the Vapi private API key, assistant ID and imported phone-number ID into VAPI_API_KEY, VAPI_ASSISTANT_ID and VAPI_PHONE_NUMBER_ID.
4. Restart the server. A lead must submit the callback consent checkbox. Sign in at /admin and press "Call with AI" for that lead.
5. Start by testing only on your own/authorized test numbers. Check call logs and cost before any limited pilot.

GOOGLE SHEETS
1. Create a Google Sheet and open Extensions > Apps Script.
2. Paste integrations/google-apps-script.gs.
3. In Apps Script Project Settings > Script Properties, add NEXORA_WEBHOOK_SECRET with a long random value.
4. Deploy > New deployment > Web app; execute as your account and allow access to Anyone. The endpoint validates the shared secret in the POST body.
5. Copy the deployment URL to GOOGLE_SHEETS_WEBHOOK_URL and the same secret to GOOGLE_SHEETS_WEBHOOK_SECRET in .env.
6. New website callback requests are appended to the Leads tab. Keep the Apps Script URL and secret private.

WHATSAPP
1. Set up Meta WhatsApp Cloud API and complete required business verification/phone setup.
2. Set WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_ACCESS_TOKEN, WHATSAPP_BUSINESS_NUMBER and WHATSAPP_GRAPH_VERSION in .env.
3. Create and get approval for a WhatsApp message template with exactly two body variables: {{1}} for the customer's name and {{2}} for the service. Set WHATSAPP_TEMPLATE_NAME and WHATSAPP_TEMPLATE_LANGUAGE.
4. The dashboard sends that approved template to the selected lead. For business-initiated conversations, use an approved template and follow Meta's current messaging rules. Do not use this to send unsolicited bulk messages.
5. Website WhatsApp link uses WHATSAPP_BUSINESS_NUMBER when configured.

ENVIRONMENT VARIABLES
See .env.example. Never place provider private keys in index.html or any browser JavaScript. Keep .env out of Git and public ZIPs.

SECURITY / PRODUCTION CHECKLIST
- Deploy only over HTTPS.
- Use a strong unique admin password and JWT secret; keep secrets in your host's secret manager.
- Use persistent disk for ./data/nexora.sqlite and back it up securely.
- Add an explicit privacy notice and retention policy before collecting real customer details.
- Keep callback consent timestamp; honor opt-outs and maintain a do-not-call suppression list.
- Confirm applicable Indian telecom, DND, commercial-calling, consent, and provider rules before placing outbound calls. For bulk/promotional calling, get legal/compliance guidance and required registrations/approvals. Do not call scraped or purchased lists.
- Add CAPTCHA or equivalent bot protection before opening the public lead form widely.
- Restrict admin access; this starter uses one admin account and an eight-hour HttpOnly cookie. For multiple staff, add roles and audit logs.
- WhatsApp template sending requires a valid approved template and may be subject to Meta's 24-hour customer-service window and other policy requirements.
- Check all prices, contact details, service claims, privacy text and links before launch.

VAPI REFERENCE
https://docs.vapi.ai/quickstart/phone
https://docs.vapi.ai/api-reference/calls/create
https://docs.vapi.ai/calls/outbound-calling
