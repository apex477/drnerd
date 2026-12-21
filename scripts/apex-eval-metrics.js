'use strict';

// Counters only. Never copy request bodies, tool results or answers into metrics.
const count = n => Number.isSafeInteger(n) && n >= 0 ? n : null;
function total(values) {
  if (!values.length || values.some(n => count(n) === null)) return null;
  return count(values.reduce((sum, n) => sum + n, 0));
}

function tokens(response, provider) {
  if (provider === 'claude') {
    const u = response?.usage;
    const cached = count(u?.cache_read_input_tokens);
    const written = count(u?.cache_creation_input_tokens);
    return {input: total([u?.input_tokens, written, cached]), output: count(u?.output_tokens), cached, written};
  }
  // Gemini prompt tokens already include reads. Keep thinking separate from candidates.
  const u = response?.usageMetadata;
  const input = count(u?.promptTokenCount);
  const cached = count(u?.cachedContentTokenCount);
  return {input, output: count(u?.candidatesTokenCount), thinking: count(u?.thoughtsTokenCount),
    cached: input !== null && cached > input ? null : cached};
}

function accounting(exchanges, provider) {
  const attempts = exchanges.length;
  const usage = exchanges.map(e => tokens(e.response, provider));
  const paired = usage.filter(u => u.input !== null && u.cached !== null);
  const promptTokens = total(paired.map(u => u.input));
  const cachedTokens = total(paired.map(u => u.cached));
  const sum = key => total(usage.map(u => u[key]));
  return {
    attempts,
    retries: exchanges.filter(e => e.kind === 'retry').length,
    toolFollowUps: exchanges.filter(e => e.kind === 'tool-follow-up').length,
    errors: exchanges.filter(e => e.error).length,
    providerMs: total(exchanges.map(e => e.elapsedMs)),
    inputTokens: sum('input'), outputTokens: sum('output'), cachedTokens: sum('cached'),
    ...(provider === 'claude' ? {cacheWriteTokens: sum('written')} : {thinkingTokens: sum('thinking')}),
    pairedUsage: {exchanges: paired.length, promptTokens, cachedTokens,
      cacheShare: promptTokens > 0 && cachedTokens !== null ? cachedTokens / promptTokens : null,
      coverage: attempts ? paired.length / attempts : null}
  };
}

module.exports = { accounting };
