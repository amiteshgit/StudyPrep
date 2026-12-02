---
id: observability
slug: /microservices/observability
title: Observability
sidebar_label: 3. Observability
description: How to observe microservices, covering metrics, logs, and traces, metric types and cardinality, RED, USE and golden signals, structured logging, distributed tracing and context propagation, sampling, OpenTelemetry, Micrometer and Spring Boot, SLIs, SLOs and error budgets, alerting, dashboards, tools, and a debugging walk-through, with diagrams.
---

# Observability

The [Kafka](./02-kafka.md) and [Resilience Patterns](./01-resilience-patterns.md) pages made services more independent and more robust. But a request now passes through a gateway, five services, a mesh, and a topic. When a user says "checkout is slow", **where** do you look? **Observability** is the ability to answer that kind of question from the outside, using the data your systems emit, **without** adding new code or guessing.

We will use one picture all the way through: **a hospital**.

- A **monitor** by each bed shows **vital signs** (heart rate, blood pressure) as numbers over time. Those are **metrics**.
- Nurses write **notes** in the patient's file: what happened, when, and what they did. Those are **logs**.
- A patient's **journey** through the hospital (reception, X-ray, doctor, pharmacy, with times at each step) is a **trace**.
- The monitor **beeps** only when a vital sign is dangerous, not every time it twitches. That is **alerting**.
- The hospital promises "99% of emergency patients seen within 15 minutes". That is a **service level objective**.

:::tip[The one idea]
**Metrics** tell you **that** something is wrong and how bad it is. **Traces** tell you **where** in the chain it is wrong. **Logs** tell you **why**. Link all three with a shared **trace ID**, alert on what users feel, and you can go from "something is wrong" to "this line of code" in minutes.
:::

---

## 1. The map: all the words on one page

Come back to this table whenever a word confuses you. Each one is explained further down.

| Word | Full form - meaning | Hospital picture |
| --- | --- | --- |
| **Monitoring** | Watching known signals for known problems | Checking the usual vital signs |
| **Observability** | Being able to understand **new**, unexpected problems from the data a system emits | Diagnosing an illness nobody planned for |
| **Telemetry** | All the data a system emits about itself: metrics, logs, traces | Everything the hospital records |
| **Metric** | A number measured over time, such as requests per second | Heart rate on the monitor |
| **Log** | A timestamped record of one event | A nurse's note |
| **Trace** | The full path of one request through all services | One patient's journey |
| **Span** | One step in a trace, with a start time and duration | "X-ray: 10:05 to 10:20" |
| **Trace context** | The IDs passed between services so spans join into one trace | The patient's wristband number |
| **Cardinality** | How many different values a label can take | How many different patients a chart tracks |
| **SLI** | Service Level Indicator - a measurement of user experience, such as "% of requests under 300 ms" | "% of patients seen within 15 minutes" |
| **SLO** | Service Level Objective - the target for an SLI, such as 99.9% | "99% within 15 minutes" |
| **SLA** | Service Level Agreement - a contract with customers, with penalties if missed | The promise to patients, with compensation |
| **Error budget** | The amount of failure an SLO still allows | How many late patients are allowed this month |
| **OpenTelemetry (OTel)** | The open standard and tools for producing and sending telemetry | A standard form every department uses |
| **OTLP** | OpenTelemetry Protocol - the format for sending telemetry | The way forms are sent to records |
| **Sampling** | Keeping only some traces to control cost | Recording full journeys for some patients only |

---

## 2. Monitoring vs observability

| | Monitoring | Observability |
| --- | --- | --- |
| Question | "Is the thing I expected to break broken?" | "What is going on, even if I never expected it?" |
| Built from | Predefined checks and dashboards | Rich, connected telemetry you can explore |
| Works for | Known failure modes | Unknown and new failure modes |
| Example | "CPU over 90%" alert | "Why are only Android users in India seeing slow checkouts since 14:02?" |

You need both. Monitoring catches what you know. Observability lets you investigate what you don't.

---

## 3. The three signals, and how they link

```mermaid
flowchart TB
    A["Alert: checkout p99 latency high<br/>(METRIC)"] --> D["Dashboard: errors and latency<br/>by service and route"]
    D --> T["Pick a slow example request<br/>(TRACE: which hop is slow?)"]
    T --> L["Jump to that span's LOGS<br/>by trace ID: the exception and why"]
    L --> FIX["Root cause found"]
```

