require('dotenv').config();
const fs = require('node:fs');
const crypto = require('node:crypto');
const path = require('node:path');
const mongoose = require('mongoose');
const RagDocument = require('./backend/models/RagDocument');
const KnowledgeChunk = require('./backend/models/KnowledgeChunk');
const { retrieveKnowledgeFromAtlas } = require('./backend/engines/knowledgeEngine');

function toSafeHash(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

async function getRegistryRecord(documentId) {
  const doc = await RagDocument.findOne({ documentId }).lean();
  return doc ? {
    documentId: doc.documentId,
    documentTitle: doc.documentTitle,
    domain: doc.domain,
    sourceUrl: doc.sourceUrl,
    localFilePath: doc.storagePath,
    version: doc.version,
    contentHash: doc.contentHash ? doc.contentHash.slice(0, 12) : null,
    status: doc.status,
    lastCheckedAt: doc.lastCheckedAt,
    lastIngestedAt: doc.createdAt || doc.updatedAt
  } : null;
}

async function getPdfInfo(doc) {
  if (!doc || !doc.localFilePath) return { exists: false };
  const abs = path.join(process.cwd(), doc.localFilePath);
  const exists = fs.existsSync(abs);
  if (!exists) return { exists: false };
  const buffer = fs.readFileSync(abs);
  const pdfText = buffer.toString('latin1');
  const pageMatches = pdfText.match(/\/Type\s*\/Page\b/g) || [];
  return {
    exists: true,
    fileSize: buffer.length,
    sha256: toSafeHash(buffer).slice(0, 12),
    pageCount: pageMatches.length
  };
}

async function getChunkSummary(documentId) {
  const chunks = await KnowledgeChunk.find({ documentId }).lean();
  return {
    count: chunks.length,
    domain: [...new Set(chunks.map((c) => c.domain))],
    pipeline: [...new Set(chunks.map((c) => c.pipeline))],
    documentId: [...new Set(chunks.map((c) => c.documentId))],
    activeCount: chunks.filter((c) => c.active !== false).length,
    inactiveCount: chunks.filter((c) => c.active === false).length,
    pageMetadataCount: chunks.filter((c) => c.page != null && c.page !== '').length,
    sourceMetadataCount: chunks.filter((c) => c.source || c.sourceUrl || c.issuingAuthority).length
  };
}

async function atlasCheck(query, domain) {
  const started = Date.now();
  const results = await retrieveKnowledgeFromAtlas({ model: KnowledgeChunk, query, domain, limit: 3 });
  const elapsed = Date.now() - started;
  return {
    success: Array.isArray(results),
    count: results.length,
    durationMs: elapsed,
    docs: results.map((r) => ({
      documentTitle: r.documentTitle,
      page: r.page,
      domain: r.domain,
      source: r.source,
      score: Number(r.relevanceScore || 0).toFixed(4)
    }))
  };
}

async function runQwenMinimal({ label, evidence, question }) {
  const prompt = `Use only this evidence:\n${evidence}\n\nQuestion: ${question}\nAnswer in 2 sentences.`;
  const start = Date.now();
  const controller = new AbortController();
  const timeoutMs = Number(process.env.QWEN_TIMEOUT_MS || 120000);
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch('http://localhost:11434/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        model: process.env.QWEN_MODEL || 'qwen3:8b',
        stream: false,
        think: false,
        options: { temperature: 0, num_predict: 192 },
        messages: [{ role: 'user', content: prompt }]
      })
    });
    const end = Date.now();
    const text = await response.text();
    const payload = JSON.parse(text || '{}');
    const meta = payload && payload.prompt_eval_count != null ? payload : {};
    return {
      label,
      httpStatus: response.status,
      totalDurationMs: end - start,
      requestStart: new Date(start).toISOString(),
      requestEnd: new Date(end).toISOString(),
      prompt_eval_count: Number(meta.prompt_eval_count || 0),
      prompt_eval_duration: Number(meta.prompt_eval_duration || 0),
      eval_count: Number(meta.eval_count || 0),
      eval_duration: Number(meta.eval_duration || 0),
      done: Boolean(meta.done),
      result: response.ok ? 'ok' : 'error'
    };
  } catch (error) {
    const end = Date.now();
    return {
      label,
      httpStatus: null,
      totalDurationMs: end - start,
      requestStart: new Date(start).toISOString(),
      requestEnd: new Date(end).toISOString(),
      prompt_eval_count: null,
      prompt_eval_duration: null,
      eval_count: null,
      eval_duration: null,
      done: false,
      error: error && error.name ? error.name : 'ERROR'
    };
  } finally {
    clearTimeout(timer);
  }
}

(async () => {
  try {
    await mongoose.connect(process.env.MONGODB_URI);

    const startupDoc = await getRegistryRecord('startup-india-official');
    const beeDoc = await getRegistryRecord('bee-guidelines-official');
    const startupPdf = await getPdfInfo(startupDoc);
    const beePdf = await getPdfInfo(beeDoc);
    const startupChunks = await getChunkSummary('startup-india-official');
    const beeChunks = await getChunkSummary('bee-guidelines-official');

    const startupAtlas = await atlasCheck('Startup India provides mentorship and funding support to startups', 'government_schemes');
    const beeAtlas = await atlasCheck('What does the Energy Conservation Act say about energy efficiency?', 'sustainability');

    const startupEvidence = (startupAtlas.docs || []).slice(0, 2).map((d) => `${d.documentTitle} (page ${d.page}): ${d.source}`).join('\n');
    const beeEvidence = (beeAtlas.docs || []).slice(0, 2).map((d) => `${d.documentTitle} (page ${d.page}): ${d.source}`).join('\n');

    const startupQwen = await runQwenMinimal({ label: 'startup-india', evidence: startupEvidence, question: 'How does Startup India help early-stage MSMEs?' });
    const beeQwen = await runQwenMinimal({ label: 'bee', evidence: beeEvidence, question: 'What energy efficiency guidance does BEE encourage for MSMEs?' });

    console.log(JSON.stringify({
      startup: {
        registry: startupDoc,
        pdf: startupPdf,
        chunks: startupChunks,
        atlas: startupAtlas,
        qwen: startupQwen
      },
      bee: {
        registry: beeDoc,
        pdf: beePdf,
        chunks: beeChunks,
        atlas: beeAtlas,
        qwen: beeQwen
      }
    }, null, 2));

    await mongoose.disconnect();
  } catch (error) {
    console.error('FINAL_DIAG_ERROR', error && error.stack ? error.stack : error);
    process.exitCode = 1;
  }
})();
