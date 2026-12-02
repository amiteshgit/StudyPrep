---
id: intro
slug: /
title: StudyPrep
sidebar_position: 1
description: Backend interview preparation with simple explanations, diagrams, and code - Java, Spring Boot, networking, security, Kubernetes, microservices, system design, DSA, and AI engineering.
---

# StudyPrep

Backend interview preparation with **simple explanations, diagrams, and working code**. Each page starts from the basics, uses one everyday picture to explain the idea, and ends with interview questions. Every answer starts with a short line you can say out loud, then explains the idea behind it.

## Pick a track

### Java and Spring

| Page | What you will learn |
| --- | --- |
| [Java](./java-interview.md) | Core language, strings, collections, generics and streams, the JVM and garbage collection, concurrency, modern Java |
| [Spring Boot](./spring-boot-interview.md) | Auto-configuration, IoC and beans, configuration, web, data and connection pools, production, security, testing, design scenarios |

### Networking

Follows one request from a typed name to a call between two services. Start at the [Networking overview](./networking/index.md).

| Page | What you will learn |
| --- | --- |
| [DNS](./networking/01-dns.md) | How a name becomes an IP address: resolvers, caching and TTLs, record types, DNS in Kubernetes and Java |
| [TCP](./networking/02-tcp.md) | The handshake, reliable delivery, flow and congestion control, TIME_WAIT, Java timeouts |
| [UDP and QUIC](./networking/03-udp-and-quic.md) | When UDP fits, and how QUIC powers HTTP/3 |
| [TLS and Certificates](./networking/04-tls-and-certificates.md) | Keys, certificate chains, the handshake, mTLS, and file formats like PEM and PKCS 12 |
| [HTTP](./networking/05-http.md) | Methods, status codes, headers, cookies, caching, CORS, HTTP/1.1 vs 2 vs 3 |
| [Load Balancers](./networking/06-load-balancers.md) | Layer 4 vs 7, algorithms, health checks, draining, global balancing |
| [API Gateways](./networking/07-api-gateways.md) | Routing, edge authentication, rate limits, BFF, Spring Cloud Gateway |
| [Service Mesh](./networking/08-service-mesh.md) | Sidecars, automatic mTLS, canaries, retries, and when you need one |

### Security

Who may do what, and keeping your code free of known vulnerabilities. Start at the [Security overview](./security/index.md).

| Page | What you will learn |
| --- | --- |
| [IAM Basics](./security/iam/01-iam-basics.md) | Authentication vs authorization, SSO, JWT, OAuth and OIDC, access control models, AWS IAM |
| [OAuth 2.0 in Depth](./security/iam/02-oauth.md) | Roles, tokens, grant types, and how OAuth fits frontends and Java microservices |
| [Automated Vulnerability Remediation](./security/vulnerability-remediation/01-automated-remediation.md) | A reusable GitHub Actions workflow that scans, fixes, and raises pull requests for review |
| [Version and Patch Updates](./security/vulnerability-remediation/02-version-and-patch-updates.md) | Dependabot and Renovate, a shared parent POM, OpenRewrite, JDK and base image patching |

### Kubernetes

| Page | What you will learn |
| --- | --- |
| [Kubernetes](./kubernetes.md) | Pods, nodes, the control plane, Deployments, Services and Ingress, probes, resources, RBAC, troubleshooting |

### Microservices

What changes when one application becomes many services. Start at the [Microservices overview](./microservices/index.md).

| Page | What you will learn |
| --- | --- |
| [Resilience Patterns](./microservices/01-resilience-patterns.md) | Timeouts, retries, circuit breakers, fallbacks, bulkheads, load shedding, Resilience4j |
| [Kafka](./microservices/02-kafka.md) | Partitions, consumer groups, delivery guarantees, ordering, dead letter topics, Spring Kafka |
| [Observability](./microservices/03-observability.md) | Metrics, logs, traces, OpenTelemetry, SLOs, error budgets, alerting |

### System Design

A short course, then practice. Start at the [System Design overview](./system-design/index.md).

| Page | What you will learn |
| --- | --- |
| [Building Blocks](./system-design/01-building-blocks.md) | Load balancers, caches, CDNs, databases, replication, sharding, queues, CAP |
| [Distributed Systems](./system-design/02-distributed-systems.md) | Consistency models, quorums, clocks, Raft, CRDTs |
| [Transactions Across Services](./system-design/03-distributed-transactions.md) | Two-phase commit, sagas, the outbox, exactly-once, distributed locks |
| Six classic designs | [URL shortener](./system-design/04-url-shortener.md), [rate limiter](./system-design/05-rate-limiter.md), [chat](./system-design/06-chat-system.md), [news feed](./system-design/07-news-feed.md), [notifications](./system-design/08-notification-system.md), [video streaming](./system-design/09-video-streaming.md) |
| [Q&A: How Would You...](./system-design-questions/01-how-would-you.md) | Short scenario questions: traffic spikes, hot keys, migrations, retries, multi-region, ordering |
| [Q&A: Complex Designs](./system-design-questions/02-complex-designs.md) | Payments, ride matching, ticket booking, collaborative editing, a job scheduler, search autocomplete |

### DSA and AI

| Page | What you will learn |
| --- | --- |
| [DSA](./dsa/index.md) | 15 LeetCode problems in 5 pages, each with a diagram, a dry run, and a tested Java solution |
| [AI Engineering](./ai-engineering.md) | Building products on AI models: the problem, model and prompt, RAG and tools, evaluation, safe shipping |

## Learning paths

Not sure where to start? Pick the path that matches your next interview.

| Path | Read in this order |
| --- | --- |
| **Backend developer interview** | [Java](./java-interview.md) → [Spring Boot](./spring-boot-interview.md) → [HTTP](./networking/05-http.md) → [Resilience Patterns](./microservices/01-resilience-patterns.md) → [Q&A: How Would You...](./system-design-questions/01-how-would-you.md) |
| **System design interview** | [Networking overview](./networking/index.md) → [Building Blocks](./system-design/01-building-blocks.md) → [Distributed Systems](./system-design/02-distributed-systems.md) → [Transactions Across Services](./system-design/03-distributed-transactions.md) → [Kafka](./microservices/02-kafka.md) → the six designs → [Q&A: Complex Designs](./system-design-questions/02-complex-designs.md) |
| **Platform and security** | [IAM Basics](./security/iam/01-iam-basics.md) → [OAuth](./security/iam/02-oauth.md) → [TLS](./networking/04-tls-and-certificates.md) → [Kubernetes](./kubernetes.md) → [Service Mesh](./networking/08-service-mesh.md) → [Observability](./microservices/03-observability.md) → [Vulnerability Remediation](./security/vulnerability-remediation/01-automated-remediation.md) |
| **Coding round** | [DSA overview](./dsa/index.md), then the five DSA pages in order |

## How to use these pages

1. Read one track at a time. Pages inside a track build on each other.
2. Use the list on the right side of each page to jump to a section or question.
3. Follow the **Go deeper** links when an answer touches a topic that has its own page.
4. Run the code snippets yourself. Answers you have tried are easier to explain.
5. Look for the boxes: **tip** (good habit), **warning** (common trap), **note** (extra detail), and **Where to next** at the end of every page.
