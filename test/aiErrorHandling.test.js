const test = require('node:test');
const assert = require('node:assert/strict');

const { mapAssistantErrorMessage } = require('../app.js');
const { normalizeErrorPayload } = require('../backend/controllers/ragController');

test('frontend maps known AI assistant error codes to clear user messages', () => {
  assert.equal(mapAssistantErrorMessage({ status: 401, code: 'AUTHENTICATION_REQUIRED' }), 'Your session has expired. Please log in again.');
  assert.equal(mapAssistantErrorMessage({ status: 403, code: 'FORBIDDEN' }), 'You are not authorized to use this request.');
  assert.equal(mapAssistantErrorMessage({ status: 400, code: 'INVALID_REQUEST' }), 'Please check your question and try again.');
  assert.equal(mapAssistantErrorMessage({ status: 404, code: 'ENDPOINT_NOT_FOUND' }), 'AI Assistant service endpoint is unavailable.');
  assert.equal(mapAssistantErrorMessage({ status: 503, code: 'QWEN_NOT_AVAILABLE' }), 'AI service is not running. Please start the Qwen/Ollama service.');
  assert.equal(mapAssistantErrorMessage({ status: 503, code: 'QWEN_TIMEOUT' }), 'AI service took too long to respond. Please try again.');
  assert.equal(mapAssistantErrorMessage({ status: 503, code: 'QWEN_MODEL_NOT_FOUND' }), 'Configured AI model is not available.');
  assert.equal(mapAssistantErrorMessage({ status: 503, code: 'ATLAS_VECTOR_SEARCH_FAILED' }), 'Knowledge retrieval is temporarily unavailable.');
  assert.equal(mapAssistantErrorMessage({ status: 429, code: 'ATLAS_EMBEDDING_RATE_LIMITED' }), 'Knowledge retrieval is temporarily busy. Please try again shortly.');
  assert.equal(mapAssistantErrorMessage({ status: 503, code: 'ATLAS_VECTOR_SEARCH_RATE_LIMITED' }), 'Knowledge retrieval is temporarily busy. Please try again shortly.');
  assert.equal(mapAssistantErrorMessage({ status: 422, code: 'INSUFFICIENT_EVIDENCE' }), "I couldn't find enough verified information to answer that question.");
  assert.equal(mapAssistantErrorMessage({ status: 500, code: 'UNKNOWN_BACKEND_ERROR' }), 'Something went wrong in the AI Assistant. Please try again.');
  assert.equal(mapAssistantErrorMessage({ type: 'network' }), 'Cannot connect to the AI Assistant service. Please check that the backend is running.');
});

test('backend error payloads stay structured and safe', () => {
  assert.deepEqual(normalizeErrorPayload({ status: 503, code: 'QWEN_TIMEOUT', message: 'The AI Assistant took too long to respond.' }), {
    success: false,
    error: {
      code: 'QWEN_TIMEOUT',
      message: 'The AI Assistant took too long to respond.'
    }
  });

  assert.deepEqual(normalizeErrorPayload({ status: 401, code: 'AUTHENTICATION_REQUIRED', message: 'Your session has expired. Please log in again.' }), {
    success: false,
    error: {
      code: 'AUTHENTICATION_REQUIRED',
      message: 'Your session has expired. Please log in again.'
    }
  });
});
