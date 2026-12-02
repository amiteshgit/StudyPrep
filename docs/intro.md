---
id: intro
slug: /
title: StudyPrep
sidebar_position: 1
description: Interview questions with simple answers and code, for Spring Boot and Java.
---

# StudyPrep

Interview questions with **simple answers and working code**. Each answer starts with a short line you can say out loud, then explains the idea behind it.

## Pick a page

| Page | What is inside |
| --- | --- |
| [Spring Boot](./spring-boot-interview.md) | 52 questions: basics, IoC and beans, configuration, web, data and transactions (including connection pools in depth), production, security, testing, modern Boot, and design scenarios |
| [Java](./java-interview.md) | 48 questions: core language, strings, collections, generics and streams, memory and the JVM, concurrency, modern Java, and design |
| [IAM](./iam/01-iam-basics.md) | A short guide with diagrams: authentication vs authorization, SSO, JWT, OAuth 2.0 and OIDC, access control models, AWS IAM, and 8 interview questions. Plus [OAuth 2.0 in Depth](./iam/02-oauth.md): roles, tokens, the authorization server, every grant type, and how OAuth fits frontend apps and Java microservices (BFF, gateway, client credentials, token exchange). And [TLS and Certificates](./iam/03-tls-and-certificates.md): keys, certificates, root, intermediate and leaf, CAs and signing, the handshake, cipher suites, mTLS, and file formats (PEM, DER, PFX, PKCS 12, JKS) |
| [Networking](./networking/01-dns.md) | [DNS](./networking/01-dns.md): how a name becomes an IP address: the name tree, resolvers, root, TLD and authoritative servers, caching and TTLs, record types (A, CNAME, MX, TXT, SRV, CAA), registrars and delegation, DNS traffic routing, DNS in Kubernetes and Java, DNSSEC and DNS over HTTPS, and 8 interview questions. Then [TCP](./networking/02-tcp.md): ports and sockets, the three-way handshake, sequence numbers and retransmission, flow and congestion control, TIME_WAIT and CLOSE_WAIT, TCP vs UDP, Java sockets and timeouts, and 10 interview questions. Then [UDP and QUIC](./networking/03-udp-and-quic.md): when to use UDP, amplification attacks, and QUIC under HTTP/3 (1-RTT and 0-RTT handshakes, streams without head-of-line blocking, connection migration, costs), and 8 interview questions. Then [HTTP](./networking/04-http.md): requests and responses, methods, status codes, headers, cookies, HTTP/1.1 vs HTTP/2 vs HTTP/3, caching and ETags, CORS, proxies and timeouts, WebSockets and SSE, Spring Boot examples, and 10 interview questions. Then [Load Balancers](./networking/05-load-balancers.md): layer 4 vs layer 7, forwarding modes, algorithms, health checks, sticky sessions, TLS, draining for zero-downtime deploys, long-lived connections, global balancing, Kubernetes and Spring, and 10 interview questions. Then [API Gateways](./networking/06-api-gateways.md) (routing, auth, rate limits, BFF, Spring Cloud Gateway) and [Service Mesh](./networking/07-service-mesh.md) (sidecars, automatic mTLS, canaries, retries, Istio, when you need one) |
| [Kubernetes](./kubernetes.md) | Explained with a shipping port picture: containers, pods, nodes, the kubelet, the control plane and worker nodes, namespaces, ReplicaSets and Deployments (rolling updates and rollbacks), what happens on deploy and on node failure, zones and regions, Services and Ingress, config and secrets, probes and resources, RBAC, everyday commands, troubleshooting, and 12 interview questions |
| [DSA](./dsa/index.md) | 15 LeetCode problems in 5 pages: arrays and strings, searching and linked lists, heaps and stacks, trees and graphs, and dynamic programming. Each has a diagram, a dry run, and a tested Java solution |
| [AI Engineering](./ai-engineering.md) | The five most important steps for building products on AI models: define the problem, model and prompt, knowledge and tools (RAG), evaluation, and safe shipping, plus 7 interview questions |
| [System Design](./system-design/index.md) | The building blocks (load balancers, caches, CDNs, databases, sharding, queues, CAP), distributed systems fundamentals (consistency, quorums, clocks, Raft, CRDTs), transactions across services (2PC, sagas, outbox, exactly-once, locks), then six classic designs: URL shortener, rate limiter, chat, news feed, notifications, and video streaming. Each lists its components and techniques, with a diagram for every technique |
| [System Design Q&A](./system-design-questions/01-how-would-you.md) | 18 "How would you..." questions with answers and diagrams (traffic spikes, hot keys, zero-downtime migrations, sharding, retries, multi-region, idempotency, ordering), then six harder end-to-end designs: payments, ride matching, ticket booking, collaborative editing, a job scheduler, and search autocomplete |
| [Microservices](./microservices/01-resilience-patterns.md) | [Resilience Patterns](./microservices/01-resilience-patterns.md): cascading failures, timeouts, retries with backoff and jitter, circuit breakers, fallbacks, bulkheads, load shedding, and Resilience4j. [Kafka](./microservices/02-kafka.md): partitions, consumer groups, replication, delivery guarantees, ordering, dead letter topics, and Spring Kafka. [Observability](./microservices/03-observability.md): metrics, logs, traces, OpenTelemetry, SLOs and error budgets, and alerting. Each with 8 to 10 interview questions |
| [Vulnerability Remediation](./vulnerability-remediation/01-automated-remediation.md) | Automatic fixing of vulnerable dependencies in Java microservices: one reusable GitHub Actions workflow that scans, triages, fixes, tests, and raises pull requests for human approval. Then a second part on version and patch updates: semantic versioning, Dependabot and Renovate, a shared parent POM, OpenRewrite, and JDK and base image patching |

## How to use these pages

1. Read one section at a time. The sections are in an order that builds on itself.
2. Use the list on the right side of each page to jump to a question.
3. Run the code snippets yourself. Answers you have tried are easier to explain.
4. Look for the boxes: **tip** (good habit), **warning** (common trap), **note** (extra detail).

More pages will be added here as the guide grows.
