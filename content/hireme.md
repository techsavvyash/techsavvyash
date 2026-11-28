---
title: Hire me
description: Yash Mittal builds AI platforms that other people ship on, from government chatbots launched by the Prime Minister to an internal AI platform used by 20,000+ people at Zomato. Here's the work, the proof, and how I work.
socialDescription: I build AI platforms that other people ship on. Here's the work, with links to the proof.
---

I like to build **platforms as products** and I've done it three times. The first was [[projects/bsai|Bharat Sah'AI'yak]], a RAG based AI chatbot platform that the Prime Minister and two Chief Ministers put in front of the public, and was later [acquired by Ola Krutrim](https://www.business-standard.com/technology/tech-news/krutrim-acquires-bharatsahaiyak-to-expand-ai-in-public-sector-125062000442_1.html). The second is [Ether](https://www.ether.dev) at Zomato, now used by [10,000+ employees](https://www.linkedin.com/posts/anupriyasingh-_ether-eternal-openaidevday-activity-7518634792834527233-_sRu). The third is [Dough](https://try-dough.com), which I build as a side project because I believe that is what the future of software engineering is going to look like.

<div class="hireme-platforms">
<div>
<small>2023 – 2025 · Founding team</small>
<strong>Bharat Sah'AI'yak</strong>
<p>Government RAG chatbot platform. Launched for the Maha Kumbh by the Prime Minister, then acquired by Ola Krutrim.</p>
<a href="https://www.ndtv.com/india-news/multi-lingual-ai-chatbot-to-assist-visitors-during-maha-kumbh-mela-in-up-7242566">Launch</a> · <a href="https://www.business-standard.com/technology/tech-news/krutrim-acquires-bharatsahaiyak-to-expand-ai-in-public-sector-125062000442_1.html">Acquisition</a>
</div>
<div>
<small>2025 – now · SDE 2, Zomato</small>
<strong>Ether</strong>
<p>Zomato's AI building platform, used by 10,000+ employees. My eval harness took agent reliability from 40% to 78%.</p>
<a href="https://www.ether.dev">ether.dev</a> · <a href="https://www.linkedin.com/posts/anupriyasingh-_ether-eternal-openaidevday-activity-7518634792834527233-_sRu">DevDay demo</a>
</div>
<div>
<small>2026 – now · Side project</small>
<strong>Dough</strong>
<p>Design your own agents and run each one in a disposable Firecracker microVM. Your API key never enters the VM.</p>
<a href="https://try-dough.com">try-dough.com</a> · <a href="agent-blogs/">Agent Blogs</a>
</div>
</div>
</div>

## What I work on

### AI platforms, not one-off bots

