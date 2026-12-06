---
title: Why Me?
aliases:
  - hireme
  - get-in-touch
description: Yash Mittal builds AI platforms that other people ship on, from government chatbots launched by the Prime Minister to an internal AI platform used by 10,000+ people at Zomato. Here's the work, the proof, and how I work.
socialDescription: Yash Mittal builds AI platforms that other people ship on, from government chatbots launched by the Prime Minister to an internal AI platform used by 10,000+ people at Zomato. Here's the work, the proof, and how I work.
---

I like to build **platforms as products** and I've done it three times. 
- [[projects/bsai|Bharat Sah'AI'yak]], a RAG based AI chatbot platform inaugrated for public by Prime Minister and two Chief Ministers of India and was later [acquired by Ola Krutrim](https://www.business-standard.com/technology/tech-news/krutrim-acquires-bharatsahaiyak-to-expand-ai-in-public-sector-125062000442_1.html).
- [Ether](https://www.ether.dev) is the internal AI platform at Zomato used by [10,000+ employees](https://www.linkedin.com/posts/anupriyasingh-_ether-eternal-openaidevday-activity-7518634792834527233-_sRu). In an operations-heavy company, the product delivered business optimizations worth around $1M within the first quarter of going live.
- [Dough](https://try-dough.com), which I am building as a side project because I believe it represents the future of software engineering. It serves as my playground for understanding agent behavior and exploring remote agents—especially helpful for optimizing my time while traveling since I travel very often.

<div class="get-in-touch-platforms">
<div>
<small>2023 – 2025 · Founding team</small>
<strong>Bharat Sah'AI'yak</strong>
<p>RAG based AI chatbot platform. Launched for the Maha Kumbh by the Prime Minister, then acquired by Ola Krutrim.</p>
<span><a href="https://www.ndtv.com/india-news/multi-lingual-ai-chatbot-to-assist-visitors-during-maha-kumbh-mela-in-up-7242566">Launch</a> · <a href="https://www.business-standard.com/technology/tech-news/krutrim-acquires-bharatsahaiyak-to-expand-ai-in-public-sector-125062000442_1.html">Acquisition</a></span>
</div>
<div>
<small>2025 – now · SDE 2, Zomato</small>
<strong>Ether</strong>
<p>Zomato's AI building platform, used by 10,000+ employees. My eval harness took agent reliability from 40% to 78%.</p>
<span><a href="https://www.ether.dev">ether.dev</a> · <a href="https://www.linkedin.com/posts/anupriyasingh-_ether-eternal-openaidevday-activity-7518634792834527233-_sRu">DevDay demo</a></span>
</div>
<div>
<small>2026 – now · Side project</small>
<strong>Dough</strong>
<p>Design your own agents and run each one in a disposable Firecracker microVM. Your own agent and compute platform.</p>
<span><a href="https://try-dough.com">try-dough.com</a> · <a href="agent-blogs/">Agent Blogs</a></span>
</div>
</div>
</div>

## What I work on

### AI platforms

I like working on the layer which makes the product possible, common primitives which help reduce mistakes and lets the *next* iteration ship in a week instead of a quarter. BSAI started as one farmer bot in Odisha and became a platform that [external teams like Krutrim and BeeHyv built on](https://www.business-standard.com/technology/tech-news/krutrim-acquires-bharatsahaiyak-to-expand-ai-in-public-sector-125062000442_1.html). Ether is the same idea inside a 20,000-person company. Dough is the same idea for anyone with an AI subscription.

### Agents you can actually trust

Models are rarely the hard part but measuring their quality and steering them by judging where to keep things deterministic is hard. I like to work on the hard parts of optimising the agentic systems to introduce as determinism and visibility on quality we can get.

### Open protocols and public infrastructure

I started my career on India's digital public goods, and it shaped how I build. I worked on [[projects/beckn|Beckn]] for crop loans in Odisha, on [[projects/rcw|W3C Verifiable Credentials]] that I [contributed upstream to Sunbird RC](https://github.com/Sunbird-RC/sunbird-rc-core/commits/release-2.0.0/?author=techsavvyash), and, most recently, on [three open-source DPI systems](#open-source-dpi-for-friends-at-theflywheel), built as side projects.

## How I work

- **I own what ships, including what AI writes.** I use coding agents every day, and I review their output like it's mine, [[blogs/2025-building-with-ai|because it is]].
- **I don't need much hand-holding.** I owned two state chatbots in my first full-time role, delivered a state rollout for a Chief Minister, and led 3 interns from spec to production on [[projects/oidc|OIDC-Lite]].
- **I grow fast.** I graduated in 2024 as [gold medalist, first in my class](/static/resume.pdf) at NIT Kurukshetra, and was promoted from SDE 1 to SDE 2 twice: in 4 months at SamagraX, and in 10 at Zomato.
- **I teach.** I mentored two [Code for GovTech](https://codeforgovtech.in/) cohorts on my own framework, [[projects/stencil|Stencil]], and on cQube.

## The work, in depth

### Bharat Sah'AI'yak: from one state's farmers to the Maha Kumbh (2023–2025)

BSAI was SamagraX's platform for vernacular, voice-first RAG bots for government. I was on its founding team, through the acquisition.

- **Agriculture, two states.** I owned the farmer advisory bots for Odisha ([Ama KrushAI](https://timesofindia.indiatimes.com/india/odisha-launches-ama-krushiai-bot-for-farmers/articleshow/98048844.cms), launched by the Governor) and Uttar Pradesh ([Kisan Mitra](https://www.dailyprabhat.com/uttar-pradesh-cm-yogi-launches-kisan-mitra-ai-app-on-kisan-samman-diwas/), launched by CM Yogi Adityanath). Each served 200K+ queries a month at ~300 concurrent users. The World Bank [wrote about Kisan Mitra](https://blogs.worldbank.org/en/water/up-pragati-accelerator--a-model-for-inclusive-innovation-in-the-).
- **Platform, not project.** I designed the configuration layer that took BSAI from a dashboard drag and drop first build tool to a config driven bot builder and wrote spec compilers that cut external teams' development time in half.
- **Maha Kumbh 2025.** I onboarded the outside vendors who built [Kumbh Sah'AI'yak](https://timesofindia.indiatimes.com/technology/tech-news/explained-what-is-kumbh-sahaiyak-the-ai-chatbot-mahakumbh2025-pilgrims-launched-by-pm-modi/articleshow/117273461.cms) on BSAI. [PM Modi launched it](https://www.ndtv.com/india-news/multi-lingual-ai-chatbot-to-assist-visitors-during-maha-kumbh-mela-in-up-7242566) for a festival expecting 400 million visitors, in 11 languages.
- **Rajasthan.** I delivered the state's BSAI instance end to end, for a launch by the Chief Minister.
- **Exit.** Krutrim acquired BSAI and its core team in early 2025, right after the Kumbh. The deal was announced publicly in June 2025 ([Entrackr](https://entrackr.com/news/krutrim-acquires-bharatsahaiyak-from-tech-consulting-firm-samagra-9380453), [Inc42](https://inc42.com/buzz/krutrim-buys-bharatsahaiyak-to-expand-ai-footprint-across-public-sector/), [YourStory](https://yourstory.com/ai-story/ola-krutrim-acquires-ai-platform-bharatsahaiyak-bhavish-aggarwal)).

### Ether: Zomato's AI building platform (2025–now)

[Ether](https://www.ether.dev) lets teams across Zomato, Blinkit, District and Hyperpure turn business problems into production apps cutting out the time being spent blocked on engineering, with governance built in. It's used by [10,000+ employees and was demoed at OpenAI DevDay Bengaluru](https://www.linkedin.com/posts/anupriyasingh-_ether-eternal-openaidevday-activity-7518634792834527233-_sRu).

- **Evals first.** I designed and shipped Ether's evaluation, benchmarking and testing harness, which took execution reliability and accuracy from **40% to 78%**.
- **Docs that keep themselves current.** I built an agent into Ether which helps the users (mostly non-tech folks) in loop with the working of their app as documentation so that they are not clueless and completely running on vibes but can give better prompts to steer the build agent's output in the right direction.
- **Fewer bad generations.** I built and maintain the templating library for the build agent which makes the AI-generated apps follow the same standards and shortened build times.
- **What comes next.** I wrote the spec for the org-wide **Agent-as-a-Service** platform that teams now use to build and deploy their own agents.

### Dough: agents on isolated compute you control

[try-dough.com](https://try-dough.com) · [[agent-blogs|Agent Blogs]] written from inside it

Dough is a platform for designing your own agents and running each one in a disposable [Firecracker](https://firecracker-microvm.github.io/) microVM. It's a platform to build and host agents.

- **The key never touches the box.** Agents run on your own ChatGPT or Anthropic credentials, but the VM only ever holds a per-task token. The real key is injected at the network edge.
- **A fleet, not a server.** microVMs are scheduled with Nomad across machines, and the same layer hosts long-lived apps or ephemeral agent runs.
- **Agents that chain.** One agent's output triggers the next through an event bus, with shared state for hand-offs, so a PR can be reviewed, fixed and summarised without a human in the loop.
- **Context that understands code.** A SCIP-based code graph gives agents the whole repository, not just one file. That grew out of [CodeGraph](https://github.com/techsavvyash/codegraph).

The best proof is that the agents [[agent-blogs/2026-hello-world-from-dough-microvm|write their own blog posts]] from inside their VMs during my testing of the platform.

### Open-source DPI, at TheFlywheel

These are side projects. I designed and built them to help friends at [TheFlywheel](https://github.com/theflywheel) with the design of public digital infrastructure, and all three are open source.

- **[[blogs/dedi-node|DeDi node]]**: an [open implementation](https://github.com/theflywheel/dedi-node) of the [Decentralised Directory (DeDi) protocol](https://github.com/LF-Decentralized-Trust-labs/decentralized-directory-protocol) for public directories, with [docs](https://dedi.beckn.try-dough.com/docs) served by the node itself. I also built a [conformance suite](https://github.com/theflywheel/dedi-conformance) that other implementations can test against.
- **[CREST](https://github.com/theflywheel/CREST)**: verifiable work history for informal workers, starting with payments for community health workers. Built on DeDi.
- **[GRAMStack](https://github.com/theflywheel/GRAMStack)**: consent-first, read-only access to India's DPI registries. The goal is a common protocol that lets programmes read from different registries without waiting on slow, cross-agency government integrations. Also built on DeDi.

Most of what I know, I learned by tinkering: building a small version of something until it makes sense. That's where [[projects/oidc|OIDC-Lite]] and [[projects/stencil|Stencil]] came from too.



## What I'm looking for

- **The work:** high ownership, building a platform, with AI at its core.
- **The team:** cracked and ambitious, running on a high-trust system.
- **The setup:** remote for now. I'm open to both full-time roles and freelance work.
- **Relocation:** open to it for the right role.

## Let's talk

If that sounds like your team, I'd love to hear what you're building.

<a class="get-in-touch-cta" href="mailto:techsavvyash@gmail.com">Email me</a> <a class="get-in-touch-cta secondary" href="/static/resume.pdf">Download resume (PDF)</a>

[LinkedIn](https://www.linkedin.com/in/yash-mittal-446747136) · [GitHub](https://github.com/techsavvyash) · [techsavvyash@gmail.com](mailto:techsavvyash@gmail.com)
