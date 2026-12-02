---
id: udp-and-quic
slug: /networking/udp-and-quic
title: UDP and QUIC
sidebar_label: 3. UDP and QUIC
description: How UDP works and when to use it, then QUIC, the transport under HTTP/3, covering its handshake, streams without head-of-line blocking, connection migration, reliability, encryption, discovery, costs, Java support, and troubleshooting, with diagrams.
---

# UDP and QUIC

The [TCP](./02-tcp.md) page showed how TCP turns a careless network into a reliable, ordered stream. That reliability has costs: a handshake before any data, one lost packet holding up everything behind it, and a connection that breaks when your IP address changes. This page covers the two answers to those costs. **UDP** is the bare alternative: almost nothing added on top of IP. **QUIC** rebuilds everything good about TCP (and adds TLS) **on top of UDP**, and it is the transport under **HTTP/3**.

We keep the post picture from the TCP page:

- **UDP** is sending **postcards**. Each one is complete on its own. No numbering, no receipts, no resending. Fast and cheap, but some never arrive, and they may arrive in any order.
- **QUIC** is a **private courier company** that ships everything as postcards through the same post office, but adds its own **tracking**, **sealed envelopes**, a **separate tracking number for each parcel** (so one lost parcel doesn't hold up the others), and an **account number** that still works if you **move house**.

:::tip[The one idea]
UDP gives you **raw, independent messages** with almost no rules, and the application decides what to do about loss and order. QUIC uses UDP as a carrier and builds a **modern, encrypted, multi-stream** transport in the application layer, which fixes TCP's head-of-line blocking and slow set-up.
:::

---

## 1. The map: all the words on one page

Come back to this table whenever a word confuses you. Each one is explained further down.

| Word | Full form - meaning | Post picture |
| --- | --- | --- |
| **UDP** | User Datagram Protocol - sends independent messages on top of IP, with no connection, order, or resending | Postcards |
| **Datagram** | One UDP message. It arrives whole or not at all | One postcard |
| **QUIC** | Not an abbreviation now (first "Quick UDP Internet Connections") - an encrypted, reliable, multi-stream transport built on UDP | The private courier |
| **HTTP/3** | HTTP running over QUIC | Orders shipped by the courier |
| **Stream** | An independent, ordered byte stream inside one QUIC connection | One parcel with its own tracking |
| **Frame** | A piece of data or control information inside a QUIC packet | One item inside an envelope |
| **Connection ID** | A label that identifies a QUIC connection, independent of IP and port | Your account number |
| **Connection migration** | Keeping a connection alive when the client's IP or port changes | Moving house without closing your account |
| **0-RTT / 1-RTT** | Zero / one Round-Trip Time - how many round trips before the first useful data | Sending the order with your first letter, or after one exchange |
| **Head-of-line (HOL) blocking** | One lost piece holding back everything behind it | All parcels wait for one lost postcard |
| **MTU** | Maximum Transmission Unit - the largest packet a link carries, often 1500 bytes | The biggest postcard allowed |
| **Fragmentation** | Splitting a packet too big for a link into pieces | Cutting a postcard in half |
| **Amplification attack** | Using a small spoofed request to make a server send a big reply to a victim | Sending postcards with someone else's return address |
| **NAT** | Network Address Translation - a router that maps many private addresses to one public one | The building's front desk forwarding post |
| **Alt-Svc** | Alternative Service - an HTTP header saying "you can also reach me over HTTP/3 here" | "We also deliver by courier" |
| **Ossification** | The internet's middle boxes getting stuck on old protocol details, so a protocol can't change | Sorting machines that only accept the old envelope shape |

---

## Part 1: UDP

## 2. What UDP is

UDP adds just **two things** to IP: **ports** (so the right program gets the message) and an optional **checksum**. Its whole header is **8 bytes**.

```text
 0               16              32 bits
+---------------+---------------+
|  source port  |  dest port    |
+---------------+---------------+
|    length     |   checksum    |
+---------------+---------------+
|        data (the message)     |
+-------------------------------+
```

Compare that with TCP's header of 20 bytes or more, the handshake, and all the state each side keeps.

```mermaid
sequenceDiagram
    participant C as Client
    participant S as Server
    Note over C,S: No handshake. No connection
    C->>S: datagram 1
    C->>S: datagram 2 (lost)
    C->>S: datagram 3
    Note right of S: Gets 1 and 3.<br/>Never learns 2 existed
```

| | TCP | UDP |
| --- | --- | --- |
| Connection | Handshake first | None: just send |
| Unit | A byte **stream** with no boundaries | **Messages**: each `send` arrives as one `receive`, whole, or not at all |
| Reliable | Yes | No |
| Ordered | Yes | No |
| Duplicates removed | Yes | No |
| Flow and congestion control | Yes | No |
| State kept by the OS | Per connection | Almost none |
| Multicast and broadcast | No | **Yes**: one send can reach many receivers on a network |

Notice one thing UDP does **better**: it keeps **message boundaries**. On TCP you must add your own framing (see [TCP](./02-tcp.md)). On UDP each datagram is already one complete message.

---

## 3. Why use UDP at all?

Because sometimes TCP's promises cost more than they are worth.

| Reason | Example |
| --- | --- |
| **Late is as bad as lost** | A video frame or game position from 2 seconds ago is useless. Resending it only delays the newer ones |
| **Tiny request and reply** | A DNS query fits in one packet each way. A handshake would triple the time |
| **One sender, many receivers** | Multicast for market data feeds, service discovery on a local network |
| **You want your own rules** | Build exactly the reliability you need, as QUIC does |
| **Huge numbers of clients** | No connection state per client on the server |

Where you meet UDP every day:

| Protocol / use | Port | Why UDP |
| --- | --- | --- |
| **DNS** | 53 | One small question, one small answer (see [DNS](./01-dns.md)) |
| **DHCP** (Dynamic Host Configuration Protocol) | 67, 68 | Gets an IP address before you have one, by broadcast |
| **NTP** (Network Time Protocol) | 123 | Small, time-sensitive messages |
| **SNMP**, syslog, **StatsD** metrics | 161, 514, 8125 | Fire-and-forget. Losing one metric is fine |
| **RTP** (Real-time Transport Protocol), **WebRTC** | Various | Voice and video calls |
| Online games | Various | Latest state matters, not old state |
| **WireGuard**, VXLAN tunnels | 51820, 4789 | Tunnels carry TCP inside, so TCP-on-TCP is avoided |
| **QUIC** and **HTTP/3** | 443 | Builds its own reliability (Part 2) |

---

## 4. Living with UDP: what the application must handle

With UDP, everything TCP did for you becomes **your** problem.

| Problem | What applications do about it |
| --- | --- |
| **Loss** | Ignore it (metrics), resend after a timeout (DNS), or hide it (video codecs conceal a missing frame) |
| **Reordering and duplicates** | Put a sequence number or timestamp in each message, drop old or repeated ones |
| **Message size** | Keep each datagram **under about 1200 bytes**. Bigger ones may be **fragmented** by IP, and losing any fragment loses the whole datagram |
| **Congestion** | Pace sending. A UDP app that blasts at full speed hurts everyone on the network |
| **NAT and firewalls** | Routers forget UDP "connections" quickly (often after 30 seconds of silence), so send **keepalives** to keep the path open |
| **Spoofing** | Anyone can fake the source address, since there is no handshake to prove it |

### Amplification attacks

Because there is no handshake, an attacker can send a small UDP request with a **fake source address**: the victim's. If the server's reply is much **bigger** than the request, the server floods the victim for the attacker.

```mermaid
flowchart TB
    ATT["Attacker<br/>sends 60-byte requests<br/>with the VICTIM's address<br/>as the source"] --> SRV["Open UDP servers<br/>(DNS, NTP, memcached)"]
    SRV -->|"3,000-byte replies,<br/>50 times bigger"| VIC["Victim<br/>flooded with traffic<br/>it never asked for"]
```

This is why public UDP services limit response sizes and rates, and why **QUIC limits how much a server may send before the client proves its address** (section 9).

### UDP in Java

```java
// Receiver
try (DatagramSocket socket = new DatagramSocket(9876)) {
    socket.setSoTimeout(5_000);                         // don't wait for ever
    byte[] buffer = new byte[1500];
    DatagramPacket packet = new DatagramPacket(buffer, buffer.length);
    socket.receive(packet);                             // one whole datagram, or a timeout
    String msg = new String(packet.getData(), 0, packet.getLength(), StandardCharsets.UTF_8);
    System.out.println("from " + packet.getSocketAddress() + ": " + msg);
}

// Sender: no connect, no handshake, no idea if it arrived
try (DatagramSocket socket = new DatagramSocket()) {
    byte[] data = "price AAPL 231.40".getBytes(StandardCharsets.UTF_8);
    socket.send(new DatagramPacket(data, data.length, InetAddress.getByName("quotes.internal"), 9876));
}
```

---

## Part 2: QUIC

## 5. Why QUIC was needed

TCP is decades old and works, but four problems became hard to fix:

| TCP problem | Effect |
| --- | --- |
| **Head-of-line blocking** | HTTP/2 puts many requests on one TCP connection. One lost packet stalls **all** of them |
| **Slow set-up** | A TCP handshake, then a TLS handshake: 2 round trips before the first request |
| **Connection tied to IP and port** | Walk from Wi-Fi to mobile data, your IP changes, every connection breaks |
| **Ossification** | TCP lives in OS kernels and is inspected by countless routers, firewalls, and load balancers. New TCP features take years to deploy, and some middle boxes break anything unfamiliar |

Changing TCP itself was close to impossible. So QUIC took a different route: run over **UDP**, which every network already passes, implement the transport in **normal application code** (not the kernel), so it can ship as fast as a browser update, and **encrypt almost everything**, so middle boxes can't depend on its details and freeze it again.

QUIC started at Google around 2012 and became an internet standard in **2021** (RFC 9000). HTTP/3 followed in 2022.

## 6. Where QUIC sits

QUIC isn't just "TCP on UDP". It merges **three** layers into one.

```mermaid
flowchart TB
    subgraph OLD["HTTP/2 stack"]
        direction TB
        H2["HTTP/2<br/>streams, header compression"] --> T1["TLS 1.2 / 1.3<br/>encryption"]
        T1 --> TCP1["TCP<br/>reliability, congestion control<br/>(in the OS kernel)"]
        TCP1 --> IP1["IP"]
    end
    subgraph NEW["HTTP/3 stack"]
        direction TB
        H3["HTTP/3<br/>request mapping, header compression"] --> Q["QUIC: streams + reliability<br/>+ congestion control + TLS 1.3<br/>(in the application)"]
        Q --> U["UDP"]
        U --> IP2["IP"]
    end
    OLD ~~~ NEW
```

| Job | HTTP/2 stack | HTTP/3 stack |
| --- | --- | --- |
| Many requests at once | HTTP/2 streams | **QUIC streams** |
| Reliability, ordering | TCP (one stream for everything) | **QUIC, per stream** |
| Encryption | TLS on top of TCP | **TLS 1.3 inside QUIC** |
| Congestion control | TCP in the kernel | **QUIC in the application** |
| Carrier | IP | UDP on IP |

---

## 7. The handshake: 1-RTT, and 0-RTT when you come back

QUIC does the transport and TLS handshakes **together**. The first flight carries both the connection set-up and the TLS ClientHello.

```mermaid
sequenceDiagram
    participant C as Client
    participant S as Server
    Note over C,S: First visit: 1-RTT
    C->>S: Initial: QUIC set-up + TLS ClientHello
    S-->>C: Initial + Handshake: ServerHello,<br/>certificate, Finished
    C->>S: Handshake Finished + HTTP request
    S-->>C: HTTP response
    Note over C,S: Next visit: 0-RTT
    C->>S: ClientHello + resumption ticket + HTTP request
    S-->>C: HTTP response
```

| | TCP + TLS 1.3 | QUIC |
| --- | --- | --- |
| New connection, round trips before the request | **2** (TCP, then TLS) | **1** |
| Returning client | 1 | **0** (0-RTT) |

:::warning[0-RTT data can be replayed]
Data sent in 0-RTT is encrypted, but an attacker who records it can **send it again**. The server can't tell the copy from the original. Only allow 0-RTT for **safe, idempotent** requests such as GET. Many servers accept 0-RTT only for those, or turn it off.
:::

The certificate check is exactly the same as in [TLS and Certificates](./04-tls-and-certificates.md): QUIC uses TLS 1.3 inside, it just carries the messages in QUIC packets instead of a TCP stream.

---

## 8. Streams without head-of-line blocking

A QUIC connection carries many **streams**. Each stream is its own ordered byte stream, and each QUIC packet can carry **frames** from several streams. Crucially, QUIC tracks loss **per stream**.

```mermaid
flowchart TB
    subgraph TCPCASE["HTTP/2 over TCP: one lost packet"]
        direction TB
        L1["Packet with part of stream A is lost"] --> W1["TCP holds back ALL later bytes"]
        W1 --> X1["Streams A, B and C all wait"]
    end
    subgraph QUICCASE["HTTP/3 over QUIC: one lost packet"]
        direction TB
        L2["Packet with part of stream A is lost"] --> W2["Only stream A waits for the resend"]
        W2 --> X2["Streams B and C keep flowing"]
    end
    TCPCASE ~~~ QUICCASE
```

On a clean network this changes little. On a **lossy** one, such as a phone on a train or crowded Wi-Fi, it is the biggest win of QUIC: one slow image no longer freezes the whole page.

| Stream property | Meaning |
| --- | --- |
| Opened instantly | No extra handshake per stream. Opening one is just sending a frame |
| Ordered inside | Bytes of one stream arrive in order |
| Independent across | No ordering between different streams |
| Bidirectional or one-way | Both kinds exist. HTTP/3 uses one bidirectional stream per request |
| Flow control | Per stream **and** per connection, so one big download can't use up the whole connection's buffer |

---

## 9. Connection IDs and migration

A TCP connection **is** its 4-tuple: client IP, client port, server IP, server port. Change any one and the connection is gone.

QUIC identifies a connection by a **connection ID** carried in each packet. When the client's address changes, packets with the same connection ID still belong to the same connection.

```mermaid
sequenceDiagram
    participant P as Phone
    participant S as Server
    Note over P: On Wi-Fi, IP 10.0.0.5
    P->>S: packets, connection ID 7f3a
    Note over P: Walks outside: mobile data,<br/>new IP 100.64.2.9
    P->>S: packets, connection ID 7f3a (new IP)
    S->>P: Path check: prove you're at this address
    P-->>S: Path response
    Note over P,S: Same connection continues.<br/>No new handshake, nothing lost
```

| | TCP | QUIC |
| --- | --- | --- |
| Connection identified by | IP and port pairs | **Connection ID** |
| Client changes network | Connection breaks, reconnect, redo TLS | **Continues** after a quick path check |
| NAT changes the port after idle | Connection breaks | Continues |

To stop someone tracking a phone as it moves, the endpoints switch to **new connection IDs** when they change networks, so an observer can't link the old path to the new one.

**Address validation:** before the server proves the client really is at its claimed address, it may send at most **3 times** the bytes it received. And a client's first packet must be padded to at least **1200 bytes**. Together these stop QUIC servers being used for amplification attacks (section 4). Under attack, a server can also demand a **Retry** token, which proves the client can receive at its address.

---

## 10. Reliability and congestion control, rebuilt

QUIC does all of TCP's work, with some lessons learned:

| Topic | TCP | QUIC |
| --- | --- | --- |
| Numbering | Sequence numbers count **bytes**. A resent segment reuses the same numbers | **Packet numbers** always increase. Lost data is resent in a **new** packet with a new number |
| Why that matters | The sender can't tell whether an ACK is for the original or the resend, so RTT measurement is muddied | No ambiguity, so RTT estimates and loss detection are more accurate |
| ACKs | Cumulative, plus SACK blocks | ACK frames with many ranges, and they report how long the receiver delayed the ACK |
| Congestion control | In the kernel: CUBIC by default | In the application, pluggable: CUBIC, BBR, and others. Can change with an app update |
| Flow control | One window per connection | Per stream **and** per connection |

---

## 11. Encrypted almost everywhere

In TCP + TLS, the **TCP header** (ports, sequence numbers, flags) is plain text, and anything in the network can read and act on it. In QUIC, **only a few header bits and the connection ID** are visible. Packet numbers, ACKs, stream data, and even connection close messages are encrypted.

| Effect | Good or bad? |
| --- | --- |
| Middle boxes can't meddle with or depend on transport details | **Good**: QUIC can keep evolving without ossifying |
| Better privacy | **Good** |
| No unencrypted transport at all | **Good**: there is no "QUIC without TLS" |
| Operations teams can't see retransmissions and RTTs in a packet capture | **Harder**: you need endpoint logs, such as **qlog** (a standard QUIC log format), or the TLS keys (`SSLKEYLOGFILE`) to decrypt captures in Wireshark |

---

## 12. How a client finds and uses HTTP/3

A browser can't know in advance whether a server speaks QUIC, and some networks block UDP. So HTTP/3 is **discovered**, with TCP as a safe fallback.

```mermaid
sequenceDiagram
    participant B as Browser
    participant S as Server
    B->>S: First visit over TCP + TLS (HTTP/2)
    S-->>B: Response + Alt-Svc: h3=":443"
    Note over B: Remembers: this site speaks HTTP/3
    B->>S: Next request: QUIC on UDP 443
    alt UDP works
        S-->>B: HTTP/3 response
    else UDP blocked
        B->>S: Falls back to TCP (HTTP/2)
    end
```

| Way to discover HTTP/3 | How |
| --- | --- |
| **Alt-Svc** header | Sent in an HTTP/1.1 or HTTP/2 response: `Alt-Svc: h3=":443"; ma=86400` |
| **HTTPS DNS record** | A [DNS](./01-dns.md) record that can say "this host supports h3" before the first connection |
| **Racing** | Clients try QUIC and TCP close together and use whichever connects first, so a blocked UDP path never makes the page slow |

---

## 13. The costs and limits of QUIC

QUIC is not free, and it is not always the right choice.

| Cost or limit | Why |
| --- | --- |
| **More CPU** | It runs in user space, with encryption on every packet and less help from network card offloads. Gaps have narrowed with batching features (GSO and GRO), but it still often costs more than TCP + TLS |
| **UDP blocked or throttled** | Some corporate and public networks block UDP 443. Clients fall back to TCP |
| **Load balancing** | A layer 4 balancer that hashes by IP and port breaks migration, since the address changes. Balancers must route by connection ID |
| **Visibility** | Packet captures show little (section 11). Tooling is younger |
| **Less gain inside a data centre** | Low loss and low latency mean HOL blocking and handshake time matter little. Long-lived, reused TCP connections are fine there |

So the common pattern is: **HTTP/3 at the edge** (CDNs and front load balancers talking to browsers and phones), **HTTP/1.1, HTTP/2, or gRPC over TCP inside**.

### Where QUIC is used

| Use | Notes |
| --- | --- |
| **HTTP/3** | All major browsers, CDNs, and large sites |
| **DNS over QUIC** (DoQ) | Encrypted DNS with QUIC's fast set-up |
| **WebTransport** | Browser API for streams and datagrams over HTTP/3, a modern alternative to WebSockets for some uses |
| **MASQUE** and private relays | Proxying and VPN-like tunnels over QUIC |
| **SMB over QUIC** | Windows file sharing over the internet without a VPN |

### Java and Spring

Most Java services don't need QUIC internally. Where it is needed:

- **Netty** supports QUIC and HTTP/3, and **Reactor Netty** (under Spring WebFlux) can serve and call HTTP/3.
- **Jetty** supports HTTP/3 on the server side.
- The JDK's own `HttpClient` gained opt-in HTTP/3 support in **JDK 26**.

In practice, most teams get HTTP/3 by turning it on at the **CDN or load balancer**, with no change to the Java services behind it.

---

## 14. Choosing: TCP, UDP, or QUIC?

```mermaid
flowchart TB
    Q1{"Does every message<br/>have to arrive?"} -->|"No: newest data matters,<br/>or tiny request-reply"| UDP["UDP<br/>(add your own sequence numbers,<br/>pacing, keepalives)"]
    Q1 -->|"Yes"| Q2{"Lossy or mobile networks,<br/>many parallel requests,<br/>latency-sensitive users?"}
    Q2 -->|"Yes: browsers and apps<br/>over the internet"| QUIC["QUIC / HTTP/3<br/>(usually at the edge)"]
    Q2 -->|"No: inside a data centre,<br/>long-lived connections"| TCP["TCP<br/>(HTTP/1.1, HTTP/2, gRPC,<br/>database drivers, Kafka)"]
```

| | TCP | UDP | QUIC |
| --- | --- | --- | --- |
| Reliable and ordered | Yes, one stream | No | Yes, **per stream** |
| Encryption built in | No (add TLS) | No | **Yes, always** |
| Set-up round trips | 1 (+1 for TLS) | 0 | 1, or 0 when resuming |
| Head-of-line blocking across requests | Yes | Not applicable | **No** |
| Survives IP change | No | Not applicable | **Yes** |
| Where it lives | OS kernel | OS kernel | **Application library** |
| CPU cost | Low | Lowest | Higher |
| Best for | Most server-to-server traffic | Real-time media, DNS, metrics, games | Web and mobile traffic over the internet |

---

## 15. When it goes wrong

```bash
# Does the site offer HTTP/3? Look for Alt-Svc
curl -sI https://example.com | grep -i alt-svc

# Try HTTP/3 directly (needs a curl built with HTTP/3 support)
curl --http3-only -sI https://example.com

# Is anything listening on a UDP port? (Linux)
ss -uan | grep 443
```

In the browser, open developer tools, Network tab, and show the **Protocol** column: `h3` means HTTP/3, `h2` means HTTP/2.

| Symptom | Likely cause | Fix |
| --- | --- | --- |
| Browser never uses HTTP/3 | No `Alt-Svc` or HTTPS DNS record, or UDP 443 is blocked on the way | Turn on HTTP/3 at the CDN or load balancer, check firewalls for UDP 443 |
| HTTP/3 works at home, not in the office | Corporate network blocks UDP | Expected: clients fall back to TCP |
| QUIC connections drop after a client changes network | A load balancer routing by IP and port | Use a QUIC-aware balancer that routes by connection ID |
| High CPU after turning on HTTP/3 | User-space crypto and packet handling | Check the server's QUIC batching support, or keep HTTP/3 only at the CDN |
| UDP app loses messages under load | Receive buffer full, or the network drops bursts | Bigger socket receive buffer, pace sends, add sequence numbers to detect gaps |
| UDP "connection" through NAT stops working | NAT forgot the mapping after idle | Send keepalives every 15 to 25 seconds |
| Large UDP messages vanish | IP fragmentation, one fragment lost | Keep datagrams under about 1200 bytes |

---

## 16. Interview questions

### 1. What is UDP, and when would you choose it over TCP?

**In short:** UDP sends independent messages with only ports and a checksum added to IP: no connection, no ordering, no resending. Choose it when fresh data matters more than complete data, or for tiny request-reply exchanges.

Video and voice calls, games, DNS, NTP, and metrics use UDP. The application must handle loss, ordering, message size, and pacing itself. QUIC is the example of building a full reliable transport on UDP.

### 2. What is QUIC, and why was it built on UDP instead of changing TCP?

**In short:** QUIC is an encrypted, reliable, multi-stream transport that runs over UDP and carries HTTP/3. It uses UDP because TCP is built into OS kernels and frozen in place by middle boxes, so it couldn't be changed in practice.

Running in the application means QUIC can be updated like any library. Encrypting nearly all of its headers stops middle boxes from depending on its details, so it can keep evolving.

### 3. How does QUIC solve head-of-line blocking?

**In short:** It tracks reliability per stream. A lost packet only delays the streams whose data was in it. Other streams keep delivering.

HTTP/2 solved HOL blocking at the HTTP level, but its single TCP connection still forced all streams to wait for any lost packet. QUIC moves streams into the transport itself, so the transport knows which bytes belong to which request.

### 4. Why is QUIC's handshake faster?

**In short:** It combines the transport and TLS 1.3 handshakes into one round trip, and returning clients can send data immediately with 0-RTT.

TCP + TLS 1.3 needs two round trips before the first request. The catch with 0-RTT is that its data can be replayed, so it should carry only idempotent requests.

### 5. What is connection migration?

**In short:** A QUIC connection is identified by a connection ID instead of the IP and port, so it survives the client changing networks, such as Wi-Fi to mobile data.

The server checks the new path before sending much to it, and the endpoints switch to fresh connection IDs so the move can't be tracked. With TCP, the same change breaks the connection and forces a new handshake.

### 6. Why don't we use HTTP/3 everywhere, including between microservices?

**In short:** Inside a data centre there is little loss and low latency, so QUIC's gains are small, while it costs more CPU and is harder to load balance and observe.

Long-lived TCP connections with HTTP/2 or gRPC work well internally. HTTP/3 pays off at the edge, for users on lossy, mobile, high-latency networks, which is why CDNs and front load balancers usually provide it.

### 7. What is a UDP amplification attack, and how does QUIC avoid becoming one?

**In short:** An attacker spoofs the victim's address in small requests to a UDP server that replies with much bigger answers, so the server floods the victim.

QUIC requires a client's first packet to be at least 1200 bytes, limits the server to 3 times the bytes received until the client's address is validated, and can demand a Retry token.

### 8. How does a browser know a site supports HTTP/3?

**In short:** From an `Alt-Svc` header on an earlier HTTP/2 response, or from an HTTPS DNS record, and it races QUIC against TCP so a blocked UDP path doesn't slow anything down.

If UDP 443 is blocked, the browser simply keeps using HTTP/2 over TCP.

---

:::info[Where to next]
You now know both transports. Next, [TLS and Certificates](./04-tls-and-certificates.md) explains the handshake that TCP connections add on top and QUIC carries inside. After that, [HTTP](./05-http.md) shows the requests and responses, including how HTTP/1.1, HTTP/2, and HTTP/3 differ. Go back to [TCP](./02-tcp.md) for the details QUIC rebuilds.
:::
