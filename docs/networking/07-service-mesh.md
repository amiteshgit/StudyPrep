---
id: service-mesh
slug: /networking/service-mesh
title: Service Mesh
sidebar_label: 7. Service Mesh
description: How a service mesh works, covering the data plane and control plane, sidecars and sidecarless designs, automatic mTLS and authorization, traffic splitting, retries and outlier detection, observability, costs, Istio examples, when to use one, and troubleshooting, with diagrams.
---

# Service Mesh

The [API Gateways](./06-api-gateways.md) page handled traffic **coming into** the system. But most calls in a microservice system happen **between** services: orders calls payments, payments calls fraud, fraud calls users. Each of those calls needs the same things: encryption, identity, timeouts, retries, load balancing, and metrics. A **service mesh** gives every service all of that **without changing its code**, by putting a small proxy next to it.

We will use one picture all the way through: **a company where every employee has a personal assistant**.

- Employees (the **services**) don't make phone calls themselves. They hand every call to their **assistant**.
- The assistant **checks the caller's ID badge**, uses a **secure line**, **redials** if the line is busy, avoids a colleague who keeps failing, and **writes every call in a log**.
- All assistants follow **rules sent from head office**: who may call whom, how many redials, which version of a department gets new calls.
- The employees just do their jobs. They don't even know the rules changed.

That is a service mesh. The assistants are **sidecar proxies** (the **data plane**), head office is the **control plane**, the badge check and secure line are **mTLS**, and the call log is **telemetry**.

:::tip[The one idea]
A service mesh moves networking concerns (security, reliability, and visibility of service-to-service calls) **out of application code** and into a layer of **proxies** managed centrally. Every team gets mTLS, retries, traffic control, and metrics the same way, in any language, configured as policy instead of code.
:::

---

## 1. The map: all the words on one page

Come back to this table whenever a word confuses you. Each one is explained further down.

| Word | Full form - meaning | Office picture |
| --- | --- | --- |
| **Service mesh** | An infrastructure layer that manages service-to-service traffic through proxies | The whole assistant system |
| **Data plane** | The proxies that actually carry and handle the traffic | The assistants |
| **Control plane** | The central component that configures the proxies and issues certificates | Head office |
| **Sidecar** | A helper container running **next to** the app in the same pod | A personal assistant at your desk |
| **Envoy** | A popular high-performance proxy, used by Istio and many others | A well-trained assistant |
| **xDS** | "x Discovery Service" - the family of APIs the control plane uses to push config to Envoy | Head office's memo system |
| **mTLS** | Mutual TLS - both sides prove identity with certificates (see [TLS](../iam/03-tls-and-certificates.md)) | Both assistants check badges |
| **Workload identity** | A strong identity per service, carried in its certificate | Your employee badge |
| **SPIFFE** | Secure Production Identity Framework For Everyone - a standard for workload identities | The badge format |
| **Authorization policy** | Rules for which service may call which, and how | "Sales may call Finance, only to read" |
| **Traffic splitting** | Sending a percentage of calls to a different version | "Send 10% of calls to the new Accounts team" |
| **Outlier detection** | Temporarily removing an instance that keeps failing | "Stop calling Bob for 30 minutes, he keeps hanging up" |
| **Fault injection** | Adding delays or errors on purpose, to test resilience | Fire drills |
| **Traffic mirroring** | Copying live traffic to a new version, ignoring its replies | Training a new hire by letting them shadow calls |
| **Ambient mode** / **sidecarless** | Mesh designs that use shared per-node proxies instead of one sidecar per pod | A shared assistant pool per floor |
| **East-west traffic** | Traffic between services inside the system | Calls between colleagues |

---

## 2. The problem a mesh solves

Every service-to-service call needs the same protections. Without a mesh, each team builds them into the app with **libraries**.

```mermaid
flowchart TB
    subgraph LIB["Without a mesh: every app does it itself"]
        direction TB
        A1["orders (Java)<br/>+ Resilience4j, TLS config,<br/>tracing, metrics, discovery"]
        A2["fraud (Python)<br/>+ different libraries,<br/>different defaults"]
        A3["search (Go)<br/>+ yet more libraries"]
    end
    subgraph MESH["With a mesh: the proxy does it"]
        direction TB
        B1["orders app"] --- P1["proxy"]
        B2["fraud app"] --- P2["proxy"]
        B3["search app"] --- P3["proxy"]
        CP["Control plane:<br/>one set of policies"] -.-> P1
        CP -.-> P2
        CP -.-> P3
    end
    LIB ~~~ MESH
```

