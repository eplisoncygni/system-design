# System Design Mastery — 4-Pass Spiral Study Plan

**Live App:** https://eplisoncygni.github.io/system-design/  
**Core Sources:** *System Design Primer*, *Designing Data-Intensive Applications (DDIA)*, and real production architecture papers.

---

## Why Spiral Learning (Breadth → Depth) Works
System design concepts are deeply interconnected (Caching relies on Consistent Hashing; Kafka relies on Partitioning & Replication; Rate Limiting relies on Redis & Sliding Windows). Mastering the **Layman + Intern** mental map across all core building blocks first makes **Junior → Senior → Staff** tradeoffs click much faster on the second pass.

---

## The 4-Pass Roadmap

| Pass | Target Levels | Scope | Primary Goal |
| :--- | :--- | :--- | :--- |
| **Pass 1: Breadth** | `Layman` + `Intern` | Modules 1–7 (43 topics) | Explain every building block in plain English, why it exists, and one real-world example. |
| **Pass 2: Depth & Tradeoffs** | `Junior` + `Senior` | Modules 1–7 (43 topics) | Master production patterns, A-vs-B tradeoffs, consistency hazards, and failure modes. |
| **Pass 3: Mock Interviews** | `Senior` | Module 8 (12 Case Studies) | Combine building blocks under a 35–45 min clock with live interviewer pushback. |
| **Pass 4: Staff Polish** | `Staff` | All 55 topics + Drills | Tail-latency math, multi-region topology, hardware economics, and when *not* to add complexity. |

---

## Daily Study Loop (25–40 min/day)

1. **5 min — Daily Anki Review:** Open the **5. Quiz & Anki Deck** tab in the app and clear due flashcards for topics you already studied.
2. **15–20 min — Read 1–2 Topics** at your current pass level (`Single Level` mode keeps focus tight).
3. **10 min — Interactive Q&A with Antigravity ("Explain → Tradeoff → Break It"):**
   - Say: *"Quiz me on [Topic] at Layman/Intern level"* (or Junior/Senior/Staff).
   - Answer 3 open-ended questions in 2–4 bullet points:
     1. **Explain it simply** (intuition check)
     2. **Pick between A and B** (tradeoff check)
     3. **Break it** (what happens on 10x traffic or node crash)
   - Review the feedback and say the upgraded interview phrasing out loud once.

---

## Pass 3 Mock Interview 4-Step Framework (35–45 min)

1. **Clarify Requirements & Rough Scale (5 min):** Functional vs non-functional requirements, read/write ratio, DAU/QPS, consistency vs availability priorities.
2. **High-Level API & Architecture (10 min):** Core endpoints, data model, happy-path diagram from client → edge → compute → cache → DB.
3. **Deep Dive on 2–3 Bottlenecks (15–20 min):** Sharding, hot keys, fan-out, queues/CDC, concurrency/idempotency, back-of-the-envelope sizing.
4. **Failure Modes, Tradeoffs & Observability (5–10 min):** Single points of failure, graceful degradation, metrics/SLOs, and what you’d evolve next.

---

## Quick Progress Tracker

- [ ] **Pass 1 (Layman + Intern):** Module 1 — Core Foundations (4)
- [ ] **Pass 1 (Layman + Intern):** Module 2 — Networking, Edge & APIs (7)
- [ ] **Pass 1 (Layman + Intern):** Module 3 — Caching & Probabilistic Structures (3)
- [ ] **Pass 1 (Layman + Intern):** Module 4 — Storage Engines & Databases (8)
- [ ] **Pass 1 (Layman + Intern):** Module 5 — Distributed Data Systems (9)
- [ ] **Pass 1 (Layman + Intern):** Module 6 — Async Systems, Streams & Pipelines (6)
- [ ] **Pass 1 (Layman + Intern):** Module 7 — Resilience, Coordination & Operations (6)
- [ ] **Pass 2 (Junior + Senior):** Modules 1–7 Tradeoffs & Failure Modes
- [ ] **Pass 3 (Mock Interviews):** Module 8 — 12 End-to-End Case Studies
- [ ] **Pass 4 (Staff Polish):** Staff-level reviews & whiteboard drills
