require('dotenv').config();
const fs = require('node:fs');
const crypto = require('node:crypto');
const mongoose = require('mongoose');
const RagDocument = require('./backend/models/RagDocument');
const KnowledgeChunk = require('./backend/models/KnowledgeChunk');
const { retrieveKnowledgeFromAtlas } = require('./backend/engines/knowledgeEngine');

function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

(async () => {
  try {
    await mongoose.connect(process.env.MONGODB_URI);

    const doc = await RagDocument.findOne({
      $or: [
        { documentTitle: /Energy Conservation/i },
        { source: /Bureau of Energy Efficiency|BEE/i },
        { documentId: /bee|energy/i }
      ]
    }).lean();

    console.log('RAG_DOCUMENT', doc ? JSON.stringify({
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
    }, null, 2) : 'MISSING');

    if (!doc) {
      await mongoose.disconnect();
      return;
    }

    const absPath = doc.storagePath ? require('node:path').join(process.cwd(), doc.storagePath) : null;
    const exists = absPath ? fs.existsSync(absPath) : false;
    let fileSize = null;
    let sha = null;
    let pageCount = null;
    if (exists) {
      const buf = fs.readFileSync(absPath);
      fileSize = buf.length;
      sha = sha256(buf);
      try {
        const pdfText = buf.toString('latin1');
        const pageMatches = pdfText.match(/\/Type\s*\/Page\b/g) || [];
        pageCount = pageMatches.length;
      } catch (error) {
        pageCount = null;
      }
    }
    console.log('PDF_FILE', JSON.stringify({ exists, fileSize, sha256: sha ? sha.slice(0, 12) : null, pageCount }, null, 2));

    const chunks = await KnowledgeChunk.find({ documentId: doc.documentId }).lean();
    const chunkSummary = {
      count: chunks.length,
      domains: [...new Set(chunks.map((c) => c.domain))],
      pipelines: [...new Set(chunks.map((c) => c.pipeline))],
      documentIds: [...new Set(chunks.map((c) => c.documentId))],
      activeCount: chunks.filter((c) => c.active !== false).length,
      inactiveCount: chunks.filter((c) => c.active === false).length,
      pageMetadataCount: chunks.filter((c) => c.page != null && c.page !== '').length,
      sourceMetadataCount: chunks.filter((c) => c.source || c.sourceUrl || c.issuingAuthority).length
    };
    console.log('BEE_CHUNKS', JSON.stringify(chunkSummary, null, 2));

    const started = Date.now();
    const results = await retrieveKnowledgeFromAtlas({ model: KnowledgeChunk, query: 'What does the Energy Conservation Act say about energy efficiency?', domain: 'sustainability', limit: 5 });
    const duration = Date.now() - started;
    console.log('ATLAS_RET', JSON.stringify({
      success: Array.isArray(results),
      count: results.length,
      durationMs: duration,
      docs: results.map((r) => ({
        documentTitle: r.documentTitle,
        page: r.page,
        domain: r.domain,
        source: r.source,
        chunkIndex: r.chunkIndex,
        score: Number(r.relevanceScore || 0).toFixed(4)
      }))
    }, null, 2));

    await mongoose.disconnect();
  } catch (error) {
    console.error('DIAG_ERROR', error && error.stack ? error.stack : error);
    process.exitCode = 1;
  }
})();
