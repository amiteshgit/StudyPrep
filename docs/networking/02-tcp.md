---
id: tcp
slug: /networking/tcp
title: TCP
sidebar_label: 2. TCP
description: How TCP works, covering ports and sockets, the three-way handshake, sequence numbers and acknowledgements, retransmission, flow control, congestion control, closing and TIME_WAIT, TCP vs UDP, Java sockets and timeouts, and troubleshooting, with diagrams.
---

# TCP

The [DNS](./01-dns.md) page found the server's IP address. Before any TLS or HTTP can happen, the client needs a **connection** to that address: a reliable pipe where bytes go in one end and come out the other end, **complete and in order**. That pipe is **TCP**. Almost everything you use runs on it: HTTP/1.1 and HTTP/2, database drivers, Kafka, Redis, SSH, and most calls between microservices.

We will use one picture all the way through: **sending a long book by post, one page per envelope**.

- The postal service (the **IP** network) is cheap but careless. Envelopes can get **lost**, arrive **twice**, or arrive **out of order**.
- So you **number every page**. The reader sends back **receipts**: "I have everything up to page 40".
- If no receipt comes in time, you **send the missing page again**.
- You don't send faster than the reader can **read** (their mailbox has a size), or faster than the **post office can handle** (when it jams, you slow down).

That is TCP. The page numbers are **sequence numbers**, the receipts are **ACKs**, resending is **retransmission**, the reader's mailbox size is **flow control**, and slowing down for the post office is **congestion control**.

:::tip[The one idea]
The network underneath (IP) only makes a **best effort**: packets may be lost, duplicated, delayed, or reordered. TCP turns that into a **reliable, ordered stream of bytes** between two programs, by numbering bytes, confirming them, resending what is lost, and pacing itself. The price is a set-up step (the handshake) and some waiting when packets are lost.
:::

---

## 1. The map: all the words on one page

Come back to this table whenever a word confuses you. Each one is explained further down.

| Word | Full form - meaning | Post picture |
| --- | --- | --- |
| **IP** | Internet Protocol - delivers packets between machines by IP address, with no promises | The careless postal service |
| **TCP** | Transmission Control Protocol - a reliable, ordered, connection-based byte stream on top of IP | Numbered pages with receipts |
| **UDP** | User Datagram Protocol - sends single messages on top of IP, with no connection, order, or resending | Postcards with no tracking |
| **Packet** / **segment** | One unit sent on the network. A TCP **segment** travels inside an IP **packet** | One envelope |
| **Port** | A number (0 to 65535) that picks which program on a machine gets the data | The flat number in a building |
| **Socket** | The program's handle for one end of a connection: an IP address plus a port | Your letterbox |
| **Connection** | A pair of sockets, identified by the **4-tuple**: client IP, client port, server IP, server port | One ongoing letter exchange |
| **Handshake** | The SYN, SYN-ACK, ACK exchange that opens a connection | "Can we write?" "Yes, can you hear me?" "Yes" |
| **SYN / ACK / FIN / RST** | Synchronize / Acknowledge / Finish / Reset - flags in the TCP header | Start, receipt, goodbye, "stop, this is wrong" |
| **Sequence number** | The position of the first byte in a segment, counted in **bytes** | The page number |
| **ACK number** | "I have every byte up to here, send me this next" | The receipt |
| **Retransmission** | Sending data again when it seems lost | Re-posting a lost page |
| **RTT** | Round-Trip Time - time to send something and get the answer back | Time for a letter to go and its receipt to return |
| **Window** | How many bytes may be "in flight" without an ACK yet | Pages posted but not yet confirmed |
| **Flow control** | The receiver limiting the sender, so its buffer doesn't overflow | The reader's mailbox size |
| **Congestion control** | The sender limiting itself, so the network doesn't overflow | Slowing down when the post office jams |
| **MSS / MTU** | Maximum Segment Size / Maximum Transmission Unit - largest data per segment / largest packet on a link (often 1460 / 1500 bytes) | The biggest envelope allowed |
| **TIME_WAIT** | A state the closing side stays in for a while after closing | Keeping the file open in case a late letter arrives |
| **Ephemeral port** | A temporary port the OS picks for the client side of a connection | A temporary return address |
| **Head-of-line blocking** | One lost segment holding back everything behind it | Can't read page 41 until page 40 arrives |

