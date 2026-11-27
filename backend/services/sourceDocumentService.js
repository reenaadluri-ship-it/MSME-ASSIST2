const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const { randomUUID } = require('node:crypto');
const KnowledgeChunk = require('../models/KnowledgeChunk');
const RagDocument = require('../models/RagDocument');
const { buildKnowledgeChunks } = require('../engines/documentIngestionEngine');

const SOURCE_ROOT = path.join(process.cwd(), 'rag');
const DOMAIN_STORAGE = {
  government_schemes: path.join(SOURCE_ROOT, 'government', 'documents'),
  sustainability: path.join(SOURCE_ROOT, 'sustainability', 'documents')
};

function normalizeDomain(domain) {
  const value = String(domain || '').trim().toLowerCase();
  if (value === 'government_scheme' || value === 'government_schemes') return 'government_schemes';
  if (value === 'sustainability_guidance' || value === 'sustainability') return 'sustainability';
  return 'government_schemes';
}

function safeToken(value, fallback = 'document') {
  const text = String(value || '').trim();
  const normalized = (text || fallback).replace(/[^a-z0-9]+/gi, '-').replace(/^-+|-+$/g, '').toLowerCase();
  return normalized || fallback;
}

function computeDocumentHash(data) {
  return crypto.createHash('sha256').update(Buffer.isBuffer(data) ? data : Buffer.from(String(data || ''))).digest('hex');
}

function buildSourceDocumentRecord({
  documentId,
  documentTitle,
  domain,
  pipeline,
  source,
  sourceUrl,
  issuingAuthority,
  fileBuffer,
  status = 'active',
  verificationStatus = 'unverified',
  lastVerifiedAt = null,
  metadata = {},
  fileName
}) {
  const normalizedDomain = normalizeDomain(domain);
  const resolvedPipeline = String(pipeline || (normalizedDomain === 'government_schemes' ? 'government_scheme' : 'sustainability_guidance')).trim();
  const safeDocumentId = String(documentId || sourceUrl || source || randomUUID()).trim();
  const safeTitle = String(documentTitle || 'document').trim() || 'document';
  const storageDirectory = DOMAIN_STORAGE[normalizedDomain] || DOMAIN_STORAGE.government_schemes;
  const resolvedFileName = String(fileName || `${safeToken(safeTitle)}-${safeToken(safeDocumentId)}.pdf`).trim();
  const storagePath = path.join(storageDirectory, resolvedFileName);

  return {
    documentId: safeDocumentId,
    documentTitle: safeTitle,
    domain: normalizedDomain,
    pipeline: resolvedPipeline,
    source: String(source || sourceUrl || 'Official source').trim(),
    sourceUrl: sourceUrl || null,
    issuingAuthority: issuingAuthority || null,
    fileName: resolvedFileName,
    storageDirectory: path.relative(process.cwd(), storageDirectory).replace(/\\/g, '/'),
    storagePath: path.relative(process.cwd(), storagePath).replace(/\\/g, '/'),
    contentHash: computeDocumentHash(fileBuffer),
    version: 1,
    status,
    verificationStatus,
    lastVerifiedAt,
    metadata: metadata || {}
  };
}

async function persistSourceDocument({ fileBuffer, metadata = {}, originalName = 'source.pdf', syncChunks = false }) {
  if (!Buffer.isBuffer(fileBuffer) || fileBuffer.length === 0) {
    throw Object.assign(new Error('The source document is empty.'), { code: 'EMPTY_DOCUMENT', status: 400 });
  }
  const sourceMetadata = { ...metadata, source: metadata.source || metadata.sourceUrl || 'Official source' };
  const domain = normalizeDomain(sourceMetadata.domain);
  const documentId = String(sourceMetadata.documentId || sourceMetadata.sourceUrl || sourceMetadata.source || originalName || randomUUID()).trim();
  const documentRecord = buildSourceDocumentRecord({
    documentId,
    documentTitle: sourceMetadata.documentTitle || sourceMetadata.title || originalName,
    domain,
    pipeline: sourceMetadata.pipeline,
    source: sourceMetadata.source,
    sourceUrl: sourceMetadata.sourceUrl,
    issuingAuthority: sourceMetadata.issuingAuthority,
    fileBuffer,
    status: 'active',
    verificationStatus: sourceMetadata.verificationStatus || 'unverified',
    lastVerifiedAt: sourceMetadata.lastVerifiedAt || null,
    metadata: sourceMetadata,
    fileName: sourceMetadata.fileName || undefined
  });

  await fs.mkdir(path.dirname(path.join(process.cwd(), documentRecord.storagePath)), { recursive: true });
  await fs.writeFile(path.join(process.cwd(), documentRecord.storagePath), fileBuffer);

  const existingDocument = await RagDocument.findOne({ documentId: documentRecord.documentId }).lean();
  const hasChanged = !existingDocument || existingDocument.contentHash !== documentRecord.contentHash;
  const nextVersion = existingDocument ? (existingDocument.version || 1) + (hasChanged ? 1 : 0) : 1;

  const payload = {
    ...documentRecord,
    version: nextVersion,
    status: hasChanged ? 'updated' : 'active',
    lastCheckedAt: new Date(),
    lastVerifiedAt: sourceMetadata.lastVerifiedAt || new Date(),
    metadata: sourceMetadata
  };

  if (hasChanged && syncChunks) {
    const chunks = await buildKnowledgeChunks(fileBuffer, {
      documentId: documentRecord.documentId,
      documentTitle: documentRecord.documentTitle,
      domain: documentRecord.domain,
      pipeline: documentRecord.pipeline,
      source: documentRecord.source,
      sourceUrl: documentRecord.sourceUrl,
      issuingAuthority: documentRecord.issuingAuthority,
      date: sourceMetadata.date,
      verificationStatus: documentRecord.verificationStatus,
      lastVerifiedAt: payload.lastVerifiedAt
    });
    await KnowledgeChunk.deleteMany({ documentId: documentRecord.documentId });
    await KnowledgeChunk.insertMany(chunks, { ordered: true });
  }

  const savedDocument = await RagDocument.findOneAndUpdate(
    { documentId: documentRecord.documentId },
    { $set: payload },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );

  return {
    document: savedDocument,
    changed: hasChanged,
    storagePath: documentRecord.storagePath,
    documentId: documentRecord.documentId,
    version: nextVersion,
    chunkCount: hasChanged ? (await KnowledgeChunk.countDocuments({ documentId: documentRecord.documentId })) : (await KnowledgeChunk.countDocuments({ documentId: documentRecord.documentId }))
  };
}

