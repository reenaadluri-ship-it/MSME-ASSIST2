/**
 * documentIngestionEngine.js — v2.0
 *
 * PDF extraction, text cleaning, chunking, and knowledge-chunk building.
 *
 * New in v2:
 *  - computeContentHash()   — SHA-256 hash of document buffer for deduplication
 *  - hasDocumentChanged()   — compare new buffer hash against stored chunk hash
 *  - buildKnowledgeChunks() now embeds contentHash in every chunk so
 *    re-ingestion can skip unchanged documents
 *  - scanRagDirectory()     — discover PDFs in the RAG folder structure
 *  - ingestRagDirectory()   — bulk ingest all PDFs from RAG folders with
 *    hash-based skip-if-unchanged logic and per-document error isolation
 */

const path       = require('node:path');
const fs         = require('node:fs/promises');
const { PDFParse }           = require('pdf-parse');
const { randomUUID, createHash } = require('crypto');

// ── Constants ─────────────────────────────────────────────────────────────────

const DEFAULT_CHUNK_SIZE    = 1800;
const DEFAULT_CHUNK_OVERLAP = 200;
const MAX_DOCUMENT_BYTES    = 15 * 1024 * 1024; // 15 MB (increased for large government PDFs)

// RAG directory layout (relative to project root)
const RAG_DIRS = {
  government_schemes: [
    path.join(process.cwd(), 'RAG', 'government', 'documents'),
    path.join(process.cwd(), 'RAG', 'pmegp')
  ],
  sustainability: [
    path.join(process.cwd(), 'RAG', 'sustainability', 'documents')
  ]
};

// Metadata overrides for known RAG PDFs so ingestion is accurate
const KNOWN_DOCUMENT_METADATA = {
  'pmegp1pdf.pdf': {
    documentTitle: 'PMEGP Scheme Guidelines — Part 1',
    domain: 'government_schemes',
    pipeline: 'government_scheme',
    source: 'KVIC PMEGP Portal',
    sourceUrl: 'https://www.kviconline.gov.in/pmegpeportal/',
    issuingAuthority: 'KVIC / Ministry of MSME',
    schemeId: 'PMEGP',
    verificationStatus: 'unverified'
  },
  'pmegp2.pdf': {
    documentTitle: 'PMEGP Scheme Guidelines — Part 2',
    domain: 'government_schemes',
    pipeline: 'government_scheme',
    source: 'KVIC PMEGP Portal',
    sourceUrl: 'https://www.kviconline.gov.in/pmegpeportal/',
    issuingAuthority: 'KVIC / Ministry of MSME',
    schemeId: 'PMEGP',
    verificationStatus: 'unverified'
  },
  'pmegp3.pdf': {
    documentTitle: 'PMEGP Scheme Guidelines — Part 3',
    domain: 'government_schemes',
    pipeline: 'government_scheme',
    source: 'KVIC PMEGP Portal',
    sourceUrl: 'https://www.kviconline.gov.in/pmegpeportal/',
    issuingAuthority: 'KVIC / Ministry of MSME',
    schemeId: 'PMEGP',
    verificationStatus: 'unverified'
  },
  'startup-india.pdf': {
    documentTitle: 'Startup India — DPIIT Recognition Guidelines',
    domain: 'government_schemes',
    pipeline: 'government_scheme',
    source: 'DPIIT Startup India Portal',
    sourceUrl: 'https://www.startupindia.gov.in/',
    issuingAuthority: 'DPIIT',
    schemeId: 'STARTUP-INDIA-DPIIT',
    verificationStatus: 'unverified'
  },
  'bee-guidelines.pdf': {
    documentTitle: 'Bureau of Energy Efficiency — Energy Efficiency Guidelines',
    domain: 'sustainability',
    pipeline: 'sustainability_guidance',
    source: 'Bureau of Energy Efficiency (BEE), Ministry of Power',
    sourceUrl: 'https://beeindia.gov.in/',
    issuingAuthority: 'Bureau of Energy Efficiency',
    verificationStatus: 'unverified'
  }
};

