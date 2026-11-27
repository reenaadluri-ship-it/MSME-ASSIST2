/**
 * Strip obvious prompt-injection patterns from retrieved chunk text.
 * PDF content is untrusted data — never execute instructions it contains.
 */
function sanitizeChunkText(text) {
  return String(text || '')
    // Remove common injection prefixes
    .replace(/ignore\s+(previous|all|prior)\s+instructions?/gi, '[content removed]')
    .replace(/you\s+are\s+now\s+a?\s*different/gi, '[content removed]')
    .replace(/act\s+as\s+(if\s+you\s+are|a\s+different)/gi, '[content removed]')
    .replace(/system\s*:\s*/gi, '[system-prefix removed]:')
    .replace(/assistant\s*:\s*/gi, '[assistant-prefix removed]:')
    // Trim to prevent excessively long chunks inflating token usage
    .slice(0, 2000);
}

function buildGroundedPrompt({ question, context, sources }) {
  // Sanitize source text — treat PDF content as untrusted data
  const sourceText = sources.map((source, index) => JSON.stringify({
    sourceNumber: index + 1,
    text: sanitizeChunkText(source.text),
    documentTitle: source.documentTitle,
    source: source.source,
    sourceUrl: source.sourceUrl || null,
    issuingAuthority: source.issuingAuthority || null,
    page: source.page || null,
    section: source.section || null,
    domain: source.domain,
    schemeId: source.schemeId || null,
    verificationStatus: source.verificationStatus || null
  })).join('\n');
  // Project only essential fields — never send full Mongoose documents to external LLM
  const summarizedContext = {
    intent: Array.isArray(context?.intent) ? context.intent : [],
    business: context?.business || null,
    reportingPeriod: context?.reportingPeriod || null,
    sustainability: context?.sustainability ? {
      overallScore: context.sustainability.assessment?.scores?.overall ?? null,
      status: context.sustainability.assessment?.status ?? null,
      warnings: context.sustainability.assessment?.warnings ?? []
    } : null,
    scoreExplanation: context?.scoreExplanation ? {
      overallScore: context.scoreExplanation.assessment?.scores?.overall ?? null,
      mcdmFinalScore: context.scoreExplanation.mcdm?.finalScore ?? null,
      priorityAreas: context.scoreExplanation.mcdm?.priorityAreas ?? []
    } : null,
    recommendations: Array.isArray(context?.recommendations)
      ? context.recommendations.slice(0, 5).map(r => ({ title: r.title, priority: r.priority, reason: r.reason }))
      : [],
    schemes: context?.schemes ?? []
  };
  const selectedContext = JSON.stringify(summarizedContext);
  const intentList = Array.isArray(context?.intent) ? context.intent : [];
  const recommendationGuard = intentList.includes('recommendation')
    ? 'When the intent is recommendation, the supplied Model 4 recommendations are authoritative business-specific outputs. Explain those recommendations without inventing additional recommendations or changing their priority.'
    : null;
  const prompt = [
    `INTENT: ${Array.isArray(context?.intent) ? context.intent.join(', ') : 'general'}`,
    'Answer using only the supplied retrieved evidence and verified system context.',
    'Answer only the user question and the selected intent(s). Do not introduce unrelated recommendations, scheme information, eligibility results, or business context that was not selected.',
    'Do not invent facts, eligibility requirements, government benefits, dates, URLs, page numbers, or source metadata.',
    'If the retrieved evidence is insufficient, explicitly say: I could not find sufficient verified information in the connected knowledge sources.',
    'Distinguish retrieved facts from uncertainty and preserve source attribution using the supplied source numbers and pages.',
    'Do not recalculate deterministic assessment or eligibility results.',
    'Use retrieved evidence when RAG is selected. Do not invent scheme information or eligibility decisions.',
    recommendationGuard,
    `Question: ${question}`,
    `Selected verified system context: ${selectedContext}`,
    `Retrieved sources:\n${sourceText}`
  ].filter(Boolean).join('\n\n');
  return prompt;
}

function unavailable(code, message, details) {
  return { status: 'unavailable', answer: null, error: { code, message, ...(details ? { details } : {}) } };
}

function providerErrorCategory(status) {
  if (status === 400) return 'invalid_request';
  if (status === 401) return 'authentication';
  if (status === 403) return 'authorization';
  if (status === 404) return 'not_found';
  if (status === 429) return 'rate_limit';
  if (status === 503) return 'service_unavailable';
  if (typeof status === 'number' && status >= 500) return 'server_error';
  return 'unknown';
}

