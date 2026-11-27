const DIMENSIONS = 64;
const EMBEDDING_MODEL = 'local-token-hash-v1';

function tokens(text) {
  return String(text || '').toLowerCase().match(/[a-z0-9]+/g) || [];
}

function embed(text) {
  const vector = Array(DIMENSIONS).fill(0);
  for (const token of tokens(text)) {
    let hash = 0;
    for (let index = 0; index < token.length; index += 1) hash = ((hash << 5) - hash + token.charCodeAt(index)) | 0;
    vector[Math.abs(hash) % DIMENSIONS] += 1;
  }
  const magnitude = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0));
  return magnitude ? vector.map((value) => Number((value / magnitude).toFixed(8))) : vector;
}

function cosineSimilarity(left, right) {
  if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) return 0;
  return left.reduce((sum, value, index) => sum + value * right[index], 0);
}

module.exports = { embed, cosineSimilarity, DIMENSIONS, EMBEDDING_MODEL };
