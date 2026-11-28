---
title: GRAMStack
description: Read-only, consent-first interoperability for India's DPI registries, with SDKs in Go, Python and JavaScript.
tags:
    - projects
    - open source
    - gov-tech
---

[GRAMStack](https://github.com/theflywheel/GRAMStack) is a read-only, consent-first layer that lets programmes read a person's data from India's public registries, with that person's approval. I built it as a side project with friends at [TheFlywheel](https://github.com/theflywheel), and it is open source.

## What it helps with

Take a credit programme for women in self-help groups. To decide on a loan it wants to know whether someone is an active SHG member and what her savings look like. That data already exists in a registry like LokOS. Getting it today usually means one of three things: a custom integration between two government agencies that takes months, the person carrying paper or screenshots, or the app scraping a portal.

GRAMStack replaces that with one protocol:

1. The app asks for exactly the fields it needs, for a stated purpose.
2. The person signs in, proves the record is theirs, and approves or rejects the request.
3. The app gets the data once, and every release leaves evidence that can be checked later.

It is deliberately narrow. It never writes to a registry and never keeps copies of registry data. It has no central citizen accounts and doesn't match identities across registries. It doesn't make decisions like loan eligibility either: the registries stay the source of truth, and GRAMStack only coordinates access to them.

## The auth design

The core idea is that logging in proves very little on its own. GRAMStack splits "can this app see this data" into separate questions, and a different part of the system answers each one.

**Who is the app?** Apps authenticate with OAuth client credentials through [Ory Hydra](https://www.ory.sh/hydra/). The gateway works out who the caller is from token introspection, never from anything in the request body. When data is actually fetched, the call has to come over mTLS with the app's registered certificate, and the grant is bound to that certificate. A leaked grant is useless to anyone else.

**Who is the person?** People sign in through an external identity provider. The demo uses [MOSIP eSignet](https://docs.esignet.io/). GRAMStack doesn't create citizen accounts or store passwords, and Aadhaar isn't its identifier. Each app sees only an opaque, app-specific subject, so two apps can't link the same person through GRAMStack.

**Is this record theirs?** Signing in doesn't make someone the owner of a record. Each registry's adapter checks that the person is who the record belongs to, using a method the registry itself approves. The gateway only ever gets back an opaque handle, never the data.

**Did they agree?** The person sees a notice with the exact fields, the purpose and how long the app may keep the data, and approves or rejects it as a whole. There is no partial approval: if an app wants less, it cancels and asks again. Approval produces a signed consent record, and the person can see their history and withdraw later.

**What can the app actually do?** The app gets a short-lived, signed grant, valid for at most five minutes and usable once. It is scoped to one registry, one resource, the exact approved fields and one purpose. Single use is enforced in Postgres: if two requests race to use the same consent, exactly one gets through. If a withdrawal and a retrieval race, whichever commits first wins.

On top of that, each registry signs its own access policy offline. The gateway only holds the registry's public key, so it can't widen what a registry has allowed.

## How registries plug in

The point of a common protocol is that an app integrates once, and each registry integrates once, instead of building a separate integration for every pair.

- **Registries plug in through adapters.** An adapter is a small service run for that registry, built with the [Go adapter SDK](https://github.com/theflywheel/GRAMStack/tree/main/sdk/go/adapter). It declares which resource and fields it serves, how it verifies a person, and how it reads a record. The gateway has no registry-specific code; it loads approved adapters from configuration and checks their published keys.
- **Apps see one API whatever the registry.** Create a request, wait for the person's consent, get a grant, retrieve. The [application SDKs](https://github.com/theflywheel/GRAMStack/tree/main/sdk) in Go, Python and JavaScript wrap that flow.
- **The contracts are versioned specs.** The API, the adapter contract, consent, grants, evidence and the request lifecycle are all published as [OpenAPI and JSON Schema](https://docs.gramstack.try-dough.com/), and a conformance package checks an adapter against them. A new registry implements the same contract as every other one.
- **Every release leaves evidence.** The adapter signs a record of what was released and under which consent and grant. The gateway anchors a hash of it on a [[blogs/dedi-node|DeDi node]] and checks the inclusion proof. The registry, the app and the person can later show what was shared, and the public log itself holds none of the data.

## Where it stands

There's a working end-to-end [demo](https://sakhicredit-b9b69819.up.railway.app/) for the credit example. It uses real Hydra, the official eSignet with mock identities, a fictional LokOS source and a real DeDi node. The [capabilities list](https://github.com/theflywheel/GRAMStack/blob/main/DEMO-CAPABILITIES.md) says plainly what is real, what is simulated and what isn't supported. GRAMStack isn't integrated with the real LokOS and has no government credentials. The full architecture is at [docs.gramstack.try-dough.com](https://docs.gramstack.try-dough.com/).