| Library approach problem | Mesh answer |
| --- | --- |
| Different languages need different libraries | The proxy works for **any** language |
| Every team configures timeouts, TLS, and retries differently | **One central policy**, applied the same everywhere |
| Changing a setting means rebuilding and redeploying every app | Change the policy, the control plane pushes it in seconds |
| Certificates for mTLS are hard to issue and rotate | Issued and rotated **automatically**, often every few hours |
| Metrics look different in every service | **Uniform** metrics for every call |

---

## 3. How a mesh works: data plane and control plane

```mermaid
flowchart TB
    CP["Control plane (for example istiod)<br/>service discovery, config,<br/>certificate authority"]
    subgraph POD1["Pod: orders"]
        A["orders app"] --> PA["sidecar proxy"]
    end
    subgraph POD2["Pod: payments"]
        PB["sidecar proxy"] --> B["payments app"]
    end
    PA -->|"mTLS"| PB
    CP -.->|"config + certificates"| PA
    CP -.->|"config + certificates"| PB
```

| Part | Does | Doesn't |
| --- | --- | --- |
| **Data plane** (proxies) | Carries every request: mTLS, load balancing, retries, timeouts, metrics | Make global decisions |
| **Control plane** | Watches Kubernetes for services and pods, turns your policies into proxy config, issues certificates | Touch request traffic |

**If the control plane goes down**, proxies keep working with their last config. You just can't change anything, and new certificates eventually stop being issued. So it is important, but not in the request path.

### How traffic gets into the sidecar

The app doesn't know the proxy exists. It calls `http://payments:8080` as usual:

1. When a pod is created, the mesh **injects** a sidecar container (a Kubernetes admission webhook adds it to the pod spec).
2. Network rules in the pod (iptables, or similar) **redirect** all the app's incoming and outgoing traffic through the sidecar.
3. The outgoing sidecar finds a healthy payments instance, opens **mTLS** to that pod's sidecar, and applies retries and timeouts.
4. The receiving sidecar checks the caller's identity and authorization policy, then passes plain HTTP to the payments app on localhost.

```mermaid
sequenceDiagram
    participant O as orders
    participant OP as its sidecar
    participant PP as payments sidecar
    participant P as payments
    O->>OP: POST /pay (plain)
    OP->>OP: pick pod, timeout
    OP->>PP: mTLS as orders
    PP->>PP: policy check: OK
    PP->>P: plain, localhost
    P-->>PP: 200
    PP-->>OP: 200 + metrics
    OP-->>O: 200 + metrics
```

---

## 4. What you get

| Area | Feature | What it means |
| --- | --- | --- |
| **Security** | Automatic **mTLS** | Every call encrypted and both sides proven, with no app code |
| | **Workload identity** | Each service has a certificate identity, such as `spiffe://cluster.local/ns/prod/sa/orders` |
| | **Authorization policies** | "Only orders may call POST /payments" |
| **Reliability** | Timeouts and retries | Set per route, centrally |
| | **Outlier detection** | Remove instances that keep failing |
| | Connection limits | Cap pending requests so one slow service can't drown callers |
| | Smarter load balancing | Per **request**, even on long-lived HTTP/2 and gRPC connections (see [Load Balancers](./05-load-balancers.md)) |
| **Traffic control** | Traffic splitting | Canary releases: 95% v1, 5% v2 |
| | Header-based routing | Testers with `x-canary: true` go to v2 |
| | Mirroring | Copy live traffic to v2 without affecting users |
| | Fault injection | Add a 3 s delay to 10% of calls in staging to test timeouts |
| **Observability** | Golden metrics | Requests, errors, and latency for **every pair** of services |
| | Service graph | A live map of who calls whom |
| | Access logs and traces | Every call logged. Spans created by the proxies |

---

## 5. Security: mTLS and zero trust

Inside a cluster, any pod can normally call any other pod, in plain text. A mesh changes that to **zero trust**: every call is encrypted, and every caller must prove who it is.