async function checkSourceDocument(documentId) {
  const document = await RagDocument.findOne({ documentId }).lean();
  if (!document) {
    throw Object.assign(new Error('Source document not found.'), { status: 404, code: 'DOCUMENT_NOT_FOUND' });
  }

  const absolutePath = path.join(process.cwd(), document.storagePath || '');
  try {
    await fs.access(absolutePath);
  } catch {
    await RagDocument.updateOne({ documentId }, { $set: { status: 'missing', lastCheckedAt: new Date() } });
    return { documentId, status: 'missing', changed: false, version: document.version || 1 };
  }

  const fileBuffer = await fs.readFile(absolutePath);
  const currentHash = computeDocumentHash(fileBuffer);
  const changed = currentHash !== document.contentHash;
  const nextVersion = changed ? (document.version || 1) + 1 : document.version || 1;

  if (changed) {
    const chunks = await buildKnowledgeChunks(fileBuffer, {
      documentId: document.documentId,
      documentTitle: document.documentTitle,
      domain: document.domain,
      pipeline: document.pipeline,
      source: document.source,
      sourceUrl: document.sourceUrl,
      issuingAuthority: document.issuingAuthority,
      verificationStatus: document.verificationStatus || 'verified',
      lastVerifiedAt: new Date()
    });
    await KnowledgeChunk.deleteMany({ documentId: document.documentId });
    if (chunks.length) {
      await KnowledgeChunk.insertMany(chunks, { ordered: true });
    }
  }

  const updatedDocument = await RagDocument.findOneAndUpdate(
    { documentId },
    {
      $set: {
        contentHash: currentHash,
        status: changed ? 'updated' : 'active',
        version: nextVersion,
        lastCheckedAt: new Date(),
        lastVerifiedAt: new Date(),
        verificationStatus: changed ? 'verified' : (document.verificationStatus || 'verified')
      }
    },
    { new: true }
  );

  return {
    documentId,
    status: updatedDocument.status,
    changed,
    version: updatedDocument.version,
    storagePath: updatedDocument.storagePath,
    contentHash: updatedDocument.contentHash,
    chunkCount: await KnowledgeChunk.countDocuments({ documentId })
  };
}

async function scanTrackedDocuments() {
  const documents = await RagDocument.find({ status: { $ne: 'archived' } }).lean();
  const results = [];
  for (const document of documents) {
    try {
      results.push(await checkSourceDocument(document.documentId));
    } catch (error) {
      results.push({ documentId: document.documentId, status: 'error', changed: false, error: { code: error.code || 'DOCUMENT_CHECK_FAILED', message: error.message } });
    }
  }
  return results;
}

let monitorTimer = null;

function startSourceMonitor({ intervalMs = 24 * 60 * 60 * 1000 } = {}) {
  if (process.env.RAG_SOURCE_MONITOR_DISABLED === 'true') return null;
  if (monitorTimer) return monitorTimer;
  scanTrackedDocuments().catch((error) => console.error('[SOURCE_MONITOR]', error.message));
  monitorTimer = setInterval(() => {
    scanTrackedDocuments().catch((error) => console.error('[SOURCE_MONITOR]', error.message));
  }, Number(intervalMs) || (24 * 60 * 60 * 1000));
  return monitorTimer;
}

function stopSourceMonitor() {
  if (monitorTimer) {
    clearInterval(monitorTimer);
    monitorTimer = null;
  }
  return true;
}

module.exports = {
  SOURCE_ROOT,
  DOMAIN_STORAGE,
  normalizeDomain,
  safeToken,
  computeDocumentHash,
  buildSourceDocumentRecord,
  persistSourceDocument,
  checkSourceDocument,
  scanTrackedDocuments,
  startSourceMonitor,
  stopSourceMonitor
};
