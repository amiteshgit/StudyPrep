---
id: index
slug: /microservices
title: Microservices
sidebar_label: Overview
description: What changes when you split an application into services, and the three skills that keep them working - containing failures, connecting services with events, and seeing what is happening - with links to the related networking and system design pages.
---

# Microservices

Splitting one application into many services lets teams release independently and scale parts separately. But it also turns **method calls into network calls**, and network calls can be slow, fail halfway, or arrive twice. This section covers the three skills that keep a system of services working.

:::tip[The one idea behind this section]
In a monolith, a call either happens or it doesn't. Between services, a call can **fail, be slow, or happen twice**, and no single log shows the whole story. Every page here answers one of three questions: **how do I contain failures**, **how do I connect services without tight coupling**, and **how do I see what is going on**.
:::

## What changes when you split

```mermaid
flowchart TB
    M["Monolith:<br/>one process, one database,<br/>in-memory calls"] --> S["Microservices:<br/>many processes, many databases,<br/>network calls"]
    S --> P1["Calls can fail or hang<br/>→ Resilience Patterns"]
    S --> P2["Services must share facts<br/>without waiting on each other<br/>→ Kafka"]
    S --> P3["One request crosses many services<br/>→ Observability"]
    S --> P4["Data spans several databases<br/>→ Transactions Across Services"]
```

## The pages

| Page | You will learn | Why it matters in interviews |
| --- | --- | --- |
| [1. Resilience Patterns](./01-resilience-patterns.md) | Timeouts, retries with backoff, circuit breakers, fallbacks, bulkheads, load shedding, Resilience4j | "How do you stop one slow service taking everything down?" |
| [2. Kafka](./02-kafka.md) | Partitions, consumer groups, replication, delivery guarantees, ordering, dead letter topics, Spring Kafka | Event-driven design, exactly-once, ordering |
| [3. Observability](./03-observability.md) | Metrics, logs, traces, OpenTelemetry, SLOs and error budgets, alerting | "The service is slow. How do you find out why?" |

## Related pages elsewhere

| Topic | Page |
| --- | --- |
| Keeping data consistent across services: sagas, outbox, idempotent consumers | [Transactions Across Services](../system-design/03-distributed-transactions.md) |
| The entry point for clients | [API Gateways](../networking/07-api-gateways.md) |
| mTLS, retries, and traffic control between services without code | [Service Mesh](../networking/08-service-mesh.md) |
| Where the services run | [Kubernetes](../kubernetes.md) |
| Monolith or microservices, and resilience in Spring Boot | [Spring Boot Interview Questions](../spring-boot-interview.md) (design questions) |
| Practising these ideas in interview questions | [System Design Q&A](../system-design-questions/01-how-would-you.md), especially the reliability and correctness groups |

---

:::info[Where to next]
Start with [Resilience Patterns](./01-resilience-patterns.md). If the network terms are new, read the [Networking](../networking/index.md) section first.
:::
