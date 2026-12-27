export const MODULE8A_TOPICS = {
  'case-url-shortener': {
    id: 'case-url-shortener',
    category: '8. End-to-End Interview Case Studies',
    title: 'Design a URL Shortener (TinyURL / Bitly)',
    subtitle:
      'Master the canonical read-heavy system design interview: Base62 encoding, distributed ID generation, 301 vs 302 redirects, multi-tier caching, and multi-region click analytics at 100k+ redirects/sec.',
    readingTime: '22 min',
    sources: [
      'System Design Primer — Design Pastebin / TinyURL',
      'Alex Xu — System Design Interview Vol. 1 Ch. 8 (URL Shortener)',
      'DDIA Ch. 6 & 7 — Partitioning, Sequence Generators & Uniqueness Constraints'
    ],
    goals: [
      {
        label: 'Understand',
        text: 'How long URLs map to compact 7-character Base62 keys and why the workload is overwhelmingly read-heavy (100:1).'
      },
      {
        label: 'Talk Tradeoffs',
        text: 'Compare Hash+Collision vs Counter/Range-Based ID generation, and HTTP 301 (Permanent) vs 302 (Temporary) redirects.'
      },
      {
        label: 'Pass Interviews',
        text: 'Calculate 5-year storage, QPS, and cache RAM on the whiteboard, and eliminate single points of failure in ID generation.'
      },
      {
        label: 'Apply in Production',
        text: 'Handle custom aliases, link expiration, abuse/phishing scanning, and asynchronous click-stream analytics without slowing redirects.'
      }
    ],

    levels: {
      layman: {
        headline: 'A Coat-Check Ticket for Web Links',
        analogy:
          'When you hand a bulky winter coat to a coat-check attendant, they hang it on a numbered hook and give you a tiny paper ticket like "A7b2". Later, anyone who hands in "A7b2" gets pointed straight to that exact coat. A URL shortener does the same for ugly 200-character web addresses.',
        sections: [
          {
            title: 'Why Do URL Shorteners Exist?',
            body: 'Modern URLs are packed with tracking tags, session IDs, and deeply nested folder paths. Short links fit cleanly in SMS messages, social posts, and QR codes — and let link creators track how many people clicked without changing the destination website.'
          },
          {
            title: 'How a Short Link Works in 3 Steps',
            bullets: [
              '1. Create (Shorten): You paste a long URL. The service invents a unique short code like `bit.ly/3xK9pQ2` and saves the pair `(3xK9pQ2 -> long URL)` in its ledger.',
              '2. Lookup: When someone clicks `bit.ly/3xK9pQ2`, the service checks its fast memory first, then its database, to find the matching long URL.',
              '3. Redirect: The service replies to the browser: "Go to this long address instead." The browser jumps there automatically in milliseconds.'
            ]
          },
          {
            title: 'Why It Is Harder Than It Looks',
            bullets: [
              'No duplicates: Two different websites must never accidentally receive the same short code.',
              'Extreme speed: Millions of people click viral links every second, so lookups must happen in a few milliseconds.',
              'Never run out: Even with billions of links created over decades, the short codes must stay short (around 7 characters).'
            ]
          }
        ],
        callout: {
          type: 'tip',
          title: 'One-Sentence Mental Model',
          text: 'A URL shortener is a globally distributed, read-heavy key-value lookup table wrapped in an HTTP redirector.'
        }
      },

      intern: {
        headline: 'Base62 Encoding, HTTP 301 vs 302, and API Design',
        analogy:
          'Think of Base62 like a car license plate: using 0–9, a–z, and A–Z gives 62 choices per character, so just 7 characters can uniquely label 3.5 trillion cars — far more than all URLs you will create in a century.',
        sections: [
          {
            title: 'Core REST API Contract',
            bullets: [
              'POST /api/v1/urls — Body: `{ longUrl, customAlias?, expiresAt? }`. Returns `201 Created` with `{ shortUrl, code }`.',
              'GET /{shortCode} — Looks up `shortCode` and responds with HTTP `301` or `302` plus a `Location: <longUrl>` header.',
              'Why 7 Base62 characters? `62^7 = 3,521,614,606,208` (~3.5 trillion). At 100M new URLs/day (~36.5B/year), 7 characters last nearly 100 years.'
            ]
          },
          {
            title: 'The Classic Interview Question: HTTP 301 vs 302',
            bullets: [
              'HTTP 301 (Moved Permanently): The browser caches the redirect locally. Future clicks bypass your server entirely — lower server load and faster for repeat users, BUT you lose click analytics.',
              'HTTP 302 (Found / Temporary): The browser asks your server on every click. Slightly higher load on your servers, BUT you get accurate click counts, A/B testing, and the ability to update or disable a malicious link.'
            ]
          }
        ],
        code: `// Minimal Base62 Encoder (Intern Level)
const ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';

function encodeBase62(num) {
  if (num === 0) return ALPHABET[0];
  let result = '';
  while (num > 0) {
    result = ALPHABET[num % 62] + result;
    num = Math.floor(num / 62);
  }
  return result;
}
// encodeBase62(100000000000) -> "1L9zO9O" (7 chars)`,
        callout: {
          type: 'warn',
          title: 'Do Not Use Base64 for URLs',
          text: 'Standard Base64 includes `+`, `/`, and `=` padding, which break URL path parsing and require percent-encoding. Stick to Base62 (`0-9a-zA-Z`) for clean, human-safe short codes.'
        }
      },

      junior: {
        headline: 'ID Generation Strategies, Schema Design & Caching',
        analogy:
          'Assigning short codes across 50 web servers is like 50 ticket booths selling seats to the same concert: either each booth picks a random seat and checks if it is taken (hashing), or headquarters hands each booth a pre-allocated block of 1,000 seat numbers (range allocation).',
        sections: [
          {
            title: 'Strategy 1: Hash + Truncate vs. Strategy 2: Distributed ID + Base62',
            bullets: [
              'Hash + Truncate (MD5/SHA-256 first 7 chars): Stateless and deterministic, but collisions happen (Birthday Paradox) requiring a DB uniqueness check and retry loop (`append salt -> rehash`).',
              'Distributed ID + Base62 (Snowflake or Range Allocator): Zero collisions by construction! Every generated 64-bit integer is guaranteed unique, so Base62-encoding it never needs a DB read-before-write.',
              'Security Note on Sequential IDs: Plain auto-increment (`1, 2, 3...`) leaks business volume and lets scrapers enumerate every link. Fix by obfuscating via a Feistel cipher / XOR permutation (bijective, zero collisions) or using a randomized Key Generation Service (KGS).'
            ]
          },
          {
            title: 'Database Choice & Caching Architecture',
            bullets: [
              'Data model is a pure key-value mapping (`short_code -> long_url, user_id, created_at, expires_at`) with no complex joins — ideal for DynamoDB, Cassandra, or sharded PostgreSQL.',
              'Read:Write ratio is typically 100:1. Place a Redis/Memcached cluster in front of the DB using Cache-Aside with LRU eviction (caching the top 20% hot links absorbs >80% of redirects).'
            ]
          }
        ],
        callout: {
          type: 'tip',
          title: 'How to Handle Custom Aliases',
          text: 'Store custom aliases in the exact same `short_code` primary key namespace, enforced by a conditional write (`PutItem` with `attribute_not_exists(short_code)` in DynamoDB or `UNIQUE` constraint in SQL). Never generate auto-codes that overlap reserved words like `api`, `admin`, or `login`.'
        }
      },

      senior: {
        headline: 'Zero-Contention ID Ranges, Write Scaling & Async Analytics',
        analogy:
          'Asking a central database for `NEXT_VAL` on every single URL creation is like making every cashier walk to the bank vault for one penny at a time. Instead, give each cashier a roll of 10,000 coins in memory.',
        sections: [
          {
            title: 'Scaling ID Generation with ZooKeeper / etcd Range Allocation',
            body: 'Each stateless app server requests a 1-million-ID range (e.g., `1,000,000 – 1,999,999`) from a coordination service (ZooKeeper/etcd) or a tiny DB counter table via atomic `UPDATE ranges SET next_start = next_start + 1000000`. The server hands out IDs locally in RAM with zero network calls per write. If a server crashes mid-range, losing unused IDs is completely harmless given a 3.5-trillion keyspace.'
          },
          {
            title: 'Decoupling Redirects from Click Analytics',
            bullets: [
              'Never write click metrics synchronously to the primary DB on `GET /{code}` — that turns a 2 ms read into a write-heavy bottleneck.',
              'Instead, emit a lightweight click event (`short_code, timestamp, referrer, geo_ip, user_agent`) asynchronously into Kafka / Kinesis from the redirect tier.',
              'A stream processor (Flink / Spark Streaming) aggregates counts in tumbling windows and writes rolled-up stats to ClickHouse / Pinot / Cassandra.'
            ]
          },
          {
            title: 'Defending Against Abuse & Cache Penetration',
            bullets: [
              'Cache Penetration: Bots scanning random 7-char codes will miss Redis and hammer the DB. Protect with a Bloom Filter (or negative-caching `404` responses for 60s).',
              'Expiration: Use lazy deletion on read (if `now > expires_at`, return `410 Gone` and delete) combined with background TTL cleanup (native DynamoDB TTL or periodic sweep).'
            ]
          }
        ],
        code: `// High-Throughput Redirect Handler with Cache-Aside + Async Analytics
async function handleRedirect(req, res) {
  const code = req.params.code;
  if (!/^[0-9a-zA-Z]{4,16}$/.test(code)) return res.status(400).end();

  // 1. Check Redis L2 cache (and optional L1 in-process cache for viral links)
  let record = await cache.get(\`url:\${code}\`);
  if (record === '__404__') return res.status(404).end();

  if (!record) {
    record = await db.getByShortCode(code);
    if (!record) {
      await cache.set(\`url:\${code}\`, '__404__', { EX: 60 }); // stop penetration
      return res.status(404).end();
    }
    await cache.set(\`url:\${code}\`, JSON.stringify(record), { EX: 86400 + rand(3600) });
  } else {
    record = JSON.parse(record);
  }

  if (record.expiresAt && Date.now() > record.expiresAt) return res.status(410).end();

  // 2. Fire-and-forget click event (never block the redirect!)
  kafkaProducer.emitAsync('url-clicks', { code, ts: Date.now(), ip: req.ip });

  // 3. 302 preserves analytics & revocation control
  return res.redirect(302, record.longUrl);
}`,
        callout: {
          type: 'ddia',
          title: 'DDIA Insight: Idempotent Writes vs. Deduplication',
          text: 'Should two users shortening the same long URL get the same short code? Usually NO! Returning a distinct short code per user allows per-user analytics, independent expiration, and avoids a costly reverse-index lookup (`long_url -> short_code`) on every write.'
        }
      },

      staff: {
        headline: 'Multi-Region Active-Active Redirects, Edge Workers & Phishing Defense',
        analogy:
          'At global scale, a user in Tokyo clicking a link created in Virginia should never cross the Pacific Ocean for a 150 ms round trip — the redirect should terminate at a CDN edge node 5 ms away.',
        sections: [
          {
            title: 'Active-Active Multi-Region Topology & Global Keyspaces',
            bullets: [
              'Partition the 64-bit ID space by Region ID (e.g., 4 bits for region prefix or disjoint ZooKeeper ranges per region) so US-East, EU-West, and AP-Northeast generate globally unique codes with ZERO cross-region coordination.',
              'Replicate `short_code -> long_url` asynchronously via DynamoDB Global Tables or Cassandra multi-DC replication. Because short codes are immutable once created (except revocation), conflict resolution is trivial (no update-update races).',
              'For extreme p99 latency (< 10 ms globally), push hot mappings to Edge KV stores (Cloudflare Workers KV / Fastly Compute) so viral redirects terminate at the CDN PoP without touching origin.'
            ]
          },
          {
            title: 'Trust, Safety & Instant Malware Revocation',
            bullets: [
              'URL shorteners are prime targets for phishing and spam. Run an async link-scanner pipeline (Google Safe Browsing API, ML classifier) on new URLs and maintain a fast global blocklist synced to the edge.',
              'Because HTTP 301 is cached indefinitely by browsers, security teams strongly prefer HTTP 302 (or 307) with short `Cache-Control: max-age=60` so compromised links can be killed globally within a minute.'
            ]
          },
          {
            title: 'Hot-Key Viral Link Protection',
            body: 'When a Super Bowl commercial displays a single short link, 500k clicks/sec hit one key (`url:sb2026`). A single Redis shard will saturate its NIC. Layer a 5-second in-process L1 cache on stateless redirect servers plus CDN edge caching (`s-maxage=30`) so origin and Redis see < 100 QPS.'
          }
        ],
        callout: {
          type: 'tip',
          title: 'Staff Interview Signal: Immutable Data Simplifies Multi-Region',
          text: 'Point out that URL mappings are append-only (write-once, read-many). Append-only data eliminates most distributed consensus headaches: you can run active-active writes across regions with disjoint ID ranges and asynchronous replication without needing Paxos/Raft on the write path.'
        }
      }
    },

    designPattern: {
      patternName: 'Read-Heavy Key-Value Redirector with Disjoint Range ID Allocation',
      category: 'High-Throughput Read-Offload & Distributed Key Generation Pattern',
      context:
        'A globally accessed web service must generate billions of short, collision-free aliases for arbitrary URLs and resolve them via HTTP redirects at 100k+ QPS with single-digit millisecond latency.',
      problem:
        'How do you generate globally unique, compact, non-predictable short codes without a centralized database bottleneck while serving 100:1 read traffic at ultra-low latency and capturing click analytics?',
      forces: [
        'Uniqueness vs. Write Latency: Checking a global index on every write adds a round trip and contention.',
        'Browser Caching (301) vs. Observability & Control (302): Caching at the client reduces server cost but blinds analytics and prevents link revocation.',
        'Shortness vs. Predictability: Short sequential integers are compact but leak volume and invite enumeration scraping.',
        'Redirect Speed vs. Analytics Accuracy: Synchronous click logging degrades p99 redirect latency.'
      ],
      solution:
        'Allocate disjoint numeric ID ranges to stateless app nodes via ZooKeeper/etcd, obfuscate IDs via a bijective permutation before Base62 encoding, persist to a horizontally partitioned KV store, serve reads through Edge CDN + L1/L2 Redis cache, and stream click events asynchronously to Kafka for OLAP aggregation.',
      consequences: {
        benefits: [
          'Zero-collision writes with no read-before-write DB check.',
          'Sub-10ms p99 redirect latency via multi-tier caching and immutable mappings.',
          'Active-active multi-region write scalability with zero cross-region locks.'
        ],
        liabilities: [
          'Crashed app servers waste their remaining in-memory ID range (acceptable with 3.5T keyspace).',
          'Eventual consistency across regions means a link clicked in EU 50 ms after creation in US may briefly 404 unless routed or retried.',
          'Requires dedicated anti-abuse and phishing scanning infrastructure.'
        ]
      },
      antiPatterns: [
        {
          name: 'Single Auto-Increment DB Column',
          desc: 'Funneling all URL creations through one MySQL `AUTO_INCREMENT` primary creates a write bottleneck, a single point of failure, and sequential enumerable links.'
        },
        {
          name: 'Synchronous Click-Counter Updates in SQL',
          desc: 'Running `UPDATE urls SET clicks = clicks + 1` on every redirect turns a read-heavy service into a hot-row lock contention disaster on viral links.'
        },
        {
          name: 'Reverse-Indexing Long URLs for Global Deduplication',
          desc: 'Checking whether a 2 KB `long_url` already exists forces a massive secondary index and breaks per-user ownership and expiration semantics.'
        }
      ],
      realWorldExamples: [
        'Bitly: High-throughput redirector with global edge routing, custom domains, and real-time click-stream analytics.',
        'TinyURL & Rebrandly: Custom alias namespaces paired with 301/302 configurable redirect policies.',
        'Twitter (t.co): Mandatory link-wrapping redirector focused on malware/phishing interstitial defense and click telemetry.'
      ]
    },

    simulatorPatterns: [
      {
        id: 'range-base62',
        name: 'Range Allocator + Base62 (Recommended)',
        bestFor: 'High-scale, collision-free, active-active multi-region shorteners',
        nodes: {
          app: 'In-memory ID range + Base62',
          cache: 'Redis L2 + L1 viral cache',
          db: 'DynamoDB / Cassandra KV'
        },
        steps: [
          'App server leases a 1M-ID block from ZooKeeper/etcd on startup.',
          'On POST /urls: increment local counter, apply Feistel/XOR shuffle, Base62-encode to 7 chars, write to DB.',
          'On GET /{code}: check L1/Redis cache (~1 ms); on miss, fetch from DB and populate cache.',
          'Emit click event asynchronously to Kafka and return HTTP 302.'
        ],
        tradeoff: 'Zero collisions, zero coordination on the write hot-path, and trivial multi-region scaling. Minor downside: unused IDs in a crashed node’s range are discarded.'
      },
      {
        id: 'hash-truncate',
        name: 'MD5/SHA-256 Hash + Collision Retry',
        bestFor: 'Simple stateless prototypes without a coordinator service',
        nodes: {
          app: 'Hashes longUrl -> 7 chars',
          cache: 'Redis Cache-Aside',
          db: 'SQL/NoSQL with UNIQUE key'
        },
        steps: [
          'App computes `Base62(MD5(longUrl))` and takes the first 7 characters.',
          'App attempts a conditional insert (`INSERT ... ON CONFLICT DO NOTHING`).',
          'If collision occurs, append a random salt/counter to `longUrl` and re-hash until unique.',
          'Reads follow standard Cache-Aside.'
        ],
        tradeoff: 'No ZooKeeper or ID service needed. Downside: requires a DB uniqueness check/retry loop on writes and collision probability grows as the table fills.'
      },
      {
        id: 'kgs-pool',
        name: 'Pre-Generated Key Generation Service (KGS)',
        bestFor: 'Randomized, non-sequential keys with strict unpredictability',
        nodes: {
          app: 'Fetches batch of unused keys',
          cache: 'KGS RAM queue + Redis',
          db: 'Unused/Used Key DB + URL DB'
        },
        steps: [
          'Offline workers pre-generate millions of random 7-char Base62 keys into an `unused_keys` store.',
          'KGS loads batches into memory and marks them `used` atomically before handing batches to app servers.',
          'App servers pop a key from local memory on POST /urls and write the mapping to the URL DB.'
        ],
        tradeoff: 'Truly random keys with zero runtime collisions. Downside: extra operational complexity maintaining KGS high availability and two key tables.'
      }
    ],

    tradeoffMatrix: [
      {
        strategy: 'Range Allocator + Base62',
        readLatency: '< 5 ms (Cached)',
        writeLatency: '5–15 ms (1 DB write)',
        consistency: 'Strong uniqueness via disjoint ranges',
        durability: 'High (NoSQL/SQL)',
        bestUseCase: 'Production scale (100M+ URLs/day, multi-region)'
      },
      {
        strategy: 'Hash + Truncate + Retry',
        readLatency: '< 5 ms (Cached)',
        writeLatency: '10–30 ms (check + retries)',
        consistency: 'Strong via DB UNIQUE constraint',
        durability: 'High',
        bestUseCase: 'Small-to-medium apps avoiding extra coordinator infra'
      },
      {
        strategy: 'Pre-Generated KGS',
        readLatency: '< 5 ms (Cached)',
        writeLatency: '5–15 ms (1 DB write)',
        consistency: 'Strong (atomic batch lease)',
        durability: 'High (unused keys lost on crash)',
        bestUseCase: 'When cryptographically random short codes are required'
      },
      {
        strategy: 'Edge KV + 302 Redirects',
        readLatency: '2–10 ms globally (CDN PoP)',
        writeLatency: '15–40 ms + async edge sync',
        consistency: 'Eventual at edge (seconds)',
        durability: 'High (Origin DB)',
        bestUseCase: 'Global viral traffic (Bitly / t.co scale)'
      }
    ],

    capacityMath: {
      scenario: '100M new URLs/day, 100:1 read:write ratio, 5-year retention',
      steps: [
        '1. Write QPS: 100,000,000 / 86,400 ≈ 1,160 writes/sec (Peak 3x ≈ 3,500 writes/sec).',
        '2. Read QPS (100:1): 1,160 × 100 ≈ 116,000 redirects/sec (Peak 3x ≈ 350,000 QPS).',
        '3. 5-Year Storage: 100M/day × 365 × 5 ≈ 182.5 Billion URLs. At ~500 bytes/record (code + long URL + metadata) ≈ 91 TB raw (~273 TB with 3x replication).',
        '4. Keyspace Check: 62^7 ≈ 3.52 Trillion keys — 182.5B uses only ~5% of 7-char Base62 space.',
        '5. Cache RAM (80/20 Rule): Daily reads = 10B; assume top 20% of daily active URLs (~20M hot links) × 500 B ≈ 10 GB raw → ~30 GB Redis cluster with headroom & replicas.'
      ]
    },

    interviewPlaybook: {
      scripts: [
        {
          level: 'Junior Bar',
          prompt: 'Walk me through how you shorten a URL and redirect users.',
          answer:
            '"I’ll expose POST /urls and GET /{code}. To generate 7-character codes from 62^7 (~3.5T) combinations, I’ll Base62-encode a unique ID and store `code -> long_url` in DynamoDB with Redis Cache-Aside in front since reads outnumber writes 100:1. I’ll return HTTP 302 so we can track clicks and revoke malicious links."'
        },
        {
          level: 'Senior Bar',
          prompt: 'How do you scale ID generation and click analytics without bottlenecks?',
          answer:
            '"Instead of a central auto-increment DB or hashing with collision retries, each stateless app server leases a 1M-ID block from ZooKeeper/etcd and shuffles IDs with a bijective Feistel cipher before Base62 encoding — zero collisions and non-enumerable codes. For analytics, redirects stay read-only and emit async click events to Kafka for Flink/ClickHouse aggregation. I’ll also add a Bloom Filter or short-TTL 404 caching to block cache penetration."'
        },
        {
          level: 'Staff Bar',
          prompt: 'How do you take this global active-active with < 15 ms p99 latency?',
          answer:
            '"Because URL mappings are immutable, we partition the 64-bit ID space by region prefix so US, EU, and AP generate globally unique codes with zero cross-region coordination, backed by DynamoDB Global Tables. Hot viral links are served directly from CDN Edge KV with a 5-second L1 cache on origin servers to absorb Super Bowl-level hot keys. Security runs an async Safe Browsing scanner synced to an edge blocklist, enabled by using 302 with short edge cache TTLs."'
        }
      ],
      traps: [
        {
          question: 'Trap 1: "Why not just use HTTP 301 for everything to save server costs?"',
          answer:
            'Browsers cache 301 permanently. You permanently lose click analytics, cannot run A/B destination tests, and cannot revoke or redirect a link if it later turns out to be a phishing site.'
        },
        {
          question: 'Trap 2: "If two users shorten the same URL, should we return the same short code?"',
          answer:
            'Usually no. Deduplicating requires an expensive reverse index on 2 KB URL strings, mixes analytics across different campaigns/users, and complicates per-user TTLs or link deletion.'
        },
        {
          question: 'Trap 3: "Does Base62-encoding an auto-increment counter have a security issue?"',
          answer:
            'Yes! Sequential codes (`0000001`, `0000002`) let competitors track your exact daily signup/link volume and let scrapers trivially crawl every private/unlisted short link. Always apply a bijective permutation (Feistel/XOR) or use randomized KGS keys.'
        }
      ]
    },

    githubRepos: [
      {
        name: 'donnemartin/system-design-primer',
        url: 'https://github.com/donnemartin/system-design-primer/blob/master/solutions/system_design/pastebin/README.md',
        tag: 'Canonical Design',
        description: 'Classic Pastebin / URL Shortener architecture walkthrough with capacity math, Base62 encoding, and caching tiers.'
      },
      {
        name: 'dubinc/dub',
        url: 'https://github.com/dubinc/dub',
        tag: 'Production OSS',
        description: 'Open-source modern link management infrastructure (Bitly alternative) using Edge middleware, Redis, and Tinybird/ClickHouse analytics.'
      },
      {
        name: 'thedevs-network/kutt',
        url: 'https://github.com/thedevs-network/kutt',
        tag: 'Full-Stack Reference',
        description: 'Clean, production-tested open-source URL shortener with custom domains, rate limiting, and Redis caching.'
      }
    ],

    drills: [
      {
        id: 'drill-url-1',
        difficulty: 'Junior → Senior',
        title: 'Drill 1: Prevent Enumeration Without Collisions',
        prompt:
          'Your URL shortener uses ZooKeeper range allocation (`1, 2, 3...`) + Base62, and security flagged that competitors can scrape all links sequentially. How do you make short codes look random while keeping 0% collision probability and zero extra DB lookups?',
        hints: [
          'What mathematical property guarantees two distinct inputs never map to the same output?',
          'Look up bijective functions: Feistel networks or modular multiplicative inverses.'
        ],
        solution:
          'Apply a 3-round Feistel cipher (or `Skip32` / Format-Preserving Encryption / `(id * PRIME) mod 62^7` where `gcd(PRIME, 62^7) = 1`) over the 41-bit integer space before Base62 encoding. Because the mapping is a bijection (1-to-1 and onto), every unique counter produces a unique, seemingly random 7-char code with zero DB checks.'
      },
      {
        id: 'drill-url-2',
        difficulty: 'Senior',
        title: 'Drill 2: Survive a Viral Super Bowl Link',
        prompt:
          'A single short link `sho.rt/bowl26` is aired on TV and immediately receives 600,000 redirects/sec. Your Redis cluster has 10 shards, each capable of 80k QPS. What breaks, and how do you fix it?',
        hints: [
          'All 600k QPS hash to the exact same Redis shard.',
          'What layers sit in front of Redis?'
        ],
        solution:
          'One Redis shard melts under 600k QPS (Hot Key problem). Fix with two layers:\n1. CDN Edge Caching: Return `Cache-Control: public, s-maxage=30` on 302 redirects (or use Edge KV) so Cloudflare/CloudFront absorbs 99.9% of traffic.\n2. Origin L1 Cache: Add a 5-second in-process LRU cache (e.g., 10,000 hot keys) on every stateless redirect server. With 100 servers, Redis sees at most 100 / 5 = 20 QPS.'
      },
      {
        id: 'drill-url-3',
        difficulty: 'Senior → Staff',
        title: 'Drill 3: Design Custom Alias + Expiring Links Safely',
        prompt:
          'Users can request custom aliases (`sho.rt/my-resume`) with a 24-hour TTL. After expiration, can another user claim `my-resume`? What race conditions happen if you reuse expired aliases?',
        hints: [
          'Think about stale browser 301 caches, CDN caches, and security/phishing hijacking.',
          'What happens if User A shares `sho.rt/my-resume` in a PDF and User B hijacks it 25 hours later?'
        ],
        solution:
          '1. Security: Allowing immediate alias reuse creates a link-hijacking vulnerability (User B redirects User A’s old links to malware). Enforce either no reuse or a long quarantine period (e.g., 1 year).\n2. Concurrency: Use conditional writes (`INSERT` or DynamoDB `ConditionExpression: attribute_not_exists(code) OR expires_at < :now`) so two users racing for the same alias cannot both succeed.'
      }
    ],

    ankiDeck: [
      {
        id: 'anki-url-1',
        level: 'Intern',
        tag: 'Must Remember · Math',
        front: 'How many unique URLs can a 7-character Base62 code represent, and why Base62 instead of Base64?',
        back: '`62^7 ≈ 3.52 trillion` unique codes. Base62 (`0-9, a-z, A-Z`) avoids `+`, `/`, and `=` from Base64 which break URL paths and require escaping.'
      },
      {
        id: 'anki-url-2',
        level: 'Junior',
        tag: 'Must Remember · HTTP',
        front: 'HTTP 301 vs HTTP 302 in a URL shortener: what is the core tradeoff?',
        back: '• 301 (Permanent): Browser caches redirect → lower server load, NO click analytics, hard to revoke.\n• 302 (Temporary): Browser hits server every time → accurate click analytics & instant malware revocation, higher server/CDN load.'
      },
      {
        id: 'anki-url-3',
        level: 'Senior',
        tag: 'Must Remember · ID Gen',
        front: 'Why is ZooKeeper/etcd range allocation preferred over MD5 hashing or DB AUTO_INCREMENT?',
        back: 'Zero collisions (unlike hashing), zero DB contention on the write hot-path (unlike AUTO_INCREMENT), and trivial active-active multi-region scaling using disjoint ID ranges.'
      },
      {
        id: 'anki-url-4',
        level: 'Senior',
        tag: 'Must Remember · Analytics',
        front: 'How should click analytics be recorded without slowing down redirects?',
        back: 'Never update a SQL counter synchronously. Emit a fire-and-forget click event from the redirect tier into Kafka/Kinesis, and aggregate asynchronously via Flink/Spark into ClickHouse or Pinot.'
      },
      {
        id: 'anki-url-5',
        level: 'Staff',
        tag: 'Must Remember · Security',
        front: 'How do you prevent sequential Base62 short codes from being enumerated by scrapers?',
        back: 'Pass the sequential counter through a bijective permutation (e.g., 3-round Feistel cipher or format-preserving encryption) before Base62 encoding. Preserves 0% collision rate while appearing random.'
      }
    ],

    quiz: [
      {
        id: 'q-url-1',
        level: 'Junior',
        question: 'Your product manager requires real-time click analytics and the ability to disable phishing links within 1 minute. Which HTTP status code should `GET /{shortCode}` return?',
        options: [
          'HTTP 200 OK with a JavaScript redirect',
          'HTTP 301 Moved Permanently',
          'HTTP 302 Found (Temporary Redirect)',
          'HTTP 304 Not Modified'
        ],
        correctIndex: 2,
        explanation: 'HTTP 302 tells browsers not to permanently cache the redirect, ensuring clicks hit your servers/CDN for analytics and allowing rapid link revocation.'
      },
      {
        id: 'q-url-2',
        level: 'Senior',
        question: 'Which approach generates globally unique short codes across 3 active-active regions with zero cross-region network calls on the write path?',
        options: [
          'A single primary Postgres table with `SERIAL` auto-increment',
          'Hashing `longUrl` with MD5 and querying all 3 regions for collisions',
          'Disjoint numeric ID ranges (or region-prefixed Snowflake IDs) + bijective shuffle + Base62',
          'Using a single global Redis `INCR` instance in US-East'
        ],
        correctIndex: 2,
        explanation: 'Disjoint ID ranges or region-prefixed 64-bit IDs guarantee mathematical uniqueness locally in RAM without cross-region locks or DB read-before-write checks.'
      },
      {
        id: 'q-url-3',
        level: 'Senior',
        question: 'Bots are requesting millions of random non-existent 7-character codes per minute, causing 100% cache misses and overloading DynamoDB. What is the best mitigation?',
        options: [
          'Switch from HTTP 302 to HTTP 301',
          'Add a Bloom Filter in front of the cache and/or cache negative 404 responses with a short TTL',
          'Increase the short code length from 7 to 12 characters',
          'Switch Redis eviction policy to `noeviction`'
        ],
        correctIndex: 1,
        explanation: 'This is Cache Penetration. A Bloom Filter rejects non-existent codes in memory before they reach the DB, and short-TTL negative caching blocks repeated lookups of the same invalid codes.'
      },
      {
        id: 'q-url-4',
        level: 'Staff',
        question: 'Why do most large-scale URL shorteners avoid deduplicating identical `longUrl` submissions across different users?',
        options: [
          'Base62 cannot encode duplicate strings',
          'It requires an expensive reverse index on long URLs and breaks per-user analytics, custom expiration, and independent link deletion',
          'HTTP 302 forbids two short codes from pointing to the same destination',
          'DynamoDB does not support storing duplicate values'
        ],
        correctIndex: 1,
        explanation: 'Allowing each creation to get its own short code avoids a massive secondary index on 2 KB URLs and cleanly isolates ownership, TTLs, and campaign analytics.'
      }
    ],

    ste100: {
      definedTerms: [
        { term: 'Short Code', definition: 'A unique 7-character string that identifies one long URL.' },
        { term: 'Base62', definition: 'An encoding alphabet that uses digits 0-9, lowercase a-z, and uppercase A-Z.' },
        { term: 'HTTP 301', definition: 'A permanent redirect status code that browsers cache locally.' },
        { term: 'HTTP 302', definition: 'A temporary redirect status code that makes browsers ask the server on each click.' },
        { term: 'Range Allocator', definition: 'A coordinator that assigns non-overlapping numeric ID blocks to application servers.' },
        { term: 'Bloom Filter', definition: 'A compact memory structure that rejects keys that do not exist.' },
        { term: 'Edge KV', definition: 'A key-value store that runs on CDN servers near users.' }
      ],
      pass1: {
        title: 'Core Function of a URL Shortener',
        summary: 'A URL shortener maps long web addresses to short codes. It handles many more reads than writes.',
        sections: [
          {
            heading: 'Why You Use a URL Shortener',
            text: 'Long URLs break in messages and QR codes. A shortener creates a 7-character Base62 code. Base62 provides 3.5 trillion unique codes.'
          },
          {
            heading: 'Basic Redirect Procedure',
            steps: [
              'The user clicks the short link in a browser.',
              'The redirect service checks the cache for the short code.',
              'If the code exists in the cache, the service reads the long URL.',
              'If the code is missing, the service reads the database and fills the cache.',
              'The service returns an HTTP 302 response with the Location header.',
              'The browser opens the long URL.'
            ]
          },
          {
            heading: 'Core Redirect Rules',
            rules: [
              'Use Base62 instead of Base64 to avoid special URL characters.',
              'Use HTTP 301 to save server load when analytics are not needed.',
              'Use HTTP 302 when you need click counts and fast link revocation.'
            ]
          }
        ]
      },
      pass2: {
        title: 'ID Generation, Caching, and Click Analytics',
        summary: 'Prevent write bottlenecks with disjoint ID ranges. Keep redirects fast by moving analytics off the read path.',
        sections: [
          {
            heading: 'ID Generation Strategy',
            rules: [
              'Use a Range Allocator to give each server a block of 1 million IDs.',
              'Increment the local counter in RAM to avoid database locks on writes.',
              'Shuffle each integer with a bijective Feistel cipher before Base62 encoding.',
              'Do not use plain auto-increment IDs because scrapers can guess sequential links.'
            ]
          },
          {
            heading: 'Safe Write and Analytics Procedure',
            steps: [
              'The server takes the next ID from its local memory block.',
              'The server encodes the shuffled ID into a 7-character Base62 string.',
              'The server writes the short code and long URL to the key-value store.',
              'On each redirect, the server sends a click event to Kafka asynchronously.',
              'Stream workers aggregate click counts and write totals to an analytics store.'
            ]
          },
          {
            heading: 'Abuse and Cache Protection',
            rules: [
              'Place a Bloom Filter or short-TTL 404 cache in front of the database.',
              'Check the expiration timestamp on read and return HTTP 410 for expired links.',
              'Do not update SQL click counters synchronously during a redirect.'
            ]
          }
        ]
      },
      pass3: {
        title: 'Interview Design and Sizing Procedure',
        summary: 'Calculate QPS, 5-year storage, and cache RAM early. Explain ID uniqueness, redirect codes, and analytics separation.',
        sections: [
          {
            heading: 'Whiteboard Checklist',
            steps: [
              'Define POST /api/v1/urls and GET /{shortCode} as the core API.',
              'Calculate write QPS and read QPS using a 100:1 read-to-write ratio.',
              'Compute 5-year storage from daily new URLs and average 500-byte records.',
              'Size Redis RAM for the top 20% active daily links with replication headroom.',
              'Show how Range Allocation removes collisions and how Kafka decouples analytics.'
            ]
          },
          {
            heading: 'Clear Tradeoff Statements',
            rules: [
              'State the redirect choice: "We use HTTP 302 to keep click tracking and instant revocation."',
              'State the deduplication choice: "We give each user a distinct short code for isolated analytics."',
              'State the storage choice: "We use a key-value store because lookups use only the primary key."'
            ]
          }
        ]
      },
      pass4: {
        title: 'Global Multi-Region Scale and Trust Controls',
        summary: 'URL mappings are write-once data. Use that property to run active-active regions and edge redirects safely.',
        sections: [
          {
            heading: 'Multi-Region and Viral Hot Keys',
            rules: [
              'Assign disjoint ID ranges per region so regions create unique codes without coordination.',
              'Replicate immutable mappings across regions with asynchronous global tables.',
              'Serve viral links from CDN Edge KV and a 5-second local L1 server cache.'
            ]
          },
          {
            heading: 'Security and Quarantine Controls',
            rules: [
              'Scan new URLs asynchronously for phishing and sync blocked codes to edge servers.',
              'Keep edge cache TTLs short (30 to 60 seconds) so security can disable bad links fast.',
              'Do not reuse expired custom aliases immediately because attackers can hijack old links.'
            ]
          }
        ]
      }
    }
  },

  'case-news-feed': {
    id: 'case-news-feed',
    category: '8. End-to-End Interview Case Studies',
    title: 'Design a Social News Feed (Twitter / X)',
    subtitle:
      'Master the signature fan-out architecture problem: Fan-out-on-Write vs Fan-out-on-Read, the Celebrity Hybrid model, Redis timeline caches, cursor pagination, and ML ranking pipelines at 500M DAU.',
    readingTime: '26 min',
    sources: [
      'DDIA Ch. 1 — Describing Load: Twitter’s Home Timeline Fan-Out',
      'System Design Primer — Design Twitter Timeline & Search',
      'Alex Xu — System Design Interview Vol. 1 Ch. 11 (News Feed System)'
    ],
    goals: [
      {
        label: 'Understand',
        text: 'Why a naive SQL JOIN across `follows` and `posts` collapses at scale, and how pre-computed timeline caches solve it.'
      },
      {
        label: 'Talk Tradeoffs',
        text: 'Compare Fan-out-on-Write (Push), Fan-out-on-Read (Pull), and the Hybrid Celebrity model on read latency, write amplification, and freshness.'
      },
      {
        label: 'Pass Interviews',
        text: 'Design the end-to-end post publishing pipeline, home timeline cache hydration, and cursor-based pagination without duplicate/skipped posts.'
      },
      {
        label: 'Apply in Production',
        text: 'Handle celebrity hot-keys, inactive user eviction, real-time mute/block filtering, and multi-stage ML feed ranking.'
      }
    ],

    levels: {
      layman: {
        headline: 'Personal Mailboxes vs. Checking Every Bulletin Board',
        analogy:
          'Imagine following 300 friends. One way to see their updates is to walk to 300 different bulletin boards every morning (slow!). A faster way is having a mail carrier drop a copy of each friend’s postcard straight into your personal mailbox — so opening your app is just opening one mailbox. Unless a celebrity has 50 million followers: printing 50 million postcards takes too long, so you just check the celebrity’s board on the side.',
        sections: [
          {
            title: 'What Makes a News Feed Hard?',
            body: 'Every user sees a completely different, personalized stream of posts from the hundreds of people they follow, sorted by time or relevance, and expects it to load in under 200 milliseconds.'
          },
          {
            title: 'Two Ways to Build a Feed',
            bullets: [
              'Pre-built Mailbox (Push): Whenever a friend posts, the system immediately drops the post ID into every follower’s personal feed list. Reading is instant!',
              'On-Demand Assembly (Pull): Nothing is copied when someone posts. When you open the app, the system grabs the latest posts from everyone you follow and merges them on the fly.',
              'The Secret Sauce (Hybrid): Use mailboxes for regular users, and check celebrities on-demand when you open the app.'
            ]
          }
        ],
        callout: {
          type: 'tip',
          title: 'One-Sentence Mental Model',
          text: 'News feed design is all about choosing WHEN to pay the merge cost: at write time (push to followers) or at read time (pull from followees) — and combining both to survive celebrities.'
        }
      },

      intern: {
        headline: 'Data Model, Timeline Queries, and Why SQL Joins Break',
        analogy:
          'Running a live SQL JOIN across 500 followed users for 100,000 people opening the app every second is like asking a librarian to manually pull 500 books and sort them by date for every single person walking through the door.',
        sections: [
          {
            title: 'Core Entities & APIs',
            bullets: [
              'Entities: `Users(user_id, ...)`, `Follows(follower_id, followee_id, created_at)`, `Posts(post_id, author_id, content, media_urls, created_at)`.',
              'POST /api/v1/posts — Creates a new post (uses time-sortable Snowflake ID) and triggers fan-out.',
              'GET /api/v1/feed?cursor={last_post_id}&limit=20 — Returns the next 20 posts in the user’s home timeline.'
            ]
          },
          {
            title: 'Why Cursor Pagination Beats OFFSET/LIMIT',
            bullets: [
              '`OFFSET 1000 LIMIT 20` forces the DB to scan and discard 1,000 rows (O(N) degradation) AND causes duplicate or skipped posts whenever new posts arrive at the top of the feed.',
              'Cursor pagination (`WHERE post_id < :cursor ORDER BY post_id DESC LIMIT 20`) is O(log N) / O(1) using an index or Redis Sorted Set (`ZREVRANGEBYSCORE`) and stays stable as new posts arrive.'
            ]
          }
        ],
        code: `// Home Timeline Read with Redis Sorted Set (Intern/Junior Level)
// Key: timeline:{userId} -> Sorted Set of (score = timestamp/snowflakeId, member = postId)
async function getHomeTimeline(userId, cursorScore = '+inf', limit = 20) {
  // 1. Fetch only post IDs (8 bytes each!) from user's pre-computed mailbox
  const postIds = await redis.zrevrangebyscore(
    \`timeline:\${userId}\`,
    \`(\${cursorScore}\`, // exclusive upper bound
    '-inf',
    'LIMIT', 0, limit
  );

  // 2. Hydrate full post objects + author profiles via batched MGET
  const posts = await postCache.mget(postIds);
  return posts;
}`,
        callout: {
          type: 'warn',
          title: 'Store Post IDs in Timelines, Never Full Post Bodies!',
          text: 'Never copy a 1 KB post text + image URLs into 10,000 follower timelines. Store ONLY the 8-byte `post_id` (and optionally `author_id`) in Redis timelines, then hydrate full post objects via a separate shared Post Cache (`MGET`). This cuts RAM usage by 50x–100x and makes post edits/deletions instant.'
        }
      },

      junior: {
        headline: 'Fan-Out-on-Write vs. Fan-Out-on-Read vs. Hybrid',
        analogy:
          'Martin Kleppmann’s famous DDIA Chapter 1 case study: Twitter originally used Pull (Fan-out-on-Read), switched to Push (Fan-out-on-Write) to make reads blazingly fast, and finally settled on Hybrid when Elon Musk / Katy Perry broke the push queues.',
        sections: [
          {
            title: 'Approach 1: Fan-Out-on-Write (Push Model)',
            bullets: [
              'When Alice posts, an async worker fetches Alice’s followers from the Social Graph service and pushes `post_id` into each follower’s Redis timeline (`ZADD timeline:{follower_id} ts post_id`, trimmed to top 800 entries).',
              'Pros: O(1) read latency (~10 ms) — just read one Redis key! Great for read-heavy workloads (reads outnumber writes 100:1).',
              'Cons: Write amplification! If a celebrity with 50M followers posts, pushing 50M Redis writes clogs queues and causes minutes of lag (the "Hotkey / Celebrity problem"). Also wastes RAM pre-computing feeds for inactive users.'
            ]
          },
          {
            title: 'Approach 2: Fan-Out-on-Read (Pull Model)',
            bullets: [
              'Posts are simply written to the author’s own `user_timeline:{author_id}`.',
              'When Bob opens the app, the Feed Service fetches Bob’s followees (e.g., 400 users), reads their recent posts, and runs a k-way merge.',
              'Pros: Zero write amplification; no wasted work for inactive users.',
              'Cons: High read latency and heavy fan-out on every page load.'
            ]
          },
          {
            title: 'Approach 3: The Hybrid Model (Industry Standard)',
            bullets: [
              'Normal users (< 10k–100k followers): Use Fan-Out-on-Write into active followers’ Redis timelines.',
              'Celebrities (>= threshold followers): Skip fan-out! Keep their posts in a hot in-memory `celebrity_posts:{author_id}` cache.',
              'On Read: Fetch Bob’s pre-computed Redis timeline + pull recent posts from the handful of celebrities Bob follows, then merge the two sorted lists in memory (< 20 ms total).'
            ]
          }
        ],
        callout: {
          type: 'ddia',
          title: 'DDIA Ch. 1: Load Parameters Matter More Than Average QPS',
          text: 'Twitter’s average post rate was only ~4.6k tweets/sec, yet fan-out generated ~345k timeline writes/sec — and a single celebrity tweet could spike to 30M writes! Always identify the distribution skew (followers per user), not just the mean.'
        }
      },

      senior: {
        headline: 'Async Fan-Out Pipelines, Hydration, Inactive Eviction & Privacy',
        analogy:
          'Do not keep a freshly cooked meal warm for someone who hasn’t visited your restaurant in 6 months — evict inactive users’ timelines from RAM and rebuild them on demand if they return.',
        sections: [
          {
            title: 'End-to-End Write & Fan-Out Pipeline',
            bullets: [
              '1. Write API persists post to sharded Post DB (partitioned by `post_id` or `author_id`) and returns `201 Created` immediately — never block the author waiting for fan-out.',
              '2. Publish `PostCreated` event to Kafka (partitioned by `author_id`).',
              '3. Fan-Out Workers consume events, check author’s follower count: if below celebrity threshold, fetch follower IDs in pages of 1,000 from Social Graph DB (TAO / Redis / sharded MySQL) and pipeline `ZADD` + `ZREMRANGEBYRANK` (keep max 800 IDs) to Redis Timeline shards.',
              '4. Skip fan-out for users inactive > 30 days (checked via an active-user Bloom Filter or LRU cache); if they log back in, hydrate their timeline via a one-time Fan-out-on-Read backfill.'
            ]
          },
          {
            title: 'Hydration, Deletes, Mutes & Blocks',
            bullets: [
              'If a post is deleted, you do NOT need to scan 100,000 follower timelines! Delete it from the Post Cache/DB (or mark tombstone); during read hydration, missing/deleted IDs are silently dropped.',
              'Similarly, apply user-level mute/block/visibility filters at hydration time so blocking someone takes effect immediately across all cached timelines.'
            ]
          }
        ],
        code: `// Hybrid Home Timeline Read + Hydration + Privacy Filtering
async function loadHybridFeed(userId, cursor, limit = 20) {
  // 1. Parallel fetch: pre-computed push timeline + followed celebrities
  const [pushedIds, celebIds] = await Promise.all([
    redis.zrevrangebyscore(\`timeline:\${userId}\`, \`(\${cursor}\`, '-inf', 'LIMIT', 0, limit * 2),
    socialGraph.getFollowedCelebrities(userId)
  ]);

  // 2. Pull recent post IDs from followed celebrities (cached in RAM)
  const celebPostLists = await Promise.all(
    celebIds.map(cid => redis.zrevrangebyscore(\`user_posts:\${cid}\`, \`(\${cursor}\`, '-inf', 'LIMIT', 0, 20))
  );

  // 3. K-way merge by Snowflake ID (descending) and take candidate window
  const mergedIds = kWayMergeDesc([pushedIds, ...celebPostLists], limit * 2);

  // 4. Hydrate from Post Cache + filter deleted/blocked/muted
  const [posts, blockedSet] = await Promise.all([
    postService.mget(mergedIds),
    userSafety.getBlockedAndMuted(userId)
  ]);

  return posts
    .filter(p => p && !p.deleted && !blockedSet.has(p.authorId))
    .slice(0, limit);
}`,
        callout: {
          type: 'warn',
          title: 'Watch Out for Celebrity Hot-Keys on Read',
          text: 'In the Hybrid model, pulling a celebrity’s `user_posts:{celeb_id}` shifts the bottleneck from write fan-out to read hot-keys! Replicate celebrity post lists across multiple Redis shards or cache them in-process (L1 cache, 5s TTL) on Feed Service nodes.'
        }
      },

      staff: {
        headline: 'Algorithmic ML Ranking, Multi-Stage Retrieval & Multi-Region Feeds',
        analogy:
          'Modern X, Instagram, and TikTok feeds are no longer simple reverse-chronological mailboxes — they are real-time search & recommendation engines running a 4-stage funnel in under 200 ms.',
        sections: [
          {
            title: 'The 4-Stage Modern Algorithmic Feed Architecture (X / Meta)',
            bullets: [
              '1. Candidate Generation (~1,500 candidates in < 30 ms): Blend in-network candidates (from Redis push timelines + celebrity pull) with out-of-network candidates (ANN vector search / collaborative filtering / trending topics).',
              '2. Light Ranking (~1,500 → ~200): Fast feature hydration + lightweight model (e.g., GBDT / small two-tower neural net) to prune low-relevance posts cheaply.',
              '3. Heavy Ranking (~200 → ~50): GPU-backed deep neural network predicting `P(like)`, `P(reply)`, `P(repost)`, `P(dwell_time)`, and negative signals `P(report/mute)` to compute a weighted relevance score.',
              '4. Heuristics & Mixing: Enforce author diversity (no 3 consecutive posts from the same person), deduplicate already-seen posts (using a per-user Bloom Filter / seen-set), and inject ads/recommendations.'
            ]
          },
          {
            title: 'Seen-Post Deduplication at Scale',
            body: 'Once a feed is ranked rather than strictly chronological, cursor pagination by timestamp breaks! Instead, maintain a compact per-user `seen_posts` filter (e.g., a 7-day rolling Bloom Filter or Cuckoo Filter in Redis/RocksDB, ~2–4 KB per active user) and filter out already-impressed posts before returning the page.'
          },
          {
            title: 'Degraded Mode & Graceful Fallback',
            body: 'If the GPU Heavy Ranker times out (> 120 ms) or degrades during a traffic spike, immediately shed ML ranking and fall back to reverse-chronological in-network candidates from Redis. Users still get a fast, fresh feed instead of a 500 error.'
          }
        ],
        callout: {
          type: 'tip',
          title: 'Staff Interview Signal: Distinguish Chronological vs. Ranked Feeds',
          text: 'Always ask in the first 2 minutes: "Is this feed strictly reverse-chronological or ML-ranked?" Chronological uses cursor pagination on Snowflake IDs; ML-ranked requires candidate retrieval + a seen-post filter + latency-budgeted fallback.'
        }
      }
    },

    designPattern: {
      patternName: 'Hybrid Fan-Out Materialized Timeline Pattern',
      category: 'Event-Driven Materialized View & Read-Optimization Pattern',
      context:
        'A social network with hundreds of millions of users and extreme power-law follower skew (median 50 followers, max 100M+ followers) must serve personalized home timelines in < 200 ms.',
      problem:
        'Pure Fan-out-on-Read causes unacceptable read-time fan-out latency; pure Fan-out-on-Write causes catastrophic write amplification and queue backlogs whenever celebrities post.',
      forces: [
        'Read Latency vs. Write Amplification: Pre-computing timelines speeds up reads 100x at the cost of N writes per post.',
        'RAM Cost vs. Coverage: Storing 800 post IDs for every registered user wastes terabytes of DRAM on dormant accounts.',
        'Consistency vs. Speed: Immediate global consistency on post edits/deletes is impossible if full post bodies are duplicated across timelines.',
        'Freshness vs. Relevance: Chronological feeds are cheap to cache; ML-ranked feeds require fresh engagement features at read time.'
      ],
      solution:
        'Store only lightweight `post_id` pointers in per-user Redis Sorted Sets for active users; push posts asynchronously via Kafka for non-celebrity authors; pull celebrity posts at read time and k-way merge; hydrate full post objects from a shared Post Cache with late-bound privacy/delete filtering.',
      consequences: {
        benefits: [
          'Sub-50ms timeline reads for 99% of users.',
          'Bounded write amplification — celebrity posts never clog the fan-out pipeline.',
          'Instant post edits, deletes, and user blocks via late hydration.'
        ],
        liabilities: [
          'Dual code paths (push + pull merge) increase system complexity.',
          'Slight eventual consistency delay (1–5s) for push fan-out to propagate.',
          'Requires active-user tracking to evict dormant timelines and backfill on return.'
        ]
      },
      antiPatterns: [
        {
          name: 'Denormalizing Full Post JSON into Every Follower’s Timeline',
          desc: 'Explodes Redis memory by 100x and turns a simple post edit or delete into millions of scattered cache updates.'
        },
        {
          name: 'Synchronous Fan-Out Inside the POST /posts Request',
          desc: 'Makes posting take seconds or time out for users with thousands of followers; always decouple via Kafka/SQS.'
        },
        {
          name: 'Using OFFSET/LIMIT Pagination on Live Feeds',
          desc: 'Causes O(N) scans and shifts items across pages as new posts arrive, producing jarring duplicates in the UI.'
        }
      ],
      realWorldExamples: [
        'Twitter / X: Redis-backed Home Timeline clusters (Manhattan + Redis) using Hybrid Push/Pull and the open-sourced Home Mixer ranking pipeline.',
        'Instagram: Hybrid fan-out with TAO social graph and multi-stage candidate retrieval + heavy ML ranking.',
        'LinkedIn: FollowFeed combining pre-materialized push feeds with Venice/Pinot-backed real-time ranking.'
      ]
    },

    simulatorPatterns: [
      {
        id: 'hybrid-fanout',
        name: 'Hybrid Push + Celebrity Pull (Recommended)',
        bestFor: 'Twitter / X / Instagram with power-law follower distributions',
        nodes: {
          app: 'Merges Push + Celeb Pull',
          cache: 'Redis Timelines + Post Cache',
          db: 'Sharded Post DB + Graph DB'
        },
        steps: [
          'Normal author posts → Kafka → Fan-out workers push 8-byte `post_id` to active followers’ Redis timelines.',
          'Celebrity author posts → written only to `user_posts:{celeb_id}` (no fan-out).',
          'On feed read: fetch user’s Redis timeline + pull followed celebrities’ recent IDs → k-way merge.',
          'Hydrate full post payloads via batched `MGET` from Post Cache and apply mute/block filters.'
        ],
        tradeoff: 'Best balance of < 50 ms reads and bounded write load. Requires maintaining a celebrity threshold and merging two sources on read.'
      },
      {
        id: 'pure-push',
        name: 'Pure Fan-Out-on-Write (Push)',
        bestFor: 'Symmetric friend networks with hard friend caps (e.g., max 5,000 friends)',
        nodes: {
          app: 'Direct 1-key Redis read',
          cache: 'Pre-computed Redis Timelines',
          db: 'Post DB + Friend Graph'
        },
        steps: [
          'Author writes post to Post DB and emits event to Kafka.',
          'Fan-out worker pushes `post_id` into every friend’s Redis Sorted Set.',
          'Feed read performs a single `ZREVRANGEBYSCORE` + `MGET` hydration.'
        ],
        tradeoff: 'Simplest and fastest read path. Breaks down catastrophically if any user can accumulate millions of followers.'
      },
      {
        id: 'pure-pull',
        name: 'Pure Fan-Out-on-Read (Pull)',
        bestFor: 'Early-stage apps, small follow counts, or write-heavy low-read feeds',
        nodes: {
          app: 'Queries N followees + merges',
          cache: 'Per-author recent post cache',
          db: 'Sharded Post DB (by author)'
        },
        steps: [
          'Author writes post to Post DB and updates `user_posts:{author_id}` cache.',
          'On feed read, app fetches all followed `author_id`s from Social Graph.',
          'App scatters reads to fetch recent posts from each followee, runs k-way merge, and returns top 20.'
        ],
        tradeoff: 'Zero write amplification and zero wasted RAM for inactive users. Downside: severe tail-latency amplification when following 500+ active accounts.'
      }
    ],

    tradeoffMatrix: [
      {
        strategy: 'Pure Fan-Out-on-Write (Push)',
        readLatency: 'Fastest (~10–20 ms)',
        writeLatency: 'High fan-out lag for celebs',
        consistency: 'Eventual (seconds)',
        durability: 'High (Post DB + rebuildable Redis)',
        bestUseCase: 'Symmetric graphs with hard cap (e.g., max 5k friends)'
      },
      {
        strategy: 'Pure Fan-Out-on-Read (Pull)',
        readLatency: 'Slow (100–500+ ms fan-out)',
        writeLatency: 'Fastest (1 write)',
        consistency: 'Near-immediate',
        durability: 'High',
        bestUseCase: 'Small apps, low read traffic, or rarely-opened feeds'
      },
      {
        strategy: 'Hybrid (Push + Celeb Pull)',
        readLatency: 'Fast (~20–50 ms)',
        writeLatency: 'Bounded & predictable',
        consistency: 'Eventual (1–5s)',
        durability: 'High',
        bestUseCase: 'Twitter / X / Instagram scale with celebrities'
      },
      {
        strategy: 'Hybrid + ML Ranking Funnel',
        readLatency: '100–250 ms (GPU ranker)',
        writeLatency: 'Bounded + feature indexing',
        consistency: 'Eventual + seen-set dedup',
        durability: 'High (fallback to chrono)',
        bestUseCase: 'Modern engagement-optimized feeds (TikTok, X For You)'
      }
    ],

    capacityMath: {
      scenario: '300M DAU, avg user follows 200 accounts, 50M new posts/day, 20 feed loads/day/user',
      steps: [
        '1. Write QPS: 50M posts / 86,400 ≈ 580 posts/sec (Peak 3x ≈ 1,750 posts/sec).',
        '2. Fan-Out Write QPS: 580 posts/sec × 200 avg followers ≈ 116,000 timeline Redis writes/sec (Peak ≈ 350k/sec — excluding celebrities).',
        '3. Read QPS: 300M DAU × 20 loads / 86,400 ≈ 70,000 feed loads/sec (Peak 3x ≈ 210k QPS).',
        '4. Timeline Cache RAM: 300M active users × 800 post IDs × 16 bytes (post_id + score + ZSET overhead ≈ 64 B realistic) ≈ 15 TB raw across Redis cluster (~120–150 nodes × 128 GB, or cut to ~3 TB by caching only 7-day active users with 200 IDs).',
        '5. Media Storage: Assume 20% of posts have a 500 KB image/video thumbnail → 10M × 500 KB = 5 TB/day ≈ 1.8 PB/year in S3 + CloudFront CDN.'
      ]
    },

    interviewPlaybook: {
      scripts: [
        {
          level: 'Junior Bar',
          prompt: 'How do you design the home timeline so it loads fast?',
          answer:
            '"Instead of running a slow SQL JOIN on every page load, I’ll pre-compute each user’s home timeline in a Redis Sorted Set storing only `post_id`s (trimmed to the latest 800). On read, I’ll use cursor pagination (`ZREVRANGEBYSCORE`) and batch-hydrate full post bodies from a shared Post Cache."'
        },
        {
          level: 'Senior Bar',
          prompt: 'What happens when a celebrity with 80M followers posts?',
          answer:
            '"Pure fan-out-on-write would inject 80M Redis writes and stall the Kafka queues. I’ll switch to a Hybrid model: accounts above a threshold (e.g., 50k followers) skip fan-out and write only to their own cached `user_posts` list. At read time, the Feed Service merges the user’s pre-computed Redis timeline with recent posts pulled from the celebrities they follow, and caches celebrity post lists in L1 app memory to prevent Redis hot-key saturation."'
        },
        {
          level: 'Staff Bar',
          prompt: 'How do you evolve this from chronological to an ML-ranked feed without breaking latency SLAs?',
          answer:
            '"I’ll introduce a 4-stage Home Mixer funnel with a strict 200 ms latency budget: Candidate Generation (blend in-network push/celeb timelines with out-of-network ANN vector retrieval), Light Ranking, GPU Heavy Ranking, and Heuristic Mixing. Since timestamp cursors break under ranking, I’ll track impressions in a compact per-user Bloom Filter (`seen_posts`), and wire a circuit breaker that degrades cleanly to reverse-chronological Redis timelines if the GPU ranker spikes past 120 ms."'
        }
      ],
      traps: [
        {
          question: 'Trap 1: "Should we store full post JSON inside every follower’s Redis timeline?"',
          answer:
            'No! Duplicating 1 KB payloads across millions of timelines wastes 100x RAM and makes post edits, like-count updates, and deletions nearly impossible to propagate. Store only `post_id` and hydrate from a shared Post Cache.'
        },
        {
          question: 'Trap 2: "What happens if a user hasn’t logged in for 6 months?"',
          answer:
            'Never keep dormant users in expensive Redis DRAM! Skip fan-out for users inactive > 14–30 days (evicted via LRU/TTL). When they return, trigger a one-time Fan-out-on-Read backfill to repopulate their timeline.'
        },
        {
          question: 'Trap 3: "If a user deletes a post, do we need to remove it from 100,000 follower timelines?"',
          answer:
            'No! Delete/tombstone the post in the primary Post DB and invalidate it in the shared Post Cache. When followers hydrate their timeline IDs, any tombstoned/missing post ID is simply skipped.'
        }
      ]
    },

    githubRepos: [
      {
        name: 'twitter/the-algorithm',
        url: 'https://github.com/twitter/the-algorithm',
        tag: 'Production Source',
        description: 'Twitter/X’s actual open-sourced Home Mixer, Candidate Sourcing, Earlybird, and Heavy Ranker architecture.'
      },
      {
        name: 'donnemartin/system-design-primer',
        url: 'https://github.com/donnemartin/system-design-primer/blob/master/solutions/system_design/twitter/README.md',
        tag: 'Core Reference',
        description: 'Classic Twitter timeline and fan-out system design walkthrough.'
      },
      {
        name: 'GetStream/stream-go2',
        url: 'https://github.com/GetStream/stream-go2',
        tag: 'Feed Engine',
        description: 'Client and architecture reference for Stream, a dedicated managed Activity Feed & Fan-out engine.'
      }
    ],

    drills: [
      {
        id: 'drill-feed-1',
        difficulty: 'Junior → Senior',
        title: 'Drill 1: Handle Dynamic Celebrity Promotion',
        prompt:
          'A regular user with 5,000 followers goes viral overnight and reaches 200,000 followers, crossing your 50k celebrity threshold. How do you transition them from Push to Pull without followers missing posts or seeing duplicates?',
        hints: [
          'Both Push and Pull write to the author’s `user_posts:{author_id}` list anyway.',
          'What happens during the brief overlap window if a post is both pushed and pulled?'
        ],
        solution:
          '1. Always write every post to `user_posts:{author_id}` regardless of celebrity status.\n2. Flip the `is_celebrity` flag on the author’s profile/graph edge (cached with short TTL).\n3. During the merge step on read, deduplicate by `post_id` (using a Set) so any post that was pushed right before the flip and also pulled right after is shown only once.'
      },
      {
        id: 'drill-feed-2',
        difficulty: 'Senior',
        title: 'Drill 2: Optimize Timeline RAM Cost by 80%',
        prompt:
          'Your Redis timeline cluster costs \$400k/month in DRAM because you store 800 post IDs for all 500M registered users. Only 120M are daily active and 60% of them scroll past fewer than 50 posts per session. How do you cut costs without hurting p99 latency?',
        hints: [
          'Segment users by activity tier and cap cached list depth.',
          'Consider DRAM + NVMe tiered storage (e.g., RocksDB / CacheLib) for warm users.'
        ],
        solution:
          '1. Evict users inactive > 7 days from Redis (backfill on login via Pull) → immediately cuts footprint from 500M to ~150M users.\n2. Shrink Redis ZSET cap from 800 to 200 IDs (covers 99% of sessions; deeper scrolls fall back to Pull/DB).\n3. Store compact binary packed arrays (8 bytes/ID) instead of Redis ZSETs (~64 bytes/entry with skiplist pointers) — another 5x–8x RAM reduction!'
      },
      {
        id: 'drill-feed-3',
        difficulty: 'Senior → Staff',
        title: 'Drill 3: Design Real-Time Like/Reply Counters on Feed Posts',
        prompt:
          'Every feed load displays 20 posts with live like and reply counts. A viral post gets 50,000 likes/sec. How do you keep counts accurate enough without locking the Posts table or melting Redis?',
        hints: [
          'Does a user care if a post shows 51,203 vs 51,210 likes?',
          'Think Write-Back / sharded counters + Kafka batching.'
        ],
        solution:
          '1. Use a deduplicated Likes store (`(user_id, post_id)` in Cassandra/DynamoDB) to enforce 1 like per user.\n2. Emit like events to Kafka; Flink aggregates counts per `post_id` in 1–2s windows and writes batched totals to a Counter Cache (Redis/Memcached) + DB.\n3. For viral hot posts, shard the in-memory counter (`likes:post_1:0..15`) or absorb reads via L1 cache (2s TTL) on Feed Hydration servers.'
      }
    ],

    ankiDeck: [
      {
        id: 'anki-feed-1',
        level: 'Junior',
        tag: 'Must Remember · Fan-Out',
        front: 'What is the Hybrid Fan-Out model for social news feeds?',
        back: 'Push (Fan-out-on-Write) post IDs into active followers’ Redis timelines for normal users; Pull (Fan-out-on-Read) recent posts for celebrities above a follower threshold and k-way merge at read time.'
      },
      {
        id: 'anki-feed-2',
        level: 'Junior',
        tag: 'Must Remember · Memory',
        front: 'Why should pre-computed timelines store ONLY `post_id` instead of full post objects?',
        back: 'Cuts RAM usage by 50x–100x and allows edits, deletes, and user blocks to take effect immediately during late-bound hydration from a shared Post Cache.'
      },
      {
        id: 'anki-feed-3',
        level: 'Junior',
        tag: 'Must Remember · Pagination',
        front: 'Why is Cursor Pagination strictly better than OFFSET/LIMIT for live feeds?',
        back: '`OFFSET` degrades to O(N) and produces duplicate/skipped posts as new items arrive at the top. Cursor pagination (`post_id < cursor`) is O(log N) and stable under concurrent writes.'
      },
      {
        id: 'anki-feed-4',
        level: 'Senior',
        tag: 'Must Remember · Scaling',
        front: 'How do you avoid wasting Redis DRAM on millions of inactive users in a Push feed?',
        back: 'Skip fan-out and expire/evict timelines for users inactive > 7–30 days. When a dormant user returns, perform a one-time Fan-out-on-Read backfill to repopulate their cache.'
      },
      {
        id: 'anki-feed-5',
        level: 'Staff',
        tag: 'Must Remember · ML Feeds',
        front: 'What are the 4 stages of a modern algorithmic news feed pipeline?',
        back: '1. Candidate Generation (in-network + out-of-network ANN)\n2. Light Ranking (fast pruning)\n3. Heavy Ranking (GPU DNN predicting engagement)\n4. Heuristics & Mixing (diversity, seen-post Bloom filter, ads) — with a chronological fallback if ranking times out.'
      }
    ],

    quiz: [
      {
        id: 'q-feed-1',
        level: 'Junior',
        question: 'In a pure Fan-Out-on-Write (Push) news feed, what happens when a celebrity with 40 million followers publishes a post?',
        options: [
          'Feed read latency spikes for everyone',
          'Massive write amplification clogs fan-out queues, delaying timeline updates across the system',
          'The Post database locks all tables',
          'Cursor pagination stops working'
        ],
        correctIndex: 1,
        explanation: 'Pushing a post ID into 40 million follower timelines creates a massive write storm (write amplification) that backs up fan-out workers. The Hybrid model solves this by pulling celebrity posts at read time.'
      },
      {
        id: 'q-feed-2',
        level: 'Senior',
        question: 'A user deletes a post they published 10 minutes ago that was already fanned out to 5,000 followers. What is the cleanest way to handle this?',
        options: [
          'Scan all 5,000 followers’ Redis timelines and call `ZREM` synchronously',
          'Mark the post as deleted in the Post DB and invalidate it in the shared Post Cache; skip missing/deleted IDs during read hydration',
          'Wait 24 hours for all follower timelines to expire',
          'Rebuild every follower’s timeline from scratch'
        ],
        correctIndex: 1,
        explanation: 'Because timelines only store `post_id`s, deleting/tombstoning the post in the central Post Cache/DB guarantees it disappears immediately on the next feed hydration without scanning thousands of timelines.'
      },
      {
        id: 'q-feed-3',
        level: 'Senior',
        question: 'Why does `SELECT * FROM posts ORDER BY created_at DESC LIMIT 20 OFFSET 40` cause bugs on a live news feed?',
        options: [
          'SQL does not support `OFFSET` with `ORDER BY`',
          'If 3 new posts arrive while the user reads page 2, page 3 shifts by 3 rows and repeats posts the user already saw',
          'It prevents Redis from caching the query',
          'It breaks HTTPS encryption'
        ],
        correctIndex: 1,
        explanation: 'New inserts shift row offsets, causing duplicate items across pages, and large offsets force the DB to scan and discard all skipped rows. Cursor pagination (`id < last_id`) avoids both issues.'
      },
      {
        id: 'q-feed-4',
        level: 'Staff',
        question: 'In an ML-ranked feed, timestamp-based cursor pagination no longer guarantees you won’t show the same post twice on the next scroll. How do production systems prevent duplicates?',
        options: [
          'Switch back to `OFFSET/LIMIT`',
          'Maintain a per-user `seen_posts` filter (e.g., compact rolling Bloom/Cuckoo Filter) and exclude already-impressed post IDs during candidate mixing',
          'Delete every post from the database after a user reads it',
          'Disable caching on the Feed Service'
        ],
        correctIndex: 1,
        explanation: 'Ranked feeds reorder posts dynamically, so a compact per-user seen-set (Bloom Filter or session impression list) filters out already-viewed post IDs before returning the next batch.'
      }
    ],

    ste100: {
      definedTerms: [
        { term: 'Home Timeline', definition: 'A sorted list of recent post IDs from accounts that one user follows.' },
        { term: 'Fan-out-on-Write', definition: 'The process of pushing a new post ID into every follower timeline at write time.' },
        { term: 'Fan-out-on-Read', definition: 'The process of reading recent posts from followed accounts when a user opens the feed.' },
        { term: 'Hydration', definition: 'The step that replaces post IDs with full post text, media, and author data.' },
        { term: 'Cursor Pagination', definition: 'A paging method that fetches items older than the last seen post ID.' },
        { term: 'Snowflake ID', definition: 'A unique 64-bit integer ID that sorts posts in creation time order.' },
        { term: 'Seen Filter', definition: 'A compact per-user set that removes already viewed posts from ranked feeds.' }
      ],
      pass1: {
        title: 'Core Function of a News Feed',
        summary: 'A news feed shows recent posts from followed accounts. Pre-built timelines make feed reads fast.',
        sections: [
          {
            heading: 'Why SQL Joins Fail at Scale',
            text: 'Joining follows and posts on every page load scans too many rows. The system pre-builds a personal timeline list for each active user.'
          },
          {
            heading: 'Basic Feed Read Procedure',
            steps: [
              'The client sends GET /api/v1/feed with a cursor and page limit.',
              'The feed service reads 20 post IDs from the user Redis timeline.',
              'The feed service fetches full post objects from the shared post cache.',
              'The feed service returns the posts and the next cursor to the client.'
            ]
          },
          {
            heading: 'Core Data Rules',
            rules: [
              'Store only 8-byte post IDs in each Redis timeline, never full post bodies.',
              'Use Cursor Pagination instead of OFFSET to prevent skipped or duplicate posts.',
              'Use Snowflake IDs so post IDs sort by creation time automatically.'
            ]
          }
        ]
      },
      pass2: {
        title: 'Hybrid Fan-Out and Production Controls',
        summary: 'Combine push and pull to handle normal users and celebrities. Evict inactive timelines to save RAM.',
        sections: [
          {
            heading: 'Fan-Out Strategy Selection',
            rules: [
              'Use Fan-out-on-Write for normal accounts so reads take one Redis call.',
              'Skip Fan-out-on-Write for celebrity accounts with huge follower counts.',
              'On read, pull recent celebrity posts and merge them with the pre-built timeline.'
            ]
          },
          {
            heading: 'Post Publish Procedure',
            steps: [
              'The post service writes the new post to durable storage.',
              'The post service publishes a PostCreated event to Kafka.',
              'Fan-out workers check the author follower count.',
              'For normal authors, workers push the post ID into active follower timelines.',
              'For celebrity authors, workers write the post ID to the celebrity cache only.'
            ]
          },
          {
            heading: 'Memory and Privacy Rules',
            rules: [
              'Cap each cached timeline at 800 post IDs and skip users inactive for 30 days.',
              'Filter deleted posts and blocked authors during hydration instead of scanning all timelines.',
              'Rebuild an evicted user timeline on demand when that user returns.'
            ]
          }
        ]
      },
      pass3: {
        title: 'Interview Design and Sizing Procedure',
        summary: 'Explain the skew between average users and celebrities. Size fan-out write QPS and timeline RAM clearly.',
        sections: [
          {
            heading: 'Whiteboard Checklist',
            steps: [
              'State the core APIs for creating a post and reading a cursor-paged feed.',
              'Calculate post write QPS and multiply by average followers for fan-out QPS.',
              'Calculate timeline cache RAM using active users and post ID list size.',
              'Draw the async Kafka fan-out pipeline and the read-time celebrity merge.',
              'Explain late-bound filtering for deletes, blocks, and muted accounts.'
            ]
          },
          {
            heading: 'Clear Tradeoff Statements',
            rules: [
              'State the hybrid boundary: "Accounts above 100,000 followers use read-time pull."',
              'State the memory tradeoff: "We cache only 7-day active users to cut Redis RAM by 5x."',
              'State the consistency tradeoff: "Followers see new posts within a few seconds via async fan-out."'
            ]
          }
        ]
      },
      pass4: {
        title: 'ML Ranking and Multi-Region Feed Architecture',
        summary: 'Large feeds rank candidates with machine learning models. Control tail latency, cross-region reads, and ranking cost.',
        sections: [
          {
            heading: 'Multi-Stage Ranking Pipeline',
            rules: [
              'Retrieve 500 to 1,000 candidate post IDs from in-network timelines and out-of-network indexes.',
              'Run a fast lightweight model to reduce candidates to 100 items.',
              'Score the top 100 items with a heavy ranking model and apply diversity rules.'
            ]
          },
          {
            heading: 'Freshness, Seen State, and Cost Control',
            rules: [
              'Use a per-user Seen Filter so ranked feeds do not repeat viewed posts.',
              'Fall back to reverse-chronological timelines if the ML ranking service times out.',
              'Do not run heavy ranking for every scroll request; cache ranked pages for short sessions.'
            ]
          }
        ]
      }
    }
  },

  'case-chat-system': {
    id: 'case-chat-system',
    category: '8. End-to-End Interview Case Studies',
    title: 'Design a Real-Time Chat System (WhatsApp / Slack)',
    subtitle:
      'Master stateful bidirectional messaging at scale: WebSockets, connection gateways, presence/heartbeats, message ordering & delivery receipts, Cassandra/ScyllaDB storage, group fan-out, and end-to-end encryption.',
    readingTime: '26 min',
    sources: [
      'Alex Xu — System Design Interview Vol. 1 Ch. 12 (Chat System)',
      'Discord Engineering — How Discord Stores Trillions of Messages (ScyllaDB)',
      'DDIA Ch. 8 & 9 — Clocks, Ordering Guarantees & Distributed Delivery Semantics'
    ],
    goals: [
      {
        label: 'Understand',
        text: 'Why HTTP polling fails for chat and how stateful WebSocket Gateway servers manage millions of persistent TCP connections.'
      },
      {
        label: 'Talk Tradeoffs',
        text: 'Compare 1-on-1 vs Small Group vs Mega-Channel (Slack/Discord) message routing, and Cassandra vs HBase vs MySQL for chat history.'
      },
      {
        label: 'Pass Interviews',
        text: 'Design message ordering (per-channel Snowflake/sequence IDs), multi-device sync, offline delivery queues, and scalable Online/Offline Presence.'
      },
      {
        label: 'Apply in Production',
        text: 'Guarantee at-least-once delivery with client-side deduplication (idempotency keys), read receipts, and Signal-protocol E2EE.'
      }
    ],

    levels: {
      layman: {
        headline: 'A Giant Switchboard Keeping Millions of Phone Lines Open',
        analogy:
          'Normal websites work like sending a postcard and waiting for a reply. Chat works like keeping a live phone line open with a switchboard operator: the moment Alice speaks, the switchboard looks up which booth Bob is sitting in and routes the message straight to his ear — or drops it in his voicemail if he walked away.',
        sections: [
          {
            title: 'What Makes Real-Time Chat Unique?',
            body: 'Unlike a blog or e-commerce site where servers can forget about you the millisecond a page loads, a chat server must hold open a live, two-way connection to every online phone and laptop simultaneously — and push messages in under 100 milliseconds.'
          },
          {
            title: 'The 4 Jobs of a Chat System',
            bullets: [
              '1. Keep Live Connections: Hold millions of open WebSocket "pipes" across a fleet of Chat Gateway servers.',
              '2. Route Messages: Know which Gateway server Bob is currently connected to and forward Alice’s message there.',
              '3. Save History & Offline Queue: Store messages reliably so Bob gets them when he turns off Airplane Mode — and sees the same chat on his phone and laptop.',
              '4. Show Presence & Ticks: Track who is "Online", "Typing…", and show Sent (✓), Delivered (✓✓), and Read (blue ✓✓).'
            ]
          }
        ],
        callout: {
          type: 'tip',
          title: 'One-Sentence Mental Model',
          text: 'A chat system is a stateful connection-routing switchboard backed by a write-heavy, time-ordered message log.'
        }
      },

      intern: {
        headline: 'WebSockets vs. Polling, Service Split & Basic Flow',
        analogy:
          'Short polling is calling your friend every 5 seconds asking "Did you text me yet?" Long polling is staying on hold until they speak. WebSocket is a full two-way walkie-talkie channel kept open over a single TCP connection.',
        sections: [
          {
            title: 'Choosing the Real-Time Protocol',
            bullets: [
              'HTTP Short Polling: Client polls every N seconds. Wastes bandwidth, battery, and server CPU with empty responses.',
              'HTTP Long Polling: Server holds the request open until a message arrives, then client reconnects. Works everywhere, but adds reconnect overhead and header bloat.',
              'Server-Sent Events (SSE): Great for server→client streams (stock tickers, LLM tokens), but unidirectional.',
              'WebSockets (Standard for Chat): Full-duplex, low-overhead framing over a single persistent TCP connection. One tuned Linux server can hold 200k–500k concurrent idle WebSocket connections.'
            ]
          },
          {
            title: 'Stateless vs. Stateful Service Split',
            bullets: [
              'Stateless HTTP Services: Login, user profiles, friend lists, media uploads (S3 pre-signed URLs), and fetching older message history.',
              'Stateful Chat Gateways (WebSockets): Hold live TCP connections, receive frames, and push real-time messages/typing events.',
              'Session Registry (Redis): Maps `user_id -> gateway_server_id` (or `device_id -> gateway_id`) so any server knows where to route a message.'
            ]
          }
        ],
        code: `// Client-Side Idempotent Send + ACK State Machine (Intern Level)
async function sendMessage(channelId, text) {
  const clientMsgId = crypto.randomUUID(); // idempotency key!
  const payload = { type: 'MSG_SEND', clientMsgId, channelId, text };

  // Optimistically render with "sending" spinner
  ui.renderOptimistic(payload);

  // Send over persistent WebSocket; retry with same clientMsgId on timeout
  ws.send(JSON.stringify(payload));
  // Server deduplicates by clientMsgId, assigns authoritative serverMsgId,
  // persists to DB, and replies { type: 'MSG_ACK', clientMsgId, serverMsgId }
}`,
        callout: {
          type: 'warn',
          title: 'Never Rely on Client Timestamps for Message Order!',
          text: 'Users’ phone clocks can be skewed by seconds or minutes (clock drift). Always assign a monotonic server-side ID (Snowflake or per-channel sequence number) when the server accepts the message so all participants see the exact same order.'
        }
      },

      junior: {
        headline: '1-on-1 Routing, Message Storage Schema & Delivery Receipts',
        analogy:
          'When Alice (connected to Gateway A) messages Bob (connected to Gateway B), Gateway A cannot talk directly to Bob’s phone — it looks up Bob’s current booth in Redis, persists the message, and hands it to Gateway B over an internal message bus.',
        sections: [
          {
            title: '1-on-1 Message Delivery Lifecycle',
            bullets: [
              '1. Alice sends `{ clientMsgId, channelId, body }` to Gateway A over WebSocket.',
              '2. Gateway A calls the Message Service, which assigns a time-sortable `message_id` (Snowflake ID), persists the message to the Message DB, and returns `Sent (✓)` ACK to Alice.',
              '3. Message Service looks up Bob’s active devices in the Session Registry (Redis).',
              '4. If Bob is online on Gateway B: publish the message to Gateway B’s Kafka/Redis PubSub/gRPC channel → Gateway B pushes it over Bob’s WebSocket → Bob’s client sends `DELIVERED` ACK (`✓✓`).',
              '5. If Bob is offline: trigger Push Notification (APNs / FCM) and leave the message in the Message DB for Bob to sync upon reconnect.'
            ]
          },
          {
            title: 'Why Wide-Column NoSQL (Cassandra / ScyllaDB) Wins for Chat History',
            bullets: [
              'Chat is write-heavy and append-only, with 99% of reads fetching the latest N messages of a single `channel_id`.',
              'Partition Key = `(channel_id, bucket)` (e.g., 10-day time buckets to prevent giant unbounded partitions on active Slack channels).',
              'Clustering Key = `message_id DESC` (Snowflake ID). Fetching the last 50 messages is a single sequential disk/cache read!'
            ]
          }
        ],
        callout: {
          type: 'ddia',
          title: 'DDIA Insight: At-Least-Once + Idempotency = Effectively-Once',
          text: 'Networks drop packets and mobile connections flap constantly. Never promise "exactly-once network delivery." Instead, use at-least-once delivery (retry until ACK) paired with a unique `client_msg_id` so the server and receiving client silently deduplicate retries.'
        }
      },

      senior: {
        headline: 'Group Chat Fan-Out, Multi-Device Sync & Scalable Presence',
        analogy:
          'Broadcasting "Bob is Online!" to 500 friends every time Bob’s subway train enters and leaves a tunnel would create a Presence Storm. Debounce disconnects and only subscribe to presence for people currently on screen.',
        sections: [
          {
            title: 'Small Groups (WhatsApp) vs. Mega-Channels (Slack / Discord)',
            bullets: [
              'Small Groups (< 500 members, WhatsApp style): Fan-out-on-Write works great — push a message pointer to each member’s per-user sync inbox (`inbox:{user_id}`) and route to their active Gateways.',
              'Mega-Channels (10k–100k members, Discord/Slack): Per-user inbox fan-out melts the system! Instead, store the message ONCE under `channel_id` (Fan-out-on-Read for history) and use hierarchical Pub/Sub rooms (Gateways subscribe to `channel:{id}` ONLY if at least one connected user is actively viewing that channel).'
            ]
          },
          {
            title: 'Multi-Device Synchronization (Phone + Laptop + Web)',
            body: 'Each device maintains a local `last_synced_msg_id` watermark per channel (or a global per-user inbox sequence cursor). When Bob opens Slack on his laptop after using his phone all morning, the laptop sends `GET /sync?since={last_synced_msg_id}` and receives all missed messages and read-receipt watermarks in one delta batch.'
          },
          {
            title: 'Designing Presence Without Melting the Cluster',
            bullets: [
              'Clients send lightweight heartbeats every 30s over WebSocket; Gateway refreshes `presence:{user_id} = online` in Redis with a 60s TTL (grace period absorbs brief Wi-Fi drops).',
              'Avoid global fan-out of online/offline status for huge friend lists: use Lazy/Pull Presence (query `MGET presence:{id1..idN}` only for contacts currently visible in the user’s viewport) plus targeted Pub/Sub for active chat partners.'
            ]
          }
        ],
        code: `// ScyllaDB / Cassandra Schema with Time-Bucketed Partitions (Discord Pattern)
CREATE TABLE messages (
    channel_id  bigint,
    bucket      int,       -- e.g., floor(timestamp_ms / 10_days_ms)
    message_id  bigint,    -- 64-bit time-sortable Snowflake ID
    author_id   bigint,
    client_id   uuid,      -- idempotency deduplication key
    content     text,
    attachments list<text>,
    PRIMARY KEY ((channel_id, bucket), message_id)
) WITH CLUSTERING ORDER BY (message_id DESC);`,
        callout: {
          type: 'warn',
          title: 'Avoiding Hot Partitions in Discord/Slack',
          text: 'Discord famously hit GC pauses and hot partitions when a mega-channel accumulated millions of messages in one Cassandra partition and 100k users queried it simultaneously. Fix: 10-day time buckets in the partition key + Request Coalescing (Rust Data Services) so 50,000 concurrent reads for the same channel execute only ONE ScyllaDB query!'
        }
      },

      staff: {
        headline: 'Graceful Gateway Drains, E2EE (Signal Protocol) & Media Pipelines',
        analogy:
          'Restarting a stateful WebSocket server holding 300,000 open connections is like evacuating a stadium: if you kick everyone out at once, 300,000 clients reconnect in the same second and DDoS your own auth and session tier.',
        sections: [
          {
            title: 'Surviving Gateway Deployments & Reconnect Storms',
            bullets: [
              'Zero-downtime deploys require connection draining: stop accepting new connections on the retiring Gateway, send a `GOAWAY` frame instructing clients to reconnect with randomized exponential backoff + jitter (spread over 60–300 seconds), and wait for connections to migrate.',
              'Separate the Auth/Handshake path from the Data plane and use stateless JWTs (or short-lived session tickets) so reconnecting 1M clients after a regional hiccup does not hammer the User DB.'
            ]
          },
          {
            title: 'End-to-End Encryption (WhatsApp / Signal Protocol)',
            bullets: [
              'With E2EE, the server CANNOT read message bodies, run server-side search, or store plaintext history long-term.',
              'Each user uploads a bundle of public PreKeys (Identity Key, Signed PreKey, One-Time PreKeys) to a Key Distribution Server. Alice fetches Bob’s bundle (X3DH) to establish a Double Ratchet session key.',
              'Multi-device E2EE (WhatsApp) encrypts a separate ciphertext per recipient device (`Sender Keys` optimization for groups so the client encrypts once per group instead of N times).'
            ]
          },
          {
            title: 'Media & Large Attachment Pipeline',
            body: 'Never send 10 MB photos or videos over the WebSocket JSON control plane! Client requests a pre-signed S3/GCS upload URL over HTTP, uploads encrypted media directly to Object Storage, and sends only the tiny `media_url + decryption_key + blurhash_thumbnail` over the WebSocket.'
          }
        ],
        callout: {
          type: 'tip',
          title: 'Staff Interview Signal: Clarify WhatsApp vs. Slack Early',
          text: 'WhatsApp (ephemeral server storage, E2EE, small groups, mobile-first) and Slack/Discord (permanent searchable server history, 100k-member channels, workspaces, full-text search) have very different storage and fan-out designs. Always clarify which product archetype you are building in minute 1.'
        }
      }
    },

    designPattern: {
      patternName: 'Stateful WebSocket Gateway + Partitioned Append-Only Log Pattern',
      category: 'Real-Time Bidirectional Messaging & Presence Pattern',
      context:
        'A messaging platform with tens of millions of concurrent mobile/desktop users must deliver 1-on-1 and group messages in < 100 ms with strict per-channel ordering, offline durability, and multi-device sync.',
      problem:
        'How do you route messages across millions of stateful connections without single points of failure, store trillions of time-ordered messages cheaply, and avoid presence/reconnect storms?',
      forces: [
        'Stateful Connections vs. Horizontal Elasticity: Gateways hold live TCP sockets, making deployments and failover harder than stateless REST APIs.',
        'Push Latency vs. Group Fan-Out Cost: Per-user inbox fan-out is fast for small groups but explodes on 100k-member channels.',
        'Ordering vs. Availability: Global total order is slow; per-channel causal/Snowflake ordering scales horizontally.',
        'Presence Freshness vs. Broadcast Overhead: Instant online/offline broadcasts create O(N × F) traffic storms.'
      ],
      solution:
        'Terminate persistent WebSockets on horizontally scaled Stateful Gateways indexed by a Redis Session Registry; route messages via internal Pub/Sub or gRPC; persist to time-bucketed Cassandra/ScyllaDB partitions ordered by Snowflake ID; use per-user inbox fan-out for small groups and channel-level Pub/Sub for mega-channels; enforce idempotency with `client_msg_id`.',
      consequences: {
        benefits: [
          'Sub-100ms end-to-end message delivery across millions of concurrent connections.',
          'Linear write scaling to trillions of messages via time-bucketed wide-column partitions.',
          'Clean multi-device sync and offline recovery via per-channel cursor watermarks.'
        ],
        liabilities: [
          'Stateful gateways require careful connection draining and jittered client reconnect logic.',
          'Cross-region routing adds latency when Alice (US) chats with Bob (EU).',
          'E2EE (if enabled) breaks server-side full-text search and requires per-device key management.'
        ]
      },
      antiPatterns: [
        {
          name: 'Sending Binary Media Over WebSocket Text Frames',
          desc: 'Blocks the low-latency control connection with multi-megabyte uploads; always upload media out-of-band to Object Storage + CDN.'
        },
        {
          name: 'Unbounded Channel Partitions in Cassandra',
          desc: 'Using `PRIMARY KEY (channel_id, message_id)` without a time bucket causes hot, gigabyte-sized partitions on busy channels that trigger compaction and GC stalls.'
        },
        {
          name: 'Eager Presence Fan-Out to All Friends on Every Disconnect',
          desc: 'Flaky mobile networks cause massive thundering herds of online/offline events; always debounce with TTL grace periods and use lazy/viewport presence.'
        }
      ],
      realWorldExamples: [
        'Discord: Elixir/Rust WebSocket Guild servers + ScyllaDB (migrated from Cassandra) with Request Coalescing storing trillions of messages.',
        'WhatsApp: Erlang/BEAM stateful connection nodes (millions of sockets/node) + Mnesia/Cassandra + Signal Protocol E2EE.',
        'Slack: Flannel edge caching tier + Channel Servers + Vitess (sharded MySQL) for workspace-scoped searchable history.'
      ]
    },

    simulatorPatterns: [
      {
        id: 'ws-gateway-nosql',
        name: 'WebSocket Gateways + Time-Bucketed ScyllaDB (Recommended)',
        bestFor: 'WhatsApp / Discord / Slack at millions of concurrent users',
        nodes: {
          app: 'Stateful WS Gateways + Router',
          cache: 'Redis Session & Presence',
          db: 'ScyllaDB / Cassandra'
        },
        steps: [
          'Alice sends message with `client_msg_id` to Gateway A over WebSocket.',
          'Message Service deduplicates, assigns Snowflake `message_id`, persists to `(channel_id, bucket)`, and ACKs Alice.',
          'Router checks Redis Session Registry to find Bob’s Gateway B.',
          'Gateway B pushes message to Bob (or Push Service sends APNs/FCM if offline).'
        ],
        tradeoff: 'Ultra-low latency, massive write throughput, and clean offline/multi-device sync. Requires operational maturity for stateful gateways.'
      },
      {
        id: 'small-group-inbox',
        name: 'Per-User Sync Inbox (WhatsApp Small Groups)',
        bestFor: 'Mobile-first E2EE apps with small groups (< 500 members)',
        nodes: {
          app: 'WS Gateway + Fan-out Worker',
          cache: 'Redis Online Sessions',
          db: 'Per-User Pending Inbox Store'
        },
        steps: [
          'Alice sends message to a 50-person group.',
          'Fan-out worker writes a delivery task into each member’s pending inbox queue.',
          'Online members receive immediately via WS and ACK; server deletes delivered items (WhatsApp model).',
          'Offline members drain their inbox on reconnect.'
        ],
        tradeoff: 'Minimal server storage cost and trivial single-cursor mobile sync. Does not scale to 100k-member channels.'
      },
      {
        id: 'mega-channel-pubsub',
        name: 'Channel Pub/Sub + Request Coalescing (Discord / Slack)',
        bestFor: 'Mega-channels (10k–100k+ concurrent viewers) & permanent history',
        nodes: {
          app: 'Channel Router + Coalescer',
          cache: 'Redis/NATS Channel Pub/Sub',
          db: 'Bucketed ScyllaDB / Vitess'
        },
        steps: [
          'Message is written ONCE to `(channel_id, bucket)` in ScyllaDB.',
          'Message is published to `channel:{id}` topic; only Gateways hosting active viewers receive it once and fan out locally in RAM.',
          'Concurrent history reads for the same channel are coalesced into 1 DB query.'
        ],
        tradeoff: 'Handles 100k-viewer live chat rooms without inbox write amplification. Slightly more complex unread-badge tracking.'
      }
    ],

    tradeoffMatrix: [
      {
        strategy: 'WebSockets + ScyllaDB (Bucketed)',
        readLatency: '5–20 ms (recent history)',
        writeLatency: '10–30 ms (quorum write)',
        consistency: 'Per-channel Snowflake order',
        durability: 'High (replicated log)',
        bestUseCase: 'General production chat (Discord / Messenger / Slack)'
      },
      {
        strategy: 'Per-User Inbox Fan-Out',
        readLatency: '< 10 ms (single inbox drain)',
        writeLatency: 'O(group_size) fan-out',
        consistency: 'Per-inbox monotonic seq',
        durability: 'Ephemeral or permanent',
        bestUseCase: 'WhatsApp / Signal (1-on-1 & small groups < 500)'
      },
      {
        strategy: 'HTTP Long Polling + Sharded SQL',
        readLatency: '20–100 ms',
        writeLatency: '15–40 ms',
        consistency: 'Strong ACID per shard',
        durability: 'Very High',
        bestUseCase: 'Early-stage chat or strict corporate firewall environments'
      }
    ],

    capacityMath: {
      scenario: '50M DAU, 10M peak concurrent WebSocket connections, 40 messages/user/day (avg 100 bytes)',
      steps: [
        '1. Message Volume: 50M × 40 = 2 Billion messages/day → 2B / 86,400 ≈ 23,000 writes/sec (Peak 3x ≈ 70,000 writes/sec).',
        '2. WebSocket Gateway Fleet: Assume 200,000 concurrent connections per tuned server (~20 KB RAM/socket ≈ 4 GB socket memory) → 10M / 200k = 50 Gateway servers (provision ~80–100 with N+2 redundancy & rolling deploy headroom).',
        '3. Daily Text Storage: 2B messages × ~200 bytes (text + metadata/IDs) ≈ 400 GB/day → ~146 TB/year raw (~440 TB/year with 3x ScyllaDB replication).',
        '4. Session Registry RAM: 10M online users × ~100 bytes (`user_id -> gateway_id + device`) ≈ 1 GB — fits trivially in a small HA Redis cluster.',
        '5. Presence Heartbeat QPS: 10M users sending 1 heartbeat every 30s ≈ 333,000 Redis `EXPIRE` ops/sec → ~5–6 Redis shards.'
      ]
    },

    interviewPlaybook: {
      scripts: [
        {
          level: 'Junior Bar',
          prompt: 'How does Alice send a message to Bob in real time?',
          answer:
            '"Clients maintain persistent WebSocket connections to stateful Chat Gateways, with a Redis Session Registry mapping `user_id -> gateway_id`. When Alice sends a message, the server assigns a Snowflake ID, saves it to Cassandra partitioned by `channel_id`, ACKs Alice, looks up Bob’s Gateway in Redis, and pushes it over Bob’s WebSocket — or triggers APNs/FCM if Bob is offline."'
        },
        {
          level: 'Senior Bar',
          prompt: 'How do you handle ordering, duplicate retries, multi-device sync, and 50,000-member channels?',
          answer:
            '"Clients attach a UUID `client_msg_id` for idempotent deduplication, while the server assigns a monotonic Snowflake ID for authoritative ordering. Each device tracks a `last_synced_msg_id` cursor to pull missed deltas on reconnect. For 50k-member channels, I avoid per-user inbox fan-out: we write once to a time-bucketed `(channel_id, bucket)` partition in ScyllaDB and broadcast via channel-level Pub/Sub only to Gateways with active viewers."'
        },
        {
          level: 'Staff Bar',
          prompt: 'What happens during a Gateway deployment or regional outage affecting 2 million open WebSockets?',
          answer:
            '"An uncoordinated restart causes a thundering-herd reconnect storm that kills the Auth and Session tiers. During deploys, we gracefully drain Gateways by sending `GOAWAY` frames with randomized client reconnect jitter spread over 2–5 minutes, validate handshakes with stateless JWTs to keep DB off the critical path, and coalesce concurrent history fetches per channel so 50k reconnecting users don’t stampede ScyllaDB."'
        }
      ],
      traps: [
        {
          question: 'Trap 1: "Can we just use the sender’s phone timestamp to sort messages in a chat?"',
          answer:
            'No! Mobile clocks drift and can be manually changed, causing replies to appear above the messages they answered. Always order by server-assigned Snowflake IDs or per-channel sequence numbers.'
        },
        {
          question: 'Trap 2: "Should we broadcast a user’s Online/Offline status to all 1,000 friends immediately when their socket drops?"',
          answer:
            'No! Mobile connections flap constantly in elevators/subways. Wait for a 30–60s heartbeat TTL grace period before marking offline, and use lazy/viewport presence queries instead of eager global fan-out.'
        },
        {
          question: 'Trap 3: "Should images and videos travel through the WebSocket Gateway?"',
          answer:
            'Never! Large binary payloads block WebSocket head-of-line framing and bloat Gateway memory. Upload media via HTTP pre-signed URLs to S3/CDN and pass only the lightweight URL + metadata over WebSocket.'
        }
      ]
    },

    githubRepos: [
      {
        name: 'tinode/chat',
        url: 'https://github.com/tinode/chat',
        tag: 'Production OSS',
        description: 'Open-source instant messaging platform written in Go with WebSockets, clustering, presence, and multi-device sync.'
      },
      {
        name: 'centrifugal/centrifugo',
        url: 'https://github.com/centrifugal/centrifugo',
        tag: 'Real-Time Engine',
        description: 'Scalable real-time messaging server (WebSocket/SSE) designed to handle millions of persistent connections cleanly.'
      },
      {
        name: 'signalapp/Signal-Server',
        url: 'https://github.com/signalapp/Signal-Server',
        tag: 'E2EE Reference',
        description: 'Official Signal messaging server illustrating PreKey bundles, sealed sender, and ephemeral delivery queues.'
      }
    ],

    drills: [
      {
        id: 'drill-chat-1',
        difficulty: 'Junior → Senior',
        title: 'Drill 1: Prevent Duplicate Messages on Flaky 3G',
        prompt:
          'Alice hits Send in a subway tunnel. The server receives and saves the message, but the TCP ACK drops before reaching Alice’s phone. Alice’s app retries 3 seconds later. How do you ensure Bob does not see the message twice?',
        hints: [
          'The client needs to generate a stable identifier before the first network attempt.',
          'How does the server check it quickly without scanning the whole message table?'
        ],
        solution:
          'Generate a UUID `client_msg_id` on the client when the user taps Send and reuse it across all retries. On the server, check a short-TTL Redis deduplication key (`SET dedup:{channel_id}:{client_msg_id} {server_msg_id} NX EX 300`). If the key already exists, skip DB insertion and immediately return the original `server_msg_id` ACK.'
      },
      {
        id: 'drill-chat-2',
        difficulty: 'Senior',
        title: 'Drill 2: Fix a Hot ScyllaDB Partition in a Viral Discord Channel',
        prompt:
          'A gaming announcement drops in a 200,000-member channel. Within 5 seconds, 80,000 users open the channel and request the latest 50 messages, pegging one ScyllaDB node to 100% CPU. How do you fix both the schema and the read path?',
        hints: [
          'All 80,000 users are asking for the exact same latest 50 messages.',
          'Think about Request Coalescing (singleflight) and hot-channel caching.'
        ],
        solution:
          '1. Read Path: Add a Data Service / Request Coalescing layer (singleflight) in front of ScyllaDB keyed by `(channel_id, latest_page)` + a 2-second L1/Redis cache of the newest 50 messages for hot channels. 80,000 requests collapse into 1 DB read.\n2. Schema: Ensure the partition key includes a time bucket `(channel_id, bucket)` so partitions stay bounded (< 100 MB) and old history doesn’t bloat active partitions.'
      },
      {
        id: 'drill-chat-3',
        difficulty: 'Senior → Staff',
        title: 'Drill 3: Design Unread Message Counts Across 100 Channels',
        prompt:
          'A Slack user belongs to 100 channels and opens the app. The sidebar must show the exact unread badge count (or bold dot) for every channel without running 100 `COUNT(*)` queries on the message table. How do you design this?',
        hints: [
          'Track two monotonically increasing numbers per channel: `latest_msg_seq` and the user’s `last_read_seq`.',
          'What is the difference between a channel having "unread dot" vs "exact mention badge"?'
        ],
        solution:
          'Maintain a tiny `channel_meta` cache storing `latest_seq` per channel and a per-user `read_markers` table storing `(user_id, channel_id, last_read_seq, unread_mentions)`. On app open, fetch the user’s 100 read markers in 1 batch and compare against `latest_seq`: `unread = latest_seq - last_read_seq` (capped at "99+" in UI). Increment `unread_mentions` only on explicit `@mentions`.'
      }
    ],

    ankiDeck: [
      {
        id: 'anki-chat-1',
        level: 'Intern',
        tag: 'Must Remember · Protocols',
        front: 'Why are WebSockets preferred over HTTP Short Polling and Long Polling for real-time chat?',
        back: 'WebSockets provide full-duplex, low-overhead bidirectional messaging over a single persistent TCP connection, eliminating repeated HTTP handshakes, header bloat, and polling latency.'
      },
      {
        id: 'anki-chat-2',
        level: 'Junior',
        tag: 'Must Remember · Ordering',
        front: 'Why should chat messages be ordered by server-assigned Snowflake IDs instead of client timestamps?',
        back: 'Client device clocks suffer from clock skew and manual manipulation. Server-assigned Snowflake or per-channel sequence IDs guarantee all participants see a consistent, monotonic order.'
      },
      {
        id: 'anki-chat-3',
        level: 'Senior',
        tag: 'Must Remember · Storage',
        front: 'What is the ideal Cassandra/ScyllaDB primary key for chat messages, and why include a time `bucket`?',
        back: '`PRIMARY KEY ((channel_id, bucket), message_id)` with `CLUSTERING ORDER BY (message_id DESC)`. The time bucket (e.g., 10 days) prevents busy channels from creating unbounded gigabyte-sized hot partitions.'
      },
      {
        id: 'anki-chat-4',
        level: 'Senior',
        tag: 'Must Remember · Presence',
        front: 'How do you prevent "Presence Storms" when millions of mobile users briefly lose signal?',
        back: '1. Use a 30–60s heartbeat TTL grace period before flipping status to offline.\n2. Avoid eager fan-out to all friends; use lazy/viewport presence lookups (`MGET`) for currently visible contacts.'
      },
      {
        id: 'anki-chat-5',
        level: 'Staff',
        tag: 'Must Remember · Reliability',
        front: 'How do you deploy a stateful WebSocket Gateway holding 250,000 connections without causing a reconnect storm?',
        back: 'Drain gracefully: stop routing new sockets to the node, send `GOAWAY` frames telling clients to reconnect with randomized jitter over 2–5 minutes, and validate reconnects via stateless JWTs.'
      }
    ],

    quiz: [
      {
        id: 'q-chat-1',
        level: 'Junior',
        question: 'Alice’s mobile app retries sending a chat message because the ACK packet was lost on a flaky cellular network. How should the backend prevent duplicate messages?',
        options: [
          'Disable retries on the mobile client',
          'Require clients to attach a unique `client_msg_id` per message and deduplicate retries on the server using a Redis/DB idempotency check',
          'Use UDP instead of TCP',
          'Compare the message text string against the previous message'
        ],
        correctIndex: 1,
        explanation: 'At-least-once delivery paired with a client-generated UUID (`client_msg_id`) lets the server safely deduplicate retries while still allowing a user to intentionally type "ok" twice in a row.'
      },
      {
        id: 'q-chat-2',
        level: 'Senior',
        question: 'Why does per-user inbox fan-out work well for WhatsApp groups (< 500 members) but fail for a 100,000-member Discord channel?',
        options: [
          'Discord does not use WebSockets',
          'Writing 100,000 inbox copies for every single chat message creates massive write amplification; mega-channels instead store once under `channel_id` and broadcast via channel-level Pub/Sub',
          'Cassandra cannot store more than 500 rows',
          'Snowflake IDs only work for small groups'
        ],
        correctIndex: 1,
        explanation: 'Mega-channels write the message once to `(channel_id, bucket)` and route via Pub/Sub only to Gateways with active viewers, avoiding 100k DB writes per message.'
      },
      {
        id: 'q-chat-3',
        level: 'Senior',
        question: 'In a Cassandra/ScyllaDB chat schema `PRIMARY KEY ((channel_id, bucket), message_id)`, what is the purpose of `bucket`?',
        options: [
          'To encrypt the message content',
          'To bound partition size over time so high-volume channels do not create giant hot partitions',
          'To store the sender’s user ID',
          'To sort messages alphabetically'
        ],
        correctIndex: 1,
        explanation: 'Partitioning by `(channel_id, time_bucket)` keeps every partition under a healthy size limit (e.g., tens of MB) while still allowing fast sequential range scans of recent messages.'
      },
      {
        id: 'q-chat-4',
        level: 'Staff',
        question: 'What is the main architectural consequence of enabling Signal-protocol End-to-End Encryption (E2EE) in a chat system?',
        options: [
          'WebSockets can no longer be used',
          'The server cannot read plaintext message bodies, which disables server-side full-text search and requires per-device key management',
          'Messages can no longer be ordered by Snowflake ID',
          'Media files must be sent inside JSON WebSocket frames'
        ],
        correctIndex: 1,
        explanation: 'With E2EE, servers only see opaque ciphertext — so search must happen on-device, and multi-device delivery requires encrypting keys for each recipient device (e.g., via PreKey bundles and Sender Keys).'
      }
    ],

    ste100: {
      definedTerms: [
        { term: 'WebSocket', definition: 'A persistent two-way network connection between a client and a chat gateway.' },
        { term: 'Chat Gateway', definition: 'A stateful server that holds open WebSocket connections for online users.' },
        { term: 'Session Registry', definition: 'A Redis store that maps each online user ID to a Chat Gateway.' },
        { term: 'Snowflake ID', definition: 'A server-generated 64-bit message ID that orders messages in time sequence.' },
        { term: 'Client Message ID', definition: 'A unique UUID created by the sender app to prevent duplicate sends.' },
        { term: 'Presence', definition: 'The online or offline status of a user tracked with periodic heartbeats.' },
        { term: 'E2EE', definition: 'End-to-end encryption where only sender and recipient devices hold decryption keys.' }
      ],
      pass1: {
        title: 'Core Function of a Real-Time Chat System',
        summary: 'A chat system delivers messages in milliseconds over open connections. It stores chat history for offline users.',
        sections: [
          {
            heading: 'Why You Use WebSockets',
            text: 'HTTP polling wastes bandwidth and adds delay. A WebSocket keeps one open line so the server pushes new messages immediately.'
          },
          {
            heading: 'Basic 1-on-1 Message Procedure',
            steps: [
              'User A sends a message over a WebSocket to Gateway 1.',
              'Gateway 1 writes the message to the database with a server Snowflake ID.',
              'Gateway 1 checks the Session Registry to find User B.',
              'If User B is online on Gateway 2, Gateway 1 forwards the message there.',
              'Gateway 2 pushes the message to User B over User B WebSocket.',
              'If User B is offline, the system sends a mobile push notification.'
            ]
          },
          {
            heading: 'Core Chat Rules',
            rules: [
              'Split the system into stateless HTTP APIs and stateful WebSocket Gateways.',
              'Never trust the sender phone clock to order messages in a conversation.',
              'Use Client Message IDs so network retries do not create duplicate messages.'
            ]
          }
        ]
      },
      pass2: {
        title: 'Storage, Group Fan-Out, and Presence Scaling',
        summary: 'Partition message history by channel and time. Choose group delivery patterns based on group size.',
        sections: [
          {
            heading: 'Storage and Ordering Design',
            rules: [
              'Store messages in Cassandra or ScyllaDB partitioned by (channel_id, time_bucket).',
              'Sort messages inside each partition by Snowflake ID in descending order.',
              'Track per-device sync cursors so users receive missed messages after reconnecting.'
            ]
          },
          {
            heading: 'Group Chat Delivery Rules',
            rules: [
              'For small groups (under 500 users), copy message pointers to each member inbox.',
              'For large channels (10,000+ users), broadcast to online members over channel Pub/Sub.',
              'Upload images and videos directly to S3 with pre-signed URLs, not over WebSockets.'
            ]
          },
          {
            heading: 'Scalable Presence Procedure',
            steps: [
              'Each online client sends a heartbeat every 30 seconds.',
              'The presence service updates a Redis key with a 45-second TTL.',
              'Wait 10 to 15 seconds after disconnect before marking a user offline.',
              'Fetch friend status lazily when the user opens a chat list.'
            ]
          }
        ]
      },
      pass3: {
        title: 'Interview Design and Sizing Procedure',
        summary: 'Size the WebSocket fleet, message storage, and presence QPS first. Address ordering, retries, and media separately.',
        sections: [
          {
            heading: 'Whiteboard Checklist',
            steps: [
              'Estimate concurrent WebSocket connections and divide by 200,000 sockets per gateway.',
              'Calculate daily message write QPS and annual storage with 3x replication.',
              'Draw the Session Registry lookup and cross-gateway routing path.',
              'Explain Sent, Delivered, and Read receipt state transitions.',
              'Separate small-group fan-out from mega-channel Pub/Sub delivery.'
            ]
          },
          {
            heading: 'Clear Tradeoff Statements',
            rules: [
              'State the ordering rule: "We use per-channel Snowflake IDs because device clocks drift."',
              'State the presence tradeoff: "Lazy status pull avoids broadcast storms when users reconnect."',
              'State the media rule: "Only small metadata URLs travel through WebSocket gateways."'
            ]
          }
        ]
      },
      pass4: {
        title: 'Gateway Drains, E2EE, and Multi-Region Routing',
        summary: 'Operating stateful gateways requires controlled restarts and safe encryption boundaries. Protect servers from reconnect storms.',
        sections: [
          {
            heading: 'Graceful Gateway Deployment',
            rules: [
              'Never kill a gateway with 200,000 live sockets at once during a deploy.',
              'Send a reconnect hint with random jitter so clients drain smoothly over minutes.',
              'Coalesce read receipts and typing events on large channels to cap fan-out load.'
            ]
          },
          {
            heading: 'End-to-End Encryption Tradeoffs',
            rules: [
              'Under E2EE, servers store opaque ciphertext and cannot run server-side full-text search.',
              'Encrypt messages per recipient device using Signal PreKey bundles and Sender Keys.',
              'Do not enable E2EE for compliance-audited workplace chats that require server search.'
            ]
          }
        ]
      }
    }
  },

  'case-rate-limiter': {
    id: 'case-rate-limiter',
    category: '8. End-to-End Interview Case Studies',
    title: 'Design a Distributed Rate Limiter',
    subtitle:
      'Protect APIs from abuse, DDoS, and noisy neighbors at 1M+ QPS: Token Bucket vs Leaky Bucket vs Sliding Window, atomic Redis Lua scripts, race conditions, fail-open vs fail-closed, and global multi-region quotas.',
    readingTime: '22 min',
    sources: [
      'Alex Xu — System Design Interview Vol. 1 Ch. 4 (Design a Rate Limiter)',
      'Stripe Engineering — Scaling Your API with Rate Limiters',
      'Cloudflare Blog — How We Built Rate Limiting Capable of Scaling to Millions of Domains'
    ],
    goals: [
      {
        label: 'Understand',
        text: 'Where rate limiters live (API Gateway / Envoy / App Middleware), standard HTTP 429 headers, and why local in-memory counters break in distributed clusters.'
      },
      {
        label: 'Talk Tradeoffs',
        text: 'Compare Token Bucket, Leaky Bucket, Fixed Window Counter, Sliding Window Log, and Sliding Window Counter on burstiness, memory, and boundary spikes.'
      },
      {
        label: 'Pass Interviews',
        text: 'Eliminate Redis read-modify-write race conditions using atomic Lua scripts, and design dynamic rule distribution without DB calls.'
      },
      {
        label: 'Apply in Production',
        text: 'Handle Redis outages (Fail-Open vs Fail-Closed), multi-region eventual quota syncing, and adaptive/priority load shedding.'
      }
    ],

    levels: {
      layman: {
        headline: 'A Bouncer with a Clicker at the Club Door',
        analogy:
          'Imagine a popular nightclub that can safely hold 100 people per minute entering the door. A bouncer stands at the entrance with a clicker: if a single VIP bus dumps 500 people at once, the bouncer lets 100 in and politely tells the rest "Wait 10 seconds and try again" so the club doesn’t get crushed.',
        sections: [
          {
            title: 'Why Every Serious API Needs a Rate Limiter',
            bullets: [
              'Stop Attacks & Bots: Prevents password brute-forcing, credential stuffing, and DDoS floods from taking down your servers.',
              'Prevent Noisy Neighbors: Stops one buggy customer script stuck in a `while(true)` loop from starving every other customer.',
              'Control Costs & Billing Tiers: Enforces Free (60 req/min) vs Pro (6,000 req/min) plans and protects expensive downstream paid APIs (like SMS or LLM calls).'
            ]
          },
          {
            title: 'What Happens When You Hit the Limit?',
            body: 'Instead of crashing or silently hanging, the server immediately returns HTTP `429 Too Many Requests` along with a `Retry-After` header telling the client exactly how many seconds to wait before trying again.'
          }
        ],
        callout: {
          type: 'tip',
          title: 'One-Sentence Mental Model',
          text: 'A rate limiter is a ultra-fast, low-memory gatekeeper that counts recent requests per key (user, IP, API key) and rejects excess traffic with HTTP 429 before it reaches your backend.'
        }
      },

      intern: {
        headline: 'Placement, HTTP 429 Headers, and the 5 Classic Algorithms',
        analogy:
          'Choosing a rate-limiting algorithm is like choosing how to ration water: a bucket that refills steadily and allows short bursts (Token Bucket), a funnel that drips at a strictly constant pace (Leaky Bucket), or counting glasses per clock minute (Fixed Window).',
        sections: [
          {
            title: 'Where Should the Rate Limiter Live?',
            bullets: [
              'API Gateway / Edge Proxy (Envoy, Kong, Cloudflare, AWS API Gateway): Best default! Blocks abusive traffic before it consumes app server CPU or DB connections.',
              'Application Middleware: Useful when limits depend on deep business logic (e.g., "max 3 password resets per verified account").'
            ]
          },
          {
            title: 'The 5 Rate-Limiting Algorithms',
            bullets: [
              '1. Token Bucket (Most Popular — Stripe, AWS): Bucket holds up to `B` tokens, refills at rate `R`/sec. Each request consumes 1 token. Allows controlled bursts up to `B` and uses O(1) memory per key.',
              '2. Leaky Bucket (Queue): Requests enter a fixed-size FIFO queue and drain at a constant rate `R`. Smooths outbound traffic completely (great for protecting fragile legacy backends), but bursts experience queueing delay.',
              '3. Fixed Window Counter: Count requests in fixed time buckets (e.g., `12:00–12:01`). Tiny memory (1 integer), BUT suffers the **Boundary Spike Bug**: 100 requests at `12:00:59` + 100 at `12:01:01` = 200 requests in 2 seconds (2x the limit!).',
              '4. Sliding Window Log: Store exact timestamp of every request in a Redis Sorted Set; prune timestamps older than `now - window`. 100% accurate, but high memory (stores every timestamp!).',
              '5. Sliding Window Counter (Cloudflare Favorite): Hybrid of Fixed Window + Weighted Overlap: `est = prev_window_count * overlap_pct + curr_window_count`. O(1) memory (just 2 integers!) and eliminates ~99.9% of boundary spikes.'
            ]
          },
          {
            title: 'Standard Response Headers',
            bullets: [
              '`X-RateLimit-Limit`: Max requests allowed in the window.',
              '`X-RateLimit-Remaining`: Remaining tokens/requests.',
              '`Retry-After`: Seconds until the client should retry (sent on `429 Too Many Requests`).'
            ]
          }
        ],
        callout: {
          type: 'warn',
          title: 'Never Use Local Server RAM Alone in a Multi-Server Fleet',
          text: 'If you have 10 API servers each tracking a 100 req/min limit in local memory, a user round-robined across all 10 servers can send 1,000 req/min! Distributed fleets need a shared store (like Redis) — or sticky/synchronized quotas.'
        }
      },

      junior: {
        headline: 'Distributed State with Redis & Eliminating Race Conditions',
        analogy:
          'If two API servers read `count = 99` from Redis at the exact same millisecond, both think "under 100, allow it!" and both write `100` back — letting 101 requests slip through. You need an atomic check-and-increment inside Redis.',
        sections: [
          {
            title: 'The Read-Modify-Write Race Condition',
            body: 'Doing `GET key` in app code, checking `if count < limit`, and then `INCR key` is NOT atomic under concurrency. At 10k QPS, dozens of requests can read `99` simultaneously and bypass the limit.'
          },
          {
            title: 'The Production Fix: Atomic Redis Lua Scripts',
            bullets: [
              'Redis executes Lua scripts atomically on its single-threaded event loop — no other command can interleave between reading the token count, refilling based on elapsed time, and decrementing.',
              'A single `EVALSHA` call also cuts network round trips from 2–3 RTTs down to 1 RTT (< 1 ms in the same datacenter).'
            ]
          }
        ],
        code: `-- Atomic Token Bucket in Redis Lua (1 RTT, Zero Race Conditions)
-- KEYS[1] = "rl:{userId}", ARGV = { capacity, refill_rate_per_sec, now_sec, requested }
local key = KEYS[1]
local capacity = tonumber(ARGV[1])
local rate = tonumber(ARGV[2])
local now = tonumber(ARGV[3])
local requested = tonumber(ARGV[4])

local data = redis.call("HMGET", key, "tokens", "last_refill")
local tokens = tonumber(data[1]) or capacity
local last_refill = tonumber(data[2]) or now

-- Refill tokens proportionally to elapsed time
local elapsed = math.max(0, now - last_refill)
tokens = math.min(capacity, tokens + elapsed * rate)

local allowed = 0
if tokens >= requested then
  tokens = tokens - requested
  allowed = 1
end

redis.call("HMSET", key, "tokens", tokens, "last_refill", now)
redis.call("EXPIRE", key, math.ceil(capacity / rate) * 2)
return { allowed, math.floor(tokens) }`,
        callout: {
          type: 'tip',
          title: 'Always Set an EXPIRE on Rate-Limit Keys!',
          text: 'Every rate-limit bucket must carry a TTL (e.g., 2× the full refill window) so inactive users/IPs automatically vanish from Redis RAM instead of leaking memory forever.'
        }
      },

      senior: {
        headline: 'Dynamic Rules, Fail-Open vs. Fail-Closed & High Availability',
        analogy:
          'Your rate limiter sits in front of 100% of your company’s traffic. If Redis hiccups for 5 seconds, do you let traffic through slightly unthrottled (Fail-Open) or shut down your entire website (Fail-Closed)?',
        sections: [
          {
            title: 'Fail-Open vs. Fail-Closed (Critical Reliability Choice)',
            bullets: [
              'Fail-Open (Default for most consumer/SaaS APIs): If Redis times out (> 5 ms), allow the request through (optionally falling back to a conservative local in-memory limiter) and alert on-call. Availability beats strict throttling.',
              'Fail-Closed (Security/Billing Critical): For login endpoints, OTP SMS senders, or paid LLM gateways where abuse causes direct financial loss or account takeover, reject or fall back to strict local limits if Redis is unreachable.'
            ]
          },
          {
            title: 'Rule Configuration & Zero-Latency Reloads',
            bullets: [
              'Never query Postgres for rate-limit rules (`tier = pro -> 1000/min`) on every API request!',
              'Store rules in Git/DB/Config Service, compile into a compact snapshot, and push/poll updates every 30s into local in-process memory on every API Gateway node.'
            ]
          },
          {
            title: 'Sharding & Hot-Key Defense',
            body: 'Shard Redis Cluster by `{limit_key}` (e.g., `user_id` or `ip`). If a DDoS attack hammers a single IP or a giant corporate NAT IP at 200k QPS, one Redis shard can saturate. Mitigate with a local L1 "already-blocked" cache on each Gateway node: once Redis says `allowed = 0` with `Retry-After = 10s`, cache the block locally in Gateway RAM for 1–2s so subsequent flood packets never even touch Redis!'
          }
        ],
        callout: {
          type: 'ddia',
          title: 'DDIA Insight: Bounded Overhead on the Critical Path',
          text: 'A rate limiter adds latency to EVERY request in your company. Enforce aggressive client timeouts (e.g., 2–5 ms) on Redis calls, keep Lua scripts O(1), and use connection pooling + pipelining.'
        }
      },

      staff: {
        headline: 'Multi-Region Global Quotas, Local Batching & Adaptive Load Shedding',
        analogy:
          'Making a user in Tokyo wait 150 ms for a Redis check in Virginia just to enforce a rate limit defeats the point of having a Tokyo datacenter. Instead, give Tokyo a local quota allowance and sync deltas asynchronously.',
        sections: [
          {
            title: 'Multi-Region Rate Limiting Without 150 ms Cross-Region RTTs',
            bullets: [
              'Approach 1 — Regional Independence (Simplest): If users are geo-routed to their nearest region, enforce limits locally per region. Downside: a distributed attacker hitting US, EU, and AP simultaneously can consume 3× the quota.',
              'Approach 2 — Async Delta Sync / CRDT Gossip (Cloudflare / Envoy Global): Each PoP/region maintains a local in-memory counter for sub-millisecond decisions and gossips/flushes counter deltas every 100–500 ms to a regional/global aggregator. Trades a tiny ~500 ms eventual-consistency overshoot for 0 ms cross-region latency.',
              'Approach 3 — Local Token Leasing (Batching): Gateway nodes lease a small batch of tokens (e.g., 10 tokens at a time) from Redis for high-QPS API keys, cutting Redis QPS by 10× with bounded burst inaccuracy.'
            ]
          },
          {
            title: 'Beyond Static Limits: Concurrency Limiters & Adaptive Load Shedding',
            bullets: [
              'Static RPS limits fail when a backend slows down (e.g., a DB lock makes 50 RPS saturate all worker threads when 500 RPS used to be fine).',
              'Combine Token Bucket rate limiting (per-user fairness) with **In-Flight Concurrency Limiting** (Stripe’s concurrency limiter + Little’s Law / Netflix Gradient2 / TCP Vegas) that dynamically shrinks allowed concurrency as p99 latency rises.',
              'Add **Priority-Based Load Shedding**: assign every request a priority (`P0: checkout/payments`, `P1: core reads`, `P2: analytics/bots`) so under overload, the gateway sheds P2 first while P0 stays 100% healthy.'
            ]
          }
        ],
        callout: {
          type: 'tip',
          title: 'Staff Interview Signal: Rate Limiting vs. Load Shedding',
          text: 'Distinguish **Rate Limiting** (caller-centric: "You exceeded your 100 req/min contract — 429") from **Load Shedding** (server-centric: "My backend is overloaded — drop low-priority traffic with 503 regardless of caller quota"). Production systems like Stripe and Google SRE use both together.'
        }
      }
    },

    designPattern: {
      patternName: 'Edge Gateway Atomic Token-Bucket & Sliding-Window Pattern',
      category: 'Traffic Shaping, API Protection & Resilience Pattern',
      context:
        'A multi-tenant distributed API platform serves hundreds of thousands of requests per second across stateless gateways and must enforce per-user, per-IP, and per-endpoint quotas with < 2 ms overhead.',
      problem:
        'How do you enforce accurate, race-free rate limits across a horizontally scaled fleet without adding noticeable latency, leaking memory, or turning the rate limiter itself into a single point of failure?',
      forces: [
        'Accuracy vs. Latency: Global synchronous counters are exact but add cross-region RTTs; local batched/gossiped counters are sub-ms but allow brief overshoots.',
        'Burst Tolerance vs. Traffic Smoothing: Token Bucket allows healthy bursts; Leaky Bucket smooths bursts at the cost of queueing latency.',
        'Availability vs. Strictness: Fail-open preserves uptime during cache outages; fail-closed protects security/billing endpoints.',
        'Memory vs. Precision: Sliding Window Log is exact but O(N) memory; Sliding Window Counter and Token Bucket are O(1) memory.'
      ],
      solution:
        'Deploy rate-limiting middleware at the API Gateway/Edge tier with locally cached rules, execute O(1) Token Bucket or Sliding Window Counter updates via atomic Redis Lua scripts (1 RTT) with key TTLs, cache active blocks locally for 1–2s to survive DDoS hot keys, and configure per-endpoint fail-open/fail-closed policies.',
      consequences: {
        benefits: [
          'Sub-2ms critical-path overhead with zero race conditions.',
          'O(1) memory per active key (~100 bytes) with automatic TTL cleanup.',
          'Protects downstream databases and services from cascading overload.'
        ],
        liabilities: [
          'Adds an external Redis dependency to the API gateway layer.',
          'Multi-region eventual sync allows brief quota overshoots during distributed bursts.',
          'Static RPS limits alone do not protect against slow-query exhaustion (pair with concurrency limits).'
        ]
      },
      antiPatterns: [
        {
          name: 'Non-Atomic GET-Then-INCR in Application Code',
          desc: 'Allows concurrent requests to pass the limit simultaneously under high load and doubles network RTTs.'
        },
        {
          name: 'Using Sliding Window Log for High-QPS Keys',
          desc: 'Storing every timestamp in a Redis ZSET for a 10,000 req/min API key explodes RAM and causes O(log N) ZREMRANGEBYSCORE CPU spikes.'
        },
        {
          name: 'Blocking Redis Calls Without Aggressive Timeouts',
          desc: 'A 5-second Redis timeout on a gateway turns a minor cache blip into a total thread-pool exhaustion outage across all APIs.'
        }
      ],
      realWorldExamples: [
        'Stripe: Multi-layer Redis-backed Token Bucket + Concurrency Limiter + Priority Load Shedder.',
        'Cloudflare: Edge-local Sliding Window Counter with async PoP-level synchronization handling millions of domains.',
        'Envoy Proxy / Lyft: Global Rate Limit Service (`envoyproxy/ratelimit`) backed by Redis with local fallback.'
      ]
    },

    simulatorPatterns: [
      {
        id: 'token-bucket-lua',
        name: 'Token Bucket + Redis Lua (Recommended)',
        bestFor: 'General public APIs needing controlled bursts & O(1) memory',
        nodes: {
          app: 'API Gateway (cached rules)',
          cache: 'Redis Cluster (atomic Lua)',
          db: 'Rule Config DB (async sync)'
        },
        steps: [
          'Gateway loads caller’s rule `(capacity=100, rate=10/s)` from local RAM.',
          'Gateway runs 1-RTT `EVALSHA` Lua script on Redis shard for `rl:{user_id}`.',
          'Lua refills tokens based on `now - last_refill`, checks `>= 1`, decrements, sets TTL.',
          'If allowed → forward to backend with `X-RateLimit-Remaining`; if denied → return `429` + `Retry-After`.'
        ],
        tradeoff: 'O(1) memory, zero race conditions, handles legitimate bursts gracefully. Needs clock consistency (use Redis `TIME` or server NTP).'
      },
      {
        id: 'sliding-window-counter',
        name: 'Sliding Window Counter (Cloudflare Style)',
        bestFor: 'Smooth, accurate per-minute/hour quotas with O(1) memory',
        nodes: {
          app: 'Edge Gateway',
          cache: 'Redis (2 window counters)',
          db: 'Config Store'
        },
        steps: [
          'Maintain two integer counters per key: `prev_window` and `curr_window`.',
          'Compute weighted estimate: `count = prev * (1 - elapsed_pct) + curr`.',
          'If `count < limit`, atomically `INCR curr_window` and allow; else return `429`.'
        ],
        tradeoff: 'Eliminates the 2× Fixed Window boundary spike while using only 2 integers per key. Tiny (~0.003%) approximation error assuming uniform previous-window distribution.'
      },
      {
        id: 'local-gossip-edge',
        name: 'Edge-Local Counters + Async Delta Sync',
        bestFor: 'Global multi-region APIs requiring < 0.1 ms overhead',
        nodes: {
          app: 'Edge PoP (in-memory bucket)',
          cache: 'Regional Redis (async sync)',
          db: 'Global Policy Store'
        },
        steps: [
          'Each Edge node checks and increments its local RAM counter in < 0.05 ms (zero network hop).',
          'Every 250 ms, nodes flush deltas to regional Redis and pull updated global totals.',
          'If a key crosses the global threshold, all nodes block it within one sync interval.'
        ],
        tradeoff: 'Zero critical-path network latency and survives Redis outages effortlessly. Downside: allows brief overshoot during the 250 ms sync window.'
      }
    ],

    tradeoffMatrix: [
      {
        strategy: 'Token Bucket (Redis Lua)',
        readLatency: '0.5–1.5 ms (1 RTT)',
        writeLatency: 'Same (atomic check+decr)',
        consistency: 'Strong (per-region)',
        durability: 'Ephemeral (RAM + TTL)',
        bestUseCase: 'General SaaS / REST APIs allowing controlled bursts (Stripe, AWS)'
      },
      {
        strategy: 'Leaky Bucket (Queue)',
        readLatency: 'Queueing delay under burst',
        writeLatency: 'Constant drain rate',
        consistency: 'Strong',
        durability: 'Ephemeral / Queue',
        bestUseCase: 'Smoothing traffic into fragile downstream legacy systems'
      },
      {
        strategy: 'Fixed Window Counter',
        readLatency: '0.5–1 ms (`INCR`)',
        writeLatency: 'Same',
        consistency: 'Strong (2× boundary spike)',
        durability: 'Ephemeral',
        bestUseCase: 'Simple internal limits where 2× edge bursts are acceptable'
      },
      {
        strategy: 'Sliding Window Counter',
        readLatency: '0.5–1.5 ms (Lua)',
        writeLatency: 'Same',
        consistency: 'Near-exact (~99.9%)',
        durability: 'Ephemeral (2 ints/key)',
        bestUseCase: 'High-scale edge limiting without boundary spikes (Cloudflare)'
      }
    ],

    capacityMath: {
      scenario: '1M total API QPS across 10M active users/keys, Token Bucket in Redis Cluster',
      steps: [
        '1. Memory per Key: Key `"rl:u:12345678"` (~16 B) + Hash `{tokens, last_refill}` (~40 B) + Redis dict/metadata overhead (~64 B) ≈ 120 bytes/key.',
        '2. Total RAM Needed: 10M active keys × 120 B ≈ 1.2 GB raw → ~3–4 GB with fragmentation & replication headroom. (Memory is tiny!)',
        '3. Throughput Bottleneck (CPU/NIC, NOT RAM): 1 Redis primary safely handles ~80,000 Lua `EVALSHA` ops/sec.',
        '4. Cluster Sizing: 1,000,000 QPS / 80,000 ops/sec ≈ 13 primary shards → provision 16–20 primaries (+ 16–20 replicas for HA) so utilization stays < 65% during peak spikes.',
        '5. Hot-Key Optimization: Adding a 1-second local L1 "blocked" cache on Gateway nodes cuts Redis QPS by 95%+ during DDoS floods.'
      ]
    },

    interviewPlaybook: {
      scripts: [
        {
          level: 'Junior Bar',
          prompt: 'Which rate-limiting algorithm would you choose and how would you store the counters?',
          answer:
            '"I’ll place the rate limiter at the API Gateway using Token Bucket (O(1) memory, allows short legitimate bursts) backed by Redis so all gateway instances share state. On limit exceeded, I’ll return HTTP 429 with `Retry-After` and `X-RateLimit-Remaining` headers."'
        },
        {
          level: 'Senior Bar',
          prompt: 'How do you avoid race conditions in Redis and survive a Redis outage?',
          answer:
            '"Naive `GET` then `INCR` races under concurrency, so I’ll run the Token Bucket refill-and-decrement inside an atomic Redis Lua script (`EVALSHA`, 1 RTT) with a TTL on every key to prevent memory leaks. Rules are cached in gateway RAM and refreshed asynchronously. If Redis times out (> 5 ms), I’ll fail-open for general read APIs (with a conservative local fallback) and fail-closed for sensitive endpoints like login or SMS OTP."'
        },
        {
          level: 'Staff Bar',
          prompt: 'How do you enforce global limits across 5 continents without adding 150 ms latency?',
          answer:
            '"I’ll avoid synchronous cross-region Redis calls on the critical path. Each region enforces limits locally using in-memory/regional Redis counters (or leases small token batches for high-QPS keys) and asynchronously syncs counter deltas every ~250 ms across regions — trading a tiny bounded overshoot for < 1 ms latency. I’ll also pair static RPS rate limiting with adaptive in-flight concurrency limiting and priority load shedding so slow downstream queries can’t cascade into an outage."'
        }
      ],
      traps: [
        {
          question: 'Trap 1: "What is the Fixed Window boundary problem?"',
          answer:
            'If a limit is 100 req/min, a user can send 100 requests at `12:00:59` and 100 requests at `12:01:01` — squeezing 200 requests (2× the limit) into 2 seconds. Fix with Token Bucket or Sliding Window Counter.'
        },
        {
          question: 'Trap 2: "Why not use Redis `MULTI/EXEC` transactions instead of Lua?"',
          answer:
            'In Redis `MULTI/EXEC`, you cannot branch conditionally on a value read inside the same transaction without optimistic `WATCH` retries — which thrash and fail repeatedly under high contention. A Lua script executes atomically with zero retries in 1 RTT.'
        },
        {
          question: 'Trap 3: "If a single IP launches a 500k QPS DDoS attack, won’t it melt one Redis shard?"',
          answer:
            'Yes! Once Redis returns `allowed = 0`, cache that blocked key locally in Gateway RAM for 1–2 seconds (or push it to edge WAF/Cloudflare). Subsequent attack packets are rejected locally in microseconds without touching Redis.'
        }
      ]
    },

    githubRepos: [
      {
        name: 'envoyproxy/ratelimit',
        url: 'https://github.com/envoyproxy/ratelimit',
        tag: 'Production OSS',
        description: 'Lyft/Envoy’s battle-tested Go/gRPC distributed rate-limiting service backed by Redis.'
      },
      {
        name: 'redis/redis',
        url: 'https://github.com/redis/redis',
        tag: 'Core Engine',
        description: 'Redis source and Lua scripting engine powering atomic distributed rate limiters across the industry.'
      },
      {
        name: 'Netflix/concurrency-limits',
        url: 'https://github.com/Netflix/concurrency-limits',
        tag: 'Adaptive Limiting',
        description: 'Netflix’s adaptive concurrency limiter (AIMD / Vegas / Gradient2) inspired by TCP congestion control.'
      }
    ],

    drills: [
      {
        id: 'drill-rl-1',
        difficulty: 'Junior → Senior',
        title: 'Drill 1: Spot the Bug in a Multi-Server Rate Limiter',
        prompt:
          'A team writes `const n = await redis.incr(key); if (n === 1) await redis.expire(key, 60);`. One month later, Redis runs out of memory with millions of keys that have `TTL = -1` (never expire). What caused this and how do you fix it?',
        hints: [
          'What happens if the app server crashes between `INCR` and `EXPIRE`?',
          'How do you make both commands atomic?'
        ],
        solution:
          'Because `INCR` and `EXPIRE` are two separate network calls, any process crash or network drop between them leaves a permanent key with no TTL (`TTL = -1`). Fix by executing both inside a single atomic Lua script (or `SET key 1 EX 60 NX` + `INCR`).'
      },
      {
        id: 'drill-rl-2',
        difficulty: 'Senior',
        title: 'Drill 2: Enforce Multi-Dimensional Quotas Atomically',
        prompt:
          'A single API request must pass THREE rules simultaneously: (1) 10 req/sec per user, (2) 1,000 req/min per organization, and (3) 50 req/sec globally on `/export`. If rule 3 fails, should rule 1’s token be refunded?',
        hints: [
          'Think about checking cheapest/strictest limits first, or passing all 3 checks before decrementing.',
          'What happens if the 3 keys hash to different Redis Cluster shards?'
        ],
        solution:
          '1. Check local/cheapest limits first (fail fast).\n2. If strict non-consumption on rejection is needed, either co-locate related user+org keys on the same Redis shard using hash tags (`rl:{org_42}:user_7`, `rl:{org_42}:total`) so one Lua script checks both atomically, OR accept slight pessimistic deduction (standard at scale: a rejected request still consumed gateway capacity, so not refunding is actually desirable against abuse!).'
      },
      {
        id: 'drill-rl-3',
        difficulty: 'Senior → Staff',
        title: 'Drill 3: Rate-Limit an LLM API by Token Weight, Not Request Count',
        prompt:
          'Your AI API has a limit of 100,000 LLM tokens/minute per customer, but you don’t know the exact output token count until the streaming response finishes 15 seconds later! How do you rate-limit accurately without letting a user launch 50 giant prompts in parallel?',
        hints: [
          'Think of a 2-phase Reservation + Reconciliation pattern (like a hotel credit-card hold).',
          'Use `prompt_tokens + max_tokens` upfront, then refund the unused difference.'
        ],
        solution:
          'Use **Reserve-and-Reconcile Token Bucket**:\n1. Before invoking the LLM, atomically deduct `estimated_cost = prompt_tokens + max_output_tokens` from the customer’s Token Bucket.\n2. When the stream finishes, compute `refund = estimated_cost - actual_total_tokens` and credit `refund` back to the bucket (capped at bucket capacity) via Lua. This prevents parallel quota bypass while staying fair on actual usage.'
      }
    ],

    ankiDeck: [
      {
        id: 'anki-rl-1',
        level: 'Intern',
        tag: 'Must Remember · Algorithms',
        front: 'Compare Token Bucket vs Leaky Bucket vs Sliding Window Counter in one line each.',
        back: '• Token Bucket: O(1) memory, allows controlled bursts up to bucket capacity (default for APIs).\n• Leaky Bucket: FIFO queue draining at constant rate, smooths all bursts.\n• Sliding Window Counter: O(1) memory (2 ints), weighted overlap eliminates Fixed Window 2× boundary spikes.'
      },
      {
        id: 'anki-rl-2',
        level: 'Junior',
        tag: 'Must Remember · Atomicity',
        front: 'Why must distributed Redis rate limiters use Lua scripts (`EVALSHA`) instead of `GET` + `INCR`?',
        back: 'App-level `GET` then `INCR` has a read-modify-write race condition under concurrency and takes 2 RTTs. A Redis Lua script runs atomically on Redis’s single thread in 1 RTT with zero races.'
      },
      {
        id: 'anki-rl-3',
        level: 'Senior',
        tag: 'Must Remember · Reliability',
        front: 'When should a rate limiter Fail-Open vs Fail-Closed if Redis is unreachable?',
        back: '• Fail-Open: Default for general customer APIs (preserve availability; optionally fall back to local RAM limit).\n• Fail-Closed: Security/cost-critical endpoints (login brute-force, SMS OTP, expensive billing APIs).'
      },
      {
        id: 'anki-rl-4',
        level: 'Senior',
        tag: 'Must Remember · DDoS',
        front: 'How do you stop a 500k QPS single-IP DDoS attack from melting one Redis rate-limiter shard?',
        back: 'Cache the "blocked" decision locally in each API Gateway’s L1 RAM for 1–2 seconds once Redis returns `allowed = 0`, absorbing the flood locally without hitting Redis.'
      },
      {
        id: 'anki-rl-5',
        level: 'Staff',
        tag: 'Must Remember · Architecture',
        front: 'What is the difference between Rate Limiting and Adaptive Load Shedding?',
        back: 'Rate Limiting is caller-centric (enforcing per-user/API-key quotas → HTTP 429). Load Shedding is server-centric (dropping low-priority traffic or shrinking in-flight concurrency when backend p99 latency spikes → HTTP 503).'
      }
    ],

    quiz: [
      {
        id: 'q-rl-1',
        level: 'Junior',
        question: 'A Fixed Window rate limiter allows 100 requests/minute. Why can a user still send 200 requests within 2 seconds?',
        options: [
          'Redis `INCR` is eventually consistent',
          'The user sends 100 requests at the last second of Window 1 (`12:00:59`) and 100 requests at the first second of Window 2 (`12:01:01`)',
          'HTTP 429 is ignored by browsers',
          'Fixed Window stores timestamps in a Sorted Set'
        ],
        correctIndex: 1,
        explanation: 'Fixed Window counters reset abruptly at window boundaries, allowing 2× the configured rate across a boundary. Token Bucket or Sliding Window Counter solves this.'
      },
      {
        id: 'q-rl-2',
        level: 'Senior',
        question: 'Why is Sliding Window Log (storing every request timestamp in a Redis Sorted Set) rarely used for high-throughput public APIs?',
        options: [
          'It is less accurate than Fixed Window',
          'Its memory and CPU scale O(N) with the number of requests per window, whereas Token Bucket and Sliding Window Counter are O(1)',
          'Redis does not support Sorted Sets',
          'It cannot return HTTP 429 headers'
        ],
        correctIndex: 1,
        explanation: 'Storing every timestamp consumes massive RAM for high-QPS keys (e.g., 10k req/min) and adds O(log N) cleanup overhead on every request.'
      },
      {
        id: 'q-rl-3',
        level: 'Senior',
        question: 'What is the primary scaling bottleneck of a Redis Cluster serving 1,000,000 rate-limit checks/sec across 10M active users?',
        options: [
          'RAM capacity (10M keys need > 10 TB)',
          'Disk IOPS for RDB snapshots',
          'Redis single-threaded CPU / network ops/sec per shard (~80k Lua ops/sec per shard)',
          'DNS lookup time'
        ],
        correctIndex: 2,
        explanation: '10M keys × ~120 B is only ~1.2 GB of RAM! The bottleneck is CPU/NIC throughput per shard, requiring ~16–20 primary shards to serve 1M QPS comfortably.'
      },
      {
        id: 'q-rl-4',
        level: 'Staff',
        question: 'How do global API gateways (like Cloudflare) enforce cross-region rate limits without adding a 150 ms cross-continent RTT to every request?',
        options: [
          'Route all global traffic to a single Redis instance in US-East',
          'Maintain edge-local in-memory counters for sub-millisecond decisions and asynchronously sync counter deltas across PoPs every few hundred milliseconds',
          'Disable rate limiting outside the primary region',
          'Use Paxos consensus on every HTTP request'
        ],
        correctIndex: 1,
        explanation: 'Edge-local counters with async delta sync keep critical-path latency near 0 ms while bounding global quota overshoot to a brief sync window.'
      }
    ],

    ste100: {
      definedTerms: [
        { term: 'Rate Limiter', definition: 'A control layer that caps how many requests a client sends in a time window.' },
        { term: 'Token Bucket', definition: 'An algorithm that refills tokens at a steady rate and allows short bursts.' },
        { term: 'Sliding Window Counter', definition: 'An algorithm that blends current and previous window counts to smooth bursts.' },
        { term: 'HTTP 429', definition: 'The Too Many Requests status code returned when a client exceeds its quota.' },
        { term: 'Lua Script', definition: 'A small script that executes atomically inside one Redis server call.' },
        { term: 'Fail-Open', definition: 'A policy that allows traffic through when the rate limiter backend fails.' },
        { term: 'Fail-Closed', definition: 'A policy that rejects traffic when the rate limiter backend fails.' }
      ],
      pass1: {
        title: 'Core Function of a Rate Limiter',
        summary: 'A rate limiter protects APIs from abuse and overload. It runs at the API gateway before backend services.',
        sections: [
          {
            heading: 'Why You Use a Rate Limiter',
            text: 'Unchecked bots and retry storms exhaust backend CPU and database connections. A rate limiter drops excess traffic early and returns HTTP 429.'
          },
          {
            heading: 'Basic Request Check Procedure',
            steps: [
              'The API gateway receives an incoming request.',
              'The gateway extracts the client key, such as user ID or IP address.',
              'The gateway checks the remaining quota for that key.',
              'If quota remains, the gateway forwards the request to the backend.',
              'If quota is zero, the gateway returns HTTP 429 with Retry-After headers.'
            ]
          },
          {
            heading: 'Core Algorithm Rules',
            rules: [
              'Use Token Bucket when you want steady limits plus controlled short bursts.',
              'Use Sliding Window Counter to avoid double-traffic spikes at window boundaries.',
              'Always return X-RateLimit-Remaining and Retry-After headers to guide clients.'
            ]
          }
        ]
      },
      pass2: {
        title: 'Distributed State, Atomicity, and Failure Modes',
        summary: 'Share counters across gateways in Redis. Execute check-and-decrement atomically and define failure behavior per endpoint.',
        sections: [
          {
            heading: 'Atomic Redis Execution Procedure',
            steps: [
              'The gateway loads rate-limit rules from a fast local rule cache.',
              'The gateway calls a single Redis Lua script using EVALSHA.',
              'The Lua script refills tokens based on elapsed server time.',
              'The Lua script deducts one token if available and sets a key TTL.',
              'The script returns allow or reject in one network round trip.'
            ]
          },
          {
            heading: 'Production Reliability Rules',
            rules: [
              'Do not run separate Redis GET and SET calls because concurrent requests cause races.',
              'Use Fail-Open for general read APIs so a Redis outage does not break the site.',
              'Use Fail-Closed for login, OTP, and payment endpoints to block brute-force attacks.'
            ]
          },
          {
            heading: 'Hot-Key DDoS Protection',
            rules: [
              'Cache active blocked keys in gateway local RAM for 1 to 2 seconds.',
              'Drop repeated DDoS requests locally so one abusive IP cannot overload a Redis shard.'
            ]
          }
        ]
      },
      pass3: {
        title: 'Interview Design and Sizing Procedure',
        summary: 'Prove that CPU and network throughput, not RAM, size the Redis cluster. Compare algorithms clearly.',
        sections: [
          {
            heading: 'Whiteboard Checklist',
            steps: [
              'Place the rate limiter in the API gateway tier.',
              'Select Token Bucket or Sliding Window Counter and explain why Fixed Window spikes.',
              'Calculate Redis RAM from active keys times 120 bytes per key.',
              'Calculate Redis shard count by dividing peak QPS by 80,000 ops/sec per shard.',
              'Define Fail-Open versus Fail-Closed policies and local blocked-key caching.'
            ]
          },
          {
            heading: 'Clear Tradeoff Statements',
            rules: [
              'State the atomicity choice: "We use Redis Lua scripts instead of MULTI/EXEC for one-RTT atomicity."',
              'State the bottleneck: "10M keys need only 4 GB RAM, so QPS determines shard count."',
              'State the failure policy: "Public reads fail open; auth and billing fail closed."'
            ]
          }
        ]
      },
      pass4: {
        title: 'Global Edge Quotas and Adaptive Load Shedding',
        summary: 'Avoid cross-continent Redis calls on every request. Combine local batching with adaptive backend protection.',
        sections: [
          {
            heading: 'Multi-Region Quota Control',
            rules: [
              'Keep edge-local counters in RAM for sub-millisecond allow or deny decisions.',
              'Sync counter deltas across regions asynchronously every few hundred milliseconds.',
              'Accept tiny temporary quota overshoot instead of paying 150 ms cross-region latency.'
            ]
          },
          {
            heading: 'Adaptive Load Shedding and Limits',
            rules: [
              'Pair static client quotas with adaptive concurrency limits based on backend p99 latency.',
              'Shed low-priority traffic first when downstream services approach saturation.',
              'Do not use a central rate limiter for internal health checks or emergency admin routes.'
            ]
          }
        ]
      }
    }
  },

  'case-notification-system': {
    id: 'case-notification-system',
    category: '8. End-to-End Interview Case Studies',
    title: 'Design a Notification System (Push, SMS, Email)',
    subtitle:
      'Build a reliable, multi-channel delivery platform handling billions of alerts: priority queues (OTP vs marketing), idempotent deduplication, exponential backoff + DLQs, user preferences/quiet hours, and multi-vendor failover.',
    readingTime: '22 min',
    sources: [
      'Alex Xu — System Design Interview Vol. 1 Ch. 10 (Notification System)',
      'Airbnb & Uber Engineering — Scalable Multi-Channel Notification Platforms',
      'DDIA Ch. 11 — Stream Processing, At-Least-Once Delivery & Idempotency'
    ],
    goals: [
      {
        label: 'Understand',
        text: 'How a unified Notification Platform decouples product microservices from flaky third-party providers (APNs, FCM, Twilio, SendGrid).'
      },
      {
        label: 'Talk Tradeoffs',
        text: 'Separate Critical (OTP/Fraud) vs Bulk (Marketing) traffic via priority queues so a 10M-user promo blast never delays a 2FA login code.'
      },
      {
        label: 'Pass Interviews',
        text: 'Design end-to-end delivery guarantees: idempotent deduplication, per-user frequency capping, retry backoff with DLQ, and delivery telemetry.'
      },
      {
        label: 'Apply in Production',
        text: 'Implement multi-vendor failover (e.g., Twilio → Vonage), invalid device-token pruning, and timezone-aware quiet hours.'
      }
    ],

    levels: {
      layman: {
        headline: 'A Smart Post Office Sorting Urgent Telegrams from Flyers',
        analogy:
          'Imagine a city post office that receives both emergency hospital telegrams (2FA login codes) and 5 million grocery coupons (marketing blasts). If both go into the same conveyor belt, the emergency telegram gets stuck behind 5 million coupons! A good notification system runs express lanes for urgent alerts, respects "Do Not Disturb" signs, and automatically switches couriers if one delivery truck breaks down.',
        sections: [
          {
            title: 'Why Centralize Notifications Instead of Calling Twilio Directly?',
            body: 'If 40 different backend teams each call Apple Push, Twilio SMS, and SendGrid directly, users get spammed 15 times a day, opt-outs break, and nobody notices when an SMS provider goes down. One central Notification Platform enforces user preferences, templates, retries, and rate limits in one place.'
          },
          {
            title: 'The 4 Stages of Every Notification',
            bullets: [
              '1. Accept & Validate: Receive the request (`user_id`, `template_id`, `priority`) and check user opt-in settings and Quiet Hours.',
              '2. Route to Priority Queues: Drop urgent alerts (OTP, payment fraud) into Express Queues and promos into Bulk Queues, split by channel (iOS Push, Android Push, SMS, Email).',
              '3. Render & Deliver: Workers fill in the localized template and call APNs, FCM, Twilio, or SendGrid.',
              '4. Track & Retry: Log delivery status, retry temporary provider errors with backoff, and stop sending to dead device tokens or bounced emails.'
            ]
          }
        ],
        callout: {
          type: 'tip',
          title: 'One-Sentence Mental Model',
          text: 'A notification system is a priority-queued, idempotent message router that shields your product services from slow, flaky external delivery providers.'
        }
      },

      intern: {
        headline: 'Third-Party Channels, Architecture & Template Rendering',
        analogy:
          'You never send a push notification directly to an iPhone’s IP address — you hand it to Apple’s post office (APNs) or Google’s post office (FCM), and they wake up the phone for you.',
        sections: [
          {
            title: 'The 4 External Delivery Channels',
            bullets: [
              'iOS Push (APNs): Uses persistent HTTP/2 connections with `device_token` + JSON payload.',
              'Android Push (FCM): Firebase Cloud Messaging using registration tokens.',
              'SMS (Twilio, Vonage, AWS SNS): Expensive (\$0.007–\$0.05/msg), strict carrier rate limits, highest abuse risk.',
              'Email (SendGrid, AWS SES, Mailgun): Requires SPF/DKIM/DMARC domain reputation management so messages don’t land in Spam.'
            ]
          },
          {
            title: 'Core API & Decoupled Async Flow',
            bullets: [
              'POST /api/v1/notifications — Accepts `{ idempotencyKey, userId, channelHints, priority, templateId, params }`. Returns `202 Accepted` immediately.',
              'Never call APNs/Twilio synchronously inside the caller’s API request! Push to a durable message queue (Kafka / SQS) so a 3-second Twilio slowdown never cascades into your Checkout or Login service.'
            ]
          }
        ],
        code: `// Minimal Notification Ingress Handler (Intern/Junior Level)
async function enqueueNotification(req, res) {
  const { idempotencyKey, userId, priority, templateId, params } = req.body;

  // 1. Idempotency check (prevent duplicate alerts on caller retry)
  const seen = await redis.set(\`notif:dedup:\${idempotencyKey}\`, '1', { NX: true, EX: 86400 });
  if (!seen) return res.status(200).json({ status: 'duplicate_ignored' });

  // 2. Check user opt-in & quiet hours (cached in Redis)
  const prefs = await userPrefsCache.get(userId);
  if (!prefs.allow(templateId)) return res.status(200).json({ status: 'suppressed_by_pref' });

  // 3. Route to priority-isolated Kafka topic (critical vs standard vs bulk)
  const topic = \`notif.\${priority}.\${prefs.preferredChannel}\`; // e.g. notif.p0.sms
  await kafka.produce(topic, { idempotencyKey, userId, templateId, params });

  return res.status(202).json({ status: 'queued', idempotencyKey });
}`,
        callout: {
          type: 'warn',
          title: 'Never Mix P0 OTPs and Marketing Blasts in One Queue!',
          text: 'If Marketing enqueues 10 million promotional push notifications into the same Kafka/SQS queue as 2FA login codes, users will wait 20 minutes for an expired OTP. Always isolate queues and worker pools by priority tier (`P0 Critical`, `P1 Transactional`, `P2 Bulk/Marketing`).'
        }
      },

      junior: {
        headline: 'Reliability: Deduplication, Retries, DLQs & Frequency Capping',
        analogy:
          'Sending a user the same "Your food has arrived!" push 5 times because a worker crashed is annoying; sending the same "You were charged \$500" alert 5 times causes panic. Every delivery worker must be idempotent.',
        sections: [
          {
            title: 'At-Least-Once Delivery + Idempotent Deduplication',
            bullets: [
              'Message queues (Kafka/SQS) guarantee at-least-once delivery — workers may process the same event twice after a crash or rebalance.',
              'Attach a unique `notification_id` / `idempotency_key` (e.g., `order_991_shipped_push`). Check a durable/cached dedup ledger before calling the third-party vendor so retries never double-send.'
            ]
          },
          {
            title: 'Smart Retries & Dead Letter Queues (DLQ)',
            bullets: [
              'Classify provider errors! **Retryable** (`429 Too Many Requests`, `500/503`, network timeout) → requeue with exponential backoff + jitter (e.g., 2s, 4s, 8s, 16s) up to N attempts.',
              '**Non-Retryable** (`400 Invalid Phone`, `410 Unregistered APNs Token`, `Hard Email Bounce`) → DO NOT RETRY! Immediately mark the token invalid in the Device Registry and drop/log it.',
              'Messages that exhaust all retries move to a **Dead Letter Queue (DLQ)** for alerting, inspection, and controlled replay.'
            ]
          },
          {
            title: 'User Protection: Frequency Capping & Quiet Hours',
            bullets: [
              'Frequency Capping: Enforce per-user budgets in Redis (e.g., "max 3 marketing pushes per day") so multiple teams cannot spam the same user.',
              'Quiet Hours: For non-P0 notifications, check the user’s local timezone; if it is 10 PM–8 AM, park the message in a Delayed Scheduler (e.g., time-bucketed DB/Redis ZSET) to fire at 8:00 AM local time.'
            ]
          }
        ],
        callout: {
          type: 'ddia',
          title: 'DDIA Insight: External Side Effects Cannot Be Rolled Back',
          text: 'Unlike a database transaction, once Twilio dispatches an SMS to a cell tower, you cannot roll it back. Record the `PENDING -> SENT` state transition carefully and accept that in rare crash windows right after the HTTP call succeeds, you must choose between at-least-once (possible duplicate) vs at-most-once (possible drop) depending on the alert type.'
        }
      },

      senior: {
        headline: 'Multi-Vendor Failover, Provider Rate Limiting & Feedback Webhooks',
        analogy:
          'Relying on a single SMS vendor is like having only one power line to a hospital. When Twilio has a regional outage in India or Europe, your router should automatically shift traffic to Vonage or AWS SNS within seconds.',
        sections: [
          {
            title: 'Vendor Abstraction & Circuit-Breaker Failover',
            bullets: [
              'Build a `ChannelProvider` adapter layer (e.g., `TwilioAdapter`, `VonageAdapter`, `SNSAdapter`) behind a Provider Router.',
              'Track real-time provider health (success rate, p99 latency, webhook delivery receipts) per country/region. If Twilio’s error rate crosses 10% for 30 seconds, trip a circuit breaker and shift traffic to the secondary vendor automatically.',
              'Enforce **outbound rate limiting** toward third-party vendors (Token Bucket per vendor) so a huge campaign doesn’t trigger vendor-wide `429` bans.'
            ]
          },
          {
            title: 'Async Delivery Telemetry & Token Hygiene',
            bullets: [
              'An HTTP `200 OK` from Twilio or SendGrid only means "accepted for delivery," NOT "delivered to handset."',
              'Expose a Webhook Ingestion endpoint to receive async delivery callbacks (`DELIVERED`, `BOUNCED`, `SPAM_COMPLAINT`, `UNSUBSCRIBED`), write them to Kafka → ClickHouse for delivery-rate dashboards, and automatically suppress hard-bounced emails to protect sender reputation.'
            ]
          }
        ],
        code: `// Multi-Vendor Delivery Worker with Error Classification & Circuit Breaker
async function processSmsJob(job) {
  const provider = vendorRouter.selectHealthyProvider('sms', job.countryCode);
  try {
    const res = await provider.send({ to: job.phone, body: job.renderedText });
    await deliveryLog.markSent(job.idempotencyKey, provider.name, res.vendorMsgId);
    vendorRouter.recordSuccess(provider.name);
  } catch (err) {
    if (err.isPermanent) {
      // e.g., Invalid phone number or carrier opt-out (STOP) -> never retry
      await deviceRegistry.markInvalid(job.userId, job.phone);
      await deliveryLog.markFailed(job.idempotencyKey, err.code);
      return;
    }
    // Transient 5xx / timeout -> penalize vendor health & schedule backoff retry
    vendorRouter.recordFailure(provider.name);
    if (job.attempt < 5) {
      await retryQueue.enqueueWithDelay(job, Math.pow(2, job.attempt) * 1000 + rand(500));
    } else {
      await dlq.send(job, err.message);
    }
  }
}`,
        callout: {
          type: 'warn',
          title: 'SMS Pumping (Toll Fraud) Defense',
          text: 'Attackers exploit public "Send OTP via SMS" forms to trigger millions of high-cost SMS messages to premium numbers they control (SMS Pumping). Always enforce strict per-IP, per-phone, and per-country rate limits plus fraud scoring before calling SMS vendors!'
        }
      },

      staff: {
        headline: 'Billion-Scale Bulk Campaigns, Cross-Channel Orchestration & Cost Control',
        analogy:
          'Sending a breaking-news push to 100 million users in 30 seconds is not a single API call — it is a distributed streaming fan-out job that can self-DDoS your own backend when 5 million users tap the notification at the exact same second!',
        sections: [
          {
            title: 'Surviving the "Notification Click-Storm" (Self-DDoS)',
            body: 'When a news or e-commerce app blasts 50M push notifications simultaneously ("Flash Sale Starts Now!"), millions of users tap the notification within 10 seconds, hitting your API with a 50× traffic spike. Staff engineers prevent self-DDoS via **Paced/Staggered Rollouts** (drip-feeding bulk campaigns over 5–15 minutes with dynamic rate throttling tied to backend CPU/latency metrics).'
          },
          {
            title: 'Smart Cross-Channel Fallback & Cost Optimization',
            bullets: [
              'SMS costs ~\$0.01–\$0.05/message; Push costs ~\$0.00001. For non-OTP alerts, try free Push first; only escalate to SMS if Push is undelivered/unopened after 2 minutes (or if user has no active app token).',
              'For 100M-user broadcasts (e.g., "Earthquake Alert" or "Breaking News"), use **FCM/APNs Topic/Broadcast APIs** where supported instead of 100M individual per-device API calls, slashing fan-out compute by 1,000×.'
            ]
          },
          {
            title: 'Observability: End-to-End Delivery Funnel SLOs',
            body: 'Measure every stage as a funnel: `Requested → Accepted → Suppressed (Prefs/Cap) → Enqueued → Dispatched → Provider-Delivered → Clicked`. Set strict SLOs by tier: e.g., P0 OTP `p99 < 5 seconds` end-to-end delivery, with synthetic canary probes sending real test pushes/SMS every minute.'
          }
        ],
        callout: {
          type: 'tip',
          title: 'Staff Interview Signal: Mention the Click-Storm & SMS Fraud',
          text: 'Bringing up **staggered bulk pacing** (so your own push blast doesn’t DDoS your homepage) and **SMS pumping fraud controls** immediately signals real-world production experience.'
        }
      }
    },

    designPattern: {
      patternName: 'Priority-Isolated Multi-Channel Event Router & Adapter Pattern',
      category: 'Asynchronous Event Delivery & External Integration Pattern',
      context:
        'A large consumer or SaaS platform sends billions of notifications monthly across Push (APNs/FCM), SMS, and Email with wildly different urgency levels (2FA OTPs vs marketing campaigns) and unreliable third-party vendors.',
      problem:
        'How do you guarantee sub-5-second delivery for critical alerts, prevent duplicate sends and user spam, survive third-party vendor outages, and avoid self-DDoSing your own backend during mass campaigns?',
      forces: [
        'Urgency vs. Volume: High-volume bulk campaigns can starve low-volume critical OTPs if they share queues or worker pools.',
        'At-Least-Once vs. Duplicate Spam: Retrying on network errors risks sending the same alert twice without idempotency.',
        'Vendor Reliability vs. Cost: Single-vendor integrations are simple but fail during regional outages; SMS is 1,000× more expensive than Push.',
        'Delivery Speed vs. Downstream Load: Instant mass blasts trigger thundering-herd click-storms on the main app.'
      ],
      solution:
        'Decouple ingress from delivery via priority-partitioned queues (`P0/P1/P2 × channel`), enforce Redis-backed idempotency, user preferences, quiet hours, and frequency caps before dispatch, route through health-checked multi-vendor adapters with outbound rate limiting and exponential backoff + DLQ, and pace bulk campaigns to protect downstream services.',
      consequences: {
        benefits: [
          'Complete blast-radius isolation between OTPs and bulk marketing.',
          'Automatic failover across SMS/Email vendors with zero caller code changes.',
          'Centralized compliance (GDPR/CAN-SPAM opt-outs, quiet hours, frequency caps).'
        ],
        liabilities: [
          'Extra operational overhead managing multiple queues, DLQs, and vendor webhooks.',
          'Strict exactly-once delivery across external networks is theoretically impossible (mitigated to effectively-once via idempotency).',
          'Template localization and multi-device token hygiene require ongoing maintenance.'
        ]
      },
      antiPatterns: [
        {
          name: 'Single Shared FIFO Queue for All Notification Types',
          desc: 'Allows a marketing campaign to stall password resets and fraud alerts for hours (Head-of-Line Blocking).'
        },
        {
          name: 'Retrying Permanent Vendor Errors (4xx / Hard Bounces)',
          desc: 'Wastes worker capacity, burns SMS budget, and destroys email domain reputation (getting your domain blacklisted by Gmail/Outlook).'
        },
        {
          name: 'Calling APNs/Twilio Synchronously Inside Product APIs',
          desc: 'Couples your checkout or signup latency and uptime directly to third-party HTTP endpoints.'
        }
      ],
      realWorldExamples: [
        'Airbnb: Centralized Notification Platform with priority queues, template localization, and cross-channel fallback.',
        'Uber: Multi-vendor SMS/Push routing with real-time regional carrier health scoring and automatic failover.',
        'Slack / Meta: Intelligent notification suppression (suppress mobile push if user is actively typing on desktop).'
      ]
    },

    simulatorPatterns: [
      {
        id: 'priority-multi-queue',
        name: 'Priority-Isolated Queues + Multi-Vendor Router (Recommended)',
        bestFor: 'Production platforms mixing OTP/transactional and bulk marketing alerts',
        nodes: {
          app: 'Ingress + Priority Workers',
          cache: 'Redis Dedup / Prefs / Caps',
          db: 'Notification Log + Device DB'
        },
        steps: [
          'Caller posts to Notification API with `idempotencyKey` and `priority = P0`.',
          'Ingress checks Redis dedup, user opt-in, quiet hours, and frequency cap → pushes to `notif.p0.sms` Kafka topic.',
          'Dedicated P0 worker renders template, selects healthiest SMS vendor via circuit breaker, and dispatches.',
          'Vendor webhook updates delivery ledger; permanent errors prune invalid tokens; transient errors backoff → DLQ.'
        ],
        tradeoff: 'Guarantees < 5s P0 latency even during 10M-user promo blasts and survives vendor outages. Requires maintaining isolated worker pools and webhook consumers.'
      },
      {
        id: 'smart-channel-fallback',
        name: 'Cost-Optimized Cascading Fallback (Push → SMS)',
        bestFor: 'Apps reducing SMS spend while guaranteeing high reachability',
        nodes: {
          app: 'Orchestrator + Delay Timer',
          cache: 'Redis Delivery State',
          db: 'User Device Registry'
        },
        steps: [
          'System checks if user has a valid active Push token; if yes, sends free Push first.',
          'Schedules a 2-minute delayed check in the Escalation Queue.',
          'If client ACKs or opens the Push within 2 minutes, cancel escalation; otherwise automatically fall back to SMS.'
        ],
        tradeoff: 'Cuts SMS bills by 60%–85%. Downside: adds a 2-minute fallback delay for users with unreachable push tokens (not suitable for instant 2FA OTPs).'
      },
      {
        id: 'paced-bulk-broadcast',
        name: 'Staggered Bulk Campaign Fan-Out',
        bestFor: '10M–100M user promotional or breaking-news campaigns',
        nodes: {
          app: 'Campaign Splitter + Pacer',
          cache: 'Redis Rate Limiter',
          db: 'Segment Store + ClickHouse'
        },
        steps: [
          'Campaign job reads target user segment in 10k-user chunks from OLAP/Segment Store.',
          'Pacer drips chunks into `notif.p2.push` at a controlled rate (e.g., 50k/sec) monitored against main app CPU.',
          'Workers batch calls to APNs/FCM (or use FCM Topic Broadcast) and stream click/delivery metrics to ClickHouse.'
        ],
        tradeoff: 'Prevents self-DDoS click-storms and vendor throttling. Slightly longer total campaign completion time (minutes instead of seconds).'
      }
    ],

    tradeoffMatrix: [
      {
        strategy: 'Priority-Isolated Queues',
        readLatency: 'N/A (async push)',
        writeLatency: '< 10 ms ingress; < 2s P0 delivery',
        consistency: 'At-least-once + idempotency',
        durability: 'High (Kafka/SQS + DLQ)',
        bestUseCase: 'Unified company-wide notification platform'
      },
      {
        strategy: 'Cascading Fallback (Push → SMS)',
        readLatency: 'N/A',
        writeLatency: '2s Push; 2m fallback SMS',
        consistency: 'At-least-once',
        durability: 'High',
        bestUseCase: 'Delivery updates, ride arrival, cost-sensitive transactional alerts'
      },
      {
        strategy: 'Paced Bulk Fan-Out / Topics',
        readLatency: 'N/A',
        writeLatency: 'Minutes (intentionally staggered)',
        consistency: 'Best-effort / at-least-once',
        durability: 'Medium-High',
        bestUseCase: 'Marketing blasts, newsletters, breaking news to millions'
      }
    ],

    capacityMath: {
      scenario: '100M DAU: 500M Push/day, 100M Email/day, 20M SMS/day (with 10× burst during evening promos)',
      steps: [
        '1. Average Throughput: 620M total notifications/day / 86,400 ≈ 7,200 msgs/sec.',
        '2. Peak Burst Throughput (10×): ~72,000 msgs/sec (~60k Push, ~10k Email, ~2k SMS).',
        '3. Worker Sizing: Suppose 1 async I/O worker (Go/Node) holds 500 concurrent HTTP/2 vendor calls at 100 ms avg latency → 5,000 msgs/sec per worker → ~15–20 workers handle peak (provision ~30 across P0/P1/P2 pools for isolation).',
        '4. Dedup & Prefs Cache: 100M users × 200 B preferences ≈ 20 GB Redis; 24h dedup keys (620M × 40 B ≈ 25 GB) → ~64–96 GB Redis cluster.',
        '5. SMS Cost Sanity Check: 20M SMS/day × \$0.01 avg = \$200,000/day (\$6M/month!) — proving why Push-first fallback and SMS fraud controls are huge Staff-level wins.'
      ]
    },

    interviewPlaybook: {
      scripts: [
        {
          level: 'Junior Bar',
          prompt: 'Design a system that sends Push, SMS, and Email notifications reliably.',
          answer:
            '"I’ll put a stateless Notification API in front of Kafka queues separated by channel (Push, SMS, Email) so callers get `202 Accepted` immediately and aren’t blocked by Twilio or APNs. Workers will check user opt-in preferences, render localized templates, dispatch via third-party APIs, and retry transient failures with exponential backoff into a Dead Letter Queue."'
        },
        {
          level: 'Senior Bar',
          prompt: 'How do you guarantee a marketing blast never delays 2FA OTPs and users never receive duplicate spam?',
          answer:
            '"I’ll isolate Kafka topics and worker pools by priority (`P0 Critical`, `P1 Transactional`, `P2 Bulk`) to eliminate head-of-line blocking. Every request carries an `idempotencyKey` checked in Redis before dispatch to prevent duplicates on retries. I’ll also enforce per-user frequency caps and timezone-aware quiet hours, classify permanent errors (like unregistered APNs tokens or hard email bounces) to prune invalid targets instead of retrying, and wire multi-vendor failover (Twilio → Vonage) via health-checked circuit breakers."'
        },
        {
          level: 'Staff Bar',
          prompt: 'Marketing wants to blast 50 million users for a Black Friday sale. What could go wrong and how do you protect the company?',
          answer:
            '"Two major risks: first, a 50M simultaneous blast causes a massive click-storm that self-DDoSes our own homepage APIs; second, unthrottled SMS blasts risk carrier throttling and huge bills. I’ll add a Campaign Pacer that drips bulk chunks over 10–15 minutes gated by backend health metrics, prefer free Push over SMS with optional delayed fallback, enforce strict SMS pumping fraud limits, and track the full delivery funnel (`Requested → Dispatched → Provider-Delivered → Clicked`) via vendor webhooks and synthetic canary probes."'
        }
      ],
      traps: [
        {
          question: 'Trap 1: "When Twilio returns HTTP 200 OK, does that mean the user received the SMS?"',
          answer:
            'No! HTTP 200 only means Twilio accepted the job. True delivery confirmation arrives asynchronously via carrier Delivery Receipt (DLR) webhooks seconds later — which you must ingest to detect silent regional carrier outages.'
        },
        {
          question: 'Trap 2: "Should we retry every failed APNs or SendGrid call 5 times?"',
          answer:
            'No! Only retry transient errors (`429`, `5xx`, timeouts). Retrying permanent errors (`410 Unregistered Token`, `Hard Bounce`, `STOP opt-out`) wastes capacity and damages your sender reputation until Gmail/Apple blocklists you.'
        },
        {
          question: 'Trap 3: "If a user is actively using the app on their laptop, should we still buzz their phone?"',
          answer:
            'Great product-sense check: integrate with the Presence/Session service so mobile push is suppressed (or delayed 30s) when the user is actively viewing the conversation on desktop/web (the Slack/Messenger pattern).'
        }
      ]
    },

    githubRepos: [
      {
        name: 'novuhq/novu',
        url: 'https://github.com/novuhq/novu',
        tag: 'Production OSS',
        description: 'Open-source multi-channel notification infrastructure supporting Push, SMS, Email, In-App, digest batching, and user preferences.'
      },
      {
        name: 'appleboy/gorush',
        url: 'https://github.com/appleboy/gorush',
        tag: 'Push Server',
        description: 'High-performance Go push notification microservice for APNs and FCM with queue workers and Prometheus metrics.'
      },
      {
        name: 'postalserver/postal',
        url: 'https://github.com/postalserver/postal',
        tag: 'Email Engine',
        description: 'Open-source mail delivery platform illustrating SMTP queuing, bounce webhooks, suppression lists, and DKIM signing.'
      }
    ],

    drills: [
      {
        id: 'drill-notif-1',
        difficulty: 'Junior → Senior',
        title: 'Drill 1: Fix a 15-Minute OTP Delay During a Promo Blast',
        prompt:
          'Every Friday at 5 PM when Marketing sends 5M "Weekend Deal" pushes, users complain that login 2FA codes take 15 minutes and expire before arriving. Both use the same `notifications` SQS queue. How do you fix this permanently?',
        hints: [
          'Why are OTPs stuck behind promo pushes?',
          'Think about both queue isolation AND worker/vendor quota isolation.'
        ],
        solution:
          '1. Split queues into priority tiers: `notif-p0-critical` (OTPs, fraud), `notif-p1-transactional` (receipts, shipping), and `notif-p2-bulk` (marketing).\n2. Assign dedicated auto-scaling worker pools to P0 so bulk CPU/memory spikes never starve P0.\n3. Reserve dedicated vendor rate-limit capacity (or a separate vendor sub-account) for P0 so a bulk campaign cannot exhaust your shared Twilio/SendGrid quota.'
      },
      {
        id: 'drill-notif-2',
        difficulty: 'Senior',
        title: 'Drill 2: Design Notification Digests (Batching)',
        prompt:
          'A user’s post goes viral and receives 500 likes in 3 minutes. Instead of buzzing their phone 500 times, you want to send 1 batched notification: "Alice and 499 others liked your post." How do you build this?',
        hints: [
          'Think of a sliding/tumbling aggregation window keyed by `(user_id, post_id, event_type)`.',
          'Use Redis + a delayed timer/scheduler.'
        ],
        solution:
          '1. When the first like arrives for `(user_id, post_id)`, create a Redis bucket `digest:{user}:{post}` (adding actor `"Alice"`, count = 1) and schedule a 60-second delayed job.\n2. Subsequent likes within those 60 seconds simply `INCR` the counter and keep the top 2 actor names in Redis without scheduling a new job.\n3. When the 60s timer fires, atomically pop/delete the Redis bucket and dispatch a single rendered push: `"Alice, Bob, and 498 others liked your post."`'
      },
      {
        id: 'drill-notif-3',
        difficulty: 'Senior → Staff',
        title: 'Drill 3: Handle Quiet Hours Across 24 Timezones',
        prompt:
          'Users can set Quiet Hours (e.g., 10 PM – 8 AM local time). A promo event fires at 11 PM for a user in Tokyo, so it must be held and delivered at 8:00 AM Tokyo time. How do you store and trigger millions of delayed notifications reliably?',
        hints: [
          'Kafka does not natively support arbitrary per-message delays of 9 hours.',
          'Think about time-bucketed delayed queues (Redis ZSET / sharded DB / AWS EventBridge Scheduler).'
        ],
        solution:
          'Compute `deliver_at_utc` from the user’s timezone (8:00 AM JST → UTC epoch) and persist the job in a time-bucketed Delayed Store (e.g., Cassandra/Postgres partitioned by 5-minute `deliver_bucket` or sharded Redis Sorted Sets scored by `deliver_at_utc`). A fleet of Scheduler Pollers claims due buckets every minute (with distributed lease/locking) and re-injects them into the standard `notif.p2` Kafka topic — adding random 0–15 min jitter at 8:00 AM so all Tokyo users don’t create an 8:00:00 AM spike!'
      }
    ],

    ankiDeck: [
      {
        id: 'anki-notif-1',
        level: 'Intern',
        tag: 'Must Remember · Isolation',
        front: 'Why must a Notification System separate P0 (OTP/Fraud) from P2 (Marketing) into different queues and worker pools?',
        back: 'To prevent Head-of-Line Blocking: a 10M-message marketing blast must never delay time-sensitive 2FA login codes or exhaust shared vendor rate limits.'
      },
      {
        id: 'anki-notif-2',
        level: 'Junior',
        tag: 'Must Remember · Retries',
        front: 'How should a notification worker treat `503/429` errors vs `410 Unregistered Token / Hard Bounce` errors?',
        back: '• Transient (`429`, `5xx`, timeout): Retry with exponential backoff + jitter → move to DLQ after max attempts.\n• Permanent (`410`, invalid phone, hard bounce): Never retry; immediately mark the token/email invalid to protect sender reputation.'
      },
      {
        id: 'anki-notif-3',
        level: 'Senior',
        tag: 'Must Remember · Reliability',
        front: 'Why is HTTP 200 from Twilio/SendGrid not enough to monitor notification health?',
        back: 'HTTP 200 only means the vendor accepted the request into its queue. You must ingest async Delivery Receipt (DLR) webhooks to detect silent carrier drops, bounces, and spam complaints.'
      },
      {
        id: 'anki-notif-4',
        level: 'Senior',
        tag: 'Must Remember · Failover',
        front: 'How do you survive a regional Twilio SMS outage automatically?',
        back: 'Wrap vendors behind a unified `ChannelProvider` adapter + Router that tracks per-region success rates and webhook delivery latency, tripping a circuit breaker to shift traffic to a backup vendor (e.g., Vonage / AWS SNS).'
      },
      {
        id: 'anki-notif-5',
        level: 'Staff',
        tag: 'Must Remember · Scale',
        front: 'What is a "Notification Click-Storm" and how do you prevent it?',
        back: 'Sending 50M pushes simultaneously causes millions of users to tap at once, self-DDoSing your own backend APIs. Prevent it with staggered/paced campaign rollouts throttled by backend health metrics.'
      }
    ],

    quiz: [
      {
        id: 'q-notif-1',
        level: 'Junior',
        question: 'Users report that password-reset emails take 40 minutes whenever Marketing launches a weekly newsletter. What is the root cause and best architectural fix?',
        options: [
          'DNS caching — lower TTL to 5 seconds',
          'Head-of-line blocking in a shared queue — split into priority-isolated queues, worker pools, and dedicated vendor quotas for P0 transactional vs P2 bulk',
          'Switch from Kafka to HTTP polling',
          'Disable exponential backoff'
        ],
        correctIndex: 1,
        explanation: 'Isolating critical transactional traffic (`P0`) from bulk campaigns (`P2`) across queues, workers, and vendor rate limits guarantees sub-second queueing for OTPs and password resets.'
      },
      {
        id: 'q-notif-2',
        level: 'Senior',
        question: 'APNs returns HTTP `410 Gone` (Unregistered device token) when sending a push notification. What should the delivery worker do?',
        options: [
          'Retry 5 times with exponential backoff',
          'Move the job to the P0 queue',
          'Do NOT retry; immediately mark the device token as inactive/invalid in the Device Registry',
          'Restart the APNs connection pool'
        ],
        correctIndex: 2,
        explanation: '`410 Gone` means the user uninstalled the app or the token expired permanently. Retrying wastes resources and violates Apple’s push guidelines.'
      },
      {
        id: 'q-notif-3',
        level: 'Senior',
        question: 'A notification worker crashes right after receiving a message from Kafka, before committing the offset, causing another worker to process the same job. How do you prevent double-notifying the user?',
        options: [
          'Use UDP instead of TCP',
          'Attach a unique `idempotencyKey` to every notification and check/record it in a Redis/DB deduplication ledger before calling the vendor',
          'Disable Kafka consumer retries',
          'Only allow 1 worker instance globally'
        ],
        correctIndex: 1,
        explanation: 'At-least-once queues require idempotent consumers: checking a unique `idempotencyKey` ensures retried jobs do not trigger duplicate SMS/Push/Email dispatches.'
      },
      {
        id: 'q-notif-4',
        level: 'Staff',
        question: 'Why do large consumer apps intentionally drip-feed a 30-million-user promotional push campaign over 15 minutes instead of sending all 30 million pushes in 5 seconds?',
        options: [
          'Kafka cannot handle more than 1,000 messages/sec',
          'To prevent a thundering-herd "click-storm" of millions of users opening the app simultaneously and self-DDoSing backend APIs',
          'APNs forbids sending more than 100 pushes per minute',
          'To increase SMS costs'
        ],
        correctIndex: 1,
        explanation: 'Pacing bulk campaigns smooths the resulting wave of user taps so backend APIs and databases absorb the traffic spike gracefully.'
      }
    ],

    ste100: {
      definedTerms: [
        { term: 'Priority Queue', definition: 'A dedicated message queue that isolates urgent alerts from bulk promotions.' },
        { term: 'Idempotency Key', definition: 'A unique request ID that prevents sending the same notification twice.' },
        { term: 'DLQ (Dead-Letter Queue)', definition: 'A holding queue for messages that fail after all retry attempts.' },
        { term: 'Frequency Cap', definition: 'A rule that limits how many promotional alerts one user receives per day.' },
        { term: 'Provider Adapter', definition: 'A service wrapper that connects to one external vendor such as APNs or Twilio.' },
        { term: 'Webhook', definition: 'An HTTP callback from a vendor that reports final delivery or bounce status.' },
        { term: 'Quiet Hours', definition: 'A user time window during which non-urgent notifications pause.' }
      ],
      pass1: {
        title: 'Core Function of a Notification System',
        summary: 'A notification system sends Push, SMS, and Email alerts through external vendors. It separates urgent alerts from promotions.',
        sections: [
          {
            heading: 'Why You Decouple Notification Delivery',
            text: 'External vendors like APNs, FCM, Twilio, and SendGrid can slow down or fail. Message queues protect core application services from vendor delays.'
          },
          {
            heading: 'Basic Delivery Procedure',
            steps: [
              'An upstream service sends a notification event with an Idempotency Key.',
              'The router checks user preferences, Quiet Hours, and Frequency Caps.',
              'The router places the event into a channel and priority queue.',
              'A channel worker renders the template with user variables.',
              'The Provider Adapter sends the formatted message to the external vendor.'
            ]
          },
          {
            heading: 'Core Isolation Rules',
            rules: [
              'Separate P0 security OTPs from P2 marketing campaigns using distinct queues.',
              'Never call SMS or email vendor APIs synchronously inside a user checkout request.',
              'Check user opt-out settings before every non-mandatory send.'
            ]
          }
        ]
      },
      pass2: {
        title: 'Reliability, Vendor Failover, and Feedback Loops',
        summary: 'Prevent duplicate sends, retry only transient errors, and switch vendors automatically when one degrades.',
        sections: [
          {
            heading: 'Deduplication and Retry Procedure',
            steps: [
              'The worker checks Redis for the event Idempotency Key.',
              'If the key exists, the worker drops the duplicate event immediately.',
              'On HTTP 429 or 5xx errors, the worker retries with exponential backoff and jitter.',
              'On permanent 4xx errors such as invalid tokens, the worker stops retrying.',
              'After maximum retries, the worker moves the event to the DLQ for inspection.'
            ]
          },
          {
            heading: 'Vendor Resilience Rules',
            rules: [
              'Treat HTTP 200 from Twilio or SendGrid as accepted, not delivered.',
              'Ingest provider Webhooks to track real delivery, bounces, and invalid device tokens.',
              'Apply outbound rate limits per vendor to stay inside provider quotas.',
              'Route traffic to a backup SMS or email vendor when circuit breakers trip.'
            ]
          }
        ]
      },
      pass3: {
        title: 'Interview Design and Sizing Procedure',
        summary: 'Show priority queue isolation, idempotency, and vendor failure handling. Highlight SMS cost math as a key signal.',
        sections: [
          {
            heading: 'Whiteboard Checklist',
            steps: [
              'Calculate average and 10x burst throughput across Push, Email, and SMS.',
              'Size async worker pools per priority tier (P0, P1, P2).',
              'Size Redis RAM for user preferences and 24-hour deduplication keys.',
              'Draw priority-isolated queues, Provider Adapters, DLQs, and Webhook consumers.',
              'Calculate daily SMS spend to justify Push-first fallback.'
            ]
          },
          {
            heading: 'Clear Tradeoff Statements',
            rules: [
              'State the delivery guarantee: "We enforce at-least-once queueing with Redis deduplication."',
              'State the queue isolation: "A 10M marketing blast never delays a P0 login OTP."',
              'State the retry rule: "We retry 5xx with jitter and immediately discard invalid tokens."'
            ]
          }
        ]
      },
      pass4: {
        title: 'Bulk Campaign Pacing and Cost Control',
        summary: 'At billion-message scale, a notification blast can overload your own APIs and burn millions on SMS.',
        sections: [
          {
            heading: 'Click-Storm and Campaign Pacing',
            rules: [
              'Pace large marketing campaigns in staggered batches instead of sending all at once.',
              'Smooth outbound push rates so returning users do not overload backend APIs.',
              'Suppress mobile pushes when the user is already active on desktop or web.'
            ]
          },
          {
            heading: 'Cost and Fraud Economics',
            rules: [
              'Try free Push notifications first and fall back to paid SMS only for critical alerts.',
              'Guard OTP endpoints with rate limits and fraud checks to stop SMS pumping attacks.',
              'Do not build custom push infrastructure; always integrate with APNs and FCM.'
            ]
          }
        ]
      }
    }
  },

  'case-autocomplete': {
    id: 'case-autocomplete',
    category: '8. End-to-End Interview Case Studies',
    title: 'Design Search Autocomplete / Typeahead',
    subtitle:
      'Deliver top-K search suggestions on every keystroke in < 50 ms at 100k+ QPS: Prefix Trie with cached Top-K nodes, offline log aggregation vs real-time trending updates, sharding by prefix, and client-side debouncing.',
    readingTime: '22 min',
    sources: [
      'Alex Xu — System Design Interview Vol. 1 Ch. 13 (Search Autocomplete System)',
      'System Design Primer — Design Typeahead Suggestion',
      'Google / LinkedIn Engineering — Prefix Trees, FSTs & Real-Time Typeahead Ranking'
    ],
    goals: [
      {
        label: 'Understand',
        text: 'Why SQL `LIKE "prefix%"` fails at 100k QPS and how an in-memory Prefix Trie with pre-computed Top-K results achieves O(L) < 5 ms lookups.'
      },
      {
        label: 'Talk Tradeoffs',
        text: 'Compare Batch Offline Trie Rebuilds vs Real-Time Streaming Updates, and Trie vs Redis/Elasticsearch prefix stores.'
      },
      {
        label: 'Pass Interviews',
        text: 'Design the complete Read Path (debouncing, CDN/browser caching, sharded Trie servers) and Write/Analytics Path (sampled logs → MapReduce/Spark → Trie snapshots).'
      },
      {
        label: 'Apply in Production',
        text: 'Handle hot prefix shards (`"a"`, `"s"`, `"th"`), offensive/NSFW filtering, typo tolerance, and personalized/geo-aware ranking.'
      }
    ],

    levels: {
      layman: {
        headline: 'A Dictionary Bookmarked at Every Letter with the Top 5 Answers Pre-Written',
        analogy:
          'Imagine typing "sys" into Google. Instead of flipping through 10 billion past searches every time you press a key, the librarian built a branching index tree: turn to "s" → "y" → "s", and right on that tab is a sticky note already listing the 5 most popular searches starting with "sys". Reading that sticky note takes one millisecond!',
        sections: [
          {
            title: 'Why Must Autocomplete Be So Fast?',
            body: 'Humans type roughly 5 characters per second (200 ms between keystrokes). If suggestions take 400 ms to appear, they arrive AFTER you already typed the next two letters and feel laggy and useless. The entire round trip — network + server lookup — must finish in under 100 ms (server lookup < 10 ms).'
          },
          {
            title: 'The Two Halves of Autocomplete',
            bullets: [
              '1. The Fast Read Path (Every Keystroke): Takes your prefix (`"sys"`), looks up the pre-computed top 5–10 suggestions in RAM, and returns them instantly.',
              '2. The Slow Write/Learning Path (Background): Quietly collects billions of completed searches, counts how popular each query is, filters out spam/profanity, and periodically rebuilds fresh "sticky notes" for the Trie.'
            ]
          }
        ],
        callout: {
          type: 'tip',
          title: 'One-Sentence Mental Model',
          text: 'Search autocomplete separates ultra-fast O(L) read lookups (in-memory Trie with cached Top-K) from asynchronous offline/streaming popularity counting.'
        }
      },

      intern: {
        headline: 'Why SQL Fails, the Prefix Trie & Top-K Node Caching',
        analogy:
          'A standard Trie finds all words starting with "a" — which could be 50 million words! Sorting 50 million words on every keystroke is way too slow. Caching the Top 5 results right on the "a" node turns a 50-million-item sort into an instant O(1) array read.',
        sections: [
          {
            title: 'Why `SELECT ... WHERE query LIKE "sys%" ORDER BY freq DESC LIMIT 5` Breaks',
            bullets: [
              'Even with a B-Tree index on `query`, finding the top 5 by `frequency` among 10 million rows matching `"s%"` requires scanning and sorting millions of index entries on every single keystroke.',
              'At 100,000 keystrokes/sec, a relational DB melts instantly.'
            ]
          },
          {
            title: 'The Optimized Prefix Trie (O(p) Lookup)',
            bullets: [
              '1. Cap prefix length: Users rarely need autocomplete past 50 characters (`p <= 50`).',
              '2. Cache Top-K at every node: Each Trie node stores an already-sorted array of the top 5–10 `(query, score)` pairs in its entire subtree.',
              '3. Lookup complexity drops from O(p + N log K) to **O(p)** — literally 3–10 pointer hops in RAM (< 0.1 ms)!'
            ]
          }
        ],
        code: `// In-Memory Prefix Trie with Pre-Computed Top-K Cache (Intern/Junior Level)
class TrieNode {
  constructor() {
    this.children = new Map(); // char -> TrieNode
    this.topK = [];            // pre-sorted [{ query, score }], max length 5
  }
}

class AutocompleteTrie {
  constructor() { this.root = new TrieNode(); }

  // O(p) lookup where p = prefix length (<= 50) — zero sorting at read time!
  suggest(prefix) {
    let node = this.root;
    for (const ch of prefix.toLowerCase()) {
      if (!node.children.has(ch)) return [];
      node = node.children.get(ch);
    }
    return node.topK; // Instant RAM read!
  }
}`,
        callout: {
          type: 'tip',
          title: 'Client-Side Optimization: Debouncing & Caching',
          text: 'Before even scaling the backend, save 60%–80% of QPS on the frontend! Debounce keystrokes by 50–100 ms (wait briefly while the user is mid-word), cancel stale in-flight requests (`AbortController`), and cache responses in the browser (`Cache-Control: max-age=3600`) so pressing Backspace makes ZERO server calls.'
        }
      },

      junior: {
        headline: 'Read Path vs. Offline Data Gathering & Trie Snapshot Rebuilds',
        analogy:
          'You would never rewrite a printed encyclopedia every time someone looks up a word. Instead, collect search logs all day, crunch the new popularity rankings in the background, build a fresh Trie snapshot offline, and hot-swap it into RAM.',
        sections: [
          {
            title: 'The Data Gathering (Write) Pipeline',
            bullets: [
              '1. Query Logging (Sampled!): Logging 100% of 100k QPS wastes storage. Log only **completed searches** (when user hits Enter, not every keystroke) and sample e.g. 1%–10% for high-volume queries.',
              '2. Aggregation (Spark / Flink / MapReduce): Periodically (e.g., hourly or daily) aggregate `(query, count)` with exponential time decay so recent searches outweigh 2-year-old searches.',
              '3. Content Filtering: Before building the Trie, strip profanity, PII (SSNs/emails), hate speech, and DMCA-blocked terms via a Blocklist/Safety Filter.',
              '4. Offline Trie Builder: Builds a serialized, immutable Trie snapshot (stored in S3/GCS + Trie DB) and pushes it to Trie Servers for zero-downtime blue/green pointer swap in RAM.'
            ]
          },
          {
            title: 'Why Not Update the Live Trie on Every Search?',
            bullets: [
              'Mutating a shared in-memory Trie at 50k writes/sec requires locks that block 100k/sec reads, and updating `topK` on a leaf forces bubbling updates all the way up to the root.',
              'Immutable Trie snapshots allow 100% lock-free reads and atomic pointer swaps (`currentTrie = newTrie`).'
            ]
          }
        ],
        callout: {
          type: 'warn',
          title: 'Never Log Raw Keystrokes into the Popularity Counter!',
          text: 'Only count **submitted queries** (user clicked Enter or selected a suggestion). Counting raw keystrokes would make partial typos like `"amaz"` or `"fac"` outrank `"amazon"` and `"facebook"`!'
        }
      },

      senior: {
        headline: 'Sharding Skewed Prefixes, Trie Memory Compression & Trending Queries',
        analogy:
          'Splitting an encyclopedia into 26 equal shelves (A through Z) fails immediately because "S" and "C" overflow while "X" and "Z" sit 99% empty. You must shard dynamically by actual prefix density and traffic.',
        sections: [
          {
            title: 'Sharding Strategy: Solving Skewed Prefix Distribution',
            bullets: [
              'Naive sharding by first letter (`a -> shard 1, ..., z -> shard 26`) creates massive hot shards (`s`, `c`, `p`, `t`) and idle shards (`q`, `x`, `z`).',
              'Smart Range/Density Sharding: Analyze historical prefix volume and build a **Shard Map Manager** (stored in ZooKeeper/etcd and cached on API Gateways) that assigns balanced ranges: e.g., `aa–am -> Shard 1`, `an–az -> Shard 2`, `u–z -> Shard 16`.',
              'Short-Prefix CDN/Redis Cache: 1-letter and 2-letter prefixes (`"a"`, `"th"`) have only `26 + 676 = 702` combinations! Cache all 1- to 3-character prefixes in CDN Edge + Redis to absorb > 40% of all keystrokes before they even hit Trie servers.'
            ]
          },
          {
            title: 'Memory Compression: Radix Trees & FSTs',
            bullets: [
              'A naive pointer-heavy Trie wastes huge memory on long single-child chains (e.g., `e-l-e-p-h-a-n-t`).',
              'Use a **Radix Tree (Compressed Trie)** or **Finite State Transducer (FST)** (used in Lucene/Elasticsearch) to merge single-child edges and share common suffixes, shrinking RAM footprint by 5×–10×.'
            ]
          },
          {
            title: 'Supporting Real-Time Breaking News / Trending Queries',
            body: 'Hourly/daily batch Trie rebuilds miss sudden breaking news (e.g., an earthquake or World Cup goal 2 minutes ago). Run a lightweight **Real-Time Trending Sidecar** (Kafka → Flink 5-minute tumbling window → Redis small trending Trie) and merge the static Batch Trie top-5 with the Real-Time Trending top-5 at query time!'
          }
        ],
        code: `// Hybrid Read Path: Batch Trie + Real-Time Trending Merge + Safety Filter
async function getSuggestions(prefix, region) {
  const clean = prefix.trim().toLowerCase().slice(0, 50);
  if (!clean) return [];

  // 1. Short prefixes (1-3 chars) hit Redis/CDN first
  if (clean.length <= 3) {
    const cached = await redis.get(\`ac:\${region}:\${clean}\`);
    if (cached) return JSON.parse(cached);
  }

  // 2. Route to prefix-sharded Trie server + check real-time trending overlay
  const shard = shardMap.locate(clean);
  const [batchTopK, trendingTopK] = await Promise.all([
    shard.queryTrie(clean),
    trendingCache.queryPrefix(region, clean) // tiny Flink-fed overlay
  ]);

  // 3. Merge, deduplicate, and enforce live emergency blocklist
  return mergeAndRank(batchTopK, trendingTopK, 5)
    .filter(item => !liveBlocklist.has(item.query));
}`,
        callout: {
          type: 'ddia',
          title: 'DDIA Insight: Lambda / Dual-Layer Serving for Freshness',
          text: 'Combining an immutable, lock-free Batch Trie (covering 99.9% of queries with ultra-low memory) with a tiny mutable Real-Time Trending overlay gives you both lock-free speed and minute-level freshness for breaking events.'
        }
      },

      staff: {
        headline: 'Personalization, Geo-Aware Suggestions, Typo Tolerance & Unicode',
        analogy:
          'When someone in Austin types "wea", they want "weather Austin" — not "weather Tokyo". And when someone types "restarant", they still expect "restaurants near me". Global scale means blending a global Trie with geo, personal history, and fuzzy matching.',
        sections: [
          {
            title: 'Geo-Aware & Personalized Autocomplete',
            bullets: [
              'Geo-Sharded / Regional Tries: Maintain separate Top-K scores per country/language/metro region (or store region-bucketed Top-K lists at Trie nodes) so `"footb"` suggests NFL in the US and Premier League in the UK.',
              'Personalization: Maintain a tiny per-user recent-searches list (last 50 queries in Redis/client localStorage). On every keystroke, prefix-match the user’s personal history locally (0 ms!) and boost/blend 1–2 personal matches above global Trie suggestions.'
            ]
          },
          {
            title: 'Typo Tolerance (Fuzzy Autocomplete)',
            bullets: [
              'Exact Tries return empty results on a single fat-finger typo (`"facbook"` → `[]`).',
              'Production fixes: (1) Pre-index common phonetic/edit-distance-1 misspellings as aliases in the Trie (`"facbook" -> "facebook"`), (2) Run a bounded Levenshtein Automaton (edit distance <= 1 for words >= 4 chars) over the FST, or (3) Fall back to a character n-gram inverted index when exact prefix match returns < 3 results.'
            ]
          },
          {
            title: 'Multi-Language & Unicode Normalization',
            body: 'Normalize accents and case (`NFKC` Unicode normalization, e.g., `"cafe"` matches `"café"`), support CJK pinyin/romanization prefix keys alongside native characters, and enforce a live emergency kill-switch blocklist so harmful/legal-takedown suggestions can be scrubbed globally in < 10 seconds without waiting for a batch Trie rebuild.'
          }
        ],
        callout: {
          type: 'tip',
          title: 'Staff Interview Signal: Emergency Kill-Switch Blocklist',
          text: 'Always mention a **real-time blocklist filter** on the serving path! Even if your Trie is rebuilt hourly, if a breaking tragedy or PR/legal incident makes a suggested autocomplete phrase offensive, you must be able to suppress it globally in seconds without waiting for a Spark job.'
        }
      }
    },

    designPattern: {
      patternName: 'Immutable Top-K Prefix Trie with Streaming Trending Overlay',
      category: 'Low-Latency Read-Optimized Index & Lambda Serving Pattern',
      context:
        'A search engine, e-commerce site, or app store serves 100k+ keystroke requests/sec and must return ranked Top-K query completions in < 50 ms end-to-end.',
      problem:
        'How do you compute and serve top-K prefix matches across billions of historical queries in single-digit milliseconds without lock contention, skewed shard hotspots, or stale results during breaking events?',
      forces: [
        'Read Latency vs. Write Freshness: Mutating a live Trie on every search causes lock contention; offline batch snapshots are lock-free but lag breaking news.',
        'RAM Size vs. Lookup Speed: Caching Top-K at every Trie node makes lookups O(p) but increases memory footprint.',
        'Uniform Sharding vs. Alphabet Skew: Prefix traffic is heavily skewed toward common starting letters (`s`, `c`, `a`, `t`).',
        'Exactness vs. Usability: Strict prefix matching fails on typos and ignores user location/history.'
      ],
      solution:
        'Pre-compute immutable, memory-compressed Radix/FST Tries with cached Top-K arrays via periodic sampled log aggregation, serve them lock-free from prefix-density-sharded RAM servers fronted by CDN/Redis caching for 1–3 char prefixes and client debouncing, and blend a small Flink-fed real-time trending overlay + live safety blocklist at query time.',
      consequences: {
        benefits: [
          'O(p) sub-5ms server lookup latency with zero read-write lock contention.',
          'Client debouncing + short-prefix CDN caching eliminates 70%+ of backend QPS.',
          'Gracefully handles both long-tail historical queries and minute-old breaking news.'
        ],
        liabilities: [
          'Batch Trie rebuilds require an offline data pipeline (Spark/MapReduce) and snapshot distribution.',
          'Prefix sharding requires periodic rebalancing as language/catalog distributions shift.',
          'Typo tolerance and personalization add ranking complexity beyond pure Trie traversal.'
        ]
      },
      antiPatterns: [
        {
          name: 'Running `SQL LIKE "prefix%" ORDER BY freq DESC` in Production',
          desc: 'Scans and sorts millions of rows on short prefixes, collapsing DB CPU under keystroke traffic.'
        },
        {
          name: 'Mutating the Live In-Memory Trie on Every Search Request',
          desc: 'Introduces write locks on the hottest read path and triggers expensive root-ward Top-K recalculations.'
        },
        {
          name: 'Logging Unsubmitted Keystrokes Instead of Completed Searches',
          desc: 'Pollutes suggestion rankings with partial fragments (`"am"`, `"ama"`) instead of real user intents.'
        }
      ],
      realWorldExamples: [
        'Google Search Autocomplete: Geo/language-partitioned prefix indices blended with real-time trending signals and strict policy filters.',
        'Amazon Product Typeahead: FST-based prefix matching combined with category/conversion-weighted ranking.',
        'Elasticsearch Completion Suggester: Lucene Finite State Transducers (FST) held entirely in off-heap RAM for sub-millisecond prefix lookups.'
      ]
    },

    simulatorPatterns: [
      {
        id: 'sharded-topk-trie',
        name: 'Sharded Top-K Trie + Trending Overlay (Recommended)',
        bestFor: 'Web search & large catalogs (100k+ QPS, < 50 ms p99)',
        nodes: {
          app: 'Debounced Client + Router',
          cache: 'CDN/Redis (1–3 char) + Trending',
          db: 'Immutable Trie Snapshots (S3)'
        },
        steps: [
          'Client debounces keystrokes (80 ms) and checks browser cache first.',
          '1–3 character prefixes hit CDN/Redis directly (< 5 ms).',
          'Longer prefixes route via Shard Map to the responsible in-memory Radix/FST Trie server for O(p) Top-K lookup.',
          'Router merges Batch Top-K + Real-Time Trending overlay + live safety blocklist and returns top 5.'
        ],
        tradeoff: 'Fastest possible reads, lock-free stability, and supports breaking-news freshness. Requires maintaining both a batch snapshot builder and a small streaming overlay.'
      },
      {
        id: 'redis-zset-prefix',
        name: 'Redis Sorted Set Prefix Store',
        bestFor: 'Small-to-medium apps (< 5M queries) wanting zero custom Trie infrastructure',
        nodes: {
          app: 'API Server',
          cache: 'Redis ZSET per prefix',
          db: 'Postgres / Analytics DB'
        },
        steps: [
          'Offline job pre-computes every prefix (`"s"`, `"sy"`, `"sys"`) and writes top 10 into `ZADD ac:sys score query` in Redis.',
          'On keystroke, API runs `ZREVRANGE ac:{prefix} 0 4` in < 1 ms.',
          'Periodic job refreshes scores with TTL.'
        ],
        tradeoff: 'Dead simple to build and operate using off-the-shelf Redis. Higher RAM usage than a compressed Radix/FST Trie at 100M+ queries.'
      },
      {
        id: 'es-fst-suggester',
        name: 'Elasticsearch Completion Suggester (FST)',
        bestFor: 'E-commerce / SaaS already running Elasticsearch needing fuzzy/typo support',
        nodes: {
          app: 'Search Gateway',
          cache: 'CDN + ES Off-Heap FST',
          db: 'Elasticsearch Index'
        },
        steps: [
          'Product titles and popular queries are indexed into ES `completion` fields (compiled into in-memory FSTs).',
          'Keystrokes query ES `_search` with `fuzziness: AUTO` and category/geo context filters.',
          'ES returns ranked, typo-tolerant completions in 5–15 ms.'
        ],
        tradeoff: 'Built-in typo tolerance, context filtering, and sharding out of the box. Slightly higher latency and JVM operational overhead than a dedicated C++/Rust/Go Trie server.'
      }
    ],

    tradeoffMatrix: [
      {
        strategy: 'Sharded Top-K Radix/FST Trie',
        readLatency: '1–5 ms (in-RAM O(p))',
        writeLatency: 'Async batch + streaming overlay',
        consistency: 'Eventual (mins–hours)',
        durability: 'High (S3 snapshots + logs)',
        bestUseCase: 'Google / Amazon scale (100k+ QPS, < 50 ms SLA)'
      },
      {
        strategy: 'Redis ZSET per Prefix',
        readLatency: '1–3 ms (`ZREVRANGE`)',
        writeLatency: 'Async batch refresh',
        consistency: 'Eventual',
        durability: 'Rebuildable from DB',
        bestUseCase: 'Startups / mid-scale catalogs (< 5M distinct queries)'
      },
      {
        strategy: 'Elasticsearch Completion FST',
        readLatency: '5–20 ms (supports fuzzy)',
        writeLatency: 'Near-real-time (1–5s refresh)',
        consistency: 'Near-real-time',
        durability: 'High',
        bestUseCase: 'E-commerce & SaaS needing typo tolerance + category filters'
      },
      {
        strategy: 'SQL `LIKE "prefix%"`',
        readLatency: '50–1,000+ ms (collapses)',
        writeLatency: 'Immediate',
        consistency: 'Strong',
        durability: 'High',
        bestUseCase: 'Tiny admin dropdowns (< 10k rows) only'
      }
    ],

    capacityMath: {
      scenario: '10M DAU, 10 searches/day/user, avg 4 words (~20 chars) typed per search, 100M unique historical queries',
      steps: [
        '1. Keystroke QPS: 10M × 10 searches × 20 chars = 2B keystrokes/day → 2B / 86,400 ≈ 23,000 QPS (Peak 3× ≈ 70,000 QPS; client debouncing + browser cache cuts backend QPS by ~60% → ~28,000 QPS).',
        '2. Daily New Query Storage: 100M completed searches/day; assume 20% are new/unique updates = 20M × 30 bytes ≈ 600 MB/day (~220 GB/year raw logs).',
        '3. Trie RAM Sizing: 100M unique queries (avg 20 chars). In a compressed Radix Tree / FST with Top-5 IDs cached on internal nodes, roughly ~50–80 bytes/query → ~5–8 GB total RAM!',
        '4. Deployment Insight: 8 GB fits on a SINGLE 32 GB server! So you replicate the full Trie across N stateless servers for high QPS + HA (only sharding when the catalog/multi-language Trie exceeds ~32–64 GB).',
        '5. Short-Prefix Cache: Caching all 1–3 char prefixes (26 + 676 + 17,576 ≈ 18k keys × 200 B ≈ 3.6 MB!) in CDN/Redis absorbs ~40%+ of traffic.'
      ]
    },

    interviewPlaybook: {
      scripts: [
        {
          level: 'Junior Bar',
          prompt: 'How do you design search autocomplete so it responds in under 50 ms?',
          answer:
            '"SQL `LIKE` queries collapse at scale, so I’ll use an in-memory Prefix Trie where every node caches the pre-sorted Top-5 suggestions for its subtree — making lookups O(p) in under 5 ms. On the client, I’ll debounce keystrokes by ~80 ms and cache responses in the browser. A background Spark job aggregates completed search logs periodically and swaps in a fresh immutable Trie snapshot."'
        },
        {
          level: 'Senior Bar',
          prompt: 'How do you shard the Trie when it outgrows one machine, and how do you surface breaking news within 2 minutes?',
          answer:
            '"Naive A–Z sharding creates hot shards on `s`, `c`, and `a`, so I’ll use a density-balanced Shard Map (e.g., `aa–am`, `an–az`, `u–z`) plus CDN/Redis caching for all 1–3 character prefixes. To keep Trie memory compact, I’ll use a Radix Tree or FST. For breaking news, I’ll run a Flink 5-minute streaming window into a small Real-Time Trending Trie overlay and merge it with the immutable Batch Trie at read time, filtered by a live safety blocklist."'
        },
        {
          level: 'Staff Bar',
          prompt: 'How do you handle typos, geo-relevance, personalization, and emergency content takedowns globally?',
          answer:
            '"I’ll partition Tries regionally so US and UK users get local rankings, and blend the user’s local 50-item personal search history on-device at 0 ms latency. For typos, I’ll pre-index common edit-distance-1 misspellings or fall back to a bounded Levenshtein automaton over an FST when exact prefix matches are sparse. Finally, I’ll put a globally synced in-memory Kill-Switch Blocklist on the serving path so offensive or legally sensitive suggestions can be scrubbed in under 10 seconds without waiting for a batch rebuild."'
        }
      ],
      traps: [
        {
          question: 'Trap 1: "Should we update the Trie on every single search in real time?"',
          answer:
            'No! Mutating a shared Trie at 50k writes/sec causes lock contention on the hot read path and expensive root-ward Top-K updates. Use immutable batch snapshots (lock-free swaps) + a tiny separate streaming overlay for breaking trends.'
        },
        {
          question: 'Trap 2: "Do we even need to shard the Trie if it is only 8 GB?"',
          answer:
            'Great capacity-math insight: if the compressed Trie fits in 8–16 GB RAM, **replicate** the full Trie across stateless read servers instead of sharding! Only shard by prefix density when the multi-language/catalog Trie outgrows a single machine’s RAM.'
        },
        {
          question: 'Trap 3: "Why not shard alphabetically into 26 equal shards (A–Z)?"',
          answer:
            'Alphabet distribution is heavily skewed: words starting with `s`, `c`, `p`, and `a` get 50× more traffic and storage than `x`, `y`, and `z`. Always shard by historical prefix density using a Shard Map.'
        }
      ]
    },

    githubRepos: [
      {
        name: 'typesense/typesense',
        url: 'https://github.com/typesense/typesense',
        tag: 'Production OSS',
        description: 'Fast, typo-tolerant open-source in-memory search and instant autocomplete engine written in C++.'
      },
      {
        name: 'meilisearch/meilisearch',
        url: 'https://github.com/meilisearch/meilisearch',
        tag: 'Prefix & FST Engine',
        description: 'Rust-based lightning-fast prefix-search & typeahead engine using FSTs and typo-tolerant ranking.'
      },
      {
        name: 'elastic/elasticsearch',
        url: 'https://github.com/elastic/elasticsearch',
        tag: 'Lucene FST',
        description: 'Industry-standard search engine featuring the off-heap FST Completion Suggester for sub-10ms typeahead.'
      }
    ],

    drills: [
      {
        id: 'drill-ac-1',
        difficulty: 'Junior → Senior',
        title: 'Drill 1: Cut Autocomplete Backend QPS by 75% Without Changing the Trie',
        prompt:
          'Your autocomplete service is getting hammered with 200,000 QPS and costing too much in compute. Without redesigning the Trie, what 4 client/edge optimizations can cut backend QPS by 75%+ immediately?',
        hints: [
          'Think about what happens between keystrokes, when hitting Backspace, and on 1–2 letter prefixes.',
          'How many unique 1- and 2-letter English prefixes exist?'
        ],
        solution:
          '1. Client Debouncing (80–100 ms): Skip intermediate keystrokes while the user is actively typing fast (~40%–50% QPS drop).\n2. Browser Caching (`Cache-Control: max-age=3600`): Pressing Backspace or re-typing a prefix hits local memory with 0 network calls.\n3. Minimum Prefix Length / CDN Edge Cache: Cache all 1–3 character prefixes (~18k keys) at Cloudflare/CloudFront Edge (~40% of remaining traffic).\n4. Request Cancellation (`AbortController`): Cancel superseded in-flight requests so slow responses don’t waste bandwidth or flicker out of order.'
      },
      {
        id: 'drill-ac-2',
        difficulty: 'Senior',
        title: 'Drill 2: Zero-Downtime Atomic Trie Snapshot Swap',
        prompt:
          'Your hourly Spark job builds a new 10 GB Trie snapshot. How do 50 live Trie servers load the new 10 GB file without dropping requests, pausing for 30 seconds, or OOMing on a 16 GB RAM machine?',
        hints: [
          'On a 16 GB machine, holding two 10 GB Tries in RAM simultaneously = 20 GB = OOM!',
          'Think about blue/green rolling restarts, memory-mapped files (`mmap`), or 32 GB headroom.'
        ],
        solution:
          'Two clean production approaches:\n1. Rolling Blue/Green Swap (Safe on 16 GB RAM): Drain 5 servers at a time from the Load Balancer, download the new snapshot, load it into RAM, run health check, and return them to rotation.\n2. `mmap` Off-Heap Read-Only FST (Best — Zero-Copy): Compile the Trie into a compact binary FST file and memory-map (`mmap`) it; swap the atomic pointer to the new mmap file and unmap the old one once in-flight requests finish. No GC pauses and minimal heap overhead.'
      },
      {
        id: 'drill-ac-3',
        difficulty: 'Senior → Staff',
        title: 'Drill 3: Design E-Commerce Autocomplete with Out-of-Stock Awareness',
        prompt:
          'In an e-commerce store (Amazon/Instacart), suggesting `"iPhone 16 Pro"` when it just sold out 2 minutes ago frustrates buyers. How do you demote out-of-stock items in autocomplete without rebuilding the entire Trie every minute?',
        hints: [
          'Keep the Trie focused on candidate generation (e.g., return Top-15 instead of Top-5).',
          'Filter/rerank against a fast live inventory cache.'
        ],
        solution:
          '1. Store Top-15 (instead of Top-5) candidates at each Trie node so you have backup suggestions.\n2. Maintain a compact live `in_stock` bitmap/Redis cache updated via CDC from the Inventory DB.\n3. At query time, fetch Top-15 from the Trie, batch-check stock status in < 1 ms (or local L1 cache), demote/filter out-of-stock SKUs, and return the top 5 in-stock suggestions.'
      }
    ],

    ankiDeck: [
      {
        id: 'anki-ac-1',
        level: 'Intern',
        tag: 'Must Remember · Data Structure',
        front: 'How do you make a Prefix Trie return Top-K autocomplete suggestions in O(p) time instead of traversing the entire subtree?',
        back: 'Pre-compute and cache the sorted Top-K `(query, score)` array at EVERY Trie node, and cap prefix length (e.g., `p <= 50`). Lookups become O(p) pointer hops in RAM (< 1 ms).'
      },
      {
        id: 'anki-ac-2',
        level: 'Junior',
        tag: 'Must Remember · Client Opt',
        front: 'What 3 client/edge techniques dramatically reduce autocomplete server QPS?',
        back: '1. Keystroke debouncing (50–100 ms).\n2. Browser + CDN caching (`Cache-Control: max-age=3600`), especially for 1–3 char prefixes.\n3. Canceling stale in-flight requests (`AbortController`) on new keystrokes.'
      },
      {
        id: 'anki-ac-3',
        level: 'Senior',
        tag: 'Must Remember · Updates',
        front: 'Why should you build immutable Trie snapshots offline rather than mutating the live Trie on every search?',
        back: 'Mutating a live Trie at 50k writes/sec creates read/write lock contention and expensive root-ward Top-K updates. Immutable snapshots allow 100% lock-free reads; pair with a tiny streaming overlay for breaking news.'
      },
      {
        id: 'anki-ac-4',
        level: 'Senior',
        tag: 'Must Remember · Sharding',
        front: 'Why does sharding an autocomplete Trie alphabetically (`a–z` = 26 shards) fail, and what replaces it?',
        back: 'Prefix density is heavily skewed (`s`, `c`, `a` vs `x`, `z`). Use a historical density-balanced Shard Map (e.g., `aa–am`, `an–az`, `u–z`) — or simply replicate the full Trie if the compressed FST fits in one node’s RAM.'
      },
      {
        id: 'anki-ac-5',
        level: 'Staff',
        tag: 'Must Remember · Safety',
        front: 'How do you scrub an offensive or legally sensitive autocomplete suggestion globally in < 10 seconds when your Trie rebuilds hourly?',
        back: 'Apply a globally synced, in-memory **Live Kill-Switch Blocklist** on the serving path right before returning suggestions, independent of the offline Spark Trie rebuild.'
      }
    ],

    quiz: [
      {
        id: 'q-ac-1',
        level: 'Junior',
        question: 'Why does caching Top-K suggestions on every Trie node dramatically improve autocomplete read latency?',
        options: [
          'It eliminates the need for a database',
          'It avoids traversing and sorting millions of descendant leaf nodes on short prefixes, reducing lookup time to O(prefix_length)',
          'It compresses Unicode strings by 90%',
          'It allows SQL `LIKE` queries to run in parallel'
        ],
        correctIndex: 1,
        explanation: 'Without cached Top-K at internal nodes, typing `"a"` would require traversing and sorting millions of words starting with `"a"`. Pre-computing Top-K at each node makes lookup O(p).'
      },
      {
        id: 'q-ac-2',
        level: 'Senior',
        question: 'Your autocomplete Trie rebuilds every 6 hours via Spark, so users searching for a breaking earthquake that happened 3 minutes ago get zero suggestions. What is the cleanest fix?',
        options: [
          'Rebuild the entire 100M-query Trie every 10 seconds',
          'Add a lightweight Flink-fed Real-Time Trending Trie overlay (5-minute window) and merge it with the immutable Batch Trie at read time',
          'Mutate the live Batch Trie with a global mutex on every search',
          'Switch back to PostgreSQL `LIKE` queries'
        ],
        correctIndex: 1,
        explanation: 'A dual-layer serving design keeps the massive Batch Trie lock-free while a tiny streaming overlay captures sudden breaking-news spikes within seconds.'
      },
      {
        id: 'q-ac-3',
        level: 'Senior',
        question: 'Which events should feed your autocomplete popularity counter?',
        options: [
          'Every individual keystroke typed by every user',
          'Only completed/submitted search queries (optionally sampled), weighted with time decay and filtered for PII/profanity',
          'Only 404 error pages',
          'Only queries longer than 50 characters'
        ],
        correctIndex: 1,
        explanation: 'Counting raw keystrokes inflates partial word fragments (`"am"`, `"ama"`). Always aggregate completed searches with recency decay and safety filtering.'
      },
      {
        id: 'q-ac-4',
        level: 'Staff',
        question: 'Your compressed FST autocomplete index for the entire catalog is 6 GB, and peak traffic is 80,000 QPS. What is the best scaling topology?',
        options: [
          'Shard into 26 alphabetical servers (`a` through `z`)',
          'Replicate the full 6 GB read-only FST across stateless servers behind a load balancer (plus CDN caching for 1–3 char prefixes) — no sharding needed yet!',
          'Store every Trie node as a separate row in MySQL',
          'Run a single server with no replicas'
        ],
        correctIndex: 1,
        explanation: 'When the entire compressed index fits comfortably in a single machine’s RAM (6 GB), horizontal replication is far simpler, faster (zero scatter-gather), and more fault-tolerant than prefix sharding.'
      }
    ],

    ste100: {
      definedTerms: [
        { term: 'Trie', definition: 'A tree data structure that stores words by shared character prefixes.' },
        { term: 'Top-K Cache', definition: 'A pre-sorted list of the top 5 or 10 queries stored inside each Trie node.' },
        { term: 'Radix Tree', definition: 'A compressed Trie that merges single-child character chains into one edge.' },
        { term: 'FST', definition: 'A Finite State Transducer that compresses both shared prefixes and shared suffixes.' },
        { term: 'Debouncing', definition: 'A client delay of 100 to 150 milliseconds that skips intermediate keystrokes.' },
        { term: 'Trending Overlay', definition: 'A small real-time index that injects breaking queries into static suggestions.' },
        { term: 'Blocklist', definition: 'A live filter that removes unsafe or offensive suggestions before display.' }
      ],
      pass1: {
        title: 'Core Function of Search Autocomplete',
        summary: 'Autocomplete returns top query suggestions as a user types. Pre-computed Trie nodes answer requests in milliseconds.',
        sections: [
          {
            heading: 'Why SQL LIKE Queries Fail',
            text: 'Running SQL LIKE queries on every keystroke scans disk indexes and overloads databases. An in-memory Trie with cached Top-K lists responds in under 5 milliseconds.'
          },
          {
            heading: 'Basic Suggestion Procedure',
            steps: [
              'The user types characters into the search box.',
              'The client waits 100 milliseconds using Debouncing before sending a request.',
              'The autocomplete server walks the Trie along the typed prefix characters.',
              'The server reads the pre-computed Top-5 list stored on that node.',
              'The server returns the 5 suggestions in O(prefix length) time.'
            ]
          },
          {
            heading: 'Core Data Rules',
            rules: [
              'Store pre-sorted Top-K suggestions directly on each Trie node for O(1) lookup.',
              'Limit indexed prefix depth to 50 characters to bound memory usage.',
              'Cache short 1-character to 3-character prefixes in CDN and browser memory.'
            ]
          }
        ]
      },
      pass2: {
        title: 'Offline Rebuilds, Compression, and Trending Queries',
        summary: 'Separate read traffic from offline Trie rebuilds. Add a small streaming overlay for breaking news.',
        sections: [
          {
            heading: 'Offline Build Procedure',
            steps: [
              'Log completed searches asynchronously and sample high-volume streams.',
              'Aggregate query frequencies hourly or daily with time-decay weights.',
              'Build a new immutable Radix Tree or FST snapshot offline.',
              'Verify the snapshot and swap it into read servers with zero downtime.'
            ]
          },
          {
            heading: 'Memory and Sharding Rules',
            rules: [
              'Do not update live Trie nodes on every search because write locks hurt read latency.',
              'Compress the index with a Radix Tree or FST to fit 100M queries in 5 to 8 GB RAM.',
              'If sharding is required, shard by query volume density, not 26 equal A-Z letters.'
            ]
          },
          {
            heading: 'Freshness and Safety Rules',
            rules: [
              'Feed breaking spikes from Kafka and Flink into a small Trending Overlay.',
              'Merge static Trie results with Trending Overlay items at query time.',
              'Apply a real-time Blocklist filter before returning suggestions to users.'
            ]
          }
        ]
      },
      pass3: {
        title: 'Interview Design and Sizing Procedure',
        summary: 'Calculate keystroke QPS after debouncing and check if the compressed Trie fits on one server before sharding.',
        sections: [
          {
            heading: 'Whiteboard Checklist',
            steps: [
              'Calculate raw keystroke QPS and reduce it by 60% for client debouncing and caching.',
              'Estimate compressed Trie RAM from unique queries times 50 to 80 bytes.',
              'Explain why a 6 to 8 GB index replicates across stateless servers without sharding.',
              'Draw the split between the fast read path and the offline snapshot pipeline.',
              'Add the Trending Overlay and live Blocklist filter to the read path.'
            ]
          },
          {
            heading: 'Clear Tradeoff Statements',
            rules: [
              'State the freshness tradeoff: "Offline snapshots update hourly; Flink handles breaking spikes in minutes."',
              'State the scaling choice: "We replicate an 8 GB FST across servers instead of sharding early."',
              'State the prefix cache win: "Caching all 1-to-3 char prefixes uses under 4 MB and absorbs 40% of load."'
            ]
          }
        ]
      },
      pass4: {
        title: 'Personalization, Geo-Awareness, and Typo Tolerance',
        summary: 'Advanced typeahead adapts to user history, location, and spelling errors while keeping p99 latency under 50 milliseconds.',
        sections: [
          {
            heading: 'Context-Aware Suggestions',
            rules: [
              'Store a tiny per-user recent-search list in Redis and boost matching prefixes at query time.',
              'Maintain regional Trie shards or geo-weighted scores for local queries.',
              'Normalize Unicode, case, and whitespace consistently on both build and read paths.'
            ]
          },
          {
            heading: 'Typo Tolerance and Scope Limits',
            rules: [
              'Use a bounded Levenshtein automaton (edit distance 1 or 2) only when exact prefix matches are empty.',
              'Do not run heavy spell correction on 1-character or 2-character prefixes.',
              'Keep total read-path budget under 50 milliseconds so suggestions feel instant.'
            ]
          }
        ]
      }
    }
  }
};