| Signal | Answers | Strength | Weakness |
| --- | --- | --- | --- |
| **Metrics** | Is something wrong? How bad? Since when? | Cheap to store, fast to query, great for alerts and trends | Little detail about individual requests |
| **Traces** | Where in the chain is the time or the error? | Shows the path and timing across services | Usually sampled, more expensive |
| **Logs** | Why did this specific thing happen? | Full detail and context | Expensive at volume, hard to aggregate |

The glue is the **trace ID**: put it in every log line and attach example trace IDs to metrics (**exemplars**), and you can move from one signal to another with a click.

---

## 4. Metrics

### Metric types

| Type | What it is | Example | Ask it |
| --- | --- | --- | --- |
| **Counter** | Only goes up (resets on restart) | `http_requests_total` | Rate: requests per second |
| **Gauge** | Goes up and down | Heap used, queue size, active connections | Current value |
| **Histogram** | Counts values into buckets | Request duration | Percentiles: p50, p95, p99 |
| **Summary** | Percentiles calculated in the app | Request duration | Fixed percentiles. Can't be combined across instances |

### What to measure: three standard methods

| Method | For | Measure |
| --- | --- | --- |
| **RED** | **Services** (things that handle requests) | **R**ate, **E**rrors, **D**uration |
| **USE** | **Resources** (CPU, memory, disks, pools) | **U**tilization, **S**aturation, **E**rrors |
| **Four golden signals** (Google SRE) | Any user-facing system | Latency, traffic, errors, saturation |

For a Spring Boot service, the essentials are: request rate, error rate, and latency per endpoint; JVM heap and GC pauses; thread pool and **connection pool** usage (`hikaricp.connections.pending`); Kafka **consumer lag**; and circuit breaker state.

### Averages lie: use percentiles

```text
99 requests take 50 ms, 1 request takes 10 s
average = 150 ms   ← looks fine
p99     = 10 s     ← one user in a hundred waits 10 seconds
```

Users experience the **slow tail**, and a page that makes 20 backend calls hits the p99 of at least one of them on many page loads. Track **p95 and p99**, built from **histograms**, which can be combined across instances.

:::warning[Cardinality explodes costs]
Each unique combination of label values is a separate time series. Labels like `endpoint` and `status` are fine. A label like `userId` or `orderId` creates **millions** of series and can take down your metrics system. Put high-cardinality details in **traces and logs**, not metric labels. Also use URL **templates** (`/orders/{id}`), not raw paths (`/orders/42`).
:::

### Metrics in Spring Boot with Micrometer

Spring Boot Actuator plus **Micrometer** records HTTP, JVM, pool, and Kafka metrics automatically. Add `micrometer-registry-prometheus` to expose them at `/actuator/prometheus`. Custom metrics:

```java
@Service
class CheckoutMetrics {

    private final Counter ordersPlaced;
    private final Timer paymentTimer;

    CheckoutMetrics(MeterRegistry registry) {
        this.ordersPlaced = Counter.builder("orders.placed")
            .description("Orders successfully placed")
            .tag("channel", "web")                         // low-cardinality tags only
            .register(registry);
        this.paymentTimer = Timer.builder("payments.call")
            .publishPercentileHistogram()                  // enables p95/p99 in Prometheus
            .register(registry);
    }

    PaymentResult pay(Supplier<PaymentResult> call) {
        PaymentResult result = paymentTimer.record(call);
        ordersPlaced.increment();
        return result;
    }
}
```

Prometheus **pulls** (scrapes) these numbers every 15 to 30 seconds. Grafana graphs them.

---

## 5. Logs

### Structured logs

Plain text logs are made for humans reading one line. At scale you **search and filter** millions of lines, so write **structured** logs, usually JSON, where each piece of information is a separate field:

```text
Plain:      2026-12-02 14:02:11 ERROR Payment failed for order 42 after 3 attempts

Structured: {"ts":"2026-12-02T14:02:11Z","level":"ERROR","service":"orders",
             "msg":"Payment failed","orderId":"42","attempts":3,
             "traceId":"4bf92f3577b34da6a3ce929d0e0e4736","spanId":"00f067aa0ba902b7"}
```

Now you can search "all errors for order 42" or "all logs for trace 4bf9...", across every service.

Spring Boot 3.4 and later can write structured logs with one setting:

```yaml
logging:
  structured:
    format:
      console: ecs        # Elastic Common Schema JSON. Also: logstash, gelf
```

With Micrometer Tracing on the classpath, the `traceId` and `spanId` are added to each log line automatically.

