"use strict";Object.defineProperty(exports, "__esModule", {value: true}); function _nullishCoalesce(lhs, rhsFn) { if (lhs != null) { return lhs; } else { return rhsFn(); } } async function _asyncNullishCoalesce(lhs, rhsFn) { if (lhs != null) { return lhs; } else { return await rhsFn(); } } function _optionalChain(ops) { let lastAccessLHS = undefined; let value = ops[0]; let i = 1; while (i < ops.length) { const op = ops[i]; const fn = ops[i + 1]; i += 2; if ((op === 'optionalAccess' || op === 'optionalCall') && value == null) { return undefined; } if (op === 'access' || op === 'optionalAccess') { lastAccessLHS = value; value = fn(value); } else if (op === 'call' || op === 'optionalCall') { value = fn((...args) => value.call(lastAccessLHS, ...args)); lastAccessLHS = undefined; } } return value; } var _class; var _class2; var _class3;// src/voice/client-provider.ts
var ClientCloneProvider = (_class = class {
  __init() {this.id = "clone-client"}
  
  
  constructor(opts) {;_class.prototype.__init.call(this);
    this.engine = opts.engine;
    this.speaker = opts.speaker;
  }
  async isAvailable() {
    return Boolean(this.engine) && Array.isArray(_optionalChain([this, 'access', _ => _.speaker, 'optionalAccess', _2 => _2.data])) && this.speaker.data.length > 0;
  }
  async unavailableReason() {
    if (await this.isAvailable()) return null;
    return "On-device clone engine or speaker embedding not provided.";
  }
  async synthesize(req) {
    const result = await this.engine.synthesize({
      text: req.text,
      speaker: this.speaker,
      ...req.speed !== void 0 ? { speed: req.speed } : {},
      ...req.signal ? { signal: req.signal } : {}
    });
    return {
      engineId: this.id,
      cloned: true,
      pcm: result.pcm,
      sampleRate: result.sampleRate,
      durationMs: result.durationMs,
      wordTimestamps: _nullishCoalesce(result.wordTimestamps, () => ( []))
    };
  }
}, _class);

// src/voice/resolve.ts
function rank(provider) {
  if (provider.id === "clone-client") return 0;
  if (provider.id === "clone-server") return 1;
  return 2;
}
async function getEngineUnavailableReason(providers) {
  const clone = providers.filter((p) => p.id === "clone-client" || p.id === "clone-server");
  if (clone.length === 0) return "No clone provider configured.";
  const reasons = [];
  for (const p of clone) {
    if (await p.isAvailable()) return null;
    reasons.push(`${p.id}: ${await _asyncNullishCoalesce(await p.unavailableReason(), async () => ( "unavailable"))}`);
  }
  return `Cloning unavailable \u2014 ${reasons.join("; ")}`;
}
async function resolveNarrationEngine(options) {
  const { voiceId, fallback } = options;
  const preferClone = _nullishCoalesce(options.preferClone, () => ( true));
  if (preferClone) {
    const ordered = [...options.providers].sort((a, b) => rank(a) - rank(b));
    for (const provider of ordered) {
      if (await provider.isAvailable()) {
        return wrap(provider, { voiceId, cloned: true, fallbackReason: null });
      }
    }
  }
  const reason = preferClone ? await getEngineUnavailableReason(options.providers) : "Cloning skipped for this voice.";
  if (fallback && await fallback.isAvailable()) {
    return wrap(fallback, { voiceId, cloned: false, fallbackReason: reason });
  }
  const fallbackReason = await _asyncNullishCoalesce(await _asyncNullishCoalesce(reason, async () => ( await _optionalChain([fallback, 'optionalAccess', _3 => _3.unavailableReason, 'call', _4 => _4()]))), async () => ( "No narration engine available."));
  return {
    engineId: "fallback",
    cloned: false,
    fallbackReason,
    voiceId,
    synthesize: async () => {
      throw new Error(fallbackReason);
    }
  };
}
function wrap(provider, meta) {
  return {
    engineId: provider.id,
    cloned: meta.cloned,
    fallbackReason: meta.fallbackReason,
    voiceId: meta.voiceId,
    synthesize: (req) => provider.synthesize(req)
  };
}

// src/voice/http.ts
var VoiceApiError = class extends Error {
  constructor(message, status, code) {
    super(message);
    this.status = status;
    this.code = code;
    this.name = "VoiceApiError";
  }
  
  
};
var Http = class {
  
  
  
  
  constructor(opts) {
    this.apiKey = opts.apiKey;
    this.baseUrl = opts.baseUrl.replace(/\/+$/, "");
    this.fetchFn = _nullishCoalesce(opts.fetchFn, () => ( globalThis.fetch));
    this.timeoutMs = _nullishCoalesce(opts.timeoutMs, () => ( 6e4));
    if (typeof this.fetchFn !== "function") {
      throw new VoiceApiError("No fetch implementation available", 0, "no_fetch");
    }
  }
  async postJson(path, body, signal) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    const composite = composeSignals(controller.signal, signal);
    try {
      const res = await this.fetchFn(`${this.baseUrl}${path}`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify(body),
        signal: composite
      });
      if (!res.ok) throw await toError(res);
      return await res.json();
    } catch (err) {
      if (controller.signal.aborted && !(_nullishCoalesce(_optionalChain([signal, 'optionalAccess', _5 => _5.aborted]), () => ( false)))) {
        throw new VoiceApiError(`Request timed out after ${this.timeoutMs}ms`, 408, "timeout");
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }
};
async function toError(res) {
  let message = `Request failed with ${res.status}`;
  let code;
  try {
    const body = await res.json();
    if (typeof body.error === "string") message = body.error;
    else if (_optionalChain([body, 'access', _6 => _6.error, 'optionalAccess', _7 => _7.message])) message = body.error.message;
    code = _nullishCoalesce((typeof body.error === "object" ? body.error.code : void 0), () => ( body.code));
  } catch (e) {
  }
  return new VoiceApiError(message, res.status, code);
}
function composeSignals(a, b) {
  if (!b) return a;
  if (typeof AbortSignal.any === "function") {
    return AbortSignal.any([a, b]);
  }
  const controller = new AbortController();
  const onAbort = () => controller.abort();
  a.addEventListener("abort", onAbort, { once: true });
  b.addEventListener("abort", onAbort, { once: true });
  return controller.signal;
}

