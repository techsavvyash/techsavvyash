---
title: CREST
description: Certified Record of Employment, Skilling and Training. Open digital public infrastructure for verifiable work history for informal workers.
tags:
    - projects
    - open source
    - gov-tech
---

%% RAW NOTES — to be rewritten %%

Repo: https://github.com/theflywheel/CREST. Hosted technical docs (Quartz, served from the apps door): https://crest-apps-production.up.railway.app/docs/

All paths below are relative to the repo root. `GH:` means `https://github.com/theflywheel/CREST/blob/main/<path>`. State described here is `main` at commit `94ddaaef` (PR #240, 2026-09-10/11), plus one open PR (#242) that is called out where it matters.

**The README is out of date.** Its "Status: Design complete, pre-implementation" section, its "six L1 services + notify" description, and its "only `pkg/clock` may call `time.Now()`" line all predate the implementation. The code is two deployables, notify is removed, and `pkg/clock` was deleted on 2026-09-09 (PR #225). Everything below comes from code and the current docs, not the README.

---

## Problem and first use case

- CREST stands for Certified Record of Employment, Skilling and Training. It is digital public infrastructure that gives informal workers a verifiable work history.
- First use case: trusted payments for community health workers (CHWs). The fixture world is a "Riverside bednet campaign 2026", with a `bednet-distribution` work definition and skill code `CREST-SKILL:chw.bednet-distribution.v2` (`tests/fixtures/world.yaml`).
- Source material the design was derived from (`docs/reference/`):
  - the concept note *A DPI for Livelihoods* v1.6
  - the *CREST Trusted Payments Use Case Readout Summary*
  - *CREST — Actor Journeys (17 Aug)*, an HTML screen-flow reference covering 12 journeys and persona codes G-1/G-2/G-4, P-1/P-2/P-3/P-10, F-1/F-2, W-1..W-5 and V-1..V-4
- Design documents:
  - `docs/crest-infrastructure-blueprint.html`: "the design of record", 16 sections §1–§16
  - `docs/crest-implementation-plan.html`: phases P0–P4 and gates G1–G3
  - `docs/crest-inji-architecture.html`: how the Inji stack maps onto CREST; decisions D1–D6
- Section docs: `docs/ARCHITECTURE/`, `docs/FLOWS/`, `docs/PLUGINS/`, `docs/BUILDING_ON_CREST/`, `docs/TESTING.md`, `docs/test-manifest.md`, `docs/DEPLOYMENT.md`, `docs/DEMO.md`, `docs/COMPONENTS.md`, `docs/SERVICES.md`.
- Blueprint §15 maps the 12 Actor Journeys onto the layer:
  - J1 onboarding an organisation
  - J2 setting up the instance
  - J3 setting up a project
  - J4 defining the work
  - J5 payment and putting it right
  - J6 registering a worker in the field
  - J7 a worker end to end
  - J8 attestation to credential
  - J9 checking a credential
  - J10 when something stalls
  - J11 dashboards
  - J12 systems CREST does not own
- Blueprint §16 is a cross-journey gap register: each gap has a disposition (Decided / Open / Add).

## Layering (L1 / L2 / L3)

- The admission test, repeated across the docs: "if two deployments could reasonably disagree about it and both still be CREST, it is not infrastructure." Sources: `README.md`, `docs/ARCHITECTURE/LAYERS.md`, blueprint §1.
- **L1, infrastructure:** the eleven primitives, the evidence contract, strength derivation, the credential shape, consent, and the public registries. Lives in `services/core`, `pkg/`, `schemas/` and `adapters/`.
- **L2, configuration:** terms sets, definitions, rate tables, consent floor, message wording, provider choice, adapter mappings, and window length. These are held as registry records, deployment env vars and console setup screens.
- **L3, products:** the payments application (`services/payments`) and the four React doors (`frontend/apps/*`), plus the older demo face `apps/web`.
- Rulings that moved things between layers (`docs/ARCHITECTURE/LAYERS.md`; blueprint §9, §11, §14):
  - The confirmation window is **not** infrastructure. It belongs to the payments application, and its length is programme policy (7 days in the CHW programme). Ruled 2026-08-28, issue #127; PR #218. Its member moved from core to payments without moving any rows.
  - The credential's `confirmation` block is an "application annotation", not a core field (#127).
  - Notification wording is L2. Two sentences are enforced at startup: the "you will be paid either way" sentence, and reply keywords that must live in the same config as the prompt that prints them (#59).
  - The adapter is chosen by source registration (configuration), never by the payload.
  - Tier is derived at query time, never stored.
- Profiles (blueprint §2.1): primitives are generic, and profiles instantiate them per domain.
  - **Trusted Payments profile:** `schemas/profiles/trusted-payments/profile.json`.
    - Roles: subject=`worker`, attester=`supervisor`, specifier=`programme-owner`, payer=`paying-organisation`.
    - LinkedRecord types: `payment-setup`, `payment-instruction`, `compensation`.
    - Additional schemas: `payment-handoff.schema.json` and `payment-structure.schema.json` (tranches, preconditions, deductions; structure, never price).
  - The blueprint also sketches a Training & skilling profile and a Lending (verifier-side) profile on paper. Only Trusted Payments is implemented.
  - Contract test: `tests/contract/profile_genericity_test.go` (PR #227, "the Trusted Payments profile needed no primitive field, asserted mechanically").

## Core domain model

Schemas are the source of truth. Go types are generated from them by `tools/codegen` into `pkg/schema/types_gen.go` and `schemas_gen.go` (`make generate`, with `generate-check` in CI). Validation is in `pkg/schema/validate.go`, using `santhosh-tekuri/jsonschema/v6`. Every schema has a `urn:crest:schema:...:1` `$id`.

### The eleven primitives (`schemas/primitives/`)

| Primitive | File | Key fields / enums |
|---|---|---|
| Party | `party.schema.json` | `kind` person / organisation; `displayName`, `contactRoutes`, `identityBindings`, `mergedInto`/`mergedAt`, `attributes` (self-declared bounded strings, never published, #168). "Worker" is a role, not a type |
| Terms | `terms.schema.json` | versioned permission set: `permissions`, `publishedAt`, `supersedes` |
| Authorization | `authorization.schema.json` | `partyId`, `terms`, `scope` (instance or context), `functions`, `period`, `reviewBy`, `authorityPartyId`, `approvedByPartyId`, state ACTIVE / REVOKED / EXPIRED. One object at two scopes; it replaced the old Qualification and ProjectGrant (#78) |
| Context | `context.schema.json` | project/campaign/cohort; `ownership` acknowledgement (#172), `activationGates`, `configuration`, state DRAFT / ACTIVE / CLOSED |
| Definition | `definition.schema.json` | `version`, state DRAFT → RATIFIED → ACTIVE → SUPERSEDED; `faces` {worker, platform, verifier}; `tierMap`; `authorisedAttesterFunctions`; `authoredByPartyId` / `ratifiedByPartyId`; `classification`, `counting`, `extensions`, `pendingFields`, `skillCode`, `tierSemantics` |
| Unit | `unit.schema.json` | "an instance of a defined activity happened, independent of who did it": `definition` (versionedRef), `contextId`, `outcome`, `period`, `geography`, `enrichment`, `provenance` |
| Claim | `claim.schema.json` | `unitId`, `partyId`, `share`, `matched`, state DRAFT / NOTIFIED / ACCEPTED / DISPUTED, `confirmation`. "The only place actor and activity meet" |
| Credential | `credential.schema.json` | CREST's bookkeeping row: `claimId`, `format`, `issuer`, `subjectRef`, `statusListEntry`, `provenance`, `definition`, `digest` |
| Consent | `consent.schema.json` | `moment` enrolment / issuance-confirmation / disclosure; `captureMethod` screen / sms / ussd / voice / assisted; `artefactRef`; `revokedAt` |
| Contest | `contest.schema.json` | challenge to a Claim, Credential or LinkedRecord; state OPEN / UPHELD / REJECTED / WITHDRAWN; never touches the Unit |
| LinkedRecord | `linked-record.schema.json` | typed, versioned attachment keyed to a Unit, Claim or Definition. The extension point for money and endorsements |

- `common.schema.json` holds the shared `$defs`: id, did, timestamp, period, versionedRef, outcome, sourceClass, captureMethod, provenance, sourceExposure, identityAssurance (IA-0..IA-3), tier.
- Unit/Claim split (blueprint §2): one unit can carry several claims (team work), and a disputed claim leaves the unit intact. No API accepts "activity + actor" as one write.
- `docs/BUILDING_ON_CREST/PRIMITIVES.md` lists **Source** as a primitive and treats LinkedRecord and Presentation as "objects that ride on these". That list differs slightly from the blueprint's §2 table, which has LinkedRecord and no Source.
- Deliberately not primitives: Worker, ProjectGrant, CompensationRecord, Qualification.

### Definitions: three faces, versioned, immutable once ACTIVE

- Blueprint §7 says "one record, three projections — never three documents". In the schema the faces are:
  - **worker:** `summary`, `evidenceInPlainLanguage`, `tierCeiling`
  - **platform:** `sourceSystems`, `requiredFields`, `schemaRef`
  - **verifier:** `authorisedIssuers`, `specifierPartyId`, `specifiedAt`
- `GET /v1/definitions/{id}/faces/{face}` serves one projection (`services/core/definitions/routes.go`).
- Separation of duties: the ratify call refuses the author with `409 self_ratified` (`services/core/definitions/routes.go`).
- Every governance act (submit, ratify, activate, payment-handoff) appends an event row in the same transaction. The table is append-only, and `services/core/definitions/events.go` has no UPDATE or DELETE path. Read it with `GET /v1/definitions/{id}/events`.
- Ratification can name `pendingFields`, which is a recorded state (P-3 wave, PR #194).
- Tier numbering is "reference numbering": 1 is strongest, 3 weakest. Older definitions declare `tierSemantics: legacy-v0` and are translated `4 - tier` without rewriting signed facts (`pkg/strength/strength.go` `referenceTier`).

### WorkEventCredential (`schemas/credentials/work-event-credential.schema.json`)

- `credentialSubject.id` is the pairwise subject reference (`did:crest:party:…`).
- `credentialSubject.workEvent` contains:
  - `claimId` and `eventId` (the unit), kept separate so a dispute cannot destroy the unit
  - `definition` {id, version}
  - `definitionProof` {namespace, registry, record, version, digest}. This is optional; it is absent when no transparency log is configured, and it carries no node URL.
  - `skillCode`, `activity`, `outcome`, `period`, `geography`
  - `evidenceFields`: field **names** only, never values, so an offline verifier can reach the same tier
- `credentialSubject.provenance`: facts only (sourceClass, captureMethod, adapterRef, receivedAt, sourceRecordRef, sourceExposure, systemRef). **No tier field.**
- `credentialSubject.confirmation`: {route: self | auto | assisted | review, at}.
- `issuerAuthority`: {orgId, qualificationRef (instance-scoped Authorization), grantRef (context-scoped Authorization)}. These always point at an organisation's authorization, never a person's (#68).
- `credentialStatus`: BitstringStatusListEntry, purpose revocation.
- `proof`: DataIntegrityProof, cryptosuite `eddsa-jcs-2022`.
- The JSON-LD context is served from `apps/contexts/work-event-v1.json`, with `@vocab` defined. It is needed by the Inji wallet path.

### Evidence record (`schemas/evidence/work-evidence-record.schema.json`)

- Mandatory core: `activity`, `outcome {value, unit}`, `workerJoiningIdentifier`, `period`, `provenance`.
- Optional: `geography` (coarse only) and `enrichment`.
- Provenance is attached by the adapter and validated by the pipeline. Whatever the source asserts about its own trustworthiness is ignored.
- sourceClass values: `national-system`, `institutional-system`, `programme-system`, `supervised-capture`, `self-reported`.
- captureMethod values: `system-of-record`, `digital-capture`, `supervised-manual`, `unsupervised-manual`.
- sourceExposure values: `push-api`, `consent-pull`, `signed-batch`, `supervised-upload`. This field is carried and never read by the strength function.

Other schemas:
- `schemas/reference/skill.schema.json`: skill list entries, published to the DeDi `skills` registry (PR #77).
- OpenAPI contracts in `schemas/openapi/`: `parties.yaml` (about 3,000 lines), `definitions.yaml`, `evidence.yaml`, `verification.yaml`, `confirmation.yaml`, `payments.yaml`.

### Trust strength: facts stored, tier derived (`pkg/strength/strength.go`)

- `Evaluate(Facts, Definition, *SourceAssessment) Result` is a pure function with nowhere to write.
- Inputs: provenance, `PresentFields`, and `IdentityAssurance`, which is derived from bindings at evaluation time.
- The first matching `tierMap` rule wins. Each rule matches on sourceClass, captureMethod, required fields and minimum identity assurance.
- Caps are then applied in order:
  1. **capture floor:** self-reported or unsupervised-manual capture can reach at best tier 3; supervised-manual at best tier 2
  2. the definition's worker-face `tierCeiling`
  3. the current per-project `SourceAssessment.MaxTier`
- The `Result` carries `Because[]`, the reasons in order, plus `MatchedRule`.
- Test vectors live in `pkg/strength/testdata/vectors.json`; the tests are `strength_test.go` and `reference_test.go`. `TestTransportDoesNotAffectStrength` is referenced in comments.
- Source assessments are keyed by `(context_id, system_ref)` (verification migration 0009, PR #207). Downgrading a source in one project caps nothing in another, and clearing it restores every credential with no reissuance. Routes: `POST`/`GET /v1/source-assessments` and `DELETE /v1/source-assessments/{adapterRef}`.
- Blueprint §16 says external-institution evidence is capped at tier 2 and is "implemented as `strength.ExternalInstitutionCeiling`". **I could not find that symbol anywhere in Go code (unverified / possibly not implemented).**
- Identity assurance (blueprint §4.1; `services/core/parties/assurance.go`):
  - IA-3 anchor-verified, IA-2 document-seen, IA-1 contact-verified, IA-0 asserted.
  - It is derived from live bindings, and the highest live binding wins.
  - Binding an anchor later upgrades the reading of credentials already issued, with no reissuance (scenario `TestAWorkerWhoBindsAnAnchorLaterIsUpgradedWithoutLosingAnything`).

## Worker guarantees W1–W10 (blueprint §11)

These are the "ten worker guarantees". The blueprint's wording maps each one to the mechanisms that enforce it:

- **W1–W2.** A worker can exist without a document, phone or literacy, and assisted registration counts the same. Mechanisms: a minimal worker record (a name and one contact route), late identity binding, voice consent, and an agent-marked record of the same shape (§4, §9).
- **W3.** Work is recorded without a device. Evidence arrives from source systems and supervisors and never requires worker hardware (§8).
- **W4.** The worker is found again in the next campaign. Duplicates are held and never merged; a custodian merges only with the worker's confirmation (§4).
- **W5–W6.** The worker can see what was done, what is owed, and why things bounced. Mechanisms: a confirmation window with stated reasons, and a compensation record its subject can read (§9, §10).
- **W7.** Provable to a stranger in a minute, offline. The full signed VC goes into a PixelPass QR/NFC payload, with a printed card path (§5).
- **W8.** Proving work does not mean surrendering identity. Mechanisms: pairwise DIDs, a non-identifying bare-scan payload, scoped disclosure consent, and an SD-JWT roadmap (§4, §5, §9).
- **W9.** The worker keeps everything when the employer ends. The credential is the worker's and portable by construction. The deployment-local credential store (#91) is the operator's copy, not the worker's only one, and Certify re-fetch is always available.
- **W10.** A reachable person looks at problems. The dispute record is L1, and a project cannot activate without a named support contact.

The six engineering rules serve the guarantees but are **not** W-numbers. This was finding #57 (PR #211). The rules are in `docs/ARCHITECTURE/INVARIANTS.md` and `CLAUDE.md`:

1. Trust strength is derived, never stored. Enforced in `pkg/strength` and in verification on every verify.
2. A unit and a claim are separable. In evidence, a Unit is keyed by the work and a Claim links a Party; a dispute opens a contest and never deletes the unit.
3. Every confirmation-window exit releases payment. In payments/attestation, all four exits enqueue a release (`TestADisputeStillReleasesPayment`).
4. Never persist a raw national ID or biometric. Enforced by `pkg/pii`, the parties bindings, evidence redacting before storage (including the unclear queue and the dedupe key), and a pre-commit fixture check.
5. Probable matches hold, never auto-merge. Parties answers 409 with a hold record, which is resolved by the worker's confirmation followed by the custodian's decision. `merges_without_confirmation` is a monitored metric.
6. Every held payment has a reason with an owner. A DB CHECK on `instructions` enforces this (see Payments).

Test-manifest status: the W1–W10 rows in `docs/test-manifest.md` are marked `planned` as a dedicated executable invariant suite (`make test-invariants`, G3 #33). The individual mechanisms are covered by the unit tests and harness scenarios listed below.

## Services

Since PR #151 (2026-08-29, issue #150) there are **two deployables** (`docs/SERVICES.md`, `docs/ARCHITECTURE/SERVICES.md`):

- **`crest-core`** (`services/core/main.go`, local port 59000) has four members: parties, definitions, evidence and verification. Each member keeps its own Postgres schema, migrations, outbox and route family.
- **`crest-payments`** (`services/payments/main.go`, local port 59006) has two members: payments and attestation. This is the application layer.

Other details:
- The old names `crest-registry`, `crest-definitions`, `crest-evidence` and `crest-verification` are proxy aliases onto core; `crest-confirmation` is an alias onto payments.
- The `registry` service was renamed `parties` in PR #112 (#50).
- `notify` was removed in PR #151. Notifications are "dropped entirely for now", which is a recorded gap.
- The earlier history was six L1 services (registry, definitions, evidence, confirmation, verification, payments) plus notify. Confirmation and payments were merged into one deployable by PR #145 (#129). Issuance moved from confirmation to verification in PR #143 (#137).
- Shared service bootstrap is in `pkg/service` (`compose.go`, `deployment.go`, `metrics.go`).
- Startup refuses bad config (`pkg/service/deployment.go`):
  - a mock-host provider URL outside development
  - non-HTTPS in production
  - any non-positive duration among `CONFIRMATION_WINDOW`, `SWEEP_EVERY`, `SOURCE_MONITOR_EVERY`, `CLOCK_SKEW_ALERT`, `HELD_RETRY_EVERY`, `OUTBOX_RETRY_EVERY`, `CREST_RECOVERY_OVERRIDE_REVIEW`, `CREST_INVITE_TTL`, `CREST_PRESENTATION_REQUEST_TTL`, `CREST_BINDING_CACHE_TTL`
- Request conventions (`docs/BUILDING_ON_CREST/API_SURFACE.md`):
  - every call carries a Bearer OIDC token
  - every mutation carries an `Idempotency-Key`
  - acting for someone else uses `X-CREST-On-Behalf-Of` plus an `act-for-party` grant
  - private list reads must name a `contextId`; unscoped reads are refused
  - errors are `{code, message}`
- `/internal/*` routes are service-to-service only and refused at every door's nginx.

### parties (`services/core/parties/`, 22 migrations)

- **Owns:** Party, Terms, Authorization, Context (projects) and Consent.
- **Key routes** (from the `mux.HandleFunc` patterns):
  - **Instance:** `GET /v1/instance`, `POST /v1/instance/setup`.
  - **Organisations:** `POST /v1/organisations`, `.../terms-acceptance`, `.../terms-requests`, `.../decision`, `GET .../registration`, `.../roles`, `.../invitations`, `GET /v1/registrations`.
  - **Terms requests:** `POST /v1/terms`, `/v1/terms-requests/{id}` with `documents` (PUT), `submit`, `checks`, `decision` and `withdraw`.
  - **Parties and enrolment:** `POST /v1/parties`, `POST /v1/enrolments`, `POST /v1/parties/{id}/identity-bindings`, `.../consents`, `.../recovery-contacts`, `.../roster-ids`, `GET .../assurance`, `.../enrolment-consent`, `.../identifiers`.
  - **Authorizations:** `POST /v1/authorizations`, `.../{id}/revoke`, `GET /v1/authorizations/mine`, `/permits`, `/overdue`.
  - **Projects:** `POST /v1/projects` and `/v1/projects/{id}/` with `configurator`, `ownership-decision`, `activation`, `activation/gates`, `activation/gates/{name}/satisfied`, `composition/{choice}`, `partner-grants`, `finance-link`, `support-owner`, `roles` and `invitations`.
  - **Invitations:** `POST /v1/party-invitations/claim`, `/v1/invitations/{id}/decision|questions`.
  - **Resolution and holds:** `GET /v1/resolve`, `/v1/holds`, `POST /v1/holds/{id}/confirm|resolve`, `GET /v1/holds/metrics`.
  - **Recovery:** `/v1/recoveries` with `confirmations`, `refusals`, `complete` and `override`.
  - **Skills:** `POST`/`GET /v1/skills`.
  - **Dashboards:** `GET /v1/coverage`, `/v1/quality-worklist`, `/v1/partners`.
  - **Login:** `GET /v1/auth/login|callback|me`.
- **Logic:**
  - **Org onboarding** (`onboarding.go`, migration `0003_onboarding.sql`): apply → accept terms → approve. Author ≠ approver is enforced in code and in a CHECK constraint. `REGISTRY_ORG_APPROVAL` selects `manual` (the default) or `on-terms-acceptance`.
  - **Qualification documents** are declared, never uploaded: `{kind, ref, hash}` (finding #180). Check verdicts are append-only PASS/FAIL owned by a party or a named policy.
  - **Instance setup** (`setup.go`, `instance.go`): accepted only from the configured `CREST_SETUP_SUBJECT_REF`/`CREST_SETUP_ISSUER`, and a second setup is refused. The bootstrap operator party comes from `CREST_OPERATOR_PARTY_ID`. `tools/bootstrap-operator` prints a one-time claim link (PRs #202, #233, #237).
  - **Projects** (`projects.go`, `projectstore.go`, `projectroutes.go`; PR #173): ownership is named, then acknowledged (accept, or decline with a reason; the trail is append-only). Activation gates are declared by name, and activation refuses with every unmet gate named. Composition choices, partner grants, finance link and support owner are all supported. Choice names are L2 strings, not compiled in.
  - **Invitations** (`invitations.go`, `partyinvites.go`; PRs #182, #202, #217): a record plus a one-time claim code and link. Claiming binds the invitee's own login. `CREST_INVITE_TTL` and `CREST_INVITE_MAX_TTL` apply.
  - **Grants:** a context grant must be within its terms; otherwise the call fails with `wider_than_terms`. Revoke is the only narrowing instrument; there is no edit. Narrowing binds at submission: work already submitted still confirms and pays (`TestARevokedGrantStopsNewWorkButNotWorkInFlight`). Authorization `reviewBy` overdue items flag rather than lapse, and are listed at `/v1/authorizations/overdue`.
  - **Holds** (`holds.go`; PRs #99, #103): a second registration on an identifier that already resolves gets 409 plus a hold. The worker confirms from their own login, then the custodian resolves (merge or keep apart). After a merge, every party-scoped read follows the merge chain (#100). Verifiers see the whole chain's credentials and never the merge (`TestAVerifierSeesTheWholeChainsCredentialsAndNotTheMerge`).
  - **Consent** (`consent.go`): recorded once per programme (context), not deployment-wide; this was corrected in PR #90. Voice consent requires a real recording, stored in the object store with the key on the row (`pkg/store/blob.go`, `s3.go`; PRs #86, #88). The consent artefact is read with `GET /v1/consents/{id}/artefact`. Withdrawal stops new evidence for that programme but never reaches backwards.
  - **Recovery** (`recovery.go`, `recoverycontacts.go`; PR #189): contacts are nominated in advance, and `confirmationsNeeded = 2` from distinct authorities. A refusal is owned by whoever refused. The override is instance-scoped (operator-level) and needs a named invoker and a reason. The worker's own supervisor is refused structurally. Overrides are flagged for review by a date (`CREST_RECOVERY_OVERRIDE_REVIEW`).
  - **Publication to DeDi** (`publish.go`): via outbox topic `dedi.publish.fact`. The organisation face is an allow-list of four fields (partyId, kind, displayName, createdAt). Facts holding personal data are refused with `ErrNotPublishable`. Workers are never published.
  - **Coverage, quality worklist and reuse reads** for the custodian dashboards (PR #197).

### definitions (`services/core/definitions/`, 4 migrations)

- **Owns:** Definition (versioned) and LinkedRecord.
- **Routes:** `/v1/definition-drafts` (create, list, get, `PUT .../sections/{section}`, `validate`, `dry-run`, `submit`, `discard`, `template`), `/v1/definitions` (list, get, `faces/{face}`, `events`, `publication`, `linked-records`, `versions/{v}/ratify|activate|payment-handoff|template`) and `GET /v1/adaptors`.
- **Logic:**
  - **Drafts** (`drafts.go`, `draftstore.go`; PR #194): a draft is mutable and section-by-section, stored separately from the immutable version table. `compile.go` is one pure function, draft → definition version, and validate and submit run the same function.
  - **Dry run** (`dryrun.go`): parses a real sample through the real registered adapter and `strength.Evaluate`, returns rows with tier and reasons, writes nothing (`committed: false`), and shows the same rows under different provenance.
  - **Spreadsheet template** (`template.go`, p3_23): derived from one definition version and never stored. Columns are the canonical evidence columns plus the definition's required enrichment fields.
  - **Adaptor catalogue** (`adaptors.go`): lists what the binary actually links (the CSV class) and names what does not exist (DHIS2, CommCare, DIGIT HCM).
  - **Publication** (`publish.go`): an ACTIVE version is published to the DeDi registry `work-definitions` via outbox topic `dedi.publish.definition`.
  - `GET /v1/definitions` lists one entry per id (the newest ACTIVE, else the newest) and takes `?state=` (#200).

### evidence (`services/core/evidence/`, 7 migrations)

- **Owns:** Unit, Claim and Source.
- **Routes:** `/v1/sources` (+ `/sweep`), `POST /v1/batches`, `GET /v1/batches/{id}` and `/receipt`, `/v1/units/{id}`, `/v1/claims`, `/v1/unclear` and `POST /v1/unclear/{id}/resolve`, `GET /v1/adapters`, `GET /v1/registry-reuse`. Internal: `/internal/claims/{id}` (+ `/transition`), `/internal/units/{id}`, `/internal/sources/by-system/{systemRef}`.
- **Ingest flow** (`ingest.go`; `docs/FLOWS/EVIDENCE_INGESTION.md`):
  1. Authorise the submitter in the project. The source must already be registered (`source_not_registered`).
  2. The source registration's `adapterRef` picks the parser. A batch may name `adapterRef` only to confirm it.
  3. Validate each row: schema, activity, the definition's `platform.sourceSystems`, and required fields.
  4. Resolve the worker via parties `/internal/resolve`.
  5. Refuse the row unless programme consent is GRANTED.
  6. Redact, compute the dedupe key, insert the Unit (or reuse it), insert the Claim.
  7. Write an outbox message to open a window.
  8. Return a batch receipt: accepted, unclear, rejected.
- **Dedupe key** (`dedupeKey`): SHA-256 over contextId, definition id and version, activity, joining identifier (kind and stored value), period start and end, outcome, and source record ref namespaced by system. Resubmitting the same batch does not pay twice (`TestResubmittingTheSameBatchDoesNotPayTwice`).
- **Redaction** (`redact`): a national-ID joining identifier is replaced by its salted hash before storage. This includes the unclear queue, a gap found by adversarial review. The salt is `NATIONAL_ID_SALT` / `NATIONAL_ID_SALT_REF` via `pkg/pii`.
- **Privacy check** (`privacy.go`):
  - rejects precise lat,lng geography
  - allows at most 64 enrichment fields, each value ≤ 4 KB
  - refuses enrichment keys that look like name, email, phone, address, national ID or coordinates
- **Unclear queue** (`unclear.go`; PR #97): unattributable rows are resolved by hand by a custodian. A row cannot be resolved twice, cannot go to a worker who withdrew consent, and cannot be resolved by the submitter onto a person of their choosing. A row about someone without consent keeps only its rejection receipt (migration 0007 scrubbed old payloads, PR #207).
- **Window opening instant** (#221, PR #223): the `claim.created` handoff carries `createdAt` and `firstVisibleAt`. On the unclear path the window opens when the record became visible, not when it arrived.
- **Source heartbeats** (`monitor.go`, `sources.go`; PR #74): a source has a cadence and an owner. Overdue sources open a "silence" and enqueue a `source-quiet` notice to the owner. The check runs every `SOURCE_MONITOR_EVERY` (default 1m).
- **Registry reuse metric** (`reuse.go`).

### verification (`services/core/verification/`, 10 migrations on main, 11 with PR #242)

- **Owns:** Credential and Presentation. Since PR #143 (#137) it is also the credential substrate's door: issuer keys, signing, credential store, status list, revocation, printed card.
- **Routes:**
  - Credentials: `GET /v1/credentials`, `/v1/credentials/{id}`, `/v1/credentials/{id}/card`, `POST /v1/credentials/{id}/revoke`, `POST /v1/credentials/{id}/custody-transfer`, `GET /v1/parties/{id}/credentials`.
  - Verification: `POST /v1/verify`, `POST /v1/verify/batch`, `POST /v1/verifier-passes`.
  - Public facts: `GET /v1/status-list`, `GET /v1/issuer`.
  - Source assessments: `/v1/source-assessments`.
  - Disclosure: `/v1/presentations`, `/v1/presentation-requests` (+ `/{id}/decision`, `/{id}/collect`).
  - Internal: `/internal/credentials/issue`, `/internal/credentials/{id}/revoke`, `/internal/credentials/by-claim/{claimId}`, `/internal/certify/work-events`.
- **Issuance** (`issuance.go`): the payments application only *requests* issuance (claim, party, route, time). Verification reads the unit from evidence itself, revalidates the claim, and is idempotent by claim. A retry after a crash returns the credential already issued. It signs with the authoritative claim-confirmation time and preserves canonical evidence field names (PR #207). A dispute revokes a crash-orphaned credential (PR #144).
- **Signing key:** the issuer seed is read from Vault at startup (`pkg/config/vault.go`; PR #147, #130). The service refuses to start if Vault is sealed or missing the field.
- **Boot audit** (PR #235, #232): unrevoked credentials on record must name verification methods the deployment holds a key for, or the service refuses to boot. Old keys are listed in `ISSUER_HISTORICAL_KEYS_JSON`.
- **Verify** (`routes.go` `assess1`). The order:
  1. Resolve the issuer key from did:web.
  2. Check the signature.
  3. Check the status list.
  4. Parse as a WorkEventCredential.
  5. Resolve the definition (with its DeDi link).
  6. Check the issuer is in the definition's `authorisedIssuers`.
  7. Walk the authority chain.
  8. Read the source assessment (by context and systemRef).
  9. Ask parties for current identity assurance.
  10. Run `strength.Evaluate`, giving tier plus `TierReason`.
  11. Report `Contested` (contest standing only; never the reason or the raiser).
  12. List what a valid verdict does not establish (`NotEstablished`).
- **Trust-chain links** (`Link{Claim, Checkable, How, Trusting}`) say which links a stranger can check without CREST and which they must take on trust (PR #71).
- **Authority chain** (`trustchain.go`; PR #228): the chain is walked above the definition, through the organisation and its instance- and context-scoped authorizations to the deployment's instance record. Each authorization's published face is checked for the holding org, scope, project and validity at issuance time.
- **Who is asking** is resolved first: a verifier pass (`X-CREST-Verifier-Pass`), a named party, or the signed-in caller. An online check with nobody behind it is refused. Every check is recorded on the worker's presentation trail.
- **Verifier pass** (`passes.go`; PR #229): name (2–80 chars) and contact (5–120 chars), with no account and no vetting.
- **Per-requester rate cap:** `CREST_VERIFY_RATE_CAP` (default 100) per `CREST_VERIFY_RATE_WINDOW` (default 1h), counted from the presentation trail. A non-positive value falls back to the default, never to unlimited. `X-CREST-Rate-*` headers are returned, and over-cap calls get 429.
- **Batch verify** (`batch.go`):
  - a purpose of 10–200 characters is required
  - batch cap `CREST_VERIFY_BATCH_CAP` (default 100)
  - requires a separate `verify-credentials-bulk` authorization
  - a batch that would cross the rate cap is refused whole
- **Presentation requests** (`sharerequests.go`; PRs #189, #236): an institution's request names the asker and the purpose. `collect` returns 409 until the worker decides; the worker approves (choosing credentialIds) or declines with a reason. TTL is `CREST_PRESENTATION_REQUEST_TTL`.
- **Disputes:** a dispute is metadata beside the credential, never a revocation (PR #81, #58).
- **Printed card** (`card.go`): a QR carrying the whole signed credential via PixelPass, error correction level M (`rsc.io/qr`), produced at issuance, not at enrolment (#24). PR #93 is "the printed card a worker without a phone walks away with".
- **Custody transfer** (migration `0006_custody_journal.sql`): the server deletes its copy of the signed document only after the worker acknowledges durable encrypted wallet storage. Claim, digest, status and audit metadata stay for idempotency and revocation (PR #207).
- **Certify data surface** (`certify.go`; PR #165): `GET /internal/certify/work-events` returns confirmed, credentialed claim facts for Inji Certify's plugin. The raw provider subject is converted to a pairwise ref here, so the salt never leaves CREST.
- **Registry consistency** (`registryconsistency.go`, **open PR #242 / issue #241, not on main**): adds `GET /v1/registry-consistency` and pins the newest authenticated DeDi checkpoint (migration 0011). See the DeDi section.

### attestation: the confirmation window (`services/payments/attestation/`, 7 migrations)

- Composed into the payments process since #127. The Postgres schema is still named `attestation`.
- **Routes:** `GET /v1/windows`, `/v1/windows/{claimId}`, `POST /v1/windows/{claimId}/ack`, `/ack/assist`, `POST /v1/claims/{claimId}/confirm|dispute|assist`, `GET /v1/claims/{claimId}/contest`, `GET /v1/contests`, `POST /v1/contests/{contestId}/decide`, `GET /v1/unreached`, `GET /v1/unreleased`, `POST /v1/sweep`. Internal: `/internal/windows`, `/internal/windows/{claimId}/reach`, `/internal/contests`.
- See "Confirmation flow and windows" below.

### payments (`services/payments/`, 5 migrations)

- **Routes:**
  - Rates: `POST`/`GET /v1/definitions/{id}/rate-owner`, `POST`/`GET /v1/definitions/{id}/rates`, `GET /v1/rate-ownerships/mine`.
  - Mechanisms: `POST /v1/mechanisms`, `/v1/mechanisms/{id}` with `records`, `test-disbursements` and `activate`, `GET /v1/mechanisms/mine`, `/by-context/{contextId}`.
  - Instructions: `GET /v1/instructions`, `/by-claim/{claimId}`, `POST /v1/instructions/{id}/retry`.
  - Reconciliation and statements: `GET /v1/reconciliation`, `/reconciliation/file`, `/v1/statements`.
  - Development only: `POST /v1/providers/simulator/settle`.
  - Internal: `POST /internal/instructions`, `/internal/held/retry`.
- See "Payments" below.

### notify / devnotifications

- The `notify` service and SMS mock were removed in PR #151. A worker learns about a window or a held payment only by opening the app. This is a recorded gap in blueprint §14 and §16.
- `pkg/notify` still provides a `Sender` interface with HTTP (`NOTIFY_HTTP_URL`, `NOTIFY_HTTP_TOKEN`) and SMTP (STARTTLS) senders (`docs/PLUGINS/NOTIFICATION_SENDERS.md`).
- `services/devnotifications` is a development-only durable HTTP inbox (`POST /v1/notifications`, `GET /v1/inbox`, `GET /inbox` HTML). It stores before acknowledging, and viewing a message never marks the worker as reached. `tools/mocks/notify` is the compose stand-in. The review acknowledgement link is delivered through it.
- SMS, USSD and voice delivery are not built.

### Shared Go packages (`pkg/`, see `docs/ARCHITECTURE/LIBRARIES.md`)

- `schema`: generated types and validation.
- `strength`: the tier function.
- `identity`: token verification, `MultiVerifier`, the binder, act-for-party, the `Pairwise` HMAC.
- `pii`: national-ID HMAC hasher with a salt reference for rotation; refuses salts under 16 bytes.
- `idempotency`: a transaction-bound request ledger that stores a fingerprint and resource ref, never response bodies.
- `store`: Postgres via `pgx/v5`, per-member migrations, a transactional outbox with relay (`FOR UPDATE SKIP LOCKED`, at-least-once, `OUTBOX_RETRY_EVERY`), and S3 blob access.
- `credential`: JCS, Ed25519 signing, base58, CBOR, PixelPass, status list.
- `dedi`: Publisher, Node, Fallback, request signing, and on PR #242 checkpoint and monitor.
- `serviceauth`: Ed25519-signed service identity.
- `notify`, `httpx` (error shapes, CORS, build revision), `esignet` (client), `config` (+ Vault), `client` (inter-service HTTP), `id` (ULID-style ids, e.g. `did:crest:party:01J…`).
- `pkg/clock` was removed on 2026-09-09 (PR #225). Services read `time.Now().UTC()`, and every time-bound behaviour is a configured duration.

### Service-to-service auth (`pkg/serviceauth/serviceauth.go`, `pkg/identity/service.go`)

- **Signed mode:**
  - Headers: `X-CREST-Service-ID`, `-Time`, `-Nonce`, `-Signature`.
  - The signature is Ed25519 over the service id, time, nonce, method, host, request URI and a body digest.
  - Nonces are stored to block replays (`ClaimServiceNonce`).
  - `CREST_SERVICE_PEERS_JSON` names each peer's public key and its allowed `METHOD /path` operations. A previous key can be kept for a bounded rotation grace period (`NotAfter`).
- **Shared-token mode:** `X-CREST-Service-Token`, at least 32 bytes. Used locally and in e2e.
- One of the two modes is mandatory outside `CREST_ENV=local` (PR #207).
- The fleet moved to signed mode on 2026-09-10 because the Certify plugin only speaks that mode.

## Identity

Main sources: blueprint §4 and §4.1, `docs/PLUGINS/IDENTITY_PROVIDERS.md`, `pkg/identity/`, `pkg/esignet/`.

- **Provider classes** (designed per class, configured per deployment):
  - **eSignet:** runs on the fleet and in the local substrate profile.
  - **MOSIP IDA:** designed, not built.
  - **Generic OIDC/eKYC:** runs. `tools/mocks/oidc` mints real ES256 tokens against a real JWKS and is used locally and in e2e only.
  - **Mobile OTP:** designed, not built.
- **Token verification** (`pkg/identity/verify.go`, `multi.go`): JWKS fetch with a cache and a minimum refresh interval (`CREST_OIDC_JWKS_CACHE`, `CREST_OIDC_JWKS_MIN_REFRESH`), an audience check, and leeway (`CREST_OIDC_LEEWAY`). `MultiVerifier` accepts several issuers via `CREST_OIDC_EXTRA_PROVIDERS`, written as `issuer|jwks_url|audience`. A malformed entry refuses startup. PRs #157, #158 and #159 fixed the audience, token-endpoint audience and x5c tolerance.
- **eSignet server-side login** (PR #156, #155 phase A):
  - `GET /v1/auth/login` redirects to the eSignet UI with PKCE.
  - `GET /v1/auth/callback` exchanges the code using a `private_key_jwt` client assertion, and returns the access token to the browser in a URL fragment.
  - The door origin allowlist (`CREST_AUTH_DOORS`) stops open redirects.
  - The relying-party key is minted by `tools/esignet`. The key is the client identity, because eSignet cannot rotate a registered client key (finding C9).
  - The client is registered at boot, idempotently.
- **Deployed fleet:** trusts eSignet alone since 2026-09-09 (PR #224, #155 phase 4). The mock OIDC issuer and the seeder were deleted from Railway. eSignet's identity backend there is still `esignet-mock-identity`; real national-registry access is pending (#53).
- **Pairwise subject ref** (`pkg/identity/identity.go` `Pairwise`): HMAC-SHA256 under `CREST_SUBJECT_SALT` over the length-prefixed issuer and `sub`.
  - Startup refuses an empty or known-default salt (`pkg/identity/config.go`).
  - Why: finding #63 / P0 E7 showed eSignet's PSUT is a pure function of the person's identifier and the relying-party id, with no per-deployment salt. "Pairwise" therefore means partitioned, not unlinkable, and the CREST salt is the actual protection.
  - eSignet partitions subjects by relying party, not by OIDC client (P0 finding E6). All CREST clients of one deployment share one relying-party id (`ESIGNET_RELYING_PARTY_ID`).
  - CREST requests `name` and `phone_number` only, never `individual_id`.
- **Salted national-ID hash** (`pkg/pii/pii.go`): HMAC-SHA256 over a normalised identifier (spaces, hyphens and case stripped), with a salt reference. Raw IDs, biometrics and demographic payloads are never persisted. The contract test `tests/contract/custody_test.go` refuses any primitive property named like secret material.
- **Binding rules** (#102, finding #123):
  - A self-bind by token possession is accepted only for a party with no bindings (first-login bootstrap) or a party already bound to the same subject (idempotent re-bind).
  - Otherwise an act-for-party authorization is needed.
  - Bindings are late and monotonic, and re-binding appends a new record.
  - Two first logins racing on one unbound party bind once (`TestTwoFirstLoginsRacingOneUnboundPartyBindOnce`).
  - A merged worker's absorbed id stays theirs (PR #220, #216).
- **Error mapping** (`identity.Denial`): 401 means unauthenticated. 403 `unbound` means a known caller this deployment has never enrolled. 403 not-permitted means the caller may not act for that party.

## Credentials

### Two signing suites (finding #164; `docs/PLUGINS/CREDENTIAL_SUBSTRATE.md`)

1. **CREST's own credential:** DataIntegrityProof with `eddsa-jcs-2022`, Ed25519 over RFC 8785 JCS (`pkg/credential/sign.go`, `jcs.go`). It is verified by `POST /v1/verify` and offline. Changed from JSON-LD/Ed25519 by finding #60, so offline verifiers need not fetch a context.
   - Go's JSON marshalling HTML-escapes characters that RFC 8785 does not; this is pinned by a regression test.
   - The proof configuration must carry the document's `@context` (PR #84; `pkg/credential/interop_test.go`).
2. **Wallet credential:** Inji Certify signs `Ed25519Signature2020` with a deployment-served `@context` (`apps/contexts/work-event-v1.json`), because Inji Verify 0.16.0 implements no DataIntegrity suite. It carries the newest confirmed work event, because the OpenID4VCI flow has no record-selection step.

Each path's credential verifies only in its own stack's verifier. Convergence is tracked in #164.

### Issuance over OpenID4VCI (Inji Certify)

- Inji Certify 0.14.0 issues `WorkEventCredential` over OpenID4VCI. 0.13.1 could not accept eSignet tokens (finding C10).
- `infra/certify/plugin/.../CrestDataProviderPlugin.java` (PR #165, #155 phase C) reads core's `/internal/certify/work-events` with signed service identity. It replaced the earlier CSV fixture (`infra/certify/config/work_events.csv`, finding C16).
- Config lives in `infra/certify/config/certify-crest.properties` and `infra/compose/initdb/03-certify.sql`. The issuer DID must end in `:.well-known` for Inji Verify's did:web resolver.
- **Certify door** (PR #240, #203): an nginx in front of Certify (`infra/certify/door-nginx.conf`, `certify-door-start.sh`, `Dockerfile.certify-door`) serves `/.well-known/openid-credential-issuer` at the advertised issuer. Certify itself serves it under `/v1/certify/...`, so spec-conformant wallets got a 404 (finding #64). The Mimoto servlet-path workaround was then removed.
- Upstream issue write-ups: `docs/upstream/certify-wellknown-path-mismatch.md` and `certify-display-logo-required.md` (a credential display without a logo is refused by the wallet).
- Spike script: `tools/spikes/certify-issue.py`. End-to-end check: `make certify-issue`.

### Wallet

- **Inji Web plus Mimoto 0.20.0** (PR #238, #230). Mimoto is the wallet's backend-for-frontend.
  - `infra/mimoto/` holds the config, plus a source patch `patches/mimoto-0.20.0-pdf-structured-values.patch` so the card PDF renders structured values.
  - Inji Web uses a CREST credential PDF template at `infra/injiweb/CREST-WorkEventCredential-template.html`.
  - The guest download path (an eSignet login, then a PDF with a QR) was proven on the fleet on 2026-09-10 (PR #226).
- **Worker door's own device wallet** (`frontend/apps/worker/src/walletStore.ts`; PR #207): an IndexedDB envelope encrypted with PBKDF2-SHA-256 (310,000 iterations) and AES-GCM-256, protected by a passphrase. Export and import is a file the worker can restore offline.

### OpenID4VP

- **Verifier side** (PRs #229, #231; `docs/DEPLOYMENT.md`):
  - Inji Verify UI's "VP Verification" tab creates a request (`POST /v1/verify/vp-request`) and shows a QR of `openid4vp://authorize?...`.
  - The request object is a JWT signed EdDSA with a CREST-generated verifier key (`infra/verify/verify-keystore.sh`, `make verify-keystore`; PR #212, #65).
  - Inji Verify 0.16.0 otherwise ships a keystore published in its image, and the service refuses to start on that published keystore.
  - The presentation definition is in `infra/verify/config.json` (`ldp_vc`, DataIntegrityProof, type WorkEventCredential).
- **Wallet side:** the presentation leg is a script, `tools/openid4vp/present.py` (`make openid4vp-present`). Inji Web serves `/authorize` presentation only to a persistent Google-authenticated wallet, not to the guest flow.
- Inji Verify's result is unsigned JSON in 0.16.0. CREST's own `/v1/verify` is the signed and strength-aware path.

### Offline QR, PixelPass and status

- **PixelPass encoder/decoder in Go** (`pkg/credential/pixelpass.go`, `cbor.go`):
  - Format: `NCF` + RFC 9285 base45 of a zlib stream with its 2-byte header stripped. This is MOSIP's format, pinned against the JS library's output in `pixelpass_test.go`.
  - It decodes CBOR-wrapped cards produced by Inji's wallet, unwrapping the JSON-compatible subset, and refuses CBOR that JSON cannot hold by name (PR #111, #92).
  - Spikes are in `tools/spikes/printedcard`, `gocard` and `offlineverify`. `make printed-card` and `make offline-verify-sealed` verify the card's QR with the services stopped.
- **Status list** (`pkg/credential/statuslist.go`): a Bitstring Status List with a minimum of 131,072 entries, encoded as multibase base64url gzip, served at `GET /v1/status-list`. One bit means "still stands"; the list is fetched whole and is unlinkable.
- **Offline verifier in the verify door** (`frontend/apps/verify/src/offline.ts`, tests in `offline.test.ts`):
  - A trust cache populated only from the deployment's `GET /v1/issuer`, kept in localStorage per origin and expiring after 30 days.
  - Clock-skew tolerance of 5 minutes, and a credential size cap of 1 MiB.
  - Checks: the proof type and cryptosuite (`DataIntegrityProof` / `eddsa-jcs-2022`), proofPurpose `assertionMethod`, that the issuer matches the cached issuer, that the verificationMethod is in the cache, that created/validFrom are not in the future, and expiration.
  - Canonicalisation is sorted-key JSON. The signing input is SHA-256(canonical proof options) followed by SHA-256(canonical unsigned doc). Signatures are checked with WebCrypto Ed25519.
  - Every result states what it does not establish: current withdrawal status, and definition and source assessment.
  - An offline verifier cannot see a dispute, and the door says so.

## DeDi usage (registry substrate)

Main sources: blueprint §3, `docs/PLUGINS/REGISTRY_SUBSTRATE.md`, `pkg/dedi/`. DeDi-node is a separate project ([theflywheel/DeDi-node](https://github.com/theflywheel/DeDi-node), see [[projects/dedi|DeDi]]): a Merkle transparency-log directory with inclusion proofs, signed checkpoints and a witness ring.

- **Publisher interface** (`pkg/dedi/dedi.go`): `EnsureRegistry`, `Publish(ref, payload, Precondition)` with Create or IfMatch tag (compare-and-swap; `ErrPrecondition` is never retried blindly), `Resolve(ref, withProof)`, and `Transparent()`.
- **Two implementations:**
  - `Node` (`node.go`): real HTTP, writes signed with the DeDi publisher scheme `dedi/v1/publish`. `sign.go` ports DeDi-node's publisher signature with headers `DeDi-Key-Id`, `DeDi-Timestamp` and `DeDi-Signature`, pinned by `TestPreimageWireContract`.
  - `Fallback` (`fallback.go`): Postgres, with `Transparent() == false` and no proofs. It is announced at boot.
- **`ErrPinMissed`:** a DeDi node ignores unknown query params and returns the latest version, so `Resolve` checks the returned version equals the pinned one (P0 spike finding; `docs/spikes/dedi.md`; DeDi-node#65).
- **What gets published:**
  - From parties (`services/core/parties/publish.go`, `instance.go`, `skills.go`):
    - registry `organisations`: a four-field face
    - registry `terms`
    - registry `authorizations`: organisation authorizations only, never a worker's (#68)
    - registry `skills`
    - the instance self-description: name, jurisdiction, the registry namespace and publisher key id, and whether it is transparent (#70, PR #72)
  - From definitions: registry `work-definitions`, with every ACTIVE version, each version resolvable forever (PR #69).
  - Never published: names, identifiers, consents, claims, windows, workers' grants. Contests are deliberately not published either, since a public log of disputes would be a roster of disputed workers.
  - Recognised adapter versions are described in the docs as a DeDi registry. **In code, adapters are only served at `GET /v1/adapters` and stamped in provenance as `adapterRef`; I did not find adapter versions being published to DeDi (unverified).**
- **How credentials reference versions:**
  - The credential's `definitionProof` holds {namespace, registry, record, version, digest}: the registry version and the record digest at issuance (PR #75, #16).
  - The verify verdict's definition link and authority-chain links hand the verifier a URL of the form `<node>/dedi/lookup/<ns>/<registry>/<record>?version_id=<v>&proof=inclusion` (`services/core/verification/routes.go`, `trustchain.go`). The verifier can check the inclusion proof itself.
  - On the Postgres fallback the link is marked not checkable.
  - Authorizations are checked as in force at issuance time, so a later revocation does not unmake the attestation.
- **`make verify-deployed`** fetches a real work definition with its inclusion proof and validates the proof with CREST's own verifier code (`tools/spikes/dediproof`), not by asking the node.
- **Keys:** `make dedi-keys` generates the publisher key. Configuration is `DEDI_URL`, `DEDI_NAMESPACE`, `DEDI_KEY_ID`, `DEDI_PUBLISHER_KEY(S)`.
- **Production node:** `crest-dedi` is a separate node from the Beckn testnet's `dedid`, with its own origin, key and DB (`crest_dedi`). Example record: https://crest-dedi-production.up.railway.app/dedi/lookup/crest/work-definitions/WD-4471?proof=inclusion
- **Consistency proofs and witness cosignatures** (**open PR #242, issue #241, not merged**):
  - `pkg/dedi/checkpoint.go` authenticates signed checkpoints against `DEDI_CHECKPOINT_KEY` using `sumdb/note`, and verifies consistency proofs between checkpoints with `sumdb/tlog`.
  - `monitor.go` pins the newest authenticated checkpoint in a singleton row (verification migration 0011) and refuses any later checkpoint that is not a forward-only extension. The check runs at boot (non-fatal) and on demand at `GET /v1/registry-consistency`.
  - Witness verdicts are read from `DEDI_WITNESS_URL`.
  - A valid verdict states that, until the witness ring has a second node (#76), append-only history rests on this deployment operating the only node.
- **Not built:** the global DeDi node and the national↔global witness ring (#76). There is one national node, so the skill list is deployment-local.

## Confirmation flow and windows

Main sources: `docs/FLOWS/CONFIRMATION_WINDOW.md`, `services/payments/attestation/`, blueprint §9.

- **Opening:** evidence's outbox delivers `claim.created`, and attestation opens a window per claim at `firstVisibleAt`. `closesAt = firstVisibleAt + CONFIRMATION_WINDOW` (default `168h`; `windows.go`).
  - The disagreement between the supplied instant and payments' own clock is logged past `CLOCK_SKEW_ALERT` (default 5m) and counted in `crest_window_clock_skew_events` on `/internal/metrics`.
  - A payload without `firstVisibleAt` falls back to arrival time; this fallback is meant for one deploy only and is counted in `crest_window_opening_instant_fallbacks` (PR #223, #221).
- **Acknowledgement token:** the worker receives a review link carrying a token. `POST /v1/windows/{claimId}/ack` records acknowledgement and sets `reach='reached'`; the token is hashed (`review_token_hash`). Delivered review tokens are scrubbed (migration 0007). The worker door strips the token from the URL (`frontend/apps/worker/src/reviewState.ts`; e2e `review-token.spec.js`).
- **The four exits** (`exit_route` CHECK in `self`, `auto`, `assisted`, `dispute`):
  1. `POST /v1/claims/{id}/confirm`: the worker confirms.
  2. `POST /v1/claims/{id}/dispute`: the worker disputes, which opens a Contest; the record is challenged, not erased.
  3. Auto-confirm: the sweep (`POST /v1/sweep`, or scheduled every `SWEEP_EVERY`, default 1m) closes windows past `closesAt`. It **only** auto-confirms windows where `reach = 'reached'` (`autoExitEligible` in `exit.go`; `dueWindows` in `windowstore.go`).
  4. `POST /v1/claims/{id}/assist`: a supervisor acting for the worker by grant. `ack/assist` also exists.
- **Every exit** records the route and the authoritative time, requests issuance from verification, and enqueues a payment release on the outbox (at-least-once).
- **Unreached workers:** windows that expire without a positive reach appear on `GET /v1/unreached`, which is the supervisor's assisted route. `GET /v1/unreleased` lists exits whose release has not landed. Both require `contextId`.
- **Contests:** `POST /v1/contests/{id}/decide`. Decisions and correction events are stored (migration 0003). Resolution happens once (0005), and dispute idempotency is handled in 0006. A verifier sees the contest's standing only.
- **Consent interaction:** withdrawing enrolment consent does not cancel a window that is already open; it still exits and pays (`TestWithdrawingConsentDoesNotCancelAWindowAlreadyOpen`).
- **Race:** a sweep and a confirmation racing at T exit once (`TestASweepAndAConfirmationRacingAtT7ExitOnce`).
- **Window length is policy:** every e2e run uses short windows (e.g. `CONFIRMATION_WINDOW=30s`) and waits them out in real time (PR #132, #225). `TestTheWindowAutoConfirmsAtTheBoundaryAndPays`.
- **Notifications are dormant:** the reach columns stay NULL unless the worker acknowledges.
- **Legacy adoption:** `adoptLegacyOpenWindows` repairs pre-token windows at start (PR #207).

## Payments

Main sources: blueprint §10, `docs/FLOWS/PAYMENT_SETUP.md`, `services/payments/`.

- CREST never holds or moves money. The payments application emits instructions to a configured rail provider and reconciles.
- **Rate ownership** (`funders.go`, `fundersroutes.go`, `fundersstore.go`; PRs #191, #193): an org admin assigns a rate owner per definition, and only that person may publish a rate (`not_rate_owner`).
- **Rates:** a rate is a `payment-setup` LinkedRecord version on the definition, carrying `effectiveFrom`, `authoredByPartyId` and `supersedesVersion`. Rates are never edited.
- **Pricing** (`routes.go` `priceFor`): an instruction is priced by the rate version in force **at the unit's work-period start**, never the latest. The blueprint §10 text says "in force at its releasedAt"; the code and `docs/FLOWS/PAYMENT_SETUP.md` say period start, so the code wins. The amount is in minor units.
- **Instruction states** (`migrations/0001_init.sql`): `RELEASED` or `HELD`. Constraint `held_payments_have_a_reason_and_an_owner` requires `held_code`, `held_reason` and `held_owner` whenever the state is HELD. `released_by` takes `self`, `auto`, `assisted` or `dispute`, matching the four exits. `claim_id` is UNIQUE (one instruction per claim).
- **Hold codes found in code:** `mechanism_not_live`, `mechanism_unreadable`, `unit_unreadable`, `work_period_unreadable`, `rate_unreadable`, `no_rate_attached`, `no_rate_in_force`, `amount_out_of_range`, `nothing_to_pay` (a zero outcome is held, not paid as zero: `TestAZeroOutcomeIsHeldWithAReasonRatherThanPaidAsZero`), `provider_not_settled`.
  - The fallback owner is `HELD_PAYMENT_OWNER`.
  - Held instructions are retried every `HELD_RETRY_EVERY` (default 1m) or via `POST /v1/instructions/{id}/retry`.
- **Compensation records** (`compensations` table): state `SENT`, `CONFIRMED` or `FAILED`, with `failure_code`, `failure_reason` and `failure_owner`. Rail failure codes: `rail_instruction_mismatch`, `rail_http_error`, `rail_rejected`, `rail_pending`, `rail_reference_missing`, `rail_amount_missing`, `settled_amount_mismatch`, `rail_status_unreadable`.
- **Mechanism activation gate** (F-2; `funders.go` `mechanismConditions`; migration `0003_funders.sql`):
  - A mechanism is created `CONFIGURED`, and an `activation_is_an_act` CHECK guards the move to `ACTIVE`.
  - Code has **four** conditions: `test-disbursement-succeeded`, `reconciliation-file-agreed`, `batching-choice-recorded`, `qualification-verified`.
  - Records that can be posted: rails-chosen, provider-connected, reconciliation-agreement, statement-agreement, batching-choice, qualification-submitted, qualification-verified.
  - The docs list a "statement agreed" condition, but statement-agreement is a record and **not** one of the four gate conditions in code.
  - Test disbursements are `SUCCEEDED` or `FAILED`; a failed test must carry a reason and an owner.
  - Activation refuses readably, listing every condition with `satisfied` and `because`. On activation, held `mechanism_not_live` instructions are re-priced at the rate in force for their work and released (PR #191).
- **Disputes never hold money:** the reference design's frame f2_7 "Hold payment if a dispute is open" is answered "Never" (#195).
- **Providers** (`services/payments/providers/`; `providers.NewCatalogue()`):
  - Interface `Provider.Submit(ctx, Request) (Response, error)`. A Request carries an idempotency key, instruction id, amount in minor units, currency and destination.
  - The response is validated against the request's key and instruction id. A non-nil error never means confirmed.
  - `http`: posts to `PAYMENT_PROVIDER_URL` or `RAIL_URL`.
  - `simulator`: settles in the DB via `POST /v1/providers/simulator/settle`; development only, refuses to run outside a local environment (migration 0004).
  - Selected by `PAYMENT_PROVIDER`.
- **Mobile money:** `tools/mocks/rail/main.go` is a "mock mobile-money rail". It injects failures (timeout after money moved, duplicate settlement, accepted-but-never-confirmed) and is never deployed anywhere real, though `crest-mock-rail` does run on the demo fleet for the `http` provider. **There is no real mobile-money or bank connector** (#26), and the sandbox (#19) needs an external counterparty.
- **Reconciliation and statements:** `GET /v1/reconciliation`, `GET /v1/reconciliation/file` (with an `X-CREST-Reconciliation-Format` header), `GET /v1/statements`. Migration 0005 adds the provider settlement reference.
- **Durability:** a payment release survives the payments service being killed (`TestAPaymentReleaseSurvivesThePaymentsServiceBeingKilled`, outbox). Core must run with `PAYMENT_SUBSCRIBER_ENABLED=true`, or releases stay unreleased.

## Evidence (ingestion and adapters)

- See the evidence service section for the pipeline.
- **Fixture CSVs** (`tests/fixtures/`), named after the situation they test:
  - `bednet-batch-clean.csv`
  - `csv-asserting-its-own-provenance.csv`
  - `csv-missing-a-mandatory-column.csv`
  - `csv-with-only-the-mandatory-core.csv`
  - `csv-with-the-same-record-twice.csv`
  - `csv-with-unmatched-rows.csv`
- **PoC dataset** (`tests/fixtures/poc/`): `riverside-dhis2-march-2026.csv`, 47 rows, 15 workers named, 12 enrolled. There is also a DHIS2-native export plus a column mapping (`riverside-dhis2-mapping.json`).
  - Generated by `tools/poc/generate.py` and `generate_dhis2.py`; run with `make poc` and `make poc-dhis2` (`tools/poc/main.go`, PR #95).
  - It is self-labelled a rehearsal, not gate G2 #25, because it is hand-authored.
- **Per-source column mapping** (PR #96): `Mapping{Columns, Enrichment, Constants}` in `adapters/adapter.go`.
  - Precedence is mapped column, then canonical column name, then constant. Matching is case-insensitive.
  - Exists because a tier map names fields in the deployment's vocabulary, and a mismatch silently resolves the floor tier (#56).

## Plugin / connector framework (PR #206, built on #207)

- `docs/PLUGINS/` lists five plug points, each chosen by configuration and never by payload:

| Plug point | Interface | Shipped | Chosen by |
|---|---|---|---|
| Evidence adapters | `adapters.Adapter` | `csv-batch@1` | source registration |
| Payment providers | `providers.Provider` | `http`, `simulator` | `PAYMENT_PROVIDER` |
| Identity providers | `identity.TokenVerifier` (+ `Binder`) | eSignet, generic OIDC, mock issuer; several at once | OIDC issuer/JWKS settings |
| Registry substrate | `dedi.Publisher` | DeDi node; announced fallback | `DEDI_URL` + publisher keys |
| Notification senders | `notify.Sender` | HTTP, SMTP | `NOTIFY_HTTP_URL` / SMTP settings |

- **Adapter interface** (`adapters/adapter.go`): `Ref() string` returns e.g. `csv-batch@1`. `Parse(r io.Reader, src Source, receivedAt time.Time) ([]Row, []Rejection, error)`.
  - `Source` carries AdapterRef, Class, CaptureMethod, Exposure, SystemRef and Mapping, all from deployment configuration. `ValidProvenance()` checks the tuple.
  - `Rejection{Ref, Reason}` is returned, never dropped.
- **PR #207** added the adapter registry (`adapters/registry.go`), `adapterRef` selection at ingestion, and per-project source identity `(context_id, system_ref)`.
- **PR #206** added:
  - `adapters/builtin/builtin.go`: `builtin.Plugins()`, the single registration point. The evidence and definitions services (for the dry run) compose their registries from it, and the registry validates the list at startup (duplicate, unversioned or mis-declared entries stop the service).
  - `adapters/contract/contract.go`: `contract.Run`, a conformance suite that checks row accounting (every row emitted or rejected), schema validity, the full provenance tuple taken from the Source and never the payload, actionable rejections, and determinism. `adapters/csv/contract_test.go` (`TestConnectorContract`) runs the CSV adapter over the clean and malformed fixtures.
  - `adapters/README.md`: a guide to writing a new adapter. Transport (API pull and pagination) and secrets stay outside the parser.
- **Shipped adapter:** only CSV (`adapters/csv/csv.go`). DHIS2-shaped sources are served by the CSV class plus a mapping. DHIS2, CommCare and DIGIT HCM adapters are not built.
- **Other contract tests:** `tests/contract/adapter_test.go`.

## Frontend apps (doors)

- **Stack:** a pnpm workspace in `frontend/` (pnpm 10), React 18.3, react-router 6, Vite 6, TypeScript.
  - Shared packages: `@crest/ui` (`frontend/packages/ui`, design system) and `@crest/api` (`frontend/packages/api`, client and config).
  - `frontend/scripts/assemble.mjs` assembles the door docroot.
  - Rebuilt from static ES modules to React desktop consoles in PRs #154, #160, #161 and #162 (#153), with the legacy runtime retired in #163.
- All doors sign in via eSignet on the fleet. What a person sees is derived from their grants (`GET /v1/authorizations/mine`), never from a role chooser. Per-door descriptions are in `docs/ARCHITECTURE/DOORS.md`.
- **Console** (`frontend/apps/console`, 18 TSX files; `Define.tsx` is about 3,000 lines).
  - **Personas:** instance operator, org admin, project configurator, definition author and approver, rate owner, mechanism owner, registry custodian, support agent, funding viewer.
  - **Route groups** (from `App.tsx`):
    - instance stand-up and setup: `/instance/*`, `/claim/:code`
    - admissions queue: `/admissions`
    - org onboarding wizard: `/onboard/*` (terms, checks, documents, review, status)
    - org and project pages: `/org`, `/projects`, `/people`, `/workers`, `/partners`, `/owners`, `/handover`, `/compose`, `/activate`, `/finance`, `/support`
    - project dashboards: `/status`, `/stp`, `/quality`, `/payments`, `/trace`, `/reports`, `/receipt`
    - definition authoring wizard: `/define/*` (sector, counting, category, unit, cascade, period, outcome, parties, evidence, source, template, adaptors, mapping, connect, dryrun, live, validation, payment, roles, tranches, rules, extend, anatomy)
    - ratification: `/ratify`, `/ratified`, `/handoff`
    - rates: `/rateowner`, `/rate`, `/ratepublish`, `/ratestanding`
    - mechanism wizard: `/mech/*` (where, rails, connect, test, recon, statement, batching, qualify, activate, live)
    - funder portfolio: `/portfolio`
    - custodian views: `/coverage`, `/registry-quality`, `/reuse`, `/dupes`, `/unclear`, `/recover`, `/review`
    - support: `/cases`, `/supportfind`, `/supporttrace`
  - Related PRs: #170, #175, #177, #187, #193, #198, #199, #201. J3 connective-tissue screens of our own design are in `docs/design/j3-connective-tissue/` (n1–n5).
- **Enrolment / field door** (`frontend/apps/field`).
  - **Personas:** registering agent, supervisor.
  - **Screens:** register, confidence check, consent (voice or assisted), hold (duplicate), registered, to-confirm list, confirm-what-you-saw (`/confirmsee`, `/confirmed`, `/differ`, `/differed`), close the roster (`/roster`), hand unclear rows to the custodian (`/handoff`).
  - **Offline queue** (`src/queue.ts`): IndexedDB with a random AES-GCM-256 data key, wrapped by a key derived from SHA-256(token + ":" + partyId). Consent audio is stored too. Legacy plaintext queues migrate into encrypted storage only after explicit project selection, with the plaintext cleared after the durable commit (e2e `field-queue-migration.spec.js`).
  - Has a service worker (`public/sw.js`).
- **Worker door** (`frontend/apps/worker`).
  - **Persona:** the worker.
  - **Routes:**
    - self-enrolment via the project join link: `/join/:contextId`
    - home, and the record with what is waiting: `/work`, `/review/:claimId`, `/work/dispute/:claimId`
    - money with every hold's code, explanation and owner: `/pay`
    - encrypted wallet with export/import, showing a credential and its QR: `/wallet`, `/wallet/:idx/show`
    - share and consent per share: `/wallet/share`, `/shares/:id`
    - who checked me, consents and withdrawal, recovery contacts: `/profile/checks`, `/profile/consents`, `/profile/recovery`
    - vouch, i.e. answering as a recovery contact: `/vouch/:id`
    - confirming a duplicate merge: `/merge-confirm/:holdId` (e2e `merge-confirm.spec.js`)
  - PRs: #154, #190.
- **Verify door** (`frontend/apps/verify`).
  - **Personas:** anyone with no account, and onboarded institutions.
  - **Screens:** scan or paste a credential (V-1 `v1_1`..`v1_3`, `v1_ask`), institution panels (V-2 `v2_1`..`v2_3`), share requests (`/requests`), `/person`, and the external-institution panel (P-10 `w6_1`, `w6_2`).
  - Checks online against `/v1/verify`, or offline from the signature (`offline.ts`; `scripts/offline-test-runner.mjs`).
  - Keeps nothing personal on the device, only the issuer trust cache.
- **`apps/web`:** the earlier single-page PoC (plain ES modules, no build), kept "exactly as shared". It has six faces built from the Actor Journeys, all backed by real `/v1` endpoints, with unbuilt screens named rather than faked (`docs/DEMO.md`; PRs #116, #118, #120, #122).
- `apps/index.html` is the landing page of the door that serves the apps.

## crestctl CLI

- `cmd/crestctl/main.go` is a **stub**: it implements only `version` and `help`. The usage text lists planned subcommands (`world seed`, `definition`, `evidence submit`) that are not implemented.
- The operational tooling that exists lives in `tools/`:
  - `bootstrap-operator`: one-time instance operator claim link
  - `seed`: loads the fixture world and optional story, local/e2e only
  - `esignet`: mints the RP key
  - `codegen`: schema to Go
  - `healthcheck`
  - `e2e-fingerprint`: stale-stack detection, #79
  - `provision-objectstore`
  - `openid4vp/present.py`: wallet presentation leg
  - `certify/bind-subject.py`, `certify/mimoto-onboard.py`
  - `journey-trace/*`: journey spec and fidelity ledger extraction
  - `lint/structure`: structure linter
  - `mocks/{oidc,rail,notify}`
  - `spikes/*`: P0 spikes for DeDi, eSignet pairwise, Certify issue, printed card, offline verify, verify-2020, dediproof

## Harness, E2E scenarios, fixtures

- **Harness package** (`harness/`):
  - `stack.go`: brings up and drives the stack
  - `identity.go`: tokens and parties
  - `seed.go`, `fixtures/world.go`: fixture world loading via the public API only
  - `story.go`: a scripted demo week of consents, sources, batches, every kind of window exit, a held payment, a duplicate hold, an open recovery, and an overdue grant. It ends mid-story with three windows open (PR #118).
  - `durations.go`: reads the same env cadences as compose. `Patience(d)` is 10× the cadence with a 5s floor.
  - `preflight.go`: checks transparency-substrate agreement, cross-process clock agreement (5m) and build-revision agreement before any scenario runs, and fails with `StaleEnvironmentError` (PR #214, #79).
  - `notifications.go`: reads the dev inbox.
  - `fixtures/audio.go` and `consent.ogg`: a real recording for voice consent.
- **Scenarios** (`harness/scenarios/`, 23 files, 95 `Test*` functions on real services over real HTTP, `make test-e2e`). Spine (`spine_test.go`):
  - `TestARecordBecomesACredentialAndAPayment`
  - `TestSilenceStillPaysAndStaysDisputable`
  - `TestADisputeStillReleasesPayment`
  - `TestAnUnattributableRowGoesToTheUnclearQueue`
  - `TestReassessingASourceDowngradesAnUnchangedCredential`
  - `TestARevokedCredentialStopsVerifying`
  - `TestNoWindowExitedWithoutReleasingPayment`
  - `TestResubmittingTheSameBatchDoesNotPayTwice`
  - `TestAZeroOutcomeIsHeldWithAReasonRatherThanPaidAsZero`
  - `TestAnUnmatchedNationalIdentifierIsNeverStoredRaw`
  - `TestAnUnreachedWorkerIsNotAutoConfirmedAgainst`
  - `TestWithdrawingConsentStopsNewEvidenceAndKeepsTheOld`
  - `TestWithdrawingConsentDoesNotCancelAWindowAlreadyOpen`
  - `TestAWorkerWithoutAPhoneGetsACardThatCarriesTheWholeRecord`
- Other scenario files, by topic:
  - **identity:** 14 tests (tampered, expired or wrong-audience tokens; act-for-party; one subject cannot be two people)
  - **parties:** 17 tests (no self-approval; approval only after terms; worker never reaches the registry substrate; activated definition resolvable outside CREST; skill code published and immutable; voice consent; per-programme consent)
  - **holds:** 5, **merge:** 4, **recovery:** 2, **unclear:** 6
  - **rulings:** 6 (overdue grant still permits; revoked grant stops new work not in-flight; issuance lives in the substrate)
  - **contest:** 3, **trustchain:** 1, **verifierpass:** 3, **batchverify:** 1, **passconsent:** 1, **verifier_merge:** 1
  - **heartbeat:** 3, **openinginstant:** 2, **shortwindow:** 1, **exitrace:** 1, **bindrace:** 1, **outbox:** 1
  - **blobs:** 3, **certify:** 2, **partyinvite:** 3
- **Contract tests** (`tests/contract/`): `adapter_test.go`, `custody_test.go`, `decisions_test.go`, `deployment_migrations_test.go`, `profile_genericity_test.go`, `rateterms_test.go`, `world_test.go`.
- **Fixture world** (`tests/fixtures/world.yaml`): the instance; parties (programme org, specifier, supervisor, custodian, three workers at different assurance levels); CHW terms; authorizations; context "Riverside bednet campaign 2026" with activation gates `definition-active` and `payment-setup-attached`; skills; the bednet definition; and a payment-setup linked record. All synthetic.
- **Browser E2E** (`tests/e2e-apps/`, Playwright):
  - `apps.spec.js`: journey walk across every door route (`make e2e-apps`)
  - `fidelity.spec.js`: the fidelity gate, which holds every built screen to the Actor Journeys reference (`make fidelity`), with `fidelity-map.json`, `-quarantine.json`, `-waivers.json` and `-forbidden.json` (PRs #169, #174, #181, #186)
  - `journeys.mjs`: recorded journey walkthroughs into `demos/`
  - `demo-e2e.mjs`: reproducible deployed walkthrough
  - focused specs: `dev-login`, `merge-confirm`, `review-token`, `field-queue-migration`
  - These refuse a non-local `BASE_URL`.
- **Journey traceability:** `docs/journey-spec.json`, `docs/journey-traceability.{json,md}`, `docs/JOURNEY_GAP_ASSESSMENT.md`, all produced by `tools/journey-trace/`. PR #207 reports 48/48 journey tests and 76/76 fidelity screens passing on a fresh stack (7 Sep).
- **Flow recordings:** `docs/FLOWS/README.md` lists 27 recordings from a clean-slate run on 2026-09-05 against the production fleet, every person signing in via eSignet. They are not hosted yet.

## Local stack and deployment

- **Compose** (`infra/compose/docker-compose.yml`, project name `crest`) has 23 services: postgres (16-alpine), objectstore (SeaweedFS 3.80, S3), dedi-postgres, dedi (`flywheelai/dedi-node`), inji-certify, certify-door, inji-verify-service, inji-verify-ui (0.16.0), mimoto, mimoto-localhost-esignet, inji-web, esignet, esignet-ui, esignet-mock-identity, redis, mock-rail, mock-oidc, mock-notify, web, apps, core, vault (`hashicorp/vault:1.17`, dev mode locally), payments.
  - Profiles: `substrate` and `full`.
  - Dockerfiles: `Dockerfile.service`, `.certify`, `.certify-door`, `.esignet`, `.esignet-ui`, `.inji-web`, `.mimoto`, `.mock-identity`, `.verify`, `.verify-ui`, `.tool`.
  - `initdb/01-schemas.sql` creates one schema per member with no cross-schema FKs; `02-esignet`, `03-certify` and `04-verify` set up the Inji and eSignet databases.
- **Make targets:**
  - `make e2e-up`: Postgres, object store, mocks, core and payments
  - `make apps-up`: plus the four doors, seeded with the fixture world and story; docroot on :59110
  - `make substrate-up`: DeDi, eSignet, Inji
  - `make harness-up`, `make web-up`
- **Acceptance environment** (`infra/acceptance/`; PR #207):
  - isolated compose with companion overrides for DID TLS and Mimoto repair
  - Vault config, preflight, `backup.sh` / `restore.sh` (quiesced and verified), `verify_bundle.py`
  - `validation-status.json` records evidence and limits; `SELF_VALIDATION.md` is the walkthrough
  - `DEVELOPMENT_VALIDATION_PLAN.md` at the repo root
- **Railway** (`docs/DEPLOYMENT.md`, `infra/railway/`):
  - The only deployed environment is production on Railway, inside the existing DeDi Railway project so services can share private networking with Postgres.
  - **Services:** crest-core, crest-payments, crest-dedi, crest-esignet (1.8.0), crest-esignet-ui (also eSignet's public hostname), crest-mock-identity, crest-certify (0.14.0, with plugin), the certify door, crest-mimoto (0.20.0), crest-inji-web, crest-verify / crest-verify-ui (0.16.0), crest-vault (Raft, private only, operator-held unseal), crest-mock-rail, and the door(s) `crest-apps` / `crest-web`.
  - **Databases:** `crest` and `crest_dedi` on the shared Postgres, owned by a non-superuser `crest` role.
  - Nginx doors proxy `/api/crest-<name>/…` over the private network and refuse `/internal/*`. Doors and Quartz docs are built from `infra/railway/Dockerfile.apps` and `nginx.apps.conf.template`.
  - **Operational quirks recorded:** Railway's private network is IPv6-only, so Spring services run with `SERVER_ADDRESS=::`. nginx needs a variable upstream with a `resolver` plus explicit `$request_uri`. Keystores for eSignet, Certify, Mimoto and mock-identity must live on volumes, or boot fails with `No such alias`.
  - **Delivery pipeline:** PR → CI → merge → CI on main → `.github/workflows/deploy.yml`, which runs a sequential deploy matrix and polls `/readyz` for up to 10 minutes. `make deploy-demo` is the manual fallback. `make verify-deployed` sweeps services through the door proxy, asserts that `/internal/*` and unknown names 404, checks the doors, and verifies the DeDi log independently.
  - **CI:** `.github/workflows/ci.yml` (path-gated jobs `changes`, `go`, `compose`, `docs`; one compile for seven images, PR #121) and `infrastructure-checks.yml`.
  - **Not set up** (stated in DEPLOYMENT.md): no staging, no tested rollback, no backups configured by the project on the Railway DBs, no alerting, and no image digest tying a container to a commit.
  - **History:** first Railway deploy PR #49 (2026-08-22). eSignet and mock-identity PR #51. Inji substrate issuing over OpenID4VCI PR #62. Consolidation to two deployables PRs #151/#152. Vault custody PR #147. Mock issuer and seeder deleted from the fleet PR #224.

## Testing

- Layers (`docs/TESTING.md`):
  - **unit:** `make test-unit`; the strength function, schema validation, state transitions, rate arithmetic
  - **contract:** `make test-contract`; recorded fixtures, no network
  - **harness E2E:** `make test-e2e`; real services, real HTTP
  - **invariants:** `make test-invariants`; W1–W10, planned
  - `make test` runs unit + contract; `make test-all` runs everything
- **Time is an input:** there is no injected clock. Durations are configured to seconds and outcomes are polled with `harness.WaitFor(t, what, within, cond)`; fixed sleeps are disallowed. The driveable clock (`CLOCK_DRIVEABLE`, `/internal/clock`) was removed in PR #225.
- **Fixtures:** never real personal data; names and identifiers are generated.
- **Manifest:** `docs/test-manifest.md` (on main) holds about 430 table lines. Status counts are 261 `covered`, 34 `partial`, 24 `planned`, 2 `unproven`.
  - Sections: W1–W10, Foundations, P0 spikes, Deployment, Infrastructure layer, The spine (G2), Registry and definitions, Evidence and confirmation, Payments and verification, Operations, Known gaps.
- **Frontend checks:** typecheck and build, and offline verifier tests (`frontend/apps/verify/scripts/offline-test-runner.mjs`).

## Numbers

All counts are on `main` at `94ddaaef` unless noted.

- **Commits:** 143 on `main`, 144 including the open #241 branch commit. Committer dates run from 2026-08-22 to 2026-09-11. Merges are squash-style, one commit per PR.
- **Pull requests:** 135 merged (`gh pr list --state merged`). The highest merged PR is #240 (2026-09-10). The highest PR number overall is #242 (open: DeDi consistency proofs and witness cosignatures).
- **Go:** 295 `.go` files, 61,098 lines in total:
  - 40,197 lines non-test, non-generated
  - 19,610 lines in `_test.go`
  - 1,291 lines generated (`pkg/schema/*_gen.go`)
- **Go test functions:** 511 `func Test…`, of which 95 are harness scenarios in `harness/scenarios`.
- **TSX:** 20,725 lines across 47 files (console 18, worker 15, verify 8, field 5, ui 1). Plus 1,467 lines of `.ts`.
- **SQL migrations:** 56 files under `*/migrations/`: parties 22, verification 10, evidence 7, attestation 7, payments 5, definitions 4, devnotifications 1. 63 `.sql` files in total, counting `initdb` and `pkg/idempotency/migration.sql`. PR #242 adds verification migration 0011.
- **Route patterns:** 207 `METHOD /path` route strings across `services/` (count includes internal routes).
- **Go module:** `github.com/theflywheel/crest`, go 1.25.0. Direct dependencies: pgx/v5, santhosh-tekuri/jsonschema/v6, golang.org/x/text, rsc.io/qr, sigs.k8s.io/yaml (+ go-jose v4 indirect).

## Things I could not verify / gaps worth knowing before writing the page

- `strength.ExternalInstitutionCeiling` (the tier-2 cap for external-institution evidence) is described in blueprint §16 and not found in Go code.
- Publication of recognised adapter versions to DeDi is described in the docs and not found in code. Adapters are only listed at `GET /v1/adapters`.
- Mechanism activation: the docs say five conditions including "statement agreed", but the code has four gate conditions.
- Rate pricing instant: blueprint §10 says "at releasedAt", while code and the flow doc say "work-period start".
- DeDi consistency proofs and witness checking exist only on the open PR #242.
- crestctl is a stub.
- MOSIP IDA and mobile-OTP identity providers, SMS/USSD notifications, real payment rails, non-CSV adapters, the global DeDi node and witness ring, and SD-JWT selective disclosure are designed but not built.
- The deployed eSignet uses `esignet-mock-identity` as its identity backend.
- The W1–W10 dedicated invariant suite is `planned` in the manifest.