### Log levels and good practice

| Level | Use for |
| --- | --- |
| **ERROR** | Something failed and needs attention |
| **WARN** | Unexpected but handled: a retry, a fallback used |
| **INFO** | Important business events: order placed, service started |
| **DEBUG** | Detail for developers. Off in production by default |

| Do | Don't |
| --- | --- |
| Log **events with context**: IDs, counts, durations | Log every loop step at INFO |
| Include the trace ID in every line | Log passwords, tokens, card numbers, or personal data |
| Log the exception **once**, where it is handled | Log the same exception at every layer |
| Use fields, not text built with string concatenation | Make people use regular expressions to find values |
| Watch the cost: sample noisy logs, set retention | Keep DEBUG logs for months |

---

## 6. Traces

### Spans and context propagation

A trace is a tree of **spans**. Each service creates spans for its work and its outgoing calls. To join them into **one** trace, every call carries the **trace context**, in the standard W3C `traceparent` header:

```text
traceparent: 00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01
             |  |                                |                |
          version  trace ID (same for the whole request)  parent span ID  sampled flag
```

```mermaid
%%{init: {"sequence": {"actorMargin": 30, "width": 100}}}%%
sequenceDiagram
    participant G as Gateway
    participant O as orders
    participant P as payments
    participant K as Kafka
    G->>O: /checkout (trace T, span A)
    O->>P: /charges (trace T, span B)
    P-->>O: 200
    O->>K: OrderPlaced (T, span C)
    O-->>G: 201
    Note over G,K: All spans share trace T
```

A tracing tool then shows the trace as a **waterfall**, which makes the slow step obvious:

```text
POST /checkout (gateway)                 ████████████████████████████  1,240 ms
└─ POST /checkout (orders)                ███████████████████████████   1,220 ms
   ├─ SELECT cart (orders DB)             █                                30 ms
   ├─ POST /charges (payments)              ████████████████████████    1,100 ms  ← here
   │  └─ POST /authorize (bank API)          ███████████████████████    1,050 ms  ← root cause
   └─ send OrderPlaced (Kafka)                                     █        15 ms
```

Context also travels through **Kafka** in record headers, so a consumer's spans join the producer's trace.

### Sampling

Recording every span of every request is expensive at high volume. **Sampling** keeps some.

| Kind | How | Trade-off |
| --- | --- | --- |
| **Head sampling** | Decide at the **start** of a request, for example keep 10% | Cheap. But may drop the rare slow or failed request you needed |
| **Tail sampling** | Collect everything briefly, decide **after** the request ends: keep all errors, all slow ones, and a few normal ones | Keeps the interesting traces. Needs a collector that buffers spans |

The decision travels in the `traceparent` sampled flag, so every service keeps or drops the **same** traces.

---

## 7. OpenTelemetry

**OpenTelemetry** is the vendor-neutral standard for telemetry: one API and SDK per language, one wire protocol (**OTLP**), and a **Collector** that receives, processes, and forwards data to any backend. Instrument once and change backends without touching code.

```mermaid
flowchart TB
    subgraph APPS["Services"]
        A1["orders (Spring Boot + Micrometer)"]
        A2["payments (Java agent)"]
        A3["search (Go SDK)"]
    end
    A1 -->|"OTLP"| C["OpenTelemetry Collector<br/>batch, filter, tail-sample,<br/>remove sensitive data"]
    A2 -->|"OTLP"| C
    A3 -->|"OTLP"| C
    C --> M["Metrics: Prometheus / Mimir"]
    C --> T["Traces: Tempo / Jaeger"]
    C --> L["Logs: Loki / Elasticsearch"]
    C --> V["Or a vendor: Datadog, New Relic, ..."]
```