---

## 2. Where TCP sits

Networking is built in layers. Each layer uses the one below and adds one job.

```mermaid
flowchart TB
    APP["Application: HTTP, JDBC, Kafka, gRPC<br/>'what to say'"] --> TLS["TLS (optional)<br/>'keep it secret and prove who you are'"]
    TLS --> TCP["TCP<br/>'deliver all bytes, in order, to the right program'"]
    TCP --> IP["IP<br/>'move a packet to the right machine, maybe'"]
    IP --> LINK["Link: Ethernet, Wi-Fi<br/>'move bits to the next hop'"]
```

| Layer | Addresses by | Promise |
| --- | --- | --- |
| Application | URLs, topics, tables | Its own rules |
| **TCP** | **Port** | Reliable, ordered, no duplicates, paced |
| **IP** | **IP address** | **None**: best effort only |
| Link | MAC address | Delivers to the next device on the same network |

What IP can do to your data, and how TCP fixes each one:

| IP problem | TCP fix |
| --- | --- |
| Packets get **lost** | ACKs and **retransmission** |
| Packets arrive **out of order** | **Sequence numbers**: the receiver reorders them |
| Packets arrive **twice** | Sequence numbers again: duplicates are dropped |
| Data gets **corrupted** | A **checksum** on each segment |
| Sender is faster than receiver | **Flow control** |
| Too much traffic for the network | **Congestion control** |

---

## 3. Ports, sockets, and connections

An IP address finds the **machine**. A **port** finds the **program** on it. Servers listen on well-known ports (443 for HTTPS, 5432 for PostgreSQL, 9092 for Kafka). The client side gets a temporary **ephemeral port** picked by the OS.

A connection is identified by **four** values together, the **4-tuple**:

```text
client IP      client port   server IP       server port
10.0.1.15  :   52811     →   10.0.9.20   :   5432
```

That is why one server port can hold **thousands** of connections at once: each one differs in the client IP or client port.

```mermaid
flowchart TB
    L["Server: listening socket<br/>10.0.9.20:5432"]
    L --> C1["Connection 1<br/>from 10.0.1.15:52811"]
    L --> C2["Connection 2<br/>from 10.0.1.15:52812"]
    L --> C3["Connection 3<br/>from 10.0.4.7:40100"]
```

| Socket kind | What it does |
| --- | --- |
| **Listening socket** | Waits on a port for new connections. Doesn't carry data |
| **Connected socket** | One per accepted connection. Carries the data |

:::note[Ephemeral port exhaustion]
A client machine has a limited range of ephemeral ports (on Linux about 28,000 by default: 32768 to 60999; on Windows 49152 to 65535). A service that opens a **new connection per request** to the **same** server can run out, because closed connections keep their port busy in TIME_WAIT for a while (section 8). The fix is to **reuse connections** with a pool, not to open more.
:::

---

## 4. Opening a connection: the three-way handshake

Before any data, both sides agree to talk and tell each other their **starting sequence numbers**.

```mermaid
sequenceDiagram
    participant C as Client
    participant S as Server
    Note over S: LISTEN on port 443
    C->>S: SYN, seq = 1000
    Note right of C: "Let's talk. My bytes<br/>start at 1000"
    S-->>C: SYN-ACK, seq = 5000, ack = 1001
    Note left of S: "OK. Mine start at 5000.<br/>I expect your 1001 next"
    C->>S: ACK, ack = 5001
    Note over C,S: ESTABLISHED: both can send data
```

