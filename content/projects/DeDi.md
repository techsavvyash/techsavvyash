---
title: DeDi Node
description: An open, self-hostable implementation of the Decentralized Directory (DeDi) protocol, built on a Merkle transparency log.
tags:
    - projects
    - open source
    - gov-tech
---

%% RAW NOTES — to be rewritten %%

Source: local checkout of `theflywheel/DeDi-node` at `main` = `dbdb9f6` (2026-10-03), identical to `upstream/main`. Public repo: https://github.com/theflywheel/DeDi-node (Apache-2.0, created 2026-07-15). Links below use `https://github.com/theflywheel/DeDi-node/blob/main/<path>`, shortened here to `GH:<path>`.

## What it is / protocol scope

- Self-hostable, open-source server for the LF Decentralized Trust **Decentralized Directory Protocol** (DeDi). The node is measured against the spec repo `LF-Decentralized-Trust-labs/decentralized-directory-protocol` pinned at commit `52e120d` (DeDi API v2.0.0, `api/openapi.yaml`), vendored as a git submodule at `docs/spec/lfdt` (`.gitmodules`).
- Data model from the standard: namespace → registry → record.
- One Go binary (`dedid`) plus Postgres. Configured only by environment variables, with no config file. The same image plays every role.
- Standard surfaces implemented:
  - **All 8 read endpoints** (`GET /dedi/lookup/{ns}[/{reg}[/{rec}]]`, `GET /dedi/query/{ns}[/{reg}]`, `GET /dedi/versions/{ns}[/{reg}[/{rec}]]`), with every spec parameter. Routes are registered in `internal/api/server.go`. Handlers: `internal/api/lookup.go`, `query.go`, `versions.go`. DTOs: `internal/api/dto.go`.
  - Standard envelope `{message, data}` on success and `{message, error, code}` on error (`internal/api/respond.go`).
  - **File publication** (producer side): a signed manifest at `/.well-known/dedi.index.json` and one signed DeDi file per registry at `/dedi-files/{ns}/dedi.{reg}.json` (`internal/dedifile/`, `internal/api/dedifile.go`).
  - **Crawler** (server side): verifies and mirrors other publishers' files (`internal/crawl/`).
  - The **5 reference registry schemas** are embedded in the binary (`internal/refschemas/`).
- Extensions beyond the standard, all listed in `docs/conformance.md` as non-standard under a strict reading:
  - Signed write plane: 13 `/admin` routes (`internal/api/admin.go`, `children.go`, `webhooks.go`, `domain.go`, `nodeconfig.go`).
  - Merkle log, checkpoints, and inclusion and consistency proofs (`/dedi/log/*`).
  - Witnessing (`/dedi/witness`), Raft replication, child-namespace delegation, webhooks (push), DNS domain binding, `?domain=` discovery, and optional CORD anchoring.
  - Operational endpoints: `/dedi/network`, `/dedi/stats`, `/dedi/log/history`, `/healthz`, `/metrics`.
  - HTML pages and embedded docs.
