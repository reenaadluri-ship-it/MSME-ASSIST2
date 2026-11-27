require('dotenv').config();
const mongoose = require('mongoose');
const KnowledgeChunk = require('./backend/models/KnowledgeChunk');
const { retrieveKnowledgeFromAtlas } = require('./backend/engines/knowledgeEngine');

async function run() {
  await mongoose.connect(process.env.MONGODB_URI);
  const results = await retrieveKnowledgeFromAtlas({
    model: KnowledgeChunk,
    query: 'Startup India provides mentorship and funding support to startups',
    domain: 'government_schemes',
    limit: 3
  });
  const evidence = results.slice(0, 2).map((r) => `${r.documentTitle} (page ${r.page}): ${String(r.text || '').replace(/\s+/g, ' ').trim().slice(0, 500)}`).join('\n\n');
  const timeoutMs = Number(process.env.QWEN_TIMEOUT_MS || 120000);
  const start = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch('http://localhost:11434/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: process.env.QWEN_MODEL || 'qwen3:8b',
        stream: false,
        think: false,
        options: { temperature: 0, num_predict: 192 },
        messages: [{ role: 'user', content: `Use only this evidence:\n${evidence}\n\nAnswer in 2 sentences: how does Startup India help early-stage MSMEs?` }]
      }),
      signal: controller.signal
    });
    const payload = await response.json();
    const total = Date.now() - start;
    console.log(JSON.stringify({
      retrievalCount: results.length,
      httpStatus: response.status,
      timeoutMs,
      totalDurationMs: total,
      prompt_eval_count: Number(payload.prompt_eval_count || 0),
      prompt_eval_duration: Number(payload.prompt_eval_duration || 0),
      eval_count: Number(payload.eval_count || 0),
      eval_duration: Number(payload.eval_duration || 0),
      done: Boolean(payload.done),
      ok: response.ok
    }, null, 2));
  } catch (error) {
    const total = Date.now() - start;
    console.log(JSON.stringify({
      retrievalCount: results.length,
      httpStatus: null,
      timeoutMs,
      totalDurationMs: total,
      prompt_eval_count: null,
      prompt_eval_duration: null,
      eval_count: null,
      eval_duration: null,
      done: false,
      error: error && error.name ? error.name : 'ERROR'
    }, null, 2));
  } finally {
    clearTimeout(timer);
    await mongoose.disconnect();
  }
}
run();