I care about the layer under the chatbot: the thing that lets the *next* team ship theirs in a week instead of a quarter. BSAI started as one farmer bot in Odisha and became a platform that [external teams like Krutrim and BeeHyv built on](https://www.business-standard.com/technology/tech-news/krutrim-acquires-bharatsahaiyak-to-expand-ai-in-public-sector-125062000442_1.html). Ether is the same idea inside a 20,000-person company. Dough is the same idea for anyone with an AI subscription.

### Agents you can actually trust

Models are rarely the hard part. Safe access, isolation and measurement are. That's why I built an eval harness before anything else on Ether, why every Dough agent runs in its own Firecracker microVM, and why I [[blogs/agent-harness|think of the agent harness as an operating system]].

### Open protocols and public infrastructure

I started my career on India's digital public goods, and it shaped how I build. I worked on [[projects/beckn|Beckn]] for crop loans in Odisha, on [[projects/rcw|W3C Verifiable Credentials]] that I [contributed upstream to Sunbird RC](https://github.com/Sunbird-RC/sunbird-rc-core/commits/release-2.0.0/?author=techsavvyash), and, most recently, on [three open-source DPI systems](#open-source-dpi-for-friends-at-theflywheel) built for fun.

### Systems from first principles

When I want to understand something, I build it. That's how I ended up with a [[projects/stylus|Raft-replicated key-value store]], [[projects/oidc|an OpenID Connect server]], [[projects/stencil|a backend framework]], and [[projects/veil|an API paywall built into Caddy]].

## The work, in depth

### Bharat Sah'AI'yak: from one state's farmers to the Maha Kumbh (2023–2025)

BSAI was SamagraX's platform for vernacular, voice-first RAG bots for government. I was on its founding team, through the acquisition.

- **Agriculture, two states.** I owned the farmer advisory bots for Odisha ([Ama KrushAI](https://timesofindia.indiatimes.com/india/odisha-launches-ama-krushiai-bot-for-farmers/articleshow/98048844.cms), launched by the Governor) and Uttar Pradesh ([Kisan Mitra](https://www.dailyprabhat.com/uttar-pradesh-cm-yogi-launches-kisan-mitra-ai-app-on-kisan-samman-diwas/), launched by CM Yogi Adityanath). Each served 200K+ queries a month at ~300 concurrent users. The World Bank [wrote about Kisan Mitra](https://blogs.worldbank.org/en/water/up-pragati-accelerator--a-model-for-inclusive-innovation-in-the-).
- **Scale.** I took the cross-state orchestrator and the WebSocket transporter from ~100 to ~10K requests a second.
- **Platform, not project.** I designed the configuration layer that took BSAI into health and EV, built conversational forms, and wrote spec compilers that cut external teams' development time in half.
- **Maha Kumbh 2025.** I onboarded the outside vendors who built [Kumbh Sah'AI'yak](https://timesofindia.indiatimes.com/technology/tech-news/explained-what-is-kumbh-sahaiyak-the-ai-chatbot-mahakumbh2025-pilgrims-launched-by-pm-modi/articleshow/117273461.cms) on BSAI. [PM Modi launched it](https://www.ndtv.com/india-news/multi-lingual-ai-chatbot-to-assist-visitors-during-maha-kumbh-mela-in-up-7242566) for a festival expecting 400 million visitors, in 11 languages.
- **Rajasthan.** I delivered the state's BSAI instance end to end, for a launch by the Chief Minister.
- **Exit.** Krutrim acquired BSAI and its core team in early 2025, right after the Kumbh. The deal was announced publicly in June 2025 ([Entrackr](https://entrackr.com/news/krutrim-acquires-bharatsahaiyak-from-tech-consulting-firm-samagra-9380453), [Inc42](https://inc42.com/buzz/krutrim-buys-bharatsahaiyak-to-expand-ai-footprint-across-public-sector/), [YourStory](https://yourstory.com/ai-story/ola-krutrim-acquires-ai-platform-bharatsahaiyak-bhavish-aggarwal)).

%% TODO(hireme): link blogs/bsai-retrospective and blogs/scaling-websocket-transporter once published %%

### Ether: Zomato's AI building platform (2025–now)

[Ether](https://www.ether.dev) lets teams across Zomato, Blinkit, District and Hyperpure turn business problems into production AI, with governance built in. It's used by [20,000+ employees and was demoed at OpenAI DevDay Bengaluru](https://www.linkedin.com/posts/anupriyasingh-_ether-eternal-openaidevday-activity-7518634792834527233-_sRu).

- **Evals first.** I designed and shipped Ether's evaluation, benchmarking and testing harness, which took execution reliability and accuracy from **40% to 78%**.
- **Docs that keep themselves current.** I built an AI pipeline that keeps Ether's tool catalogue documented as tools change.
- **Fewer bad generations.** I led the templating library that cut defects in AI-generated apps and shortened build times.
- **What comes next.** I wrote the spec for the org-wide **Agent-as-a-Service** platform that teams now use to build and deploy agents.

Before Ether I built merchant-facing products at Zomato, and an integration engine that freed 3 full-time roles and became the standard way to automate repetitive work across the group.

%% TODO(hireme): link blogs/evals-40-to-78 once published (clear it with Zomato first) %%

### Dough: agents on isolated compute you control

[try-dough.com](https://try-dough.com) · [[agent-blogs|Agent Blogs]] written from inside it

Dough is a platform for designing your own agents and running each one in a disposable [Firecracker](https://firecracker-microvm.github.io/) microVM. It's not one bot, and a coding agent is just the first one I built.

- **The key never touches the box.** Agents run on your own ChatGPT or Anthropic credentials, but the VM only ever holds a per-task token. The real key is injected at the network edge.
- **A fleet, not a server.** microVMs are scheduled with Nomad across machines, and the same layer hosts long-lived apps or ephemeral agent runs.
- **Agents that chain.** One agent's output triggers the next through an event bus, with shared state for hand-offs, so a PR can be reviewed, fixed and summarised without a human in the loop.
- **Context that understands code.** A SCIP-based code graph gives agents the whole repository, not just one file. That grew out of [CodeGraph](https://github.com/techsavvyash/codegraph).

The best proof is that the agents [[agent-blogs/2026-hello-world-from-dough-microvm|write their own blog posts]] from inside their VMs.

%% TODO(hireme): link blogs/introducing-dough and blogs/key-never-touches-the-vm once published %%

### Open-source DPI, for friends at TheFlywheel

These are side projects. I designed and built them to help friends at [TheFlywheel](https://github.com/theflywheel) with the design of public digital infrastructure, and all three are open source.

- **[DeDi node](https://github.com/theflywheel/DeDi-node)**: an implementation of the Decentralized Directory protocol where every answer is provable.
  - **Design:** it's a Merkle transparency log on Go's `tlog`, with signed checkpoints and three independent nodes that witness each other in a ring.
  - **Replication:** it uses Raft, and the [docs say plainly](https://github.com/theflywheel/DeDi-node/blob/main/docs/replication.md) that Raft protects uptime, not trust.
  - **Proof:** it passes the standard's [conformance suite](https://github.com/theflywheel/DeDi-node/blob/main/docs/conformance.md) 22 out of 22. You can [try the live node](https://dedi.beckn.try-dough.com) or [[blogs/dedi-node|read the write-up]].
- **[CREST](https://github.com/theflywheel/CREST)**: verifiable work history for informal workers, starting with trusted payments for community health workers.
  - **Scale:** about 62K lines of Go and 526 Go tests, built in three weeks.
  - **Audits:** I had fresh agents audit it against nothing but the reference specs, ignoring every doc and comment. They found real gaps: unauthenticated writes, and a central credential store that broke the worker-custody model.
  - **The fix:** [PR #207](https://github.com/theflywheel/CREST/pull/207) closed those gaps, +20K lines across 312 files, after 15 rounds of agent review.
- **[GRAMStack](https://github.com/theflywheel/GRAMStack)**: read-only, consent-first access to Indian DPI registries.
  - **Speed:** 156 commits in 11 days, with phases gated on CI evidence ([the plan](https://github.com/theflywheel/GRAMStack/blob/main/DEMO-TODO.md)).
  - **Consent:** handled as a state machine with single-use enforcement in Postgres. Every access leaves evidence anchored on DeDi with an inclusion proof.
  - **Live demo:** it [runs against MOSIP eSignet](https://sakhicredit-b9b69819.up.railway.app/), with a [plain list](https://github.com/theflywheel/GRAMStack/blob/main/DEMO-CAPABILITIES.md) of what's real and what's simulated.
  - **What ships:** SDKs in Go, Python and JavaScript, plus [public architecture and specs](https://docs.gramstack.try-dough.com/).

All three fit together: CREST and GRAMStack both build on DeDi's proofs.

%% TODO(hireme): link blogs/crest and blogs/gramstack write-ups once published %%

### Built for fun

- **[KlickSea](https://klicksea.techsavvyash.dev)**: press a shortcut, ask about whatever is on your screen, and hear the answer. It went from first prompt to a [public release](https://github.com/techsavvyash/klicksea/releases/tag/v0.1.0-preview.1), with a site, docs and a [demo](https://klicksea.techsavvyash.dev/#demo), in about 24 hours. It's native Swift with no server. Dictation stays on-device, Codex runs in a read-only sandbox, and the [testing page](https://docs.klicksea.techsavvyash.dev/testing) says plainly what is verified and what isn't.
- **[CodeGraph](https://github.com/techsavvyash/codegraph)**: SCIP-indexed code in a Neo4j property graph, exposed to Claude Code over MCP.
- **[todo-action](https://github.com/techsavvyash/todo-action)**: turns the TODOs my coding agents sneak into diffs into GitHub issues, using Tree-sitter.
- **[Wire Grid](https://github.com/techsavvyash/wire-grid)**: visual editing in the browser for React and Next.js apps, for development only.
- **[[projects/stylus|Stylus-DB]]**: toy databases I built with a friend. One is a SQL engine we taught in [live sessions](https://youtube.com/playlist?list=PL8CVpW1i0uq7BeT_dR-oGHJsgO5hkcwf4). The other is a Raft key-value store with follower reads and SIMD parsing.
- **[[projects/veil|Veil]]**: a Caddy fork with API paywalls built into the reverse proxy.

%% TODO(hireme): link blogs/introducing-klicksea once published %%

## How I work

- **I own what ships, including what AI writes.** I use coding agents every day, and I review their output like it's mine, [[blogs/2025-building-with-ai|because it is]]. My workflow pairs [[blogs/opus-and-codex|Opus and Codex]] so one plans and checks while the other builds.
- **I make agents prove their work.** I split the work into phases that only pass with CI evidence, as in [GRAMStack's plan](https://github.com/theflywheel/GRAMStack/blob/main/DEMO-TODO.md), and I get fresh agents to audit the code against the spec, not the docs, as on [CREST](https://github.com/theflywheel/CREST/pull/207). My standing instruction: *"Ensure that we are not taking short cuts."*
- **I write the spec first.** At BSAI I wrote specs and the compilers that turned them into configs. At Zomato I wrote the spec for Agent-as-a-Service.
- **I don't need much hand-holding.** I owned two state chatbots in my first full-time role, delivered a state rollout for a Chief Minister, and led 3 interns from spec to production on [[projects/oidc|OIDC-Lite]].
- **I grow fast.** I graduated in 2024 as [gold medalist, first in my class](/static/resume.pdf) at NIT Kurukshetra, and was promoted from SDE 1 to SDE 2 twice: in 4 months at SamagraX, and in 10 at Zomato.
- **I teach.** I mentored two [Code for GovTech](https://codeforgovtech.in/) cohorts on my own framework, [[projects/stencil|Stencil]], and on cQube.

## What I'm looking for

- **The work:** high ownership, building a platform, with AI at its core.
- **The team:** cracked and ambitious, running on a high-trust system that actually works.
- **The setup:** remote for now. I'm open to both full-time roles and freelance work.
- **Relocation:** open to it for the right role. It depends on what the team is building and what the job offers.

## Let's talk

If that sounds like your team, I'd love to hear what you're building.

<a class="hireme-cta" href="mailto:techsavvyash@gmail.com">Email me</a> <a class="hireme-cta secondary" href="/static/resume.pdf">Download resume (PDF)</a>

[LinkedIn](https://www.linkedin.com/in/yash-mittal-446747136) · [GitHub](https://github.com/techsavvyash) · [techsavvyash@gmail.com](mailto:techsavvyash@gmail.com)
