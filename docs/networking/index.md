---
id: index
slug: /networking
title: Networking
sidebar_label: Overview
description: A guided path through networking for backend engineers, from DNS and TCP to HTTP, load balancers, API gateways, and service meshes, following one request from the user to your service.
---

# Networking

Every backend interview eventually asks some form of **"what happens when a user calls your API?"** This section answers it one layer at a time. Each page follows the **same request** a little further, from a name typed by a user to a call between two of your services.

:::tip[The one idea behind this section]
A request passes through many layers, and **each layer has one job**: find the server, deliver bytes, keep them secret, say what you want, pick a healthy copy, apply API rules, and protect calls between services. When something breaks, knowing which layer owns which job tells you where to look.
:::

## One request, layer by layer

```mermaid
flowchart TB
    U["User types api.example.com"] --> DNS["1. DNS<br/>name → IP address"]
    DNS --> TR["2. TCP, or 3. UDP + QUIC<br/>a reliable connection"]
    TR --> TLS["4. TLS<br/>encryption and server identity"]
    TLS --> HTTP["5. HTTP<br/>method, path, headers, body"]
    HTTP --> LB["6. Load balancer<br/>pick a healthy copy"]
    LB --> GW["7. API gateway<br/>auth, rate limits, routing"]
    GW --> SVC["orders-service"]
    SVC -->|"call between services"| MESH["8. Service mesh<br/>mTLS, retries, metrics"]
    MESH --> SVC2["payments-service"]
```

## The pages

| Page | You will learn | Why it matters in interviews |
| --- | --- | --- |
| [1. DNS](./01-dns.md) | Resolvers, the name tree, caching and TTLs, record types, DNS in Kubernetes and Java | "Why does a DNS change take hours?", service discovery, failover |
| [2. TCP](./02-tcp.md) | Handshake, reliable delivery, flow and congestion control, TIME_WAIT, Java timeouts | Connection pools, timeouts, "connection reset" errors |
| [3. UDP and QUIC](./03-udp-and-quic.md) | When UDP fits, and how QUIC fixes TCP's limits for HTTP/3 | Real-time systems, HTTP/3, head-of-line blocking |
| [4. TLS and Certificates](./04-tls-and-certificates.md) | Keys, certificates and chains, the handshake, mTLS, file formats | HTTPS, mTLS between services, certificate errors |
| [5. HTTP](./05-http.md) | Methods, status codes, headers, caching, CORS, HTTP/1.1 vs 2 vs 3 | REST design, idempotency, 502 vs 504 |
| [6. Load Balancers](./06-load-balancers.md) | Layer 4 vs 7, algorithms, health checks, draining, global balancing | Scaling, zero-downtime deploys, uneven load |
| [7. API Gateways](./07-api-gateways.md) | Routing, edge auth, rate limits, BFF, Spring Cloud Gateway | Microservice entry points, security at the edge |
| [8. Service Mesh](./08-service-mesh.md) | Sidecars, automatic mTLS, canaries, retries, when you need one | Zero trust, service-to-service reliability |

Identity and access (who the user is, what they may do) are in the [Security](../security/index.md) section, which builds on TLS.

## How to read this section

1. **First time:** read in order. Each page starts where the previous one ended.
2. **Short on time:** read [HTTP](./05-http.md) and [Load Balancers](./06-load-balancers.md) first. They come up most often.
3. **Debugging an issue:** jump to the "When it goes wrong" table near the end of each page.

---

:::info[Where to next]
Start with [DNS](./01-dns.md). When you finish the section, the [Microservices](../microservices/index.md) section builds on it with resilience, events, and observability, and [System Design](../system-design/index.md) puts it all together in full designs.
:::
