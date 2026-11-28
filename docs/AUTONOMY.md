# Local models and the autonomous workflow (design, not yet built)

Status: **design plus a tested local-model adapter**. The automatic pipeline below is not implemented. The Ollama
adapter (`watcher/local_provider.py`) works against a simulated server but has not been run against a real model or
benchmarked on the owner's hardware.

## Are local models good enough?

| Task | Local model fit | Notes |
|---|---|---|
| Pull structured facts out of listing text (model number, drive count and size, interface, "tested", "for parts") | **Good** | Small 3–8B instruction models handle this when the output is a strict JSON schema validated by the app |
| Screen new matches ("worth a look?") using those facts plus deterministic rules | **Good** | The rules and calculator decide; the model only extracts |
| Draft seller questions | **Good** | Short, templated, easy to review |
| Nuanced judgement (is this a good deal, what are the risks) | **Fair** | Noticeably weaker than ChatGPT; keep ChatGPT for these |
| Reading photos (labels, SMART screenshots, damage) | **Possible, heavier** | Needs a vision-capable model and more memory; check accuracy before trusting it |
| Live market prices / web research | **No** | A model does not know current prices; needs an approved search tool |

Hardware reality (unmeasured; benchmark before committing):

- **Dell OptiPlex, CPU only:** small quantized models run, but slowly. Expect seconds to minutes per listing. That is
  acceptable for background screening of a few listings an hour, not for interactive chat.
- **A GPU with 12–16 GB or more of memory** makes 7–14B models comfortable for both screening and chat.
- **Tesla P100 16 GB:** enough memory, but it is an old (Pascal) card. Newer CUDA releases and inference runtimes have
  been dropping Pascal support, so confirm current Ollama/llama.cpp support before buying one for this.
- Model families to evaluate when the time comes: current open instruction-tuned models from the Qwen, Llama, Gemma
  and Mistral families (and their vision variants for photos). Pick by JSON reliability on our own test listings, not
  by general benchmarks.

## What "fully autonomous" can and cannot mean here

The handbook (ADR-06, NEG-06) keeps these **human-only**, and this design keeps them that way:

- sending any message to a seller, making or accepting offers, paying, committing to pickup;
- changing budgets, approving memory facts, recording purchases.

Everything up to the decision can be automatic:

```
authorized source / alert / manual import
  → deterministic match (existing)
  → enrichment queue (opt-in per watchlist or project)            [to build]
  → local model: structured extraction, JSON-schema validated      [adapter ready]
  → calculator + requirement checks (existing comparisons.evaluate)
  → verdict: worth a look / needs evidence / blocked, with reasons [to build]
  → draft seller questions (existing templates or model)           
  → notification via the existing outbox                            
  → you decide; "Copy for ChatGPT" for deeper questions
```

**The real bottleneck is listing discovery, not the model.** Facebook Marketplace has no authorized feed; automation
only helps for sources you are allowed to collect from (forwarded alerts, manual imports, future authorized
providers). No scraping is planned.

## Extension points that already exist

| Need | Existing piece |
|---|---|
| Model connection | `AssistantProvider` contract; `OllamaProvider` (local), `FixtureAssistantProvider` (tests) |
| Durable, cancellable model calls with usage records | `AssistantRunner`, `assistant_runs`, `run_events` |
| Safe context with untrusted text delimited | `build_context`, `conversation_packet` |
| Exact capacity / energy / budget maths | `watcher/calculations.py` |
| Requirement checks per project | `comparisons.evaluate` |
| Background loop, retries, notifications | `Worker`, `outbox` |
| Human approval of anything durable | memory `suggested → approved` flow |

## Remaining work, in order

1. **Benchmark** (owner): install Ollama on the target machine, pull two or three candidate models, run them on a fixed
   set of ~30 real listings. Record speed and extraction accuracy in `IMPLEMENTATION_STATUS.md`.
2. **Extraction schema** (`watcher/extraction.py`): a Pydantic model for listing facts (model numbers, drive count,
   size, interface, tested, defects, bundle contents) with provenance (`listing:N@obs:M`). Validate model output; retry
   once; otherwise mark invalid (handbook AI-05). Never treat extracted values as seller-verified.
3. **Enrichment queue** (migration): `enrichment_jobs(id, listing_id, observation_id, project_id, prompt_version,
   model, status, attempts, due, result, error, created)` with a unique key on
   `(observation_id, project_id, prompt_version, model)` so unchanged listings are never reprocessed (AI-04).
4. **Worker tick**: one job at a time, bounded timeout, backoff, pause when the model is unavailable; enqueue only for
   opt-in watchlists/projects and confirmed matches.
5. **Verdict and notification**: reuse `comparisons.evaluate` on extracted facts; add a "worth a look" outbox event
   that includes reasons and unknowns, deduplicated per listing revision.
6. **Evaluation set** (handbook section 20): representative listings, missing fields, contradictions and prompt
   injections; regression-test every prompt or model change.

## Enabling the local model today (manual chat only)

```sh
ollama pull <model-name>
export ASSISTANT_PROVIDER=ollama OLLAMA_MODEL=<model-name> OLLAMA_URL=http://127.0.0.1:11434
python -m uvicorn watcher.api:app --host 127.0.0.1 --port 8000 --no-proxy-headers
```

The listing's Chat tab then shows a **Built-in assistant** section that uses the local model, alongside the ChatGPT
hand-off. `OLLAMA_URL` must point to this computer or your private network; public addresses are refused so listing
data never leaves your network by mistake. In Docker, `127.0.0.1` means the container itself; use the host's private
address instead.
