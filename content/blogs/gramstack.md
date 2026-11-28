---
title: "GRAMStack: consent-first access to India's DPI registries"
description: TODO one line
draft: true
---

<!-- Announcement + design post. Repo: https://github.com/theflywheel/GRAMStack · Docs: https://docs.gramstack.try-dough.com/ -->

## The problem
- Apps that need registry data either scrape, store too much, or skip consent.

## How GRAMStack works
- Federated sign-in → registry-specific subject verification → human consent → scoped, read-only retrieval grant → verifiable access evidence.
- One diagram of the gateway and the Consent Manager.

## Building on it
- The Go / Python / JS SDKs: a 10-line example.
- SakhiCredit as the reference consumer app.

## Why read-only and evidence-first
- What this rules out on purpose.

## Try it
