export const CACHING_TOPIC = {
  id: 'caching',
  category: '1. Foundations & Scaling Primitives',
  title: 'Caching & Distributed Caching',
  subtitle:
    'How to trade a controlled amount of memory and freshness for 10x–100x faster reads and massive database load reduction — from kitchen-counter intuition to Facebook-scale Memcache architecture.',
  readingTime: '25 min',
  sources: [
    'System Design Primer — Cache & Latency Numbers',
    'DDIA Ch. 5, 6, 11 — Derived Data, Replication Lag & CDC',
    'Nishtala et al. (NSDI 2013) — Scaling Memcache at Facebook'
  ],
  goals: [
    {
      label: 'Understand',
      text: 'Why memory hierarchies work (temporal & spatial locality) and where caches sit in a request lifecycle.'
    },
    {
      label: 'Talk Tradeoffs',
      text: 'Compare Cache-Aside, Write-Through, Write-Back, and Write-Around on latency, staleness, and durability.'
    },
    {
      label: 'Pass Interviews',
      text: 'Diagnose Cache Stampede, Hot Keys, Penetration, and Avalanche — and size a Redis cluster on the whiteboard.'
    },
    {
      label: 'Apply in Production',
      text: 'Design safe invalidation with TTL + jitter, singleflight locks, or CDC (Debezium) without dual-write bugs.'
    }
  ],

  latencyScale: [
    { label: 'L1 CPU Cache Reference', time: '0.5 ns', width: 4, color: '#10b981' },
    { label: 'Main Memory (RAM / Redis local)', time: '100 ns', width: 12, color: '#34d399' },
    { label: 'Same-DC Network + Redis Lookup', time: '0.5 ms', width: 32, color: '#38bdf8' },
    { label: 'SSD Random Read (Indexed DB)', time: '1–5 ms', width: 52, color: '#818cf8' },
    { label: 'Complex SQL Join / Disk Seek', time: '20–150 ms', width: 78, color: '#f59e0b' },
    { label: 'Cross-Region Round Trip (US ↔ EU)', time: '150 ms', width: 96, color: '#f43f5e' }
  ],

  levels: {
    layman: {
      headline: 'Keep What You Use Often Close By',
      analogy:
        'Imagine you are cooking dinner and need salt 10 times. You do not drive to the grocery store every time you need a pinch of salt — you keep a small salt jar right next to the stove. The grocery store is your database (huge, always has everything, slow to reach). The salt jar is your cache (tiny, holds only essentials, instant to reach).',
      sections: [
        {
          title: 'What Problem Does Caching Solve?',
          body: 'In almost every app — Instagram, Amazon, YouTube — a tiny fraction of data gets viewed over and over again. Millions of people check the same trending video or product price. Asking the main database to recalculate or look up that exact same answer millions of times wastes time and overwhelms the database.'
        },
        {
          title: 'How a Cache Works in 3 Steps',
          bullets: [
            '1. Check the shortcut first: When you ask for a page or item, the system checks the fast "shortcut memory" (the cache).',
            '2. Cache Hit (fast path): If the answer is there, return it immediately. Done in milliseconds.',
            '3. Cache Miss (slow path): If it is not there, fetch it from the main database, save a copy in the shortcut memory for next time, and return it.'
          ]
        },
        {
          title: 'The Only Two Catches (Even Non-Engineers Understand These)',
          bullets: [
            'Limited space: Your kitchen counter cannot hold the entire grocery store. When it gets full, you have to throw out the least-used items to make room.',
            'Stale information: If the grocery store changes the price of milk, the sticker you wrote down on your fridge is now outdated until you update or throw it away.'
          ]
        }
      ],
      callout: {
        type: 'tip',
        title: 'One-Sentence Mental Model',
        text: 'Caching is remembering the answer to an expensive question so you do not have to do the work twice — at the cost of extra memory and the risk of remembering an old answer.'
      }
    },

    intern: {
      headline: 'Memory Hierarchy, Cache Hits, and TTL',
      analogy:
        'Think of your computer as a pyramid of storage: tiny & blazingly fast at the top (CPU registers, L1/L2 cache, RAM), massive & slower at the bottom (NVMe SSD, spinning HDD, remote network storage).',
      sections: [
        {
          title: 'Why Locality Makes Caching Work',
          bullets: [
            'Temporal Locality: Data accessed recently is very likely to be accessed again soon (e.g., a user loading their profile on every page click).',
            'Spatial Locality: Data near recently accessed data is likely to be needed next (e.g., loading page 1 of a feed predicts page 2).',
            'The 80/20 Rule (Zipfian Distribution): In real web traffic, ~20% of keys often generate ~80% of all read requests.'
          ]
        },
        {
          title: 'Where Caches Live in a Web Application',
          bullets: [
            'Browser / Client Cache: Stores images, JS, and API responses on the user’s device via HTTP headers (Cache-Control, ETag).',
            'CDN (Edge Cache): Geographically close servers (Cloudflare, CloudFront) serving static assets and cacheable API responses.',
            'Application / Distributed Cache: Dedicated in-memory servers like Redis or Memcached sitting between your API servers and your database.',
            'Database Internal Cache: Buffer pools (e.g., Postgres shared_buffers, InnoDB Buffer Pool) that keep hot disk pages in RAM.'
          ]
        },
        {
          title: 'Core Vocabulary You Must Know',
          bullets: [
            'Cache Hit Ratio = Hits / (Hits + Misses). Healthy read-heavy systems usually aim for 90%–99%.',
            'TTL (Time To Live): An expiration timer on a cached key (e.g., 300 seconds). After expiry, the next request fetches fresh data.',
            'Eviction: Removing existing keys when cache RAM is full, even if their TTL has not expired.'
          ]
        }
      ],
      code: `// Minimal Cache-Aside Pseudocode (Intern Level)
async function getProduct(productId) {
  const key = \`product:\${productId}\`;

  // 1. Try cache first (sub-millisecond)
  const cached = await redis.get(key);
  if (cached) return JSON.parse(cached);

  // 2. Cache miss -> query primary database
  const product = await db.query("SELECT * FROM products WHERE id = $1", [productId]);

  // 3. Store in cache with a 5-minute TTL
  if (product) {
    await redis.set(key, JSON.stringify(product), { EX: 300 });
  }
  return product;
}`,
      callout: {
        type: 'ddia',
        title: 'System Design Primer Rule of Thumb',
        text: 'Reading 1 MB sequentially from RAM takes ~250 microseconds; reading from an SSD takes ~1 millisecond; a round trip across a datacenter takes ~0.5 ms; across continents takes ~150 ms. Always know your order-of-magnitude latency numbers.'
      }
    },

    junior: {
      headline: 'Read/Write Strategies, Eviction Policies & Redis vs Memcached',
      analogy:
        'Knowing "use a cache" is like saying "use a database." At Junior level, you choose HOW data enters the cache, HOW it stays updated, and WHICH keys get kicked out when memory fills up.',
      sections: [
        {
          title: 'The 5 Caching Patterns (System Design Primer Core)',
          bullets: [
            'Cache-Aside (Lazy Loading): App checks cache; on miss, app reads DB and populates cache. Most common in industry. Only requested data is cached, so memory is not wasted — but first request is always a slow miss.',
            'Read-Through: App always talks to the cache; the cache library itself fetches from DB on a miss. Cleaner app code, same cold-start penalty.',
            'Write-Through: App writes to cache, and cache synchronously writes to DB before returning. Data in cache is never stale, but every write pays 2x latency and caches data that may never be read.',
            'Write-Back (Write-Behind): App writes only to cache and returns immediately; cache asynchronously flushes to DB in batches. Blazing fast writes, but risks data loss if the cache node crashes before flushing.',
            'Write-Around: Writes go directly to DB, bypassing the cache. Avoids flooding the cache with write-once/rarely-read data (e.g., logs), paired with Cache-Aside on reads.'
          ]
        },
        {
          title: 'Eviction Policies (When RAM Hits 100%)',
          bullets: [
            'LRU (Least Recently Used): Evicts the key untouched for the longest time. Great default for general web workloads. (Classic DSA tie-in: HashMap + Doubly Linked List -> O(1) get/put.)',
            'LFU (Least Frequently Used): Evicts keys with the lowest access count. Better when a one-time batch scan would otherwise flush out hot keys in LRU.',
            'FIFO / Random: Simple and low-overhead, occasionally used when access patterns are uniform.',
            'Volatile-TTL: Evicts keys with the shortest remaining expiration time first.'
          ]
        },
        {
          title: 'Redis vs Memcached — How to Choose',
          bullets: [
            'Choose Memcached when: You only need a simple, multi-threaded, high-throughput key-value string cache with minimal memory overhead per key.',
            'Choose Redis when: You need rich data structures (Sorted Sets for leaderboards, Hashes, Lists, Streams, HyperLogLog), optional persistence (RDB/AOF), Lua scripting for atomic operations, or Pub/Sub.'
          ]
        }
      ],
      callout: {
        type: 'warn',
        title: 'Classic Junior Bug: Caching Nulls vs Not Caching Nulls',
        text: 'If a user requests a non-existent ID (product:9999999), and you do not cache the "not found" result, every repeated request hits the database. Fix: cache a short-TTL sentinel value (e.g., "__NULL__" for 30–60s) or place a Bloom Filter in front.'
      }
    },

    senior: {
      headline: 'Failure Modes, Invalidation, Consistency & Sharding',
      analogy:
        'A cache is an optimization — until your traffic grows so large that your database CANNOT survive without it. At Senior level, you design for what happens when the cache fails, gets flooded, or disagrees with the database.',
      sections: [
        {
          title: 'The 4 Production Cache Failure Modes (Must Know for Interviews)',
          bullets: [
            '1. Cache Stampede (Thundering Herd): A popular key expires and 5,000 concurrent requests miss simultaneously, all hammering the DB to recompute the same value. Mitigations: Request coalescing (Go singleflight / per-key mutex), probabilistic early expiration (XFetch), or background refresh-ahead.',
            '2. Cache Avalanche: Thousands of keys expire at the exact same second (or a cache shard crashes), causing a massive spike of DB traffic that triggers cascading failure. Mitigations: Add random jitter to TTLs (e.g., 300s + rand(0, 60s)), circuit breakers, and multi-tier caching.',
            '3. Cache Penetration: Malicious or buggy traffic queries random keys that do not exist in cache OR database (e.g., user_id = -1). Mitigations: Input validation, Bloom Filter in front of cache, and caching negative ("null") responses with short TTL.',
            '4. Hot Key Problem: One viral celebrity key (e.g., Taylor Swift’s profile) receives 500k QPS and saturates a single Redis shard’s CPU/NIC even though the rest of the cluster is idle. Mitigations: Local L1 in-process cache (short 1–5s TTL) on app servers, or key salting/replication (key#1..key#N) across shards.'
          ]
        },
        {
          title: 'Cache Invalidation & The Dual-Write Race Condition (DDIA Core)',
          body: 'Updating the DB and then updating the cache is NOT atomic. Consider two concurrent writes: Request A writes v1 to DB, Request B writes v2 to DB, Request B updates cache to v2, then slow Request A overwrites cache with v1. Now the cache is permanently stale until TTL expires!',
          bullets: [
            'Rule 1: Delete (invalidate) the cache key after DB commit rather than overwriting it — deleting is idempotent and avoids out-of-order value overwrites.',
            'Rule 2 (Best Practice from DDIA Ch. 11): Use Change Data Capture (CDC) such as Debezium tailing the database WAL/binlog into Kafka, with a consumer that invalidates or updates the cache in exact commit order. This eliminates dual-write races completely.',
            'Rule 3: Always set a finite TTL as a safety net — never rely solely on explicit invalidation.'
          ]
        },
        {
          title: 'Scaling Beyond One Node: Consistent Hashing',
          body: 'When your dataset exceeds one machine’s RAM (e.g., 500 GB working set), you shard across N cache nodes. Naive `hash(key) % N` remaps ~90% of keys whenever a node is added or crashes — causing an instant Cache Avalanche. Consistent Hashing with Virtual Nodes (vnodes) places both nodes and keys on a hash ring so adding/removing a node only remaps ~1/N of the keys.'
        }
      ],
      code: `// Request Coalescing (Singleflight) to Prevent Cache Stampede
const inflight = new Map(); // key -> Promise

async function getWithSingleflight(key, fetchFromDB) {
  const cached = await redis.get(key);
  if (cached) return JSON.parse(cached);

  // If another request is already fetching this key, piggyback on it!
  if (inflight.has(key)) {
    return inflight.get(key);
  }

  const promise = (async () => {
    try {
      const value = await fetchFromDB();
      const jitter = Math.floor(Math.random() * 60); // prevent avalanche
      await redis.set(key, JSON.stringify(value), { EX: 300 + jitter });
      return value;
    } finally {
      inflight.delete(key);
    }
  })();

  inflight.set(key, promise);
  return promise;
}`,
      callout: {
        type: 'ddia',
        title: 'DDIA Insight: A Cache Is a Derived Data System',
        text: 'Martin Kleppmann frames caches as materialized derived views of a System of Record (the database). Whenever you maintain derived state, you must explicitly decide your consistency guarantee: is eventual consistency acceptable, or do users need Read-Your-Own-Writes (e.g., after editing their own profile)?'
      }
    },

    staff: {
      headline: 'Multi-Region Topology, Facebook Memcache Architecture & Economics',
      analogy:
        'At Staff level, caching is no longer a component — it is a distributed infrastructure tier with tail-latency amplification, cross-region replication hazards, memory allocator physics, and multi-million-dollar DRAM cost curves.',
      sections: [
        {
          title: 'Lessons from "Scaling Memcache at Facebook" (NSDI 2013)',
          bullets: [
            'Leases (Solving Both Stale Sets & Thundering Herds): On a cache miss, Memcache issues a 64-bit lease token to the client. If an invalidation arrives before the client writes back, the lease is invalidated and the stale `set` is rejected. Memcache also throttles lease issuance (e.g., 1 lease per 10s per key), telling other callers to wait briefly instead of stampeding the DB.',
            'Gutter Pools (Surviving Cache Node Failure): Instead of immediately rehashing keys when a Memcache server dies (which shifts load and risks cascading failure), clients route misses for the dead node to a dedicated small "Gutter" pool (~1% of fleet) with short TTLs. This absorbs the shock without overloading the database.',
            'Regional Pools & Replication: Separate high-churn keys from low-churn/large-value keys into isolated pools so noisy workloads do not evict valuable long-lived objects. Across regions, invalidate secondary-region caches via a replication stream (McSqueal / CDC) ONLY after the DB replica has applied the write — preventing a client in Region B from reading stale data from a lagging local DB replica and caching it.'
          ]
        },
        {
          title: 'Tail Latency Amplification & Fan-Out (The All-Get Trap)',
          body: 'Suppose rendering a homepage fetches 100 keys in parallel across 20 cache shards. Even if a single shard has a 99th-percentile latency of 5 ms (1% chance of being slow), the probability that at least ONE of 20 shards is slow is 1 - (0.99)^20 = 18.2%! Staff engineers mitigate this via hedged requests, request batching/pipelining (MGET), connection pooling, and keeping TCP/UDP congestion windows tuned.'
        },
        {
          title: 'Hardware Economics & Hybrid DRAM + NVMe Caches',
          bullets: [
            'DRAM is expensive (~10x–20x the cost per GB of NVMe SSD). At petabyte scale, pure RAM caching is financially unsustainable.',
            'Modern systems (Meta’s CacheLib, Twitter’s Pelikan/Segcache, Redis Enterprise Flash) use tiered caching: hot working set in DRAM, warm items on local NVMe SSD, cold data in the database.',
            'Watch out for memory fragmentation: Slab allocators (Memcached) suffer slab calcification when object size distributions shift; jemalloc (Redis) can still fragment under high churn — monitor `mem_fragmentation_ratio`.'
          ]
        },
        {
          title: 'Staff-Level Judgment: When NOT to Add a Cache',
          bullets: [
            'Do not add a distributed cache to mask an unindexed SQL query or an N+1 ORM bug — fix the root cause first.',
            'Avoid caching strongly consistent financial balances or inventory counts unless you use atomic in-cache reservations with strict reconciliation.',
            'Remember operational tax: every cache introduces a second failure domain, cold-start capacity risk (can your DB survive a cold cache restart?), and subtle staleness bugs.'
          ]
        }
      ],
      callout: {
        type: 'tip',
        title: 'The Cold-Cache Survival Question (Staff Signal)',
        text: 'In a Staff interview, proactively ask: "If our entire cache cluster restarts at peak traffic, can the database survive the cold-start storm?" If not, your cache is no longer an optimization — it is a hard availability dependency, and you must design warm-up pipelines, load shedding, or multi-region failover.'
      }
    }
  },

  designPattern: {
    patternName: 'Distributed Look-Aside & Tiered Caching Pattern',
    category: 'Performance, Scalability & Read-Offload Architecture Pattern',
    context:
      'A read-heavy distributed service (read:write ratio >= 10:1) serves latency-sensitive traffic backed by a durable System of Record (SQL/NoSQL database) or expensive downstream computation. Direct database reads cannot meet p99 latency SLAs (< 50 ms) or cost-effectively absorb peak QPS.',
    problem:
      'How do you reduce end-to-end read latency by 10x–100x and shield the primary datastore from read overload without introducing unbounded data staleness, cascading failures on cache misses, or silent data loss?',
    forces: [
      'Latency vs. Freshness: Serving from memory is sub-millisecond, but any copy of data lags behind the source of truth.',
      'Memory Cost vs. Hit Ratio: Higher hit ratios require larger working sets in expensive RAM.',
      'Simplicity vs. Consistency: Application-managed invalidation is simple to start but vulnerable to dual-write race conditions under concurrency.',
      'Availability Coupling: Once traffic exceeds primary DB capacity, a cache outage becomes a total site outage.'
    ],
    solution:
      'Introduce a tiered caching layer (optional tiny in-process L1 cache + horizontally sharded L2 distributed cache like Redis/Memcached via Consistent Hashing) governed by explicit read/write policies, bounded TTLs with jitter, singleflight stampede protection, and WAL/CDC-driven invalidation for mutation-sensitive keys.',
    consequences: {
      benefits: [
        'Dramatic latency reduction: p99 drops from tens/hundreds of milliseconds to < 5 ms.',
        'Database offload: 90%–99% of read QPS never reaches the primary datastore, deferring costly DB sharding.',
        'Cost efficiency: Stateless compute + RAM cache nodes scale horizontally far more cheaply than primary relational databases.'
      ],
      liabilities: [
        'Eventual consistency window: Users may briefly see stale data unless Read-Your-Writes routing or synchronous invalidation is implemented.',
        'New failure modes: Must actively guard against Cache Stampede, Avalanche, Penetration, and Hot Keys.',
        'Operational complexity: Requires hit-ratio telemetry, eviction alerting, memory fragmentation monitoring, and cold-start drills.'
      ]
    },
    antiPatterns: [
      {
        name: 'The "Cache Everything" Anti-Pattern',
        desc: 'Caching write-heavy or unique keys (e.g., one-time search queries) wastes RAM, thrashes LRU, and evicts genuinely hot keys.'
      },
      {
        name: 'Infinite TTL Without CDC',
        desc: 'Relying solely on app-level `redis.del()` after DB updates guarantees permanent drift whenever a process crashes between DB commit and cache delete.'
      },
      {
        name: 'Unbounded Cache-as-Primary-DB',
        desc: 'Storing irreplaceable user state only in an in-memory cache with eviction enabled leads to silent data loss under memory pressure.'
      }
    ],
    realWorldExamples: [
      'Meta / Facebook: TAO + Memcache (leases, gutter pools, regional invalidation via McRouter).',
      'Twitter / X: Timeline service caches pre-computed home timelines in Redis clusters for sub-10ms feed loads.',
      'Netflix: EVCache (Memcached-based distributed cache across AWS availability zones) serving tens of millions of ops/sec.'
    ]
  },

  simulatorPatterns: [
    {
      id: 'cache-aside',
      name: 'Cache-Aside (Lazy)',
      bestFor: 'General read-heavy apps (profiles, catalogs, feeds)',
      nodes: {
        app: 'Orchestrates Cache + DB',
        cache: 'Populated on read miss',
        db: 'Source of truth'
      },
      steps: [
        'App checks Cache for key `user:42`.',
        'On HIT: Cache returns value in ~0.5 ms. Database is untouched.',
        'On MISS: App queries DB (~15 ms), writes result into Cache with `TTL + jitter`, then returns value.',
        'On WRITE: App updates DB first, then DELETES `user:42` from Cache (avoiding stale overwrite races).'
      ],
      tradeoff: 'Best memory efficiency (only caches requested keys) and resilient if cache dies. Downside: first read is always a miss; slight staleness window possible.'
    },
    {
      id: 'write-through',
      name: 'Write-Through',
      bestFor: 'Read-after-write consistency (user settings, sessions)',
      nodes: {
        app: 'Writes to Cache only',
        cache: 'Sync-writes to DB',
        db: 'Always in sync'
      },
      steps: [
        'App writes `user:42 = {plan: "pro"}` to the Cache layer.',
        'Cache synchronously writes the update to the Database.',
        'Once DB confirms commit, Cache updates its own memory and returns ACK to App.',
        'Subsequent reads hit the Cache immediately with zero staleness.'
      ],
      tradeoff: 'Strong consistency between cache and DB; no cold-miss after writes. Downside: 2x write latency and caches data that may never be read.'
    },
    {
      id: 'write-back',
      name: 'Write-Back (Write-Behind)',
      bestFor: 'Write-heavy counters (video views, likes, telemetry)',
      nodes: {
        app: 'Fast write to Cache',
        cache: 'Buffers & batch-flushes',
        db: 'Async batched writes'
      },
      steps: [
        'App increments `video:99:views` in Cache and receives immediate ACK (< 1 ms).',
        'Cache coalesces 10,000 increments in memory into a single counter value.',
        'Background worker asynchronously flushes batched updates to DB every N seconds.',
        'DB write IOPS drop by 100x–1000x.'
      ],
      tradeoff: 'Extreme write throughput and lowest write latency. Downside: Risk of data loss if cache node crashes before flushing to DB.'
    },
    {
      id: 'write-around',
      name: 'Write-Around',
      bestFor: 'Write-once / rarely-read data (logs, audit trails, bulk imports)',
      nodes: {
        app: 'Writes directly to DB',
        cache: 'Bypassed on write',
        db: 'Receives all writes'
      },
      steps: [
        'App writes new record directly to the Database, bypassing the Cache.',
        'Cache memory is preserved for genuinely hot keys (no cache pollution).',
        'If a written item IS later requested, a Cache-Aside read loads it on demand.'
      ],
      tradeoff: 'Prevents write bursts from evicting hot keys. Downside: reading recently written data incurs a cache miss.'
    }
  ],

  tradeoffMatrix: [
    {
      strategy: 'Cache-Aside',
      readLatency: 'Fast on hit; slow on first miss',
      writeLatency: 'Fast (DB + async del)',
      consistency: 'Eventual (bounded by TTL / CDC)',
      durability: 'High (DB is written first)',
      bestUseCase: '90% of web services (products, profiles, feeds)'
    },
    {
      strategy: 'Read-Through',
      readLatency: 'Fast on hit; slow on first miss',
      writeLatency: 'Depends on write policy',
      consistency: 'Eventual',
      durability: 'High',
      bestUseCase: 'When you want clean app code via a caching proxy/library'
    },
    {
      strategy: 'Write-Through',
      readLatency: 'Always fast for written keys',
      writeLatency: 'Slower (Cache + DB sync)',
      consistency: 'Strong (Cache & DB match)',
      durability: 'High',
      bestUseCase: 'Configs, user settings, fraud rules read right after write'
    },
    {
      strategy: 'Write-Back',
      readLatency: 'Always fast',
      writeLatency: 'Fastest (< 1 ms)',
      consistency: 'Cache is ahead of DB',
      durability: 'Risk of loss on crash',
      bestUseCase: 'View counts, likes, gaming scores, IoT telemetry'
    },
    {
      strategy: 'Write-Around',
      readLatency: 'Miss on recently written data',
      writeLatency: 'Normal (DB only)',
      consistency: 'Stale if key was already cached',
      durability: 'High',
      bestUseCase: 'Bulk imports, chat archives, audit logs'
    }
  ],

  capacityMath: {
    scenario: 'Interview Sizing Example: Caching User Profiles for 50M Daily Active Users (DAU)',
    steps: [
      '1. Working Set (80/20 rule): Cache the top 20% of 50M daily active users = 10M hot profiles.',
      '2. Entry Size: Average JSON profile ≈ 1 KB + Redis key/pointer overhead (~100 B) ≈ 1.1 KB.',
      '3. Raw RAM Needed: 10,000,000 × 1.1 KB ≈ 11 GB.',
      '4. Safety Headroom: Add 2x for memory fragmentation, replication buffers, and peak growth → ~22–30 GB usable RAM.',
      '5. Cluster Sizing: A single 64 GB node fits it, so for High Availability + zero-downtime failover, provision 2 shards × 32 GB (or 3 shards × 16 GB) with 1 replica per shard.'
    ]
  },

  interviewPlaybook: {
    scripts: [
      {
        level: 'Junior Bar',
        prompt: 'How would you speed up this read-heavy endpoint?',
        answer:
          '"Since reads outnumber writes 50:1, I will place Redis in front of Postgres using Cache-Aside with a 5-minute TTL and LRU eviction. On writes, I will update Postgres and invalidate the Redis key so stale reads stay bounded."'
      },
      {
        level: 'Senior Bar',
        prompt: 'What happens when a celebrity profile expires during peak traffic?',
        answer:
          '"That triggers a Cache Stampede. I would add request coalescing (singleflight) on app servers so only one request queries the DB per key per instance, add random jitter to TTLs to prevent synchronized avalanches, and if a single key exceeds one shard’s QPS limit, layer a 2-second in-process L1 cache on the API tier."'
      },
      {
        level: 'Staff Bar',
        prompt: 'How do you keep caches consistent across 3 regions without dual-write bugs?',
        answer:
          '"I would avoid app-level dual writes entirely and treat the cache as a derived view fed by CDC (Debezium tailing Postgres WAL into Kafka). Regional consumers invalidate local cache clusters only after the regional DB replica passes the commit LSN — preventing a stale replica from repopulating the cache. I would also size a Gutter pool or load-shedding policy so a cold cache restart cannot take down the primary database."'
      }
    ],
    traps: [
      {
        question: 'Trap 1: "Should we update the cache or delete the cache on a database write?"',
        answer:
          'Prefer DELETE (invalidate) over UPDATE. Concurrent updates can arrive out of order and leave an older value stuck in the cache. Deleting is idempotent, and lazy reloading avoids caching data nobody reads.'
      },
      {
        question: 'Trap 2: "Why not just set Redis maxmemory-policy to noeviction?"',
        answer:
          'If you use `noeviction` on a cache, writes will start throwing OOM errors as soon as RAM fills up, breaking your app. For pure caches, use `allkeys-lru` or `allkeys-lfu`. Only use `noeviction` when Redis is acting as a primary datastore or durable queue.'
      },
      {
        question: 'Trap 3: "Redis is single-threaded — does that mean it is slow?"',
        answer:
          'No! Because operations are in-memory and non-blocking (epoll/kqueue I/O multiplexing), a single Redis core easily handles 100k+ ops/sec. The real danger is O(N) commands like `KEYS *`, `SMEMBERS` on huge sets, or huge Lua scripts that block the single event loop and spike p99 latency for every other client.'
      }
    ]
  },

  githubRepos: [
    {
      name: 'donnemartin/system-design-primer',
      url: 'https://github.com/donnemartin/system-design-primer#cache',
      tag: 'Core Reference',
      description: 'The canonical open-source System Design guide — direct link to the Caching, Latency Numbers, and CDN chapters.'
    },
    {
      name: 'codecrafters-io/build-your-own-x',
      url: 'https://github.com/codecrafters-io/build-your-own-x',
      tag: 'Hands-On Build',
      description: 'Build your own Redis server, key-value store, and database from scratch to deeply internalize sockets, RESP protocol, and eviction.'
    },
    {
      name: 'karanpratapsingh/system-design',
      url: 'https://github.com/karanpratapsingh/system-design',
      tag: 'Structured Course',
      description: 'Clean, diagram-rich system design notes covering caching strategies, consistent hashing, and distributed architecture.'
    },
    {
      name: 'checkcheckzz/system-design-interview',
      url: 'https://github.com/checkcheckzz/system-design-interview',
      tag: 'Engineering Blogs',
      description: 'Curated real-world architecture papers & blog posts (including Facebook Memcache, Netflix EVCache, Instagram & Twitter caching).'
    }
  ],

  drills: [
    {
      id: 'drill-1',
      difficulty: 'Junior → Senior',
      title: 'Drill 1: Implement an O(1) Thread-Safe LRU Cache with TTL',
      prompt:
        'Design and code an in-memory cache supporting `get(key)` and `put(key, value, ttlMs)` in O(1) time. Ensure expired entries are never returned and do not leak memory indefinitely.',
      hints: [
        'Use a HashMap + Doubly Linked List for O(1) recency tracking.',
        'Combine lazy expiration (check `expiresAt` on `get`) with periodic background sampling (just like Redis!).'
      ],
      solution:
        'Core trick: Lazy expiration alone leaks memory if an expired key is never read again. Redis solves this by sampling 20 random keys with TTL every 100ms; if >25% are expired, it repeats immediately. For concurrency in Java/Go, either shard the map into 16–64 segments (striped locking) to reduce lock contention or use a single-writer event loop.'
    },
    {
      id: 'drill-2',
      difficulty: 'Senior',
      title: 'Drill 2: Diagnose & Fix a Midnight Cache Avalanche',
      prompt:
        'Every day at 00:00 UTC, your e-commerce homepage API latency jumps from 12 ms to 8 seconds and Postgres CPU hits 100% for 4 minutes. Logs show a daily cron job pre-warms 50,000 product keys at midnight with `TTL = 86400`. How do you fix it?',
      hints: [
        'Why are all 50,000 keys expiring simultaneously?',
        'How do you prevent both synchronized expiry AND thundering herds per hot key?'
      ],
      solution:
        '1. Add randomized TTL jitter: `EX = 86400 + rand(0, 3600)` so expirations spread smoothly over an hour.\n2. Replace hard expiry with Refresh-Ahead / Stale-While-Revalidate: serve the slightly stale value while 1 background worker refreshes it.\n3. Add singleflight request coalescing on the API tier so at most 1 DB query runs per key per server.'
    },
    {
      id: 'drill-3',
      difficulty: 'Senior → Staff',
      title: 'Drill 3: Design Caching for a Flash-Sale Inventory Counter',
      prompt:
        'You have 1,000 limited-edition sneakers going on sale at 10:00 AM with 200,000 concurrent buyers. Should you use Cache-Aside? How do you avoid overselling while surviving the traffic spike?',
      hints: [
        'Cache-Aside is eventually consistent — two buyers could read stock=1 and both buy.',
        'Think about atomic Redis Lua scripts + async order persistence.'
      ],
      solution:
        'Do NOT use Cache-Aside for stock decrement. Instead:\n1. Pre-load `stock:sku_123 = 1000` into Redis before the drop.\n2. Use an atomic Redis Lua script (`if tonumber(redis.call("GET", k)) > 0 then return redis.call("DECR", k) else return -1 end`) to reserve inventory in < 1 ms without overselling.\n3. Push successful reservations to Kafka/SQS for durable order creation in Postgres.\n4. Reject the other 199,000 requests immediately at the Redis/Edge layer so Postgres never sees the spike.'
    },
    {
      id: 'drill-4',
      difficulty: 'Staff',
      title: 'Drill 4: Back-of-the-Envelope Redis Sizing & Hot-Key Defense',
      prompt:
        'A news site has 20M articles (avg 4 KB metadata). Peak traffic is 300k QPS, and during breaking news a single article receives 120k QPS. Size the cache cluster and prevent the single breaking-news article from melting a Redis shard.',
      hints: [
        'One Redis shard typically caps out around 80k–100k QPS depending on payload size and NIC.',
        '20% hot working set = 4M articles × 4 KB.'
      ],
      solution:
        'Sizing: 4M hot articles × ~4.2 KB ≈ 16.8 GB raw → ~35 GB with headroom (e.g., 3 primaries × 16 GB + 3 replicas).\nHot-Key Defense: 120k QPS on 1 key will saturate a single Redis shard (4 KB × 120k = 480 MB/s ≈ 3.8 Gbps!). Fix by adding a tiny in-process L1 cache (e.g., 5-second TTL, 1,000 max entries) on each stateless API server, or CDN edge caching (`Cache-Control: s-maxage=10, stale-while-revalidate=30`). With 100 API servers and a 5s L1 cache, Redis only sees 100 / 5 = 20 QPS instead of 120,000 QPS!'
    }
  ],

  ankiDeck: [
    {
      id: 'anki-1',
      level: 'Intern',
      tag: 'Must Remember · Latency',
      front: 'What are the 5 rough latency buckets every system designer should know?',
      back: '1. RAM: ~100 ns\n2. Same-DC Network / Redis: ~0.5–1 ms\n3. SSD / Indexed DB: ~1–10 ms\n4. Heavy SQL Join / HDD Seek: ~20–150 ms\n5. Cross-Continent Network: ~150 ms'
    },
    {
      id: 'anki-2',
      level: 'Junior',
      tag: 'Must Remember · Patterns',
      front: 'Cache-Aside vs Write-Through vs Write-Back: when do you pick each?',
      back: '• Cache-Aside: Default for 90% of read-heavy apps (lazy loads only requested keys).\n• Write-Through: Need strong read-after-write consistency (pays 2x write latency).\n• Write-Back: Extreme write throughput like view counters (risks data loss on cache crash).'
    },
    {
      id: 'anki-3',
      level: 'Senior',
      tag: 'Must Remember · Consistency',
      front: 'After updating the database, should you UPDATE the cache or DELETE the cache key? Why?',
      back: 'DELETE (invalidate) the key. Concurrent writes can finish out of order and leave an older value stuck in the cache if you overwrite. Deleting is idempotent, and for zero dual-write races, use CDC (Debezium tailing DB WAL).'
    },
    {
      id: 'anki-4',
      level: 'Senior',
      tag: 'Must Remember · Failure Modes',
      front: 'Distinguish Cache Stampede, Cache Avalanche, and Cache Penetration in one line each.',
      back: '• Stampede (Thundering Herd): 1 hot key expires → thousands of concurrent DB misses (fix: singleflight / mutex / early refresh).\n• Avalanche: Many keys expire at once or a shard dies (fix: TTL + random jitter).\n• Penetration: Queries for non-existent keys bypass cache & DB (fix: Bloom Filter + cache short-TTL nulls).'
    },
    {
      id: 'anki-5',
      level: 'Senior',
      tag: 'Must Remember · Scaling',
      front: 'Why is Consistent Hashing with Virtual Nodes used for distributed cache sharding instead of hash(key) % N?',
      back: 'With hash(key) % N, adding or losing 1 node remaps ~90% of keys and triggers a Cache Avalanche. Consistent Hashing only remaps ~1/N of keys, and Virtual Nodes prevent uneven data/load distribution across shards.'
    },
    {
      id: 'anki-6',
      level: 'Senior',
      tag: 'Must Remember · Hot Keys',
      front: 'A single viral key gets 150k QPS and melts one Redis shard. How do you fix it?',
      back: 'Layer a tiny in-process L1 cache (e.g., 2–5s TTL) on each stateless API server, or replicate/salt the key across shards (`key#1..key#N`) and read randomly. CDN edge caching also absorbs public hot keys.'
    },
    {
      id: 'anki-7',
      level: 'Staff',
      tag: 'Must Remember · Facebook Memcache',
      front: 'What two problems do Memcache Leases solve in Facebook’s architecture?',
      back: '1. Stale Sets: A 64-bit lease token is invalidated if a DB write occurs before the client fills the cache, rejecting stale writes.\n2. Thundering Herds: Memcache throttles lease issuance (e.g., 1 per 10s per key), telling other clients to back off briefly.'
    },
    {
      id: 'anki-8',
      level: 'Staff',
      tag: 'Must Remember · Availability',
      front: 'What is the "Cold-Cache Survival Question" every Staff engineer asks?',
      back: '"If our entire cache cluster restarts at peak traffic, can the primary database survive the cold-start storm?" If not, the cache is a hard availability dependency requiring warm-up pipelines, Gutter pools, or load shedding.'
    }
  ],

  quiz: [
    {
      id: 'q1',
      level: 'Junior',
      question: 'You are building a real-time video view counter receiving 50,000 increments/sec. Losing 1–2 seconds of counts on a rare crash is acceptable. Which caching pattern fits best?',
      options: [
        'Write-Through',
        'Write-Back (Write-Behind)',
        'Write-Around',
        'Cache-Aside with no TTL'
      ],
      correctIndex: 1,
      explanation: 'Write-Back buffers and coalesces thousands of increments in RAM and flushes batched totals asynchronously to the DB, cutting write IOPS by 100x–1000x while trading a small durability window.'
    },
    {
      id: 'q2',
      level: 'Senior',
      question: 'Every morning at 6:00 AM, 100,000 pre-warmed homepage keys expire at the exact same second and crash your Postgres primary. What is this failure mode and the simplest primary fix?',
      options: [
        'Cache Penetration — add a Bloom Filter',
        'Cache Avalanche — add random jitter to TTLs',
        'Hot Key — switch from Redis to Memcached',
        'Dual-Write Race — switch to Write-Through'
      ],
      correctIndex: 1,
      explanation: 'Synchronized mass expiration is a Cache Avalanche. Adding random jitter (e.g., `TTL = base + rand(0, 15 min)`) spreads expirations smoothly over time so the DB never sees a cliff.'
    },
    {
      id: 'q3',
      level: 'Senior',
      question: 'Attackers are flooding `/api/users/{random_nonexistent_id}` with millions of fake IDs, bypassing Redis and pegging your database CPU at 100%. What is the best defense?',
      options: [
        'Increase Redis maxmemory and switch to LFU eviction',
        'Place a Bloom Filter in front of the cache and/or cache negative ("null") results with a short TTL',
        'Enable Write-Back caching on the user table',
        'Use Consistent Hashing with more virtual nodes'
      ],
      correctIndex: 1,
      explanation: 'This is Cache Penetration. A Bloom Filter rejects non-existent keys in O(1) memory before they hit DB, and caching short-TTL null sentinels stops repeated misses on the same invalid IDs.'
    },
    {
      id: 'q4',
      level: 'Senior',
      question: 'Why does DDIA recommend Change Data Capture (CDC) over application-level `db.update()` + `redis.set()`?',
      options: [
        'CDC makes Redis faster than RAM',
        'App-level dual writes are not atomic — crashes or out-of-order concurrent requests can leave the cache permanently stale',
        'Redis does not support the SET command from application servers',
        'CDC eliminates the need for TTLs and eviction policies'
      ],
      correctIndex: 1,
      explanation: 'Tailing the database WAL/binlog via CDC (e.g., Debezium → Kafka → cache consumer) applies invalidations in exact commit order and survives app crashes between DB write and cache update.'
    },
    {
      id: 'q5',
      level: 'Junior',
      question: 'What happens if you configure a pure Redis cache with `maxmemory-policy noeviction`?',
      options: [
        'Redis automatically evicts the least recently used keys',
        'Redis spills older keys to SSD automatically',
        'Once RAM is full, every new write/SET fails with an OOM error',
        'Redis restarts and clears all keys'
      ],
      correctIndex: 2,
      explanation: '`noeviction` refuses new writes when memory hits the limit. For pure caches, always use an eviction policy like `allkeys-lru` or `allkeys-lfu`.'
    },
    {
      id: 'q6',
      level: 'Staff',
      question: 'Your homepage fans out to 20 cache shards in parallel. Each shard has a 99th-percentile latency of 5 ms (1% chance of being slow). Roughly what % of homepage requests will experience a slow shard?',
      options: [
        '1% — the average stays the same',
        '~5%',
        '~18% (tail latency amplification)',
        '50%'
      ],
      correctIndex: 2,
      explanation: 'Because the page waits for the slowest of 20 calls, P(at least 1 slow) = 1 - (0.99)^20 ≈ 18.2%. This is tail-latency amplification, mitigated via batching (MGET), hedged requests, or reducing fan-out.'
    }
  ],

  ste100: {
    definedTerms: [
      { term: 'Cache', definition: 'Fast temporary memory that stores copies of frequently used data.' },
      { term: 'Database', definition: 'Permanent storage that holds the primary copy of all data.' },
      { term: 'TTL (Time To Live)', definition: 'A timer that deletes a stored key after a set number of seconds.' },
      { term: 'Eviction', definition: 'The automatic removal of stored keys when cache memory becomes full.' },
      { term: 'Shard', definition: 'One server that stores a subset of all cache keys.' },
      { term: 'CDC (Change Data Capture)', definition: 'A system that reads database commit logs and sends each change as an event.' }
    ],
    pass1: {
      title: 'Core Function of a Cache',
      summary: 'A cache stores frequent answers in fast memory. It reduces read time and lowers database load.',
      sections: [
        {
          heading: 'Why You Use a Cache',
          text: 'Most users request the same small set of items. The database reads from disk and takes milliseconds. The cache reads from RAM and responds in microseconds.'
        },
        {
          heading: 'Basic Read Procedure',
          steps: [
            'The application receives a read request for a key.',
            'The application checks the cache first.',
            'If the key exists (cache hit), the cache returns the value immediately.',
            'If the key does not exist (cache miss), the application reads the database.',
            'The application stores the result in the cache with a TTL.',
            'The application returns the result to the user.'
          ]
        },
        {
          heading: 'Core Limits',
          rules: [
            'RAM has less capacity than disk storage. The cache cannot hold all data.',
            'A cached copy becomes stale when the database changes.',
            'Set a finite TTL on every cached key to limit staleness.'
          ]
        }
      ]
    },
    pass2: {
      title: 'Production Patterns and Failure Control',
      summary: 'Select the write pattern that matches your workload. Add controls to prevent database overload during cache failures.',
      sections: [
        {
          heading: 'Write Strategy Selection',
          rules: [
            'Use Cache-Aside for general read-heavy services. Load keys only on a read miss.',
            'Use Write-Through when reads must see the latest write immediately. Accept higher write latency.',
            'Use Write-Back for high-volume counters. Accept the risk of data loss if a cache server fails.',
            'Use Write-Around for write-once data such as logs. Do not fill cache memory with unread data.'
          ]
        },
        {
          heading: 'Safe Invalidation Procedure',
          steps: [
            'Write the new value to the database first.',
            'Wait for the database commit to succeed.',
            'Delete the old key from the cache. Do not overwrite the key directly.',
            'For strict commit order, use CDC to read the database log and delete stale keys.'
          ]
        },
        {
          heading: 'Four Failure Modes and Fixes',
          rules: [
            'Cache Stampede: One popular key expires and many requests hit the database. Use a singleflight lock so one request refreshes the key.',
            'Cache Avalanche: Many keys expire at the same second. Add random jitter to every TTL.',
            'Cache Penetration: Requests ask for keys that do not exist. Use a Bloom Filter or cache a short-TTL null value.',
            'Hot Key: One key overloads a single shard. Add a small local cache on each application server.'
          ]
        }
      ]
    },
    pass3: {
      title: 'Interview Design and Sizing Procedure',
      summary: 'Follow a fixed sequence in an interview. Justify the cache with numbers, state the invalidation plan, and identify one failure mode.',
      sections: [
        {
          heading: 'Whiteboard Checklist',
          steps: [
            'Confirm the read-to-write ratio. Add a cache when reads exceed writes by 10:1 or more.',
            'Calculate working-set RAM: multiply the top 20% of active keys by average item size.',
            'Multiply the raw RAM estimate by 2 for memory overhead and growth headroom.',
            'State the eviction policy explicitly. Use allkeys-lru or allkeys-lfu for pure caches.',
            'Explain how a write invalidates the cache (delete after commit, or CDC).'
          ]
        },
        {
          heading: 'Clear Tradeoff Statements',
          rules: [
            'State the freshness window: "Users can see stale profile data for up to 5 minutes."',
            'State the consistency boundary: "Do not use Cache-Aside for payment balances or stock counts."',
            'State the scaling plan: "Use Consistent Hashing with virtual nodes to shard across Redis servers."'
          ]
        }
      ]
    },
    pass4: {
      title: 'Large-Scale Topology and Cost Control',
      summary: 'At large scale, treat the cache as a critical availability tier. Control tail latency, cross-region drift, and RAM cost.',
      sections: [
        {
          heading: 'Multi-Region and Failure Isolation',
          rules: [
            'Use Lease tokens (Facebook Memcache model) to block stale cache writes and throttle concurrent misses.',
            'Route misses from a failed shard to a small Gutter pool. Do not rehash all traffic onto the database.',
            'In secondary regions, invalidate the local cache only after the local database replica applies the write.'
          ]
        },
        {
          heading: 'Tail Latency and Hardware Economics',
          rules: [
            'Parallel calls to 20 shards amplify tail latency: 1 - (0.99)^20 = 18.2% slow requests.',
            'Use batched MGET calls and connection pools to reduce network round-trips.',
            'Use tiered DRAM + NVMe caches (such as CacheLib) when working-set RAM cost becomes too high.'
          ]
        },
        {
          heading: 'When Not to Add a Cache',
          rules: [
            'Do not add a cache to hide a missing database index or an N+1 query bug.',
            'Always verify if the primary database can survive a full cold-cache restart at peak traffic.'
          ]
        }
      ]
    }
  }
};
