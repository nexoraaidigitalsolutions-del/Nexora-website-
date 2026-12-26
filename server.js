import 'dotenv/config';
import express from 'express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import Database from 'better-sqlite3';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const port = Number(process.env.PORT || 3000);
const isProd = process.env.NODE_ENV === 'production';
const jwtSecret = process.env.JWT_SECRET;
if (!jwtSecret || jwtSecret.length < 32) {
  console.error('Set JWT_SECRET to a random secret of at least 32 characters in .env');
  process.exit(1);
}

const dbPath = path.resolve(__dirname, process.env.DATABASE_PATH || './data/nexora.sqlite');
fs.mkdirSync(path.dirname(dbPath), { recursive: true });
const db = new Database(dbPath);
db.pragma('journal_mode = WAL');
db.exec(`
CREATE TABLE IF NOT EXISTS leads (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL, phone TEXT NOT NULL, service TEXT NOT NULL,
  language TEXT NOT NULL DEFAULT 'Telugu', call_consent INTEGER NOT NULL DEFAULT 0,
  consent_at TEXT, status TEXT NOT NULL DEFAULT 'New', source TEXT DEFAULT 'Website',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS calls (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  lead_id INTEGER NOT NULL, provider_call_id TEXT, status TEXT NOT NULL,
  created_at TEXT NOT NULL, FOREIGN KEY(lead_id) REFERENCES leads(id)
);
`);

app.set('trust proxy', isProd ? 1 : false);
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: '30kb' }));
app.use(cookieParser());
app.use((req,res,next)=>{
  const blocked = ['/data','/integrations','/server.js','/package.json','/README.txt'];
  if (blocked.some(prefix => req.path === prefix || req.path.startsWith(prefix + '/'))) return res.sendStatus(404);
  next();
});
app.use(express.static(__dirname, { index: 'index.html', extensions: ['html'] }));

const leadLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 8, standardHeaders: 'draft-7', legacyHeaders: false });
const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 8, standardHeaders: 'draft-7', legacyHeaders: false });
const callLimiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: 15, standardHeaders: 'draft-7', legacyHeaders: false });

const now = () => new Date().toISOString();
const normalizePhone = (raw) => {
  let s = String(raw || '').replace(/[^\d+]/g, '');
  if (/^\d{10}$/.test(s)) s = '+91' + s;
  if (!/^\+[1-9]\d{7,14}$/.test(s)) return null;
  return s;
};
const clean = (v, max=120) => String(v ?? '').trim().slice(0,max);
const adminToken = (req) => {
  const token = req.cookies.nexora_admin;
  if (!token) return null;
  try { return jwt.verify(token, jwtSecret); } catch { return null; }
};
function requireAdmin(req,res,next) {
  const payload = adminToken(req);
  if (!payload || payload.role !== 'admin') return res.status(401).json({error:'Please sign in again.'});
  req.admin = payload;
  next();
}
async function appendGoogleSheet(lead) {
  const url = process.env.GOOGLE_SHEETS_WEBHOOK_URL;
  const secret = process.env.GOOGLE_SHEETS_WEBHOOK_SECRET;
  if (!url || !secret) return;
  try {
    await fetch(url, {method:'POST',headers:{'Content-Type':'application/json','X-Nexora-Secret':secret},
      body:JSON.stringify({secret,event:'lead.created',lead}),signal:AbortSignal.timeout(8000)});
  } catch (e) { console.error('Google Sheets sync failed:', e.message); }
}

app.get('/api/config', (_req,res) => res.json({
  whatsappNumber: (process.env.WHATSAPP_BUSINESS_NUMBER || '').replace(/\D/g,'')
}));
app.get('/api/health', (_req,res) => res.json({ok:true, service:'Nexora API'}));

app.post('/api/leads', leadLimiter, async (req,res) => {
  const name=clean(req.body?.name,80), phone=normalizePhone(req.body?.phone);
  const service=clean(req.body?.service,80), language=clean(req.body?.language,20);
  const consent=req.body?.callConsent === true;
  if (!name || !phone || !service || !['Telugu','English','Hindi'].includes(language) || !consent)
    return res.status(400).json({error:'Please provide valid details and agree to the callback consent.'});
  const created=now();
  const result=db.prepare(`INSERT INTO leads(name,phone,service,language,call_consent,consent_at,created_at)
    VALUES(?,?,?,?,1,?,?)`).run(name,phone,service,language,created,created);
  const lead={id:Number(result.lastInsertRowid),name,phone,service,language,callConsent:true,consentAt:created,createdAt:created,status:'New'};
  await appendGoogleSheet(lead);
  res.status(201).json({ok:true,leadId:lead.id});
});

app.post('/api/admin/login', authLimiter, async (req,res) => {
  const username=clean(req.body?.username,80);
  const password=String(req.body?.password || '');
  const hash=process.env.ADMIN_PASSWORD_HASH || '';
  if (!process.env.ADMIN_USERNAME || !hash || username !== process.env.ADMIN_USERNAME ||
      !(await bcrypt.compare(password,hash))) return res.status(401).json({error:'Invalid username or password.'});
  const token=jwt.sign({role:'admin',sub:username},jwtSecret,{expiresIn:'8h'});
  res.cookie('nexora_admin',token,{httpOnly:true,secure:isProd,sameSite:'strict',maxAge:8*60*60*1000,path:'/'});
  res.json({ok:true});
});
app.get('/api/admin/me',requireAdmin,(_req,res)=>res.json({ok:true,username:process.env.ADMIN_USERNAME}));
app.post('/api/admin/logout',requireAdmin,(_req,res)=>{res.clearCookie('nexora_admin',{httpOnly:true,secure:isProd,sameSite:'strict',path:'/'});res.json({ok:true});});

