export const LEVELS = [
  {
    id: 'layman',
    label: 'Layman',
    shortLabel: 'L0 · Layman',
    tagline: 'Zero jargon. Pure real-world intuition and everyday analogies.',
    color: '#10b981',
    bg: 'rgba(16, 185, 129, 0.12)'
  },
  {
    id: 'intern',
    label: 'Intern',
    shortLabel: 'L1 · Intern',
    tagline: 'Core CS primitives, latency numbers, and basic building blocks.',
    color: '#38bdf8',
    bg: 'rgba(56, 189, 248, 0.12)'
  },
  {
    id: 'junior',
    label: 'Junior',
    shortLabel: 'L2 · Junior',
    tagline: 'Production patterns, read/write policies, eviction, and tool selection.',
    color: '#818cf8',
    bg: 'rgba(129, 140, 248, 0.12)'
  },
  {
    id: 'senior',
    label: 'Senior',
    shortLabel: 'L3 · Senior',
    tagline: 'Failure modes, distributed consistency, invalidation, and real tradeoffs.',
    color: '#f59e0b',
    bg: 'rgba(245, 158, 11, 0.12)'
  },
  {
    id: 'staff',
    label: 'Staff',
    shortLabel: 'L4 · Staff',
    tagline: 'Multi-region topology, tail-latency math, cost economics, and org-level judgment.',
    color: '#f43f5e',
    bg: 'rgba(244, 63, 94, 0.12)'
  }
];

