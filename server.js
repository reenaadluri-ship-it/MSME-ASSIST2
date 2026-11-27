require('dotenv').config();
const dns = require('dns');
dns.setServers(['1.1.1.1']);
const path = require('path');
const express = require('express');
const mongoose = require('mongoose');
const cookieParser = require('cookie-parser');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');

const app = express();

// ── Security headers (helmet) ────────────────────────────────────────────────
app.use(helmet({
  contentSecurityPolicy: false, // SPA loads inline scripts — disable strict CSP
  crossOriginEmbedderPolicy: false
}));

// ── Rate limiting ────────────────────────────────────────────────────────────
// In development limits are relaxed so testing is not blocked.
// In production they are strict to prevent abuse.
const isDev = (process.env.NODE_ENV || 'development') === 'development';

// Auth endpoints — prevent brute-force on login/OTP
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,       // 15 minutes
  max: isDev ? 200 : 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Too many requests from this IP. Please try again in 15 minutes.' }
});

// RAG / LLM queries — prevent API cost amplification
const ragLimiter = rateLimit({
  windowMs: 60 * 1000,             // 1 minute
  max: isDev ? 300 : 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Too many AI queries. Please wait a moment and try again.' }
});

// Scheme evaluate — triggers DB writes + RAG retrieval per call
const schemeLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: isDev ? 100 : 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Too many scheme evaluation requests. Please wait and try again.' }
});

app.use(express.json({ limit: '100kb' }));
app.use(cookieParser());
app.use(express.static(__dirname));

// Apply rate limiters before route handlers
app.use('/api/auth', authLimiter);
app.use('/api/rag/query', ragLimiter);
app.use('/api/rag/ingest', ragLimiter);
app.use('/api/schemes/evaluate', schemeLimiter);
app.use('/api/auth', require('./routes/auth'));
app.use('/api/business', require('./routes/business'));
app.use('/api/sustainability', require('./routes/sustainability'));
app.use('/api/assessments', require('./backend/routes/assessment'));
app.use('/api/mcdm', require('./backend/routes/mcdm'));
app.use('/api/recommendations', require('./backend/routes/recommendations'));
app.use('/api/schemes', require('./backend/routes/schemes'));
app.use('/api/rag', require('./backend/routes/rag'));
app.use('/api/workflow', require('./backend/routes/workflow'));
app.use('/api/dashboard', require('./backend/routes/dashboard'));
app.use('/api/analytics', require('./backend/routes/analytics'));
app.use('/api', (req, res) => res.status(404).json({ message: 'API endpoint not found.' }));
app.get('*', (req, res) => res.sendFile(path.join(__dirname, 'index.html')));
app.use((error, req, res, next) => {
  console.error(error);
  if (error.status && error.code) return res.status(error.status).json({ success: false, error: { code: error.code, message: error.message, ...(error.details ? { details: error.details } : {}) } });
  if (error.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ success: false, error: { code: 'DOCUMENT_TOO_LARGE', message: 'The uploaded document exceeds the size limit.' } });
  if (error.code === 'LIMIT_UNEXPECTED_FILE' || error.message === 'Unexpected field') return res.status(400).json({ success: false, error: { code: 'INVALID_UPLOAD', message: 'Upload one PDF document in the document field.' } });
  if (error.name === 'ValidationError') return res.status(400).json({ message: 'Please check the submitted values.' });
  res.status(error.status || 500).json({ message: error.status ? error.message : 'A server error occurred.' });
});

const port = process.env.PORT || 5000;
if (!process.env.MONGODB_URI || !process.env.JWT_SECRET) {
  console.error('Missing MONGODB_URI or JWT_SECRET. Copy .env.example to .env and configure it.');
  process.exit(1);
}
// Minimum JWT_SECRET length check
if (process.env.JWT_SECRET.length < 32) {
  console.error('JWT_SECRET is too short (minimum 32 characters). Use a long random string.');
  process.exit(1);
}
if (process.env.JWT_SECRET === 'replace-with-a-long-random-secret') {
  console.error('JWT_SECRET is still set to the example placeholder. Change it to a real secret.');
  process.exit(1);
}
// Startup LLM key warning
const provider = (process.env.LLM_PROVIDER || 'openai').toLowerCase();
const keyMap = { groq: 'GROQ_API_KEY', llama: 'GROQ_API_KEY', openai: 'OPENAI_API_KEY', gemini: 'GEMINI_API_KEY' };
if (provider === 'ollama') {
  console.log('[info] LLM_PROVIDER=ollama — make sure Ollama is running: ollama serve');
  console.log('[info] If model not downloaded yet: ollama pull ' + (process.env.OLLAMA_MODEL || 'llama3.2'));
} else if (!process.env[keyMap[provider] || 'OPENAI_API_KEY']) {
  console.warn(`[warning] LLM_PROVIDER is "${provider}" but ${keyMap[provider] || 'OPENAI_API_KEY'} is not set. AI assistant will not work until this is configured.`);
}
// ── Ollama reachability check (non-blocking) ─────────────────────────────────
// Warns immediately at startup when LLM_PROVIDER=ollama but the local server
// is not running, so the problem is visible in logs before the first query.
if ((process.env.LLM_PROVIDER || '').toLowerCase() === 'ollama') {
  const ollamaBase = (process.env.OLLAMA_BASE_URL || 'http://localhost:11434/v1').replace(/\/$/, '');
  fetch(`${ollamaBase}/models`, { signal: AbortSignal.timeout(3000) })
    .then((res) => {
      if (res.ok) console.log(`[ollama] Reachable at ${ollamaBase}`);
      else console.warn(`[ollama] Responded with HTTP ${res.status} — AI assistant may not work.`);
    })
    .catch(() => {
      console.warn(`[ollama] ⚠  Not reachable at ${ollamaBase}.`);
      console.warn('[ollama]    Run: ollama serve   (and: ollama pull llama3.2 if not yet downloaded)');
      console.warn('[ollama]    Or switch LLM_PROVIDER=groq and set GROQ_API_KEY in .env for cloud inference.');
    });
}

mongoose.connect(process.env.MONGODB_URI)
  .then(async () => {
    // ── Index migration ──────────────────────────────────────────────────────
    // Drop the old 4-field unique index on SchemeEligibilityResult that used
    // reportingYear + reportingMonth (which are now null, causing E11000 on
    // multi-scheme evaluations). The new index is businessId + schemeKey only.
    try {
      const col = mongoose.connection.collection('schemeeligibilityresults');
      const indexes = await col.indexes();
      const oldIndex = indexes.find(
        (idx) => idx.key && idx.key.schemeKey && idx.key.reportingYear !== undefined
      );
      if (oldIndex) {
        await col.dropIndex(oldIndex.name);
        console.log('[migration] Dropped old SchemeEligibilityResult index:', oldIndex.name);
      }
    } catch (migrationError) {
      // Non-fatal — the new index will be created by Mongoose syncIndexes
      console.warn('[migration] SchemeEligibilityResult index migration skipped:', migrationError.message);
    }
    app.listen(port, () => console.log(`MSMEAssist running at http://localhost:${port}`));
  })
  .catch((error) => { console.error('MongoDB connection failed:', error.message); process.exit(1); });