**Why three messages, not two?** Each side must send its own starting number **and** hear that the other side got it. The middle message does two jobs at once (its own SYN plus the ACK of the client's SYN), so three messages are enough.

**Why random starting numbers?** So that old, delayed segments from an earlier connection can't be mistaken for this one, and so attackers can't easily guess them and inject fake data.

| Fact | Why it matters |
| --- | --- |
| The handshake costs **one round trip** before data | Across continents that is 100 ms or more. TLS adds more (see [TLS](../iam/03-tls-and-certificates.md)) |
| Nothing listening on the port | The server's OS answers with **RST**: you get **"Connection refused"** at once |
| A firewall drops the SYN silently | The client hears nothing and retries, so you get a **connect timeout** after many seconds |
| New connections queue in a **backlog** until the app accepts them | If the app is too slow to accept, new clients wait or fail |

:::warning[SYN floods]
An attacker can send huge numbers of SYNs and never finish the handshake, filling the server's queue of half-open connections. Operating systems defend with **SYN cookies**, which avoid storing anything until the final ACK arrives.
:::

---

## 5. Reliable delivery: sequence numbers, ACKs, and resending

TCP numbers **every byte**, not every segment. A segment says "my data starts at byte 1001". The receiver answers with an **ACK** that means "I have everything **before** byte N, send N next". This is called a **cumulative** ACK.

```mermaid
sequenceDiagram
    participant C as Sender
    participant S as Receiver
    C->>S: bytes 1001-2000
    C->>S: bytes 2001-3000 (LOST)
    C->>S: bytes 3001-4000
    S-->>C: ACK 2001
    S-->>C: ACK 2001 (again)
    Note left of S: Holds 3001-4000 back,<br/>2001-3000 is missing
    C->>S: bytes 2001-3000 (resent)
    S-->>C: ACK 4001
    Note left of S: Gap filled, delivers<br/>2001-4000 to the app
```

There are two ways the sender finds out something is lost:

| Trigger | How it works | Speed |
| --- | --- | --- |
| **Retransmission timeout (RTO)** | No ACK within a timer based on measured RTT | Slow: the timer is at least about 200 ms, and it **doubles** on each retry |
| **Fast retransmit** | **Three duplicate ACKs** for the same byte mean "later data arrived, but one piece is missing" | Fast: about one RTT |

**SACK** (Selective Acknowledgement) lets the receiver also say exactly which later blocks it already has, so the sender resends only the gaps. It is on by default almost everywhere.

The receiver **never hands bytes to the app out of order**. If bytes 2001 to 3000 are missing, the app doesn't see 3001 to 4000 either, even though they arrived. That is **head-of-line blocking**, and it is why HTTP/2 on one TCP connection can stall all its streams on a single lost packet (see [HTTP](./04-http.md)).

:::info[TCP is a stream, not messages]
TCP delivers a **stream of bytes**, with no message boundaries. Two `write()` calls of 100 bytes can arrive as one `read()` of 200 bytes, or as reads of 37 and 163. Every protocol on top of TCP must add its own **framing**: a length prefix (Kafka, gRPC, PostgreSQL) or a delimiter (HTTP/1.1 headers end with an empty line). Forgetting this is the most common bug in hand-written socket code.
:::

---

## 6. Flow control: don't overflow the receiver

Each side has a **receive buffer**. Data waits there until the application reads it. In every ACK, the receiver also advertises its **receive window (rwnd)**: how many more bytes it has room for.

```mermaid
flowchart TB
    S["Sender"] -->|"may send at most rwnd bytes<br/>not yet ACKed"| B["Receiver's buffer<br/>64 KB total"]
    B --> USED["40 KB waiting for the app to read"]
    B --> FREE["24 KB free → advertises window = 24 KB"]
    APP["Slow application"] -.->|"reads slowly"| USED
```

If the app stops reading, the buffer fills, the window drops to **zero**, and the sender **pauses**. It sends small **window probes** now and then until space opens up.

This is why a slow consumer pushes back all the way to the producer. A Java service that is slow to read from a socket makes the sender's `write()` calls block once both buffers are full.

---

## 7. Congestion control: don't overflow the network

Flow control protects the **receiver**. **Congestion control** protects the **network** in between, which is shared with everyone else. The sender keeps a second limit, the **congestion window (cwnd)**, that it adjusts based on what it sees.

```text
bytes allowed in flight  =  min(receive window, congestion window)
```

```mermaid
flowchart TB
    SS["Slow start<br/>cwnd starts small (about 10 segments)<br/>and DOUBLES every round trip"] -->|"reaches the threshold"| CA["Congestion avoidance<br/>grows slowly, about +1 segment per RTT"]
    CA -->|"loss seen by duplicate ACKs"| HALF["Cut cwnd (about in half)<br/>then keep growing slowly"]
    HALF --> CA
    CA -->|"timeout: severe loss"| RESET["cwnd back to small,<br/>slow start again"]
    SS -->|"loss"| HALF
    RESET --> SS
```

| Phase | What happens | Why |
| --- | --- | --- |
| **Slow start** | Begin small, double each RTT | Find the available speed quickly without flooding at once |
| **Congestion avoidance** | Grow slowly | Probe gently for more bandwidth |
| **Loss** | Back off sharply | Loss is taken as a sign that a router queue is full |

| Algorithm | Notes |
| --- | --- |
| **Reno / NewReno** | The classic "add slowly, halve on loss" |
| **CUBIC** | Default on Linux and Windows. Grows faster on fast, long-distance links |
| **BBR** (Bottleneck Bandwidth and Round-trip propagation time) | From Google. Measures bandwidth and RTT instead of waiting for loss. Often better on lossy links |

Two practical results:

- **New connections start slow.** A fresh connection can't use the full link speed for its first few round trips. This is another strong reason to **reuse connections** instead of opening new ones.
- **Throughput is limited by window ÷ RTT.** To fill a fast link with a long RTT, the window must be large: the **bandwidth-delay product**. For example, 1 Gbit/s × 100 ms needs about 12.5 MB in flight. Modern OSes scale windows automatically, but small fixed socket buffers can cap long-distance transfers.

---

## 8. Closing a connection, and the states you will see

Each direction is closed **separately** with a **FIN**. That makes closing a four-step exchange.

```mermaid
sequenceDiagram
    participant A as Side that closes first
    participant B as Other side
    A->>B: FIN
    Note right of A: "I'm done sending"
    B-->>A: ACK
    Note left of B: CLOSE_WAIT until<br/>the app calls close()
    B->>A: FIN
    A-->>B: ACK
    Note right of A: TIME_WAIT for a while,<br/>then closed
```

A simplified view of the states:

```mermaid
stateDiagram-v2
    [*] --> LISTEN: server opens port
    [*] --> SYN_SENT: client connects
    LISTEN --> ESTABLISHED: handshake done
    SYN_SENT --> ESTABLISHED: handshake done
    ESTABLISHED --> FIN_WAIT: I close first
    ESTABLISHED --> CLOSE_WAIT: other side closed
    FIN_WAIT --> TIME_WAIT: both FINs done
    CLOSE_WAIT --> LAST_ACK: my app calls close()
    TIME_WAIT --> [*]: timer ends
    LAST_ACK --> [*]: final ACK
```

| State | Meaning | When you see lots of them |
| --- | --- | --- |
| **ESTABLISHED** | Open and working | Normal |
| **TIME_WAIT** | **I** closed first. Waiting so late duplicates die out and the final ACK can be resent if lost (60 s on Linux) | Many short-lived connections. Usually harmless, but a sign you should **reuse connections** |
| **CLOSE_WAIT** | The **other** side closed, and **my app hasn't called close()** | **A bug in your app**: a leaked connection or stream that is never closed |
| **SYN_SENT** | Waiting for the server's SYN-ACK | Firewall blocking, or the server is down |

**RST** (reset) is the abrupt way out: "this connection is over, now". It is sent when data arrives for a connection that doesn't exist, when an app closes with unread data, or by firewalls and load balancers killing idle connections. Your app sees it as **"Connection reset by peer"**.

---

## 9. TCP vs UDP

| | TCP | UDP |
| --- | --- | --- |
| Connection | Yes, handshake first | No, just send |
| Reliable | Yes, resends lost data | No |
| Ordered | Yes | No |
| Unit | A byte **stream** | Separate **messages** (datagrams) |
| Flow and congestion control | Yes | No (the app must be careful) |
| Header size | 20 bytes or more | 8 bytes |
| Head-of-line blocking | Yes | No |
| Used by | HTTP/1.1 and HTTP/2, databases, Kafka, SSH, SMTP | DNS, video calls, games, VoIP, metrics (StatsD), **QUIC** |

UDP suits data where **late is as bad as lost** (a video frame from 2 seconds ago is useless) and short request-reply exchanges like DNS.

**QUIC**, under HTTP/3, is the modern middle ground: it runs over UDP but builds its own reliability, ordering **per stream**, congestion control, and built-in TLS 1.3. That removes TCP's head-of-line blocking between streams and saves a round trip on set-up. See [UDP and QUIC](./03-udp-and-quic.md).

---

## 10. Settings and behaviours that bite in practice

| Topic | What it is | What to do |
| --- | --- | --- |
| **Nagle's algorithm** | Holds back small writes until earlier data is ACKed, to send fewer tiny segments | Combined with **delayed ACK** on the other side, it can add about 40 ms or more to small request-reply exchanges. Set **TCP_NODELAY** for low-latency protocols (most HTTP clients, database drivers, and Netty already do) |
| **TCP keepalive** | Sends small probes on an idle connection to check the other side is still there | The OS default on Linux waits **2 hours** before the first probe, far too long for most uses. Lower it, or use app-level heartbeats |
| **TCP keepalive vs HTTP keep-alive** | Different things with similar names. TCP keepalive **probes** idle connections. HTTP keep-alive **reuses** a connection for many requests | Don't confuse them in interviews |
| **Idle timeouts in the middle** | Load balancers, NAT gateways, and firewalls **silently drop** connections idle longer than their limit (for example 350 s on an AWS NAT gateway) | The next write gets a reset or hangs. Use keepalives shorter than that limit, and let pools retire idle connections earlier |
| **Socket buffers** | The send and receive buffer sizes | Leave them to the OS auto-tuning unless you measured a problem |

### Load balancers: layer 4 vs layer 7

| | Layer 4 (TCP) load balancer | Layer 7 (HTTP) load balancer |
| --- | --- | --- |
| Sees | IPs and ports only | HTTP methods, paths, headers |
| Connections | Passes the client's TCP stream through, or one TCP connection per client | Ends the client's TCP (and TLS), opens its **own** connections to backends |
| Can route by URL, retry, add headers | No | Yes |
| Examples | AWS NLB, Kubernetes Service with kube-proxy | AWS ALB, Nginx, Envoy, ingress controllers |

With a layer 4 balancer, one long-lived connection (such as gRPC on HTTP/2) stays on **one** backend for its whole life, so load can become uneven. Layer 7 balancers can spread individual requests.

---

## 11. TCP in Java

### Timeouts: the two you must set

| Timeout | What it limits | If you don't set it |
| --- | --- | --- |
| **Connect timeout** | Waiting for the handshake to finish | The OS default, which can be **minutes** when SYNs are dropped |
| **Read timeout** (`SO_TIMEOUT`) | Waiting for the next bytes after a read starts | **Forever**: a thread can hang for ever on a dead connection |

```java
try (Socket socket = new Socket()) {
    socket.connect(new InetSocketAddress("orders.internal", 9000), 2_000);  // connect timeout 2 s
    socket.setSoTimeout(5_000);       // each read waits at most 5 s → SocketTimeoutException
    socket.setTcpNoDelay(true);       // turn off Nagle for small request-reply messages

    var out = new DataOutputStream(new BufferedOutputStream(socket.getOutputStream()));
    var in  = new DataInputStream(new BufferedInputStream(socket.getInputStream()));

    // Framing: a 4-byte length prefix, then the message bytes
    byte[] request = "GET_ORDER 42".getBytes(StandardCharsets.UTF_8);
    out.writeInt(request.length);
    out.write(request);
    out.flush();

    int length = in.readInt();
    byte[] response = in.readNBytes(length);   // keeps reading until all bytes arrive
    System.out.println(new String(response, StandardCharsets.UTF_8));
}
```

`readNBytes` (and `readFully`) loop until all the bytes arrive, which matters because one `read()` call may return only part of a message.

### Server side in Spring Boot (Tomcat)

```yaml
server:
  tomcat:
    accept-count: 100          # backlog: connections waiting for a free slot
    max-connections: 8192      # open connections Tomcat will hold at once
    connection-timeout: 20s    # how long to wait for the request after connecting
    keep-alive-timeout: 75s    # keep longer than the load balancer's idle timeout
    threads:
      max: 200                 # threads processing requests (not connections)
```

Connections and threads are different limits. With keep-alive, thousands of mostly idle connections can be served by a few hundred threads.

### What Java exceptions really mean

| Exception | TCP reason |
| --- | --- |
| `ConnectException: Connection refused` | Got an RST to the SYN: nothing listening on that port |
| `SocketTimeoutException: Connect timed out` | No reply to the SYN: firewall, wrong IP, or host down |
| `SocketTimeoutException: Read timed out` | Connected, but no bytes arrived within `SO_TIMEOUT` |
| `SocketException: Connection reset` | Got an RST: the other side, or a middlebox, killed the connection |
| `IOException: Broken pipe` | Wrote to a connection the other side had already closed |
| `UnknownHostException` | Not TCP at all: the [DNS](./01-dns.md) lookup failed |

---

## 12. When it goes wrong: tools and symptoms

```bash
# Can I open a TCP connection at all?
nc -vz orders.internal 9000

# Which connections exist, and in what state? (Linux)
ss -tan state established '( dport = :5432 )'
ss -tan | awk '{print $1}' | sort | uniq -c        # count by state

# Watch the actual packets (handshake, resets, retransmissions)
sudo tcpdump -i any -nn port 5432
```

On Windows:

```powershell
Test-NetConnection orders.internal -Port 9000
netstat -ano | findstr :5432
Get-NetTCPConnection -RemotePort 5432 | Group-Object State
```

**Wireshark** shows the same packets as `tcpdump` with a friendly view, and flags retransmissions and duplicate ACKs in colour.

| Symptom | Likely cause | Fix |
| --- | --- | --- |
| **Connection refused** at once | Nothing listening, wrong port, app crashed | Check the app and port |
| **Connect timeout** after many seconds | Firewall or security group drops SYNs | Open the rule. Set a short connect timeout |
| Thousands of **TIME_WAIT** | Opening a new connection per request | Use connection pools and keep-alive |
| Growing **CLOSE_WAIT** | Your app never closes sockets or responses | Find the leak: close streams in `try-with-resources` |
| Random **Connection reset** after idle | A load balancer, NAT, or firewall dropped the idle connection | Keepalives, shorter pool idle times |
| Slow small requests (about 40 ms extra) | Nagle plus delayed ACK | `TCP_NODELAY` |
| Slow long-distance transfers | Small windows or high loss | Check buffer sizes, retransmissions, try BBR |
| Cannot assign requested address | Ephemeral ports used up | Reuse connections |

---

## 13. Interview questions

### 1. What is TCP, and how is it different from IP?

**In short:** IP moves packets between machines with no promises. TCP, on top of IP, gives two programs a reliable, ordered, paced byte stream.

TCP adds ports to reach the right program, sequence numbers to reorder and remove duplicates, ACKs and retransmission to recover losses, checksums for corruption, and flow and congestion control to avoid overloading the receiver or the network.

### 2. Explain the three-way handshake. Why three steps?

**In short:** SYN, SYN-ACK, ACK. Each side sends its starting sequence number and confirms the other's, and the middle message does both at once.

After it, both sides know the other is reachable and agree on numbering. It costs one round trip before any data, which is why connection reuse and protocols like QUIC (which merge the transport and TLS handshakes) matter for latency.

### 3. How does TCP guarantee reliable delivery?

**In short:** It numbers every byte, the receiver acknowledges what it has, and the sender resends anything not acknowledged in time or reported missing by duplicate ACKs.

The receiver also buffers out-of-order data and hands the app bytes only in order. SACK tells the sender exactly which blocks are missing. The cost is head-of-line blocking: one lost segment delays everything after it.

### 4. Flow control vs congestion control?

**In short:** Flow control stops the sender overflowing the **receiver** (the receive window). Congestion control stops it overflowing the **network** (the congestion window).

The sender may have at most the smaller of the two windows in flight. The receive window comes from the receiver's free buffer. The congestion window is the sender's own estimate: slow start, slow growth, and backing off on loss (CUBIC), or modelling bandwidth and RTT (BBR).

### 5. What is TIME_WAIT, and is it a problem?

**In short:** The state the side that closed first stays in (60 seconds on Linux), so late packets from the old connection die out and the last ACK can be resent.

It is normally harmless. Large numbers mean the app opens and closes many short connections. That can use up ephemeral ports on a client, and the right fix is connection pooling, not kernel tricks.

### 6. You see thousands of connections in CLOSE_WAIT. What does that mean?

**In short:** The remote side closed, but your application never closed its end. It is a resource leak in your code.

Look for sockets, HTTP responses, JDBC connections, or streams that aren't closed on every path, especially in error handling. Use try-with-resources and pooled clients, and check that response bodies are always consumed or closed.

### 7. TCP vs UDP: when would you use UDP?

**In short:** When low delay matters more than perfect delivery, or for small, self-contained request-reply messages.

Video calls, games, DNS, and metrics use UDP. QUIC (HTTP/3) uses UDP but adds its own reliability per stream, congestion control, and TLS, to avoid TCP's head-of-line blocking and slow set-up.

### 8. Why reuse connections instead of opening a new one per request?

**In short:** Each new connection pays a handshake (plus TLS), starts with a small congestion window, and leaves a TIME_WAIT behind.

Pools and keep-alive skip all three costs, so requests are faster and the client doesn't run out of ephemeral ports. That is why HTTP clients, database drivers, and Kafka producers all keep long-lived connections.

### 9. Connect timeout vs read timeout?

**In short:** Connect timeout limits how long to wait for the handshake. Read timeout limits how long to wait for data on an open connection.

Without a connect timeout, dropped SYNs can block for minutes. Without a read timeout, a thread can hang for ever on a dead peer. Set both on every client, a little longer than the downstream's expected time.

### 10. Requests over a long-lived connection suddenly fail with "connection reset" after the connection sits idle. Why?

**In short:** Something in the middle, such as a load balancer, NAT gateway, or firewall, silently removed the idle connection, then answered the next packet with a reset.

Send TCP or app-level keepalives more often than the middlebox's idle timeout, let connection pools retire idle connections before that limit, and retry idempotent requests once on a fresh connection.

---

:::info[Where to next]
TCP gives you a reliable pipe. Next, [UDP and QUIC](./03-udp-and-quic.md) shows the alternatives to TCP. [TLS and Certificates](../iam/03-tls-and-certificates.md) shows how the pipe is made private and how the server proves who it is. [HTTP](./04-http.md) shows the requests and responses that travel inside it. Go back to [DNS](./01-dns.md) for how the client found the address in the first place.
:::