- Extra query params: `?proof=inclusion`, `?include_revoked=true`, `?internal=1`, `?domain=`.
- Extra record fields: `network_memberships`, `expired`, `not_yet_valid`, `version_tag`.
- Full route list: `docs/api.md` ([GH:docs/api.md](https://github.com/theflywheel/DeDi-node/blob/main/docs/api.md)).
- **Strict query parameters**: an unknown key, a repeated key or an unparseable query string returns `400` on lookup, query and versions. Motivation recorded in the docs: `?versionId=2` used to silently return the latest version with a valid proof (issues #65, #73). Tests: `internal/api/lookupparams_test.go`, `queryparams_test.go`.
- `as_on`, `from` and `to` accept RFC 3339 or a bare `YYYY-MM-DD`. For `as_on` and `to`, the date means the end of that UTC day; for `from`, the start of it (#69; `internal/api/asondate_test.go`).
- `version_id` is the log sequence number. A non-numeric value is `404`, not `400`, because the spec types it as an unconstrained string.
- `sort=id` sorts by name. `page_size` defaults to 25, capped at 100.
- "Now" vs "settled" reads:
  - A lookup that pins `version_id`, or asks for an `as_on` more than 1 minute in the past, is served `Cache-Control: immutable` for a year.
  - Other lookups are cached for the record's `ttl`, and a revoked record returns `404` unless `include_revoked=true`.
  - Every lookup carries an `ETag`, and `If-None-Match` returns `304` (`internal/api/cache_test.go`).
- `_`-prefixed bookkeeping namespaces (`_witness`, `_domains`, `_crawl`, `_delegations`) return `404` on the spec read endpoints unless `?internal=1` (`internal/api/internal_ns.go`).
- Spec gaps the node fixed or deferred are tracked in `docs/spec-gaps.md`, G1–G10:
  - G1: wall-clock-dependent file output.
  - G2: tests skipping silently without a DB.
  - G3: not listed in any `domains.txt` (deferred by decision).
  - G4: schema URLs on a mutable branch.
  - G5: no Cache-Control bound.
  - G6: `version_id` typing.
  - G7: no crawler.
  - G8: namespace authority asserted rather than proven, fixed by DNS domain binding.
  - G9: unknown query params ignored.
  - G10: bare dates rejected.

## Data model and storage

- Postgres 16 (compose uses `postgres:16-alpine` and `postgres:16`). Driver: `github.com/jackc/pgx/v5` with hand-written SQL (`internal/store/`).
- Migrations are embedded and run on start (`internal/store/migrate.go`, `internal/store/migrations/`). There are 9:
  - `0001_init.sql`:
    - `log_entries`: `seq` BIGINT PK; `entry_type` ∈ namespace|registry|record; `namespace`, `registry`, `record_name`, `version_num`; `payload_raw` BYTEA; `payload` JSONB; `digest` (32 bytes); `state`; `created_by`; `created_at`; `leaf_hash` (32 bytes). UNIQUE on (entry_type, ns, reg, rec, version_num).
    - `tree_hashes`: `idx`, `hash`, the stored Merkle hashes.
    - `checkpoints`: `tree_size` PK, `root_hash`, `note_text`, `created_at`.
    - Indexes on resource + seq DESC, and a GIN on payload.
  - `0002_beckn_lookup_index.sql`: partial index on (record_name, ns, reg, version_num DESC) for the Beckn wildcard lookup.
  - `0003_anchors.sql`: `anchors` table (backend, tree_size, tx_ref, block_ref). Kept outside the log on purpose.
  - `0004_request_counts.sql`: `request_counts`, per-status-class counters, kept outside the log. An additive UPSERT lets replicas share rows.
  - `0005_node_identity.sql`: `node_identity`, a single-row table (boolean PK with CHECK) holding the self-generated node key.
  - `0006_raft_applied.sql`: `raft_applied`, a single-row table holding the persisted Raft applied index.
  - `0007_webhooks.sql`: `webhook_subscriptions` (cursor over `seq`, state active|deleted) and `webhook_dead_letters`. There is no outbox table.
  - `0008_payload_domain_index.sql`: expression index on `payload->>'domain'`, plus a partial GIN index on records, so both string and array `domain` values resolve.
  - `0009_checkpoint_time_index.sql`: `created_at` indexes on `checkpoints` and `log_entries`, for the status page's time-bounded reads.
- Append-only: nothing is updated or deleted. A revocation is a new version with `state: revoked`. Delete is not an operation the log has.
- Raw bytes are the source of truth. The compacted JSON lives in `payload_raw`, and the JSONB column is a derived query index (design.md Addendum A, finding 2). `details` is served as `json.RawMessage`.
- Dense leaf indices:
  - All appends are serialized by `pg_advisory_xact_lock(0x64656469)` (the constant spells "dedi").
  - `seq = COALESCE(MAX(seq)+1, 0)` is assigned inside the transaction, not from a Postgres sequence, because sequences leave gaps.
  - Code: `internal/store/append.go`.
- Write preconditions (`ExpectedAbsent`, `ExpectedPrevDigest`, `ExpectedPrevState`) are checked inside the append transaction under the lock, to avoid time-of-check races (`internal/store/append.go`, `checkPrecondition`).
- Per-registry JSON Schema is validated on record writes with `github.com/santhosh-tekuri/jsonschema/v5` (`internal/store/schema.go`, `ValidateAgainstSchema`).
- States emitted: `active`/`revoked` for namespaces and registries, `live`/`revoked` for records. All are inside the spec enums.
- Seeding: `dedid seed -file <json>` writes directly to the DB, bypassing the write plane. Example seed: `examples/beckn-seed.json`.

## Merkle log

- Library: `golang.org/x/mod/sumdb/tlog` (the code behind Go's checksum database) and `golang.org/x/mod/sumdb/note`. RFC 6962 tree.
- Leaf hash: `tlog.RecordHash(LeafBytes(...))` (`internal/store/append.go`). Interior hashes are written with `tlog.StoredHashes` into `tree_hashes` in the same transaction (`internal/store/tree.go`, `hashReader`).
- Leaf preimage (`internal/merkle/leaf.go`) is a JSON array with fixed field order:
  - `["dedi/v1/leaf", entry_type, namespace, registry, record_name, version_num, hex(sha256(payload)), created_by, created_at RFC3339Nano UTC]`
  - Golden-vector test: `internal/merkle/leaf_test.go` (`TestLeafBytesGolden`, `TestLeafBytesFieldSensitivity`).
- The payload digest is SHA-256 over the compacted JSON, and readers recompute it from the served `details` (`internal/api/leafbytes_test.go`, `inclusionagree_test.go`).
- `created_by` is in the leaf, so authorship is covered by the proof. Values seen in docs: `publisher:<kid>`, `witness`, `crawler:<domain>`, `seed`.
- The tree size is `MAX(seq)+1`, and the root is `tlog.TreeHash`. The empty-tree root is `sha256("")` (`internal/checkpoint/checkpointer.go`).
- Single global log for all namespaces. design.md open question 5 lists per-namespace logs as a one-way door, not revisited (unverified whether still open).

### Checkpoints and signing

- Format: a [C2SP checkpoint](https://c2sp.org/tlog-checkpoint) body (`<origin>\n<size>\n<base64 root>\n`), signed as a [C2SP signed-note](https://c2sp.org/signed-note) via `note.Sign` (`internal/merkle/checkpoint.go`: `FormatCheckpoint`, `ParseCheckpoint`, `SignCheckpoint`).
- Key type: **Ed25519** node identity key in sumdb/note format. The private key looks like `PRIVATE+KEY+…` and the verifier key like `<name>+<hash>+<base64>`.
- Key sources: `DEDI_KEY`, `DEDI_KEY_FILE`, or self-generated on first boot and stored in the `node_identity` table (`internal/store/identity.go`). The node prints the verifier key on every boot and shows it on `/`.
- Cadence: `DEDI_CHECKPOINT_INTERVAL` (default 30s). Nothing is signed while the tree is unchanged. A proof request mints a checkpoint on demand if none covers the entry (`internal/api/proof.go`, `buildProof`).
- Fork refusal: `store.SaveCheckpoint` returns `ErrCheckpointFork` for a different root at a size already signed. This replaced an earlier `ON CONFLICT DO NOTHING` (`internal/store/checkpoints.go`, docs/replication.md).
- The same identity key also signs DeDi files (JWS) and webhook deliveries. Read-plane responses are not individually signed.
- `GET /dedi/log/checkpoint` serves the latest signed note as `text/plain` (`internal/api/log.go`).
- `GET /dedi/log/history?buckets=48&bucket_seconds=1800` returns checkpoints and writes over time, which is what `/status` draws.

## Proofs

- **Inclusion**: `?proof=inclusion` on any lookup.
  - Response `proof` object (`internal/api/proof.go`): `leaf_index` (= seq), `tree_size`, `checkpoint` (signed note text), `path` (base64 audit path) and `leaf`. The leaf carries entry_type, namespace, registry, record_name, version_num, digest hex, created_by and created_at.
  - Server-side: `tlog.ProveRecord` (`internal/store/proof.go`).
- **Consistency**: `GET /dedi/log/proof/consistency?old=N&new=M` (1 ≤ old ≤ new ≤ size). Server-side: `tlog.ProveTree`.
- **Client-side verification in the browser**: `internal/api/static/verify.js`, one shared file used by `/browse`, `/check`, `/network` and `/verify`.
  - Pure functions; the code never fetches.
  - SHA-256 via WebCrypto `crypto.subtle.digest`. RFC 6962 leaf/node hashing (0x00 and 0x01 prefixes).
  - `proofRoot` does recursive inclusion verification matching `x/mod/sumdb/tlog`. A bug fix in the file comments: a size-1 proof used to accept any index.
  - `checkTree` does consistency verification. "Traced" variants record every hash combination so pages can show the derivation.
  - Checkpoint signature: `verifyCheckpointSig` uses WebCrypto Ed25519 (`importKey('raw', …, {name:'Ed25519'})`) against the verifier key, dropping the 1-byte algorithm tag and the 4-byte key-hash prefix.
  - There is no pure-JS Ed25519 fallback. The function returns `null` when WebCrypto is unavailable, although design.md had planned a fallback.
- JS verifier test: `scripts/verify_vectors.mjs` runs the shipped `verify.js` under Node against vectors generated by Go's `tlog`, including forgeries. It is driven by `internal/api/verifyjs_test.go`, which skips if `node` is not installed.
- Pages:
  - `/check` ("Check a record"): paste a record plus inclusion proof, or fetch one by URL. Verifies the leaf, then the path to the root, then the checkpoint signature (`internal/api/static/check.html`).
  - `/verify` ("Witness evidence"): every claim this node makes about the node it witnesses. Two checks go directly from the browser to the target (`internal/api/static/verify.html`).
- Push consumers are told to verify via `lookup_url?version_id=<seq>&proof=inclusion` (docs/push.md).

## Versioning and history

- Three version identifiers (docs/api.md):
  - `version_id` / `version`: log seq, used with `?version_id=`.
  - `version_num`: 1, 2, 3… per resource, and part of the leaf.
  - `version_tag`: `<sha256 of payload>-<state>`, used in `If-Match`.
- Write responses return all three.
- `GET /dedi/versions/...` lists every version id, oldest first.
- `?as_on=` does temporal resolution ("which key was live at T"), used for validating old signatures after key rotation (docs/key-rotation.md).
- A revoked record stays resolvable via `include_revoked=true`, `version_id` or a past `as_on`. Revoking carries the previous payload forward with `revocation_reason` added (docs/revocation.md).
- Conformance "versioning" profile checks: history, `as_on` time travel, revoked-but-visible, history stable under repeated reads, and `as_on` before genesis.

## Write plane

- Exists only when `DEDI_PUBLISHER_KEYS` is set. Otherwise the write routes and `/admin` are not routed at all and return `404`, not 401 (`internal/api/server.go`; docs/governance.md, docs/operator-console.md).
- 13 routes:
  - `PUT /admin/namespaces/{ns}`
  - `PUT …/registries/{reg}`
  - `POST …/records/{rec}/publish`
  - `POST …/records/{rec}/revoke`
  - `POST …/registries/{reg}/subscriptions`
  - `GET /admin/namespaces/{ns}/subscriptions`
  - `DELETE /admin/namespaces/{ns}/subscriptions/{id}`
  - `POST /admin/namespaces/{ns}/children`
  - `POST /admin/namespaces/{ns}/children/{child}/revoke`
  - `POST /admin/node-config`
  - `GET /admin/namespaces/{ns}/domain`
  - `POST /admin/namespaces/{ns}/domain/verify`
  - `DELETE /admin/namespaces/{ns}/domain`
- Unsigned exception: `POST /enrol`, where a child presents a one-time token. `POST /dedi/enrol` is a deprecated alias with a `Deprecation: true` header.
- **Signed requests** (`internal/publisher/publisher.go`, middleware in `internal/publisher/middleware.go`):
  - Headers: `DeDi-Key-Id`, `DeDi-Timestamp` (RFC 3339) and `DeDi-Signature` (base64 Ed25519).
  - The preimage is 7 lines joined by `\n`: `dedi/v1/publish`, METHOD, request URI (path + query), base64(sha256(body)), If-Match, If-None-Match, timestamp.
  - Max skew is ±5 minutes (`DefaultMaxSkew`).
  - Unknown key and bad signature are reported as distinct errors.
- Publisher keys:
  - Format: `kid:namespace:base64pubkey` entries in `DEDI_PUBLISHER_KEYS` (`ParseKeySet`). Each key is scoped to exactly one namespace (`Key.Authorizes`; a mismatch is `403`).
  - Minted by `dedid pubkeygen`. Every version records `created_by: publisher:<kid>`.
  - The grant lives in config, not in the log. design.md's `<ns>/_keys` registry was not built.
- **Preconditions / concurrency**:
  - Namespace, registry and record publish require `If-None-Match: *` (create) or `If-Match: <version_tag>`. A missing precondition returns `428`, and a failed one returns `412` with the current tag in the message.
  - Revoke requires `If-Match`.
  - The precondition headers are inside the signature, so a replay within the skew window lands as a `412` or a no-op.
  - An identical re-publish, or revoking something already revoked, returns `200` with `"unchanged": true` rather than a new version.
- Second gate: optional HTTP Basic auth (`DEDI_ADMIN_USER`, default `admin`, plus `DEDI_ADMIN_PASSWORD`) on `/admin` and every write route (`internal/api/adminauth.go`). If keys are set without a password, the node logs a warning on every boot. Both gates must pass.
- Error mapper: one function (`writeFailure` in `internal/api/children.go`) maps failures to 400/401/403/404/409/412/428/500 with codes `INVALID_REQUEST`, `UNAUTHORIZED`, `FORBIDDEN`, `NOT_FOUND`, `CONFLICT`, `PRECONDITION_FAILED`, `PRECONDITION_REQUIRED` and `INTERNAL`.
- Registry `schema` can be `"builtin:<name>"` (Beckn_subscriber, Beckn_subscriber_reference, public_key, membership, revoke). It is resolved and stored as the full schema object, and an unknown name is `400` (`resolveBuiltinSchema` in `internal/api/admin.go`, `internal/refschemas/`).
- Beckn wildcard eligibility: only namespaces in `DEDI_WILDCARD_NAMESPACES` may answer `GET /dedi/lookup/{subscriber_id}/subscribers.beckn.one/{key_id}` and `?domain=` discovery.
  - Lookup: exact resolve first, then wildcard fallback (`FindBecknSubscriber` in `internal/store/beckn.go`).
  - Live records with `status: SUBSCRIBED` or no status only.
  - Tests: `internal/api/beckn_eligibility_test.go`, `beckn_compat_test.go`.
  - This closes the trust issue in design.md Addendum C: any publisher could otherwise answer for any subscriber.

## Witnessing

- Code: `internal/witness/witness.go` (562 LOC; tests `witness_test.go`, `record_test.go`). View: `internal/api/witnessview.go`.
- Enabled on the **watcher** with:
  - `DEDI_WITNESS_TARGET_URL` (the target API base including `/dedi`)
  - `DEDI_WITNESS_TARGET_KEY` (verifier key, obtained out of band)
  - `DEDI_WITNESS_TARGET_ORIGIN` (must equal line 1 of the target's checkpoint)
- Each `DEDI_WITNESS_INTERVAL` (default 60s), the witness:
  1. fetches the target checkpoint;
  2. verifies the note signature;
  3. fetches a consistency proof from the last size;
  4. runs `tlog.CheckTree`;
  5. appends the verdict to its own log under the reserved `_witness` namespace.
- Verdict payload fields: `size`, `root`, `consistency_ok`. A failed check is recorded with `state: revoked`.
- Three failure modes detected:
  - The tree shrank (no proof fetched).
  - The consistency proof fails.
  - The same size with a different root. This is treated as equivocation, not as a quiet period (comment at the branch in `witness.go`, `diverges`).
- Verdict recording rate limit: `DEDI_WITNESS_RECORD_INTERVAL` (default 1h; `0` restores per-change writes).
  - An alarm is written immediately.
  - Reason given: in a ring, each verdict grows the witness's tree, which triggers the next witness. On the public node, 22,005 of 22,047 entries (~99.8%) had been verdicts.
- In-memory "last checked tree" catches rewrites between written verdicts.
  - It is not durable: up to one record interval of checked-but-unwritten history is lost on restart or leader change.
  - Before writing, the witness re-reads the log and skips if another verdict landed. The docs note this narrows the concurrent-writer window but does not close it.
- Liveness is separate from the verdict: `witness_health` in `/dedi/network` reports `checking`, `attempts`, `failures`, `interval_seconds`, `last_success_at`, `seconds_since_success` and `stale`. `stale` means more than 3 intervals since a success.
- On a cluster, followers report `standby` and do not witness.
- `GET /dedi/witness` lists all verdicts: `witness`, `total`, `consistent`, and `targets[]` with origin, target_url, target_key, `witnessed`, `consistency_ok`, size, root, state, verdict_at, version_num, health and verdict_url.
  - `consistent` is computed server-side.
  - `witnessed: false` means never successfully checked, and is not counted as consistent.
- `GET /dedi/witness/{origin}` returns one verdict plus an inclusion proof of the verdict itself in the witness's own log (issue #27 added these endpoints).
- Version history of verdicts: `/dedi/versions/_witness/<origin>/checkpoint?internal=1`.
- Limits stated in docs:
  - It is not a cosignature. C2SP `tlog-witness` is not implemented.
  - It cannot detect a split view unless someone compares.
  - It says nothing about whether content is true.
- Topology: one target per node. The live demo is a ring A→B→C→A. Nothing in the code knows about rings.
- Peer observation (separate from witnessing): `DEDI_PEERS` (`name=url` list), `DEDI_PEER_INTERVAL` (30s), `internal/network/network.go`. It polls peers' checkpoints for reachability only.
- Live check on 2026-11-28 (curl `/dedi/witness`):
  - A (origin `dedid-production-c2cd.up.railway.app/log`) watches B.
  - B watches C.
  - C watches A.
  - All three reported `consistency_ok: true`, with tree sizes around 23.36k–23.40k.

## Raft replication

- Library: `github.com/hashicorp/raft` v1.7.3, with `raft-boltdb/v2` for the log and stable store (`raft.db`) and `raft.NewFileSnapshotStore` (3 snapshots retained) (`internal/cluster/cluster.go`).
- Transport: `raft.NewNetworkTransport` with a hostname-aware stream layer, so peers can advertise DNS names (`internal/cluster/transport.go`).
- Raft command kinds (`internal/cluster/command.go`):
  - `append`, carrying the full `store.AppendInput` including `CreatedAt` stamped by the leader.
  - `sign_checkpoint`, carrying the signed note and `SignedAt`.
  - `webhook`, for subscription changes and cursors.
  - An unknown kind halts the replica rather than being skipped.
- Leader:
  - Appends, signs checkpoints and replicates the signed note bytes, so followers never need the key.
  - Runs webhook delivery, the crawler and witnessing.
- Followers:
  - Serve all reads from their own Postgres and compute the tree themselves; the tree is never copied.
  - Every write that passes the admin gate and signature check is answered `307 Temporary Redirect` to the leader's public URL, with method and body preserved. The redirect happens before the handler runs (commit "Redirect every write on a follower before it reads the replica", #86/#93; `internal/api/leader.go`, `leader_test.go`).
  - With no leader, or with the leader URL missing from config, followers return `503 NO_LEADER` with `Retry-After: 2`.
- Invariants, each with a test:
  - (1) Deterministic apply. `CreatedAt` travels with the command, and `store.Apply` refuses unstamped commands (`internal/store/determinism_test.go`).
  - (2) Deterministic rejections (bad input, precondition failure, missing parent) are returned to the client, while infrastructure failures halt the replica (`internal/cluster/fsm.go`, `isDeterministicRejection`; `TestDeterministicRejectionsReachTheClientAndDoNotHaltReplicas`).
  - (3) Exactly-once apply across restarts. The applied index is persisted in the same transaction as the state change (`internal/store/applied.go`, migration 0006; `internal/cluster/replay_test.go`).
- Snapshot contents: entries, checkpoints, webhook subscriptions, dead letters and the applied index. Tree hashes are recomputed on restore, which also checks that the leaf encoding hasn't drifted (`fsm.go`, `snapshotData`).
- Identity: all replicas share one `DEDI_KEY`/`DEDI_KEY_FILE` and one origin. The node refuses to start with `DEDI_CLUSTER_ID` set but no explicit key (`cmd/dedid/cluster_identity_test.go`).
- Each replica needs its own logical database.
- Membership is static and set at bootstrap (`DEDI_CLUSTER_BOOTSTRAP=true` on exactly one replica, on first start only). Dynamic membership is deferred.
- Observability:
  - `/dedi/network` has a `cluster` object with role, leader, members, term, commit/applied index and `lag_entries`. An unreplicated node reports `{"enabled": false, "size": 1}`.
  - `/metrics` (Prometheus text) exposes `dedi_cluster_applied_index` and `dedi_cluster_last_contact_seconds` (0 on the leader, -1 if a leader has never been heard), labelled `node_id` (`internal/api/metrics.go`).
  - `/healthz` carries role, has_leader, lag_entries and last_contact_seconds. Neither endpoint fails on lag.
- Documented observation: `lag_entries` alone cannot detect a partitioned replica. On the live cluster, one replica sat at applied index 241 while the leader was at 281, and both reported 0.
- Docs explicitly say Raft gives availability only, with no trust claim. Cluster and witnessing are kept as separate objects in `/dedi/network` and in the UI.
- Deferred: log mirrors of another operator's log, FROST threshold signing, dynamic membership.
- Layouts:
  - `docker-compose.cluster.yml`: 3 replicas, ports 8091–8093, logical DBs created by `scripts/cluster-databases.sql`, 10s checkpoint interval.
  - `scripts/deploy_railway_cluster.py` deploys the same shape to Railway.
- Docs date the implementation 2026-08-06 (docs/replication.md).

## Anchoring (ledger mode, optional)

- Interface: `anchor.Ledger` with `Name()` and `Anchor(ctx, checkpoint) → Ref`. The runner is `anchor.Anchorer`, with `Run` and `Once` (`internal/anchor/anchor.go`).
- Only one backend exists: `cord` (`internal/anchor/cord.go`). It submits the latest checkpoint bytes as a `System.remark` extrinsic.
- Implementation details:
  - Built on `github.com/centrifuge/go-substrate-rpc-client/v4`.
  - The extrinsic is hand-encoded (v4 signed, `MultiAddress::Id`, sr25519 `MultiSignature`). A payload over 256 bytes is blake2b-256 hashed before signing.
  - The signed-extension layout is detected from on-chain metadata V14: `ChargeTransactionPayment` (Loom) vs `ChargeAssetTxPayment` (Weave), plus `CheckMetadataHash`. An unrecognised extension set is refused.
  - The extrinsic is submitted via `author_submitExtrinsic`. The node polls up to 45s for in-block inclusion, and the receipt (tx hash, block hash) goes into the `anchors` table, not the log.
- Env vars:
  - `DEDI_ANCHOR_BACKEND=cord`
  - `DEDI_ANCHOR_RPC_URL` (default `ws://127.0.0.1:9944`)
  - `DEDI_ANCHOR_SURI` (signing account)
  - `DEDI_ANCHOR_INTERVAL` (5m)
  - `DEDI_ANCHOR_SS58` (29)
- Overlay `docker-compose.anchor.yml` runs `dhiway/cord:develop --dev` beside dedid.
- Spike binary: `cmd/cord-anchor-poc/` (fetches a live checkpoint, submits it to a CORD dev chain, and reads it back from the block; `dump/` subcommand).
- design.md Addendum D (2026-07-22):
  - Proven end-to-end against self-hosted `cord --dev`.
  - Fee-quoted against Dhiway's public Weave testnet at ~0.005 WAY per anchor (unverified beyond the doc).
  - Docs state that a self-hosted single-validator chain adds ordering, not third-party trust.
  - Writing into CORD's DeDir `entries` pallet was deferred.
- Tests: `internal/anchor/cord_test.go` (golden-byte layout tests per design.md).

## Delegation (child nodes)

- Code: `internal/delegation/delegation.go`, `enrol.go`; `internal/api/children.go`; `cmd/dedid/children.go` (child supervisor and witness loops).
- A parent grants a namespace exactly one level below its own, e.g. `beckn` → `beckn.mobility`.
- Two-step enrolment:
  1. The operator mints an offer, which is a signed publisher write.
  2. The child generates its own key and calls `POST /enrol` with the token, its key and its URL.
- The parent never holds the child's private key.
- State lives in the parent's log under the reserved registry `_delegations`:
  - The log stores `sha256(token)`, never the token, and the hash is cleared on redemption.
  - An offer is single use and expires within the hour.
  - The redeeming and revoking writes carry preconditions.
  - An active delegation cannot be re-minted over.
- Revocation (`…/children/{child}/revoke`):
  - Withdraws the grant and stops the parent's witness loop. The child's identity is kept in the log, and the namespace becomes re-delegatable.
  - It does not stop the child and is not transitive.
- The parent witnesses each child every `DEDI_CHILD_WITNESS_INTERVAL` (60s). Loops resume across restarts.
- `GET /dedi/delegations/{ns}` returns, per child, the verdict, loop health and reachability, plus `expires_at`/`expired` for unredeemed offers.
- Provisioning is rendered, not executed. Providers `env`, `compose`, `railway` and `pulumi` (`internal/provision/provision.go`, `Register`) return text, and the daemon holds no cloud credentials. Roles are rendered in `internal/provision/role.go`.
- Verified end to end, per the docs, with three real nodes in a `beckn` → `beckn.mobility` → `beckn.mobility.metro` chain.
- Known gaps: revocation isn't pushed to the child, the child doesn't verify the parent, and nothing validates a chain end to end.
- Docs date the implementation 2026-08-08.

## Other subsystems

- **Webhooks / push** (`internal/webhook/webhook.go`, `internal/store/webhooks.go`, `internal/api/webhooks.go`):
  - One POST per changed record, carrying `origin`, `seq`, ns/reg/record, `version_num`, `state`, `digest`, `created_at` and `lookup_url`. It never carries the payload.
  - Signed with the node identity key using the same 7-line publisher preimage, with `DeDi-Key-Id` set to the node origin.
  - Retry: backoff from 2s doubling to 1 min. After 6 failed attempts the entry is dead-lettered and the cursor advances.
  - Delivery is leader-only. Subscriptions and cursors are replicated via Raft.
  - A new subscription starts at the current head.
  - Delivery wakes on the write, with a ticker as a backstop.
  - SSRF guard: loopback, private, unspecified and link-local targets (including 169.254.169.254) are refused, both at creation and at each delivery. Override: `DEDI_WEBHOOK_ALLOW_PRIVATE=1`.
  - Measured (docs/push.md, 5 samples each):
    - TTL expiry with `ttl: 20` against two ONIX adapters: 15s.
    - Push on a 5s poll: 0.6–4.7s.
    - Push woken on the write: 32–50 ms.
  - Open: ONIX cannot consume a push, and there's no reference consumer that verifies inclusion on receipt.
- **DNS domain binding** (`internal/domainproof/domainproof.go`, `internal/api/domain.go`):
  - The TXT record lives at `_dedi-challenge.<domain>`. Its value is derived as sha256(domain separator | namespace | normalized domain | node verifier key), so it's non-transferable.
  - `POST …/domain/verify` resolves the record live and writes the verdict to `_domains`.
- **Discovery** (`internal/api/discovery.go`, `internal/store/discovery.go`; issue #14):
  - `GET /dedi/query/{ns}/{reg}?domain=X` accepts only `domain` and `internal`.
  - Scope: eligible namespaces, live records with status SUBSCRIBED or absent, newest first, max 100.
  - Returns a narrow projection: subscriber_id, record_id, url, type, digest, state, lookup_url.
- **File publication signing** (`internal/dedifile/sign.go`, `build.go`, `cache.go`):
  - JCS (RFC 8785) via `github.com/gowebpki/jcs` over the document with `proof` structurally removed.
  - Compact detached JWS (RFC 7515 + RFC 7797 `b64:false`), alg `EdDSA`.
  - `kid = "node-" + hex(sha256(pubkey))[:16]`. The key is published as an Ed25519 OKP JWK (RFC 8037) in the manifest's `keys[]` and in each file's `publisher.key`.
  - Revoked records are listed in a per-namespace `revocations` (or `dedi-revocations`) registry using the spec's `revoke.json` shape.
  - ETag comes from the body digest, with `Access-Control-Allow-Origin: *`.
  - `VerifyFile`/`VerifyManifest` exist in Go, and `internal/dedifile/schema_test.go` checks output against the vendored spec schemas.
- **Crawler / mirror** (`internal/crawl/fetch.go`, `ingest.go`, `loop.go`):
  - Env: `DEDI_CRAWL_DOMAINS`, `DEDI_CRAWL_INTERVAL` (1h).
  - Verification before ingest:
    - the manifest JWS verifies;
    - `next_update` is not in the past;
    - each file is same-origin, matches the manifest digest, has a valid JWS and has unique record names;
    - the signing key matches the key pinned on first crawl in `_crawl/sources`. A key change stops the source and marks it `revoked`.
  - All-or-nothing verification.
  - Stored with `mirror_of: <domain>` and `created_by: crawler:<domain>`.
  - A record that disappears from the file is revoked, not deleted.
  - Mirrored data is never re-signed or republished.
  - Leader-only in a cluster.
  - Private-address override: `DEDI_ALLOW_PRIVATE_WEBHOOK_TARGETS=true`. The name is historical; it governs the crawler.
- **Stats**: in-memory request counters per status class are flushed every `DEDI_STATS_FLUSH_INTERVAL` (10s) to `request_counts` and served at `/dedi/stats` (`internal/api/counter.go`, `stats.go`, `internal/store/counts.go`).
- **Health**: `/healthz` returns flat JSON with DB reachability, tree size, checkpoint age and cluster role. It returns `503` only if the DB is unreachable (`internal/api/health.go`).

## Governance / onboarding

- docs/governance.md ("v0"):
  - Closed by default, with no self-service registration.
  - Every governance decision (onboard, rotate, revoke, delegate) is a log entry.
  - Workflow: apply to the operator by email out of band; the operator verifies domain and key control; the operator publishes a signed write; revocation goes the same path.
- Built:
  - operator-granted namespace-scoped publisher keys;
  - wildcard eligibility allowlist;
  - delegation.
- Not built: k-of-n multi-party approval.
- Non-goals: token- or stake-based governance, anonymous self-registration.
- Beckn participant record conventions (docs/onboarding.md):
  - The record name is the **key id**, not `subscriber_id`.
  - The payload must be flat, with `subscriber_id` at the top level.
  - Fields: `subscriber_id`, `type` (BAP/BPP/BG/CDS), `status`, `url`, `domain`, `network_memberships`, `signing_public_key` (Ed25519, std base64), `encr_public_key` (X25519), optional `valid_from`/`valid_until` (reported as `expired`/`not_yet_valid`; still answers), optional `ttl` (overrides `DEDI_TTL`).
  - `countries` is required by the builtin `Beckn_subscriber` schema.
- Key rotation (docs/key-rotation.md):
  - Overlapping rotation: publish a new record under the new key id, wait at least one TTL, then revoke the old one.
  - The console's Rotate panel instead publishes a new version of the same record. The docs flag this as correct only when the key id doesn't change, and list fixing it as an open console issue.
  - For a compromised key: revoke first.
- Lessons recorded in the docs from the demo network:
  - hardcoded public keys in a seed script went stale after the adapters rotated keys, which caused a `401 Signature Validation Error`;
  - a participant was duplicated under two record names;
  - `railway.internal` URLs were registered for participants.

## Web UI / explorer

- Static pages are embedded in the binary (`internal/api/static/`, served by `internal/api/static.go`). There are 5,315 lines across the HTML, JS and CSS files.
- Pages:
  - `/`: overview (`overview.html`)
  - `/browse`: directory explorer (`index.html`, "Browse the directory")
  - `/network`: "The ring", the witness ring and peers (`network.html`)
  - `/status`: signing history and activity (`status.html`; `DEDI_EXTERNAL_STATUS_URL` link, empty by default)
  - `/check`: "Check a record" (`check.html`)
  - `/verify`: "Witness evidence" (`verify.html`)
  - `/docs`: embedded docs
  - `/admin`: operator console (`admin.html`, ~80 KB)
- Shared JS: `verify.js` (proof math) and `verdict.js` (witness verdict reading). Shared CSS: `components.css`.
- Operator console tabs: Participants (onboard, rotate, revoke), Child nodes, Add a node (renders config for all 5 roles and mints the child offer), Push, and Domains (read-only "who serves").
- Console security model:
  - Writes are signed in the browser with WebCrypto Ed25519.
  - The pasted key is imported non-extractable (the raw 64-byte Go key is wrapped in a PKCS#8 prefix), held in a closure, and the textarea is cleared. Nothing goes to localStorage, cookies or request bodies.
  - The page is served with a strict CSP, `frame-ancestors 'none'` and `Cache-Control: no-store`.
- Child-chain walking in the console reads each hop directly from that node, one level per click. The read plane is CORS-open (`internal/api/cors.go`).
- "Demo" nav tab target: `DEDI_DEMO_URL`.
- UI behaviour is covered by Go tests that exercise the JS and DOM: `adminrowjs_test.go`, `browsejs_test.go`, `networkjs_test.go`, `statusjs_test.go`, `pushjs_test.go`, `lifecyclejs_test.go`, `mobile_test.go`, `palette_test.go`, etc. (unverified how each test drives the JS).

## Embedded docs

- `embed.go` at the module root: `//go:embed docs/*.md` into `dedi.Docs`. Only the top level is embedded; the `docs/spec` submodule is excluded.
- Rendered at `/docs` and `/docs/{page}` by `internal/api/docsmd.go` using `github.com/yuin/goldmark`. Features: sidebar, reading order, prev/next, table scroll wrappers, and mermaid fences. Mermaid is loaded client-side from jsdelivr (`mermaid@11`) in `static/docs.html`.
- Docs pages, 25 top-level `.md` files: overview, why, architecture, design, api, configuration, quickstart, deployment-modes, replication, witnessing, delegation, push, file-publication, crawl-mirror, discovery, key-rotation, onboarding, operator-console, revocation, governance, conformance, spec-gaps, reference-schemas, beckn-demo, crest, railway-template. Plus `docs/superpowers/` plans and specs, which are internal planning and not embedded.
- Tests: `docslinks_test.go`, `docsnav_test.go`, `docssection_test.go`, `docsroles_test.go`, `docsdom_test.go`.

## CLI commands (`dedid` subcommands)

- Dispatch is in `cmd/dedid/main.go`. The image entrypoint is `dedid`, with default command `serve`.
- `serve`: runs the node. It wires the store, checkpointer, witness, peers monitor, crawler, anchorer, webhook delivery, cluster and child supervisor according to env vars.
- `keygen -out dedid.key -name dedi.local`: writes the node identity key and prints the verifier key.
- `pubkey -key …`: prints the verifier key for a key file or `DEDI_KEY`. It cannot read a DB-stored key (`cmd/dedid/pubkey_test.go`).
- `pubkeygen -kid -namespace -out publisher.key`: mints a publisher key, refuses to overwrite, and prints the `DEDI_PUBLISHER_KEYS=` entry.
- `sign -key -kid -path -method -body -create | -if-match <tag> [-curl]`: prints the three signature headers plus the precondition (`cmd/dedid/publisher_cli_test.go`).
- `seed -file -by`: appends a seed file directly to the DB.
- design.md had planned a separate `dedi` CLI with publish/get --verify/watch/keys rotate/witness. It was not built.

## Configuration (notable env vars)

- Full table: `docs/configuration.md` ([GH:docs/configuration.md](https://github.com/theflywheel/DeDi-node/blob/main/docs/configuration.md)).
- Core:
  - `DEDI_DB_URL`, or `DATABASE_URL` as fallback
  - `DEDI_KEY` / `DEDI_KEY_FILE`; if neither is set, the key is self-generated and stored in the DB
  - `DEDI_ORIGIN` (default `dev.dedi.local/log`)
  - `DEDI_LISTEN` (`:8080`) or `PORT`
  - `DEDI_CHECKPOINT_INTERVAL` (30s)
  - `DEDI_TTL` (300)
  - `DEDI_PUBLIC_URL`
  - `DEDI_NODE_NAME`
  - `DEDI_VERIFIER_KEY`
- Write plane: `DEDI_PUBLISHER_KEYS`, `DEDI_WILDCARD_NAMESPACES`, `DEDI_ADMIN_USER`, `DEDI_ADMIN_PASSWORD`.
- Witness and network: `DEDI_WITNESS_TARGET_URL`/`_KEY`/`_ORIGIN`, `DEDI_WITNESS_INTERVAL` (60s), `DEDI_WITNESS_RECORD_INTERVAL` (1h), `DEDI_PEERS`, `DEDI_PEER_INTERVAL` (30s), `DEDI_EXTERNAL_STATUS_URL`, `DEDI_DEMO_URL`.
- Raft: `DEDI_CLUSTER_ID`, `DEDI_CLUSTER_PEERS` (`id=raft-host:port=https://public-url`), `DEDI_CLUSTER_BIND`, `DEDI_CLUSTER_DATA_DIR` (`/data/raft`), `DEDI_CLUSTER_BOOTSTRAP`.
- Delegation: `DEDI_CHILD_WITNESS_INTERVAL`; on the child: `DEDI_PARENT_URL`, `DEDI_PARENT_KEY`, `DEDI_ENROL_NAMESPACE`, `DEDI_ENROL_TOKEN`.
- Crawl, push and anchor: `DEDI_CRAWL_DOMAINS`, `DEDI_CRAWL_INTERVAL`, `DEDI_ALLOW_PRIVATE_WEBHOOK_TARGETS` (crawler), `DEDI_WEBHOOK_ALLOW_PRIVATE` (webhooks), `DEDI_ANCHOR_*`.
- Tests: `TEST_DATABASE_URL`, `DEDI_TEST_SKIP_WITHOUT_DB`. DB tests fail rather than skip without a DB unless the run is `-short` (spec-gaps G2).
- Five roles are configurations of one binary (docs/overview.md, docs/deployment-modes.md): standalone, mirror, witness, replica, child.
- Three trust "modes": 1 unwitnessed, 2 witnessed, 3 anchored. Replication is an orthogonal availability axis.

## Deployment

- **Docker image**: `flywheelai/dedi-node` on Docker Hub. Tags are `latest`, `main`, `sha-<commit>` and semver.
  - Multi-arch linux/amd64 + linux/arm64.
  - Built by `.github/workflows/` "publish image" on pushes to main, `v*` tags and manual dispatch.
  - Docker Hub was chosen over GHCR because GHCR packages default to private.
- **Dockerfile**: two-stage. The build stage is `golang:1.25-alpine` with `--platform=$BUILDPLATFORM`, cross-compiling with `CGO_ENABLED=0`. The runtime stage is `alpine:3.20`.
  - A workflow comment records that the CI publish step took 731s when the Go compile ran under QEMU for arm64. After switching to cross-compiling, a cold two-platform build went from 166s to 78s locally.
  - Exposes 8080, `ENTRYPOINT ["dedid"]`, `CMD ["serve"]`.
- **Compose files**:
  - `docker-compose.yml`: Postgres on host port 5433 plus dedid, with a key from `./keys`.
  - `docker-compose.witness.yml`: mode 2 overlay. A second node with its own Postgres on :8081 witnesses the primary.
  - `docker-compose.anchor.yml`: mode 3 overlay with a CORD dev node.
  - `docker-compose.cluster.yml`: a 3-replica Raft cluster.
- **Makefile**: `up`, `down`, `test` (`go test -p 1 ./...`), `build` (`bin/dedid`), `contract-test`, `keygen`.
- **Railway**:
  - `railway.json`: Dockerfile builder, healthcheck `/healthz`, restart ON_FAILURE up to 10 times.
  - One-click template: https://railway.com/deploy/mfW-Zh. It deploys Postgres with a volume plus the image on a public domain. All values are derived at deploy time. The node starts read-only and mints its own key.
  - The template is generated from a real Railway project by `scripts/railway_template.py --build` / `--generate <project-id>` (docs/railway-template.md).
  - `scripts/deploy_railway.py --name …`: provisions Postgres, the node and a domain, then waits until the node is serving. Node C was stood up with it.
- **Monitoring**: `deploy/monitoring/prometheus/` (`prometheus.yml`, alert `rules.yml`) and `deploy/monitoring/grafana/` (dashboard, datasource, Dockerfiles).
- **Live nodes** (README):
  - Node A: https://dedi.beckn.try-dough.com/ (also https://dedid-production-c2cd.up.railway.app/). It carries `beckn-testnet` and serves `/docs`.
  - Node B: https://dedi-b-production-cd9f.up.railway.app/
  - Node C: https://dedi-c-production-c17f.up.railway.app/
  - Each has its own key, Postgres and log. They form a ring, not replicas.
  - CREST's node: https://crest-dedi-production.up.railway.app, witnessed by and witnessing `dedi-global-production.up.railway.app` (docs/crest.md). Live check 2026-11-28: CREST's node reports a consistent verdict on dedi-global.

## Testing

- **Integration tests** run against real Postgres; there are no DB fakes (CI comment).
  - `go test -p 1 ./...` runs serially because the packages share one DB and truncate it.
  - Helper: `internal/testdb/`.
- **Test function count**: 497 `func Test…` across tracked Go files, excluding submodules. Per package:

  | Package | Test functions |
  |---|---|
  | `internal/api` | 277 |
  | `internal/store` | 51 |
  | `internal/provision` | 18 |
  | `internal/witness` | 17 |
  | `internal/crawl` | 17 |
  | `cmd/dedid` | 16 |
  | `internal/cluster` | 13 |
  | `internal/dedifile` | 13 |
  | `internal/delegation` | 13 |
  | `internal/publisher` | 10 |
  | `deploy/beckn/flywheel-bpp` | 10 |
  | `internal/webhook` | 8 |
  | `internal/network` | 7 |
  | `internal/anchor` | 6 |
  | `conformance` | 5 |
  | `internal/refschemas` | 5 |
  | `internal/domainproof` | 4 |
  | `internal/merkle` | 4 |
  | `internal/checkpoint` | 2 |
  | `test/onix-contract` | 1 (6 subtests) |

- **Contract test against beckn-onix `dediregistry` v1.8.0** (`test/onix-contract/contract_test.go`, its own `go.mod` requiring `github.com/beckn-one/beckn-onix v1.8.0`, seed `testdata/beckn-seed.json`):
  - Run with `make contract-test`. It boots a real `dedid` binary, seeds it with `dedid seed`, and drives the real ONIX registry client over HTTP.
  - `TestONIXContract` has 6 subtests: `Lookup_by_subscriber_and_key`, `Lookup_allowedNetworkIDs_match`, `Lookup_allowedNetworkIDs_mismatch_rejected`, `Lookup_unknown_participant_errors`, `LookupNode_by_three_part_id`, `LookupRegistry_metadata`.
  - It imports the plugin package directly, which bypasses ONIX's locked-URL constant.
  - Run by hand only; it is not in CI (docs/beckn-demo.md).
- **Conformance, 22/22** with the published suite v0.0.1 against `https://dedi.beckn.try-dough.com`. Measured 2026-10-03 on image `flywheelai/dedi-node:sha-69bffe0` (docs/conformance.md). Case names from `third_party/dedi-conformance/suite/cases_*.go`:
  - core (8): every spec path resolves; message/data envelope; record lookup returns the fields a client resolves on; documented enum values accepted; absent namespace is 404, not an empty success; error carries a machine-readable code; a version_id the contract permits is not a bad request; lookup is safe to repeat.
  - versioning (5): record reports its version history; as_on returns the version live at that instant; revoked record still resolvable and says it's revoked; history append-only under repeated reads; as_on before the record existed is not a silent current-value answer.
  - publication (7): manifest at the normative well-known path; manifest carries every field its schema requires; manifest declares JCS canonicalization; proof.verification_method names a key the manifest lists; manifest signature verifies against its own declared key; manifest is fresh (now ≤ next_update); a tampered manifest does not verify.
  - beckn (2): subscriber record carries the reference schema's required fields; subscriber type is one the reference schema permits.
- **Conformance suite repo**: https://github.com/theflywheel/dedi-conformance. Description: "Conformance suite for the LFDT Decentralized Directory Protocol — point it at any DeDi implementation". Facts from `gh api` on 2026-11-28:
  - Created 2026-08-16, Go, tag `v0.0.1`, 9 commits on the default branch.
  - The local submodule checkout is at `e65fcf8`.
  - Layout: `cmd/dedi-conformance`, `suite/`, `manifest/`, `report/`, `openapi/`, `mock/`, vendored `spec/`.
  - Run: `docker run flywheelai/dedi-conformance:v0.0.1 --manifest …`. GET-only and credential-free. Output is JUnit or JSON.
  - Profiles are claimed in a manifest JSON.
- **In-repo `conformance/` module** (a separate Go module, so the released image excludes it):
  - Parses the vendored `openapi.yaml` and runs the handler in-process.
  - `TestAllSpecPathsAreClassified` fails if the pinned spec grows an unclassified path.
  - `TestAgainstTheStandardSuite` runs the published suite in-process, claiming core, versioning and beckn.
  - Result: 5 tests and 21 subtests pass (docs/conformance.md). Files: `conformance/conformance_test.go`, `standard_test.go`, `harness_test.go`, `spec.go`.
- **Browser verifier vectors**: `scripts/verify_vectors.mjs` via `internal/api/verifyjs_test.go` (see Proofs).
- **CI** (`.github/workflows/`, workflow `ci` on pushes to main and on PRs):
  - Postgres 16 service container.
  - Checkout with recursive submodules.
  - Go 1.25.
  - `gofmt` check excluding submodules.
  - `go vet ./...`.
  - `go test -p 1 ./...`.
  - Conformance module tests.
  - A separate `build-image` job builds the Dockerfile without submodules, to catch path-replaced dependencies.
- Live Beckn check: `deploy/beckn/flywheel-bpp/live_check_test.go` (`LIVE=1`) checks the upstream contract for 4 domains.

## Integrations

- **Beckn registry demo** (docs/beckn-demo.md, `deploy/beckn/README.md`):
  - Node A serves namespace `beckn-testnet`, registry `subscribers.beckn.one`, with `DEDI_WILDCARD_NAMESPACES=beckn-testnet`.
  - Two ONIX adapters, `onix-bap` and `onix-bpp`, resolve each other's signing keys via `GET /dedi/lookup/{subscriber_id}/subscribers.beckn.one/{key_id}`. `fabric.nfh.global` is out of the loop.
  - Other services:
    - `sandbox-bap`: a minimal BAP with `/trigger` and `/inbox` (`deploy/beckn/sandbox-bap/`).
    - `flywheel-bpp`: fronts the Flywheel demo providers for schemes, weather, mandi prices and news, and returns their `on_discover` whole (`deploy/beckn/flywheel-bpp/`).
    - Redis.
  - The adapters come from a beckn-onix fork with 3 patches:
    - an `ONIX_OVERRIDE_<PLUGIN>_<KEY>` env override for locked constants (e.g. `ONIX_OVERRIDE_DEDIREGISTRY_URL`);
    - a Redis logical DB index;
    - a Railway image with config baked in.
  - Why the fork is needed: stock ONIX locks `dediregistry.url` to `https://fabric.nfh.global/registry/dedi` via a signed embedded constant, so a self-hosted registry is not a drop-in for an unmodified adapter (design.md Addendum C).
  - Records use `ttl: 20`. Measured revocation-to-rejection: 15s.
  - Not shown by the demo: discovery routing (ONIX uses `bpp_uri`), push consumption, and interop with `fabric.nfh.global` networks.
  - Origin story (docs/why.md): operating the OpenAgriNet / Amul production Beckn network and its cross-network flow with Bharat Vistaar.
- **CREST** (docs/crest.md):
  - Runs its own node at `crest-dedi-production.up.railway.app`, namespace `crest`.
  - Registries: `work-definitions`, `organisations`, `terms`, `authorizations`, `skills`, `instances`.
  - Writes go through the signed write plane with CREST's own publisher key.
  - The verifier links use `…/dedi/lookup/crest/<registry>/<record>?version_id=<id>&proof=inclusion`.
  - CREST PR #242 ("feat(verification): consume DeDi consistency proofs and witness cosignatures (#241)") is still **open and unmerged** as of 2026-11-28 (`gh api`). It adds checkpoint authentication, consistency pinning (persisted) and witness verdict reading to CREST's `pkg/dedi`.
- **GRAMStack**: not referenced anywhere in the DeDi-node repo. From the GRAMStack repo (`github.com/theflywheel/GRAMStack`, `services/gateway/internal/evidence/dedi/README.md`):
  - The client targets DeDi-node revision `dbdb9f6`.
  - It publishes only an opaque event-derived record name, a schema version and a protected evidence digest per access event, via namespace-scoped Ed25519 signed create-only writes.
  - On retry, a `412` is reconciled.
  - It verifies the exact payload, publisher attribution, immutable first version, checkpoint signature and origin, and the inclusion proof using Go's `sumdb/note` and `tlog`.
  - Cross-checkpoint consistency and witness verification are **not** implemented on the GRAMStack side, per that README.
  - Deployment wrapper: `infra/railway/dedi/main.go` runs the pinned node behind a private TLS listener.
  - Integration test: `scripts/test-dedi.sh`.

## Numbers

- Commits on `main`: **193**. 41 commit subjects reference a PR number `(#N)`, and there are 21 merge commits.
- Date range: first commit **2026-07-15** ("chore: scaffold repo (module, compose postgres, design doc, M1 plan)"), last commit **2026-10-03** (`dbdb9f6`).
- Author split: 128 commits from Yash Mittal's git identity, with the remainder from two other identities, one of which is an automated agent account. design.md and why.md carry a co-author byline; see the files.
- Go LOC (tracked files, excluding submodules): **36,695 total**, of which **16,001 non-test** and **~20,694 test**.
  - Largest non-test packages: `internal/api` 5,633; `internal/store` 2,052; `cmd/dedid` 1,248; `internal/crawl` 930; `internal/dedifile` 915; `internal/cluster` 744; `internal/provision` 721; `internal/witness` 562.
- Embedded web UI: 5,315 lines (HTML/JS/CSS) in `internal/api/static/`.
- Test functions: **497**.
- Go 1.25 (`go.mod`: `go 1.25.0`). Module path: `github.com/theflywheel/DeDi-node`.
- Direct dependencies (`go.mod`): `centrifuge/go-substrate-rpc-client/v4`, `gowebpki/jcs`, `hashicorp/raft`, `hashicorp/raft-boltdb/v2`, `jackc/pgx/v5`, `santhosh-tekuri/jsonschema/v5`, `yuin/goldmark`, `golang.org/x/crypto`, `golang.org/x/mod`, `golang.org/x/net`.
- Docs: 25 top-level markdown files.
- Measured figures quoted in docs:
  - 15s revocation window at `ttl: 20`.
  - Push latency 32–50 ms.
  - 99.8% of the public log was witness verdicts before rate-limiting.
  - 22/22 conformance.
- Live tree sizes on 2026-11-28: A 23,398; B 23,357; C 23,358; CREST 25,375.

## Unverified / open items for the rewrite

- CORD Weave testnet fee (~0.005 WAY) and end-to-end anchor runs: only from design.md Addendum D, not re-run.
- How the `*js_test.go` UI tests execute JS (`node` vs DOM parsing): not inspected.
- Whether the single-global-log question (design.md open question 5) is considered settled.
- CREST PR #242: open, so the CREST consistency and witness checks aren't on CREST main.
- The conformance submodule pin (`e65fcf8`) vs the 9 commits on the public repo: not diffed.