app.get('/api/admin/leads',requireAdmin,(_req,res)=>{
  const leads=db.prepare(`SELECT l.*, (SELECT c.status FROM calls c WHERE c.lead_id=l.id ORDER BY c.id DESC LIMIT 1) AS last_call_status,
    (SELECT c.provider_call_id FROM calls c WHERE c.lead_id=l.id ORDER BY c.id DESC LIMIT 1) AS last_call_id
    FROM leads l ORDER BY l.id DESC LIMIT 500`).all();
  res.json({leads:leads.map(x=>({...x,call_consent:Boolean(x.call_consent)}))});
});
app.patch('/api/admin/leads/:id',requireAdmin,(req,res)=>{
  const id=Number(req.params.id), status=clean(req.body?.status,30);
  if(!Number.isInteger(id)||!['New','Contacted','Qualified','Follow-up','Converted','Do not call'].includes(status))
    return res.status(400).json({error:'Invalid lead status.'});
  db.prepare('UPDATE leads SET status=? WHERE id=?').run(status,id);
  res.json({ok:true});
});

app.post('/api/admin/call/:id',requireAdmin,callLimiter,async(req,res)=>{
  const id=Number(req.params.id);
  const lead=db.prepare('SELECT * FROM leads WHERE id=?').get(id);
  if(!lead) return res.status(404).json({error:'Lead not found.'});
  if(!lead.call_consent || lead.status==='Do not call') return res.status(403).json({error:'This lead has no valid call consent or has opted out.'});
  if(!process.env.VAPI_API_KEY||!process.env.VAPI_ASSISTANT_ID||!process.env.VAPI_PHONE_NUMBER_ID)
    return res.status(503).json({error:'Outbound calling is not configured. Add Vapi credentials and an outbound-enabled imported number to .env.'});
  try {
    const response=await fetch('https://api.vapi.ai/call',{method:'POST',
      headers:{'Authorization':`Bearer ${process.env.VAPI_API_KEY}`,'Content-Type':'application/json'},
      body:JSON.stringify({
        assistantId:process.env.VAPI_ASSISTANT_ID,
        phoneNumberId:process.env.VAPI_PHONE_NUMBER_ID,
        customer:{number:lead.phone,name:lead.name},
        assistantOverrides:{variableValues:{customerName:lead.name,serviceInterest:lead.service,preferredLanguage:lead.language}}
      }),signal:AbortSignal.timeout(20000)});
    const data=await response.json().catch(()=>({}));
    if(!response.ok) return res.status(502).json({error:data.message||data.error||'Voice provider rejected the call request.'});
    db.prepare('INSERT INTO calls(lead_id,provider_call_id,status,created_at) VALUES(?,?,?,?)')
      .run(id,data.id||null,'initiated',now());
    db.prepare("UPDATE leads SET status='Contacted' WHERE id=?").run(id);
    res.status(202).json({ok:true,callId:data.id,status:'initiated'});
  } catch(e) { res.status(502).json({error:'Could not reach the voice provider. '+e.message}); }
});

app.post('/api/admin/whatsapp/:id',requireAdmin,async(req,res)=>{
  const id=Number(req.params.id), lead=db.prepare('SELECT * FROM leads WHERE id=?').get(id);
  if(!lead) return res.status(404).json({error:'Lead not found.'});
  if(!process.env.WHATSAPP_PHONE_NUMBER_ID||!process.env.WHATSAPP_ACCESS_TOKEN)
    return res.status(503).json({error:'WhatsApp Cloud API is not configured.'});
  const graph=process.env.WHATSAPP_GRAPH_VERSION||'v23.0';
  const template=process.env.WHATSAPP_TEMPLATE_NAME;
  if(!template) return res.status(503).json({error:'Set an approved WhatsApp template name in .env before sending business-initiated messages.'});
  const lang=process.env.WHATSAPP_TEMPLATE_LANGUAGE||'en';
  const url=`https://graph.facebook.com/${graph}/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`;
  try{
    const response=await fetch(url,{method:'POST',headers:{Authorization:`Bearer ${process.env.WHATSAPP_ACCESS_TOKEN}`,'Content-Type':'application/json'},
      body:JSON.stringify({messaging_product:'whatsapp',to:lead.phone.replace('+',''),type:'template',
        template:{name:template,language:{code:lang},components:[{type:'body',parameters:[{type:'text',text:lead.name},{type:'text',text:lead.service}]}]}}),
      signal:AbortSignal.timeout(15000)});
    const data=await response.json().catch(()=>({}));
    if(!response.ok) return res.status(502).json({error:data.error?.message||'WhatsApp rejected the message.'});
    res.json({ok:true,messageId:data.messages?.[0]?.id||null});
  }catch(e){res.status(502).json({error:'Could not reach WhatsApp. '+e.message});}
});

app.get('/admin',(_req,res)=>res.sendFile(path.join(__dirname,'admin-dashboard.html')));
app.get('/api/admin/calls',requireAdmin,(_req,res)=>{
  res.json({calls:db.prepare(`SELECT c.*,l.name,l.phone,l.service FROM calls c JOIN leads l ON l.id=c.lead_id ORDER BY c.id DESC LIMIT 100`).all()});
});

app.listen(port,()=>console.log(`Nexora server running at http://localhost:${port}`));
