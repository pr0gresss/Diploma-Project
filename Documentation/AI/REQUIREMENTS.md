# AI-assistant requirement coverage

Reviewed 2026-12-04 from the implemented source. Status reflects this document
study assistant, not a conversational product. No assessment score is claimed.
**Implemented** does not imply live evaluation/deployment; **partial**, **missing**
and **unmeasured** identify work that documentation cannot complete.

## Minimum: documentation, design and UX

| Requirement | Status / evidence |
| --- | --- |
| Purpose, audience, use cases | Documented in [assistant overview](README.md). |
| Architecture diagram and model reasoning | Documented in [architecture](ARCHITECTURE.md); UI -> backend -> OpenAI, user-selected text model. |
| Explained system prompt | Documented verbatim in [prompt catalog](PROMPTS.md), including schema/output guard limits. |
| At least three prompt templates/scenarios | Three rendered study scenarios documented (single-choice, mixed quiz, notes), from two domain prompt families. Connection-test prompt also exists. If three independent domain families are required, one remains missing. |
| Typical dialogs and ten example dialogs | Twelve illustrative user/application interactions in [scenarios](SCENARIOS.md). No chat interface or real recorded dialog transcripts; literal dialog evidence remains missing. |
| Endpoints, requests/responses, OpenAPI | Documented [AI API](API.md), generated OpenAPI/Swagger and backend endpoint/error reference. |
| Limitations and user guide | Documented [limitations](SECURITY_AND_LIMITATIONS.md) and [user guide](USER_GUIDE.md). |
| Modern API-backed LLM | Implemented OpenAI Chat Completions with per-user key/model; fixed official origin. |
| Multi-layer architecture / separated integration | Implemented controllers, domain services, repositories and CompletionsService; Angular does not call provider directly. |
| Domain system behavior and input edge cases | Implemented strict options/file validation, untrusted-source instructions, context bounds and output schemas. Inappropriate-content moderation is missing. |
| Intuitive chat UI | Missing literal chat UI; implemented document, settings, generation and quiz UI is the product's alternative UX. |
| Typing/processing/error indicators | Partial: loading/busy/material status/error feedback and a newer note-generation dialog exist; no streaming typing/chat state. New frontend behavior has not been runtime-tested here. |
| Start a new conversation | Missing chat sessions/control. New material/generation/quiz attempt is study workflow, not a conversation. |

## Minimum: functionality, security and usage

| Requirement | Status / evidence |
| --- | --- |
| Process user text queries | Partial: extracted document text and constrained options become prompts; no arbitrary free-form text query endpoint. |
| Relevant model responses | Implemented structured quizzes and source-only prompted notes; semantic relevance/factual correctness require evaluation. |
| Input length/format validation | Implemented upload MIME/signature/size, strict request schemas and total character budget. |
| API timeout/rate/unavailability handling | Implemented sanitized provider mapping, bounds, failed jobs and no partial publication. No provider fallback/retry. |
| Log requests/responses | Partial: events/jobs/safe errors; no complete LLM metadata audit. Raw prompt/key logging intentionally avoided. Proposed safe metadata format documented. |
| API keys in ENV | Adapted: operator encryption keyring in private ENV; per-user OpenAI keys encrypted in DB and decrypted only server-side. No shared provider key in source. |
| Basic injection protection / dangerous-pattern filter | Partial: trust separation, fixed prompts/options-only APIs, no tools/keys in prompts. No pattern filter/classifier; resistance not proven. |
| Rate limiting | Partial: auth/settings throttles and generation concurrency/DB gates. No distributed generation rate/spend limit. |
| Ten examples and invalid-request scenarios | Documented twelve illustrative interactions; reproducible live transcripts/outcomes not recorded. |
| Standard response under 10s | Unmeasured; default generation timeout is 45s, not an SLA. |
| Ten concurrent users | Unmeasured; distinct-user async I/O support is not a capacity benchmark. |
| Cyrillic | UTF-8 pipeline and note-language prompt implemented; fixture provided; live language-quality evaluation pending. |
| Session conversation history | Missing. Persistent quiz drafts/notes/settings are not chat-message history. |

## Advanced architecture and processing