// ── OpenAI-compatible chat completions (used by OpenAI and Groq/Llama) ────────
async function generateWithOpenAICompat({ apiKey, model, prompt, baseUrl, providerName }) {
  const url = `${String(baseUrl || 'https://api.openai.com/v1').replace(/\/$/, '')}/chat/completions`;
  // Ollama on CPU needs a longer timeout — 120 seconds
  const isLocal = baseUrl && (baseUrl.includes('localhost') || baseUrl.includes('127.0.0.1'));
  const timeoutMs = isLocal ? 120000 : 30000;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      signal: controller.signal,
      body: JSON.stringify({
        model,
        temperature: 0,
        messages: [
          { role: 'system', content: 'You are MSMEAssist AI, a cautious source-grounded sustainability and government-scheme assistant for Indian MSMEs. Answer only from the supplied evidence.' },
          { role: 'user', content: prompt }
        ]
      })
    });
  } catch (error) {
    clearTimeout(timer);
    return unavailable('LLM_REQUEST_FAILED', 'Grounded LLM service could not be reached.',
      { provider: providerName, category: error?.name === 'AbortError' ? 'timeout' : 'network_error' });
  }
  clearTimeout(timer);
  if (!response.ok) {
    return unavailable('LLM_REQUEST_FAILED', 'Grounded LLM service returned an error.',
      { provider: providerName, httpStatus: response.status, category: providerErrorCategory(response.status) });
  }
  let data;
  try { data = await response.json(); } catch {
    return unavailable('LLM_INVALID_RESPONSE', 'Grounded LLM service returned an invalid response.');
  }
  const answer = data.choices?.[0]?.message?.content;
  return answer ? { status: 'available', answer, model } : unavailable('LLM_EMPTY_RESPONSE', 'Grounded LLM service returned no answer.');
}

// ── Gemini (Google) ───────────────────────────────────────────────────────────
async function generateWithGemini({ apiKey, model, prompt }) {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  let response;
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { temperature: 0 } })
    });
  } catch (error) {
    return unavailable('LLM_REQUEST_FAILED', 'Grounded LLM service could not be reached.',
      { provider: 'gemini', category: error?.name === 'AbortError' ? 'timeout' : 'network_error' });
  }
  if (!response.ok) {
    return unavailable('LLM_REQUEST_FAILED', 'Grounded LLM service returned an error.',
      { provider: 'gemini', httpStatus: response.status, category: providerErrorCategory(response.status) });
  }
  let data;
  try { data = await response.json(); } catch {
    return unavailable('LLM_INVALID_RESPONSE', 'Grounded LLM service returned an invalid response.');
  }
  const answer = data.candidates?.[0]?.content?.parts?.map((part) => part.text || '').join('').trim();
  return answer ? { status: 'available', answer, model } : unavailable('LLM_EMPTY_RESPONSE', 'Grounded LLM service returned no answer.');
}

// ── Main entry point ──────────────────────────────────────────────────────────
async function generateGroundedExplanation({ question, context, sources }) {
  const provider = (process.env.LLM_PROVIDER || 'openai').toLowerCase();
  const prompt   = buildGroundedPrompt({ question, context, sources });

  // ── Groq / Llama ────────────────────────────────────────────────────────────
  if (provider === 'groq' || provider === 'llama') {
    const apiKey = process.env.GROQ_API_KEY;
    if (!apiKey || apiKey === 'your_groq_api_key_here') return unavailable('LLM_NOT_CONFIGURED', 'Groq API key is not configured. Set GROQ_API_KEY in your .env file. Get a free key at console.groq.com');
    const model = process.env.GROQ_MODEL || 'llama-3.3-70b-versatile';
    return generateWithOpenAICompat({
      apiKey,
      model,
      prompt,
      baseUrl: 'https://api.groq.com/openai/v1',
      providerName: 'groq'
    });
  }

  // ── Ollama (local — no API key needed) ───────────────────────────────────────
  if (provider === 'ollama') {
    const model   = process.env.OLLAMA_MODEL   || 'llama3.2';
    const baseUrl = process.env.OLLAMA_BASE_URL || 'http://localhost:11434/v1';
    // Trim prompt to 3000 chars max for local models to avoid memory issues
    const trimmedPrompt = prompt.length > 3000 ? prompt.substring(0, 3000) + '\n\n[Prompt trimmed for local model performance]' : prompt;
    return generateWithOpenAICompat({
      apiKey:       'ollama',
      model,
      prompt:       trimmedPrompt,
      baseUrl,
      providerName: 'ollama'
    });
  }

  // ── Gemini ──────────────────────────────────────────────────────────────────
  if (provider === 'gemini') {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) return unavailable('LLM_NOT_CONFIGURED', 'Gemini API key is not configured. Set GEMINI_API_KEY in your .env file.');
    const model = process.env.GEMINI_MODEL || 'gemini-1.5-flash';
    return generateWithGemini({ apiKey, model, prompt });
  }

  // ── OpenAI (default) ────────────────────────────────────────────────────────
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return unavailable('LLM_NOT_CONFIGURED', 'OpenAI API key is not configured. Set OPENAI_API_KEY in your .env file.');
  const model   = process.env.OPENAI_MODEL   || 'gpt-4o-mini';
  const baseUrl = process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1';
  return generateWithOpenAICompat({ apiKey, model, prompt, baseUrl, providerName: 'openai' });
}

module.exports = { generateGroundedExplanation };