```mermaid
flowchart TB
    CA["Mesh CA (in the control plane)"] -->|"short-lived certificate<br/>identity: orders"| S1["orders sidecar"]
    CA -->|"short-lived certificate<br/>identity: payments"| S2["payments sidecar"]
    S1 -->|"mTLS: both certificates checked"| S2
    S2 --> POL{"Authorization policy:<br/>orders → POST /payments allowed?"}
    POL -->|"yes"| APP["payments app"]
    POL -->|"no"| DENY["403"]
```

In Istio, two resources do most of the work:

```yaml
# Require mTLS for every workload in the prod namespace
apiVersion: security.istio.io/v1
kind: PeerAuthentication
metadata:
  name: default
  namespace: prod
spec:
  mtls:
    mode: STRICT          # plain-text calls are rejected
---
# Only orders-service may call POST /payments/* on payments
apiVersion: security.istio.io/v1
kind: AuthorizationPolicy
metadata:
  name: payments-allow-orders
  namespace: prod
spec:
  selector:
    matchLabels:
      app: payments
  action: ALLOW
  rules:
    - from:
        - source:
            principals: ["cluster.local/ns/prod/sa/orders-service"]
      to:
        - operation:
            methods: ["POST"]
            paths: ["/payments/*"]
```

The identity comes from the pod's **Kubernetes service account**, so give each service its own service account.

:::info[mTLS and OAuth tokens together]
mTLS proves **which service** is calling. It doesn't say **which user** the call is for, or what that user may do. Keep passing user tokens and checking them in services (see [OAuth 2.0 in Depth](../iam/02-oauth.md)). Mesh policies can also check JWTs, but business rules belong in the service.
:::

:::tip[Turning on STRICT safely]
Start in **PERMISSIVE** mode, where sidecars accept both mTLS and plain text. Check that every caller is in the mesh (the dashboards show plain-text traffic), then switch to **STRICT**. Switching too early breaks callers without sidecars.
:::

---

## 6. Traffic management: canaries, retries, outlier detection

A canary release with Istio: 90% to v1, 10% to v2, with timeouts and retries for every call to payments.

```yaml
apiVersion: networking.istio.io/v1
kind: DestinationRule
metadata:
  name: payments
spec:
  host: payments
  subsets:
    - name: v1
      labels: { version: v1 }
    - name: v2
      labels: { version: v2 }
  trafficPolicy:
    connectionPool:
      http:
        http1MaxPendingRequests: 100    # queue cap: fail fast instead of piling up
    outlierDetection:
      consecutive5xxErrors: 5           # 5 errors in a row...
      interval: 10s
      baseEjectionTime: 30s             # ...removes that pod for 30 s
      maxEjectionPercent: 50            # never remove more than half
---
apiVersion: networking.istio.io/v1
kind: VirtualService
metadata:
  name: payments
spec:
  hosts: ["payments"]
  http:
    - route:
        - destination: { host: payments, subset: v1 }
          weight: 90
        - destination: { host: payments, subset: v2 }
          weight: 10
      timeout: 2s
      retries:
        attempts: 2
        perTryTimeout: 600ms
        retryOn: connect-failure,reset,503
```

```mermaid
flowchart TB
    O["orders sidecar"] -->|"90%"| V1["payments v1 pods"]
    O -->|"10%"| V2["payments v2 pods"]
    V2 --> CHK{"Error rate and latency<br/>OK for v2?"}
    CHK -->|"yes"| UP["Raise to 25%, 50%, 100%"]
    CHK -->|"no"| BACK["Set v2 weight to 0:<br/>instant rollback, no redeploy"]
```

Tools like **Argo Rollouts** or **Flagger** can move these weights automatically, based on metrics.

:::warning[Retries in two places multiply]
If the app retries 3 times **and** the mesh retries 3 times, one failing call can become **9** (or 27, across three layers). That can turn a small slowdown into an outage, a **retry storm**. Decide **one layer** that retries for each call, retry only idempotent requests, and keep attempts low. See [Resilience Patterns](../microservices/01-resilience-patterns.md).
:::

---

## 7. Observability: what is free and what isn't

| You get for free | You still have to do |
| --- | --- |
| Request rate, error rate, latency (the golden signals) for every service pair | Business metrics (orders placed, payment amounts) |
| A live service dependency graph | Meaningful log messages inside the app |
| Access logs for every call | **Pass trace headers through your app** |
| Proxy spans for each hop | Spans inside your own code |

