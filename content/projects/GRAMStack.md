---
title: GRAMStack
description: Read-only, consent-first interoperability for India's DPI registries, with SDKs in Go, Python and JavaScript.
tags:
    - projects
    - open source
    - gov-tech
---

%% RAW NOTES — to be rewritten %%

Source repo: [theflywheel/GRAMStack](https://github.com/theflywheel/GRAMStack) (read at `main`, HEAD `1c7f5d7`). Docs site: [docs.gramstack.try-dough.com](https://docs.gramstack.try-dough.com/). Paths below are repo-relative; `GH:` = `https://github.com/theflywheel/GRAMStack/blob/main/`.

## Problem and scope

- One-line definition (README.md): "Read-only, consent-first interoperability for Indian DPI registries. GRAMStack coordinates federated authentication, registry-specific subject verification, human consent, scoped retrieval grants and verifiable access evidence."
- Positioned as a read-only interoperability and trust layer *over* existing source systems (LokOS, JEEViKA, AgriStack named as examples). Sources keep authority over their records. — `docs/content/architecture/01-purpose.md`
- What it explicitly is NOT (01-purpose.md "Scope outside this design" + invariants):
  - not a system of record for the rural economy
  - not an eligibility engine / no automated eligibility or lending decisions
  - not a central identity graph; no cross-registry identity matching; no universal citizen accounts
  - not a synchronized financial-history store; no cached SHG balances, no mirrored registry records
  - no source-record writes (read-only v1)
  - no credential wallets, no statutory non-consent disclosure profiles in the normal v1 flow
- The 10 architectural invariants (01-purpose.md):
  1. Read-only v1 — retrieval and approvals only, source writes excluded.
  2. Actual human consent — explicit approval by the person whose data is disclosed.
  3. No persistent citizen identities — external authorities authenticate citizens; GRAMStack provisions no citizen login accounts, credentials or cross-provider account links.
  4. No replicated business state.
  5. Necessary bounded state is allowed (pending workflows, callback correlation, replay prevention, consent enforcement); security evidence may be durable.
  6. Gateway-owned request lifecycle (no mandatory standalone orchestrator service).
  7. Registry adapters are the integration boundary (transport, credentials, mappings, filtering, enforcement together; no extra connector service).
  8. Evidence before protected release.
  9. Inclusive authentication — Aadhaar is not the canonical GRAMStack identifier.
  10. Verification remains necessary — each registry integration must establish the approver's relationship to the requested record via a registry-approved mechanism (login alone ≠ record ownership).
- "Exclusive integration claim": covers GRAMStack-mediated retrieval only, not native LokOS apps, admin access or other integration credentials. — `docs/content/architecture/02-architecture.md`
- Running example used throughout: hypothetical "SakhiCredit wants Sunita Devi's SHG membership status and savings summary from LokOS to assess credit eligibility." Docs state this implies no existing production integration. — 01-purpose.md
- Legal posture: DEPA used as architectural reference; doc states DPDP "Consent Manager" is a registered person, software module ≠ registered operator; no registration/certification/DEPA-conformance claim. — `docs/content/architecture/04-consent.md`, `DEMO-CAPABILITIES.md`

## Actors and roles

From the actor table in `docs/content/architecture/01-purpose.md` (with "what it cannot assert alone"):

| Actor | Responsibility | Cannot assert alone |
|---|---|---|
| Consumer app (SakhiCredit) | Authenticate as approved consumer; declare scope, purpose, recipient terms | That the person owns a guessed record or consented |
| Citizen (Sunita) | Authenticate, take part in verification, approve/reject | That source policy allows a forbidden disclosure |
| CRP / operator | Assist via registry-approved procedure | Consent on the person's behalf |
| Registry operator | Own data, approve verification methods, authorize adapter credentials | That downstream plaintext was deleted |
| Gateway | Coordinate bounded async request | Invent identity ownership / bypass adapter enforcement |
| Consent authority / custodian | Attest approval, retain evidence | Replace authN, subject verification or authZ |
| AuthZ | Evaluate policy, issue/redeem scoped access | Turn consent into unlimited access |
| DeDi | Anchor signed evidence commitments | Prove truth of assertions / absence of native access |

Additional roles in the implementation:
- **Identity provider** — external; demo uses official MOSIP eSignet 2.0.0 + MOSIP mock identity system 0.14.0 (`infra/esignet/README.md`). Ory Hydra v26.2.0 is the OAuth/OIDC protocol engine in front (`services/gateway/README.md`). A separate fictional OIDC provider exists for fast tests (`mocks/identity/`).
- **Registry adapter** — independently hosted service implementing the adapter contract; reference = LokOS adapter (`adapters/lokos/`), built on the Go adapter SDK.
- **Native source** — fictional LokOS source service (`mocks/lokos/`), explicitly "not the LokOS API".
- **Recipient / responsible organisation** — receives rights cases (access/erasure/grievance) and submits handling reports.
- Assisted journeys: CRP's own registry login authenticates the operator, not the member; passbook number is a lookup hint, not a password; SMS link possession proves nothing. — 01-purpose.md

## End-to-end flow (step by step, with endpoints)

Canonical sequence diagrams: `docs/content/architecture/02-architecture.md` (SakhiCredit sequence), `05-authorization.md`, `08-state-and-evidence.md` ("One dispatch through two release boundaries"), `09-dry-runs.md` (step-by-step dry run incl. rejection / withdrawal-wins / failure variants).

0. **Consumer auth.** Consumer backend gets a Hydra token via client credentials: `POST /oauth2/token` (Hydra). Gateway introspects via a pinned private Hydra admin endpoint; checks active/unexpired, token use/type, issuer, audience, scope; resolves consumer identity from the introspection response, never request JSON. Fails closed on outage; redirects rejected. — `services/gateway/README.md`, `services/gateway/internal/consumer/hydra.go`
1. **Create access request.** `POST /v1/access-requests` with `Idempotency-Key`. Body fields: `registry`, `resource`, `subject_hint {type,value}`, `fields[]`, `purpose`, `access {mode: single_use, valid_for_seconds}`, `recipient_terms {retention_policy_id}`. Gateway canonicalises, rejects duplicate JSON keys / unknown fields, checks configured registry/resource/purposes/hint types/terms version, then atomically commits an immutable snapshot + request + idempotency binding + outbox event. Returns `202` with `request_id`, `status=AUTHENTICATION_PENDING`, `status_url`, `interaction_url`, `expires_at`. Human interaction deadline 10 minutes (hard-coded `now.Add(10 * time.Minute)` in `internal/consumer/service.go`). Same key+body → original 202; same key+changed body → 409. Optional per-consumer `max_access_seconds` (1–300), `purpose_manifest`, `processing_profile`. Response header `Gramstack-Contract-Version: 0.3.0`. — `services/gateway/README.md`, `specs/0.3.0/protocol.md`
   - `request_digest` = SHA-256 over UTF-8 RFC 8785 canonical JSON of the accepted snapshot (`request_id`, `consumer_id`, `created_at`, `expires_at`, `request`, resolved `recipient_terms_digest`). Digest format `sha256:<64 lowercase hex>`. Uses `github.com/gowebpki/jcs`. — `specs/0.3.0/protocol.md`, `services/gateway/go.mod`
2. **Status polling / cancel.** `GET /v1/access-requests/{id}` (owner-only, metadata only: status, version, next_action, expires_at). `POST /v1/access-requests/{id}/cancel` (owner-only, no scope mutation; 409 `ADMISSION_ALREADY_OCCURRED` after a consumed reservation). — `specs/0.3.0/protocol.md`
3. **Person opens interaction + federated auth.** Browser opens `GET /interactions/{id}` → gateway starts a Hydra auth-code flow with state/nonce/PKCE (browser-bound). Hydra calls gateway `GET /auth/login` (login challenge) → gateway starts a *separate* upstream state/nonce/PKCE transaction to eSignet → upstream returns to `GET /auth/provider/callback` → gateway verifies issuer, single audience, signature alg/key, expiry, nonce, token hash, fresh auth time → accepts Hydra login with opaque transaction subject, `remember: false` → `GET /auth/oauth-consent` accepts only `openid` for the first-party client → `GET /auth/callback` exchanges Hydra code with PKCE, validates ID token → request moves to `BINDING_PENDING`. Session rotated; flow cookie removed. Login creates no registry ownership, no consent, no grant. — `services/gateway/internal/authn/README.md`
4. **Registry subject verification.** Browser `POST /interactions/{id}/verify` (session + exact Origin + form CSRF; no browser-supplied principal or mapping). Gateway → adapter `POST /internal/v1/subject-verifications` over mTLS with header `Gramstack-Subject-Verification-Version: 0.1.0`, body `{snapshot, request_digest, principal}`. Adapter recomputes digest, checks scope/freshness, calls native verifier (mock: `POST /native/v1/verify-subject`), stores encrypted request-scoped context, returns a `VerifiedSubjectContext` (opaque mapping handle, no business data). Gateway commits context + FSM `BINDING_PENDING → CONSENT_PENDING` + outbox in one transaction, holding no SQL lock during the network call; cancellation/deadline rechecked at commit. — `specs/subject-verification/0.1.0/README.md`, `docs/content/architecture/07-api-contracts.md`
5. **Consent.** `GET /interactions/{id}/consent` renders exact immutable English notice + recipient terms with an unchecked confirmation box; creates an immutable session-bound WEB presentation record. `POST /interactions/{id}/decision` (session, CSRF, notice binding) → decision + presentation link + status + outbox commit atomically → consent `APPROVAL_RECORDED`. Durable signing worker signs ES256 artefact and activates → `ACTIVE`; request → `CONSENTED`. Receipt at `GET /interactions/{id}/receipt` (human + JSON). Withdrawal `POST /consents/{id}/withdrawal`. — `services/gateway/internal/consentportal/`, `specs/consent-portal/0.1.0/README.md`
6. **Grant.** Consumer `POST /v1/access-requests/{id}/grant` (Hydra token, empty body, `Idempotency-Key`). Checks ownership, current signed source policy, exact signed ACTIVE consent, subject context, recipient terms, deadlines. Returns one immutable ES256 compact grant per request (≤300 s). Request → `AUTHORIZED`. Public keys at `GET /.well-known/gramstack-jwks.json`. — `services/gateway/internal/authorization/README.md`
7. **Retrieval.** Consumer `GET /v1/access-requests/{id}/data` on the gateway's *private* TLS 1.3 listener, presenting the registered consumer client certificate + grant bearer. Gateway checks verified TLS leaf bytes against `cnf.x5t#S256`, claims one dispatch (60 s DB-clock deadline), calls adapter `POST /internal/v1/retrievals` over service mTLS. Adapter verifies grant independently, calls gateway `POST /internal/v1/grants/redeem` (atomic reservation, request → `REDEEMING`), fetches source once (mock: `GET /native/v1/members/{handle}`), projects exact fields, signs evidence, submits to `POST /internal/v1/evidence` (custody; request → `EVIDENCE_COMMITTED`), then releases data. Gateway verifies receipt scope, records release intent (`RELEASE_ATTEMPTED`), writes response once, records `COMPLETED` or `DELIVERY_UNKNOWN`. Response `Cache-Control: no-store`; contains only approved fields + receipt ID. — `services/gateway/internal/retrieval/README.md`, `docs/content/architecture/08-state-and-evidence.md`
8. **Evidence anchoring (async).** Anchoring worker publishes a commitment (schema id + SHA-256 of compact signed evidence) to DeDi, verifies inclusion proof, records `pending → anchored`. — `services/gateway/internal/evidence/anchoring/README.md`
9. **Post-disclosure.** Consent history `GET /consent-history/{registry}` (separate fresh sign-in via `GET /auth/history/{registry}`), receipt download `GET /consent-history/{registry}/{id}/receipt`, rights cases `GET|POST /consent-history/{registry}/{id}/rights`; recipient handling reports `PUT /v1/disclosures/{receipt}/handling-reports/{report}`; operator queues `GET /internal/v1/rights-cases/{role}/{actor}`, `PUT /internal/v1/rights-cases/{role}/{actor}/{case}/{event}`. — `specs/post-disclosure/0.1.0/README.md`

Full list of route patterns registered in the gateway Go code (grep of `services/gateway/cmd` + `internal`, non-test): `GET /healthz`, `GET /readyz`, `GET /swagger/`, `GET /assets/consent.css`, `POST /v1/access-requests`, `GET /v1/access-requests/{id}`, `POST /v1/access-requests/{id}/cancel`, `POST /v1/access-requests/{id}/grant`, `GET /v1/access-requests/{id}/data`, `GET /.well-known/gramstack-jwks.json`, `GET /auth/login`, `GET /auth/oauth-consent`, `GET /auth/callback`, `GET /auth/provider/callback`, `GET /auth/history/{registry}`, `GET /interactions/{id}`, `POST /interactions/{id}/verify`, `GET /interactions/{id}/consent`, `POST /interactions/{id}/decision`, `GET /interactions/{id}/receipt`, `POST /consents/{id}/withdrawal`, `GET /consent-history/{registry}`, `GET /consent-history/{registry}/{id}/receipt`, `GET|POST /consent-history/{registry}/{id}/rights`, `GET /internal/consents/{id}/status`, `POST /internal/v1/grants/redeem`, `POST /internal/v1/evidence`, `GET /internal/v1/rights-cases/{role}/{actor}`, `PUT /internal/v1/rights-cases/{role}/{actor}/{case}/{event}`, `PUT /v1/disclosures/{receipt}/handling-reports/{report}` (31 patterns).
- Note: spec 0.3.0 also defines internal consent RPCs (`POST /internal/consent-requests`, `GET /internal/consent-requests/{id}`, `GET /internal/consents/{id}/artefact`, `POST /internal/consent-events`). In the reference runtime the Consent Manager runs in-process, so these are absent from the deployed HTTP catalogue. — `specs/runtime/0.2.0/README.md`

Sync vs async boundaries (02-architecture.md): consumer auth sync; create request sync then 202; login = browser redirects; verification immediate or async challenge; human decision async; artefact signing/evidence durable background; status propagation at-least-once + reconciliation; grant issuance and redemption/retrieval bounded sync; DeDi anchoring sync or batched (implementation: batched).

## Consent model and state machine

Code: `services/gateway/internal/consentmanager/` ([GH](https://github.com/theflywheel/GRAMStack/tree/main/services/gateway/internal/consentmanager)); spec: `specs/0.3.0/consent.md`; architecture: `docs/content/architecture/04-consent.md`.

**FSM library.** `github.com/looplab/fsm` v1.0.4 decides transitions; SQL expected-version / row locks own persistence and concurrency ("an in-memory FSM lock does not provide distributed consistency"). — `IMPLEMENTATION.md`, `services/gateway/README.md`

**Consent status FSM** (`internal/consentmanager/fsm.go`):
- `approve`: PENDING → APPROVAL_RECORDED
- `activate`: APPROVAL_RECORDED → ACTIVE
- `reject`: PENDING → REJECTED
- `withdraw`: APPROVAL_RECORDED | ACTIVE → WITHDRAWN
- `cancel` (consumer cancellation): PENDING | APPROVAL_RECORDED | ACTIVE → WITHDRAWN (with distinct `consent.cancelled` outbox event, not impersonating a human withdrawal)
- `expire`: PENDING | APPROVAL_RECORDED | ACTIVE → EXPIRED
- DB enum (`migrations/0001_core.sql`, `consent_state.status`): PENDING, APPROVAL_RECORDED, ACTIVE, REJECTED, WITHDRAWN, EXPIRED.
- **Use state is separate**: `consent_state.use_state` ∈ {AVAILABLE, RESERVED}. `EXHAUSTED` is *derived* (ACTIVE + reserved use), exposed by `Status`. A later failure never restores AVAILABLE.
- APPROVAL_RECORDED is a recovery boundary: approval is durable but no usable consent exists until signing + required evidence succeed.

**Request lifecycle FSM** (`internal/access/fsm.go`, spec `specs/0.3.0/lifecycle.json`, 16 states, initial AUTHENTICATION_PENDING):
- Main path: AUTHENTICATION_PENDING →(authenticated) BINDING_PENDING →(subject_verified) CONSENT_PENDING →(consent_activated) CONSENTED →(grant_issued) AUTHORIZED →(retrieval_started) REDEEMING →(evidence_committed) EVIDENCE_COMMITTED →(release_started) RELEASE_ATTEMPTED →(response_written) COMPLETED.
- `delivery_uncertain`: REDEEMING | EVIDENCE_COMMITTED | RELEASE_ATTEMPTED → DELIVERY_UNKNOWN.
- `rejected`: CONSENT_PENDING → REJECTED. `denied`: AUTHENTICATION_PENDING | BINDING_PENDING | CONSENT_PENDING → DENIED.
- `withdrawn`: CONSENT_PENDING | CONSENTED | AUTHORIZED → WITHDRAWN (CONSENT_PENDING → WITHDRAWN is the 0.3.0 addition).
- `cancelled`, `expired`: any of the five pre-redemption states → CANCELLED / EXPIRED.
- `failed`: any state up to EVIDENCE_COMMITTED → FAILED. RELEASE_ATTEMPTED cannot go to FAILED (only COMPLETED or DELIVERY_UNKNOWN) — asserted in `docs/scripts/verify-specs.mjs`.
- Terminal: COMPLETED, DELIVERY_UNKNOWN, REJECTED, DENIED, WITHDRAWN, EXPIRED, FAILED, CANCELLED.
- CI check: `scripts/check-go.sh` does `cmp specs/0.3.0/lifecycle.json services/gateway/internal/access/testdata/lifecycle.json`, and the Go FSM test checks the graph against that file.

**Gateway retrieval dispatch FSM** (`internal/retrieval/fsm.go`): DISPATCHED → RELEASE_ATTEMPTED → COMPLETED; DISPATCHED | RELEASE_ATTEMPTED → DELIVERY_UNKNOWN; DISPATCHED → FAILED.

**Consent Manager operations** (`internal/consentmanager/README.md`, `service.go`):
- `Create` — recompute RFC 8785 request digest, match accepted request, resolve/bind trusted subject context + immutable recipient terms, persist exact notice. Identical retry returns stored notice; substitution fails.
- `GetNotice` — only for the principal bound by subject verification.
- `Decide` — binds approve/reject to request digest, exact notice digest, version, language, authenticated principal (from server session, never browser JSON). Decision + state + outbox atomic. Identical duplicate returns current status; conflicting decision fails. With `RequirePresentation` (always on in runtime portal), also requires an unexpired presentation matching notice + principal + session digest.
- `Activate` — sign fixed approval payload *outside* the SQL lock, verify ES256 signature/issuer/key/type and payload, then atomically persist immutable artefact + ACTIVE + outbox. Concurrent activations return the same stored JWS.
- `GetArtefact`, `Status`, `Expire` (idempotent, under shared consent lock, never restores a consumed use), `Present`, `Record`.
- Notice template: English only, `gramstack.en.v1`; unknown languages fail rather than being mislabeled.
- Notice content (spec): consumer, provider, resource, exact fields, purpose, single-use validity, recipient retention terms, withdrawal mechanism. `notice_digest` commits to UTF-8 bytes of the stored notice.
- Signed artefact: compact JWS, `alg=ES256`, `typ=gramstack-consent+jwt`, configured `kid`, go-jose v4. Verifier pins keys/issuer/status origin; rejects alg substitution, unknown keys, key URLs, duplicate claims, bad timing, altered payload. "Signature verification alone does not authorize retrieval." — `internal/consentmanager/signing.go`
- Spec defines consent events as JWS `typ=gramstack-consent-event+jwt`; the implementation currently delivers notifications as internal SQL subscriber delivery, not external signed webhooks (`services/gateway/README.md`).

**Durable consent workers** (`internal/consentworker/`): enabled with `consent.workers_enabled: true`. Embedded signing, gateway-notification and maintenance loops; can run on every replica (per-subscriber SQL leases + state/version checks). Signing: 30 s DB lease, 20 s handler deadline, persisted exponential backoff 1–64 s; lease loss cannot ack a successor's delivery. Maintenance per pass: ≤32 due consents, ≤32 request projections, ≤128 expired encrypted browser-state rows, ≤32 terminal accepted snapshots after a 24 h retry window past request expiry. Late ACTIVE events cannot revive withdrawn/cancelled/expired/admitted authority (workers re-read under request-then-consent locks). — `services/gateway/README.md`, `04-consent.md`

**Single-use redemption in Postgres** (`internal/enforcement/postgres.go`, `internal/authorization/redemption.go`):
- `RedeemTx`: `SELECT … FROM consent_state WHERE consent_id=$1 FOR UPDATE` → check request/digest binding → look up existing `disclosure_reservations` row for that consent:
  - exists + same attempt + same adapter/jti/grant digest/presenter → idempotent ack, `first_redemption=false` (metadata only, never a new source-read admission);
  - exists + different attempt → `ErrConsumed` (409);
  - none → read `clock_timestamp()`; require status ACTIVE, now < `valid_until`, now < grant expiry, `use_state = AVAILABLE`; insert reservation (random `redemption_id`), set `use_state='RESERVED'`, bump `status_version`, append `consent.exhausted` outbox event.
- `disclosure_reservations` constraints: PK `consent_id` (one reservation per consent), UNIQUE `redemption_id`, UNIQUE `grant_jti`, UNIQUE (`adapter_id`, `attempt_id`); `presenter_thumbprint` must match `^[A-Za-z0-9_-]{43}$`; `grant_digest` must match `sha256:` pattern. — `migrations/0001_core.sql`
- Full admission lock order (authorization README): request row → current policy head → consent row; recheck signature/scope + DB-clock bounds; insert reservation, reserve slot, advance request to REDEEMING — one transaction. Request outbox failure rolls back the whole admission.
- One reservation keyed by consent + request + disclosure slot is shared across all grant IDs, so minting a second `jti` cannot bypass one-use (`specs/0.3.0/authorization.md`).
- Source failure / crash / evidence failure / ambiguity after reservation never un-consumes the grant (FAILED or DELIVERY_UNKNOWN instead).

**Withdrawal / redemption ordering:**
- `Withdraw` locks the same `consent_state` row `FOR UPDATE`; already WITHDRAWN → returns current; optional expected version enforced; transitions via FSM; appends `consent.withdrawn`.
- "Whichever transaction commits first determines whether retrieval is admitted." Withdrawal before reservation blocks admission; redemption first consumes the use, withdrawal then only stops later uses and cannot recall released data. This is defined as the *admission cutoff*, not a cancellation up to the final response byte. — `05-authorization.md`
- Architecture doc explicitly rejects "status read + Redis `SET NX`" because of the check-then-use race. — `05-authorization.md`
- Consumer cancellation shares the same lock; after a consumed reservation it returns 409 even if the request projection lags. — `specs/0.3.0/protocol.md`
- Tested with real PostgreSQL: concurrent single-use admission, retries, conflicting grants, expiry, withdrawal ordering (`internal/enforcement/postgres_test.go`, run via `PG_BIN=... scripts/test-postgres.sh`, which creates and removes a private-socket temp cluster).

**Partial approval / refusal behaviour:**
- No partial-refusal state, request-revision object, or scope negotiation. The person approves or rejects the exact notice as a whole. — `04-consent.md`, `specs/0.3.0/protocol.md`
- Narrower/different scope = consumer cancels the old request, then creates a new independent request (new idempotency key, fresh notice and decision). No approval/reservation/grant carries over.
- In SakhiCredit, field choice (membership only, or membership + savings) happens *before* request creation; an existing application cannot change fields.
- Reject → REJECTED, no retrieval authority; receipt shows "No completed disclosure is recorded for this request" in history (`docs/content/demos/sakhicredit/walkthrough.md`).

**Consent history ownership:** final authentication commits an opaque history-owner binding (keyed, domain-separated digest of upstream issuer+subject, scoped to provider client and registry); history table stores neither upstream subject nor IdP token. History session: separate forced sign-in, own state/nonce/PKCE, registry-scoped, ≤5 min, list paginated in 25s. — `internal/authn/README.md`, migration `0014_consent_history_owner.sql`

## Grants

Code: `services/gateway/internal/authorization/` ([GH](https://github.com/theflywheel/GRAMStack/tree/main/services/gateway/internal/authorization)); spec `specs/0.3.0/authorization.md`.

- **Policy**: per-registry signed, versioned bundle; JWS `typ=gramstack-policy+jws`, signed offline by the source's key (`gramstack sign-policy -input policy.json -key … -key-id … -output policy.jws`, output file mode 0600). Only the source *public* key is a runtime input; private key never deployed to the gateway. SQL keeps immutable policy versions + a current enabled head per registry/consumer/resource/purpose; replacement needs expected current version; retired versions can't be restored; reloading the same file can't undo a disable. Unknown policy fields fail closed. JSON Schema enforces `max_disclosures` const 1 and `require_human_consent` const true. — `05-authorization.md`, `docs/scripts/verify-specs.mjs`
- Policy shape example (05-authorization.md): `registry`, `version`, `consumer_id`, `purpose`, `resource`, `fields`, `require_verified_subject`, `require_human_consent`, `max_grant_seconds`, `max_disclosures`.
- **Grant token**: compact JWS ES256, `typ=gramstack-grant+jwt`, configured `kid`. Claims: `iss`, `aud` (exactly the registered adapter audience), `sub` (opaque request-scoped subject), `client_id`, `jti`, `iat`, `exp`, `request_id`, `request_digest`, `resource`, `fields`, `purpose`, `consent_ref`, `subject_context_ref`, `policy_version`, `cnf.x5t#S256` (registered consumer cert thumbprint, 43 chars).
- **Expiry**: min(source policy, consent validity, subject-context validity, request deadline); `exp > iat`; lifetime ≤ 300 s (asserted by `verify-specs.mjs` on the fixture).
- **Scope**: one consumer, one registry, one resource, exact field subset, one purpose, one request digest. Consent and context must outlive the grant.
- **Single-use**: issuance idempotent per access request (stored immutable grant + `grant_idempotency` rows); retry returns same signed bytes without needing the signer, never extends expiry; changed policy/subject context/terms/stopped consent deny reuse. Redemption reservation shared across all grant IDs.
- **Issuance transaction**: prepare/sign outside locks; then idempotency-key advisory lock → request row → current policy head (shared lock) → consent row; revalidate; insert grant + idempotency + request FSM/outbox atomically.
- **Sender constraint**: mTLS (RFC 8705-style `cnf.x5t#S256`). Hydra authenticates consumer at issuance; retrieval checks possession of the cert on the actual TLS connection; forwarded identity/cert headers never accepted. DPoP explicitly not implemented ("requires its own defined proof-verification profile").
- Private listener: TLS 1.3, verified client certificates required; presenter leaf certs must chain to deployment CA. Separate signing keys for consent, grant, service TLS (`GRAMSTACK_GRANT_SIGNING_KEY_FILE`, `GRAMSTACK_CONSENT_SIGNING_KEY_FILE`, `SERVICE_*_FILE`).
- `GET /internal/consents/{id}/status`: adapter may read only consents tied to a grant for its audience; informational, not admission.
- Adapter side: `NewGrantVerifier` in the adapter SDK independently pins issuer, exact audience, P-256 keys; rejects token-supplied key URLs, unknown fields/types, duplicate JSON, excess lifetime. — `sdk/go/adapter/grant.go`

## Evidence

Code: `services/gateway/internal/evidence/{custody,anchoring,dedi,admission}/`; architecture `docs/content/architecture/08-state-and-evidence.md`; spec `specs/0.3.0/evidence-and-state.md`.

**What's recorded (adapter evidence):**
- Adapter signs an ES256 `gramstack-evidence+jwt` envelope (`sdk/go/adapter/evidence.go`). Contains canonical salted response commitment (32-byte random salt kept encrypted in adapter custody; source plaintext never persisted), exact field names, outcome, references to request/digest, consent, grant JTI/digest, presenter, adapter audience, attempt, admission time. — `sdk/go/adapter/README.md`
- Gateway custody (`POST /internal/v1/evidence`, private mTLS, `Content-Type: application/json`, `Gramstack-Contract-Version: 0.3.0`, body `{"jws": "<compact>"}`): verifies against configured adapter ID/audience/service DNS identity/public evidence keys; `authorization.EvidenceScope` checks the stored grant + persisted reservation; producer timestamp must be within 30 s skew of admission/current DB time; acknowledgement time from SQL.
- Receipt transaction: serialize event ID, lock request, write exact compact-JWS bytes + immutable receipt metadata + pending anchor state + `evidence.received` outbox + FSM transition (REDEEMING → EVIDENCE_COMMITTED for release-ready events) atomically. Same bytes recover same receipt ID/digest/time after a lost ack; conflicting bytes for an event ID fail; one release-ready receipt per reservation (`one_release_evidence` unique index). `evidence_receipts` rejects UPDATE (trigger). — `internal/evidence/custody/README.md`, `migrations/0009_evidence_custody.sql`
- Evidence remains recordable after expiry/withdrawal/policy revocation (describes an admitted attempt) but reopens nothing.

**Outbox events tied to the lifecycle** (08-state-and-evidence.md, plus grep of gateway code): `request.accepted`, `request.transitioned` (→ `REDEEMING` is *the* "approval used" event), `request.cancelled`, `subject.request`, `subject.context`, `consent.approval_recorded`, `consent.active`, `consent.rejected`, `consent.withdrawn`, `consent.cancelled`, `consent.expired`, `consent.exhausted`, `retrieval.dispatched`, `evidence.received`, `evidence.anchored`. Each has ID, aggregate version, UTC time; no registry values, tokens or keys. Outbox is an internal event stream (no public telemetry/feed).

**Release profiles:** implemented gateway profile = `batch` (HTTP 201 from custody = receipt + anchoring work durably committed, `anchor_status=pending`; release allowed then). Synchronous custody release is "not implemented" in the gateway. The adapter SDK accepts `batch` or `synchronous`; synchronous requires an `anchored` ack. — `internal/evidence/custody/README.md`, `internal/evidence/anchoring/README.md`, `sdk/go/adapter/README.md`

**DeDi anchoring** (DeDi = theflywheel/DeDi-node; see [[projects/DeDi|DeDi]]):
- Client targets DeDi-node at revision `dbdb9f6ce8f69b8253f405f9c14ea345cd9e6d1f`. — `internal/evidence/dedi/README.md`
- Writes: namespace-scoped Ed25519 publisher signature over method, URI, body digest, timestamp and create-only precondition, plus admin transport credential.
- Payload leaving the gateway: only `gramstack.evidence.v1` schema id + SHA-256 digest of the compact signed evidence; record name derived from the opaque custody receipt ID. No consent payload, source data, raw identity, signed receipt bytes or salt.
- Retry gets HTTP 412 and reconciles against the existing record; conflicting commitments fail instead of overwriting.
- Worker (`internal/evidence/anchoring/worker.go`): subscriber `evidence.anchoring.v1`, bounded outbox seeding, one publication at a time, 30 s fenced leases, 20 s ops, 1–64 s persistent exponential retry, 10 s per node request, no redirects. Re-reads immutable custody + historical admission rather than trusting event payload. `pending → anchored` FSM projection + one `evidence.anchored` event commit together; migration `0011_anchor_immutability.sql` makes anchored projection/proof immutable.
- Operator env (names only): `DEDI_NODE_URL`, `DEDI_NAMESPACE`, `DEDI_REGISTRY`, `DEDI_PUBLISHER_KEY_ID`, `DEDI_PUBLISHER_KEY_FILE`, `DEDI_ADMIN_USER`, `DEDI_ADMIN_PASSWORD`, `DEDI_CHECKPOINT_ORIGIN`, `DEDI_CHECKPOINT_VERIFIER`. Namespace/registry provisioned explicitly (`gramstack anchor -provision`); startup never provisions implicitly.

**Inclusion proofs:**
- Publication only succeeds after checking exact payload, publisher attribution, immutable first version, trusted checkpoint signature/origin, and Merkle inclusion proof using Go's sumdb `note`/`tlog` packages (`golang.org/x/mod`).
- Retained reference: Merkle audit path, leaf metadata, signed checkpoint → offline re-verification; lost queue ack recovers by checking the saved proof without contacting DeDi.
- Not implemented: cross-checkpoint consistency, independent witness verification ("does not establish non-equivocation").
- Operator CLI: `gramstack verify-anchors` (verify retained proofs against pinned checkpoint key), `gramstack verify-admission <request-id>` (read-only DB check: exactly one admission event, consent reservation/grant/presenter/adapter attempt/signed receipt agree; prints authorization event ref, approval-use time, receipt ref, use count). — `cmd/gramstack/verify_anchors.go`, `verify_admission.go`, `docs/content/implementation/verification.md`

**What evidence does not prove** (08-state-and-evidence.md table): consumer received every byte; recipient deleted copies; all native registry access accounted for. Batch mode has no enforced maximum anchoring delay.

**Recipient handling reports:** `PUT /v1/disclosures/{receipt}/handling-reports/{report}` (recipient mTLS), `action` ∈ {`retained`, `deleted`, `retention_exception`}; exception needs `exception_code` ∈ {`legal_hold`, `statutory_retention`}; every record labelled `verification: reported` (recipient assertion only). Up to 10 recent reports shown on the consent receipt. — `services/gateway/README.md`, migration `0012/0013`

**Rights cases:** types `access`, `correction`, `erasure`, `grievance`; correction routed to registry, others to recipient; 7-day demo follow-up target; operator actions `acknowledge`, `resolve`, `record_exception` (codes `legal_hold`, `statutory_retention`, `insufficient_information`); queue returns ≤25 open cases, metadata only; registry operator uses a distinct pinned cert (`registry_rights_certificates`), adapter identity has no implicit operator access. — `services/gateway/README.md`, `internal/rights/operator.go`, migrations `0015`, `0016`

## Gateway internals

Module `github.com/theflywheel/GRAMStack/services/gateway` (Go 1.26.0, toolchain 1.26.8). Deps: looplab/fsm v1.0.4, coreos/go-oidc v3.21.0, go-jose v4.1.7, gowebpki/jcs v1.0.1, jackc/pgx v5.12.0, golang.org/x/mod v0.38.0, golang.org/x/oauth2 v0.36.0, plus local `adapters/auth/oidc`. — `services/gateway/go.mod`

Executable `cmd/gramstack` ([GH](https://github.com/theflywheel/GRAMStack/tree/main/services/gateway/cmd/gramstack)):
- Server mode (default): `PORT` (default 8080), `BIND_HOST`; timeouts ReadHeader 5 s / Read 15 s / Write 15 s / Idle 60 s; graceful shutdown 10 s. `/healthz` = liveness; `/readyz` = 200 only when consumer APIs configured and every embedded migration installed with expected checksum (2 s deadline, no dependency details). Without config, no protected routes are exposed. — `main.go`, `services/gateway/README.md`
- Subcommands: `anchor`, `verify-anchors`, `verify-admission`, `migrate`, `sign-policy`.
- Config via `GRAMSTACK_CONFIG_FILE` (example `services/gateway/config.example.json`) with optional blocks `authentication`, `registries`, `consent`, `authorization` (incl. `evidence`, `retrieval`, `adapters`, `presenter_certificates`); `GRAMSTACK_ENV` gates development/demo switches.

`internal/` packages:
- `access` — request lifecycle FSM, Postgres repo (FSM transitions + version checks + outbox), reconciliation.
- `authn` — first-party request-scoped login, Hydra login/consent handlers, standalone application clients, history sign-in, encrypted TTL store.
- `authorization` — policy, grant issuance, signing (ES256), redemption, presenter checks, evidence scope.
- `consentmanager` — notices, decisions, presentations, activation/signing.
- `consentportal` — server-rendered portal (`page.html`, `style.css`), history, rights forms.
- `consentworker` — signing/notification/maintenance loops.
- `consumer` — consumer HTTP API, Hydra introspection, purpose manifests, processing profiles.
- `discovery` — approved adapter descriptor + fail-closed verification of public adapter metadata before each dispatch.
- `enforcement` — shared withdrawal/redemption transaction authority.
- `evidence/admission`, `evidence/anchoring`, `evidence/custody`, `evidence/dedi`.
- `platform/outbox` — outbox append + per-subscriber delivery with leases; `platform/testdb`.
- `retrieval` — one-dispatch protected data route + recovery loop (≤32 expired running dispatches per pass; FAILED before admission, DELIVERY_UNKNOWN after; never re-calls adapter).
- `rights` — operator queue/actions.
- `subjectbinding` — gateway side of subject verification.

Storage:
- PostgreSQL via pgx v5. Encrypted browser TTL state in table `browser_state`: AES-256-GCM, kind/digested key/binding/expiry as AAD, expiry checked against DB time on every read, atomic `DELETE … RETURNING` for one-time consumption; key from `GRAMSTACK_AUTH_KEY` (32 bytes, base64); no overlapping key rotation. Cookies: Secure, HttpOnly, SameSite=Lax, `__Host-` prefix on HTTPS. First-party session ≤ min(request, upstream auth, Hydra token, 10 min). — `internal/authn/README.md`
- Accepted snapshots hold the sensitive locator in protected SQL; no source records stored by the gateway.

Migrations (`services/gateway/migrations/`, 16 files, embedded via `go:embed`, SHA-256 checksummed in `schema_migrations`, applied under `pg_advisory_lock(0x4752414d535441)`, each in its own transaction; changed checksum = error; startup never applies DDL — explicit `gramstack migrate`):
- `0001_core` — `access_requests`, `consent_state`, `disclosure_reservations`, `outbox`
- `0002_consent_manager` — `consent_requests`, `consent_notices`, `consent_decisions`, `consent_artefacts` + `gramstack_immutable_consent_row()` trigger function ("consent provenance rows are immutable") on each
- `0003_request_cancellation` — adds CANCELLED to status check
- `0004_accepted_requests` — `accepted_requests` (immutable)
- `0005_browser_state` — `browser_state`
- `0006_consent_presentations` — `consent_presentations`, `consent_decision_presentations`
- `0007_outbox_delivery` — `outbox_deliveries` (per-subscriber), due indexes
- `0008_authorization` — `registry_policy_versions`, `registry_policy_heads`, `retrieval_grants`, `grant_idempotency` (immutable)
- `0009_evidence_custody` — `evidence_receipts` (immutable, `one_release_evidence` unique), `evidence_anchor_state`
- `0010_gateway_retrieval` — `gateway_retrieval_attempts` + immutable dispatch-binding trigger
- `0011_anchor_immutability` — immutable verified anchor trigger
- `0012_handling_reports`, `0013_handling_report_order` — `disclosure_handling_reports`
- `0014_consent_history_owner` — `consent_history_owners`
- `0015_rights_cases`, `0016_rights_case_events`
- Migration tests: `migrations/migrations_test.go`.

## Adapter SDK and the LokOS reference adapter

**Go adapter SDK** — module `github.com/theflywheel/GRAMStack/sdk/go/adapter` (go.mod `go 1.24.0`), tag `sdk/go/adapter/v0.1.0`, resolvable anonymously via `proxy.golang.org` + `sum.golang.org` (README includes the verification snippet). — [GH](https://github.com/theflywheel/GRAMStack/blob/main/sdk/go/adapter/README.md)
- `Provider` interface: `Resource() Resource` (name, version, fields) + `Fetch(ctx, Subject, fields) (Data, error)`; `ReadSelected` validates field selection *before* source access and strips unrequested fields (projection primitive, not an authorization boundary). — `sdk/go/adapter/provider.go`
- Subject verification: `NewVerification(VerificationConfig)` → handler for `POST /internal/v1/subject-verifications`, contract `VerificationVersion` 0.1.0; recomputes snapshot digest, enforces fields/expiry, calls registry verifier, converges live retries on one context bound to request + principal + private issuer/subject digest.
- `NewSQLContextStore(db, key)` — host-supplied PostgreSQL (`database/sql`), 32-byte key; AES-GCM encrypted mappings with authenticated metadata; TTL enforced by SQL on every read; explicit `Migrate`.
- `NewGrantVerifier(issuer, audience, keys, allowLoopback)` — strict ES256 `gramstack-grant+jwt`.
- `NewRetrieval(RetrievalConfig)` → handler for `POST /internal/v1/retrievals` (verified gateway service mTLS, core 0.3.0). Requires registry/method, provider, grant verifier, context store, attempt store, authority + evidence clients, evidence signing keys, `batch`|`synchronous` profile, concurrency 1–64.
- Processing order (SDK README): durable local claim → new atomic reservation (gateway redeem) → durable source-start checkpoint → one provider call → exact projection → canonical salted response commitment → signed evidence → protected evidence checkpoint → durable custodian ack → release-start checkpoint → response write/final outcome. Concurrency slot held through response writing.
- `NewSQLAttemptStore(db, adapter, key)` — schema version 2, looplab/fsm transitions + SQL row/version checks; unique attempt/request/grant slots survive restarts; identical duplicate returns 409 (no cached data, no second fetch); crash after claim occupies the slot permanently.
- `NewAuthorityClient(origin, client)` — `Redeem`, `Record`; strict bounded RPCs, no redirects, no app-level retries.
- `NewEvidenceSigner`, `VerifyEvidence`; `ServiceTLS`, `ServiceClient`, `CheckService` (pinned mTLS); `Canonical`, `Digest`, `SnapshotDigest`, `Decode` (strict JSON).
- `RetrievalService.DiscoveryHandler()` — anonymous `GET /.well-known/gramstack-adapter` and `/.well-known/gramstack-adapter/jwks.json` (discovery profile 0.1.0), public P-256 keys only; mounted on public listener separate from mTLS RPCs.
- Conformance package `sdk/go/adapter/conformance`: `CheckProvider` (exact projection, one native read, zero reads on invalid scope/missing mapping/cancel), `CheckDiscovery` (anonymous fetch, versions/cache policy, protected RPCs 404 on public listener), `CheckAuthorityClient`, `CheckRetrieval` (grant rejection, forwarded identity without TLS rejected, no replay with same or new attempt ID).
- Release rehearsal: `scripts/rehearse-sdk-release.sh HEAD` (temp Go module proxy) and `--published HEAD`.

**LokOS reference adapter** — module `github.com/theflywheel/GRAMStack/adapters/lokos`, pins SDK `v0.1.0`; binary `cmd/lokos-adapter`. — [GH](https://github.com/theflywheel/GRAMStack/blob/main/adapters/lokos/README.md)
- Resource `shg.membership` v1, fields `membership_status` (must be `active`|`inactive`|`suspended`) and `savings_summary` (`{amount: <decimal json.Number>, currency: "INR"}`, negative/missing rejected, decimal representation preserved). — `adapters/lokos/provider.go`
- Public `PORT` listener: liveness/readiness + discovery manifest/JWKS (when retrieval configured). Private `ADAPTER_TLS_PORT` (default 8443) mTLS: subject verification + retrieval.
- `lokos-adapter migrate` installs context + attempt schemas; startup verifies both checksums; `/readyz` 2 s read-only probe.
- Env (names): `ADAPTER_STATE_DATABASE_URL`, `ADAPTER_STATE_KEY`, `SERVICE_CA_FILE`/`SERVICE_CERT_FILE`/`SERVICE_KEY_FILE`, `LOKOS_SOURCE_URL`, `LOKOS_SOURCE_SERVER_NAME`, `ADAPTER_DEMO_VERIFIER` (dev/demo only), `ADAPTER_RETRIEVAL_CONFIG_FILE`, `ADAPTER_EVIDENCE_SIGNING_KEY_FILE`.
- Native HTTP client disables connection reuse so a GET is never implicitly retried after an ambiguous disconnect.
- Gateway contains no LokOS-specific code; it loads approved adapter origins/server names from registry descriptors.
- README explicitly: "This is not a claim that a real LokOS API has been integrated."

**Fictional native LokOS source** (`mocks/lokos/`): separate module, not the LokOS API; two fictional membership/savings fixtures + explicit issuer/subject→record bindings file; requires `GRAMSTACK_ENV=development|demo`; mTLS on every route incl. health, only the `lokos-adapter.gramstack.internal` cert accepted (gateway cert insufficient); routes `POST /native/v1/verify-subject`, `GET /native/v1/members/{handle}`; returns responses marked `demo: true`; default port 8444; private filesystem-based fault controls (`MOCK_VERIFICATION_GATE_DIRECTORY`, `MOCK_READ_GATE_DIRECTORY`: unavailable/offline/disconnect/block/read log) for tests, no remote control API.

**Adapter discovery profile** (`specs/adapter-discovery/0.1.0/`, `services/gateway/internal/discovery/`): operator `Approve` freezes descriptor (origins, identity, resources, method, copied P-256 keys). `Verifier.Check` fetches only the two fixed well-known paths, no credentials, no redirects, bounded body/time, strict versions, rejects unknown/ambiguous fields, compares exact approved key points. Newly advertised keys/resources never extend authority. Failure → `ADAPTER_NOT_READY` before SQL dispatch.

## Application SDKs (Go / Python / JavaScript)

Overview: `sdk/README.md` ([GH](https://github.com/theflywheel/GRAMStack/blob/main/sdk/README.md)); docs `docs/content/developers/sdks/`. All Apache-2.0, version 0.1.0, target core 0.3.0 + application-auth profile 0.1.0.

| Language | Package | Runtime | Distribution |
|---|---|---|---|
| Go | `github.com/theflywheel/GRAMStack/sdk/go/client` | Go 1.26+ | module tag `sdk/go/client/v0.1.0` |
| Python | `gramstack-client` (import `gramstack`) | Python 3.10+ | wheel on GitHub release `client-sdks-v0.1.0`, not PyPI; dep `PyJWT[crypto]>=2.15.1,<3` |
| JS/TS | `@gramstack/client` (+ `@gramstack/client/browser`) | Node 22+ | tarball on GitHub release, not npm registry; dep `jose ^6.1.0` |

Data/consent client calls:
- Go (`sdk/go/client/client.go`): `New(Config)`, `Create(ctx, key, AccessRequest)`, `Status(ctx, id)`, `Cancel(ctx, id)`, `IssueGrant(ctx, id, key)`, `Retrieve(ctx, *Grant, fields)`, `HistoryURL(registry)`, `WaitForConsent(ctx, id, interval)`. `Grant` String/GoString print "GRAMStack retrieval grant (redacted)". Resource fields kept as `json.RawMessage`.
- Python (`sdk/python/src/gramstack/client.py`): `Client.create(idempotency_key, request)`, `status`, `cancel`, `issue_grant(request_id, idempotency_key)`, `retrieve(grant, fields)`, `history_url(registry)`, `wait_for_consent(request_id, *, timeout, interval=1)`. Errors: `GramstackError`, `TransportError`, `AlreadyAttempted`, `RemoteError`. Fractional numbers as `Decimal`. Uses stdlib `http.client`/`ssl` for transport.
- JS (`sdk/javascript/src/index.d.ts`): `new Client(config)`; `create`, `status`, `cancel`, `issueGrant`, `retrieve` (returns `data`, `receipt_id`, `rawJSON` for decimal-aware parsing), `historyURL`, `waitForConsent(id, {timeout, interval?, signal?})`. Same error classes + `AuthenticationError`. Config: `publicOrigin`, `tokenURL`, `clientID`, `clientSecret`, `dataOrigin`, `dataServerName`, `ca`, `certificate`, `key`, `allowLoopback`.
- Browser helper (`sdk/javascript/src/browser.d.ts`): `consentURL(interactionURL, gatewayOrigin)` (validate handoff), `openConsent(...)` (requires user gesture). No credentials in browser.

Standalone application sign-in calls:
- Go `sdk/go/client/auth.go`: `NewAuth(ctx, AuthConfig, LoginStore)`, `Begin(ctx, browserBinding)`, `Complete(ctx, browserBinding, callbackURL)`, `Login(w, r)`, `Callback(w, r)`; `NewMemoryLoginStore()` (dev only).
- Python `auth.py`: `AuthClient.begin(browser_binding)`, `complete(browser_binding, callback_url)`; `LoginStore` protocol (`save_login`, `take_login`); `MemoryLoginStore`.
- JS: `AuthClient.create(config, store)`, `begin`, `complete`; `LoginStore` (`saveLogin`, `takeLogin` — must atomically consume only an unexpired transaction for that browser binding); `MemoryLoginStore`.
- Returned `Identity`: `issuer`, `subject` (application-scoped pairwise), `authenticated_at`, `expires_at`.

Behaviour guarantees (sdk/README.md): retrieval has no automatic retries, redirects, speculative fetch or shared cache; grant handle marked attempted *before* sending (disconnect/timeout/malformed response keeps it spent → `AlreadyAttempted`); create/grant use caller idempotency keys; revoked cached OAuth tokens invalidated, retries left explicit; consent waiting polls metadata only; responses validated for contract version, duplicate fields, trusted locators, exact projection.

Validation: `scripts/test-client-sdks.sh` runs shared isolated TLS/mTLS + signed OIDC fixtures (`sdk/conformance/server.py`) across all three languages. Python SDK also exercised via a local connector in a separate FastAPI product; report `sdk/examples/python-playground.md` records 31 passed, 1 optional live Bhashini test skipped (that external product and its revision: see the report; unverified beyond the report).

## Identity (eSignet integration, mock OIDC provider)

- **Hydra** v26.2.0 = OAuth/OIDC engine; three entry paths (`docs/content/implementation/authentication.md`): consumer client credentials (backend token), standalone application sign-in (app-scoped identity), request-bound person sign-in (principal correlated to a sharing request). None of them alone authorizes retrieval. Hydra admin stays private.
- Hydra profile: remembered login/consent disabled, no refresh tokens, opaque subjects. Hydra verification profile RS256/ES256.
- **OIDC provider adapter** — module `github.com/theflywheel/GRAMStack/adapters/auth/oidc` ([GH](https://github.com/theflywheel/GRAMStack/blob/main/adapters/auth/oidc/README.md)): `New(ctx, profile, credentials, callback, options)`, `Begin(transaction)`, `Complete(code, transaction)` → normalized `VerifiedPrincipal`. Validates signature, issuer, sole audience, nonce, azp, exp, nbf, iat and fresh signed `auth_time` (within 5 min). Supports pinned RS256/ES256/PS256 ID tokens. Token endpoint auth: `private_key_jwt` (PKCS8 RSA 2048–8192, PS256 assertions, `iss=sub=client_id`, random jti, 60 s lifetime, audience = issuer or token endpoint per profile) or `client_secret_basic`. Public profile schema `gramstack.auth.oidc/v1`. Discovery/token/JWKS redirects refused. `acr` passed through verbatim with provenance; no invented assurance equivalence.
- **eSignet specifics**: profile uses `private_key_jwt` + PS256 assertions with *issuer* audience (README notes the eSignet Postman sample's token-endpoint audience does not work with the pinned release) and PS256 ID tokens. Demo-only `jwks_certificate_metadata: ignore` option (requires `AllowDemo`) strips only malformed optional `x5c` cert metadata that the official mock identity service publishes (negative-serial cert); JOSE signature checks still mandatory; no process-wide x509 relaxation.
- Local stack `infra/esignet/` ([GH](https://github.com/theflywheel/GRAMStack/blob/main/infra/esignet/README.md)): official eSignet 2.0.0 service + UI, official mock identity system 0.14.0, PostgreSQL, Redis, images pinned by digest, ports bound to 127.0.0.1, `compose.yaml`, `init-demo.py` (fresh isolated instance with generated ports/passwords), `check.py`. MPL-2.0 license file included for eSignet-derived config.
- `tools/esignet-demo` — development-only onboarding of an ephemeral client/key and the fictional Sunita/Rani identities; derives pairwise subjects via real OIDC for the mock source bindings.
- Hosted: Railway services `esignet`, `esignet-ui` (public), `esignet-mock`, `esignet-db`, `esignet-redis`; public probe shows 4 probed management routes return 404 (`DEMO-CAPABILITIES.md`).
- **Fictional OIDC provider** `mocks/identity` ([GH](https://github.com/theflywheel/GRAMStack/blob/main/mocks/identity/README.md)), binary `cmd/demo-idp`: discovery, JWKS, explicit fictional-user selection (only Sunita and Rani), RS256 ID token, nonce, S256 PKCE, confidential-client exchange, short expiries, single-use in-memory codes, bounded queue. Startup only with `GRAMSTACK_ENV=development|demo`; discovery marks `gramstack_demo`, which the gateway rejects unless `demo_upstream` is enabled in dev/demo. Optional `OIDC_FORM_RETURN_ORIGINS` (frozen CSP sources; no extra redirect URIs). Used for fast tests and hosted CI's browser job.
- **Application-auth profile 0.1.0** (`specs/application-auth/0.1.0/README.md`): enrolled clients under `authentication.application_clients` with exact callbacks; pairwise subject = domain-separated HMAC over client ID + upstream issuer + subject keyed by `GRAMSTACK_APPLICATION_SUBJECT_KEY` (32 bytes); flow uses `scope=openid`, `prompt=login`, `max_age=0`, 5-minute SDK transaction; consent grants only `openid` with empty access-token audience. Application clients grant neither `gramstack.access` nor offline access.
- Architecture notes MeriPehchaan/JanParichay as a candidate production integration subject to onboarding (not implemented). SAML and government identity onboarding not implemented. — `03-authentication.md`, `internal/authn/README.md`

## Specs (what's versioned, OpenAPI/JSON Schema, docs-build validation)

Index: `specs/README.md` ([GH](https://github.com/theflywheel/GRAMStack/blob/main/specs/README.md)).
- **Core protocol** versions `specs/0.1.0/`, `0.2.0/`, `0.3.0/` (current; earlier kept unchanged/immutable). 0.2.0 added consumer cancellation; 0.3.0 added CONSENT_PENDING → WITHDRAWN plus deadline-safe reconciliation of recorded stops. Each version: `protocol.md`, `consent.md`, `authorization.md`, `adapter.md`, `evidence-and-state.md`, `conformance.md`, `openapi.json` (OpenAPI 3.1), `schemas.json` (JSON Schema 2020-12), `lifecycle.json`, `examples.json`.
- 0.3.0 numbers (computed from files): 19 HTTP operations in `openapi.json`; 27 message schemas in `schemas.json` `$defs` (Error, AccessRequest, RequestSnapshot, RequestAccepted, RequestStatus, PrincipalContext, VerifiedSubjectContext, ConsentRequest, Notice, Decision, ConsentStatus, ConsentArtefact, SignedEnvelope, ConsentEvent, RetrievalGrant, GrantResponse, PresenterContext, RedemptionRequest, RedemptionResult, RetrievalRequest, MembershipData, DataResponse, EvidenceEvent, EvidenceAcknowledgement, Receipt, AdapterManifest, RegistryPolicy); 37 fixtures in `examples.json`; 16 lifecycle states.
- **Independently versioned profiles** (each 0.1.0): `subject-verification`, `consent-portal`, `adapter-discovery`, `application-auth`, `post-disclosure` (README-only), each with README + schemas/examples where applicable.
- **Runtime API catalogues** `specs/runtime/0.1.0`, `0.2.0`: OpenAPI docs for `gateway.json`, `gateway-private.json`, `adapter.json`, `sakhicredit.json` describing the deployed reference runtime (distinct from the protocol contract).
- Rules: changing required fields/meaning/authz behaviour/transitions requires a new spec version; unknown security-sensitive fields rejected; published releases immutable.
- **Docs build validation** (`docs/package.json` `build` = `verify:specs` → `publish-specs.mjs` → `assemble-design.mjs` → `verify:diagrams` → Quartz build → `export-design.mjs`):
  - `docs/scripts/verify-specs.mjs` ([GH](https://github.com/theflywheel/GRAMStack/blob/main/docs/scripts/verify-specs.mjs)): Ajv 2020 strict + ajv-formats; every fixture validates (or fails) as declared; every schema has ≥1 positive example; `@apidevtools/swagger-parser` validates OpenAPI; unique operationIds; every operation declares security (only `/.well-known/gramstack-adapter` may be anonymous); request/response schemas compile; path params declared; only GET/POST; lifecycle states = `RequestStatus.status` enum; all states reachable from initial; terminal set = states with no outgoing edges; RELEASE_ATTEMPTED must not reach FAILED; `RegistryPolicy.max_disclosures` const 1; `require_human_consent` const true; grant fixture `exp-iat ≤ 300` and `cnf.x5t#S256` length 43; data route security requires both `retrievalGrant` and `presenterMTLS`. Then validates subject-verification, consent-portal, adapter-discovery fixtures and application-auth `Identity` schema (rejects extra `access_token`).
  - `docs/scripts/publish-specs.mjs` generates Quartz pages under `docs/content/developers/specifications/` from `specs/` (do not edit generated copies) plus downloadable copies at `/static/specs/...`.
  - `verify-diagrams.mjs` (strict Mermaid parsing; DEMO-TODO mentions 29 unique diagrams across 57 blocks at one checkpoint), `verify-content.mjs`, `verify-server.mjs`.
  - Separately, `tools/api-reference/verify-routes.mjs` compares implemented business routes with the runtime OpenAPI catalogue; each Go API serves its own Swagger UI at `/swagger/` (dir via `GRAMSTACK_SWAGGER_DIR`), request execution disabled publicly.
- Docs site: Quartz 5, vendored jackyzha0/quartz at `97a2d05f80c4c50534959b1d0d41cc4b3895625e`, MIT license kept at `docs/LICENSE.txt`; Node 24, npm ≥10.9.2; architecture chapters `docs/content/architecture/01-…12-` assembled into `complete-design.md`; interactive architecture walkthrough at `/static/architecture-walkthrough.html`. — `README.md`

## SakhiCredit demo app

Live: https://sakhicredit-b9b69819.up.railway.app/ · Swagger: https://sakhicredit-b9b69819.up.railway.app/swagger/ · Source `apps/sakhicredit/` ([GH](https://github.com/theflywheel/GRAMStack/blob/main/apps/sakhicredit/README.md)) · Recorded walkthrough `docs/content/media/sakhicredit-hosted.mp4` (docs page `/demos/sakhicredit/walkthrough`).

What it is:
- Independent Go module consuming the platform only via the Go application SDK (no gateway internals). Binary embeds responsive English UI (`internal/application/web/`: `index.html`, `app.js`, `app.css`), served at `/`, no Node at runtime, only locally served assets. Own PostgreSQL DB/role. Requests SHG membership and optionally savings (INR) for credit eligibility under `terms-v1`, single use, 5-minute requested access. Makes no lending/eligibility decision.
- Product API 0.1.0 (header `Sakhicredit-API-Version: 0.1.0`, all `no-store`): `GET /api/session` (cookie + `csrf_token`), `POST /api/applications` (`{member_reference, include_savings}` + `Idempotency-Key`), `GET /api/applications/{id}` (local only), `POST /api/applications/{id}/refresh`, `POST /api/applications/{id}/retrieve`, `POST /api/applications/{id}/cancel`, `GET /healthz`, `/readyz`. With sign-in: `GET /api/identity`, `GET /auth/gramstack/login`, `GET /auth/gramstack/callback`, `POST /auth/gramstack/logout`. POSTs require exact Origin + `X-CSRF-Token`.
- Product FSM: CONNECTING → WAITING → READY → FETCHING → COMPLETE, plus cancellation, blocked/expired, UNKNOWN. Single FETCHING claim with immutable 45 s recovery deadline committed before calling the data endpoint; failed/ambiguous/abandoned → UNKNOWN, cannot fetch again. Cancellation persists a product-side fence (CANCELLING) first, then calls platform cancel.
- Storage: locator and received result AES-GCM encrypted, bound to application + browser owner + payload purpose (`SAKHI_STORAGE_KEY_FILE`, 32 bytes); idempotency comparison via keyed digest; session tokens stored as hashes; CSRF derived from product key with separate label. Encrypted result committed before it is served. Applications/results inaccessible after 1 h; browser sessions expire after 2 h, no sliding renewal; maintenance removes ≤32 expired apps + ≤32 sessions + classifies ≤32 abandoned fetches per pass. Bounds: 8 active API ops, 35 s per request, 5 s result checkpoint. Schema: `internal/application/schema.sql` (migration 1), `schema-auth.sql` (migration 2: encrypted one-use login transactions + identity sessions).
- Reload returns the stored copy; never a second platform disclosure.
- Uses Playwright-core (dev-only, pinned) to drive an installed headless Chrome for browser acceptance (`apps/sakhicredit/tests/`, `package.json`).

The 3 hosted browser scenarios (DEMO-CAPABILITIES.md "Hosted app deployment" row; DEMO-TODO.md "Hosted SakhiCredit acceptance"): hosted Chrome verified
1. **approval** with exact two-field disclosure (membership status + savings summary),
2. **membership-only disclosure** (savings unchecked at creation),
3. **refusal** — declined notice, SakhiCredit shows declined state with retrieval disabled.
DEMO-TODO also records for the hosted run: result reload, and no grant/OAuth secret in product API bodies.

Local suite: 7 headless Chrome scenarios against official eSignet, Hydra and DeDi (DEMO-CAPABILITIES "Acceptance evidence"); D11 entry in DEMO-TODO.md lists coverage: desktop/mobile layout, membership-only scope, one native read, protected result after reload, consent-receipt download/JSON, new application, lost-creation-response recovery with same ID, network/cancellation recovery, source outage without retry, SQL expiry. Combined local run verified 12 retained DeDi disclosure commitments offline.

User-visible journey (docs `demos/sakhicredit/try-it.md`, `walkthrough.md`): "Sign in with GRAMStack" (eSignet UIN/VID + OTP, fictional identity) → start application with fields → "Review sharing request" opens platform tab (separate person sign-in, registry verification, exact notice) → approve/decline → "Get approved details" → "View access audit in consent history" (card shows recipient application, field(s), approval-use time, authorization event ref, UTC response time, signed receipt ref, "1 of 1 authorized retrievals used", DeDi status "DeDi anchoring pending" → "DeDi commitment verified") → sign out. Walkthrough video also shows refused request, history, receipt export and a correction case queued for the registry; live audit at ~1:51.

## Deployment

**Helm** — `infra/helm/gramstack/` ([GH](https://github.com/theflywheel/GRAMStack/blob/main/infra/helm/gramstack/README.md)), chart `gramstack` v0.1.0, templates `workloads.yaml`, `_helpers.tpl`.
- Deploys gateway + LokOS adapter; fictional LokOS source optional (`mockLokos.enabled`). Clients (e.g. SakhiCredit) deploy separately.
- Prereqs (not managed by chart): PostgreSQL with separate gateway/adapter DBs and roles, Hydra, OIDC provider (e.g. eSignet), registry source, DeDi node if anchoring; existing Secrets (chart generates no credentials, registers no OAuth clients, installs no policies).
- Services (release `gramstack`): `gramstack-gateway:8080` (HTTP behind HTTPS ingress), `gramstack-gateway-private:8445` (mTLS data + custody; gateway private listener must bind `:8445`), `gramstack-lokos-adapter:8080` (metadata), `gramstack-lokos-adapter-private:8443` (mTLS), `gramstack-mock-lokos:8444` (mTLS). mTLS Services are ClusterIP, outside ingress.
- Migrations run as pre-install/pre-upgrade Jobs using the existing migrate commands; optional separate `migrationSecret` for DDL credentials. NetworkPolicy on private listeners allows same-release peers + `gateway.privatePeers` / `lokosAdapter.privatePeers`.
- `values-dockerhub.yaml` pins public 0.1.0 image indexes (Linux AMD64 + ARM64) in the `flywheelai` Docker Hub workspace; images built by `.github/workflows/publish-platform-images.yml` (unverified which tags are currently published beyond what values-dockerhub.yaml pins).
- Images: four pinned Go service images (gateway, adapter, mock source, product) run as UID 10001; entrypoint (`tools/runtimefiles`) materializes a bounded secret file bundle (`GRAMSTACK_FILES_JSON` → `/run/gramstack`) and removes it from the child env. — DEMO-TODO D12 image checkpoint.

**Railway** — `infra/railway/` ([GH](https://github.com/theflywheel/GRAMStack/blob/main/infra/railway/README.md)), project `gramstack-design`, production env; IaC in `railway.ts` using Railway's TypeScript SDK (isolated Node toolchain, Railway CLI ≥5.71.0); also a `terraform/` dir (purpose unverified).
- 13 services: `docs` (public, docs.gramstack.try-dough.com), `platform-db` (PostgreSQL 17, persistent volume, separate DB+role per `CORE`, `ADAPTER`, `PRODUCT`, `HYDRA`, `DEDI`, each denied connection to peers), `hydra-admin` (private TLS 4445, runs Hydra SQL migration pre-deploy), `hydra-public` (public, https://gramstack-hydra-b9b69819.up.railway.app/), `dedi` (private TLS 8446, built from pinned upstream source archive), `esignet-redis`, `esignet-mock`, `esignet` (private), `esignet-ui` (public, https://gramstack-esignet-b9b69819.up.railway.app/), `gateway` (public, https://gramstack-gateway-b9b69819.up.railway.app/), `lokos-adapter` (public metadata, https://gramstack-adapter-b9b69819.up.railway.app/), `mock-lokos` (private), `sakhicredit` (public).
- Deploys are targeted CLI uploads from committed, allowlisted trees (`infra/railway/stage.sh`); GitHub autodeploy not enabled. Runtime secrets held in Railway, not in source/images. Helper scripts: `prepare-app-bundles.py`, `prepare-app-config.py`, `prepare-esignet.py`, `provision-hydra.py`, `check-public.py`, `check-private.py`, `check-hydra-split.sh`, `check-database.sh`, `check-dedi-image.sh`, `check-esignet-images.sh`, `verify.mjs`.
- Hosted status per DEMO-CAPABILITIES.md: SakhiCredit, gateway, adapter metadata passed readiness; fictional source + DeDi on private networking; nine private mTLS probes passed; production DeDi registry accepted a synthetic signed commitment with verified proof and idempotent retry.

**Local standalone demo**: `infra/demo/run.py` — starts official eSignet (Compose), builds Go services and pinned DeDi node, creates private SQL DBs, runs migrations, registers clients, starts mock source/adapter/gateway/SakhiCredit on loopback/Unix sockets with generated mTLS identities and fresh ports/credentials; `infra/demo/verify-evidence.py`. Requires Python 3.10+, Go 1.26.8, Docker Compose, PostgreSQL 15 binaries, checksum-verified Hydra v26.2.0, DeDi-node checkout at `dbdb9f6…`. — `infra/demo/README.md`

Other dev tooling: `tools/devcerts` (dev cert generation), `scripts/check-go.sh`, `scripts/test-postgres.sh`, `scripts/test-hydra.sh` (feature-flagged suites `GRAMSTACK_TEST_AUTHN/BINDING/PORTAL/WORKERS/AUTHZ/CUSTODY/RETRIEVAL/DISCOVERY/ANCHORING/PRODUCT/PRODUCT_UI/ESIGNET`), `scripts/test-dedi.sh` (real DeDi node + temp Postgres, synthetic commitments only), `scripts/test-images.sh`, `scripts/test-client-sdks.sh`.

## What's real vs simulated vs unsupported

From `DEMO-CAPABILITIES.md` ([GH](https://github.com/theflywheel/GRAMStack/blob/main/DEMO-CAPABILITIES.md)) and `docs/content/demos/sakhicredit/capabilities.md`:

Real / working:
- Application, request progress, approved fields — local + Railway (no lending decision).
- OAuth client authentication — official Hydra, local + hosted; public discovery passes; hosted demo clients registered.
- Person authentication protocol — official eSignet + its UI complete OIDC login (identity backend is mock; see below).
- Consent + withdrawal — exact English notice, explicit confirmation; downloaded receipt binds exact rendered notice + fingerprint to web channel, English template version, authenticated confirmation; approval/rejection/withdrawal covered (marked "Working locally").
- Scoped retrieval + replay denial — working on Railway; replay, dependency failure, restart, four-slot capacity checks passed locally.
- Evidence custody + DeDi — actual DeDi node; offline-verifiable inclusion proof; production registry accepted a synthetic commitment.
- Hosted deployment on Railway; nine private mTLS probes; consent history entry matched platform verifier.
- Adapter distribution — public Go module, LokOS pins SDK v0.1.0, downloads via public Go proxy with checksum verification.
- Extended consent/rights (local): purpose/processing versions, field explanations, recipient responsibilities, single-use, recipient-reported legal hold, fresh sign-in to history, receipt download, acknowledged correction case; operator tests for registry/recipient outcomes.

Simulated / mocked:
- Identities and OTPs (eSignet mock identity backend; fictional Sunita/Rani).
- LokOS source records — separate fictional service with synthetic membership/savings; real LokOS onboarding needs native provider + approved credentials.
- Credit-review scenario.
- Hosted CI browser job uses the fast fictional IdP (not eSignet).

Unsupported:
- Government production credentials; certification; any DPDP/DEPA/legal registration claim.
- Delegation, alternate presentation channels (voice etc.), additional identity provider profiles, voice confirmation, non-English templates.
- Independent verification of recipient actions; historical source windows (demo resource is a current summary).
- Proof of recipient deletion; proof of no access outside GRAMStack.
- Silent partial approval.
- Real lending decisions/loan offers; source writes; cross-registry identity graph.
- Synchronous DeDi custody release (gateway); cross-checkpoint consistency / witnesses.
- External signed consent-event webhooks (internal SQL delivery only).
- Overlapping key rotation for `GRAMSTACK_AUTH_KEY`.

## Numbers

Computed from the local checkout on HEAD `1c7f5d7` (git-tracked files only):
- Commits: **156** on `main`, first 2026-11-01, last 2026-11-11 (single author in git log).
- Go modules: **8** (`services/gateway`, `sdk/go/client`, `sdk/go/adapter`, `adapters/lokos`, `adapters/auth/oidc`, `apps/sakhicredit`, `mocks/identity`, `mocks/lokos`), tied together by root `go.work` (Go 1.26.0, toolchain 1.26.8); no root module.
- Go files: 165; total Go lines **25,523** (14,613 non-test, 10,910 test) — raw `wc -l`, includes blanks/comments.
- Go test functions (`func Test…(t *testing.T)`): **161**. By module (non-test LOC / test funcs): gateway 8,768 / 104; adapter SDK 1,769 / 15; client SDK 627 / 6; sakhicredit 1,354 / 14; LokOS adapter 506 / 8; OIDC adapter 307 / 4; mock identity 250 / 2; mock LokOS 341 / 1; `tools/` 606 / 7 (tools has no go.mod of its own; module membership unverified).
- Python + JS SDK source (`sdk/python/src/gramstack/*.py`, `sdk/javascript/src/*`): 1,121 lines.
- Gateway SQL migrations: 16. Gateway HTTP route patterns: 31.
- Spec 0.3.0: 19 OpenAPI operations, 27 JSON Schema message types, 37 fixtures, 16 lifecycle states. Spec families: core (3 versions) + 5 profiles + runtime catalogues (2 versions).

## Notes / inconsistencies spotted (for the author)

- `adapters/lokos/README.md` "Standalone build" and `services/gateway/internal/authn/README.md` still say the repo is private; `DEMO-CAPABILITIES.md` and `sdk/go/adapter/README.md` say it is public and resolvable via the public Go proxy.
- `IMPLEMENTATION.md` "Working increments" section is partly stale (e.g. "Next: registry-approved subject verification, consent portal…" while later bullets and the code show those done).
- Adapter SDK go.mod declares `go 1.24.0`; the client SDK and other modules require Go 1.26.
- Architecture docs describe synchronous DeDi anchoring as an option; the gateway implements only the batch profile.