| Requirement | Status |
| --- | --- |
| 2+ task-specific models | Missing automatic task assignment. Different users can choose different saved models, but one user's tasks share one selection. |
| Smart selection, fallback and model cost routing | Missing. No hidden failover or automatic cheaper-model choice. |
| Vector DB / semantic search / document indexing | Missing. Document extraction is not embedding/indexing. |
| 100-document/page knowledge base | Missing as a retrieval corpus; no indexed KB or recorded corpus size. |
| Retrieval precision/recall | Missing/not applicable until retrieval exists. |
| MCP or 3 tools/functions selected by model | Missing. Backend storage/Tika/database APIs are application orchestration, not model-selected tools. |
| Language/intent detection, classification, toxicity, typo correction | Missing automated preprocessing. Note prompt asks to preserve source language without a detector. |
| Markdown/lists/tables formatting | Partial: note prompt returns Markdown; no guaranteed table formatting or chat renderer pipeline. |
| Fact checking and source references | Missing independent verification/citations. Source-only prompt is not a fact-checker; quiz has no explicit factual-verifier stage. |
| Structured JSON output | Implemented JSON mode + strict local validation and domain checks; not provider JSON-schema Structured Outputs. |

## Advanced context, personalization and multimodality

| Requirement | Status |
| --- | --- |
| Full chat context, persistence, previous-message references | Missing; independent generations only. |
| Smart compression/context-window handling | Partial bounds/rejection only; no compression/chunking/summarization. |
| User profiles/preferences | Partial: accounts, saved model/key, workspaces, drafts/results; no adaptive tutoring profile. |
| Adapt style/remember facts/formality-length-level settings | Missing. Question count/types are output options, not conversational personalization. |
| Additional document modality | PDF, DOCX, DOC, PPTX, PPT, TXT, MD and CSV ingestion -> text extraction; no direct model file/vision input. OCR depends on Tika. |
| Images/audio generation or analysis | Missing as dedicated features; no voice or model image input. |
| Structured tables/CSV processing | Missing dedicated CSV input/analysis; extraction may flatten document tables. |

## Advanced monitoring and optimization

| Requirement | Status |
| --- | --- |
| Usage dashboard, average latency/request counts, popular topics | Missing AI telemetry collector/dashboard. Quiz progress reports measure learning attempts, not model usage. |
| Satisfaction/feedback metrics | Missing. |
| Structured JSON logs | Partial event objects, but actual bootstrap json:false; no uniform JSON output. |
| Correlation tracing, cost monitoring, critical alerts | Missing. |
| Frequent-request/embedding cache | Missing. Build/npm caches are unrelated to inference caching. |
| Streaming | Missing; complete response after generation. |
| Async heavy processing | Partial: durable background extraction; generation is request-bound, not queued worker execution. |
| Load balancing / tested scaling | Missing deployment evidence and load test; DB claims support multiple pollers only. |
| Batch inference, automatic cost-quality selection | Missing. Frontend processes selected materials sequentially, not provider batch inference. |
| OpenAPI and extension guide | Documented generated spec and [developer guide](DEVELOPMENT_AND_BENCHMARKS.md). |
| Performance benchmarks | Protocol documented; results unmeasured. |

## Restriction audit

The generation endpoints add domain processing rather than raw model proxying,
use real provider integration, validate requests and
output, handles provider failures, and keeps keys out of source/prompts. Test
mocks and illustrative examples are labeled, not presented as live AI responses.
Requests use asynchronous I/O, although generation responses are synchronous at
the HTTP workflow level. Logs exist but are not a full tracing/audit system.

The note editor separately contains a static AI_SUGGESTION string. That feature
is a hardcoded UI placeholder, not a model response; relabel/remove or implement
it before presenting it as AI. Its existence is a rubric risk despite the real
quiz/note generation endpoints.

Remaining risks include prompt-injection limitations, absent moderation,
unverified latency/concurrency, hardcoded operational constants, provider privacy
review, no conversational memory/UI, incomplete observability and unverified
deployment. A Heroku app/domain name does not satisfy accessibility evidence.
Full minimum or maximum chat-rubric compliance must not be claimed from this
documentation alone; agree the document-assistant scope or implement the gaps.