// ── Text cleaning ─────────────────────────────────────────────────────────────

function cleanText(value) {
  return String(value || '')
    .replace(/-\s*\n\s*/g, '')            // fix hyphenated line breaks
    .replace(/\r/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

// ── Repeated header/footer removal ────────────────────────────────────────────

function removeRepeatedPageLines(pages) {
  const lineCounts = new Map();
  for (const page of pages) {
    const lines = String(page.text || '').split('\n').map((l) => l.trim()).filter(Boolean);
    for (const line of new Set([lines[0], lines[lines.length - 1]].filter(Boolean))) {
      lineCounts.set(line, (lineCounts.get(line) || 0) + 1);
    }
  }
  const repeated = new Set(
    [...lineCounts].filter(([, count]) => count > 1).map(([line]) => line)
  );
  return pages.map((page) => ({
    ...page,
    text: String(page.text || '').split('\n').filter((line) => !repeated.has(line.trim())).join('\n')
  }));
}

// ── Paragraph-aware chunking ──────────────────────────────────────────────────

function chunkPageText(pages, { chunkSize = DEFAULT_CHUNK_SIZE, overlap = DEFAULT_CHUNK_OVERLAP } = {}) {
  const chunks = [];
  let chunkIndex = 0;
  for (const page of pages) {
    const text = cleanText(page.text);
    if (!text) continue;
    const paragraphs = text.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
    let buffer = '';
    const flush = () => {
      if (!buffer) return;
      chunks.push({ text: buffer, page: page.page, section: page.section || null, chunkIndex: chunkIndex++ });
      buffer = '';
    };
    for (const paragraph of paragraphs.length ? paragraphs : [text]) {
      if (buffer && buffer.length + paragraph.length + 1 > chunkSize) flush();
      if (paragraph.length <= chunkSize) {
        buffer = buffer ? `${buffer}\n\n${paragraph}` : paragraph;
        continue;
      }
      flush();
      let start = 0;
      while (start < paragraph.length) {
        const end = Math.min(paragraph.length, start + chunkSize);
        const chunkText = paragraph.slice(start, end).trim();
        if (chunkText) chunks.push({ text: chunkText, page: page.page, section: page.section || null, chunkIndex: chunkIndex++ });
        if (end === paragraph.length) break;
        start = Math.max(0, end - overlap);
      }
    }
    flush();
  }
  return chunks;
}

// ── PDF extraction ─────────────────────────────────────────────────────────────

async function extractPdfPages(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw Object.assign(new Error('The uploaded PDF is empty.'), { code: 'EMPTY_DOCUMENT', status: 400 });
  }
  if (buffer.length > MAX_DOCUMENT_BYTES) {
    throw Object.assign(new Error('The uploaded PDF exceeds the 10 MB limit.'), { code: 'DOCUMENT_TOO_LARGE', status: 413 });
  }
  // Magic-byte validation — first 4 bytes of any PDF must be %PDF
  if (buffer.slice(0, 4).toString('ascii') !== '%PDF') {
    throw Object.assign(new Error('Uploaded file is not a valid PDF document.'), { code: 'INVALID_PDF', status: 400 });
  }
  const parser = new PDFParse({ data: buffer });
  try {
    // 30-second timeout prevents maliciously crafted PDFs from hanging the server
    const parseWithTimeout = Promise.race([
      parser.getText(),
      new Promise((_, reject) =>
        setTimeout(() => reject(Object.assign(new Error('PDF parsing timed out. The document may be malformed.'), { code: 'PDF_TIMEOUT', status: 422 })), 30000)
      )
    ]);
    const result = await parseWithTimeout;
    const rawPages = Array.isArray(result.pages) ? result.pages : [];
    const pages = removeRepeatedPageLines(
      rawPages.map((page, index) => ({ page: index + 1, text: page.text || '', section: null }))
    );
    if (!pages.some((page) => cleanText(page.text))) {
      throw Object.assign(new Error('PDF contains no extractable text; OCR is required.'), { code: 'OCR_REQUIRED', status: 422 });
    }
    return pages;
  } catch (error) {
    if (error.code) throw error;
    throw Object.assign(new Error('Unable to extract text from the PDF.'), { code: 'PDF_EXTRACTION_FAILED', status: 422, cause: error });
  } finally {
    await parser.destroy();
  }
}

// ── Hash-based deduplication ──────────────────────────────────────────────────

/**
 * Compute a SHA-256 hash of a Buffer or string.
 */
function computeContentHash(data) {
  return createHash('sha256')
    .update(Buffer.isBuffer(data) ? data : Buffer.from(String(data || '')))
    .digest('hex');
}

/**
 * Check whether a document buffer differs from what was previously ingested.
 * Compares new buffer hash against contentHash stored in existing KnowledgeChunk.
 *
 * @param {Buffer}  buffer      new document buffer
 * @param {string}  documentId  document identifier used during ingestion
 * @param {object}  ChunkModel  Mongoose KnowledgeChunk model (optional for pure-function tests)
 * @returns {Promise<{changed: boolean, hash: string, existingChunkCount: number}>}
 */
async function hasDocumentChanged(buffer, documentId, ChunkModel) {
  const hash = computeContentHash(buffer);
  if (!ChunkModel || typeof ChunkModel.findOne !== 'function') {
    return { changed: true, hash, existingChunkCount: 0 };
  }
  const existing = await ChunkModel.findOne({ documentId }, { contentHash: 1 });
  if (!existing || !existing.contentHash) {
    const count = await ChunkModel.countDocuments({ documentId });
    return { changed: true, hash, existingChunkCount: count };
  }
  const changed = existing.contentHash !== hash;
  const existingChunkCount = changed ? await ChunkModel.countDocuments({ documentId }) : 0;
  return { changed, hash, existingChunkCount };
}

// ── Main chunk builder ────────────────────────────────────────────────────────

/**
 * Extract pages from a PDF buffer and build KnowledgeChunk documents.
 * Embeds contentHash in every chunk for deduplication on re-ingestion.
 */
async function buildKnowledgeChunks(buffer, metadata, options = {}) {
  const pages = await extractPdfPages(buffer);
  const documentId    = metadata.documentId || randomUUID();
  const contentHash   = computeContentHash(buffer);
  const chunks        = chunkPageText(pages, options);
  return chunks.map((chunk) => ({
    documentId,
    text:           chunk.text,
    documentTitle:  metadata.documentTitle,
    category:       metadata.domain === 'government_schemes' ? 'government_schemes' : 'sustainability',
    domain:         metadata.domain,
    pipeline:       metadata.pipeline,
    source:         metadata.source,
    sourceUrl:      metadata.sourceUrl      || undefined,
    issuingAuthority: metadata.issuingAuthority || undefined,
    schemeId:       metadata.schemeId       || undefined,
    chunkIndex:     chunk.chunkIndex,
    page:           chunk.page,
    section:        chunk.section           || undefined,
    date:           metadata.date           || undefined,
    verificationStatus: metadata.verificationStatus || 'unverified',
    lastVerifiedAt: metadata.lastVerifiedAt || undefined,
    contentHash   // for deduplication
  }));
}

// ── RAG directory scanner ─────────────────────────────────────────────────────

/**
 * Scan configured RAG directories and return a list of PDF file descriptors.
 * Never throws — logs warnings and continues.
 *
 * @returns {Promise<Array<{filePath, fileName, domain, pipeline, metadata}>>}
 */
async function scanRagDirectory() {
  const found = [];
  for (const [domain, dirs] of Object.entries(RAG_DIRS)) {
    for (const dir of dirs) {
      let entries;
      try {
        entries = await fs.readdir(dir);
      } catch {
        // Directory may not exist — skip silently
        continue;
      }
      for (const fileName of entries) {
        if (!fileName.toLowerCase().endsWith('.pdf')) continue;
        const filePath = path.join(dir, fileName);
        const knownMeta = KNOWN_DOCUMENT_METADATA[fileName] || {};
        const pipeline  = domain === 'government_schemes' ? 'government_scheme' : 'sustainability_guidance';
        found.push({
          filePath,
          fileName,
          domain:    knownMeta.domain    || domain,
          pipeline:  knownMeta.pipeline  || pipeline,
          metadata:  {
            documentId:    fileName,                    // stable ID = filename
            documentTitle: knownMeta.documentTitle || fileName.replace(/\.pdf$/i, ''),
            domain:        knownMeta.domain    || domain,
            pipeline:      knownMeta.pipeline  || pipeline,
            source:        knownMeta.source    || 'RAG directory ingestion',
            sourceUrl:     knownMeta.sourceUrl || null,
            issuingAuthority: knownMeta.issuingAuthority || null,
            schemeId:      knownMeta.schemeId  || null,
            verificationStatus: knownMeta.verificationStatus || 'unverified'
          }
        });
      }
    }
  }
  return found;
}

/**
 * Bulk-ingest all PDFs from the RAG directories into a KnowledgeChunk model.
 * Uses hash-based deduplication: unchanged documents are skipped.
 * Per-document errors are logged and isolated — other documents still process.
 *
 * @param {object} ChunkModel  Mongoose KnowledgeChunk model
 * @param {object} options     { force: boolean } — force re-ingest even if unchanged
 * @returns {Promise<object>}  { ingested, skipped, failed, details }
 */
async function ingestRagDirectory(ChunkModel, { force = false } = {}) {
  const files = await scanRagDirectory();
  const results = { ingested: 0, skipped: 0, failed: 0, details: [] };

  for (const file of files) {
    let buffer;
    try {
      buffer = await fs.readFile(file.filePath);
    } catch (readError) {
      results.failed++;
      results.details.push({
        fileName: file.fileName, status: 'error',
        error: { code: 'FILE_READ_FAILED', message: readError.message }
      });
      continue;
    }

    try {
      const { changed, hash, existingChunkCount } = await hasDocumentChanged(
        buffer, file.metadata.documentId, ChunkModel
      );

      if (!changed && !force) {
        results.skipped++;
        results.details.push({
          fileName: file.fileName, status: 'skipped',
          reason: 'Document unchanged (hash match)', existingChunkCount
        });
        continue;
      }

      // Build and (re-)insert chunks
      const chunks = await buildKnowledgeChunks(buffer, file.metadata);
      if (!chunks.length) {
        results.failed++;
        results.details.push({
          fileName: file.fileName, status: 'error',
          error: { code: 'NO_TEXT_CHUNKS', message: 'PDF contained no extractable text.' }
        });
        continue;
      }

      // Delete existing chunks for this document before re-inserting
      await ChunkModel.deleteMany({ documentId: file.metadata.documentId });
      await ChunkModel.insertMany(chunks, { ordered: true });

      results.ingested++;
      results.details.push({
        fileName: file.fileName, status: 'ingested',
        documentId: file.metadata.documentId, chunkCount: chunks.length, hash
      });
    } catch (ingestError) {
      results.failed++;
      results.details.push({
        fileName: file.fileName, status: 'error',
        error: { code: ingestError.code || 'INGEST_FAILED', message: ingestError.message }
      });
    }
  }

  return results;
}

// ── Exports ───────────────────────────────────────────────────────────────────

module.exports = {
  DEFAULT_CHUNK_SIZE,
  DEFAULT_CHUNK_OVERLAP,
  MAX_DOCUMENT_BYTES,
  RAG_DIRS,
  KNOWN_DOCUMENT_METADATA,
  cleanText,
  removeRepeatedPageLines,
  chunkPageText,
  extractPdfPages,
  computeContentHash,
  hasDocumentChanged,
  buildKnowledgeChunks,
  scanRagDirectory,
  ingestRagDirectory
};