:::warning[Tracing needs your app's help]
The sidecar sees a request **arrive** and, later, some requests **leave**, but it can't know which outgoing call belongs to which incoming one. The app must **copy the trace headers** (such as `traceparent`) from the incoming request onto its outgoing calls. In Spring Boot, Micrometer Tracing with OpenTelemetry does this automatically. See [Observability](../microservices/03-observability.md).
:::

---

## 8. Sidecar, sidecarless, and the main products

The classic design puts a sidecar in **every** pod. That costs memory and CPU per pod, and every upgrade means restarting every pod. Newer designs share proxies instead.

```mermaid
flowchart TB
    subgraph SC["Sidecar model"]
        direction TB
        N1["Node"] --> SA["pod: app + proxy"]
        N1 --> SB["pod: app + proxy"]
        N1 --> SCC["pod: app + proxy"]
    end
    subgraph AM["Ambient / sidecarless model"]
        direction TB
        N2["Node: one shared L4 proxy<br/>(mTLS, identity)"] --> AA["pod: app only"]
        N2 --> AB["pod: app only"]
        W["Optional L7 proxy per service<br/>(retries, routing) only where needed"] -.-> AB
    end
    SC ~~~ AM
```

| | Sidecar | Ambient / sidecarless |
| --- | --- | --- |
| Proxy per | **Pod** | **Node** for L4, plus optional shared L7 proxies |
| Resource cost | Higher: a proxy in every pod | Lower |
| Upgrades | Restart every pod | Upgrade the shared proxies |
| L7 features | Everywhere | Only where you add the L7 proxy |
| Maturity | Longest track record | Newer, now production-ready in Istio |

| Product | Proxy | Notes |
| --- | --- | --- |
| **Istio** | Envoy (sidecar), or ztunnel plus waypoint proxies (ambient mode) | The most features. Most widely used. Most to learn |
| **Linkerd** | Its own small Rust proxy | Simpler and lighter, with strong defaults |
| **Cilium Service Mesh** | eBPF in the Linux kernel, plus Envoy for L7 | Sidecarless, very fast L4 |
| **Consul service mesh** | Envoy | Works across Kubernetes and virtual machines |
| **Kuma** | Envoy | Multi-zone, Kubernetes and VMs |

---

## 9. The costs: do you actually need one?

| Cost | Detail |
| --- | --- |
| **Latency** | Every call passes through two extra proxies. Usually around a millisecond per hop, but it adds up across deep call chains |
| **Resources** | Sidecars use CPU and memory in every pod. Across thousands of pods this is real money |
| **Complexity** | A large new system to learn, run, upgrade, and debug. When something fails, is it the app, the proxy, or the policy? |
| **Pod lifecycle** | The app may start before its sidecar is ready, and Jobs may never finish because the sidecar keeps running. Kubernetes **native sidecar containers** fix most of this |
| **Ownership** | Someone (a platform team) has to own it |

### Mesh vs libraries vs gateway

| Need | Libraries (Resilience4j, Spring Cloud) | Service mesh | API gateway |
| --- | --- | --- | --- |
| mTLS between all services | Hard | **Easy** | No |
| Retries, timeouts, circuit breakers | Yes, rich, in code | Yes, as policy | At the edge only |
| Fallbacks with business meaning ("show cached prices") | **Yes** | No | Limited |
| Many languages | One library each | **One mesh** | Not applicable |
| Canary releases between internal services | Hard | **Easy** | Only at the edge |
| Edge auth, rate limits per client, API keys | No | Limited | **Yes** |

```mermaid
flowchart TB
    Q1{"Many services, several languages,<br/>or a requirement for mTLS everywhere?"} -->|"No"| LIBS["Libraries + a good platform<br/>are enough for now"]
    Q1 -->|"Yes"| Q2{"Is there a platform team<br/>to own and run it?"}
    Q2 -->|"No"| LITE["Start small: Linkerd or ambient mode,<br/>or wait"]
    Q2 -->|"Yes"| MESH["Adopt a mesh, namespace by namespace,<br/>PERMISSIVE first, then STRICT"]
```

A small system of ten Spring Boot services doesn't need a mesh. Hundreds of services in several languages, with compliance rules requiring encryption everywhere, usually do.

---

## 10. When it goes wrong

| Symptom | Likely cause | Fix |
| --- | --- | --- |
| Calls fail with connection reset after enabling STRICT mTLS | A caller without a sidecar sends plain text | Inject the sidecar into the caller, or use PERMISSIVE during migration |
| No sidecar in new pods | Namespace not labelled for injection, or the pod opted out | Label the namespace and restart the pods |
| **403** `RBAC: access denied` | Authorization policy doesn't allow this caller | Check the caller's service account and the policy's principals |
| **503** from the proxy | No healthy endpoints, connection pool limit hit, or outlier detection removed all pods | Check endpoints, pool limits, and `maxEjectionPercent` |
| Duplicate side effects (double payments) | Mesh retries on a non-idempotent POST | Retry only idempotent calls, or use idempotency keys |
| Traces broken into separate pieces | App doesn't forward trace headers | Add Micrometer Tracing / OpenTelemetry |
| App fails at start-up calling another service | App started before its sidecar was ready | Native sidecars, or hold the app until the proxy is ready |
| Kubernetes Job never completes | Sidecar keeps running after the app exits | Native sidecar containers |
| Latency higher than expected | Extra proxy hops, too many filters, or a proxy short of CPU | Give the proxy enough CPU, check filter config |

---

## 11. Interview questions

### 1. What is a service mesh?

**In short:** An infrastructure layer of proxies, centrally configured, that handles service-to-service traffic: mTLS, retries, timeouts, load balancing, traffic splitting, and metrics, with no changes to application code.

The proxies form the data plane and carry the traffic. The control plane turns policies into proxy config and issues certificates. It works the same for every language.

### 2. Data plane vs control plane?

**In short:** The data plane is the proxies that carry requests. The control plane configures those proxies and acts as the certificate authority, but never touches request traffic.

If the control plane fails, traffic keeps flowing with the last config. You just can't make changes, and certificates eventually can't be renewed.

### 3. How does a mesh give you mTLS without changing the app?

**In short:** The app talks plain HTTP to its local sidecar. Sidecars hold certificates issued and rotated by the control plane, and do mTLS with each other.

Each certificate carries the workload's identity, usually from its Kubernetes service account, so authorization policies can say exactly which service may call which.

### 4. How do you do a canary release with a mesh?

**In short:** Deploy v2 alongside v1, then shift a small weight of traffic to v2 with a routing rule, watch errors and latency, and raise or roll back the weight with no redeploy.

Tools like Argo Rollouts or Flagger automate the steps based on metrics. Header-based routing also lets testers reach v2 before any users do.

### 5. Service mesh vs API gateway?

**In short:** The gateway handles traffic coming into the system (north-south): client auth, API keys, rate limits per client. The mesh handles traffic between services (east-west): mTLS, retries, and internal routing.

Many systems use both, and some products (Istio's ingress gateway, Envoy) can play both roles.

### 6. Mesh retries vs Resilience4j retries: which should you use?

**In short:** Choose one layer per call. Retries in both multiply into retry storms.

The mesh suits simple, uniform retries on idempotent calls across all services. Libraries suit retries and fallbacks that need business knowledge, such as returning cached data when a service is down.

### 7. What are the downsides of a service mesh?

**In short:** Extra latency per hop, CPU and memory for proxies, a big system to learn and run, harder debugging, and pod lifecycle issues with sidecars.

Ambient and eBPF designs reduce the resource cost, and native sidecars fix most lifecycle issues, but you still need a team to own it.

### 8. Does a mesh give you distributed tracing automatically?

**In short:** Partly. Proxies create spans for each hop, but the app must forward trace headers from incoming to outgoing requests to join them into one trace.

In Spring Boot, Micrometer Tracing with OpenTelemetry handles that propagation, and also adds spans inside the app.

---

:::info[Where to next]
The mesh gives every call basic protection. [Resilience Patterns](../microservices/01-resilience-patterns.md) goes deeper on timeouts, retries, circuit breakers, and bulkheads, and how to choose between doing them in the mesh or in code. Go back to [API Gateways](./06-api-gateways.md) for traffic coming in, or to [TLS and Certificates](../iam/03-tls-and-certificates.md) for how mTLS works.
:::