// src/voice/server-provider.ts
var ServerCloneProvider = (_class2 = class {
  __init2() {this.id = "clone-server"}
  
  
  constructor(opts) {;_class2.prototype.__init2.call(this);
    this.voiceId = opts.voiceId;
    this.http = new Http({
      apiKey: opts.apiKey,
      baseUrl: _nullishCoalesce(opts.baseUrl, () => ( "https://api.builderforce.ai")),
      ...opts.fetchFn ? { fetchFn: opts.fetchFn } : {},
      ...opts.timeoutMs ? { timeoutMs: opts.timeoutMs } : {}
    });
  }
  async isAvailable() {
    return Boolean(this.voiceId);
  }
  async unavailableReason() {
    return this.voiceId ? null : "No voice id configured for server synthesis.";
  }
  async synthesize(req) {
    const body = { text: req.text };
    if (req.speed !== void 0) body.speed = req.speed;
    if (req.language !== void 0) body.language = req.language;
    const res = await this.http.postJson(
      `/api/studio/voice-clones/${encodeURIComponent(this.voiceId)}/synthesize`,
      body,
      req.signal
    );
    return {
      engineId: this.id,
      cloned: true,
      audioUrl: res.audioUrl,
      audioKey: res.audioKey,
      durationMs: res.durationMs,
      wordTimestamps: _nullishCoalesce(res.wordTimestamps, () => ( []))
    };
  }
}, _class2);
function isEntitlementError(err) {
  return err instanceof VoiceApiError && (err.status === 402 || err.status === 403);
}

// src/voice/client.ts
var VoiceClient = class {
  constructor(options) {
    this.options = options;
    if (!_optionalChain([options, 'access', _8 => _8.apiKey, 'optionalAccess', _9 => _9.trim, 'call', _10 => _10()])) {
      throw new Error("VoiceClient requires a non-empty apiKey");
    }
  }
  
  /** Build the candidate providers for a voice + resolve the best available. */
  resolve(voiceId, opts = {}) {
    const providers = [];
    if (this.options.clientEngine && opts.speaker) {
      providers.push(
        new ClientCloneProvider({ engine: this.options.clientEngine, speaker: opts.speaker })
      );
    }
    providers.push(
      new ServerCloneProvider({
        apiKey: this.options.apiKey,
        voiceId,
        ...this.options.baseUrl ? { baseUrl: this.options.baseUrl } : {},
        ...this.options.fetchFn ? { fetchFn: this.options.fetchFn } : {},
        ...this.options.timeoutMs ? { timeoutMs: this.options.timeoutMs } : {}
      })
    );
    return resolveNarrationEngine({
      voiceId,
      providers,
      ...this.options.fallback ? { fallback: this.options.fallback } : {},
      preferClone: _nullishCoalesce(opts.preferClone, () => ( true))
    });
  }
  /** One-shot: resolve then synthesize. The convenience the LLM flows call. */
  async narrate(voiceId, req, opts = {}) {
    const engine = await this.resolve(voiceId, opts);
    return engine.synthesize(req);
  }
};

// src/voice/fallback-provider.ts
var FallbackVoiceProvider = (_class3 = class {
  __init3() {this.id = "fallback"}
  
  
  constructor(opts) {;_class3.prototype.__init3.call(this);
    this.voiceName = opts.voiceName;
    this.delegate = opts.synthesize;
  }
  async isAvailable() {
    return typeof this.delegate === "function";
  }
  async unavailableReason() {
    return this.delegate ? null : `No fallback voice ("${this.voiceName}") synthesizer configured.`;
  }
  async synthesize(req) {
    if (!this.delegate) {
      throw new Error(`Fallback voice "${this.voiceName}" has no synthesizer.`);
    }
    const base = await this.delegate(req);
    return { ...base, engineId: this.id, cloned: false };
  }
}, _class3);









exports.ClientCloneProvider = ClientCloneProvider; exports.FallbackVoiceProvider = FallbackVoiceProvider; exports.ServerCloneProvider = ServerCloneProvider; exports.VoiceApiError = VoiceApiError; exports.VoiceClient = VoiceClient; exports.getEngineUnavailableReason = getEngineUnavailableReason; exports.isEntitlementError = isEntitlementError; exports.resolveNarrationEngine = resolveNarrationEngine;
//# sourceMappingURL=voice.cjs.map