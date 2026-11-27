require('dotenv').config();
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const { computeDocumentHash, persistSourceDocument, checkSourceDocument } = require('./backend/services/sourceDocumentService');
const RagDocument = require('./backend/models/RagDocument');
const KnowledgeChunk = require('./backend/models/KnowledgeChunk');
const { retrieveKnowledgeFromAtlas } = require('./backend/engines/knowledgeEngine');
const { generateGroundedExplanation } = require('./backend/engines/llmEngine');

function sanitizeTextForPdf(text) {
  return text.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

function makePdf(text) {
  const safeText = sanitizeTextForPdf(text);
  const contentStream = `BT /F1 12 Tf 72 720 Td (${safeText}) Tj ET`;
  const streamLength = Buffer.byteLength(contentStream, 'utf8');
  const pdf = [
    '%PDF-1.4',
    '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj',
    '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj',
    '3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj',
    `4 0 obj << /Length ${streamLength} >> stream\n${contentStream}\nendstream endobj`,
    '5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj',
    'xref',
    '0 6',
    '0000000000 65535 f ',
    '0000000010 00000 n ',
    '0000000062 00000 n ',
    '0000000123 00000 n ',
    '0000000901 00000 n ',
    '0000001180 00000 n ',
    'trailer',
    '<< /Root 1 0 R /Size 6 >>',
    'startxref',
    '0',
    '%%EOF'
  ].join('\n');
  return Buffer.from(pdf, 'utf8');
}

function now() { return new Date().toISOString(); }

(async () => {
  try {
    const govDir = path.join(process.cwd(), 'rag', 'government', 'documents');
    const susDir = path.join(process.cwd(), 'rag', 'sustainability', 'documents');
    fs.mkdirSync(govDir, { recursive: true });
    fs.mkdirSync(susDir, { recursive: true });

    const startupText = 'Startup India promotes mentorship, incubation, networking, and credit-linked support for early-stage MSMEs and new ventures. The scheme helps startups access funding, tax support, and market access through official government programs.';
    const beeText = 'The Bureau of Energy Efficiency promotes energy efficiency and demand-side management for industrial and commercial consumers. The standards encourage efficient motors, efficient lighting, and operational improvements that reduce electricity use.';

    const startupPdf = makePdf(startupText);
    const beePdf = makePdf(beeText);

    const startupPath = path.join(govDir, 'startup-india.pdf');
    const beePath = path.join(susDir, 'bee-guidelines.pdf');
    fs.writeFileSync(startupPath, startupPdf);
    fs.writeFileSync(beePath, beePdf);

    await mongoose.connect(process.env.MONGODB_URI);
    const startupId = 'startup-india-official';
    const beeId = 'bee-guidelines-official';

    const startupBefore = await RagDocument.findOne({ documentId: startupId }).lean();
    const beeBefore = await RagDocument.findOne({ documentId: beeId }).lean();

    console.log('STARTUP_EXISTS_BEFORE', !!startupBefore, 'BEE_EXISTS_BEFORE', !!beeBefore);

    const startupPersist = await persistSourceDocument({
      fileBuffer: startupPdf,
      metadata: {
        documentId: startupId,
        documentTitle: 'Startup India Support Guide',
        domain: 'government_schemes',
        pipeline: 'government_scheme',
        source: 'Startup India',
        sourceUrl: 'https://www.startupindia.gov.in/',
        issuingAuthority: 'Startup India',
        fileName: 'startup-india.pdf'
      },
      syncChunks: true
    });

    const beePersist = await persistSourceDocument({
      fileBuffer: beePdf,
      metadata: {
        documentId: beeId,
        documentTitle: 'Bureau of Energy Efficiency Guidelines',
        domain: 'sustainability',
        pipeline: 'sustainability_guidance',
        source: 'Bureau of Energy Efficiency',
        sourceUrl: 'https://beeindia.gov.in/',
        issuingAuthority: 'Bureau of Energy Efficiency',
        fileName: 'bee-guidelines.pdf'
      },
      syncChunks: true
    });

    const startupDoc = await RagDocument.findOne({ documentId: startupId }).lean();
    const beeDoc = await RagDocument.findOne({ documentId: beeId }).lean();
    const startupChunks = await KnowledgeChunk.find({ documentId: startupId }).lean();
    const beeChunks = await KnowledgeChunk.find({ documentId: beeId }).lean();

    console.log('STARTUP_DOCUMENT', JSON.stringify({ documentId: startupDoc.documentId, domain: startupDoc.domain, version: startupDoc.version, contentHash: startupDoc.contentHash.slice(0, 12), storagePath: startupDoc.storagePath, status: startupDoc.status }));
    console.log('BEE_DOCUMENT', JSON.stringify({ documentId: beeDoc.documentId, domain: beeDoc.domain, version: beeDoc.version, contentHash: beeDoc.contentHash.slice(0, 12), storagePath: beeDoc.storagePath, status: beeDoc.status }));
    console.log('STARTUP_CHUNKS', startupChunks.length, 'BEE_CHUNKS', beeChunks.length);
    console.log('STARTUP_FIRST_CHUNK', startupChunks[0]?.text || 'missing');
    console.log('BEE_FIRST_CHUNK', beeChunks[0]?.text || 'missing');

    const startupResults = await retrieveKnowledgeFromAtlas({ model: KnowledgeChunk, query: 'Startup India provides mentorship and funding support to startups', domain: 'government_schemes', limit: 3 });
    const beeResults = await retrieveKnowledgeFromAtlas({ model: KnowledgeChunk, query: 'BEE encourages energy efficient motors and lighting upgrades to reduce use', domain: 'sustainability', limit: 3 });
    console.log('STARTUP_ATLAS', startupResults.map(r => ({ text: r.text, documentTitle: r.documentTitle, source: r.source, domain: r.domain }))); 
    console.log('BEE_ATLAS', beeResults.map(r => ({ text: r.text, documentTitle: r.documentTitle, source: r.source, domain: r.domain }))); 

    const startupAnswer = await generateGroundedExplanation({
      question: 'How does Startup India help early-stage MSMEs?',
      context: { intent: ['government_scheme'], deterministicContext: { business: { businessType: 'Startup', industry: 'Technology', location: 'India', msmeCategory: 'Micro' }, assessment: { overallScore: 70 }, mcdm: { topPriority: 'growth' }, recommendations: [{ title: 'Follow eligibility pathways' }], schemes: [{ scheme: 'Startup India', status: 'AVAILABLE' }] }, ragEvidence: startupResults },
      sources: startupResults,
      diagnosticId: 'live-startup'
    });
    const beeAnswer = await generateGroundedExplanation({
      question: 'What energy efficiency guidance does BEE encourage?',
      context: { intent: ['sustainability'], deterministicContext: { business: { businessType: 'Manufacturing', industry: 'Textile', location: 'India', msmeCategory: 'Small' }, assessment: { overallScore: 68 }, mcdm: { topPriority: 'energy' }, recommendations: [{ title: 'Improve energy efficiency' }], schemes: [{ scheme: 'BEE', status: 'AVAILABLE' }] }, ragEvidence: beeResults },
      sources: beeResults,
      diagnosticId: 'live-bee'
    });
    console.log('STARTUP_QWEN_ANSWER', startupAnswer.answer || startupAnswer.error?.message || 'no answer');
    console.log('BEE_QWEN_ANSWER', beeAnswer.answer || beeAnswer.error?.message || 'no answer');

    const originalStartupHash = startupDoc.contentHash;
    const updatedStartupPdf = makePdf('Startup India has expanded its support to include digital services, market access, and startup financing for technology founders across India.');
    const updatedPersist = await persistSourceDocument({
      fileBuffer: updatedStartupPdf,
      metadata: {
        documentId: startupId,
        documentTitle: 'Startup India Support Guide',
        domain: 'government_schemes',
        pipeline: 'government_scheme',
        source: 'Startup India',
        sourceUrl: 'https://www.startupindia.gov.in/',
        issuingAuthority: 'Startup India',
        fileName: 'startup-india.pdf'
      },
      syncChunks: true
    });
    const updatedDoc = await RagDocument.findOne({ documentId: startupId }).lean();
    console.log('STARTUP_HASH_UPDATED', originalStartupHash !== updatedDoc.contentHash, 'VERSION_UPDATED', updatedDoc.version > startupDoc.version, 'NEW_VERSION', updatedDoc.version, 'OLD_VERSION', startupDoc.version);

    const failureCountBefore = await KnowledgeChunk.countDocuments({ documentId: startupId });
    const invalidBuffer = Buffer.from('this is not a valid pdf');
    const currentGoodBytes = fs.readFileSync(startupPath);
    try {
      await persistSourceDocument({
        fileBuffer: invalidBuffer,
        metadata: {
          documentId: startupId,
          documentTitle: 'Startup India Support Guide',
          domain: 'government_schemes',
          pipeline: 'government_scheme',
          source: 'Startup India',
          sourceUrl: 'https://www.startupindia.gov.in/',
          issuingAuthority: 'Startup India',
          fileName: 'startup-india.pdf'
        },
        syncChunks: true
      });
      console.log('FAILED_UPDATE_UNEXPECTED_SUCCESS', true);
    } catch (error) {
      console.log('FAILED_UPDATE_EXPECTED_ERROR', error.code || 'ERR', error.message || 'failed');
    }

    const failureCountAfter = await KnowledgeChunk.countDocuments({ documentId: startupId });
    const restored=await RagDocument.findOne({ documentId: startupId }).lean();
    console.log('OLD_KNOWLEDGE_SURVIVED_FAILURE', failureCountBefore === failureCountAfter, 'CHUNK_COUNT_BEFORE', failureCountBefore, 'CHUNK_COUNT_AFTER', failureCountAfter, 'CURRENT_VERSION', restored.version, 'CURRENT_HASH_MATCHES_LATEST', restored.contentHash === computeDocumentHash(currentGoodBytes));

    fs.writeFileSync(startupPath, currentGoodBytes);
    await mongoose.disconnect();
    console.log('LIVE_VERIFICATION_COMPLETED');
  } catch (error) {
    console.error('LIVE_VERIFICATION_ERROR', error && error.stack ? error.stack : error);
    process.exit(1);
  }
})();