export const CURRICULUM = [
  {
    category: '1. Core Foundations',
    source: 'System Design Primer + DDIA Ch. 1',
    topics: [
      {
        id: 'latency-vs-throughput',
        title: 'Latency, Throughput & Tail Latency (p99)',
        status: 'ready',
        readingTime: '18 min',
        summary: 'Percentiles vs averages, tail-latency amplification, Little’s Law, and latency numbers every engineer should know.'
      },
      {
        id: 'availability-slas',
        title: 'Availability, Reliability & SLAs (The Nines)',
        status: 'ready',
        readingTime: '16 min',
        summary: '99.9% vs 99.999%, fault tolerance, MTBF/MTTR, active-active vs active-passive failover, and single points of failure.'
      },
      {
        id: 'scaling-strategies',
        title: 'Vertical vs Horizontal Scaling & Statelessness',
        status: 'ready',
        readingTime: '16 min',
        summary: 'Scale-up limits, stateless compute tiers, session externalization, and auto-scaling signals.'
      },
      {
        id: 'back-of-envelope',
        title: 'Back-of-the-Envelope Capacity Estimation',
        status: 'ready',
        readingTime: '20 min',
        summary: 'QPS, peak multipliers, storage, bandwidth, and RAM estimation formulas for whiteboard interviews.'
      }
    ]
  },
  {
    category: '2. Networking, Edge & APIs',
    source: 'System Design Primer',
    topics: [
      {
        id: 'dns',
        title: 'DNS (Domain Name System)',
        status: 'ready',
        readingTime: '16 min',
        summary: 'Recursive resolution, A/CNAME/NS records, TTL tradeoffs, GeoDNS, and weighted round-robin routing.'
      },
      {
        id: 'cdn',
        title: 'CDNs & Edge Caching',
        status: 'ready',
        readingTime: '18 min',
        summary: 'Push vs Pull CDNs, PoPs, origin shielding, cache invalidation, and dynamic edge compute.'
      },
      {
        id: 'load-balancing',
        title: 'Load Balancing (L4 vs L7)',
        status: 'ready',
        readingTime: '20 min',
        summary: 'Round-robin, least connections, weighted routing, health checks, sticky sessions, and Anycast.'
      },
      {
        id: 'api-gateway-proxies',
        title: 'Reverse Proxies & API Gateways',
        status: 'ready',
        readingTime: '18 min',
        summary: 'TLS termination, auth, routing, BFF (Backend for Frontend), request aggregation, and forward vs reverse proxies.'
      },
      {
        id: 'tcp-udp-http',
        title: 'TCP, UDP & HTTP/1.1 vs HTTP/2 vs HTTP/3',
        status: 'ready',
        readingTime: '20 min',
        summary: '3-way handshake, head-of-line blocking, QUIC, multiplexing, and connection pooling.'
      },
      {
        id: 'api-styles',
        title: 'REST vs GraphQL vs gRPC',
        status: 'ready',
        readingTime: '20 min',
        summary: 'Resource modeling, over/under-fetching, Protocol Buffers, streaming RPCs, and internal vs public APIs.'
      },
      {
        id: 'realtime-protocols',
        title: 'WebSockets, SSE & Long Polling',
        status: 'ready',
        readingTime: '18 min',
        summary: 'Full-duplex vs server-push, connection scaling limits, heartbeats, and sticky gateway routing.'
      }
    ]
  },
  {
    category: '3. Caching & Probabilistic Structures',
    source: 'System Design Primer + DDIA',
    topics: [
      {
        id: 'caching',
        title: 'Caching & Distributed Caching',
        status: 'ready',
        readingTime: '25 min',
        summary: 'Latency hierarchy, Cache-Aside/Write-Through/Write-Back, stampedes, CDC invalidation, and Facebook Memcache scale.'
      },
      {
        id: 'consistent-hashing',
        title: 'Consistent Hashing & Virtual Nodes',
        status: 'ready',
        readingTime: '18 min',
        summary: 'Hash rings, minimizing key remapping, hot-spot mitigation with vnodes, and bounded-load consistent hashing.'
      },
      {
        id: 'bloom-filters',
        title: 'Bloom Filters, HyperLogLog & Count-Min Sketch',
        status: 'ready',
        readingTime: '18 min',
        summary: 'Space-efficient membership tests, false-positive math, distinct counting, and heavy-hitter tracking.'
      }
    ]
  },
  {
    category: '4. Storage Engines & Databases',
    source: 'DDIA Ch. 2–4',
    topics: [
      {
        id: 'storage-engines',
        title: 'B-Trees vs LSM-Trees',
        status: 'ready',
        readingTime: '24 min',
        summary: 'WAL, SSTables, MemTables, compaction, write vs read amplification, and storage engine selection.'
      },
      {
        id: 'indexing-query-plans',
        title: 'Database Indexes, Covering Indexes & Query Plans',
        status: 'ready',
        readingTime: '20 min',
        summary: 'Clustered vs secondary indexes, composite index ordering, selectivity, and avoiding full table scans.'
      },
      {
        id: 'relational-sql',
        title: 'Relational Databases (SQL, ACID & Normalization)',
        status: 'ready',
        readingTime: '20 min',
        summary: 'Joins, foreign keys, denormalization tradeoffs, read replicas, and connection pooling (PgBouncer).'
      },
      {
        id: 'nosql-models',
        title: 'NoSQL Data Models (KV, Document, Wide-Column, Graph)',
        status: 'ready',
        readingTime: '22 min',
        summary: 'Access-pattern-first design: DynamoDB, MongoDB, Cassandra, and Neo4j tradeoffs.'
      },
      {
        id: 'oltp-vs-olap',
        title: 'OLTP vs OLAP & Column-Oriented Storage',
        status: 'ready',
        readingTime: '20 min',
        summary: 'Row vs columnar compression, data warehouses, star/snowflake schemas, and materialized views.'
      },
      {
        id: 'object-blob-storage',
        title: 'Object & Blob Storage (S3, Multipart, Presigned URLs)',
        status: 'ready',
        readingTime: '16 min',
        summary: 'Immutable blobs, erasure coding, direct-to-S3 uploads, lifecycle tiers, and metadata separation.'
      },
      {
        id: 'search-engines',
        title: 'Full-Text Search & Inverted Indexes (Elasticsearch)',
        status: 'ready',
        readingTime: '20 min',
        summary: 'Tokenization, inverted indexes, TF-IDF/BM25 ranking, fuzzy matching, and syncing DB to search.'
      },
      {
        id: 'encoding-evolution',
        title: 'Data Encoding & Schema Evolution (JSON, Protobuf, Avro)',
        status: 'ready',
        readingTime: '18 min',
        summary: 'Forward & backward compatibility, wire size, schema registries, and zero-downtime rolling upgrades.'
      }
    ]
  },
  {
    category: '5. Distributed Data Systems',
    source: 'DDIA Ch. 5–9',
    topics: [
      {
        id: 'replication',
        title: 'Database Replication (Single, Multi-Leader, Leaderless)',
        status: 'ready',
        readingTime: '24 min',
        summary: 'Sync vs async replication, failover split-brain, replication lag, and quorum reads/writes (W + R > N).'
      },
      {
        id: 'partitioning-sharding',
        title: 'Database Partitioning & Sharding',
        status: 'ready',
        readingTime: '24 min',
        summary: 'Key-range vs hash sharding, shard key selection, hot spots, rebalancing, and cross-shard joins.'
      },
      {
        id: 'consistency-models',
        title: 'Consistency Models (Eventual, Causal, Linearizable)',
        status: 'ready',
        readingTime: '22 min',
        summary: 'Read-your-writes, monotonic reads, causal ordering, linearizability, and performance costs.'
      },
      {
        id: 'cap-pacelc',
        title: 'CAP & PACELC Theorems',
        status: 'ready',
        readingTime: '18 min',
        summary: 'Network partitions in practice, CP vs AP tradeoffs, and latency vs consistency during normal operation.'
      },
      {
        id: 'transactions-isolation',
        title: 'Transactions & Isolation Levels (MVCC, SSI)',
        status: 'ready',
        readingTime: '26 min',
        summary: 'Read Committed, Snapshot Isolation, Lost Updates, Write Skew, Phantoms, 2PL, and Serializable.'
      },
      {
        id: 'distributed-transactions',
        title: 'Distributed Transactions (2PC & Saga Pattern)',
        status: 'ready',
        readingTime: '22 min',
        summary: 'Two-Phase Commit blocking hazards, orchestration vs choreography Sagas, and compensating actions.'
      },
      {
        id: 'clocks-ordering',
        title: 'Time, Clocks & Ordering (NTP, Lamport, Vector Clocks)',
        status: 'ready',
        readingTime: '20 min',
        summary: 'Clock skew, monotonic vs wall clocks, LWW data loss, Lamport timestamps, and Google TrueTime.'
      },
      {
        id: 'consensus',
        title: 'Consensus Algorithms (Raft & Paxos)',
        status: 'ready',
        readingTime: '25 min',
        summary: 'Leader election, log replication, quorums, etcd/ZooKeeper, and total order broadcast.'
      },
      {
        id: 'distributed-locks',
        title: 'Distributed Locks, Leases & Fencing Tokens',
        status: 'ready',
        readingTime: '20 min',
        summary: 'Why Redis Redlock is controversial, GC pause hazards, and monotonically increasing fencing tokens.'
      }
    ]
  },
  {
    category: '6. Async Systems, Streams & Pipelines',
    source: 'DDIA Ch. 10–12 + System Design Primer',
    topics: [
      {
        id: 'message-queues',
        title: 'Message Queues (SQS, RabbitMQ, Task Queues)',
        status: 'ready',
        readingTime: '18 min',
        summary: 'Decoupling producers/consumers, visibility timeouts, dead-letter queues (DLQ), and competing consumers.'
      },
      {
        id: 'event-logs-kafka',
        title: 'Distributed Event Logs & Kafka Architecture',
        status: 'ready',
        readingTime: '24 min',
        summary: 'Append-only partitioned logs, consumer groups, offset tracking, retention, and replayability.'
      },
      {
        id: 'cdc-outbox',
        title: 'Change Data Capture (CDC) & Transactional Outbox',
        status: 'ready',
        readingTime: '20 min',
        summary: 'Solving dual-write bugs with Debezium, WAL tailing, and reliable event publishing.'
      },
      {
        id: 'idempotency-delivery',
        title: 'Delivery Guarantees & Idempotency',
        status: 'ready',
        readingTime: '18 min',
        summary: 'At-most-once, at-least-once, effectively-once, idempotency keys, and deduplication tables.'
      },
      {
        id: 'batch-processing',
        title: 'Batch Processing (MapReduce, Spark & Data Lakes)',
        status: 'ready',
        readingTime: '20 min',
        summary: 'Immutable inputs, shuffle/sort, partitioning skew, fault tolerance, and Lambda vs Kappa architectures.'
      },
      {
        id: 'stream-processing',
        title: 'Stream Processing (Windowing, Watermarks, Flink)',
        status: 'ready',
        readingTime: '22 min',
        summary: 'Event time vs processing time, tumbling/sliding/session windows, late arrivals, and stream joins.'
      }
    ]
  },
  {
    category: '7. Resilience, Coordination & Operations',
    source: 'System Design Primer + Production Engineering',
    topics: [
      {
        id: 'rate-limiting',
        title: 'Rate Limiting Algorithms & Distributed Enforcement',
        status: 'ready',
        readingTime: '20 min',
        summary: 'Token Bucket, Leaky Bucket, Fixed/Sliding Window, Redis Lua atomicity, and 429 headers.'
      },
      {
        id: 'circuit-breakers-bulkheads',
        title: 'Circuit Breakers, Bulkheads & Graceful Degradation',
        status: 'ready',
        readingTime: '18 min',
        summary: 'Preventing cascading failures, isolating thread/connection pools, and shedding non-critical features.'
      },
      {
        id: 'retries-backpressure',
        title: 'Timeouts, Retries, Exponential Backoff & Jitter',
        status: 'ready',
        readingTime: '18 min',
        summary: 'Avoiding retry storms, retry budgets, load shedding, and end-to-end deadline propagation.'
      },
      {
        id: 'unique-id-generation',
        title: 'Distributed Unique ID Generation (UUID, Snowflake)',
        status: 'ready',
        readingTime: '16 min',
        summary: 'UUIDv4 vs UUIDv7, Twitter Snowflake bit layout, clock rollback handling, and DB index locality.'
      },
      {
        id: 'service-discovery',
        title: 'Service Discovery, Heartbeats & Service Mesh',
        status: 'ready',
        readingTime: '18 min',
        summary: 'Client-side vs server-side discovery, Consul/etcd/DNS, mTLS, and sidecar proxies (Envoy).'
      },
      {
        id: 'observability',
        title: 'Observability (Metrics, Logs & Distributed Tracing)',
        status: 'ready',
        readingTime: '18 min',
        summary: 'RED/USE metrics, SLOs & error budgets, OpenTelemetry trace propagation, and cardinality traps.'
      }
    ]
  },
  {
    category: '8. End-to-End Interview Case Studies',
    source: 'System Design Primer + Real FAANG Interviews',
    topics: [
      {
        id: 'case-url-shortener',
        title: 'Design a URL Shortener (TinyURL)',
        status: 'ready',
        readingTime: '22 min',
        summary: 'Base62 encoding, collision-free ID generation, read-heavy caching, 301 vs 302 redirects.'
      },
      {
        id: 'case-news-feed',
        title: 'Design a Social News Feed (Twitter / X)',
        status: 'ready',
        readingTime: '28 min',
        summary: 'Fan-out on write vs fan-out on read, celebrity hybrid model, ranking, and timeline caching.'
      },
      {
        id: 'case-chat-system',
        title: 'Design a Real-Time Chat (WhatsApp / Slack)',
        status: 'ready',
        readingTime: '28 min',
        summary: 'WebSocket gateways, presence service, message ordering, group fan-out, and offline sync.'
      },
      {
        id: 'case-rate-limiter',
        title: 'Design a Distributed Rate Limiter',
        status: 'ready',
        readingTime: '22 min',
        summary: 'Multi-region quotas, local token batching, Redis Lua scripts, and fail-open vs fail-closed.'
      },
      {
        id: 'case-notification-system',
        title: 'Design a Notification System (Push, SMS, Email)',
        status: 'ready',
        readingTime: '24 min',
        summary: 'Priority queues, user preferences, rate capping, vendor failover, and delivery tracking.'
      },
      {
        id: 'case-autocomplete',
        title: 'Design Search Autocomplete / Typeahead',
        status: 'ready',
        readingTime: '24 min',
        summary: 'Trie sharding, top-K precomputation, offline frequency aggregation, and browser/edge caching.'
      },
      {
        id: 'case-web-crawler',
        title: 'Design a Distributed Web Crawler',
        status: 'ready',
        readingTime: '24 min',
        summary: 'URL frontier, politeness queues, robots.txt, content deduplication (SimHash), and trap detection.'
      },
      {
        id: 'case-video-streaming',
        title: 'Design Video Streaming (YouTube / Netflix)',
        status: 'ready',
        readingTime: '28 min',
        summary: 'Upload chunking, DAG transcoding pipeline, adaptive bitrate (HLS/DASH), and Open Connect CDNs.'
      },
      {
        id: 'case-ride-sharing',
        title: 'Design a Ride-Sharing App (Uber / Lyft)',
        status: 'ready',
        readingTime: '28 min',
        summary: 'Geospatial indexing (Quadtree / Geohash / H3), high-frequency driver location updates, and dispatch locking.'
      },
      {
        id: 'case-file-storage',
        title: 'Design Cloud File Storage (Dropbox / Google Drive)',
        status: 'ready',
        readingTime: '26 min',
        summary: 'Block-level chunking, content-addressable dedup, delta sync, conflict resolution, and metadata DB.'
      },
      {
        id: 'case-payment-system',
        title: 'Design a Payment System (Stripe)',
        status: 'ready',
        readingTime: '28 min',
        summary: 'Double-entry ledger, idempotency keys, exactly-once PSP calls, reconciliation, and auditability.'
      },
      {
        id: 'case-ticket-booking',
        title: 'Design Ticket Booking / Flash Sale (Ticketmaster)',
        status: 'ready',
        readingTime: '26 min',
        summary: 'Virtual waiting rooms, seat hold TTLs, pessimistic vs optimistic locking, and preventing overselling.'
      }
    ]
  }
];