| Way to instrument a Java service | How | Notes |
| --- | --- | --- |
| **OpenTelemetry Java agent** | Add `-javaagent:opentelemetry-javaagent.jar` | Instruments many libraries automatically, no code change |
| **Micrometer + Micrometer Tracing** (Spring's way) | Actuator, `micrometer-tracing-bridge-otel`, an OTLP exporter | Built into Spring Boot. Metrics and traces from the same instrumentation |

A typical Spring Boot 3 setup:

```yaml
management:
  tracing:
    sampling:
      probability: 0.1                # head sampling: keep 10% of traces
  otlp:
    tracing:
      endpoint: http://otel-collector:4318/v1/traces
  endpoints:
    web:
      exposure:
        include: health, info, prometheus
```

Property names have shifted between Spring Boot versions, so check the reference docs for yours.

---

## 8. SLIs, SLOs, and error budgets

You can't alert on every metric. Instead, decide **what users care about**, measure it, and set a target.

| Term | Example |
| --- | --- |
| **SLI** (what you measure) | Percentage of checkout requests that succeed **and** finish within 500 ms |
| **SLO** (internal target) | 99.9% over 30 days |
| **SLA** (contract) | 99.5%, with service credits if missed. Always looser than the SLO |
| **Error budget** | 100% − 99.9% = **0.1%** of requests may be bad |

| SLO | Allowed "bad" time in 30 days |
| --- | --- |
| 99% | 7.2 hours |
| 99.9% | 43.2 minutes |
| 99.99% | 4.3 minutes |

The error budget turns reliability into a shared decision:

```mermaid
flowchart TB
    B{"Error budget left<br/>this month?"} -->|"plenty"| F["Ship features, take risks,<br/>run experiments"]
    B -->|"almost used up"| R["Slow down releases,<br/>work on reliability"]
    B -->|"used up"| S["Freeze risky changes<br/>until it recovers"]
```

:::tip[100% is the wrong target]
Users can't tell 99.99% from 100%, because their own network fails more often than that. Every extra nine costs a lot more effort and slows down change. Pick the lowest target users are happy with.
:::

---

## 9. Alerting

| Good alert | Bad alert |
| --- | --- |
| Based on a **symptom** users feel: errors, latency, SLO burn | Based on a **cause** that may not matter: "CPU at 85%" |
| **Actionable**: someone must do something now | Informational: "disk 60% full" at 3 a.m. |
| Links to a **runbook** and a dashboard | A bare number with no context |
| Rare and trusted | So frequent that people ignore it (**alert fatigue**) |

**Burn-rate alerts** are the modern way to alert on SLOs. Instead of "error rate over 1%", alert when the error budget is being used up **fast**:

| Alert | Condition | Meaning |
| --- | --- | --- |
| **Page** someone | Budget burning 14 times faster than allowed, over the last hour | At this pace, the month's budget is gone in about 2 days |
| **Ticket** for working hours | Burning 3 times faster, over the last 6 hours | A slow leak to fix soon |

Causes (high CPU, a full disk, an open circuit breaker) still belong on **dashboards** and in low-urgency tickets. Page people for symptoms.

---

## 10. Dashboards

A good service dashboard answers "is this service healthy, and if not, why?" from top to bottom:

| Row | Shows |
| --- | --- |
| 1. **User view** | SLO status, error budget left, request rate, error rate, p50 / p95 / p99 latency |
| 2. **Per endpoint** | RED metrics by route |
| 3. **Dependencies** | Latency and errors of calls to other services, databases, Kafka. Circuit breaker states |
| 4. **Saturation** | Thread pools, connection pools, queue sizes, consumer lag |
| 5. **Runtime** | JVM heap, GC pauses, CPU, pod restarts |
| 6. **Changes** | Deploys and config changes marked on the graphs |

:::note[Mark deployments on every graph]
A huge share of incidents start with a change. When graphs show a vertical line for each deploy, "latency jumped at 14:02, right after release 3.8.1" is obvious at a glance.
:::

---

## 11. Beyond the three signals

| Signal | What it adds |
| --- | --- |
| **Continuous profiling** | Which **methods** use CPU and memory in production, over time (Java Flight Recorder, async-profiler, Pyroscope) |
| **Real user monitoring (RUM)** | What users' browsers and phones actually experience |
| **Synthetic checks** | Scripted requests from outside every minute, so you notice outages even with no traffic |
| **Events** | Deploys, config changes, feature flag changes, scaling events, shown alongside metrics |

---

## 12. Tools

| Tool | Signal | Notes |
| --- | --- | --- |
| **Prometheus** | Metrics | Pull-based, the standard for Kubernetes. PromQL query language |
| **Grafana** | Dashboards | Shows metrics, logs, and traces from many sources together |
| **Loki** | Logs | Indexes only labels, cheap at scale |
| **Elasticsearch / OpenSearch** (ELK) | Logs | Full-text search. Powerful, heavier to run |
| **Tempo**, **Jaeger** | Traces | Open-source tracing backends |
| **OpenTelemetry Collector** | Pipeline | Receives, processes, and routes all three signals |
| **Datadog, New Relic, Dynatrace, Splunk, Honeycomb** | All | Commercial platforms, less to run, more cost |
| **CloudWatch, Azure Monitor, Google Cloud Operations** | All | Built into each cloud |

---

## 13. Putting it together: debugging "checkout is slow"

```mermaid
sequenceDiagram
    participant A as Alert
    participant D as Dashboard
    participant T as Trace
    participant L as Logs
    A->>D: p99 is 4 s
    D->>D: payments calls slow<br/>since 14:02 deploy
    D->>T: open a slow trace
    T->>T: bank API span 3.8 s
    T->>L: logs by trace ID
    L->>L: retries + 10 s<br/>timeout in new config
    Note over A,L: Cause: the deploy. Roll back
```

1. **Metrics** said users are affected and since when.
2. The **dashboard** narrowed it to one dependency, right after a deploy.
3. A **trace** showed exactly which hop was slow.
4. **Logs** for that trace showed why.

Without the shared trace ID, steps 3 and 4 would be guesswork across many services.

---

## 14. Interview questions

### 1. What is observability, and how is it different from monitoring?

**In short:** Monitoring checks known signals for known problems. Observability is being able to understand new, unexpected problems from the telemetry a system emits.

In practice that means rich, connected metrics, logs, and traces you can slice and explore, not just fixed dashboards and threshold alerts.

### 2. Metrics vs logs vs traces?

**In short:** Metrics show that something is wrong and how much, traces show where in the request path, and logs show why.

Metrics are cheap aggregates, ideal for alerts. Traces follow single requests across services, usually sampled. Logs give full detail for single events. A shared trace ID links all three.

### 3. How does distributed tracing work?

**In short:** Each service records spans for its work and passes a trace context (trace ID and parent span ID, in the W3C `traceparent` header) on every outgoing call, so a backend can assemble all spans into one tree.

Context must also travel through async hops like Kafka headers. In Spring Boot, Micrometer Tracing handles creating spans and propagating context.

### 4. Why use percentiles instead of averages for latency?

**In short:** Averages hide the slow tail that users actually feel. One request in a hundred taking 10 seconds barely moves the average but defines p99.

Use histograms so percentiles can be combined across instances, and watch p95 and p99 alongside p50.

### 5. What is metric cardinality, and why does it matter?

**In short:** The number of unique label combinations. Each one is a separate time series, so high-cardinality labels like user ID or raw URL can explode storage and cost.

Keep metric labels low-cardinality (endpoint template, status, region) and put per-request detail in traces and logs.

### 6. Explain SLI, SLO, SLA, and error budget.

**In short:** An SLI measures user experience, an SLO is the internal target for it, an SLA is a contract with penalties (looser than the SLO), and the error budget is how much failure the SLO allows.

The budget balances speed and reliability: with budget left, ship faster; when it is nearly spent, focus on reliability.

### 7. What makes a good alert?

**In short:** It is based on a symptom users feel, it is actionable, it is rare enough to be trusted, and it links to a runbook.

SLO burn-rate alerts work well: page when the error budget burns fast, open a ticket when it burns slowly. Causes like CPU usage belong on dashboards.

### 8. What is OpenTelemetry, and why use it?

**In short:** A vendor-neutral standard (APIs, SDKs, the OTLP protocol, and a Collector) for producing and shipping metrics, logs, and traces.

You instrument once and can switch backends without code changes. The Collector also centralizes batching, sampling, and removing sensitive data.

### 9. Head sampling vs tail sampling?

**In short:** Head sampling decides at the start of a request (cheap, but may drop the interesting ones). Tail sampling decides after it finishes, so it can keep every error and slow request.

Tail sampling needs a collector that buffers spans briefly, so it costs more to run, but it keeps the traces you actually need for debugging.

### 10. A user reports checkout is slow. How do you investigate?

**In short:** Start from metrics to confirm scope and timing, narrow it on dashboards to a service or dependency, open a trace of a slow request to find the slow hop, then read that span's logs by trace ID for the cause.

Check for a deploy or config change at the start time first. Many incidents are caused by a recent change.

---

:::info[Where to next]
That completes the Microservices section: [Resilience Patterns](./01-resilience-patterns.md) keeps failures contained, [Kafka](./02-kafka.md) connects services through events, and observability shows you what is happening. For the network underneath, see [Service Mesh](../networking/07-service-mesh.md), which gives you many of these signals for free. For the production side of Spring Boot, see the Actuator and tracing questions in [Spring Boot Interview Questions](../spring-boot-interview.md).
:::
