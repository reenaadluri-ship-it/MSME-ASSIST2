const express = require('express');
const multer = require('multer');
const { requireAuth, requireAdmin } = require('../../middleware/auth');
const { ingestDocument, queryKnowledge, listInteractions, searchKnowledge } = require('../controllers/ragController');
const { ingestRagDirectory } = require('../engines/documentIngestionEngine');
const KnowledgeChunk = require('../models/KnowledgeChunk');

const router = express.Router();
router.use(requireAuth);   // all RAG routes require login

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req, file, callback) => callback(null, file.mimetype === 'application/pdf')
});

// ── Public (any logged-in user) ───────────────────────────────────────────────
router.post('/query',   queryKnowledge);
router.get('/history',  listInteractions);
router.get('/search',   searchKnowledge);

// ── Admin only — document ingestion ──────────────────────────────────────────
// Only admin accounts can upload PDFs or trigger directory ingestion.
// This prevents regular users from injecting malicious PDFs into the knowledge base.
router.post('/ingest',           requireAdmin, upload.single('document'), ingestDocument);
router.post('/ingest-directory', requireAdmin, async (req, res, next) => {
  try {
    const force = req.query.force === 'true';
    const results = await ingestRagDirectory(KnowledgeChunk, { force });
    return res.json({
      success: true,
      force,
      summary: { ingested: results.ingested, skipped: results.skipped, failed: results.failed },
      details: results.details
    });
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
