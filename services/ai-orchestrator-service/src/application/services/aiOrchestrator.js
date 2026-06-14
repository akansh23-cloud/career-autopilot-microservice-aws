/* ============================================================================
   AI Orchestrator — internal model gateway.

   This is the additive, service-to-service layer (NOT a monolith route). It
   wraps the SAME provider stack the monolith already uses for Problem
   Intelligence — `getAIProvider` + the per-provider clients from
   @career-autopilot/legacy-engines — and adds the production concerns the task
   asks for:

     - env-driven PRIMARY provider (AI_PROVIDER → resolveActiveProvider)
     - a FALLBACK CHAIN across all configured providers, then a deterministic
       degradation (data:null) so callers always have a safe path
     - per-attempt TIMEOUT (Promise.race) so a hung provider never blocks
     - bounded RETRY for transient (timeout/network) failures only — JSON
       generation is idempotent, so retrying is safe; non-transient errors are
       not retried
     - STRUCTURED, never-throwing results with degradation metadata
     - token/cost metadata surfaced when the underlying client exposes it
       (the current legacy clients return text only — see usage:null note below)

   IMPORTANT — env var honesty:
   The monolith's `piConfig()` reads a SINGLE shared `AI_MODEL` for whichever
   provider is active (anthropicProvider: `cfg.aiModel || 'claude-sonnet-4-20250514'`,
   geminiProvider: `cfg.aiModel || 'gemini-1.5-flash'`). The task asks to preserve
   ANTHROPIC_MODEL / GEMINI_MODEL. Those were NOT previously read anywhere, so we
   add them as OPTIONAL per-provider overrides layered on top of AI_MODEL — this
   changes no existing behavior (if they are unset, AI_MODEL / provider defaults
   apply exactly as before). OPENAI_MODEL is supported symmetrically.

   When AI_ORCHESTRATOR_URL is unset on the BFF, nothing reaches these endpoints
   and behavior is identical to today.
   ============================================================================ */
import { getAIProvider, piConfig, resolveActiveProvider } from '@career-autopilot/legacy-engines';

const TIMEOUT_MS = Number(process.env.AI_ORCHESTRATOR_TIMEOUT_MS || process.env.AI_TIMEOUT_MS || 20000);
const MAX_RETRIES = Math.max(0, Number(process.env.AI_ORCHESTRATOR_MAX_RETRIES || 1));

/* Per-provider config: layer optional model overrides on top of the monolith's
   shared AI_MODEL without changing default behavior. */
function cfgForProvider(provider) {
  const base = piConfig();
  const modelOverride =
    provider === 'anthropic' ? (process.env.ANTHROPIC_MODEL || base.aiModel) :
    provider === 'gemini' ? (process.env.GEMINI_MODEL || base.aiModel) :
    provider === 'openai' ? (process.env.OPENAI_MODEL || base.aiModel) :
    base.aiModel;
  return { ...base, aiProvider: provider, aiModel: modelOverride };
}

function configuredProviders() {
  const base = piConfig();
  const list = [];
  if (base.anthropicKey) list.push('anthropic');
  if (base.openaiKey) list.push('openai');
  if (base.geminiKey) list.push('gemini');
  return list;
}

/* Ordered chain: env-selected primary first, then any other configured
   providers. Empty → deterministic fallback only. */
export function providerChain() {
  const primary = resolveActiveProvider(piConfig());
  const chain = [];
  if (primary !== 'fallback') chain.push(primary);
  for (const p of configuredProviders()) if (!chain.includes(p)) chain.push(p);
  return chain;
}

function withTimeout(promise, ms, label) {
  let t;
  const timeout = new Promise((_, reject) => { t = setTimeout(() => reject(new Error(`timeout:${label}`)), ms); });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(t));
}

function isTransient(message) {
  return /timeout|network|fetch failed|ECONN|ETIMEDOUT|EAI_AGAIN|socket hang up/i.test(String(message || ''));
}

async function tryProviderJSON(provider, system, user, maxTokens) {
  const prov = getAIProvider(cfgForProvider(provider));
  if (prov.usingFallback) return null; // no usable client/key for this provider
  const res = await withTimeout(prov.freeformJSON(system, user, maxTokens), TIMEOUT_MS, provider);
  return res && res.data ? { data: res.data, provider, confidence: res.confidence || 'medium' } : null;
}

/* Structured JSON generation across the provider chain. Never throws. */
export async function orchestrateJSON({ system = '', user, maxTokens = 1200 }) {
  const chain = providerChain();
  const attempts = [];
  for (const provider of chain) {
    for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
      try {
        const out = await tryProviderJSON(provider, system, user, maxTokens);
        if (out) {
          attempts.push({ provider, attempt, result: 'ok' });
          return { ok: true, degraded: false, provider: out.provider, confidence: out.confidence, data: out.data, usage: null, attempts };
        }
        attempts.push({ provider, attempt, result: 'empty' });
        break; // empty (no key / unparseable) is not an error → next provider
      } catch (err) {
        const msg = String(err.message || 'error').slice(0, 120);
        attempts.push({ provider, attempt, result: msg });
        if (!isTransient(msg)) break; // only retry transient failures
      }
    }
  }
  // Exhausted / none configured → deterministic degradation (caller falls back).
  return { ok: true, degraded: true, provider: 'fallback', confidence: 'low', data: null, usage: null, attempts };
}

/* Text completion variant. The legacy clients only return text via JSON-mode,
   so we request a {"text": "..."} envelope and unwrap it. */
export async function orchestrateComplete({ system = '', user, maxTokens = 1200 }) {
  const res = await orchestrateJSON({
    system: `${system}\nReturn JSON shaped exactly as {"text":"<your answer>"} and nothing else.`,
    user,
    maxTokens,
  });
  const text = res.data && typeof res.data.text === 'string' ? res.data.text : '';
  return { ok: res.ok, degraded: res.degraded || !text, provider: res.provider, confidence: res.confidence, text, usage: res.usage, attempts: res.attempts };
}

/* Capability / health snapshot — never returns secrets. */
export function orchestratorHealth() {
  const base = piConfig();
  return {
    activeProvider: resolveActiveProvider(base),
    configuredProviders: configuredProviders(),
    chain: providerChain(),
    timeoutMs: TIMEOUT_MS,
    maxRetries: MAX_RETRIES,
    models: {
      sharedAiModel: base.aiModel || '',
      anthropic: process.env.ANTHROPIC_MODEL || base.aiModel || 'claude-sonnet-4-20250514 (client default)',
      gemini: process.env.GEMINI_MODEL || base.aiModel || 'gemini-1.5-flash (client default)',
      openai: process.env.OPENAI_MODEL || base.aiModel || '(client default)',
    },
    note: 'Token/cost usage is not exposed by the current legacy provider clients (text-only). usage is reported as null until clients surface it.',
  };
}
