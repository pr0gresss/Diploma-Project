# AI study assistant

AI Study Workspace helps students turn their own course documents into reusable
study material and self-assessment. Its audience is students revising lectures,
learners preparing for exams and educators checking understanding of a supplied
text. The assistant is **document-based**, not an open-ended chat messenger.

## Purpose and implemented scenarios

1. Upload a supported document into your workspace and wait for text extraction.
2. Generate a typed quiz from a READY material with configurable count/types.
3. Answer questions, save/resume a draft, submit and receive deterministic
   server-calculated scores and feedback.
4. Generate Markdown study notes from stored extracted text through the backend
   API or the workspace's Generate notes dialog. The current workspace contains
   this newer frontend integration; its runtime behavior was not retested here.
5. Configure a personal OpenAI API key/model through website Settings, list text
   models automatically, test the connection, replace or remove credentials.

The added value is document validation/extraction, ownership enforcement,
source-bound prompt construction, strict structured-output validation, generation
job tracking and transactional publication, plus durable quiz drafts and grading.
The backend does not forward arbitrary chat input unchanged to a provider.

Text is the LLM input/output modality. Tika extracts PDF and Office text. The worker decodes UTF-8 TXT, MD and CSV directly. The model never receives raw file bytes,
images, audio or browser-supplied source text. Scanned documents depend on OCR
support/quality in the selected Tika image. There is no image/audio generation.

## Documentation map

| Guide | Contents |
| --- | --- |
| [Architecture and model choice](ARCHITECTURE.md) | UI/backend/provider layers, document/job flow, model policy and context |
| [Prompt engineering](PROMPTS.md) | Exact system instructions, rendered quiz/note templates, connection test and edge cases |
| [User guide](USER_GUIDE.md) | Website workflow, statuses, error recovery and note generation |
| [API contracts](API.md) | Authentication, requests/responses and safe errors; links to canonical OpenAPI |
| [Example interactions and test scenarios](SCENARIOS.md) | Twelve illustrative interactions and negative cases; not fabricated execution transcripts |
| [Security, logging and limitations](SECURITY_AND_LIMITATIONS.md) | Encryption, source trust, rate controls, privacy and unsupported features |
| [Developer extension and benchmarks](DEVELOPMENT_AND_BENCHMARKS.md) | Adding prompts/models, verification, quality evaluation and missing load evidence |
| [Requirement coverage](REQUIREMENTS.md) | Minimum/advanced assessment criteria, evidence and gaps |

Operational setup lives in [backend OpenAI configuration](../Backend/AI/LLM_CONFIGURATION.md),
[frontend settings](../Frontend/AI_SETTINGS.md), and
[deployment documentation](../Deployment/README.md).

## Assessment scope

The supplied rubric includes chat UI, arbitrary text queries and conversation
history. Those are not current features, and a persisted quiz draft is not a chat
session. This documentation describes the educational workflow honestly; meeting
chat-specific criteria requires a scope agreement with the assessor or additional
implementation. No claim is made that ten users, sub-ten-second latency, RAG,
moderation, tool calling, model fallback or production deployment are verified.
