export const MODULE8B_TOPICS = {
  'case-web-crawler': {
    id: 'case-web-crawler',
    category: '8. End-to-End Interview Case Studies',
    title: 'Design a Distributed Web Crawler',
    subtitle:
      'Architect a polite, fault-tolerant web-scale spider capable of crawling billions of pages per month: URL frontier partitioning, Mercator politeness queues, DNS caching, SimHash deduplication, and spider-trap defense.',
    readingTime: '26 min',
    sources: [
      'Heydon & Najork (1999) — Mercator: A Scalable, Extensible Web Crawler',
      'Alex Xu — System Design Interview Vol. 1 Ch. 9 (Design a Web Crawler)',
      'DDIA Ch. 10 & 11 — Batch Processing, Deduplication & Stream Pipelines'
    ],
    goals: [
      {
        label: 'Understand',
        text: 'The end-to-end crawl loop: seed URLs, URL Frontier, DNS resolution, HTML fetching, parsing, content deduplication, and link extraction.'
      },
      {
        label: 'Talk Tradeoffs',
        text: 'Compare BFS vs Priority-Weighted crawling, Bloom Filters vs Disk-backed KV stores for URL-seen sets, and SimHash vs exact MD5 hashing for near-duplicate detection.'
      },
      {
        label: 'Pass Interviews',
        text: 'Design a Mercator-style two-stage URL Frontier that enforces per-host politeness while prioritizing high-PageRank or frequently changing sites.'
      },
      {
        label: 'Apply in Production',
        text: 'Defend against spider traps, infinite calendar URLs, DNS bottlenecks, robots.txt compliance, and headless-browser JS rendering costs.'
      }
    ],

    levels: {
      layman: {
        headline: 'A Polite Fleet of Librarians Indexing the Entire Internet',
        analogy:
          'Imagine trying to catalog every book in a billion libraries around the world. You start with a list of famous libraries (seed URLs), send out thousands of librarians (crawler workers), and every time a book mentions another library in its footnotes (hyperlinks), you add that new address to your to-do list — while making sure you never knock on the same library’s door ten times a second.',
        sections: [
          {
            title: 'Why Does the Internet Need Web Crawlers?',
            body: 'Search engines (Google, Bing), AI training pipelines (Common Crawl), price-comparison engines, and web archives (Wayback Machine) cannot search what they have not read. A web crawler systematically visits web pages, downloads their content, discovers new links, and feeds downstream indexers.'
          },
          {
            title: 'The 4 Basic Steps of Crawling',
            bullets: [
              '1. Pick a link from the To-Do List (URL Frontier) and check the website’s house rules (`robots.txt`).',
              '2. Download the page just like a browser does, waiting politely between requests to the same site.',
              '3. Check if we have already seen this exact page (or a near-identical copy) so we do not waste storage.',
              '4. Extract all outbound links on the page and add brand-new ones back to the To-Do List.'
            ]
          },
          {
            title: 'Why Crawling Is Harder Than It Sounds',
            bullets: [
              'The web is adversarial and messy: broken links, slow servers, and infinite auto-generated pages (like calendars going to year 9999) can trap naive crawlers forever.',
              'Being impolite looks like a DDoS attack: hitting a small blog with 500 requests/second will crash it and get your crawler IP banned.'
            ]
          }
        ],
        callout: {
          type: 'tip',
          title: 'One-Sentence Mental Model',
          text: 'A web crawler is a distributed Breadth-First Search over a noisy, infinite, rate-limited graph where politeness and deduplication matter as much as raw download speed.'
        }
      },

      intern: {
        headline: 'The Crawl Loop, robots.txt, and Breadth-First Traversal',
        analogy:
          'Think of the web as a directed graph where web pages are nodes and `<a href>` tags are edges. Crawling is essentially BFS with a distributed queue, a `visited` set, and per-domain rate limits.',
        sections: [
          {
            title: 'Core Components in a Single-Machine Crawler',
            bullets: [
              'Seed URLs: High-authority starting points (e.g., news sites, Wikipedia, domain directories) partitioned by topic or region.',
              'URL Frontier: The queue of URLs waiting to be fetched.',
              'HTML Downloader & Parser: Fetches HTTP responses, parses DOM trees, and extracts `<a href>` links and canonical tags.',
              'URL-Seen Set & Content-Seen Set: Tracks visited URLs and hashed page bodies so we avoid infinite loops and duplicate storage.'
            ]
          },
          {
            title: 'Why BFS Beats DFS for Web Crawling',
            bullets: [
              'Depth-First Search (DFS) can get stuck descending infinitely deep into a single website’s directory tree or calendar trap.',
              'Breadth-First Search (BFS) explores broadly across many domains, naturally spreading load across hosts and finding high-authority pages quickly.'
            ]
          },
          {
            title: 'Respecting `robots.txt` and HTTP Semantics',
            bullets: [
              'Before crawling `https://example.com/a`, fetch and cache `https://example.com/robots.txt` (respecting `Disallow`, `Allow`, and `Crawl-delay`).',
              'Honor HTTP status codes: `301/302` redirects (with hop limits), `304 Not Modified` (using `ETag`/`If-Modified-Since` to save bandwidth), and `429/503` exponential backoff.'
            ]
          }
        ],
        code: `// Minimal Polite Crawler Loop (Intern Level)
async function crawlWorker(frontier, seenUrls) {
  while (true) {
    const url = await frontier.dequeue();
    if (!url || seenUrls.has(url)) continue;

    if (!(await robotsCache.isAllowed(url))) continue;
    await hostRateLimiter.waitTurn(new URL(url).hostname); // e.g., 1 req/sec per host

    const res = await httpFetch(url, { timeoutMs: 5000, maxBytes: 5_000_000 });
    seenUrls.add(url);

    if (res.status === 200 && res.contentType.includes('text/html')) {
      const links = extractAndNormalizeLinks(res.body, url);
      for (const link of links) {
        if (!seenUrls.has(link)) await frontier.enqueue(link);
      }
      await contentStore.save(url, res.body);
    }
  }
}`,
        callout: {
          type: 'ddia',
          title: 'URL Normalization Is Mandatory',
          text: 'Before checking `seenUrls`, canonicalize URLs: lowercase scheme and host, strip URL fragments (`#section`), sort or strip tracking query params (`utm_source`), and resolve relative paths (`../about`). Otherwise you crawl the same page 50 times.'
        }
      },

      junior: {
        headline: 'The Mercator URL Frontier, DNS Caching & Content Deduplication',
        analogy:
          'A single FIFO queue fails immediately at scale because 10,000 links from `cnn.com` end up back-to-back, causing 100 workers to hammer `cnn.com` simultaneously. You need a traffic controller that separates priority from politeness.',
        sections: [
          {
            title: 'Mercator Two-Stage URL Frontier (Interview Favorite)',
            bullets: [
              'Front Queues (Prioritization): A Prioritizer scores URLs by PageRank, update frequency (news > archive), and site authority, routing them into `F1..Fk` priority queues. A biased selector pulls more often from higher-priority queues.',
              'Back Queues (Politeness): A Router hashes each URL’s hostname to a dedicated per-host queue (`B1..Bm`) using a mapping table. A min-heap tracks each back queue’s `nextAllowedFetchTime`.',
              'Result: Each worker pops the earliest-ready host from the heap, guaranteeing at most 1 concurrent request per domain while still prioritizing important pages.'
            ]
          },
          {
            title: 'Why DNS Resolution Becomes a Bottleneck',
            bullets: [
              'Standard synchronous DNS lookups take 10–200 ms and block crawler threads; querying public resolvers at 50k QPS gets you rate-limited.',
              'Fix: Run dedicated local recursive DNS caches (Unbound/BIND) per crawler cluster with async non-blocking UDP resolution and aggressive TTL caching.'
            ]
          },
          {
            title: 'Exact vs. Near-Duplicate Content Detection',
            bullets: [
              'Roughly 25%–30% of the web consists of duplicate or near-duplicate pages (mirrors, print views, boilerplate templates with tiny ad/timestamp differences).',
              'Exact hash (SHA-256) misses pages that differ by a single timestamp. SimHash (locality-sensitive hashing) generates a 64-bit fingerprint where similar pages differ by <= 3 bits (Hamming distance).'
            ]
          }
        ],
        callout: {
          type: 'warn',
          title: 'Classic Interview Mistake: Storing All Seen URLs in RAM',
          text: '10 billion URLs × 100 bytes ≈ 1 TB of raw strings! Use a sharded RocksDB/Cassandra KV store on SSD for exact membership, fronted by an in-memory Bloom Filter (10B URLs at 1% false positive ≈ 12 GB RAM) to absorb 99% of disk lookups.'
        }
      },

      senior: {
        headline: 'Distributed Partitioning, Spider Traps, Freshness & JS Rendering',
        analogy:
          'Once you scale to hundreds of crawler nodes across datacenters, the challenge shifts from fetching HTML to coordinating state across machines without cross-node chatter, avoiding infinite traps, and keeping the index fresh.',
        sections: [
          {
            title: 'Consistent Hashing by Hostname (Zero Cross-Node Politeness Locks)',
            body: 'If Worker A and Worker B can both crawl `nytimes.com`, they need a distributed lock on every request — terrible for throughput. Instead, consistently hash `hostname` to a specific Crawler Partition. Every URL for `nytimes.com` routes to the exact same partition, so politeness queues, `robots.txt` cache, and per-host URL-seen state stay completely local to that node.'
          },
          {
            title: 'Defending Against Spider Traps & Crawler Abuse',
            bullets: [
              'Infinite URL Spaces: Calendars (`/events/2099/12/31`), session IDs in query strings, and cyclic symbolic links (`/a/b/a/b/a/b`). Defend via max URL length (e.g., 2 KB), max path depth, repeating-segment regexes, and per-domain crawl budgets.',
              'Tarpits & Huge Payloads: Malicious servers trickle 1 byte/second or serve 10 GB zip bombs. Enforce strict connect/read timeouts, max response size (e.g., 5–10 MB), and abort on low throughput.',
              'Dynamic JS Rendering (SPAs): Modern React/Next.js apps require headless Chromium, which is 50x–100x more CPU-expensive than raw HTTP fetch. Use a two-tier pipeline: fast static HTTP fetchers first, routing only JS-heavy domains to a separate Headless Render Pool.'
            ]
          },
          {
            title: 'Recrawl Scheduling & Freshness (Adaptive Politeness)',
            bullets: [
              'Not all pages change at the same rate: a news homepage changes every 5 minutes; a 2012 blog post never changes.',
              'Track a per-URL change-rate estimate (Poisson process / EWMA of content-hash changes) to dynamically compute `nextCrawlTime`, while adjusting politeness delay based on observed server latency (if p95 TTFB spikes, back off automatically).'
            ]
          }
        ],
        code: `// Host-Partitioned Mercator Back-Queue Heap Selection (Senior Level)
class PolitenessScheduler {
  // minHeap ordered by nextFetchTimestampMs
  async nextReadyUrl() {
    while (true) {
      const entry = this.minHeap.peek();
      if (!entry) return null;

      const waitMs = entry.nextFetchAt - Date.now();
      if (waitMs > 0) await sleep(Math.min(waitMs, 50));

      const hostSlot = this.minHeap.pop();
      const url = hostSlot.queue.shift();

      // Adaptive politeness: delay = max(robotsCrawlDelay, 10x lastResponseLatency)
      const delayMs = Math.max(hostSlot.crawlDelayMs, hostSlot.lastRttMs * 10);
      if (hostSlot.queue.length > 0) {
        hostSlot.nextFetchAt = Date.now() + delayMs;
        this.minHeap.push(hostSlot);
      } else {
        this.refillFromFrontQueues(hostSlot);
      }
      return url;
    }
  }
}`,
        callout: {
          type: 'ddia',
          title: 'DDIA Insight: Frontier as a Partitioned Disk-Backed Log',
          text: 'At billions of queued URLs, the URL Frontier cannot live in RAM. Store back-queue segments on disk (RocksDB / segmented log files) with only the head of each active host queue buffered in memory, and checkpoint offsets periodically for crash recovery.'
        }
      },

      staff: {
        headline: 'Geo-Distributed Crawling, Crawl Budget Economics & Legal/Operational Governance',
        analogy:
          'At Google or Common Crawl scale, crawling is an infrastructure-level resource allocation problem: maximizing index freshness and coverage per dollar of egress bandwidth, CPU, and headless-browser compute across global PoPs.',
        sections: [
          {
            title: 'Geo-Aware Partitioning & Edge Fetchers',
            bullets: [
              'Crawling European or Asian sites from a US datacenter incurs 150–250 ms RTT per TCP/TLS handshake and triggers geo-fenced content variants.',
              'Route domains by GeoIP/ccTLD to regional crawler PoPs so TLS handshakes stay local, while streaming compressed WARC (Web ARChive) segments back to central object storage (S3/GCS) for indexing.'
            ]
          },
          {
            title: 'Hot-Domain Skew & Consistent Hashing Overrides',
            bullets: [
              'A single massive domain (`wikipedia.org`, `amazon.com`, `github.com`) has millions of pages and high crawl-rate allowance, creating shard skew if pinned to one host-hash bucket.',
              'Use a hybrid partitioner: small/medium hosts hash to a single shard; top-1000 mega-domains are explicitly sharded by `(hostname, path_prefix)` with a coordinated token bucket.'
            ]
          },
          {
            title: 'Checkpointing, Backpressure & Pipeline Isolation',
            bullets: [
              'Decouple Fetching from Parsing/Indexing via Kafka or object-storage batch staging (WARC files). If the downstream indexer stalls, crawlers either shed low-priority queues or pause cleanly without losing frontier state.',
              'Maintain strict User-Agent transparency, instant abuse-opt-out blocklists, and compliance with `robots.txt` / `X-Robots-Tag` / `noindex` directives to avoid legal and IP-reputation fallout.'
            ]
          }
        ],
        callout: {
          type: 'tip',
          title: 'Staff Signal: Quantify the Headless-Browser Cost Cliff',
          text: 'Proactively note that rendering 100% of the web in headless Chrome costs ~50x more compute than raw HTTP fetching. Designing an ML/heuristic classifier that sends only ~10%–15% of pages (SPAs, empty-body shells) to the render farm saves millions per year.'
        }
      }
    },

    designPattern: {
      patternName: 'Host-Partitioned Mercator Frontier & Stream-Processing Pipeline',
      category: 'Distributed Ingestion, Graph Traversal & Rate-Controlled Scraping Pattern',
      context:
        'A search engine, AI corpus builder, or web archiver must continuously fetch billions of heterogeneous, untrusted external web pages at tens of thousands of pages/sec while obeying per-host politeness and minimizing duplicate work.',
      problem:
        'How do you maximize global crawl throughput across hundreds of machines without hammering individual target websites, exhausting RAM on URL state, or getting trapped in infinite URL loops?',
      forces: [
        'Throughput vs. Politeness: Parallelizing aggressively boosts pages/sec but triggers 429s, IP bans, and DDoS-like impact on small sites.',
        'Coverage vs. Freshness: Discovering new pages competes with recrawling fast-changing high-value pages.',
        'RAM Cost vs. Exactness: Exact deduplication of 10B+ URLs exceeds RAM, while pure Bloom Filters have false positives.',
        'Static Fetch Speed vs. JS Fidelity: Raw HTTP is cheap and fast, whereas headless browsers are slow and expensive.'
      ],
      solution:
        'Partition the crawl space by hostname via Consistent Hashing so each shard owns its local Mercator two-stage frontier (priority front queues + per-host politeness back queues with a min-heap), local DNS/robots caches, and Bloom-Filter-fronted RocksDB URL-seen store, emitting fetched pages into an asynchronous Kafka/WARC parsing and SimHash deduplication pipeline.',
      consequences: {
        benefits: [
          'Zero cross-node locking for per-host politeness enforcement.',
          'Linear horizontal scaling of fetch throughput by adding hostname partitions.',
          'Clean fault isolation between external network fetching and downstream parsing/indexing.'
        ],
        liabilities: [
          'Mega-domains (Wikipedia, Amazon) cause partition skew unless explicitly sub-sharded.',
          'Disk-backed frontier management and crash checkpointing add operational complexity.',
          'Near-duplicate SimHash indexing requires periodic compaction and Hamming-distance lookup tables.'
        ]
      },
      antiPatterns: [
        {
          name: 'Global Single FIFO Queue',
          desc: 'Adjacent URLs from the same domain get popped simultaneously by different workers, violating politeness and causing instant IP bans.'
        },
        {
          name: 'Unbounded In-Memory Visited Set',
          desc: 'Storing billions of raw URL strings in a hash map OOMs nodes quickly; always pair a Bloom Filter with disk-backed KV storage.'
        },
        {
          name: 'Synchronous Blocking DNS & Inline Indexing',
          desc: 'Coupling slow DNS lookups or heavy search-index writes to fetcher threads starves network I/O and collapses throughput.'
        }
      ],
      realWorldExamples: [
        'Googlebot: Geo-distributed crawlers with adaptive crawl-budget control, two-wave indexing (static HTML then Chromium rendering), and SimHash deduplication.',
        'Common Crawl (Apache Nutch / StormCrawler): Petabyte-scale open web crawler storing compressed WARC archives on Amazon S3.',
        'Mercator (Compaq/AltaVista): Pioneered the two-stage front/back URL Frontier architecture still used as the industry blueprint.'
      ]
    },

    simulatorPatterns: [
      {
        id: 'mercator-frontier',
        name: 'Mercator Two-Stage Frontier',
        bestFor: 'Web-scale search crawlers needing both priority and strict politeness',
        nodes: {
          app: 'Host-Partitioned Fetchers',
          cache: 'DNS + Robots + Bloom Filter',
          db: 'Disk Frontier + WARC Store'
        },
        steps: [
          'URL Prioritizer scores discovered links and enqueues them into `F1..Fk` Priority Front Queues.',
          'Router pulls from Front Queues (biased by priority) and assigns URLs to per-host Back Queues (`B1..Bm`).',
          'Worker pops the earliest-ready host from the Politeness Min-Heap, checks local DNS & `robots.txt` cache, and fetches HTML.',
          'Content is fingerprinted via SimHash; unique pages go to WARC/Object Storage and new links loop back through the Bloom Filter.'
        ],
        tradeoff: 'Gold standard for politeness + priority. Downside: More complex queue management and disk checkpointing.'
      },
      {
        id: 'two-tier-render',
        name: 'Two-Tier Static + Headless Render',
        bestFor: 'Modern JS-heavy web (SPAs, e-commerce, React/Next.js)',
        nodes: {
          app: 'HTTP Fetcher → Render Pool',
          cache: 'Domain JS-Need Classifier',
          db: 'Rendered DOM + Asset Cache'
        },
        steps: [
          'Fast async HTTP fetcher downloads raw HTML in ~50 ms and checks if meaningful text is present.',
          'If the page is an empty SPA shell (`<div id="root"></div>`), enqueue it to the Headless Chromium Render Queue.',
          'Headless browser executes JS (blocking ads/images to save bandwidth), extracts hydrated DOM, and caches the domain’s JS requirement.',
          'Static pages bypass the expensive render pool completely (~85% cost reduction).'
        ],
        tradeoff: 'Captures modern dynamic web without paying 50x Chromium compute on every page. Downside: Higher latency for JS-rendered pages.'
      },
      {
        id: 'simhash-dedup',
        name: 'SimHash Near-Duplicate Pipeline',
        bestFor: 'Eliminating ~30% redundant web content (mirrors, templates)',
        nodes: {
          app: 'Tokenizer + SimHash Worker',
          cache: '64-bit Fingerprint Index',
          db: 'Content Store (S3 / HDFS)'
        },
        steps: [
          'Parser strips boilerplate HTML tags and tokenizes body text into weighted shingles/features.',
          'SimHash produces a 64-bit fingerprint split into four 16-bit bands (Pigeonhole Principle).',
          'Lookup checks if any existing fingerprint matches at least 1 band and has Hamming distance <= 3 bits.',
          'Near-duplicates are dropped before indexing, saving ~30% storage and downstream compute.'
        ],
        tradeoff: 'Catches near-duplicates that SHA-256 misses in sub-millisecond lookups. Downside: Tuning shingle weights and Hamming threshold requires care.'
      }
    ],

    tradeoffMatrix: [
      {
        strategy: 'In-Memory HashSet (URL-Seen)',
        readLatency: 'Sub-microsecond',
        writeLatency: 'Sub-microsecond',
        consistency: 'Exact',
        durability: 'None (lost on crash)',
        bestUseCase: 'Small crawls (< 10M URLs) or prototypes'
      },
      {
        strategy: 'Bloom Filter + Disk RocksDB',
        readLatency: 'Fast (99% RAM hit, 1% SSD)',
        writeLatency: 'Fast (LSM-tree append)',
        consistency: 'Exact (with RocksDB fallback)',
        durability: 'High (WAL + SSTables)',
        bestUseCase: 'Billion-scale production crawlers (industry standard)'
      },
      {
        strategy: 'SHA-256 Exact Content Hash',
        readLatency: 'Fast (KV lookup)',
        writeLatency: 'Fast',
        consistency: 'Exact byte match only',
        durability: 'High',
        bestUseCase: 'Detecting identical mirrors and unchanged recrawls'
      },
      {
        strategy: '64-bit SimHash (Hamming <= 3)',
        readLatency: 'Fast (banded index)',
        writeLatency: 'Moderate (shingling CPU)',
        consistency: 'Probabilistic near-match',
        durability: 'High',
        bestUseCase: 'Web-scale deduplication of pages with minor ads/timestamps'
      }
    ],

    capacityMath: {
      scenario: 'Interview Sizing: Crawling 1 Billion Web Pages per Month (Avg 500 KB HTML)',
      steps: [
        '1. Average QPS: 1,000,000,000 pages / (30 days × 86,400 s ≈ 2.59M s) ≈ 386 pages/sec (round to ~400 QPS).',
        '2. Peak QPS (2x–3x headroom for bursts & recrawls): ~1,000–1,200 pages/sec.',
        '3. Storage per Month: 1B pages × 500 KB raw = 500 TB/month; with gzip/zstd compression (~5:1 on HTML) ≈ 100 TB/month (~1.2 PB/year).',
        '4. Network Bandwidth: 400 pages/sec × 500 KB = 200 MB/sec ≈ 1.6 Gbps average (~5 Gbps peak) — easily fits on a modest cluster of 10–20 fetcher nodes.',
        '5. URL-Seen Bloom Filter RAM: 10B historical URLs at 1% false-positive rate needs ~10 bits/key → 100 billion bits ≈ 12.5 GB RAM across the cluster.'
      ]
    },

    interviewPlaybook: {
      scripts: [
        {
          level: 'Junior Bar',
          prompt: 'Walk me through the high-level architecture of a web crawler.',
          answer:
            '"I start with seed URLs in a URL Frontier queue. Fetcher workers dequeue URLs, resolve DNS via a local cache, check `robots.txt`, download HTML, and parse out links. Before re-enqueueing links, I normalize them and check a URL-Seen store to avoid loops, and hash page content to skip duplicates."'
        },
        {
          level: 'Senior Bar',
          prompt: 'How do you crawl 1,000 pages/sec without accidentally DDoSing small websites?',
          answer:
            '"I use a host-partitioned Mercator URL Frontier. URLs are consistently hashed by hostname so each shard owns all URLs for a given domain — eliminating cross-node locks. Inside each shard, Front Queues handle PageRank/freshness priority while Back Queues group URLs by host behind a Min-Heap of `nextAllowedFetchTime`, enforcing per-host `Crawl-delay` and adaptive RTT backoff."'
        },
        {
          level: 'Staff Bar',
          prompt: 'How do you handle JS-heavy SPAs, spider traps, and 10B+ URL deduplication cost-effectively?',
          answer:
            '"For 10B URLs, pure RAM is too expensive, so I pair a ~12 GB Bloom Filter in front of sharded RocksDB on NVMe, plus 64-bit banded SimHash to drop ~30% near-duplicate content before indexing. For SPAs, I split fetching into a fast static HTTP tier and a secondary Headless Chromium render pool gated by a lightweight JS-need classifier so we avoid paying 50x compute on static HTML. Spider traps are contained via max depth, URL length caps, repeating-segment detection, and per-domain crawl budgets."'
        }
      ],
      traps: [
        {
          question: 'Trap 1: "Why not just use a single Kafka topic as the URL Frontier?"',
          answer:
            'Kafka is a great append-only log, but it does not natively support per-host delayed dequeuing (`nextAllowedFetchTime`) or dynamic priority reordering across millions of hosts. You still need a Mercator-style per-host back-queue + heap layer on the consumer/frontier tier.'
        },
        {
          question: 'Trap 2: "Doesn’t a Bloom Filter have false positives? What happens if a brand-new URL is falsely flagged as seen?"',
          answer:
            'Yes — at a 1% false-positive rate, 1% of new URLs would be skipped if you used a Bloom Filter alone. In practice, either accept a tiny <0.1% miss rate (often fine on the messy web since important pages have many inbound links) OR use the Bloom Filter strictly as a fast negative cache in front of RocksDB.'
        },
        {
          question: 'Trap 3: "Why not just use `robots.txt` once at startup?"',
          answer:
            'Websites update `robots.txt` dynamically (especially during outages or migrations). Cache `robots.txt` per host with a finite TTL (e.g., 24 hours) and respect HTTP cache headers and 5xx backoff rules.'
        }
      ]
    },

    githubRepos: [
      {
        name: 'apache/nutch',
        url: 'https://github.com/apache/nutch',
        tag: 'Production Crawler',
        description: 'Apache Nutch — extensible, battle-tested open-source web crawler built on Hadoop/MapReduce concepts.'
      },
      {
        name: 'apache/stormcrawler',
        url: 'https://github.com/apache/stormcrawler',
        tag: 'Stream Crawler',
        description: 'Low-latency, scalable streaming web crawler SDK built for continuous recrawling and politeness control.'
      },
      {
        name: 'scrapy/scrapy',
        url: 'https://github.com/scrapy/scrapy',
        tag: 'Async Framework',
        description: 'Fast asynchronous Python crawling framework illustrating middleware pipelines, politeness throttling, and link extraction.'
      }
    ],

    drills: [
      {
        id: 'drill-crawler-1',
        difficulty: 'Junior → Senior',
        title: 'Drill 1: Design the Mercator Politeness Heap',
        prompt:
          'You have 500,000 active domains and 50 fetcher threads on one shard. Each domain has its own `crawlDelayMs`. Design the exact data structures so threads never busy-wait and never send two concurrent requests to the same domain.',
        hints: [
          'Combine a Min-Heap (priority queue keyed by `nextFetchAt`) with a HashMap (`host -> FIFO queue of URLs`).',
          'Keep a host out of the heap while a request to it is in flight, and re-insert it only when the response finishes.'
        ],
        solution:
          'When a worker pops `host` from the Min-Heap, it removes the host from the heap until the HTTP request completes (guaranteeing max concurrency = 1 per host). On completion, compute `nextFetchAt = now + max(crawlDelayMs, 10 * rttMs)` and push the host back into the Min-Heap if its queue is non-empty. If the top of the heap is in the future, wait on a condition variable until `top.nextFetchAt` or a new earlier host arrives.'
      },
      {
        id: 'drill-crawler-2',
        difficulty: 'Senior',
        title: 'Drill 2: Detect and Escape an Infinite Calendar Spider Trap',
        prompt:
          'Your crawler suddenly queues 40 million URLs from `smalltown-events.org/calendar/2045/07/12?view=month&next=1`. How do you detect and stop this automatically without hardcoding rules for every website?',
        hints: [
          'Think about per-domain crawl budgets, URL structural clustering, and SimHash duplicate ratios.',
          'What happens to the ratio of unique content to fetched URLs inside a spider trap?'
        ],
        solution:
          '1. Enforce hard guardrails: max URL length (2 KB), max path depth (e.g., 15), and repeating-segment detection (`/a/b/a/b`).\n2. Track a rolling per-domain "unique content ratio" using SimHash: if >80% of the last 500 pages from a URL template are near-duplicates or empty, demote or halt that URL pattern.\n3. Enforce per-domain crawl budgets proportional to domain PageRank/authority so a tiny site can never consume 40M slots.'
      },
      {
        id: 'drill-crawler-3',
        difficulty: 'Staff',
        title: 'Drill 3: Sub-Sharding Wikipedia Without Breaking Politeness',
        prompt:
          'Host-based consistent hashing works for 99.99% of domains, but `en.wikipedia.org` has 6M+ pages and permits 50 req/sec, overwhelming the single shard it hashes to. How do you fix this hot-domain skew?',
        hints: [
          'Separating small domains from top-K mega-domains is a classic Staff pattern.',
          'How do you coordinate a 50 req/sec global limit across 5 shards?'
        ],
        solution:
          'Maintain a small config table of top-K mega-domains (`en.wikipedia.org`, `github.com`). Instead of hashing only by `hostname`, shard mega-domains by `(hostname, hash(url_path) % K)` across `K` partitions (e.g., `K = 5`). Divide the domain’s crawl budget evenly (`50 / 5 = 10 req/sec` per shard) using static local token buckets — zero cross-node locking while distributing load 5x.'
      }
    ],

    ankiDeck: [
      {
        id: 'anki-crawler-1',
        level: 'Intern',
        tag: 'Must Remember · Traversal',
        front: 'Why do web crawlers prefer Breadth-First Search (BFS) over Depth-First Search (DFS)?',
        back: 'DFS can get trapped infinitely deep inside a single website’s directory tree or calendar loop. BFS explores broadly across domains, spreading load politely and discovering high-authority pages quickly.'
      },
      {
        id: 'anki-crawler-2',
        level: 'Junior',
        tag: 'Must Remember · Frontier',
        front: 'What are the two stages of the Mercator URL Frontier and what problem does each solve?',
        back: '1. Front Queues: Prioritize URLs by importance/freshness (PageRank, update frequency).\n2. Back Queues + Min-Heap: Group URLs by hostname with a `nextAllowedFetchTime` to enforce per-host politeness.'
      },
      {
        id: 'anki-crawler-3',
        level: 'Senior',
        tag: 'Must Remember · Deduplication',
        front: 'Why use 64-bit SimHash instead of SHA-256 for web page content deduplication?',
        back: 'SHA-256 changes completely if a single character (like a timestamp or ad) differs. SimHash is locality-sensitive: near-duplicate pages produce fingerprints within Hamming distance <= 3 bits, catching ~30% redundant web content.'
      },
      {
        id: 'anki-crawler-4',
        level: 'Senior',
        tag: 'Must Remember · Partitioning',
        front: 'Why should a distributed web crawler partition URLs by `hostname` rather than by full URL hash?',
        back: 'Partitioning by `hostname` routes all URLs for a domain to the same crawler shard, keeping politeness queues, `robots.txt` caches, and per-host rate limits completely local with zero distributed locks.'
      },
      {
        id: 'anki-crawler-5',
        level: 'Staff',
        tag: 'Must Remember · Economics',
        front: 'How do large search engines crawl JS-heavy SPAs without paying 50x headless-browser compute on the whole web?',
        back: 'Two-tier pipeline: fast async static HTTP fetchers handle ~85% of pages; only pages flagged as empty JS shells or SPA domains are routed to a separate Headless Chromium render pool.'
      }
    ],

    quiz: [
      {
        id: 'q-crawler-1',
        level: 'Junior',
        question: 'In a Mercator URL Frontier, what is the primary purpose of the Back Queues and Min-Heap?',
        options: [
          'Compressing HTML responses before writing to S3',
          'Enforcing per-host politeness so workers do not overwhelm any single website',
          'Computing PageRank scores across the entire web graph',
          'Rendering JavaScript inside headless Chromium'
        ],
        correctIndex: 1,
        explanation: 'Back queues map one queue per host, and the Min-Heap tracks each host’s `nextAllowedFetchTime` so no domain is hit faster than its politeness delay.'
      },
      {
        id: 'q-crawler-2',
        level: 'Senior',
        question: 'Your crawler is tracking 10 billion seen URLs (avg 100 bytes each). Which storage design is most practical?',
        options: [
          'A single in-memory Java HashMap on one server',
          'An in-memory Bloom Filter (~12 GB) fronting a sharded disk-backed KV store (e.g., RocksDB)',
          'Querying a single PostgreSQL table with `LIKE` on every extracted link',
          'Re-crawling every URL because checking duplicates is too slow'
        ],
        correctIndex: 1,
        explanation: '10B raw URLs take ~1 TB, which is costly in pure RAM. A Bloom Filter absorbs ~99% of negative lookups in ~12 GB RAM while sharded RocksDB on SSD handles exact checks durably.'
      },
      {
        id: 'q-crawler-3',
        level: 'Senior',
        question: 'Why does synchronous standard DNS lookup become a major bottleneck in a high-throughput web crawler?',
        options: [
          'DNS responses are several megabytes each',
          'Each lookup can take 10–200 ms, blocking crawler threads and hitting public resolver rate limits',
          'DNS only works for HTTPS websites',
          'DNS cannot resolve IPv4 addresses'
        ],
        correctIndex: 1,
        explanation: 'High-throughput crawlers run local recursive DNS caches with asynchronous non-blocking UDP lookups so fetcher threads never stall waiting on external DNS servers.'
      },
      {
        id: 'q-crawler-4',
        level: 'Staff',
        question: 'A website serves an infinite calendar (`/cal/2026/01/01` through `/cal/9999/12/31`) with nearly identical empty pages. Which defense best stops this automatically?',
        options: [
          'Switching from BFS to DFS',
          'Disabling `robots.txt` checks',
          'Per-domain crawl budgets combined with SimHash unique-content-ratio monitoring and URL depth/pattern caps',
          'Increasing the fetcher HTTP timeout to 60 seconds'
        ],
        correctIndex: 2,
        explanation: 'Per-domain crawl budgets cap blast radius, while tracking the ratio of SimHash-unique pages per URL template automatically detects and halts low-value infinite spider traps.'
      }
    ],

    ste100: {
      definedTerms: [
        { term: 'Web Crawler', definition: 'An automated system that downloads web pages and extracts links to discover new pages.' },
        { term: 'URL Frontier', definition: 'A queue structure that stores pending URLs and controls crawl order and politeness.' },
        { term: 'Politeness', definition: 'A rate limit that stops a crawler from sending too many requests to one host.' },
        { term: 'DNS Resolver', definition: 'A network service that translates a domain name into an IP address.' },
        { term: 'SimHash', definition: 'A fingerprint algorithm that detects near-duplicate web page content.' },
        { term: 'Spider Trap', definition: 'A website pattern that generates infinite URLs with little or no new content.' },
        { term: 'robots.txt', definition: 'A site file that specifies which paths a crawler may or may not fetch.' }
      ],
      pass1: {
        title: 'Core Function of a Web Crawler',
        summary: 'A web crawler fetches web pages in a loop. It saves page content and adds new links to its queue.',
        sections: [
          {
            heading: 'Why You Use a Web Crawler',
            text: 'Search engines and data pipelines need fresh copies of public web pages. A crawler visits sites automatically and collects HTML content at scale.'
          },
          {
            heading: 'Basic Crawl Procedure',
            steps: [
              'Start with a seed list of known URLs in the URL Frontier.',
              'Remove one URL from the URL Frontier.',
              'Resolve the domain name to an IP address.',
              'Download the HTML document over HTTP.',
              'Store the page content in durable storage.',
              'Extract all links from the HTML document.',
              'Remove duplicate URLs and add new URLs to the URL Frontier.'
            ]
          },
          {
            heading: 'Core Limits',
            rules: [
              'Use breadth-first traversal so the crawler covers many domains instead of one deep site.',
              'Read robots.txt for each host and obey every disallow rule.',
              'Wait between requests to the same host so you do not overload that server.'
            ]
          }
        ]
      },
      pass2: {
        title: 'Production Architecture and Politeness Controls',
        summary: 'Use a two-stage URL Frontier to separate priority from politeness. Cache DNS and deduplicate content to save bandwidth.',
        sections: [
          {
            heading: 'Mercator URL Frontier Procedure',
            steps: [
              'Assign each incoming URL a priority score in the front queues.',
              'Select a URL from the front queues using weighted priority.',
              'Route the URL to a back queue that belongs to one hostname.',
              'Assign each worker thread to one back queue at a time.',
              'Record the next allowed fetch time in a min-heap after each download.'
            ]
          },
          {
            heading: 'Production Bottlenecks and Fixes',
            rules: [
              'DNS Lookup Delay: Public DNS resolvers block worker threads. Run a local asynchronous DNS cache on crawler nodes.',
              'Cross-Node Lock Contention: Hash URLs by hostname so one node owns all politeness state for that domain.',
              'Duplicate Pages: Compute a content hash for exact duplicates and SimHash for near-duplicates before indexing.',
              'Spider Traps: Enforce a per-domain URL depth limit, a crawl budget, and a unique-content ratio check.'
            ]
          }
        ]
      },
      pass3: {
        title: 'Interview Design and Sizing Procedure',
        summary: 'Calculate page rate and storage first. Then design the URL Frontier, deduplication store, and politeness rules.',
        sections: [
          {
            heading: 'Whiteboard Checklist',
            steps: [
              'Estimate monthly pages and convert to average and peak pages per second.',
              'Estimate storage by multiplying monthly pages by average page size.',
              'Draw the pipeline: URL Frontier, DNS Cache, HTML Fetcher, Content Store, and Link Extractor.',
              'Explain the Mercator two-stage queue for priority and politeness.',
              'Describe URL deduplication with a Bloom Filter or disk-backed key-value store.'
            ]
          },
          {
            heading: 'Clear Tradeoff Statements',
            rules: [
              'State the politeness boundary: "Send at most one request per second to each host unless robots.txt allows more."',
              'State the freshness policy: "Recrawl news sites hourly and static archive pages monthly."',
              'State the parser isolation: "Run HTML parsing in separate workers so malformed pages do not crash fetchers."'
            ]
          }
        ]
      },
      pass4: {
        title: 'Global Scale, Skew, and Pipeline Resilience',
        summary: 'At web scale, control geographic latency, hot-domain skew, and pipeline backpressure.',
        sections: [
          {
            heading: 'Geo-Routing and Hot-Domain Control',
            rules: [
              'Place edge fetchers near major regions to reduce TCP handshake and TLS latency.',
              'Partition normal domains with consistent hashing by hostname.',
              'Split very large domains across multiple workers with explicit per-prefix politeness budgets.'
            ]
          },
          {
            heading: 'Checkpointing and Backpressure',
            rules: [
              'Checkpoint URL Frontier queues to disk periodically so crashed nodes resume without losing state.',
              'Decouple fetchers from parsers with durable message queues to absorb parse spikes.',
              'Apply backpressure to fetchers when downstream storage or indexing queues reach capacity.'
            ]
          },
          {
            heading: 'When Not to Build a Full Crawler',
            rules: [
              'Do not crawl sites that provide official APIs, RSS feeds, or bulk sitemaps.',
              'Do not run headless browsers on every page. Reserve JavaScript rendering for domains that require it.'
            ]
          }
        ]
      }
    }
  },

  'case-video-streaming': {
    id: 'case-video-streaming',
    category: '8. End-to-End Interview Case Studies',
    title: 'Design Video Streaming (YouTube / Netflix)',
    subtitle:
      'Architect a global video upload, DAG transcoding, Adaptive Bitrate (HLS/DASH), and CDN edge-delivery platform serving petabytes of smooth 4K playback to hundreds of millions of viewers.',
    readingTime: '28 min',
    sources: [
      'Netflix TechBlog — Open Connect CDN & Per-Title Encode Optimization',
      'Alex Xu — System Design Interview Vol. 1 Ch. 14 (Design YouTube)',
      'DDIA Ch. 10 & 11 — Asynchronous Batch Pipelines & Derived Media Assets'
    ],
    goals: [
      {
        label: 'Understand',
        text: 'Why raw uploaded videos cannot be streamed directly, and how chunked parallel transcoding produces multi-resolution HLS/DASH segments.'
      },
      {
        label: 'Talk Tradeoffs',
        text: 'Compare YouTube (massive UGC write/transcode + long-tail reads) vs Netflix (curated catalog + extreme ISP-edge CDN caching), and HLS vs DASH vs WebRTC.'
      },
      {
        label: 'Pass Interviews',
        text: 'Design the resumable upload pipeline, DAG transcoding workflow, Adaptive Bitrate (ABR) playback, and CDN egress math on the whiteboard.'
      },
      {
        label: 'Apply in Production',
        text: 'Optimize storage/transcode costs via lazy long-tail encoding, per-title bitrate ladders, DRM/signed URLs, and multi-CDN steering.'
      }
    ],

    levels: {
      layman: {
        headline: 'Chopping a Movie Into Bite-Sized Pieces and Putting Copies Next Door',
        analogy:
          'Sending a whole 5 GB movie from one central warehouse to a viewer’s phone on a shaky subway train would freeze constantly. Instead, you chop the movie into 4-second Lego bricks in multiple qualities (blurry for weak signal, crystal-clear 4K for Wi-Fi) and store copies of popular movies in neighborhood corner stores (CDNs) right next to the viewers.',
        sections: [
          {
            title: 'The Two Halves of Every Video Platform',
            bullets: [
              'Upload & Processing (Write Path): A creator uploads one massive raw file. Behind the scenes, a factory converts it into dozens of formats (360p, 720p, 1080p, 4K; MP4/WebM/AV1) and slices it into short 2–6 second segments.',
              'Streaming & Playback (Read Path): Your phone downloads a tiny table-of-contents file (manifest), then fetches one 4-second segment at a time from the nearest CDN server — switching quality seamlessly if your Wi-Fi drops.'
            ]
          },
          {
            title: 'Why Video Starts in Under 1 Second',
            body: 'Your player never waits for the whole video to download. It grabs just the first 4-second chunk (often starting at a lower bitrate for instant startup) from a CDN edge server 5 milliseconds away, and buffers the next few chunks while you watch.'
          }
        ],
        callout: {
          type: 'tip',
          title: 'One-Sentence Mental Model',
          text: 'Video streaming is an asynchronous media factory (transcoding into chunked bitrates) paired with a globally distributed edge cache (CDN) so 99% of bytes never touch your origin servers.'
        }
      },

      intern: {
        headline: 'Resumable Uploads, Transcoding, HLS/DASH & Adaptive Bitrate',
        analogy:
          'Think of a video playlist (`master.m3u8`) as a restaurant menu listing the same dish in Small (480p), Medium (1080p), and Large (4K), where each bite is a separate HTTP file (`seg_001.ts`, `seg_002.ts`).',
        sections: [
          {
            title: 'Why Transcoding Is Required',
            bullets: [
              'Device Compatibility: iPhones, Androids, Smart TVs, and browsers support different codecs (H.264, H.265/HEVC, VP9, AV1) and containers.',
              'Bandwidth Adaptation: A 4K raw upload (50 Mbps) cannot play on a 3 Mbps cellular connection. We generate a "bitrate ladder" (e.g., 360p @ 0.8 Mbps up to 4K @ 15 Mbps).',
              'Compression: Raw camera footage is huge; modern codecs shrink files 10x–50x with minimal visual loss.'
            ]
          },
          {
            title: 'How Adaptive Bitrate Streaming (HLS / MPEG-DASH) Works',
            bullets: [
              'Each resolution is sliced into 2–6 second independently decodable chunks (aligned on keyframes / GOP boundaries).',
              'The client downloads a manifest (`master.m3u8` for HLS or `manifest.mpd` for DASH) listing available bitrates and chunk URLs.',
              'Every few seconds, the client’s ABR algorithm measures download throughput and buffer occupancy, requesting the next chunk at a higher or lower bitrate with zero stutter.'
            ]
          },
          {
            title: 'Resumable Chunked Uploads',
            bullets: [
              'Uploading a 4 GB file in a single HTTP POST fails completely if Wi-Fi drops at 95%.',
              'Clients split uploads into 5–10 MB chunks uploaded directly to Object Storage (S3/GCS) via Pre-Signed URLs, tracking uploaded byte ranges so interrupted uploads resume from the last completed chunk.'
            ]
          }
        ],
        code: `# Example HLS Master Playlist (master.m3u8)
#EXTM3U
#EXT-X-STREAM-INF:BANDWIDTH=800000,RESOLUTION=640x360,CODECS="avc1.4d401e"
360p/index.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=2800000,RESOLUTION=1280x720,CODECS="avc1.4d401f"
720p/index.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=5500000,RESOLUTION=1920x1080,CODECS="avc1.640028"
1080p/index.m3u8

# Inside 1080p/index.m3u8:
#EXT-X-TARGETDURATION:4
#EXTINF:4.0,
https://cdn.example.com/v/abc123/1080p/seg_0001.m4s
#EXTINF:4.0,
https://cdn.example.com/v/abc123/1080p/seg_0002.m4s`,
        callout: {
          type: 'ddia',
          title: 'Key Separation: Metadata DB vs. Blob Storage',
          text: 'Never store video bytes in PostgreSQL or Cassandra! Store video chunks in Object Storage (S3/GCS) behind CDNs, and store only lightweight metadata (title, creator, status, manifest URL, view counts) in your metadata database.'
        }
      },

      junior: {
        headline: 'DAG Parallel Transcoding Pipeline & CDN Edge Delivery',
        analogy:
          'Transcoding a 2-hour 4K movie sequentially on one CPU takes 6 hours. Splitting it at scene/GOP boundaries into 1,800 four-second chunks and fanning them out across 200 workers finishes the whole movie in 2 minutes.',
        sections: [
          {
            title: 'Parallel Chunk-Level Transcoding (DAG Workflow)',
            bullets: [
              '1. Inspection & Validation: Check container integrity, malware/copyright fingerprint (Content ID), and audio/video tracks.',
              '2. GOP Splitter: Split the raw video into ~4–10 second Group-of-Pictures (GOP) chunks.',
              '3. Fan-Out Encoders: Push `(chunk_id, target_resolution, codec)` tasks to Kafka/SQS. Hundreds of stateless FFmpeg/hardware-encoder workers encode chunks in parallel — plus separate tasks for thumbnails, closed captions, and audio normalization.',
              '4. Merger & Manifest Generator: Once all chunks for a rendition complete, generate HLS/DASH manifests, mark the video `PUBLISHED` in the Metadata DB, and notify the creator.'
            ]
          },
          {
            title: 'Why YouTube and Netflix Differ Architecturally',
            bullets: [
              'YouTube (UGC): Massive write volume (500+ hours uploaded/min), extreme long tail (90% of videos get < 1,000 views). Must publish 360p/720p fast so creators see it live quickly, then lazily encode 4K/AV1 only if the video gains traction.',
              'Netflix (Curated VOD): Tiny write volume (thousands of titles), massive concurrent reads on new releases. Can afford expensive multi-pass per-title encoding and pre-positioning popular titles onto ISP-embedded CDN appliances overnight.'
            ]
          }
        ],
        callout: {
          type: 'warn',
          title: 'Classic Interview Trap: Routing Video Bytes Through API Servers',
          text: 'Never proxy video uploads or downloads through your stateless API servers — you will saturate NICs and pay double bandwidth. Use Pre-Signed S3/GCS URLs for direct client-to-blob uploads and CDN edge servers for all playback bytes.'
        }
      },

      senior: {
        headline: 'Per-Title Encoding, Long-Tail Cost Control, DRM & Multi-CDN Steering',
        analogy:
          'At scale, bandwidth egress and transcoding CPU are your two biggest cloud bills. Senior engineers treat bitrate ladders, codec selection, and CDN cache hit ratios as core architectural levers.',
        sections: [
          {
            title: 'Per-Title Encoding Optimization (Netflix Innovation)',
            body: 'A static bitrate ladder wastes massive bandwidth: an animated cartoon (BoJack Horseman) looks crisp at 1080p @ 1.5 Mbps, whereas a high-motion action movie needs 5.8 Mbps. By running a fast complexity-analysis pass (VMAF perceptual quality score) per video/shot, you build a custom convex-hull bitrate ladder that cuts CDN egress by 20%–35% at equal visual quality.'
          },
          {
            title: 'Smart Transcode Economics for UGC (YouTube Scale)',
            bullets: [
              'Progressive Availability: Encode 360p + 720p H.264 immediately so the video is watchable within seconds of upload.',
              'Demand-Driven Heavy Codecs: AV1 saves ~30% bandwidth over H.264 but costs 5x–10x more CPU to encode. Only trigger AV1/4K transcoding once a video crosses a view-velocity threshold (e.g., >1,000 views/hour).'
            ]
          },
          {
            title: 'Security, DRM & Multi-CDN Control Plane',
            bullets: [
              'Signed URLs / Cookies: API servers authenticate the viewer and issue short-lived HMAC-signed CDN cookies so pirated links expire quickly.',
              'DRM (Widevine / FairPlay / PlayReady): Video chunks are encrypted with AES-128/CENC (so they remain 100% cacheable on public CDNs!); only the tiny decryption key is fetched from a License Server.',
              'Multi-CDN Steering: A Playback Control Plane collects real-time QoE telemetry (rebuffer ratio, startup time, throughput) per ISP/region and dynamically steers manifests to the best-performing CDN (CloudFront, Akamai, Fastly, or in-house).'
            ]
          }
        ],
        code: `// Playback Control Plane: Auth + ABR Manifest + Multi-CDN Steering (Senior Level)
async function getPlaybackSession(userId, videoId, clientContext) {
  await authz.assertCanWatch(userId, videoId, clientContext.country);
  const video = await metadataCache.get(videoId);

  // Pick healthiest CDN for this user's ASN / region from real-time QoE metrics
  const bestCdn = cdnSteering.selectOptimalCdn(clientContext.asn, clientContext.region);
  const signedCookie = cdnSigner.signPath(\`/\${videoId}/*\`, { ttlSeconds: 3600 });

  return {
    manifestUrl: \`https://\${bestCdn.host}/\${videoId}/master.m3u8\`,
    drmLicenseUrl: video.requiresDrm ? 'https://license.example.com/v1/key' : null,
    signedCookie,
    telemetryEndpoint: 'https://qoe.example.com/v1/heartbeat'
  };
}`,
        callout: {
          type: 'ddia',
          title: 'DDIA Insight: Immutable Chunks Make Caching Trivial',
          text: 'Because transcoded media segments (`seg_0042.m4s`) are content-addressed and immutable, CDNs can cache them with `Cache-Control: public, max-age=31536000, immutable` — eliminating cache invalidation bugs on 99.9% of your egress bytes.'
        }
      },

      staff: {
        headline: 'Netflix Open Connect, ISP Peering, Live Low-Latency Streaming & QoE Feedback Loops',
        analogy:
          'When your platform accounts for 15% of all peak evening internet traffic, public CDNs are too expensive and internet transit links congest. You move your servers physically inside ISP datacenters.',
        sections: [
          {
            title: 'Netflix Open Connect (Custom ISP-Embedded CDN)',
            bullets: [
              'Open Connect Appliances (OCAs): Custom flash/HDD servers placed directly inside ISP networks (e.g., Comcast, BT) at zero transit cost to both Netflix and the ISP (saving the ISP huge backbone peering bills).',
              'Proactive Off-Peak Fill: Every night during off-peak hours (2–6 AM), the control plane predicts regional popularity and pre-fills OCAs with trending shows. During prime time, >95% of Netflix traffic never leaves the user’s local ISP network.'
            ]
          },
          {
            title: 'VOD vs. Live Streaming (The Latency Cliff)',
            bullets: [
              'Standard HLS/DASH VOD has 15–30 seconds of end-to-end latency (buffer 3–5 full 6-second chunks) — fine for movies, terrible for live sports.',
              'Low-Latency HLS (LL-HLS) / CMAF Chunked Transfer Encoding streams sub-second partial segments (200–500 ms) over HTTP/2+3, cutting live latency to 2–4 seconds while staying CDN-cacheable.',
              'Ultra-low latency (< 500 ms, e.g., interactive auctions/calls) requires WebRTC over UDP, which sacrifices standard HTTP CDN caching and requires stateful SFU media servers.'
            ]
          },
          {
            title: 'Observability: QoE as a North-Star SLO',
            bullets: [
              'HTTP 200 rate is not enough — a video can return 200 OK while rebuffering endlessly.',
              'Track Video Startup Time (VST), Rebuffer Ratio (rebuffer seconds / total watch seconds), Video Start Failures (VSF), and Average Bitrate across ASN × Device × CDN dimensions to trigger automated CDN failover.'
            ]
          }
        ],
        callout: {
          type: 'tip',
          title: 'Staff Signal: Cacheability Under Personalization & DRM',
          text: 'Highlight that DRM-encrypted chunks use the SAME encryption key per title (not per user) so CDN cache hit ratios stay >98%. Per-user watermarking or ad insertion (SSAI) must be stitched at the manifest level or edge worker without busting the chunk cache.'
        }
      }
    },

    designPattern: {
      patternName: 'Async DAG Media Factory + Immutable Chunked CDN Delivery',
      category: 'High-Bandwidth Media Processing & Edge-Cached Distribution Pattern',
      context:
        'A video platform must ingest massive multi-gigabyte uploads, transcode them into dozens of device/bandwidth variants, and deliver petabytes of low-rebuffer video globally at sustainable egress cost.',
      problem:
        'How do you decouple CPU-intensive transcoding from user uploads and serve massive concurrent read bandwidth without melting origin servers or stalling playback on variable networks?',
      forces: [
        'Upload-to-Publish Latency vs. Codec Efficiency: Fast H.264 publishes in seconds; AV1 saves 30% egress but takes 10x CPU.',
        'Video Quality vs. Rebuffer Rate: Higher bitrates look sharper but cause stalls when bandwidth dips.',
        'Origin Bandwidth Cost vs. Storage Cost: Storing 10+ renditions per video multiplies storage cost to save egress and enable ABR.',
        'Security (DRM) vs. CDN Cacheability: Per-user encryption would destroy CDN cache hit ratios.'
      ],
      solution:
        'Upload chunks directly to Object Storage via Pre-Signed URLs, trigger an event-driven DAG transcoding pipeline (GOP splitting → parallel fan-out encoders → manifest assembly), and serve immutable HLS/DASH segments globally via tiered CDNs with client-side Adaptive Bitrate switching and real-time QoE-driven multi-CDN steering.',
      consequences: {
        benefits: [
          '95%–99% of playback bandwidth is absorbed at CDN edges milliseconds from users.',
          'Parallel GOP-chunk transcoding reduces encoding time from hours to minutes.',
          'Seamless network adaptation via client-side ABR with zero server-side playback state.'
        ],
        liabilities: [
          'Storing multiple resolutions and codecs increases blob storage footprint by 3x–5x.',
          'Long-tail UGC videos can waste huge transcode CPU unless gated by demand-driven encoding.',
          'Operating multi-CDN steering and QoE telemetry pipelines adds significant control-plane complexity.'
        ]
      },
      antiPatterns: [
        {
          name: 'Proxying Video Bytes Through App Servers',
          desc: 'Streaming uploads or downloads through API nodes saturates compute NICs and doubles network egress costs.'
        },
        {
          name: 'Eagerly Encoding Every Codec for Zero-View Videos',
          desc: 'Running expensive 4K AV1 multi-pass encodes on every 10-view UGC upload burns millions in wasted CPU.'
        },
        {
          name: 'Per-User Video Chunk Encryption',
          desc: 'Encrypting chunks uniquely per viewer reduces CDN cache hit ratio to 0%, causing origin meltdown.'
        }
      ],
      realWorldExamples: [
        'YouTube: Borg-scheduled parallel transcoding, custom VCU (Video Coding Unit) ASICs, demand-driven VP9/AV1 encoding, and Google Global Cache (GGC).',
        'Netflix: AWS control plane + Per-Title / Shot-Based Encoding (Archer) + Open Connect ISP-embedded CDN appliances.',
        'Twitch: RTMP/WHIP ingest → real-time transcode ladders → LL-HLS edge distribution for millions of concurrent live viewers.'
      ]
    },

    simulatorPatterns: [
      {
        id: 'dag-transcode',
        name: 'Parallel GOP DAG Transcoding',
        bestFor: 'Fast upload-to-publish for long HD/4K videos',
        nodes: {
          app: 'DAG Orchestrator + Workers',
          cache: 'Kafka Task Queue',
          db: 'Raw S3 → Encoded S3'
        },
        steps: [
          'Client uploads raw video directly to Raw S3 bucket using resumable Pre-Signed URLs.',
          'S3 event triggers DAG Orchestrator: validates file, extracts audio, and splits video into 4-second GOP chunks.',
          '200 stateless FFmpeg workers encode chunks in parallel across 360p/720p/1080p and generate thumbnails.',
          'Manifest Generator writes `master.m3u8` to Encoded S3 and flips Metadata DB status to `PUBLISHED`.'
        ],
        tradeoff: 'Cuts transcoding latency by 50x–100x via parallelism. Downside: Requires GOP-aligned splitting and DAG retry/idempotency handling.'
      },
      {
        id: 'abr-cdn-playback',
        name: 'HLS/DASH ABR + Edge CDN',
        bestFor: 'Smooth global VOD playback across Wi-Fi and cellular',
        nodes: {
          app: 'Playback Control Plane',
          cache: 'Global CDN Edge PoPs',
          db: 'Origin S3 + Metadata DB'
        },
        steps: [
          'Viewer requests playback; Control Plane authorizes user, selects best CDN via QoE, and returns signed manifest URL.',
          'Player fetches `master.m3u8` and downloads `seg_0001.m4s` at 720p for fast (<1s) startup.',
          'Player measures high throughput and steps up to 1080p for `seg_0002.m4s` — all served from CDN RAM/NVMe.',
          'Only ~1%–2% cache misses (obscure long-tail videos) ever reach Origin S3.'
        ],
        tradeoff: 'Massive scalability and smooth playback on flaky networks. Downside: 10–20s buffer latency for standard HLS live streams.'
      },
      {
        id: 'lazy-longtail',
        name: 'Demand-Driven Lazy Encoding',
        bestFor: 'UGC platforms (YouTube/TikTok) controlling CPU & storage cost',
        nodes: {
          app: 'View Velocity Monitor',
          cache: 'Hot Video Bitrate Cache',
          db: 'S3 + Codec Ladder DB'
        },
        steps: [
          'On upload, immediately encode only cheap H.264 360p + 720p so the creator can share right away.',
          'View Velocity Monitor tracks playback requests via Kafka stream.',
          'If a video crosses 1,000 views/hour, automatically trigger high-efficiency AV1 + 4K transcode jobs.',
          'New viewers immediately get AV1 manifests, saving ~30% CDN egress on viral hits while spending $0 extra on 5-view uploads.'
        ],
        tradeoff: 'Slashes transcode CPU and storage by >70% on UGC platforms. Downside: Viral videos serve slightly less efficient H.264 during their first few minutes.'
      }
    ],

    tradeoffMatrix: [
      {
        strategy: 'Standard HLS / MPEG-DASH',
        readLatency: 'Fast startup (<1s); 15–30s live lag',
        writeLatency: 'Async chunk transcode',
        consistency: 'Immutable segments',
        durability: 'High (Object Storage)',
        bestUseCase: 'VOD (YouTube, Netflix) and non-interactive live streams'
      },
      {
        strategy: 'LL-HLS / CMAF Chunked',
        readLatency: '2–4s live glass-to-glass',
        writeLatency: 'Real-time partial chunks',
        consistency: 'Immutable sub-chunks',
        durability: 'High (CDN + Origin)',
        bestUseCase: 'Live sports, Twitch broadcasts, live events at scale'
      },
      {
        strategy: 'WebRTC (SFU Media Servers)',
        readLatency: 'Ultra-low (< 500 ms)',
        writeLatency: 'Real-time UDP ingest',
        consistency: 'Live ephemeral stream',
        durability: 'Low unless recorded',
        bestUseCase: 'Video calls (Zoom), interactive auctions, cloud gaming'
      }
    ],

    capacityMath: {
      scenario: 'Interview Sizing: Video Platform with 100M DAU (Avg 5 Videos Watched/Day, 500k Uploads/Day)',
      steps: [
        '1. Daily Video Views: 100M DAU × 5 views = 500M views/day ≈ 5,800 views/sec average (~15k peak).',
        '2. Playback Egress Bandwidth: Assume avg 5 min watched at 4 Mbps (720p–1080p) = 150 MB/view. 500M × 150 MB = 75 PB/day → ~870 GB/sec ≈ 7 Tbps average (~20 Tbps peak, ~95%+ served by CDN).',
        '3. Daily Upload Storage: 500k uploads/day × 500 MB raw avg = 250 TB/day raw. Transcoded into 5–6 renditions (~2.5x raw) ≈ 625 TB/day ≈ 228 PB/year.',
        '4. Metadata DB Size: 500k videos/day × 5 KB metadata = 2.5 GB/day (~1 TB/year) — tiny compared to blob storage; fits easily in sharded Postgres/Vitess + Redis cache.',
        '5. CDN Cost Insight: Even at $0.01/GB, 75 PB/day = $750k/day in egress — explaining why Netflix built Open Connect and YouTube built custom VCU ASICs for AV1.'
      ]
    },

    interviewPlaybook: {
      scripts: [
        {
          level: 'Junior Bar',
          prompt: 'How do you handle a user uploading a 2 GB video and streaming it to millions of viewers?',
          answer:
            '"Clients upload 5 MB chunks directly to S3 via resumable Pre-Signed URLs. An S3 event triggers an async transcoding pipeline that splits the video into 4-second chunks across 360p/720p/1080p and generates an HLS manifest. Viewers fetch metadata from API servers and stream all video chunks from a CDN using Adaptive Bitrate."'
        },
        {
          level: 'Senior Bar',
          prompt: 'How do you make a 2-hour 4K upload watchable quickly AND keep transcoding/CDN bills under control?',
          answer:
            '"I split the video on GOP boundaries and fan out chunks in parallel across stateless encoder workers via a DAG so a 2-hour video encodes in minutes. For UGC cost control, I publish H.264 360p/720p first and lazily trigger expensive AV1/4K encodes only when view velocity crosses a threshold. On playback, I use per-title bitrate ladders and real-time QoE telemetry to steer clients across multiple CDNs."'
        },
        {
          level: 'Staff Bar',
          prompt: 'How do you support DRM and personalized ads without destroying our 98% CDN cache hit ratio?',
          answer:
            '"I keep video segments 100% identical and cacheable across all users by encrypting each title with a shared CENC/AES content key and gating access via a lightweight DRM License Server + short-lived signed CDN cookies. For personalized ads, I use Server-Side Ad Insertion (SSAI) that stitches user-specific ad segment URLs into the tiny text manifest at the edge while both content chunks and ad chunks remain globally cached."'
        }
      ],
      traps: [
        {
          question: 'Trap 1: "Should we stream video chunks through our Node/Go API servers to enforce auth?"',
          answer:
            'No! Proxying petabytes of video through API servers destroys scalability and doubles bandwidth costs. Authenticate once at the Control Plane, issue a short-lived signed CDN URL/cookie, and let the CDN edge serve every byte.'
        },
        {
          question: 'Trap 2: "Why not just use WebRTC for YouTube/Netflix VOD so it is even faster?"',
          answer:
            'WebRTC is stateful UDP peer/SFU streaming that cannot leverage standard HTTP CDN edge caching. For VOD, 1-second startup with HTTP HLS/DASH over CDN is 100x cheaper and scales to tens of millions of concurrent viewers.'
        },
        {
          question: 'Trap 3: "How do you store the view counter for a viral video getting 50k views/sec?"',
          answer:
            'Never `UPDATE videos SET views = views + 1` in Postgres on every play! Emit play events to Kafka, aggregate in tumbling windows (Flink/Spark) or Redis Write-Back counters, and flush batched increments to the DB every few seconds.'
        }
      ]
    },

    githubRepos: [
      {
        name: 'video-dev/hls.js',
        url: 'https://github.com/video-dev/hls.js',
        tag: 'ABR Player',
        description: 'Industry-standard JavaScript HLS client implementing Adaptive Bitrate switching and Media Source Extensions (MSE).'
      },
      {
        name: 'FFmpeg/FFmpeg',
        url: 'https://github.com/FFmpeg/FFmpeg',
        tag: 'Transcoding Core',
        description: 'The foundational multimedia transcoding, GOP-splitting, and codec engine powering most video pipelines.'
      },
      {
        name: 'Netflix/vmaf',
        url: 'https://github.com/Netflix/vmaf',
        tag: 'Perceptual Quality',
        description: 'Netflix’s Video Multi-Method Assessment Fusion library used to optimize per-title bitrate ladders.'
      }
    ],

    drills: [
      {
        id: 'drill-video-1',
        difficulty: 'Junior → Senior',
        title: 'Drill 1: Design Resumable Chunked Upload Protocol',
        prompt:
          'A creator on a flaky mobile network uploads a 3 GB video. Design the exact API flow using S3 Multipart Upload / Pre-Signed URLs so the app can pause, resume after a crash, and verify data integrity without proxying bytes through your API.',
        hints: [
          'Use an `upload_sessions` table storing `(uploadId, s3MultipartId, chunkSize, completedParts[])`.',
          'Each chunk upload returns an ETag (MD5) that the client sends back on finalize.'
        ],
        solution:
          '1. `POST /uploads/init` → creates `upload_id`, calls S3 `CreateMultipartUpload`, returns `upload_id` + `chunk_size=10MB`.\n2. `GET /uploads/{id}/part-urls?parts=1..10` → returns short-lived S3 Pre-Signed PUT URLs.\n3. Client uploads chunks directly to S3 in parallel (3–5 concurrent), recording each `ETag`.\n4. On reconnect, client calls `GET /uploads/{id}/status` (or S3 `ListParts`) to skip already-uploaded parts.\n5. `POST /uploads/{id}/complete` with `[{partNumber, ETag}]` → API calls S3 `CompleteMultipartUpload` and publishes a `VideoUploaded` event to Kafka.'
      },
      {
        id: 'drill-video-2',
        difficulty: 'Senior',
        title: 'Drill 2: Diagnose a Sudden Spike in Rebuffer Ratio on One ISP',
        prompt:
          'Your QoE dashboard shows Rebuffer Ratio jumped from 0.4% to 6.5% exclusively for Comcast East Coast viewers at 8:00 PM EST, while Origin S3 and API servers look completely healthy. How do you diagnose and mitigate in under 2 minutes?',
        hints: [
          'Which layer sits between Origin S3 and Comcast East Coast viewers?',
          'How does a Multi-CDN Control Plane respond to ASN-level degradation?'
        ],
        solution:
          'This is a classic CDN peering congestion or edge-PoP degradation between your primary CDN and Comcast’s ASN during prime time. Automated mitigation: the Playback Control Plane’s QoE aggregator detects `rebuffer_ratio > 2%` for `(ASN=7922, region=us-east, cdn=CDN_A)`, automatically shifts traffic weight for that ASN to `CDN_B` for new sessions, and (if supported) issues mid-stream manifest fallback steering.'
      },
      {
        id: 'drill-video-3',
        difficulty: 'Staff',
        title: 'Drill 3: Live Stream Latency vs. CDN Cost Tradeoff',
        prompt:
          'You are launching live sports streaming for 5 million concurrent viewers. Product wants <3 seconds latency so fans do not get spoiled by Twitter notifications, but Finance rejects WebRTC as too expensive. What architecture do you propose?',
        hints: [
          'Standard 6-second HLS chunks force 18–24 seconds of latency.',
          'Think about CMAF + Low-Latency HLS (LL-HLS) over HTTP/2+3 CDNs.'
        ],
        solution:
          'Use CMAF + Low-Latency HLS (LL-HLS) / LL-DASH: encoders emit 200–500 ms partial chunks inside 2–4s segments using HTTP Chunked Transfer Encoding over HTTP/2+3. Standard CDNs cache and forward partial chunks immediately as they arrive (blocking playlist reloads), achieving 2.5–4s glass-to-glass latency for 5M concurrent viewers at ~1/10th the cost of WebRTC SFU fleets.'
      }
    ],

    ankiDeck: [
      {
        id: 'anki-video-1',
        level: 'Intern',
        tag: 'Must Remember · Streaming',
        front: 'How does Adaptive Bitrate Streaming (HLS / MPEG-DASH) adapt to fluctuating network speeds?',
        back: 'Videos are split into 2–6s GOP-aligned chunks across multiple bitrates (360p–4K). The player measures download throughput and buffer depth every few seconds and requests the next chunk at a higher or lower bitrate from the manifest.'
      },
      {
        id: 'anki-video-2',
        level: 'Junior',
        tag: 'Must Remember · Transcoding',
        front: 'How do platforms transcode a 2-hour 4K video in 2 minutes instead of 6 hours?',
        back: 'Split the raw file at keyframe (GOP) boundaries into short chunks and fan them out in parallel across hundreds of stateless encoder workers orchestrated as a DAG, then assemble the manifests.'
      },
      {
        id: 'anki-video-3',
        level: 'Senior',
        tag: 'Must Remember · Economics',
        front: 'How does YouTube avoid burning millions of dollars encoding AV1/4K for videos nobody watches?',
        back: 'Demand-driven lazy encoding: immediately publish cheap H.264 360p/720p on upload, and only trigger CPU-expensive AV1/4K transcodes if the video crosses a view-velocity threshold.'
      },
      {
        id: 'anki-video-4',
        level: 'Senior',
        tag: 'Must Remember · Security & Caching',
        front: 'Why does DRM NOT break CDN caching for Netflix or Disney+?',
        back: 'Video chunks are encrypted with a shared content key per title (not per user), so the encrypted bytes are 100% cacheable at CDN edges; access control happens via a separate lightweight DRM License Server and signed CDN cookies.'
      },
      {
        id: 'anki-video-5',
        level: 'Staff',
        tag: 'Must Remember · CDN',
        front: 'What is Netflix Open Connect and how does it handle prime-time traffic spikes?',
        back: 'Custom storage appliances (OCAs) placed physically inside ISP networks. They pre-fill popular titles overnight during off-peak hours so >95% of evening streaming traffic never leaves the user’s local ISP.'
      }
    ],

    quiz: [
      {
        id: 'q-video-1',
        level: 'Junior',
        question: 'Why should video uploads go directly from the client to Object Storage (S3/GCS) via Pre-Signed URLs instead of through your API servers?',
        options: [
          'API servers cannot parse JSON',
          'Avoids saturating API server network interfaces and paying double bandwidth/compute costs',
          'S3 does not support HTTP PUT',
          'Pre-Signed URLs automatically transcode the video to 4K'
        ],
        correctIndex: 1,
        explanation: 'Direct-to-object-storage chunked uploads keep stateless API servers lightweight (handling only metadata and auth) while S3 absorbs massive multi-gigabyte ingress.'
      },
      {
        id: 'q-video-2',
        level: 'Senior',
        question: 'What is the main benefit of Netflix’s Per-Title Encoding (VMAF convex-hull optimization)?',
        options: [
          'It eliminates the need for CDNs',
          'It tailors the bitrate ladder to each video’s visual complexity, cutting CDN egress 20%–35% at equal perceptual quality',
          'It lets browsers play unencrypted raw camera files',
          'It reduces database write IOPS'
        ],
        correctIndex: 1,
        explanation: 'Simple cartoons need far fewer bits per second than high-motion action scenes; custom bitrate ladders avoid wasting CDN bandwidth on visually simple content.'
      },
      {
        id: 'q-video-3',
        level: 'Senior',
        question: 'Why are transcoded HLS/DASH video segments ideal for CDN edge caching?',
        options: [
          'They are mutable and updated every second',
          'They are small, content-addressed, and immutable, allowing aggressive long-TTL caching with zero invalidation bugs',
          'They bypass TCP/IP',
          'They are stored in PostgreSQL'
        ],
        correctIndex: 1,
        explanation: 'Immutable segments can be cached with `max-age=31536000, immutable` across edge PoPs, achieving >95%–99% cache hit ratios.'
      },
      {
        id: 'q-video-4',
        level: 'Staff',
        question: 'Which metric best detects degraded viewer experience during a CDN peering outage when API HTTP 200 rates remain 99.99%?',
        options: [
          'Metadata DB CPU utilization',
          'Client-reported QoE metrics: Rebuffer Ratio, Video Startup Time (VST), and Video Start Failures (VSF) sliced by ASN and CDN',
          'Number of uploaded videos per minute',
          'S3 bucket object count'
        ],
        correctIndex: 1,
        explanation: 'Player heartbeats reporting Rebuffer Ratio, VST, and VSF by ASN/CDN immediately pinpoint localized ISP peering or edge-PoP degradation even when control-plane APIs are healthy.'
      }
    ],

    ste100: {
      definedTerms: [
        { term: 'Transcoding', definition: 'The process that converts a raw video file into multiple resolutions and bitrates.' },
        { term: 'Segment', definition: 'A short, immutable video file chunk that lasts 2 to 6 seconds.' },
        { term: 'Manifest', definition: 'An index file that lists available video qualities and segment URLs.' },
        { term: 'ABR (Adaptive Bitrate)', definition: 'A player method that switches video quality between segments as network speed changes.' },
        { term: 'CDN (Content Delivery Network)', definition: 'A distributed network of edge servers that cache media close to viewers.' },
        { term: 'DAG (Directed Acyclic Graph)', definition: 'A workflow that runs split, encode, and merge tasks in dependency order.' },
        { term: 'QoE (Quality of Experience)', definition: 'Client playback metrics such as startup time, rebuffer ratio, and start failures.' }
      ],
      pass1: {
        title: 'Core Function of Video Streaming',
        summary: 'A video platform separates upload processing from global playback. It encodes videos into small segments and serves them from edge caches.',
        sections: [
          {
            heading: 'Why You Split Upload and Playback',
            text: 'Raw uploaded files are too large for direct streaming. Viewers use different screens and network speeds. Pre-encoding videos lets every viewer start playback in under one second.'
          },
          {
            heading: 'Basic Upload and Playback Procedure',
            steps: [
              'The creator uploads a video in small resumable chunks to Object Storage.',
              'The transcoding service splits the video into short segments.',
              'Workers encode each segment into multiple resolutions such as 360p, 720p, and 1080p.',
              'The system writes a manifest file and stores all segments in Object Storage.',
              'The viewer app fetches the manifest file from the API or CDN.',
              'The player downloads video segments from the nearest CDN edge server.'
            ]
          },
          {
            heading: 'Core Limits',
            rules: [
              'Never stream raw uploaded video directly from application servers.',
              'Keep video segments immutable so CDNs cache them with long TTL values.',
              'Switch bitrates only at segment boundaries to avoid playback glitches.'
            ]
          }
        ]
      },
      pass2: {
        title: 'DAG Transcoding, ABR, and Delivery Controls',
        summary: 'Use parallel chunk transcoding to reduce publish time. Protect paid media with DRM and monitor multiple CDNs.',
        sections: [
          {
            heading: 'Parallel Transcoding Procedure',
            steps: [
              'Inspect the uploaded file header to verify codec and audio tracks.',
              'Split the video at keyframe boundaries into independent GOP chunks.',
              'Schedule parallel encode jobs for every resolution and codec in a DAG.',
              'Package encoded chunks into HLS or MPEG-DASH segments and manifests.',
              'Mark the video status as ready in the metadata database.'
            ]
          },
          {
            heading: 'Production Patterns and Tradeoffs',
            rules: [
              'Per-Title Encoding: Analyze scene complexity so simple videos use lower bitrates without visible quality loss.',
              'Lazy Transcoding (UGC): Encode popular formats first. Encode expensive 4K codecs only after a video gains views.',
              'Security and DRM: Issue short-lived signed URLs for CDN segments and encrypt premium streams with DRM keys.',
              'Multi-CDN Control Plane: Route viewers away from degraded CDNs using real-time client telemetry.'
            ]
          }
        ]
      },
      pass3: {
        title: 'Interview Design and Sizing Procedure',
        summary: 'Separate the control plane from the data plane. Calculate upload storage, egress bandwidth, and CDN hit ratio.',
        sections: [
          {
            heading: 'Whiteboard Checklist',
            steps: [
              'Clarify whether the system serves user-generated content, curated movies, or live streams.',
              'Estimate daily upload volume and peak concurrent viewer egress bandwidth.',
              'Draw the upload path: resumable chunks, Object Storage, and DAG transcoding workers.',
              'Draw the playback path: API metadata, manifest fetch, and CDN edge delivery.',
              'Explain how HLS or MPEG-DASH adapts bitrate during network drops.'
            ]
          },
          {
            heading: 'Clear Tradeoff Statements',
            rules: [
              'State segment length: "Use 4-second segments to balance fast startup against HTTP request overhead."',
              'State caching safety: "Use content-addressed immutable segment URLs so cache invalidation is never needed."',
              'State storage cost: "Store hot videos on CDN edge disks and cold videos in archival object storage."'
            ]
          }
        ]
      },
      pass4: {
        title: 'Custom Edge CDNs, Live Latency, and QoE SLOs',
        summary: 'At global scale, optimize ISP peering, manage live-stream latency, and measure viewer QoE directly.',
        sections: [
          {
            heading: 'ISP-Embedded Edge Caches',
            rules: [
              'Deploy custom edge appliances inside ISP networks for top-viewed titles (Netflix Open Connect model).',
              'Push popular catalog files to ISP edge nodes during off-peak night hours.',
              'Serve long-tail videos from regional origin shield caches to protect Object Storage.'
            ]
          },
          {
            heading: 'Live Streaming and QoE Monitoring',
            rules: [
              'Use Low-Latency HLS (LL-HLS) with partial segments when live delay must stay under 3 seconds.',
              'Track client heartbeats for Rebuffer Ratio, Video Startup Time, and Video Start Failures.',
              'Slice QoE alerts by ASN, region, and CDN provider to detect peering outages fast.'
            ]
          },
          {
            heading: 'When Not to Over-Engineer',
            rules: [
              'Do not build a custom CDN unless egress volume justifies hardware and ISP peering operations.',
              'Do not pre-encode every codec for low-view uploads. Encode on demand when view thresholds trigger.'
            ]
          }
        ]
      }
    }
  },

  'case-ride-sharing': {
    id: 'case-ride-sharing',
    category: '8. End-to-End Interview Case Studies',
    title: 'Design a Ride-Sharing App (Uber / Lyft)',
    subtitle:
      'Architect real-time spatial indexing and dispatch at 1M+ location pings/sec: H3 hexagonal grids vs QuadTree vs Geohash, ETA routing graphs, atomic driver-offer locking, surge pricing, and trip state machines.',
    readingTime: '28 min',
    sources: [
      'Uber Engineering Blog — H3 Hexagonal Hierarchical Spatial Index & DISCO Dispatch',
      'Alex Xu — System Design Interview Vol. 2 Ch. 1 (Proximity Service / Nearby Friends)',
      'DDIA Ch. 7 & 9 — Distributed Locks, State Machines & Linearizability'
    ],
    goals: [
      {
        label: 'Understand',
        text: 'How millions of moving drivers stream GPS pings every 3–5 seconds into an in-memory spatial index for sub-50ms nearby-driver queries.'
      },
      {
        label: 'Talk Tradeoffs',
        text: 'Compare Geohash, QuadTree, S2, and Uber H3 Hexagons on update cost, boundary-neighbor lookup, and surge-pricing uniformity.'
      },
      {
        label: 'Pass Interviews',
        text: 'Design the atomic ride-matching workflow so two riders never book the same driver, and explain the Trip State Machine + ETA service.'
      },
      {
        label: 'Apply in Production',
        text: 'Handle driver disconnects, GPS drift/map-matching, regional city sharding, surge pricing windows, and global batched dispatch (bipartite matching).'
      }
    ],

    levels: {
      layman: {
        headline: 'A Real-Time Air-Traffic Controller for Cars and Passengers',
        analogy:
          'Imagine a giant digital map of a city covered in honeycomb tiles. Every 4 seconds, every available driver taps their tile to say "I am here." When you request a ride, the dispatcher checks your tile and the 6 surrounding tiles, calculates who can reach you fastest through real traffic, and locks that driver exclusively for 15 seconds while asking if they accept.',
        sections: [
          {
            title: 'The 3 Hard Problems Behind One Tap',
            bullets: [
              '1. Tracking Moving Dots: Millions of cars move constantly. Searching a regular list of all drivers in the world for every rider would take forever — we need a fast spatial map index.',
              '2. Fair & Exclusive Matching: If two riders tap "Request" at the exact same millisecond near one driver, the system must never double-book that driver.',
              '3. Real Driving Time (Not Straight Lines): A driver 200 meters away across a river or highway median might take 12 minutes to reach you, while a driver 600 meters up your street takes 2 minutes.'
            ]
          },
          {
            title: 'Why the Map Uses Hexagons (Not Squares)',
            body: 'On a square grid, diagonal neighbors are 1.41x farther away than side neighbors, making radius searches and surge-pricing zones uneven. In a hexagonal honeycomb (Uber H3), every single one of a hexagon’s 6 neighbors is the exact same distance from the center.'
          }
        ],
        callout: {
          type: 'tip',
          title: 'One-Sentence Mental Model',
          text: 'Ride-sharing is a high-write in-memory geospatial index (location ingestion) paired with a strongly consistent matching state machine (dispatch) and a traffic-aware road-graph router (ETA).'
        }
      },

      intern: {
        headline: 'Location Ingestion, Spatial Indexes & The Trip Lifecycle',
        analogy:
          'Think of the Location Service as a live whiteboard that constantly gets erased and rewritten every 4 seconds (ephemeral RAM), while the Trip Service is a legal contract ledger (durable SQL database).',
        sections: [
          {
            title: 'Core Microservices in Uber / Lyft',
            bullets: [
              'Location Service: Receives GPS `(driver_id, lat, lng, heading, timestamp)` every 3–5 seconds over persistent WebSockets/gRPC and updates an in-memory spatial index (Redis Geo / H3 shard).',
              'Dispatch / Matching Service: Finds nearby available drivers, ranks them by ETA, sends ride offers, and atomically locks the driver once matched.',
              'ETA & Routing Service: Computes real road-network travel time using Contraction Hierarchies / OSRM over a road graph weighted by live traffic speeds.',
              'Trip Service: Durable state machine (`REQUESTED → MATCHING → ACCEPTED → ARRIVING → IN_PROGRESS → COMPLETED → PAID`) backed by a relational DB.'
            ]
          },
          {
            title: 'Geohash vs. QuadTree vs. H3 (Basics)',
            bullets: [
              'Geohash: Encodes `(lat, lng)` into a base32 string (e.g., `9q8yy`). Easy to store in Redis (`GEOADD`/`GEOSEARCH`), but suffers from edge-case boundary jumps (must query 8 neighboring cells).',
              'QuadTree: Recursively splits dense areas (Manhattan) into smaller squares while keeping rural areas large. Great for static POIs (Yelp), slower for high-frequency moving cars because tree rebalancing/locks hurt write throughput.',
              'H3 (Hexagonal Grid): Fixed hierarchical hexagons with uniform neighbor distances — ideal for both fast O(1) driver updates and city-wide supply/demand heatmaps.'
            ]
          }
        ],
        code: `// High-Frequency Driver Location Update & Nearby Search (Redis Geo / Intern Level)
async function updateDriverLocation(driverId, cityId, lat, lng) {
  const geoKey = \`drivers:available:\${cityId}\`;
  // O(log N) update in Redis Sorted Set (52-bit Geohash score)
  await redis.geoAdd(geoKey, { longitude: lng, latitude: lat, member: driverId });
  // Track heartbeat TTL so crashed/offline drivers auto-expire
  await redis.set(\`driver:hb:\${driverId}\`, Date.now(), { EX: 15 });
}

async function findNearbyDrivers(cityId, riderLat, riderLng, radiusKm = 3) {
  const geoKey = \`drivers:available:\${cityId}\`;
  return redis.geoSearch(geoKey, { longitude: riderLng, latitude: riderLat }, {
    radius: radiusKm, unit: 'km'
  }, { SORT: 'ASC', COUNT: 20 });
}`,
        callout: {
          type: 'ddia',
          title: 'Why Not Store Live GPS Pings in PostgreSQL?',
          text: '1 million active drivers pinging every 4 seconds = 250,000 writes/sec of ephemeral data that becomes obsolete 4 seconds later. Keep live locations in RAM (Redis/H3 shards) and only flush sampled trip breadcrumbs asynchronously to Cassandra/S3 for receipts and analytics.'
        }
      },

      junior: {
        headline: 'Atomic Driver Locking, Offer Timeouts & City-Based Sharding',
        analogy:
          'Matching a rider and driver is like musical chairs: if you send the same driver to two riders at once, one rider gets stranded. You must reserve the driver atomically during the 15-second "Accept?" countdown.',
        sections: [
          {
            title: 'Preventing Double-Booking During Dispatch',
            bullets: [
              'Optimistic / Atomic Lock: Before pushing a ride offer to Driver #1, Dispatch executes an atomic Redis `SET driver:lock:{id} {trip_id} NX EX 20` (or CAS in the driver state shard).',
              'If the lock fails, Driver #1 is already evaluating another offer — immediately move to Driver #2.',
              'If Driver #1 declines or the 15-second timer expires, release the lock, mark Driver #1 as tried for this trip, and cascade to the next candidate.',
              'On Accept: Verify the lock still belongs to `{trip_id}`, atomically transition `Trip` to `ACCEPTED` and `Driver` to `ON_TRIP` (removing them from the available spatial index).'
            ]
          },
          {
            title: 'Why City / Region Sharding Is Natural Here',
            bullets: [
              'A rider in Tokyo will never be matched with a driver in San Francisco.',
              'Partitioning Location, Dispatch, and Surge services by `city_id` (or H3 resolution-4 metro cell) eliminates cross-region coordination and isolates blast radius — an outage in London does not affect New York.'
            ]
          }
        ],
        callout: {
          type: 'warn',
          title: 'Classic Interview Mistake: Matching Strictly by Straight-Line Distance',
          text: 'Geohash/H3 returns the 20 closest drivers by Euclidean/Haversine distance in ~2 ms. Always pass those top 10–20 candidates into the Routing/ETA Service to rank by real road-network driving ETA before dispatching!'
        }
      },

      senior: {
        headline: 'Batched Global Matching, Surge Pricing, Map-Matching & Failure Recovery',
        analogy:
          'Greedy matching ("give Rider A the closest car right now") is locally optimal but globally wasteful. Waiting just 2 seconds to match 50 riders and 50 drivers simultaneously cuts average pickup times across the whole city.',
        sections: [
          {
            title: 'Greedy Matching vs. Batched Bipartite Matching (Uber Marketplace)',
            body: 'Suppose Rider A is 1 min from Car 1 and 2 min from Car 2, while Rider B is 1.5 min from Car 1 and 10 min from Car 2. Greedy matching gives Car 1 to A and forces B to wait 10 minutes (total wait = 11 min). By buffering ride requests for a 2–5 second window per city zone and solving a Minimum-Weight Bipartite Matching (Hungarian algorithm) over the ETA matrix, A gets Car 2 (2 min) and B gets Car 1 (1.5 min) — total wait drops from 11 min to 3.5 min!'
          },
          {
            title: 'Real-Time Surge Pricing with H3 Hexagons',
            bullets: [
              'Every 1–2 minutes, a Flink/Kafka Streams job aggregates two sliding-window counters per H3 Resolution-7/8 hexagon: `available_drivers` and `ride_requests` (including app opens checking fares).',
              'Because hexagons have uniform 6-neighbor adjacency, surge multipliers are spatially smoothed across neighboring cells (`k-ring(1)`) so crossing a street does not jump the price from 1.0x to 3.0x.',
              'Cache the resulting `h3_cell -> surge_multiplier` map in Redis with a 2-minute TTL and lock the quoted upfront fare (`fare_quote_id`) in DB for 3 minutes when the rider views the price.'
            ]
          },
          {
            title: 'GPS Noise, Map-Matching & Driver Disconnects',
            bullets: [
              'Urban canyons (tall skyscrapers) bounce GPS signals by 50–100 meters. Use a Hidden Markov Model (HMM) + Kalman Filter to snap raw GPS coordinates onto the most probable road segment and direction of travel.',
              'If a driver goes through a tunnel and misses heartbeats for >15s while `AVAILABLE`, remove them from the dispatch pool automatically. If they are `IN_PROGRESS`, never cancel the trip — buffer offline breadcrumbs on the driver’s phone and reconcile on reconnect.'
            ]
          }
        ],
        code: `// Atomic Driver Offer Reservation & Acceptance (Senior Level Lua / Redis)
-- Reserve driver atomically for 18 seconds
-- KEYS[1] = "driver:status:" .. driverId
-- ARGV[1] = tripId, ARGV[2] = ttlSeconds
local status = redis.call("GET", KEYS[1])
if status == "AVAILABLE" then
  redis.call("SET", KEYS[1], "OFFERED:" .. ARGV[1], "EX", tonumber(ARGV[2]))
  return 1
end
return 0

-- On Driver Accept (fencing check prevents stale acceptance after timeout):
-- local curr = redis.call("GET", KEYS[1])
-- if curr == "OFFERED:" .. ARGV[1] then
--   redis.call("SET", KEYS[1], "ON_TRIP:" .. ARGV[1])
--   return 1
-- end`,
        callout: {
          type: 'ddia',
          title: 'DDIA Insight: Fencing Tokens in Dispatch Timeouts',
          text: 'If a driver’s phone has a 20-second network stall and sends `ACCEPT` after the offer already timed out and was reassigned to Driver #2, checking `curr == "OFFERED:" + tripId` (and matching `trip_version` in Postgres) prevents two drivers from both believing they own the same trip.'
        }
      },

      staff: {
        headline: 'Active-Active Regional Failover, Ringpop/Stateful Shards & Live Traffic Feedback Loops',
        analogy:
          'At Uber scale, your fleet of 5 million cars IS your live traffic sensor network, and a datacenter failure in US-East cannot strand 100,000 active riders mid-trip.',
        sections: [
          {
            title: 'Stateful Geosharded Dispatch vs. Stateless + Redis',
            bullets: [
              'Early Uber used Ringpop (consistent-hashing gossip ring) to route city-zone state directly to in-memory stateful dispatch actors, avoiding network hops to an external Redis cluster during bipartite matching.',
              'Tradeoff: Stateful actors deliver sub-10ms matching and rich in-memory H3 structures, but require careful rebalancing and split-brain prevention on node crashes. Modern architectures often combine stateless dispatchers with partitioned in-memory stores (Redis/Scylla) + Kafka event logs for clean failover.'
            ]
          },
          {
            title: 'Active-Active Multi-Region Failover (Uber DC Failover)',
            bullets: [
              'Every city is assigned a Primary DC and a Backup DC. Trip state transitions are replicated asynchronously (or via multi-region CockroachDB/Spanner for control metadata).',
              'Because live GPS locations are ephemeral and drivers ping every 4 seconds, you do NOT need to replicate 250k writes/sec of raw GPS across continents! On Primary DC failure, DNS/Edge routes driver WebSockets to the Backup DC, and the entire city’s live spatial index rebuilds itself from fresh driver pings within 5–10 seconds!'
            ]
          },
          {
            title: 'Closed-Loop Live Traffic & ETA ML Correction',
            bullets: [
              'Map-matched driver telemetry feeds a real-time Kafka → Flink pipeline that updates average speed on every road segment every 30 seconds.',
              'Base shortest-path routing (Contraction Hierarchies) gives a fast graph ETA; a lightweight ML residual model (DeepETA) corrects systematic errors (left-turn penalties, airport pickup congestion, weather) in < 5 ms.'
            ]
          }
        ],
        callout: {
          type: 'tip',
          title: 'Staff Signal: Self-Healing Ephemeral State on DC Failover',
          text: 'Interviewers love hearing this insight: you do NOT replicate 250k/sec ephemeral driver GPS pings cross-region. Since drivers beacon every 4 seconds, failing over a city to a warm Backup DC automatically repopulates the entire spatial index in < 10 seconds — you only need durable cross-region replication for the much lower-QPS Trip State Machine.'
        }
      }
    },

    designPattern: {
      patternName: 'Geosharded In-Memory Spatial Index + Atomic Dispatch State Machine',
      category: 'Real-Time Geospatial Ingestion & Low-Latency Marketplace Matching Pattern',
      context:
        'A two-sided real-time mobility marketplace must ingest hundreds of thousands of moving GPS coordinates per second, compute accurate road-network ETAs, and match riders to drivers with zero double-booking.',
      problem:
        'How do you support extreme write throughput for moving entities alongside sub-50ms spatial radius queries and strongly consistent 1-to-1 driver assignment?',
      forces: [
        'Write Throughput vs. Spatial Index Structure: Trees (QuadTree/R-Tree) suffer lock contention under 250k writes/sec; fixed grids (H3/Geohash) update in O(1).',
        'Local Speed vs. Global Efficiency: Instant greedy matching feels fast but produces worse city-wide ETAs than 2-second batched bipartite matching.',
        'Ephemeral vs. Durable State: GPS pings expire in 4 seconds; Trip state and billing must never be lost.',
        'Straight-Line vs. Road Distance: Spatial indexes only approximate proximity; road graphs give true driving ETA.'
      ],
      solution:
        'Shard the system by city/metro region. Ingest driver GPS pings over persistent WebSockets into an in-memory H3/Geohash spatial index (ephemeral, self-healing), run a two-stage Dispatch pipeline (fast spatial filter → road-graph ETA ranking → batched bipartite matching), and guard driver assignment with atomic TTL locks and a durable fenced Trip State Machine.',
      consequences: {
        benefits: [
          'Sub-50ms nearby driver lookup even at 1M+ concurrent drivers.',
          'City-level sharding gives natural fault isolation and horizontal scalability.',
          'Zero double-booking via atomic driver-status transitions and fencing tokens.'
        ],
        liabilities: [
          'Two-stage matching (spatial + road-graph ETA) requires maintaining an up-to-date traffic-weighted road graph.',
          'Boundary edge cases between adjacent cities/metro shards require cross-shard border queries.',
          'Handling flaky mobile networks demands careful idempotency and offline breadcrumb reconciliation.'
        ]
      },
      antiPatterns: [
        {
          name: 'Writing Every GPS Ping to a Primary SQL Database',
          desc: '250k+ ephemeral writes/sec will saturate WAL/disk IOPS and bloat indexes with data that is stale 4 seconds later.'
        },
        {
          name: 'Using QuadTree for Rapidly Moving Vehicles',
          desc: 'Constant node splits/merges and tree locking make QuadTrees great for static places (restaurants) but poor for millions of moving cars.'
        },
        {
          name: 'Matching Without Atomic Driver Locks',
          desc: 'Broadcasting or assigning drivers based on a stale read without atomic `COMPARE_AND_SET` causes simultaneous double-booking.'
        }
      ],
      realWorldExamples: [
        'Uber: H3 hexagonal spatial index, DISCO / Marketplace batched bipartite matching, DeepETA ML residual routing, and Schemaless/Docstore trip storage.',
        'Lyft: Envoy-fronted regional dispatch services with real-time supply/demand heatmaps and road-network ETA engines.',
        'DoorDash / Grab: Same H3 spatial + batched multi-stop dispatch architecture extended for food/parcel batching.'
      ]
    },

    simulatorPatterns: [
      {
        id: 'h3-greedy-dispatch',
        name: 'H3 Spatial Index + Atomic Greedy Dispatch',
        bestFor: 'Low-latency instant matching in medium-density cities',
        nodes: {
          app: 'Location & Dispatch Tier',
          cache: 'In-Memory H3 + Driver Locks',
          db: 'Trip State SQL DB'
        },
        steps: [
          'Drivers stream GPS every 4s via WebSocket; Location Service maps `(lat, lng)` to H3 cell in O(1) and updates RAM.',
          'Rider requests ride; Dispatch queries rider’s H3 cell + `k-ring(1)` (7 hexagons) to fetch top 20 available drivers.',
          'ETA Service scores the 20 candidates on the live road graph; Dispatch atomically locks #1 (`AVAILABLE → OFFERED`) for 15s.',
          'Driver accepts → fencing check passes → Trip persisted as `ACCEPTED` in SQL and driver removed from available index.'
        ],
        tradeoff: 'Simple, sub-second offer latency. Downside: Globally suboptimal ETAs during high-density rush hour.'
      },
      {
        id: 'batched-bipartite',
        name: '2-Second Batched Bipartite Matching',
        bestFor: 'High-density metros (NYC, London) optimizing global pickup ETAs',
        nodes: {
          app: 'Marketplace Batch Matcher',
          cache: 'H3 Supply/Demand Buffers',
          db: 'ETA Graph + Trip DB'
        },
        steps: [
          'Incoming ride requests in a metro zone are buffered for a 2-second batch window.',
          'Matcher builds an `M riders × N drivers` ETA cost matrix using the traffic-weighted Routing Service.',
          'Hungarian / Min-Cost Max-Flow solver finds the globally optimal 1-to-1 pairing minimizing total city wait time.',
          'Winning pairs execute atomic driver-offer locks and push offers simultaneously.'
        ],
        tradeoff: 'Reduces average pickup ETA by 15%–25% in dense cities. Downside: Adds 2s intentional matching latency and solver CPU.'
      },
      {
        id: 'surge-stream',
        name: 'H3 Sliding-Window Surge Pipeline',
        bestFor: 'Dynamic supply/demand balancing without cliff edges',
        nodes: {
          app: 'Flink Stream Aggregator',
          cache: 'Redis H3 Multiplier Map',
          db: 'Kafka Telemetry + Fare Quotes'
        },
        steps: [
          'Driver heartbeats and rider fare-check events stream into Kafka keyed by `h3_res7_cell`.',
          'Flink computes 2-minute tumbling/sliding supply vs. demand ratios per hexagon.',
          'Spatial smoother averages each hexagon with its 6 uniform H3 neighbors to eliminate sharp price cliffs.',
          'Surge multipliers write to Redis (`TTL=120s`); rider fare quotes lock a `fare_quote_id` in DB for 3 minutes.'
        ],
        tradeoff: 'Smooth, responsive marketplace equilibrium. Downside: Requires careful anti-gaming and quote-locking UX.'
      }
    ],

    tradeoffMatrix: [
      {
        strategy: 'Geohash (Redis GEO)',
        readLatency: 'Fast (~1–2 ms)',
        writeLatency: 'Fast O(log N)',
        consistency: 'Boundary edge jumps (check 8 neighbors)',
        durability: 'Ephemeral RAM',
        bestUseCase: 'Fast MVP / standard proximity search with Redis'
      },
      {
        strategy: 'QuadTree',
        readLatency: 'Fast (adaptive density)',
        writeLatency: 'Slow under high churn (tree locks)',
        consistency: 'Exact tree hierarchy',
        durability: 'In-memory + snapshot',
        bestUseCase: 'Static POIs (Yelp restaurants, Google Maps places)'
      },
      {
        strategy: 'Uber H3 Hexagons',
        readLatency: 'Fastest O(1) cell + uniform k-ring',
        writeLatency: 'Fastest O(1) hash map update',
        consistency: 'Uniform 6-neighbor distance',
        durability: 'Ephemeral RAM (self-healing)',
        bestUseCase: 'Moving fleets, ride-sharing dispatch & surge heatmaps'
      }
    ],

    capacityMath: {
      scenario: 'Interview Sizing: Global Ride-Sharing Platform (1M Active Drivers, 20M Trips/Day)',
      steps: [
        '1. Location Write QPS: 1,000,000 active drivers pinging every 4 seconds = 250,000 writes/sec (~500k peak).',
        '2. Location Memory Footprint: 1M drivers × ~128 bytes (`driver_id`, `lat`, `lng`, `h3_cell`, `status`, `ts`) ≈ 128 MB! Fits easily in RAM across city-sharded Redis/H3 nodes.',
        '3. Trip Creation QPS: 20M trips/day / 86,400 s ≈ 230 trips/sec average (~1,000–1,500 trips/sec global peak) — tiny compared to location writes, easily handled by sharded PostgreSQL.',
        '4. Location Network Ingress: 250k pings/sec × 100 bytes/payload ≈ 25 MB/sec (200 Mbps) globally — very manageable over persistent WebSockets/gRPC.',
        '5. Trip Breadcrumb Storage (Analytics/Receipts): 20M trips × 15 min avg × 1 sampled point/10s = 1.8B points/day × 40 bytes ≈ 72 GB/day (~26 TB/year) in Cassandra/S3.'
      ]
    },

    interviewPlaybook: {
      scripts: [
        {
          level: 'Junior Bar',
          prompt: 'How do you find nearby drivers and assign one to a rider?',
          answer:
            '"Drivers send GPS pings every 4 seconds over WebSockets to a Location Service backed by Redis Geo (or H3 cells), sharded by city. When a rider requests a ride, Dispatch queries drivers within 3 km, ranks them by road-network ETA, and uses an atomic Redis lock (`SET NX EX`) so only one rider can offer a trip to a given driver at a time."'
        },
        {
          level: 'Senior Bar',
          prompt: 'Why choose H3 hexagons over QuadTrees, and how do you optimize city-wide pickup times during rush hour?',
          answer:
            '"QuadTrees are great for static businesses like Yelp, but 250k/sec moving driver updates cause heavy tree-rebalancing lock contention. H3 gives O(1) cell updates and uniform 6-neighbor distances, which also makes surge-pricing smoothing clean. During rush hour, I replace greedy matching with 2-second batched bipartite matching (Hungarian algorithm) over the road-ETA matrix to cut global wait times by ~20%."'
        },
        {
          level: 'Staff Bar',
          prompt: 'Our US-East datacenter just went dark with 80,000 active rides in NYC. How does your architecture survive without replicating 250k GPS writes/sec cross-region?',
          answer:
            '"I strictly separate ephemeral spatial state from durable trip state. Trip State Machine transitions (~1k QPS) replicate across regions durably. Live driver GPS (250k QPS) is NOT replicated cross-region at all — on DC failover, edge routing reconnects driver WebSockets to the Backup DC, and fresh 4-second GPS beacons completely rebuild NYC’s in-memory H3 index in under 10 seconds while in-progress trips continue uninterrupted from replicated trip state."'
        }
      ],
      traps: [
        {
          question: 'Trap 1: "Why not use PostgreSQL PostGIS for live driver locations?"',
          answer:
            'PostGIS is awesome for static geofences (airport boundaries, city polygons), but 250k updates/sec of ephemeral driver coordinates will crush PostgreSQL MVCC/VACUUM and WAL IOPS. Use in-memory H3/Redis for live locations and PostGIS only for static geometry.'
        },
        {
          question: 'Trap 2: "What if a driver accepts a ride offer 1 second AFTER it timed out on the server?"',
          answer:
            'Use fencing tokens: the offer carries a unique `(trip_id, offer_id)`. On accept, the server atomically verifies the driver is still `OFFERED:{trip_id}` and the trip is still `MATCHING` before committing `ACCEPTED`; otherwise it returns `409 Offer Expired` cleanly.'
        },
        {
          question: 'Trap 3: "How do you avoid sending a driver who is 100m away on the opposite side of a highway?"',
          answer:
            'Never dispatch solely on Haversine distance. Use the spatial index as a fast candidate filter (top 20 drivers), then pass driver `(lat, lng, heading)` into the road-graph Routing Service (Contraction Hierarchies) which accounts for one-way streets, medians, and live traffic.'
        }
      ]
    },

    githubRepos: [
      {
        name: 'uber/h3',
        url: 'https://github.com/uber/h3',
        tag: 'Spatial Index',
        description: 'Uber’s open-source Hexagonal Hierarchical Spatial Index used for global geospatial indexing and surge pricing.'
      },
      {
        name: 'Project-OSRM/osrm-backend',
        url: 'https://github.com/Project-OSRM/osrm-backend',
        tag: 'Road Routing',
        description: 'High-performance C++ routing engine implementing Contraction Hierarchies for millisecond road-network ETA calculations.'
      },
      {
        name: 'uber-node/ringpop-node',
        url: 'https://github.com/uber-node/ringpop-node',
        tag: 'Stateful Sharding',
        description: 'Uber’s consistent-hashing gossip ring for cooperative sharding of real-time dispatch state.'
      }
    ],

    drills: [
      {
        id: 'drill-uber-1',
        difficulty: 'Junior → Senior',
        title: 'Drill 1: Prevent Double-Booking Under Concurrent Ride Requests',
        prompt:
          'Two riders stand at the same airport terminal and tap "Request Ride" at the exact same millisecond. There is only 1 available driver nearby. Walk through the exact atomic sequence so both riders never get assigned the same driver.',
        hints: [
          'Use an atomic state transition on the driver record (`AVAILABLE → OFFERED:{trip_id}`).',
          'Remember to set a TTL on the `OFFERED` state so a crashed dispatch worker does not strand the driver forever.'
        ],
        solution:
          'Both Dispatch workers read Driver D as available. Worker A executes Redis Lua/CAS `if status == "AVAILABLE" then SET status "OFFERED:tripA" EX 20` and succeeds. Worker B runs the exact same atomic script 1 ms later, sees `OFFERED:tripA`, fails cleanly, and moves to the next candidate (or waits). Even if Driver D’s phone drops offline, the 20s TTL expires and returns Driver D to `AVAILABLE`.'
      },
      {
        id: 'drill-uber-2',
        difficulty: 'Senior',
        title: 'Drill 2: Design an Airport Queue (FIFO vs. Proximity)',
        prompt:
          'At JFK Airport, 300 drivers wait in a designated holding lot 2 km from the terminals. Proximity matching breaks because all 300 drivers have the exact same ETA and drivers who circle the terminal illegally get matched first. Redesign airport dispatch.',
        hints: [
          'Combine a static PostGIS/H3 geofence polygon for the holding lot with a Redis FIFO queue.',
          'What happens if a driver leaves the geofence or rejects 2 offers?'
        ],
        solution:
          '1. Define a static Airport Geofence (holding lot polygon). When an available driver enters the polygon, push `driver_id` onto a per-airport Redis FIFO Queue (`RPUSH airport:JFK:queue`) and exclude terminal-circling drivers from airport pickups.\n2. When a rider requests from inside the JFK Terminal geofence, Dispatch pops the head of `airport:JFK:queue` (`LPOP`) instead of running standard H3 radius search.\n3. Periodic geofence checks evict drivers who leave the lot or drop offline.'
      },
      {
        id: 'drill-uber-3',
        difficulty: 'Staff',
        title: 'Drill 3: Handle Ghost Drivers & Flaky Tunnel Networks',
        prompt:
          'Drivers driving through downtown tunnels lose cellular signal for 25 seconds. Riders complain that cars freeze on the map or trips get cancelled mid-ride. How do you distinguish an offline idle driver from an in-trip driver in a tunnel?',
        hints: [
          'Idle `AVAILABLE` drivers and `IN_PROGRESS` drivers need completely different timeout policies.',
          'Think about client-side dead reckoning + local SQLite breadcrumb buffering.'
        ],
        solution:
          '1. `AVAILABLE` drivers: Strict 15-second heartbeat TTL in the spatial index — if missed, immediately hide them from dispatch so riders are never matched to unreachable cars.\n2. `IN_PROGRESS` drivers: NEVER auto-cancel on heartbeat loss. The driver app buffers timestamped GPS breadcrumbs locally and flushes them in a batch when signal returns for accurate fare/route reconciliation; the rider app interpolates smooth motion along the planned route until fresh pings resume.'
      }
    ],

    ankiDeck: [
      {
        id: 'anki-uber-1',
        level: 'Intern',
        tag: 'Must Remember · Spatial Index',
        front: 'Why did Uber build H3 (hexagons) instead of using squares (Geohash/QuadTree) for dispatch and surge?',
        back: 'Every hexagon has 6 neighbors at the exact same center-to-center distance (no diagonal distortion), making radius searches (`k-ring`) and spatial surge-pricing smoothing uniform while keeping O(1) location updates.'
      },
      {
        id: 'anki-uber-2',
        level: 'Junior',
        tag: 'Must Remember · Concurrency',
        front: 'How do you prevent two riders from being matched to the exact same driver simultaneously?',
        back: 'Execute an atomic state transition / TTL lock on the driver (`AVAILABLE → OFFERED:{trip_id}` via Redis Lua or CAS) before sending the offer, and verify the fencing token `(trip_id, offer_id)` on driver acceptance.'
      },
      {
        id: 'anki-uber-3',
        level: 'Senior',
        tag: 'Must Remember · Matching',
        front: 'Why does batched bipartite matching beat instant greedy matching in dense cities?',
        back: 'Buffering requests for 2–5 seconds and solving Minimum-Weight Bipartite Matching (Hungarian algorithm) over the road-ETA matrix avoids locally greedy choices that strand nearby riders, cutting average city wait times by ~15%–25%.'
      },
      {
        id: 'anki-uber-4',
        level: 'Senior',
        tag: 'Must Remember · Storage',
        front: 'Why do live driver GPS pings belong in RAM while Trip State belongs in a relational DB?',
        back: 'Live GPS is 250k writes/sec of ephemeral data obsolete in 4 seconds (only ~128 MB for 1M drivers in RAM). Trip State is ~1k QPS of financial/contractual state requiring ACID durability.'
      },
      {
        id: 'anki-uber-5',
        level: 'Staff',
        tag: 'Must Remember · Disaster Recovery',
        front: 'Why do you NOT need to replicate 250k/sec live GPS pings across regions for DC failover?',
        back: 'Because live driver locations are self-healing ephemeral state: on Primary DC failure, redirecting driver WebSockets to the Backup DC repopulates the entire city’s H3 spatial index from fresh 4-second pings in < 10 seconds.'
      }
    ],

    quiz: [
      {
        id: 'q-uber-1',
        level: 'Junior',
        question: 'Why is a QuadTree generally a poorer fit than H3 or Geohash for tracking 1 million moving drivers updating every 4 seconds?',
        options: [
          'QuadTrees cannot store latitude and longitude',
          'Constant vehicle movement causes frequent tree node splits/merges and lock contention under high write throughput',
          'QuadTrees only work in 1D space',
          'QuadTrees require SQL joins'
        ],
        correctIndex: 1,
        explanation: 'QuadTrees excel for static points of interest (restaurants), whereas fixed-grid spatial hashes (H3/Geohash) update in O(1) without structural tree rebalancing.'
      },
      {
        id: 'q-uber-2',
        level: 'Senior',
        question: 'Why must Dispatch run a Routing/ETA step after querying the H3 spatial index?',
        options: [
          'H3 only returns drivers in other countries',
          'Spatial indexes measure straight-line proximity, ignoring one-way streets, rivers, highway medians, and live traffic',
          'H3 cannot return more than 1 driver',
          'Routing computes the rider’s credit card balance'
        ],
        correctIndex: 1,
        explanation: 'A car 150m away across a divided highway may have a 10-minute driving ETA. Use H3 for fast candidate filtering (top 20) and Contraction Hierarchies + live traffic for true driving ETA.'
      },
      {
        id: 'q-uber-3',
        level: 'Senior',
        question: 'What is the purpose of setting a 20-second TTL when transitioning a driver to `OFFERED:{trip_id}`?',
        options: [
          'To delete the driver’s account after 20 seconds',
          'To ensure the driver automatically returns to `AVAILABLE` if the driver app or dispatch worker crashes before responding',
          'To increase surge pricing',
          'To flush GPS logs to S3'
        ],
        correctIndex: 1,
        explanation: 'TTL-bounded locks guarantee liveness: even if a worker or mobile client crashes mid-offer, the lock auto-expires so the driver is never permanently stuck in `OFFERED`.'
      },
      {
        id: 'q-uber-4',
        level: 'Staff',
        question: 'How should the platform handle a driver who loses cellular signal for 30 seconds inside a tunnel while `IN_PROGRESS` on a trip?',
        options: [
          'Immediately cancel the trip and refund the rider',
          'Keep the trip active, buffer GPS breadcrumbs locally on the driver’s device, and reconcile on reconnect',
          'Reassign the rider to a second driver mid-ride',
          'Restart the city’s Redis cluster'
        ],
        correctIndex: 1,
        explanation: 'Strict short-TTL eviction applies only to `AVAILABLE` drivers. Active trips must tolerate temporary tunnel dropouts via client-side breadcrumb buffering and post-reconnect reconciliation.'
      }
    ],

    ste100: {
      definedTerms: [
        { term: 'Spatial Index', definition: 'An in-memory structure that maps coordinates to grid cells for fast nearby search.' },
        { term: 'H3 Grid', definition: 'A global hierarchy of hexagonal cells where every neighbor sits at an equal center distance.' },
        { term: 'Dispatch Service', definition: 'The component that matches a rider request to the best available driver.' },
        { term: 'ETA (Estimated Time of Arrival)', definition: 'The predicted driving time from a driver to a pickup point using road graphs.' },
        { term: 'Driver Lock', definition: 'A short-TTL atomic state that reserves one driver for one trip offer.' },
        { term: 'Trip State Machine', definition: 'The ordered set of states a trip follows from requested to completed.' },
        { term: 'Surge Multiplier', definition: 'A dynamic price factor computed per map cell from local supply and demand.' }
      ],
      pass1: {
        title: 'Core Function of a Ride-Sharing Platform',
        summary: 'A ride-sharing system tracks live driver locations in memory. It finds nearby drivers and assigns one driver to each rider.',
        sections: [
          {
            heading: 'Why You Need an In-Memory Spatial Index',
            text: 'Millions of drivers send GPS updates every few seconds. Disk databases cannot handle this write rate. An in-memory spatial index updates fast and answers nearby queries in milliseconds.'
          },
          {
            heading: 'Basic Ride Match Procedure',
            steps: [
              'Each online driver sends a GPS ping every 3 to 5 seconds.',
              'The Location Service updates the driver position in the in-memory spatial index.',
              'A rider submits a pickup location and destination.',
              'The Dispatch Service queries nearby grid cells for available drivers.',
              'The Routing Service computes road-network ETA for the top candidates.',
              'The Dispatch Service locks one driver and sends a ride offer.',
              'When the driver accepts, the Trip Service starts the active trip.'
            ]
          },
          {
            heading: 'Core Limits',
            rules: [
              'Use hexagonal H3 cells instead of square grids to avoid uneven diagonal neighbor distances.',
              'Do not rank drivers by straight-line distance alone. Use road-network ETA.',
              'Shard location and dispatch traffic by city or region because rides stay local.'
            ]
          }
        ]
      },
      pass2: {
        title: 'Atomic Dispatch, Batched Matching, and GPS Noise',
        summary: 'Prevent double-booking with TTL locks. Improve market efficiency with batched matching and clean noisy GPS signals.',
        sections: [
          {
            heading: 'Atomic Driver Offer Procedure',
            steps: [
              'Attempt an atomic state change from AVAILABLE to OFFERED with a 20-second TTL.',
              'If the atomic update fails, skip that driver and try the next candidate.',
              'Send the trip offer to the locked driver over a persistent connection.',
              'If the driver accepts, transition the driver to ON_TRIP and persist the trip.',
              'If the driver declines or the TTL expires, return the driver to AVAILABLE.'
            ]
          },
          {
            heading: 'Production Patterns and Edge Cases',
            rules: [
              'Batched Bipartite Matching: Collect riders and drivers for 2 to 5 seconds to minimize total pickup ETA.',
              'Real-Time Surge Pricing: Count active requests and available drivers per H3 cell in a sliding window.',
              'Map Matching: Snap noisy raw GPS coordinates to valid road segments using Hidden Markov Models.',
              'Tunnel Dropouts: Evict stale AVAILABLE drivers fast, but keep active trips alive and buffer GPS breadcrumbs on the device.'
            ]
          }
        ]
      },
      pass3: {
        title: 'Interview Design and Sizing Procedure',
        summary: 'Calculate location ping rate first. Then design the spatial index, atomic dispatch lock, and trip state machine.',
        sections: [
          {
            heading: 'Whiteboard Checklist',
            steps: [
              'Calculate location writes per second from active drivers divided by ping interval.',
              'Choose H3, QuadTree, or Geohash and explain why H3 simplifies neighbor queries.',
              'Draw the Location Service, Dispatch Service, ETA Service, and Trip Database.',
              'Show how an atomic Redis or database lock prevents two riders from booking one driver.',
              'Walk through the trip state machine and failure recovery when an offer times out.'
            ]
          },
          {
            heading: 'Clear Tradeoff Statements',
            rules: [
              'State storage durability: "Keep ephemeral driver pings in RAM and write durable trip state to a relational database."',
              'State matching latency: "Wait 3 seconds to batch matches because lower average ETA beats instant greedy assignment."',
              'State sharding key: "Partition dispatch by city ID so cross-region network calls are not needed."'
            ]
          }
        ]
      },
      pass4: {
        title: 'Stateful Geoshards, Failover, and Live ETA Loops',
        summary: 'At global scale, protect city availability during datacenter outages and feed live trip data back into ETA models.',
        sections: [
          {
            heading: 'Active-Active City Failover',
            rules: [
              'Run stateful geosharded dispatch clusters or stateless dispatch workers backed by regional Redis clusters.',
              'Store authoritative trip state in the mobile client and replicate trip logs across two datacenters.',
              'During a datacenter failover, reconstruct in-flight dispatch state from client heartbeats and replicated trip logs.'
            ]
          },
          {
            heading: 'Closed-Loop Traffic and ETA Correction',
            rules: [
              'Aggregate anonymized speed readings from active driver phones per road segment.',
              'Update live road-graph edge weights continuously so ETA reflects real traffic jams.',
              'Apply ML residual correction on top of graph ETA to fix systematic pickup delays.'
            ]
          },
          {
            heading: 'When Not to Over-Engineer',
            rules: [
              'Do not build a custom stateful distributed consensus engine for small cities. Regional Redis with atomic Lua scripts is sufficient.',
              'Do not write every raw GPS ping synchronously into the primary relational database.'
            ]
          }
        ]
      }
    }
  },

  'case-file-storage': {
    id: 'case-file-storage',
    category: '8. End-to-End Interview Case Studies',
    title: 'Design Cloud File Storage (Dropbox / Google Drive)',
    subtitle:
      'Architect block-level delta sync, content-addressed deduplication, ACID metadata trees, long-polling/WebSocket notifications, conflict resolution, and offline-first multi-device consistency at exabyte scale.',
    readingTime: '26 min',
    sources: [
      'Dropbox Engineering Blog — Magic Pocket Exabyte Storage & Nucleus Sync Engine',
      'Alex Xu — System Design Interview Vol. 1 Ch. 15 (Design Google Drive)',
      'DDIA Ch. 5 & 7 — Version Vectors, Conflict Resolution & Transactions'
    ],
    goals: [
      {
        label: 'Understand',
        text: 'Why cloud storage splits files into 4 MB content-addressed blocks instead of uploading whole files on every edit.'
      },
      {
        label: 'Talk Tradeoffs',
        text: 'Compare fixed-size vs content-defined chunking (Rabin fingerprinting), cross-user deduplication vs security (side-channel risks), and Last-Write-Wins vs conflicted copies.'
      },
      {
        label: 'Pass Interviews',
        text: 'Design the separation of Block Servers (S3/Magic Pocket), Metadata DB (ACID namespaces/versions), and Notification Service for instant multi-device sync.'
      },
      {
        label: 'Apply in Production',
        text: 'Handle offline edits, concurrent conflict forks, cold-storage tiering, erasure coding vs 3x replication, and enterprise folder-sharing permissions.'
      }
    ],

    levels: {
      layman: {
        headline: 'A Smart Filing Cabinet That Only Mails the Changed Pages',
        analogy:
          'Suppose you have a 500-page book synced between your laptop and phone, and you fix one typo on page 42. Mailing the entire 500-page book again wastes time and postage. Instead, Dropbox cuts every file into 4-page chapters, labels each chapter by its unique fingerprint, and only uploads page 42 — then pings your phone to download just that single chapter.',
        sections: [
          {
            title: 'The 3 Secrets That Make Dropbox Feel Magical',
            bullets: [
              '1. Chunking & Delta Sync: Editing 1 KB inside a 1 GB video or database file only uploads the single 4 MB chunk that changed.',
              '2. Deduplication: If two folders (or versions) share identical chunks, the server stores that chunk only once and points both files to it.',
              '3. Instant Multi-Device Sync: As soon as your laptop finishes updating the file’s table of contents, a notification server nudges your phone and desktop to pull the new chunk immediately.'
            ]
          },
          {
            title: 'What Happens When Two People Edit Offline?',
            body: 'Never silently overwrite someone’s work! If Alice edits `budget.xlsx` on a plane and Bob edits it at the office, the server accepts the first commit cleanly and saves the second as `budget (Alice’s conflicted copy).xlsx` so zero data is ever lost.'
          }
        ],
        callout: {
          type: 'tip',
          title: 'One-Sentence Mental Model',
          text: 'Cloud file storage is a content-addressed immutable block store (the bytes) paired with a strongly consistent versioned filesystem tree (the metadata) and a real-time sync notification bus.'
        }
      },

      intern: {
        headline: 'Block Splitting, Content Addressing, Metadata DB & Sync Loop',
        analogy:
          'Think of a file in Dropbox just like a Git commit: the actual data lives as immutable SHA-256-named blocks in object storage, while the Metadata DB stores the ordered list of block hashes (`[hash1, hash2, hash3]`) for each file version.',
        sections: [
          {
            title: 'Core Architecture Components',
            bullets: [
              'Client Sync Daemon: Watches the local filesystem (inotify / FSEvents), chunks modified files into 4 MB blocks, hashes each block (SHA-256), compresses/encrypts it, and maintains a local SQLite index of synced versions.',
              'Block Servers + Object Storage (S3 / Magic Pocket): Store immutable compressed/encrypted 4 MB chunks keyed by their SHA-256 hash.',
              'Metadata Service + ACID DB (MySQL/Postgres): Stores `users`, `namespaces` (shared folders), `files`, `file_versions`, and `block_lists`. Must be ACID so folder renames and version commits are atomic.',
              'Notification Service: Long-polling or WebSockets that push lightweight "metadata changed at cursor X" signals to online devices.'
            ]
          },
          {
            title: 'Why 4 MB Blocks?',
            bullets: [
              'Too small (4 KB): Millions of metadata rows per GB, huge HTTP request overhead, slow sequential downloads.',
              'Too large (100 MB): Tiny edits force re-uploading 100 MB (poor delta sync efficiency).',
              '4 MB is Dropbox’s classic sweet spot: fast parallel uploads/downloads, compact metadata, and effective delta sync.'
            ]
          }
        ],
        code: `// Client-Side Block Delta Upload Flow (Intern Level)
async function syncModifiedFile(localPath, fileId, baseVersion) {
  const blocks = await splitInto4MBBlocks(localPath);
  const blockHashes = blocks.map(b => sha256(b));

  // 1. Ask Metadata Server which blocks already exist on the server (dedup!)
  const { missingHashes, uploadUrls } = await api.post('/files/check-blocks', {
    fileId, blockHashes
  });

  // 2. Upload ONLY missing blocks directly to Object Storage in parallel
  await Promise.all(missingHashes.map(hash => {
    const compressed = zstdCompress(blocks.find(b => b.hash === hash));
    return httpPut(uploadUrls[hash], compressed);
  }));

  // 3. Atomically commit new file version (optimistic concurrency on baseVersion)
  return api.post('/files/commit', { fileId, baseVersion, blockHashes });
}`,
        callout: {
          type: 'ddia',
          title: 'Two-Phase Upload: Bytes First, Metadata Commit Second',
          text: 'Always upload blocks to Object Storage BEFORE committing the new version row in the Metadata DB. If the upload crashes halfway, orphan blocks are harmlessly garbage-collected later and no device ever sees a half-written corrupted file!'
        }
      },

      junior: {
        headline: 'Optimistic Concurrency, Conflict Resolution & Long-Polling vs WebSockets',
        analogy:
          'Every file version is like a Git branch pointer: you can only fast-forward from `v4 → v5` if the server is still on `v4`. If someone already committed `v5`, your commit is rejected so you can fork a conflicted copy.',
        sections: [
          {
            title: 'Handling Concurrent Edits Without Data Loss',
            bullets: [
              'Optimistic Locking: Every commit sends `expected_parent_version = 4`. The Metadata DB runs `UPDATE files SET latest_version = 5 WHERE file_id = $1 AND latest_version = 4`.',
              'If 1 row is updated → Commit succeeds! Notification Service wakes up other devices.',
              'If 0 rows are updated → Conflict detected! The server returns `409 Conflict` with the latest version. The client creates a branch/conflicted copy (`report (Bob’s conflicted copy).pdf`) so neither user loses work.'
            ]
          },
          {
            title: 'Notification Service: Long-Polling vs. WebSockets',
            bullets: [
              'Sync notifications are low-frequency and strictly server-to-client ("your folder cursor advanced from 102 to 105").',
              'HTTP Long-Polling (historically used by Dropbox) works cleanly through corporate firewalls/proxies and keeps connections stateless on timeout; WebSockets/SSE are also viable when bidirectional presence (e.g., Google Docs live cursors) is needed.',
              'Crucial rule: Notifications carry ONLY a tiny `cursor` signal (never file bytes). Clients then call `GET /delta?cursor=102` to fetch exact metadata diffs — guaranteeing zero missed updates even if a notification is dropped.'
            ]
          }
        ],
        callout: {
          type: 'warn',
          title: 'Classic Interview Trap: Fixed 4 MB Chunking Fails on Byte Insertions',
          text: 'If you insert 1 byte at the very beginning of a 100 MB file, fixed 4 MB chunk boundaries shift by 1 byte across the ENTIRE file — invalidating all 25 hashes! Content-Defined Chunking (CDC via Rabin fingerprinting / FastCDC) finds natural content boundaries so inserting bytes at the front only invalidates the first chunk.'
        }
      },

      senior: {
        headline: 'Metadata Sharding, Shared Folders (Namespaces), Garbage Collection & Cold Tiering',
        analogy:
          'Sharding personal files by `user_id` is easy — until Alice shares a folder with Bob, Carol, and 500 coworkers. Now a single rename must appear atomically in 500 different users’ directory trees.',
        sections: [
          {
            title: 'Namespace-Based Sharding for Shared Folders',
            body: 'Never shard the Metadata DB strictly by `user_id` if you support shared folders! Instead, model every personal root and every shared folder as a `namespace_id`. Shard the Metadata DB by `namespace_id` (e.g., Dropbox Edgestore). A user’s directory tree simply mounts multiple `namespace_id`s. When anyone edits a file in a shared folder, only that single `namespace_id` shard takes an ACID transaction, and the Notification Service fans out a tiny cursor bump to all online members of that namespace.'
          },
          {
            title: 'Reference Counting & Deferred Garbage Collection for Blocks',
            bullets: [
              'Because blocks are deduplicated across versions (and optionally users), deleting a file cannot immediately delete its blocks from S3/Magic Pocket.',
              'Maintain reference counts or run periodic mark-and-sweep GC: a block is eligible for physical deletion only after zero active file versions or 30-day trash/history snapshots reference its hash.',
              'Soft-delete metadata immediately so the UI feels instant; reclaim storage asynchronously in low-priority background sweeps.'
            ]
          },
          {
            title: 'Security Hazard: Cross-User Deduplication Side-Channel',
            bullets: [
              'Global cross-user deduplication saves ~20%–40% storage, but leaks whether another user owns a specific file! (An attacker uploads a sensitive hash and observes whether the server skips uploading bytes.)',
              'Mitigation: Scope deduplication per-user or per-enterprise-tenant (using tenant-salted encryption keys), or use Proof-of-Ownership protocols before skipping block upload.'
            ]
          }
        ],
        code: `-- Metadata Schema & Optimistic Commit (Senior Level SQL)
CREATE TABLE file_versions (
  namespace_id  BIGINT NOT NULL,
  file_id       BIGINT NOT NULL,
  version       INT NOT NULL,
  parent_ver    INT NOT NULL,
  block_hashes  JSONB NOT NULL,      -- ordered list of SHA-256 block hashes
  size_bytes    BIGINT NOT NULL,
  updated_by    BIGINT NOT NULL,
  created_at    TIMESTAMPTZ DEFAULT now(),
  PRIMARY KEY (namespace_id, file_id, version)
);

-- Atomic commit prevents silent lost updates across concurrent devices:
UPDATE files
SET latest_version = $new_ver, updated_at = now()
WHERE namespace_id = $ns_id AND file_id = $file_id AND latest_version = $expected_ver;
-- If affected_rows == 0 -> return 409 Conflict (client forks conflicted copy)`,
        callout: {
          type: 'ddia',
          title: 'DDIA Insight: Cursor-Based Delta Sync Guarantees Convergence',
          text: 'Every mutation in a namespace increments a monotonic `journal_id` (cursor). Even if a laptop is offline for 3 weeks and misses 10,000 push notifications, calling `GET /delta?namespace_id=X&cursor=last_seen` replays all missed metadata changes in exact order until the device converges.'
        }
      },

      staff: {
        headline: 'Exabyte Storage Economics (Dropbox Magic Pocket), Erasure Coding & Sync Engine Formalism',
        analogy:
          'When you store multiple exabytes of user files, paying AWS S3 retail rates or keeping 3 full copies of every cold tax return from 2017 costs hundreds of millions of dollars per year.',
        sections: [
          {
            title: '3x Replication vs. Reed-Solomon Erasure Coding (Magic Pocket)',
            bullets: [
              'Naive 3x Replication stores 300% raw bytes for 100% logical data (200% overhead) to survive 2 simultaneous disk/rack failures.',
              'Reed-Solomon Erasure Coding (e.g., `RS(6, 3)` or `RS(9, 3)`): Splits a 4 MB block (or 1 GB extent) into 6 data shards + 3 parity shards across 9 fault domains. It survives up to 3 simultaneous failures while cutting storage overhead from 200% down to just 50% (1.5x raw)!',
              'Tradeoff: Higher CPU and network reconstruction cost on disk failure, so use 3x replication for tiny hot metadata/recent writes and Erasure Coding for warm/cold immutable block extents.'
            ]
          },
          {
            title: 'Sync Engine Correctness (Dropbox Nucleus)',
            bullets: [
              'Local filesystems are notoriously messy: case-insensitive macOS/Windows vs case-sensitive Linux, symlinks, partial writes while Word saves a file, and simultaneous folder moves (`mv A B` on Device 1 while Device 2 moves `B` into `A` — creating a directory cycle!).',
              'Dropbox rewrote its sync engine (Nucleus) in Rust using a formal state-machine model with 3 trees: Local Tree, Synced Base Tree, and Remote Server Tree — proving invariants (like acyclicity) via property-based testing.'
            ]
          },
          {
            title: 'Cold-Storage Tiering & Bandwidth Cost Optimization',
            bullets: [
              '80%+ of stored files are rarely read after 30 days. Automatically migrate cold block extents to high-density SMR/HDD archival tiers (or Glacier-style cold pools) while keeping hot recent blocks on NVMe/SSD.',
              'Enable LAN Sync: When two coworkers on the same office Wi-Fi sync a shared 5 GB folder, clients discover peers via local multicast and transfer encrypted blocks over Gigabit LAN at zero cloud egress cost.'
            ]
          }
        ],
        callout: {
          type: 'tip',
          title: 'Staff Signal: Directory-Move Cycles in Distributed Filesystems',
          text: 'Mentioning the "cyclic folder move" edge case (User A moves Folder X inside Y while offline User B moves Y inside X) immediately signals Staff-level distributed-systems depth. The Metadata Server must enforce tree acyclicity transactionally within the namespace shard on commit.'
        }
      }
    },

    designPattern: {
      patternName: 'Content-Addressed Block Store + Namespace-Sharded ACID Metadata & Cursor Sync',
      category: 'Distributed Filesystem, Delta Synchronization & Exabyte Storage Pattern',
      context:
        'A multi-device cloud storage platform must synchronize arbitrary files (bytes to terabytes) across flaky/offline clients with zero data loss, minimal bandwidth, and durable exabyte-scale storage.',
      problem:
        'How do you minimize upload/download bandwidth on edits, guarantee atomic multi-user folder consistency, and store exabytes economically without risking corrupted partial files?',
      forces: [
        'Bandwidth Efficiency vs. Metadata Overhead: Smaller chunks improve delta sync but explode metadata size.',
        'Global Deduplication vs. Privacy: Cross-user dedup saves storage but creates file-existence side channels.',
        'Durability vs. Storage Cost: 3x replication is fast to read/recover; Erasure Coding halves raw disk cost at higher rebuild CPU.',
        'Offline Usability vs. Strict Consistency: Offline edits require optimistic concurrency and non-destructive conflict forks.'
      ],
      solution:
        'Split files into 4 MB content-addressed blocks (or content-defined chunks), upload missing blocks directly to immutable erasure-coded Object Storage, commit ordered block-hash manifests atomically to a `namespace_id`-sharded ACID Metadata DB with optimistic version checks, and drive client convergence via monotonic cursor-based delta sync triggered by lightweight push notifications.',
      consequences: {
        benefits: [
          'Delta sync + compression slashes bandwidth by 5x–50x on edited files.',
          'Immutable content-addressed blocks make version history, undo, and instant file copies (`O(1)` metadata-only) trivial.',
          'Cursor-based delta sync guarantees eventual convergence even after weeks offline.'
        ],
        liabilities: [
          'Requires asynchronous reference-counting / mark-and-sweep GC to reclaim deleted blocks safely.',
          'Cross-OS filesystem quirks (case sensitivity, file locks, cyclic moves) make client sync daemons notoriously complex.',
          'Erasure coding adds tail-latency and rebuild complexity on disk failures.'
        ]
      },
      antiPatterns: [
        {
          name: 'Uploading Whole Files on Every Save',
          desc: 'Re-uploading a 500 MB file after a 10-byte edit saturates client uplinks and cloud ingress.'
        },
        {
          name: 'Sharding Metadata by `user_id` Instead of `namespace_id`',
          desc: 'Forces distributed 2PC transactions across hundreds of user shards whenever someone renames a file in a shared folder.'
        },
        {
          name: 'Last-Write-Wins (LWW) Silent Overwrite on Conflicts',
          desc: 'Silently discarding an offline user’s hours of work destroys user trust; always preserve conflicted copies.'
        }
      ],
      realWorldExamples: [
        'Dropbox: Magic Pocket (exabyte erasure-coded block store), Edgestore (sharded metadata), and Nucleus (Rust 3-tree sync engine).',
        'Google Drive: Colossus/GFS block storage + Spanner metadata + Operational Transformation (OT) for real-time Google Docs.',
        'OneDrive / iCloud Drive: Chunked content-addressed blob storage with monotonic delta-token sync APIs.'
      ]
    },

    simulatorPatterns: [
      {
        id: 'block-delta-sync',
        name: 'Content-Addressed 4 MB Block Sync',
        bestFor: 'Fast delta uploads & instant multi-device sync (Dropbox core)',
        nodes: {
          app: 'Sync Daemon + Block API',
          cache: 'Notification Service (Long-Poll)',
          db: 'Namespace SQL + Erasure S3'
        },
        steps: [
          'Client splits edited file into 4 MB blocks, hashes with SHA-256, and asks Metadata API which hashes are missing.',
          'Client compresses and uploads ONLY changed blocks directly to Object Storage via Pre-Signed URLs.',
          'Client sends `POST /commit` with `expected_version`; Metadata DB updates version atomically and increments namespace cursor.',
          'Notification Service nudges online devices; they call `GET /delta?cursor=...` and download only the 1 new block.'
        ],
        tradeoff: 'Minimal bandwidth and zero half-written files. Downside: Requires block GC and local client SQLite index.'
      },
      {
        id: 'cdc-rabin-chunking',
        name: 'Content-Defined Chunking (Rabin/FastCDC)',
        bestFor: 'Large binary/text files with frequent insertions near the start',
        nodes: {
          app: 'Rolling Hash Chunker',
          cache: 'Block Hash Index',
          db: 'Deduplicated Block Store'
        },
        steps: [
          'Client slides a rolling hash window across file bytes, cutting a chunk whenever `rolling_hash & mask == 0` (avg 4 MB).',
          'User inserts 200 bytes at the beginning of a 200 MB file.',
          'Only Chunk #1 shifts and gets a new SHA-256 hash; Chunks #2–#50 align on the exact same content boundaries!',
          'Client uploads just 1 chunk instead of all 50.'
        ],
        tradeoff: 'Handles mid-file insertions cleanly where fixed-size chunking fails. Downside: Slightly higher client CPU for rolling hashes.'
      },
      {
        id: 'erasure-tiered-storage',
        name: 'Hot/Cold Erasure-Coded Block Store',
        bestFor: 'Exabyte-scale storage cost optimization (Magic Pocket)',
        nodes: {
          app: 'Extent Packer & Tiering Worker',
          cache: 'Hot NVMe Block Cache',
          db: 'RS(6,3) Cold HDD Extents'
        },
        steps: [
          'Newly uploaded 4 MB blocks land on fast 3x-replicated SSDs for instant low-latency multi-device sync.',
          'Background Extent Packer bundles hundreds of immutable blocks into 1 GB extents.',
          'Reed-Solomon `RS(6,3)` encodes each extent into 6 data + 3 parity shards spread across 9 racks (1.5x overhead vs 3x).',
          'Survives up to 3 simultaneous rack/disk failures while cutting raw storage cost by 50%.'
        ],
        tradeoff: 'Massive cost savings at exabyte scale. Downside: Higher CPU and network read amplification during degraded-mode recovery.'
      }
    ],

    tradeoffMatrix: [
      {
        strategy: 'Fixed 4 MB Chunking',
        readLatency: 'Fast (predictable offsets)',
        writeLatency: 'Fast (low CPU)',
        consistency: 'Exact content hash',
        durability: 'High (immutable blocks)',
        bestUseCase: 'Append-heavy or in-place-overwrite files (VMs, media)'
      },
      {
        strategy: 'Content-Defined Chunking (FastCDC)',
        readLatency: 'Fast',
        writeLatency: 'Moderate (rolling hash CPU)',
        consistency: 'Shift-resilient content hash',
        durability: 'High',
        bestUseCase: 'Documents, tarballs, and files with mid-file insertions'
      },
      {
        strategy: '3x Full Replication',
        readLatency: 'Fastest (single read)',
        writeLatency: 'Fast',
        consistency: 'Strong quorum',
        durability: 'High (survives 2 failures, 200% overhead)',
        bestUseCase: 'Hot recent uploads & latency-sensitive metadata'
      },
      {
        strategy: 'Reed-Solomon Erasure Coding RS(6,3)',
        readLatency: 'Fast normal; slower degraded',
        writeLatency: 'Async background packing',
        consistency: 'Immutable extents',
        durability: 'Very High (survives 3 failures, 50% overhead)',
        bestUseCase: 'Warm/cold immutable cloud file storage at PB–EB scale'
      }
    ],

    capacityMath: {
      scenario: 'Interview Sizing: Cloud Storage with 50M DAU (10M Concurrent Sync Clients, 500M Total Users)',
      steps: [
        '1. Total Logical Storage: 500M users × 2 GB avg used = 1 Exabyte (1,000 PB) logical.',
        '2. Physical Storage with Deduplication & Erasure Coding: ~30% dedup/compression → 700 PB; with `RS(6,3)` (1.5x) ≈ 1.05 EB raw disk (vs 2.1 EB with 3x replication — saving >1 EB of hardware!).',
        '3. Upload/Sync QPS: Assume 50M DAU each make 2 file edits/day = 100M edits/day ≈ 1,160 commits/sec average (~5,000 commits/sec peak).',
        '4. Block Ingress Bandwidth: Avg 2 changed 4 MB blocks per edit → 1,160 × 8 MB ≈ 9.3 GB/sec (~75 Gbps average, ~300 Gbps peak) absorbed directly by Object Storage.',
        '5. Metadata DB Footprint: 500M users × 2,000 files avg = 1 Trillion file rows × 500 bytes ≈ 500 TB metadata → sharded across ~250–500 `namespace_id` MySQL/Postgres shards.'
      ]
    },

    interviewPlaybook: {
      scripts: [
        {
          level: 'Junior Bar',
          prompt: 'How do you sync a 1 GB file efficiently when a user changes just one paragraph?',
          answer:
            '"The client splits the file into 4 MB blocks, hashes each with SHA-256, and asks the Metadata Server which hashes are missing. It uploads only the changed block(s) to Object Storage, then commits the updated block list to the ACID Metadata DB. A Notification Service pings other devices to pull just that new block."'
        },
        {
          level: 'Senior Bar',
          prompt: 'How do you shard the Metadata DB when shared folders can have 1,000 collaborators, and how do you handle offline edits?',
          answer:
            '"I shard the Metadata DB by `namespace_id` (one per shared folder or personal root) rather than `user_id`, so shared-folder edits stay single-shard ACID transactions. For offline edits, I use optimistic concurrency (`expected_parent_version`) on commit; if a conflict occurs, the client forks a non-destructive conflicted copy. Devices converge after being offline via monotonic `journal_id` cursor-based delta sync."'
        },
        {
          level: 'Staff Bar',
          prompt: 'Fixed 4 MB chunking breaks when bytes are inserted at the start of a file, and 3x replication at exabyte scale is blowing our CapEx budget. How do you evolve the system?',
          answer:
            '"First, switch the chunker to Content-Defined Chunking (Rabin fingerprinting / FastCDC) so byte insertions only invalidate the local chunk without shifting downstream boundaries. Second, move warm/cold immutable blocks from 3x replication (200% overhead) into 1 GB extents protected by Reed-Solomon `RS(6,3)` erasure coding (50% overhead, surviving 3 simultaneous failures). Finally, scope deduplication per-tenant to prevent cross-user existence side-channel leaks."'
        }
      ],
      traps: [
        {
          question: 'Trap 1: "What happens if a client crashes after uploading 3 of 5 blocks?"',
          answer:
            'Because blocks are uploaded BEFORE the Metadata DB commit, the file version never advances and no other device sees corrupted/partial data. The 3 unreferenced blocks are harmlessly cleaned up by asynchronous mark-and-sweep GC (or reused if the client retries!).'
        },
        {
          question: 'Trap 2: "Should we push file changes directly through the Notification Service?"',
          answer:
            'No! Notifications should only carry a tiny `namespace_id + cursor` nudge. If a device misses a notification during a network blip, cursor-based `GET /delta?cursor=last_seen` guarantees it never misses an update.'
        },
        {
          question: 'Trap 3: "Can we immediately `DELETE` blocks from S3 when a user deletes a file?"',
          answer:
            'Never! Other file versions, 30-day trash/recovery history, or deduplicated copies may still reference that SHA-256 block. Only delete physical blocks asynchronously via reference counting or mark-and-sweep GC after retention expires.'
        }
      ]
    },

    githubRepos: [
      {
        name: 'syncthing/syncthing',
        url: 'https://github.com/syncthing/syncthing',
        tag: 'Sync Protocol',
        description: 'Open-source continuous block-level file synchronization engine illustrating chunking, conflict handling, and index exchange.'
      },
      {
        name: 'restic/restic',
        url: 'https://github.com/restic/restic',
        tag: 'Content-Defined Chunking',
        description: 'Fast encrypted backup tool implementing Rabin-fingerprint Content-Defined Chunking and content-addressed deduplication.'
      },
      {
        name: 'minio/minio',
        url: 'https://github.com/minio/minio',
        tag: 'Erasure-Coded Object Store',
        description: 'High-performance S3-compatible object storage implementing Reed-Solomon erasure coding and bit-rot protection.'
      }
    ],

    drills: [
      {
        id: 'drill-dropbox-1',
        difficulty: 'Junior → Senior',
        title: 'Drill 1: Trace an Offline Conflict Between Two Devices',
        prompt:
          'Laptop A and Laptop B both have `notes.md` at `v3`. Both go offline. Laptop A edits it and comes online first; Laptop B edits it and comes online 10 minutes later. Trace the exact API calls and resulting files.',
        hints: [
          'What `expected_parent_version` does each laptop send to `POST /files/commit`?',
          'How does Laptop B avoid losing either its own edits or Laptop A’s edits?'
        ],
        solution:
          '1. Laptop A uploads its new block(s) and calls `POST /commit(file_id, expected_ver=3)`. DB sees `latest_version == 3`, atomically updates to `v4`, and returns `200 OK`.\n2. Laptop B uploads its new block(s) and calls `POST /commit(file_id, expected_ver=3)`. DB sees `latest_version == 4 != 3` and returns `409 Conflict`.\n3. Laptop B saves its local file as a new file `notes (Laptop B’s conflicted copy).md` (committing it as `v1` of a new `file_id`), then downloads `v4` of `notes.md`. Zero data lost!'
      },
      {
        id: 'drill-dropbox-2',
        difficulty: 'Senior',
        title: 'Drill 2: Explain the Cross-User Deduplication Side-Channel Attack',
        prompt:
          'Your storage team proposes global cross-user deduplication to cut S3 costs by 30%: if User B uploads a file whose block hashes already exist from User A, the server replies "skip upload, already stored." Security rejects this immediately. Why, and how do you fix it?',
        hints: [
          'Think about an attacker probing whether a victim owns a specific leaked document or salary spreadsheet.',
          'How does per-tenant encryption or Proof-of-Ownership change the threat model?'
        ],
        solution:
          'Attack: An attacker crafts a candidate file (e.g., a leaked contract), hashes it, and asks `/check-blocks`. If the server says "skip upload," the attacker learns with 100% certainty that someone on the platform owns that exact file (and can even claim access if the server does not verify full possession). Fix: Scope deduplication strictly per-user or per-enterprise-tenant (encrypting blocks with tenant-specific keys), so no user can probe another tenant’s blocks.'
      },
      {
        id: 'drill-dropbox-3',
        difficulty: 'Staff',
        title: 'Drill 3: Calculate Storage Savings of Erasure Coding `RS(6,3)` vs 3x Replication',
        prompt:
          'You store 600 PB of deduplicated warm/cold blocks. Compare raw disk capacity needed, maximum simultaneous rack failures tolerated, and read/rebuild tradeoffs between 3x Replication and Reed-Solomon `RS(6,3)`.',
        hints: [
          '3x Replication = 3.0× raw; `RS(6,3)` = (6 + 3) / 6 = 1.5× raw.',
          'How many failures can each survive?'
        ],
        solution:
          '• 3x Replication: Needs 1,800 PB raw disk; survives 2 simultaneous failures; fast single-disk reads and simple 1:1 disk copy on rebuild.\n• `RS(6,3)`: Needs 900 PB raw disk (saves 900 PB — ~$15M–$25M/year in hardware/power!); survives 3 simultaneous failures (HIGHER durability at HALF the disk cost!). Tradeoff: Rebuilding a failed shard requires reading 6 surviving shards across the network and XOR/Galois-field compute, so reserve it for immutable warm/cold extents.'
      }
    ],

    ankiDeck: [
      {
        id: 'anki-dropbox-1',
        level: 'Intern',
        tag: 'Must Remember · Sync',
        front: 'Why must cloud storage upload file blocks to Object Storage BEFORE committing the new version in the Metadata DB?',
        back: 'If the upload fails midway, the Metadata DB still points to the previous intact version — so no device ever sees a corrupted half-written file, and orphan blocks are safely garbage-collected later.'
      },
      {
        id: 'anki-dropbox-2',
        level: 'Junior',
        tag: 'Must Remember · Chunking',
        front: 'Why does fixed 4 MB chunking fail when 1 byte is inserted at the start of a file, and what solves it?',
        back: 'Fixed chunking shifts every downstream 4 MB boundary by 1 byte, invalidating every block hash. Content-Defined Chunking (Rabin fingerprinting / FastCDC) anchors chunk boundaries to byte patterns so only the first chunk changes.'
      },
      {
        id: 'anki-dropbox-3',
        level: 'Senior',
        tag: 'Must Remember · Sharding',
        front: 'Why should Cloud Storage Metadata DBs be sharded by `namespace_id` instead of `user_id`?',
        back: 'Shared folders have many collaborators. Modeling each shared folder as a `namespace_id` keeps all folder renames, version commits, and tree-acyclicity checks inside a single-shard ACID transaction.'
      },
      {
        id: 'anki-dropbox-4',
        level: 'Senior',
        tag: 'Must Remember · Convergence',
        front: 'Why do sync notifications only send a tiny cursor nudge instead of the full file diff?',
        back: 'Notifications can be dropped or delayed when devices sleep. Pairing a tiny nudge with monotonic cursor-based `GET /delta?cursor=last_seen` guarantees devices converge reliably even after weeks offline.'
      },
      {
        id: 'anki-dropbox-5',
        level: 'Staff',
        tag: 'Must Remember · Storage Economics',
        front: 'How does Reed-Solomon `RS(6,3)` Erasure Coding compare to 3x Replication?',
        back: '`RS(6,3)` uses 1.5x raw disk (half the cost of 3x replication) while surviving 3 simultaneous failures (vs 2 for 3x) — trading higher CPU/network rebuild cost during disk recovery.'
      }
    ],

    quiz: [
      {
        id: 'q-dropbox-1',
        level: 'Junior',
        question: 'When two offline users edit the same file and reconnect, what is the safest conflict resolution strategy for a general cloud file store?',
        options: [
          'Silently overwrite the older timestamp (Last-Write-Wins)',
          'Delete both versions and ask users to start over',
          'Use optimistic locking on `expected_parent_version` and save the second conflicting commit as a separate conflicted copy',
          'Lock the entire cloud storage cluster globally'
        ],
        correctIndex: 2,
        explanation: 'Optimistic version checks prevent silent overwrites, and creating a conflicted copy guarantees neither user’s offline work is ever lost.'
      },
      {
        id: 'q-dropbox-2',
        level: 'Senior',
        question: 'What happens if you insert 10 bytes at offset 0 of a 100 MB file using fixed-size 4 MB chunking?',
        options: [
          'Only the first 4 MB chunk changes hash',
          'All 25 chunk boundaries shift by 10 bytes, changing every chunk hash and forcing a full 100 MB re-upload',
          'The Metadata DB automatically merges the bytes',
          'Deduplication still matches 24 of 25 chunks'
        ],
        correctIndex: 1,
        explanation: 'Fixed-size chunking suffers from the boundary-shift problem; Content-Defined Chunking (Rabin fingerprinting) is required to keep downstream chunks aligned.'
      },
      {
        id: 'q-dropbox-3',
        level: 'Senior',
        question: 'Why can’t you immediately delete a block from Object Storage when a user deletes a file?',
        options: [
          'Object Storage does not support DELETE',
          'Other file versions, trash/version history, or deduplicated files may still reference that content-addressed block hash',
          'Deleting a block corrupts the user’s local hard drive',
          'Blocks must be stored forever by law'
        ],
        correctIndex: 1,
        explanation: 'Content-addressed blocks are shared across versions and copies; physical reclamation must wait for reference counts to reach zero (or mark-and-sweep GC after retention).'
      },
      {
        id: 'q-dropbox-4',
        level: 'Staff',
        question: 'Why is global cross-user block deduplication (skipping upload if any user already uploaded that hash) considered a security vulnerability?',
        options: [
          'It slows down SHA-256 hashing',
          'It creates an existence side-channel allowing an attacker to probe whether another user owns a specific sensitive file',
          'It prevents Reed-Solomon erasure coding',
          'It breaks HTTP Long-Polling'
        ],
        correctIndex: 1,
        explanation: 'If the server tells an uploader "hash already exists, skip upload," an attacker can confirm whether someone else on the platform stores a known sensitive document. Dedup should be scoped per-user/per-tenant.'
      }
    ],

    ste100: {
      definedTerms: [
        { term: 'Block', definition: 'A fixed-size file chunk, typically 4 MB, used for storage and delta sync.' },
        { term: 'Content Hash', definition: 'A SHA-256 digest computed from block bytes to identify the block uniquely.' },
        { term: 'Delta Sync', definition: 'A transfer method that uploads or downloads only blocks that changed.' },
        { term: 'Metadata Database', definition: 'An ACID database that stores folders, file versions, and ordered block hash lists.' },
        { term: 'Namespace', definition: 'A logical folder tree unit, such as a user root or a shared folder.' },
        { term: 'Erasure Coding', definition: 'A storage method that splits blocks into data and parity shards to cut storage overhead.' },
        { term: 'Conflict Copy', definition: 'A separate saved file created when two offline devices edit the same file version.' }
      ],
      pass1: {
        title: 'Core Function of Cloud File Storage',
        summary: 'Cloud file storage splits files into small content-addressed blocks. It syncs only changed blocks and keeps metadata in an ACID database.',
        sections: [
          {
            heading: 'Why You Split Files into Blocks',
            text: 'Uploading a full 1 GB file after a small edit wastes bandwidth. Splitting files into 4 MB blocks lets the client upload only the modified blocks.'
          },
          {
            heading: 'Basic File Sync Procedure',
            steps: [
              'The desktop client detects a local file save.',
              'The client splits the file into 4 MB blocks and hashes each block with SHA-256.',
              'The client checks which block hashes are missing on the server.',
              'The client compresses and uploads only the missing blocks to Object Storage.',
              'The client commits the new file version and ordered block list to the Metadata Database.',
              'The Notification Service notifies other online devices to download the new blocks.'
            ]
          },
          {
            heading: 'Core Limits',
            rules: [
              'Keep blocks immutable so edits never corrupt older file versions.',
              'Separate the Metadata Service from the Block Storage Service so each scales independently.',
              'Save a conflict copy when two offline users edit the same version. Never overwrite user work silently.'
            ]
          }
        ]
      },
      pass2: {
        title: 'Concurrency, Notifications, and Safe Deduplication',
        summary: 'Use optimistic version checks for safe edits. Scope deduplication per tenant and reclaim deleted blocks asynchronously.',
        sections: [
          {
            heading: 'Optimistic Commit and Conflict Procedure',
            steps: [
              'The client sends the expected parent revision ID with the new block list.',
              'The Metadata Database checks that the current revision matches the parent revision.',
              'If they match, the database increments the revision and commits the new version.',
              'If they do not match, the server rejects the commit as a conflict.',
              'The client saves its local edits as a named conflict copy and downloads the latest server version.'
            ]
          },
          {
            heading: 'Production Patterns and Security Controls',
            rules: [
              'Long-Polling vs WebSockets: Use HTTP long-polling or WebSockets to push metadata cursor updates without constant polling.',
              'Namespace Sharding: Shard metadata by namespace ID so all files in one shared folder stay in one ACID shard.',
              'Deferred Garbage Collection: Do not delete a block immediately on file delete. Wait until zero file versions reference that hash.',
              'Deduplication Security: Scope block deduplication per user or per tenant. Global cross-user dedup leaks file existence.'
            ]
          }
        ]
      },
      pass3: {
        title: 'Interview Design and Sizing Procedure',
        summary: 'Separate metadata transactions from raw block transfers. Explain 4 MB chunking, delta sync, and conflict handling.',
        sections: [
          {
            heading: 'Whiteboard Checklist',
            steps: [
              'Estimate daily active users, total storage volume, and upload/download QPS.',
              'Draw the Client Watcher, Block Server, Object Storage, Metadata DB, and Notification Service.',
              'Walk through the two-phase upload: upload immutable blocks first, then commit metadata.',
              'Explain how a client resumes sync after being offline using a monotonic revision cursor.',
              'Describe how shared folders work using namespace-level permissions and sharding.'
            ]
          },
          {
            heading: 'Clear Tradeoff Statements',
            rules: [
              'State block size: "Use 4 MB blocks to balance delta-sync savings against metadata table size."',
              'State consistency model: "Use strong ACID consistency for metadata trees and eventual sync for offline clients."',
              'State conflict policy: "Preserve both edits via a conflict copy instead of last-write-wins data loss."'
            ]
          }
        ]
      },
      pass4: {
        title: 'Exabyte Storage Economics and Sync Correctness',
        summary: 'At exabyte scale, reduce storage replication overhead with erasure coding and verify sync state machines formally.',
        sections: [
          {
            heading: 'Erasure Coding and Storage Tiering',
            rules: [
              'Replace 3x full replication with Reed-Solomon erasure coding (such as 6 data + 3 parity) to cut storage overhead from 3.0x to 1.5x.',
              'Move cold, unaccessed blocks to lower-cost archival tiers after retention thresholds.',
              'Use regional edge PoPs to terminate TLS and accelerate large block uploads and downloads.'
            ]
          },
          {
            heading: 'Sync Engine Correctness',
            rules: [
              'Model local disk state, remote server state, and sync index state explicitly (Dropbox Nucleus architecture).',
              'Make every sync step idempotent so sudden power loss or app crashes never corrupt local folders.',
              'Throttle desktop background sync bandwidth so large folder updates do not saturate user networks.'
            ]
          },
          {
            heading: 'When Not to Use Block-Level Sync',
            rules: [
              'Do not use 4 MB block sync for real-time collaborative text editing. Use Operational Transformation or CRDTs instead.',
              'Do not build custom bare-metal storage until cloud object storage costs exceed dedicated infrastructure savings.'
            ]
          }
        ]
      }
    }
  },

  'case-payment-system': {
    id: 'case-payment-system',
    category: '8. End-to-End Interview Case Studies',
    title: 'Design a Payment System (Stripe)',
    subtitle:
      'Architect zero-double-charge money movement at global scale: idempotency keys, atomic recovery-point state machines, double-entry immutable ledgers, PSP orchestration, webhook reliability, and automated reconciliation.',
    readingTime: '28 min',
    sources: [
      'Stripe Engineering Blog — Designing Robust and Predictable APIs with Idempotency',
      'Alex Xu — System Design Interview Vol. 2 Ch. 11 (Payment System)',
      'DDIA Ch. 7, 9 & 11 — Exactly-Once Semantics, Serializable Isolation & Event Logs'
    ],
    goals: [
      {
        label: 'Understand',
        text: 'The end-to-end money flow across Pay-In (checkout → card network/PSP → merchant balance) and Pay-Out (settlement → merchant bank).'
      },
      {
        label: 'Talk Tradeoffs',
        text: 'Compare Single-Column Balance updates vs Double-Entry Immutable Ledgers, Sync vs Async PSP execution, and Serializable vs Optimistic Concurrency.'
      },
      {
        label: 'Pass Interviews',
        text: 'Prevent double-charging under network timeouts and retries using client-generated Idempotency Keys, Transactional Outbox, and atomic state machines.'
      },
      {
        label: 'Apply in Production',
        text: 'Design nightly automated three-way reconciliation (Internal Ledger vs PSP Settlement Files vs Bank Statements), PCI-DSS card vaulting, and circuit-broken PSP failover.'
      }
    ],

    levels: {
      layman: {
        headline: 'A Bank Vault With Un-Erasable Ink and Duplicate-Receipt Protection',
        analogy:
          'Imagine tapping your credit card at a coffee shop and the Wi-Fi blinks right as the receipt prints. If the cashier taps "Charge $5" three times, you must only be charged ONCE — and the bank’s accounting book never erases a line; if a mistake happens, it writes a brand-new refund line so every penny is traceable forever.',
        sections: [
          {
            title: 'Why Payment Systems Are Different From Social Media',
            bullets: [
              'Zero Tolerance for Lost or Duplicated Money: Dropping a "Like" on Instagram is harmless; dropping a $500 payment or charging a customer twice triggers chargebacks, regulatory fines, and loss of trust.',
              'External Networks Are Slow & Unreliable: Your servers must talk to external banks, Visa/Mastercard, and fraud engines that can time out after 10 seconds — leaving you unsure whether the money actually moved.'
            ]
          },
          {
            title: 'The 3 Golden Rules of Every Payment System',
            bullets: [
              '1. Idempotency: Every payment attempt carries a unique tracking sticker (`Idempotency-Key`). Retrying the exact same request 10 times produces the exact same single charge.',
              '2. Double-Entry Ledger: Money never appears out of thin air — every $10 credit to a merchant is paired with a -$10 debit from a clearing account, written in append-only ink.',
              '3. Reconciliation: Every night, compare your internal accounting book against the bank’s actual settlement file and alert humans immediately if even $0.01 disagrees.'
            ]
          }
        ],
        callout: {
          type: 'tip',
          title: 'One-Sentence Mental Model',
          text: 'A payment system is an idempotent, strongly consistent state machine wrapping unreliable external banking networks, backed by an append-only double-entry ledger and verified by automated reconciliation.'
        }
      },

      intern: {
        headline: 'Pay-In vs Pay-Out, PSPs, Idempotency Keys & Double-Entry Accounting',
        analogy:
          'Think of `Idempotency-Key` as a unique check number: even if you mail three photocopies of Check #1042, the bank honors Check #1042 once and hands back the original receipt for the duplicates.',
        sections: [
          {
            title: 'Core Components of a Payment Architecture',
            bullets: [
              'Payment Service (Orchestrator): Validates requests, enforces idempotency, runs fraud/risk checks, and manages the Payment Intent state machine (`CREATED → PROCESSING → SUCCEEDED / FAILED`).',
              'Payment Executor / PSP Gateway: Translates internal payment orders into external calls to Card Networks / Acquirers (Stripe, Adyen, Chase Paymentech) while passing the same idempotency key downstream.',
              'Ledger Service: Append-only double-entry accounting database recording every debit and credit in integer minor units (e.g., `1050` cents, NEVER floating-point `10.50`!).',
              'Wallet / Balance Service: Tracks merchant available vs. pending balances.',
              'Reconciliation Service: Batch pipeline verifying internal ledger entries against external PSP settlement reports.'
            ]
          },
          {
            title: 'Why You MUST Use Integer Minor Units (Never Floats)',
            body: 'In IEEE-754 floating point, `0.1 + 0.2 === 0.30000000000000004`. Always store monetary amounts as 64-bit integers in the currency’s smallest unit (cents for USD, yen for JPY) alongside an ISO-4217 currency code (`{ amount: 1999, currency: "USD" }`).'
          }
        ],
        code: `// Idempotent Payment Endpoint with Atomic Lock (Intern/Junior Level)
async function createCharge(req) {
  const key = req.headers['idempotency-key']; // client-generated UUIDv4
  const { orderId, amountCents, currency } = req.body;

  // 1. Atomically insert idempotency key (UNIQUE constraint in Postgres)
  const existing = await db.query(
    \`INSERT INTO idempotency_keys (key, request_hash, status)
     VALUES ($1, $2, 'IN_PROGRESS')
     ON CONFLICT (key) DO NOTHING RETURNING *\`,
    [key, sha256(req.body)]
  );

  if (existing.rowCount === 0) {
    const saved = await db.findKey(key);
    if (saved.request_hash !== sha256(req.body)) throw new Http422('Key reused with different params');
    if (saved.status === 'IN_PROGRESS') throw new Http409('Request already in flight, retry later');
    return saved.cached_response; // Replay exact original result!
  }

  // 2. Call external PSP forwarding the SAME idempotency key
  const pspRes = await pspClient.charge({ amountCents, currency, idempotencyKey: key });
  await db.saveIdempotencyResult(key, pspRes);
  return pspRes;
}`,
        callout: {
          type: 'ddia',
          title: 'Never Use `UPDATE balance = balance + 100` Alone',
          text: 'A mutable balance column tells you the current total, NOT how it got there. An append-only double-entry ledger lets you audit every cent, prove conservation of money (`SUM(debits) == SUM(credits)`), and recompute any account’s balance at any point in history.'
        }
      },

      junior: {
        headline: 'Double-Entry Ledger Schema, Auth vs Capture & Retry Semantics',
        analogy:
          'When you check into a hotel, they place a hold on your card (Authorization) and charge the final bill when you check out (Capture). Separating Auth from Capture lets you verify funds before shipping physical goods.',
        sections: [
          {
            title: 'Double-Entry Ledger in Practice',
            bullets: [
              'Every financial event creates one `ledger_transaction` and 2+ `ledger_entries` whose signed amounts sum to **exact zero** within a single ACID DB transaction.',
              'Example ($100 buyer purchase, $3 platform fee): `Debit Card_Clearing +$100`, `Credit Merchant_Payable -$97`, `Credit Platform_Revenue -$3`. Sum = `0`.',
              'Corrections and refunds NEVER `UPDATE` or `DELETE` old rows — they append compensating reversing entries.'
            ]
          },
          {
            title: 'Synchronous vs. Asynchronous Payment Execution',
            bullets: [
              'Card payments typically respond in 300 ms–2 s, so checkout can run synchronously with strict timeouts (e.g., 10s), falling back to `PENDING` + webhook resolution if the PSP times out.',
              'Bank transfers (ACH, SEPA, UPI) settle hours or days later — they MUST be asynchronous, returning `202 Accepted (PENDING)` and advancing the state machine via signed PSP webhooks + periodic status polling.'
            ]
          }
        ],
        callout: {
          type: 'warn',
          title: 'Classic Interview Bug: Retrying on Network Timeout Without Knowing PSP State',
          text: 'If your HTTP call to Visa/Adyen times out after 10 seconds, the charge MIGHT have succeeded! Never retry with a new transaction ID — always retry with the EXACT SAME `idempotency_key` (or query the PSP’s `GET /charges?idempotency_key=...` status endpoint first).'
        }
      },

      senior: {
        headline: 'Stripe Recovery-Point State Machines, Transactional Outbox & PCI-DSS Vaulting',
        analogy:
          'Imagine your server crashes right AFTER the external bank charges the customer’s card, but right BEFORE you write `SUCCEEDED` to your own database. Without recovery points and an outbox, you have an invisible orphaned charge.',
        sections: [
          {
            title: 'Atomic Phases & Recovery Points (Stripe Architecture)',
            body: 'Stripe models every mutating API request as an atomic state machine persisted in the `idempotency_keys` table with explicit `recovery_point` checkpoints (`STARTED → CHARGE_CREATED → LEDGER_POSTED → FINISHED`). Each local DB phase runs in a short ACID transaction (never holding a DB lock across an external network call to a bank!). If a server crashes mid-flight, a retry or background sweeper resumes cleanly from the last committed `recovery_point`.'
          },
          {
            title: 'Transactional Outbox for Webhooks & Ledger Events',
            bullets: [
              'Never do `db.commit(payment)` followed by `kafka.publish(PaymentSucceeded)` in app code — if the pod crashes in between, the merchant never gets notified to ship the order!',
              'Instead, write the payment state update, double-entry ledger rows, AND an `outbox_events` row inside the **exact same Postgres ACID transaction**. A CDC/Outbox relay (Debezium) publishes events to Kafka with at-least-once delivery, and webhook consumers deduplicate by `event_id`.'
            ]
          },
          {
            title: 'PCI-DSS Isolation (Card Vaulting & Tokenization)',
            bullets: [
              'Never let raw Primary Account Numbers (PAN / 16-digit card numbers) touch your main application servers or logs.',
              'The browser posts card details directly to an isolated PCI-DSS Card Vault (Stripe Elements / iframe), which returns an opaque token (`tok_1Nx...`). All downstream payment, fraud, and ledger services operate exclusively on opaque tokens.'
            ]
          }
        ],
        code: `-- Double-Entry Ledger + Transactional Outbox in ONE ACID Transaction (Senior Level)
BEGIN;

-- 1. Advance Payment Intent atomically (prevents double-posting)
UPDATE payment_intents
SET status = 'SUCCEEDED', version = version + 1
WHERE id = $payment_id AND status = 'PROCESSING';

-- 2. Append Double-Entry Ledger rows (must sum to 0)
INSERT INTO ledger_entries (tx_id, account_id, amount_cents, currency) VALUES
  ($tx_id, 'acct_psp_clearing',    +10000, 'USD'),
  ($tx_id, 'acct_merchant_123',     -9700, 'USD'),
  ($tx_id, 'acct_platform_fees',     -300, 'USD');

-- 3. Write Transactional Outbox event for Merchant Webhook + Analytics
INSERT INTO outbox_events (event_id, aggregate_id, event_type, payload)
VALUES ($event_id, $payment_id, 'payment.succeeded', $json_payload);

COMMIT;`,
        callout: {
          type: 'ddia',
          title: 'DDIA Insight: Never Hold a Database Transaction Open Across an External RPC',
          text: 'If you open `BEGIN` in Postgres, call Visa over the internet (2 seconds), and then `COMMIT`, a slow bank outage exhausts your DB connection pool in seconds and crashes the whole site! Always: (1) Short TXN: mark `PROCESSING`, (2) External RPC outside TXN, (3) Short TXN: mark `SUCCEEDED` + Ledger + Outbox.'
        }
      },

      staff: {
        headline: 'Three-Way Automated Reconciliation, Hot Ledger Accounts & Multi-PSP Smart Routing',
        analogy:
          'Even with perfect idempotency and ACID transactions, banks make mistakes, webhooks drop, and chargebacks arrive 60 days later. At Staff level, reconciliation is not an afterthought — it is your ultimate consistency mechanism.',
        sections: [
          {
            title: 'The Hot-Account Contention Problem in Double-Entry Ledgers',
            bullets: [
              'Every single payment credits `acct_platform_fees` and debits `acct_psp_clearing`. If you maintain a single live `balance` row on `acct_platform_fees` with `SELECT FOR UPDATE`, all 10,000 TPS serialize on ONE row lock!',
              'Fix 1 (Append-Only Ledger): Insert ledger entry rows without locking a summary row; compute system-account balances asynchronously via streaming/batch rollups.',
              'Fix 2 (Sub-Account Sharding): Shard hot internal clearing/fee accounts into `K = 64` sub-accounts (`acct_platform_fees#0..63`) hashed by `tx_id`, summing all 64 shards on balance queries.'
            ]
          },
          {
            title: 'Three-Way Automated Reconciliation (T+1 / Continuous)',
            bullets: [
              'Compare three independent sources of truth: (1) Internal Double-Entry Ledger, (2) PSP Settlement Files (CSV/ISO-20022), and (3) Actual Bank Statement Wires.',
              'Classify discrepancies automatically: Timing Differences (in-flight T+1), Missing Webhooks (auto-heal by querying PSP status API), or True Mismatches (amount/fee discrepancy → page Finance Ops + freeze suspicious payouts).'
            ]
          },
          {
            title: 'Multi-PSP Smart Routing & Resilience',
            bullets: [
              'Large merchants integrate multiple PSPs (e.g., Stripe + Adyen + Braintree). A Payment Router dynamically selects the PSP per BIN (card issuer), country, and currency to maximize Authorization Acceptance Rate (even +1% auth rate = millions in revenue) while automatically circuit-breaking and failing over if one PSP’s error rate spikes.'
            ]
          }
        ],
        callout: {
          type: 'tip',
          title: 'Staff Signal: Exactly-Once End-to-End Is a Myth — Design for Idempotent At-Least-Once + Reconciliation',
          text: 'Per DDIA Ch. 11, true distributed exactly-once across an external bank is impossible. You achieve *effectively-once* money movement by combining: (1) end-to-end Idempotency Keys, (2) atomic local ACID state machines + Outbox, and (3) automated three-way Reconciliation to catch and heal any residual external drift.'
        }
      }
    },

    designPattern: {
      patternName: 'Idempotent Recovery-Point State Machine + Append-Only Double-Entry Ledger',
      category: 'Financial Consistency, Exactly-Once Effect & Distributed Transaction Pattern',
      context:
        'A payment platform coordinates unreliable external banking/card networks with internal accounting, merchant payouts, and webhooks where duplicate charges or lost funds are unacceptable.',
      problem:
        'How do you guarantee effectively-once money movement, full auditability, and high concurrency when networks drop packets, clients double-click, and external banks take seconds or days to settle?',
      forces: [
        'Safety vs. Availability: Never double-charge under retries, yet remain available when one PSP degrades.',
        'ACID Isolation vs. Latency: External bank RPCs take 500 ms–5 s and must never hold DB row locks.',
        'Auditability vs. Concurrency: Double-entry ledgers must sum to zero without serializing all writes on a single hot platform-fee account.',
        'Security (PCI-DSS) vs. Feature Velocity: Raw card data must be strictly isolated from general microservices.'
      ],
      solution:
        'Enforce client-generated Idempotency Keys backed by unique constraints and atomic recovery-point phases (keeping external PSP RPCs outside DB transactions), record all value movement in an append-only integer double-entry ledger paired with a Transactional Outbox for webhooks, isolate raw PANs in a tokenized PCI Vault, and continuously verify external reality via automated three-way reconciliation.',
      consequences: {
        benefits: [
          'Zero double-charges across client retries, timeouts, and pod crashes.',
          'Complete cryptographic/financial audit trail (`SUM(entries) == 0`) with effortless point-in-time balance reconstruction.',
          'Clean separation between internal ACID commits and unreliable external webhooks/PSPs.'
        ],
        liabilities: [
          'Higher engineering complexity for recovery-point state machines and outbox relays.',
          'Hot internal clearing/revenue accounts require sub-account sharding or async balance materialization.',
          'Requires dedicated Reconciliation pipelines and operational tooling for exception handling.'
        ]
      },
      antiPatterns: [
        {
          name: 'Holding a Postgres Transaction Open During an External PSP HTTP Call',
          desc: 'Exhausts DB connections and locks rows for seconds; a brief PSP slowdown cascades into a total platform outage.'
        },
        {
          name: 'Storing Money as `FLOAT` / `DOUBLE`',
          desc: 'Binary floating-point rounding errors silently break ledger invariants (`0.1 + 0.2 != 0.3`). Always use integer minor units.'
        },
        {
          name: 'Single Mutable `balance` Column Without a Ledger',
          desc: 'Impossible to audit discrepancies, trace partial refunds, or reconcile against bank settlement files.'
        }
      ],
      realWorldExamples: [
        'Stripe: Atomic idempotency keys with recovery points, Ledger (append-only double-entry), and PCI-isolated card tokenization.',
        'Uber Payments: Double-entry ledger + asynchronous multi-PSP orchestration handling global currencies and driver payouts.',
        'Square / Block: Books — immutable double-entry ledger service built on Google Cloud Spanner for global consistency.'
      ]
    },

    simulatorPatterns: [
      {
        id: 'idempotent-payin',
        name: 'Idempotent Pay-In + Recovery Points',
        bestFor: 'Zero double-charge card checkout under flaky networks',
        nodes: {
          app: 'Payment Orchestrator',
          cache: 'PCI Card Vault + Risk',
          db: 'ACID Postgres + PSP'
        },
        steps: [
          'Browser tokenizes card directly in PCI Vault (`tok_123`) and sends `POST /charges` with `Idempotency-Key: uuid-1`.',
          'Short TXN #1: Insert `idempotency_key` (`UNIQUE`) and `payment_intent` (`PROCESSING`); commit immediately.',
          'Outside TXN: Call external PSP forwarding `uuid-1` (safe to retry on timeout with same key).',
          'Short TXN #2: Update intent to `SUCCEEDED`, insert balanced double-entry ledger rows + `outbox_events`, and cache response.'
        ],
        tradeoff: 'Zero double-charges and zero long-held DB locks. Downside: Requires careful state-machine transitions and sweeper for stuck `PROCESSING` rows.'
      },
      {
        id: 'transactional-outbox-webhook',
        name: 'Transactional Outbox → Merchant Webhooks',
        bestFor: 'Guaranteed at-least-once merchant notifications without dual-write loss',
        nodes: {
          app: 'Debezium Relay + Webhook Worker',
          cache: 'Kafka Event Bus',
          db: 'Postgres Outbox Table'
        },
        steps: [
          'Payment commit writes `payment.succeeded` into `outbox_events` in the same ACID DB transaction.',
          'Debezium tails Postgres WAL and publishes the event reliably to Kafka.',
          'Webhook Worker signs payload with HMAC-SHA256 (`Stripe-Signature`) and POSTs to merchant endpoint with exponential backoff.',
          'Merchant verifies HMAC signature and deduplicates by `event_id` so retries are harmless.'
        ],
        tradeoff: 'Eliminates lost webhooks on pod crashes. Downside: At-least-once delivery means merchants must handle duplicate webhook events idempotently.'
      },
      {
        id: 'three-way-recon',
        name: 'Automated Three-Way Reconciliation',
        bestFor: 'Detecting bank drift, missed webhooks & settlement discrepancies',
        nodes: {
          app: 'Reconciliation Batch/Stream Engine',
          cache: 'Mismatch Alert Queue',
          db: 'Ledger + PSP Files + Bank Feeds'
        },
        steps: [
          'Nightly (or hourly) ingest PSP settlement files and bank wire statements into a staging table.',
          'Join against Internal Double-Entry Ledger by `(psp_tx_id, amount_cents, currency)`.',
          'Auto-classify timing lags (T+1 settlement) vs missed webhooks (auto-query PSP API to heal state).',
          'Page Finance Ops with exact ledger diffs for any unexplained penny mismatch before releasing merchant payouts.'
        ],
        tradeoff: 'Catches 100% of external banking/network edge cases. Downside: Adds operational pipeline and T+1 settlement lag handling.'
      }
    ],

    tradeoffMatrix: [
      {
        strategy: 'Single Mutable Balance Column',
        readLatency: 'Fastest (1 row read)',
        writeLatency: 'High lock contention on hot accounts',
        consistency: 'Fragile (no audit trail)',
        durability: 'Medium (hard to debug drift)',
        bestUseCase: 'Toy apps only — avoid for real money'
      },
      {
        strategy: 'Append-Only Double-Entry Ledger',
        readLatency: 'Fast with cached/materialized balance',
        writeLatency: 'Fast (append-only inserts)',
        consistency: 'Strong ACID (`SUM == 0` invariant)',
        durability: 'Highest (immutable audit trail)',
        bestUseCase: 'All production payment & fintech systems (Stripe, Square)'
      },
      {
        strategy: 'Sub-Account Sharded Ledger',
        readLatency: 'Fast (sum K=64 shards)',
        writeLatency: 'Fastest (64x concurrency on hot accounts)',
        consistency: 'Strong ACID per shard',
        durability: 'Highest',
        bestUseCase: 'High-TPS system accounts (platform fees, PSP clearing)'
      }
    ],

    capacityMath: {
      scenario: 'Interview Sizing: Payment Gateway Processing 10 Million Transactions/Day (Global E-Commerce)',
      steps: [
        '1. Average Payment TPS: 10,000,000 / 86,400 s ≈ 116 TPS average.',
        '2. Peak TPS (Black Friday / flash sales = 20x–30x avg): ~2,500–3,500 TPS — very achievable on sharded PostgreSQL/CockroachDB (the bottleneck is external PSP latency, not raw QPS!).',
        '3. Double-Entry Ledger Growth: 10M tx/day × ~3 ledger entries/tx = 30M rows/day × 200 bytes ≈ 6 GB/day ≈ 2.2 TB/year (easily partitioned by month/date and archived to cold storage after 1 year).',
        '4. Idempotency Key Store: Retain keys for 24–72 hours → 30M active keys × 2 KB cached response ≈ 60 GB (fits comfortably on SSD-backed Postgres/Redis with TTL expiry).',
        '5. Connection Pool Sizing: At 3,000 TPS peak with 1s external PSP latency, if you held DB connections open during PSP calls you would need 3,000+ DB connections (instant crash!). Keeping DB TXNs short (~5 ms) needs only `3000 × 0.005 = 15` active DB connections!'
      ]
    },

    interviewPlaybook: {
      scripts: [
        {
          level: 'Junior Bar',
          prompt: 'How do you prevent a customer from being charged twice if they double-click Pay or their Wi-Fi drops?',
          answer:
            '"The client generates a UUID `Idempotency-Key` per checkout attempt and sends it in the header. My API inserts that key into a `UNIQUE` Postgres table before calling the PSP, and forwards the exact same key to the PSP. If a retry arrives, I either return `409 In Progress` or replay the saved original response without charging again."'
        },
        {
          level: 'Senior Bar',
          prompt: 'How do you structure the database for accounting, and what happens if your server crashes right after the bank approves the charge?',
          answer:
            '"I use an append-only Double-Entry Ledger storing integer cents where every transaction’s debits and credits sum to zero inside one ACID transaction, paired with a Transactional Outbox for merchant webhooks. To handle crashes without holding DB locks across external bank RPCs, I split execution into short atomic recovery-point transactions (`PROCESSING` → external PSP call → `SUCCEEDED` + Ledger + Outbox), with a background sweeper querying the PSP by idempotency key for any payment stuck in `PROCESSING`."'
        },
        {
          level: 'Staff Bar',
          prompt: 'At 5,000 TPS on Black Friday, our platform-fee account row lock is bottlenecking Postgres, and 0.05% of PSP webhooks are arriving out of order or missing. How do you solve both?',
          answer:
            '"For hot internal clearing/fee accounts, I eliminate row-lock serialization by keeping ledger writes purely append-only and sharding hot system accounts into `K = 64` sub-accounts (`acct_fees#0..63`) hashed by `tx_id`, rolling up balances asynchronously. For missing/out-of-order webhooks, I enforce monotonic state transitions (`if current_state < incoming_state`) and run continuous three-way Reconciliation joining our Ledger against PSP settlement files and bank feeds to auto-heal missed webhooks and alert on any real penny drift."'
        }
      ],
      traps: [
        {
          question: 'Trap 1: "Why not just use a Redis lock for Idempotency Keys?"',
          answer:
            'Redis is in-memory and can lose recent keys on failover or eviction — risking a real double-charge! Idempotency keys for money movement MUST be persisted in an ACID durable database (Postgres/Spanner) in the same transaction as the payment intent.'
        },
        {
          question: 'Trap 2: "Should we store `$19.99` as a `DECIMAL` or `FLOAT`?"',
          answer:
            'Never `FLOAT` (binary rounding bugs). Store integer minor units (`BIGINT amount_cents = 1999` + `CHAR(3) currency = "USD"`), or fixed-precision `NUMERIC/DECIMAL` for sub-cent FX rates.'
        },
        {
          question: 'Trap 3: "If a payment fails due to insufficient funds, should the user reuse the same Idempotency Key when they enter a new card?"',
          answer:
            'No! Idempotency keys identify one specific *intent/parameters*. If the request body changes (new card or amount), reject with `422 Unprocessable Entity` and require the client to generate a fresh Idempotency Key for the new attempt.'
        }
      ]
    },

    githubRepos: [
      {
        name: 'tigerbeetle/tigerbeetle',
        url: 'https://github.com/tigerbeetle/tigerbeetle',
        tag: 'Financial Ledger DB',
        description: 'High-performance distributed double-entry financial accounting database engineered for strict serializability and 1M+ TPS.'
      },
      {
        name: 'juspay/hyperswitch',
        url: 'https://github.com/juspay/hyperswitch',
        tag: 'Payment Orchestrator',
        description: 'Open-source Rust payment switch illustrating multi-PSP routing, idempotency, PCI vaults, and failover.'
      },
      {
        name: 'formancehq/ledger',
        url: 'https://github.com/formancehq/ledger',
        tag: 'Double-Entry Ledger',
        description: 'Programmable immutable double-entry ledger engine with transaction metadata and reconciliation support.'
      }
    ],

    drills: [
      {
        id: 'drill-pay-1',
        difficulty: 'Junior → Senior',
        title: 'Drill 1: Write the Double-Entry Ledger Rows for a Marketplace Order + Partial Refund',
        prompt:
          'A buyer pays $100 on a marketplace (Stripe takes $3 processing fee, Marketplace takes $7 commission, Seller gets $90). Later, the buyer gets a $20 partial refund (Marketplace waives $2 commission, Seller covers $18). Write the exact append-only ledger entries proving `SUM == 0` at every step.',
        hints: [
          'Remember: never mutate or delete the original rows!',
          'Debits are positive (`+`), Credits are negative (`-`), or vice versa — pick one convention and verify every transaction sums to 0.'
        ],
        solution:
          'TX1 (Capture $100):\n• `psp_clearing`: +10000\n• `psp_fee_expense`: -300 (or tracked separately on settlement)\n• `platform_revenue`: -700\n• `seller_payable`: -9000\nSum = +10000 - 300 - 700 - 9000 = 0.\n\nTX2 (Partial Refund $20 — brand new rows):\n• `psp_clearing`: -2000\n• `platform_revenue`: +200\n• `seller_payable`: +1800\nSum = -2000 + 200 + 1800 = 0.\nNet Seller Payable = $72.00, fully auditable!'
      },
      {
        id: 'drill-pay-2',
        difficulty: 'Senior',
        title: 'Drill 2: Recover From a Crash Right After External PSP Success',
        prompt:
          'Your payment pod executes `psp.charge(idempotency_key="k1")`, Visa approves $500, and 2 milliseconds later your pod gets OOM-killed before updating Postgres. Walk through how the system recovers cleanly without double-charging.',
        hints: [
          'What state was persisted in Postgres BEFORE the external PSP call?',
          'How do both client retries and a background reconciliation sweeper resolve `PROCESSING` rows?'
        ],
        solution:
          '1. Before calling Visa, Short TXN #1 committed `payment_intent(status="PROCESSING", idempotency_key="k1")`.\n2. When the client retries with `k1` (or when the 30-second background sweeper scans stale `PROCESSING` intents), it calls `psp.charge(idempotency_key="k1")` or `psp.getStatus("k1")`. Because Visa recognizes `k1`, Visa returns the original `$500 APPROVED` result without charging again!\n3. Short TXN #2 advances `PROCESSING → SUCCEEDED`, writes the balanced ledger rows + Outbox event, and returns `200 OK`.'
      },
      {
        id: 'drill-pay-3',
        difficulty: 'Staff',
        title: 'Drill 3: Unblock a Hot Platform Clearing Account at 5,000 TPS',
        prompt:
          'Every payment transaction updates `accounts.balance` for `acct_stripe_clearing`. During a flash sale at 5,000 TPS, Postgres lock waits spike to 8 seconds and payments time out. Redesign the ledger write path.',
        hints: [
          'Why is `UPDATE accounts SET balance = balance + ...` serializing all 5,000 TPS?',
          'Combine append-only entries with sub-account sharding.'
        ],
        solution:
          '1. Remove synchronous `UPDATE accounts SET balance = ...` on system clearing/fee accounts completely — make ledger writes purely append-only `INSERT INTO ledger_entries` (zero row-lock contention!).\n2. If real-time balance checks ARE required on a hot account, shard it into `K = 64` sub-accounts (`acct_stripe_clearing#0..63`) hashed by `tx_id % 64`, spreading lock contention 64x and summing all 64 shards when reading the clearing total.'
      }
    ],

    ankiDeck: [
      {
        id: 'anki-pay-1',
        level: 'Intern',
        tag: 'Must Remember · Precision',
        front: 'Why must payment systems store money as integer minor units (e.g., cents) instead of floating-point numbers?',
        back: 'IEEE-754 floats suffer binary rounding errors (`0.1 + 0.2 = 0.30000000000000004`), which silently break accounting invariants. Always store `BIGINT` minor units + ISO-4217 currency code.'
      },
      {
        id: 'anki-pay-2',
        level: 'Junior',
        tag: 'Must Remember · Idempotency',
        front: 'How do Idempotency Keys prevent double-charging under network timeouts and retries?',
        back: 'Clients send a unique UUID `Idempotency-Key` persisted with a `UNIQUE` DB constraint and forwarded to the external PSP. Retries with the same key return the saved original result (or `409 In Progress`) instead of creating a second charge.'
      },
      {
        id: 'anki-pay-3',
        level: 'Senior',
        tag: 'Must Remember · Concurrency',
        front: 'Why must you NEVER hold a database transaction open across an external PSP/bank HTTP call?',
        back: 'External bank RPCs take 500 ms–10 s. Holding DB locks/connections open during RPCs exhausts the DB connection pool during any PSP slowdown. Use short atomic recovery-point TXNs before and after the RPC.'
      },
      {
        id: 'anki-pay-4',
        level: 'Senior',
        tag: 'Must Remember · Ledger',
        front: 'What is the core invariant of a Double-Entry Immutable Ledger?',
        back: 'Every transaction appends 2+ immutable entries whose signed amounts sum to exact zero (`SUM(debits) + SUM(credits) == 0`). Mistakes/refunds are never `UPDATE`d — they append new reversing entries.'
      },
      {
        id: 'anki-pay-5',
        level: 'Staff',
        tag: 'Must Remember · Reliability',
        front: 'What is Three-Way Reconciliation and why is it mandatory even with ACID transactions?',
        back: 'Automated comparison of (1) Internal Ledger, (2) PSP Settlement Files, and (3) Bank Statements. Because distributed exactly-once across external banks is impossible, reconciliation catches missed webhooks, bank errors, and settlement drift.'
      }
    ],

    quiz: [
      {
        id: 'q-pay-1',
        level: 'Junior',
        question: 'A client sends `POST /charges` with `Idempotency-Key: abc-123` for `$50`, and later accidentally reuses `abc-123` with `$75`. What should the API return?',
        options: [
          'Charge `$75` as a new payment',
          'Return `422 Unprocessable Entity` (parameter mismatch error) because the key was reused with different parameters',
          'Charge the difference (`$25`)',
          'Silently return the `$50` response'
        ],
        correctIndex: 1,
        explanation: 'Comparing the request payload hash against the stored idempotency record catches client bugs where a key is reused with different parameters, returning `422` safely.'
      },
      {
        id: 'q-pay-2',
        level: 'Senior',
        question: 'How do you guarantee a merchant webhook is never lost if your payment server crashes right after committing `SUCCEEDED` in PostgreSQL?',
        options: [
          'Send the webhook first, then commit to Postgres',
          'Write the `payment.succeeded` event into a Transactional Outbox table inside the exact same Postgres ACID transaction, and relay it via CDC/Debezium',
          'Use UDP instead of TCP',
          'Disable retries on the webhook worker'
        ],
        correctIndex: 1,
        explanation: 'The Transactional Outbox pattern makes the DB commit and event publication atomic, eliminating the dual-write crash window.'
      },
      {
        id: 'q-pay-3',
        level: 'Senior',
        question: 'Why does Stripe have the browser send raw credit card numbers directly to a separate PCI Card Vault (Elements iframe) instead of the merchant’s backend?',
        options: [
          'To make the JSON payload smaller',
          'To keep raw card numbers (PAN) strictly isolated inside a PCI-DSS audited enclave so general app servers only handle opaque tokens',
          'Because merchant backends cannot speak HTTPS',
          'To bypass idempotency checks'
        ],
        correctIndex: 1,
        explanation: 'Tokenizing raw PANs directly in a PCI-DSS Card Vault drastically shrinks compliance scope and prevents sensitive card numbers from leaking into application logs or databases.'
      },
      {
        id: 'q-pay-4',
        level: 'Staff',
        question: 'At 5,000 TPS, every payment credits `acct_platform_fees`, causing severe row-lock contention on that account’s balance row. What is the best architectural fix?',
        options: [
          'Switch the database to `READ UNCOMMITTED` isolation',
          'Make ledger entries append-only (no synchronous balance-row lock) and/or shard hot system accounts into `K` sub-accounts (`acct_fees#0..K-1`)',
          'Cache the balance in the browser',
          'Drop double-entry accounting'
        ],
        correctIndex: 1,
        explanation: 'Append-only ledger inserts avoid row-lock serialization, and sub-account sharding spreads hot system-account contention across `K` independent shards.'
      }
    ],

    ste100: {
      definedTerms: [
        { term: 'Idempotency Key', definition: 'A client-generated unique token that ensures retried requests execute only once.' },
        { term: 'Double-Entry Ledger', definition: 'An append-only accounting log where every transaction has equal debit and credit totals.' },
        { term: 'Minor Units', definition: 'Exact integer currency amounts, such as cents, used to avoid floating-point rounding errors.' },
        { term: 'PSP (Payment Service Provider)', definition: 'An external processor or card network that authorizes and settles money movement.' },
        { term: 'PCI Vault', definition: 'An isolated, audited enclave that stores raw card numbers and returns opaque tokens.' },
        { term: 'Transactional Outbox', definition: 'A database table written in the same ACID transaction as state changes to guarantee event delivery.' },
        { term: 'Reconciliation', definition: 'An automated check that compares internal ledger records against external bank settlement files.' }
      ],
      pass1: {
        title: 'Core Function of a Payment System',
        summary: 'A payment system moves money safely with zero double charges. It records every balance change in an immutable double-entry ledger.',
        sections: [
          {
            heading: 'Why Payment Systems Require Strict Rules',
            text: 'Social apps tolerate lost likes or duplicate posts. A payment system cannot lose money or charge a customer twice. Every write must be atomic, auditable, and repeatable.'
          },
          {
            heading: 'Basic Payment Flow Procedure',
            steps: [
              'The browser sends raw card details directly to the PCI Vault and receives a token.',
              'The merchant backend sends a charge request with the token and an Idempotency Key.',
              'The Payment Service checks the Idempotency Key to prevent duplicate execution.',
              'The Payment Service sends the charge to the external PSP.',
              'The Payment Service writes balanced debit and credit rows to the Double-Entry Ledger.',
              'The system sends a signed webhook to notify the merchant.'
            ]
          },
          {
            heading: 'Core Limits',
            rules: [
              'Store all monetary amounts as integer minor units (such as 1999 for $19.99). Never use floats.',
              'Never update or delete ledger rows. Fix mistakes with a new reversing entry.',
              'Keep raw credit card numbers out of application servers, logs, and general databases.'
            ]
          }
        ]
      },
      pass2: {
        title: 'Idempotency, Recovery Points, and Outbox Reliability',
        summary: 'Use atomic recovery points to survive crashes mid-payment. Guarantee webhook delivery with a transactional outbox.',
        sections: [
          {
            heading: 'Atomic Recovery-Point Procedure',
            steps: [
              'Insert the Idempotency Key row with status IN_PROGRESS inside an ACID transaction.',
              'If the key exists and is complete, return the stored HTTP response immediately.',
              'If the key exists and is in progress, return HTTP 409 Conflict so the client retries later.',
              'Call the external PSP using the same Idempotency Key.',
              'Commit the ledger entries, final payment status, and outbox webhook event in one database transaction.'
            ]
          },
          {
            heading: 'Production Reliability Patterns',
            rules: [
              'Transactional Outbox: Relay worker reads committed outbox rows and delivers webhooks with exponential backoff.',
              'Webhook Signatures: Sign every webhook payload with HMAC so merchants verify authenticity and reject replays.',
              'Unknown PSP Timeout: When a PSP call times out, mark the payment PENDING and query the PSP status asynchronously.',
              'PCI Isolation: Serve card inputs from a separate PCI-audited iframe so merchant backends never touch raw card numbers.'
            ]
          }
        ]
      },
      pass3: {
        title: 'Interview Design and Sizing Procedure',
        summary: 'Prioritize correctness over raw throughput. Explain idempotency, double-entry accounting, and crash recovery clearly.',
        sections: [
          {
            heading: 'Whiteboard Checklist',
            steps: [
              'Clarify payment volume, supported methods, and synchronous vs asynchronous flows.',
              'Draw the PCI Vault, Payment API, Payment Executor, Double-Entry Ledger, and Webhook Relay.',
              'Show the exact schema for idempotency keys and double-entry journal lines.',
              'Trace what happens if the server crashes right after the PSP charges the card.',
              'Explain how nightly or continuous reconciliation catches external bank mismatches.'
            ]
          },
          {
            heading: 'Clear Tradeoff Statements',
            rules: [
              'State database choice: "Use a strongly consistent ACID relational database for payments and ledgers."',
              'State retry safety: "Require client-generated idempotency keys on every mutating payment endpoint."',
              'State webhook delivery: "Guarantee at-least-once webhook delivery and require merchants to handle duplicates."'
            ]
          }
        ]
      },
      pass4: {
        title: 'Hot-Account Contention, Reconciliation, and Multi-PSP Routing',
        summary: 'At high TPS, eliminate hot-row locks in the ledger, automate three-way reconciliation, and route around PSP outages.',
        sections: [
          {
            heading: 'Eliminating Hot-Account Contention',
            rules: [
              'Do not update one shared platform-fee balance row synchronously on every payment.',
              'Append immutable ledger lines without locking a central balance row.',
              'Shard hot system accounts into K sub-accounts and sum them asynchronously for reporting.'
            ]
          },
          {
            heading: 'Three-Way Reconciliation and Multi-PSP Resilience',
            rules: [
              'Run automated three-way reconciliation comparing internal orders, internal ledger entries, and external PSP settlement files.',
              'Alert immediately on any penny mismatch and quarantine affected payouts until resolved.',
              'Route traffic across multiple PSPs dynamically based on live approval rates, fees, and latency.'
            ]
          },
          {
            heading: 'When Not to Build Custom Payment Rails',
            rules: [
              'Do not build an internal PCI card vault if a managed PSP tokenization flow meets business needs.',
              'Do not use eventual consistency or cache-aside for account balances that gate fund transfers.'
            ]
          }
        ]
      }
    }
  },

  'case-ticket-booking': {
    id: 'case-ticket-booking',
    category: '8. End-to-End Interview Case Studies',
    title: 'Design Ticket Booking / Flash Sale (Ticketmaster)',
    subtitle:
      'Architect zero-oversell seat reservation under extreme Taylor Swift-scale thundering herds (10M users fighting for 50k seats): Virtual Waiting Rooms, short-TTL seat holds, pessimistic vs optimistic locking, and anti-bot fairness.',
    readingTime: '26 min',
    sources: [
      'Alex Xu & Sahn Lam — System Design Interview (Ticketmaster / Flash Sale)',
      'Cloudflare Engineering Blog — Waiting Room & Edge Queueing Architecture',
      'DDIA Ch. 7 & 9 — Pessimistic vs Optimistic Locking, Leases & Isolation Levels'
    ],
    goals: [
      {
        label: 'Understand',
        text: 'Why Ticketmaster has two completely different modes: normal browsing (99% read-heavy) vs. on-sale drops (extreme write contention on identical rows).'
      },
      {
        label: 'Talk Tradeoffs',
        text: 'Compare Pessimistic Locking (`SELECT FOR UPDATE`), Optimistic Locking (`version`), and Distributed Redis Leases for temporary 10-minute seat holds.'
      },
      {
        label: 'Pass Interviews',
        text: 'Design a Virtual Waiting Room (edge admission queue) to absorb 10M users, guarantee zero double-booking of Seat A12, and handle abandoned checkouts cleanly.'
      },
      {
        label: 'Apply in Production',
        text: 'Prevent inventory deadlocks on multi-seat purchases, defeat scalper bots at the edge, and decouple slow payment processing from hot seat-map reads.'
      }
    ],

    levels: {
      layman: {
        headline: 'A Velvet Rope Outside the Stadium + a 10-Minute Shopping Cart Timer',
        analogy:
          'When Taylor Swift tickets go on sale, 2 million fans try to rush through the exact same stadium door at 10:00:00 AM. If you let everyone in at once, the doors collapse and 500 people grab Seat A12 simultaneously. Instead, you put a velvet rope outside (Virtual Waiting Room) that lets 5,000 fans in per minute, and once you pick Seat A12, a bouncer holds it exclusively for you for 10 minutes while you pay.',
        sections: [
          {
            title: 'The 2 Hard Problems of Flash-Sale Ticket Booking',
            bullets: [
              '1. Extreme Traffic Spike (1000x Normal): Normal traffic is quiet browsing; at 10:00 AM on-sale, millions of users and scalper bots hammer the exact same event simultaneously.',
              '2. Zero Double-Booking + Abandoned Carts: Two people can NEVER buy Seat A12. Yet if someone selects Seat A12 and closes their laptop without paying, that seat must automatically go back on sale after 10 minutes.'
            ]
          },
          {
            title: 'Why Holding a Seat Is Different From Buying It',
            body: 'Payment takes 30–180 seconds (typing credit card, 3DS verification). You cannot freeze the database for 3 minutes while someone hunts for their wallet! So booking is ALWAYS a two-step dance: (1) Instant Temporary Hold (TTL = 10 min), then (2) Durable Confirm on Payment Success.'
          }
        ],
        callout: {
          type: 'tip',
          title: 'One-Sentence Mental Model',
          text: 'Flash-sale ticketing is an edge-level traffic shaper (Virtual Waiting Room) protecting a strongly consistent two-phase reservation system (TTL Seat Hold → Atomic Payment Confirm).'
        }
      },

      intern: {
        headline: 'Seat States, Two-Step Reservation & Read/Write Separation',
        analogy:
          'Think of every seat in a stadium as a 3-state traffic light: `AVAILABLE` (green) → `HELD` with an expiration timer (yellow) → `BOOKED` permanently (red).',
        sections: [
          {
            title: 'Core Entities & State Machine',
            bullets: [
              'Event & Venue Metadata (Read-Heavy, Cacheable): Event name, date, venue seat map layout SVG/JSON — served from CDN + Redis with >99% hit ratio.',
              'Seat Inventory (`event_id`, `seat_id`, `status`, `hold_user_id`, `hold_expires_at`, `version`): The strongly consistent source of truth.',
              'State Transitions: `AVAILABLE → HELD (expires_at = now + 10m) → BOOKED` (on payment) OR `HELD → AVAILABLE` (on cancel or timeout).'
            ]
          },
          {
            title: 'Why Seat-Map Reads Tolerate 1–2 Seconds of Staleness',
            bullets: [
              'Showing a stadium map to 100,000 browsing fans does NOT need real-time Postgres queries on every refresh.',
              'Serve the seat availability bitmap from Redis/CDN cached for 1–3 seconds. If a fan clicks a seat that was JUST grabbed 500 ms ago, the strongly consistent Hold API cleanly returns `409 Seat Already Taken` and refreshes the map.'
            ]
          }
        ],
        code: `// Two-Step Seat Hold & Confirm Flow (Intern/Junior Level)
// Step 1: Atomic Temporary Hold (10-minute lease)
async function holdSeats(eventId, seatIds, userId) {
  // Always sort seatIds to prevent deadlocks when two users grab overlapping seats!
  const sorted = [...seatIds].sort();
  return db.transaction(async (tx) => {
    const updated = await tx.query(
      \`UPDATE event_seats
       SET status = 'HELD', hold_user_id = $1, hold_expires_at = now() + interval '10 minutes'
       WHERE event_id = $2 AND seat_id = ANY($3)
         AND (status = 'AVAILABLE' OR (status = 'HELD' AND hold_expires_at < now()))
       RETURNING seat_id\`,
      [userId, eventId, sorted]
    );
    if (updated.rowCount !== sorted.length) {
      throw new Http409('One or more seats are no longer available'); // rolls back ALL seats
    }
    return createPendingBooking(tx, eventId, sorted, userId);
  });
}`,
        callout: {
          type: 'ddia',
          title: 'Notice the `hold_expires_at < now()` Clause!',
          text: 'Never rely ONLY on a background cron job to release expired holds — if the cron lags by 30 seconds, expired seats stay stuck. Checking `(status = "AVAILABLE" OR (status = "HELD" AND hold_expires_at < now()))` inside the SQL `UPDATE` makes expiration lazy, instant, and self-healing!'
        }
      },

      junior: {
        headline: 'Pessimistic vs Optimistic Locking vs Redis Leases (Core Interview Tradeoff)',
        analogy:
          'When 10,000 fans click Seat A12 at the same millisecond, how should the database decide the winner without crashing or deadlocking?',
        sections: [
          {
            title: 'Comparing the 3 Seat-Locking Mechanisms',
            bullets: [
              '1. Pessimistic Locking (`SELECT ... FOR UPDATE SKIP LOCKED` or atomic conditional `UPDATE`): Database locks the exact seat row(s) during the short transaction. Zero overselling, clean rollback on multi-seat holds. Watch out for deadlocks — ALWAYS sort `seat_id`s before locking!',
              '2. Optimistic Concurrency (`WHERE version = $expected`): Great for low contention, terrible during a flash sale — 9,999 of 10,000 concurrent users fail and retry in a storm, wasting massive DB CPU.',
              '3. Redis Distributed Lease (`SET seat:{e}:{s} {user} NX EX 600` via Lua script): Ultra-fast (< 1 ms) and absorbs massive contention in RAM, protecting Postgres! Still must persist the final `BOOKED` state durably in Postgres on payment.'
            ]
          },
          {
            title: 'Preventing Multi-Seat Deadlocks',
            body: 'Suppose User 1 tries to lock `[Seat A1, Seat A2]` while User 2 tries to lock `[Seat A2, Seat A1]`. User 1 locks A1, User 2 locks A2, and both wait forever (deadlock!). Enforcing a canonical lock order (`seatIds.sort()`) mathematically eliminates circular wait deadlocks.'
          }
        ],
        callout: {
          type: 'warn',
          title: 'Classic Interview Trap: Using Only Redis Without Postgres Durability',
          text: 'If a Redis primary crashes before replicating a `HELD` key to its replica, the replica promotes without the lock — allowing User B to hold Seat A12 while User A is halfway through Stripe checkout! Always enforce a final `UNIQUE (event_id, seat_id)` constraint in Postgres on `BOOKED` commit so double-booking is mathematically impossible.'
        }
      },

      senior: {
        headline: 'Virtual Waiting Room (Edge Queue), General Admission vs Assigned Seats & Payment Races',
        analogy:
          'Even the fastest Postgres cluster in the world cannot survive 5 million users hitting `/hold-seat` in the same second. You must throttle demand BEFORE it ever touches your booking database.',
        sections: [
          {
            title: 'Virtual Waiting Room (Queue-it / Cloudflare Waiting Room)',
            bullets: [
              'Before 10:00 AM, fans enter a lightweight edge-hosted Waiting Room (static CDN page + WebSocket/SSE polling).',
              'At 10:00:00 AM, everyone in the pre-sale lobby gets a cryptographically randomized queue position (fairness against sub-millisecond bot timing); late arrivals join the tail of a FIFO queue.',
              'An Admission Controller drains the queue at a controlled rate matching backend capacity (e.g., 2,000 users/sec), issuing a short-lived HMAC-signed `admission_token` (JWT valid for 15 min).',
              'API Gateway rejects any `/seats` or `/hold` request lacking a valid `admission_token` at the edge — keeping Postgres CPU calm at 40% even during a 10M-user Taylor Swift drop!'
            ]
          },
          {
            title: 'Assigned Seating vs. General Admission (Flash Sale Inventory)',
            bullets: [
              'Assigned Seating (Concerts, Flights): Users pick specific seats (`Section 101, Row B, Seat 4`). Contention is spread across 50,000 distinct seat rows, so row-level locking in Postgres or per-seat Redis Lua scripts scales cleanly.',
              'General Admission / Sneaker Drops (1 SKU, 50,000 identical tickets): ALL 50,000 writes hit ONE single inventory counter row! A single Postgres row caps at ~1k–2k TPS. Solve by: (a) atomic Redis Lua `DECR` pre-allocation, OR (b) sharding the SKU counter into `K = 100` buckets (`ga_stock#0..99`, 500 tickets each) in Postgres so 100 transactions commit in parallel!'
            ]
          },
          {
            title: 'The Edge Case: Payment Succeeds 2 Seconds AFTER the 10-Minute Hold Expired',
            bullets: [
              'Never let a race condition charge a user AND give their seat to someone else!',
              '1. Give the backend hold a 1–2 minute grace buffer beyond the UI countdown (UI shows 8:00, backend holds for 10:00) and refuse new payment attempts once < 60s remain.',
              '2. On payment webhook/confirm, atomically check `WHERE status = "HELD" AND hold_user_id = $u`. If the seat was already re-assigned to someone else (extreme edge case), immediately trigger an automatic Stripe refund + apology alert rather than silently double-booking.'
            ]
          }
        ],
        code: `// Atomic Multi-Seat Hold in Redis Lua (High-Contention Protection Layer)
-- KEYS = ["seat:ev99:A1", "seat:ev99:A2"]
-- ARGV[1] = userId, ARGV[2] = ttlSeconds (600)
for i = 1, #KEYS do
  local holder = redis.call("GET", KEYS[i])
  if holder and holder ~= ARGV[1] then
    return 0 -- At least one seat is already held/booked!
  end
end
for i = 1, #KEYS do
  redis.call("SET", KEYS[i], ARGV[1], "EX", tonumber(ARGV[2]))
end
return 1 -- All seats atomically held for 10 minutes`,
        callout: {
          type: 'ddia',
          title: 'DDIA Insight: Fencing & Final Source-of-Truth Constraint',
          text: 'Redis holds act as a blazing-fast shock absorber, NOT the sole correctness guarantee. Always back final ticket issuance with a Postgres `UNIQUE (event_id, seat_id)` constraint on `confirmed_tickets` — giving you Redis-level throughput with strict relational serializability.'
        }
      },

      staff: {
        headline: 'Anti-Bot Defense, Shard Isolation for Mega-Events & Seat-Map Bitmap Caching',
        analogy:
          'In real-world ticketing, 60%–80% of on-sale traffic is automated scalper bots, and one Taylor Swift event must never degrade checkout for 5,000 other concerts running on the same platform.',
        sections: [
          {
            title: 'Bulkhead Isolation for Mega-Events (Noisy Neighbor Defense)',
            bullets: [
              'If Event #999 (Taylor Swift) shares a database shard with 2,000 local comedy shows, one mega-drop saturates IOPS and takes down the entire business.',
              'Pre-provision dedicated isolated DB shards, Redis clusters, and Waiting Room partitions for flagged Tier-1 Mega-Events (`event_tier = "MEGA"`), routing them via a dynamic shard-directory map.'
            ]
          },
          {
            title: 'Ultra-Compact Seat-Map Broadcasting (Bitmaps + CDN Delta)',
            bullets: [
              'A 70,000-seat stadium map can be represented as a **9 KB bitmask** (1 bit per seat: `0 = unavailable, 1 = available`)!',
              'Whenever holds/bookings commit, CDC updates a Redis bitmap (`SETBIT`), and a background job publishes the compressed 9 KB state snapshot to CDN/Edge every 1 second. Even 500,000 concurrent fans refreshing the stadium map consume trivial bandwidth and ZERO Postgres read QPS.'
            ]
          },
          {
            title: 'Multi-Layer Anti-Bot & Scalper Mitigation',
            bullets: [
              'Pre-Sale Verified Fan Registration: Bind Waiting Room entry to verified accounts + phone/payment-method identity before the drop.',
              'Edge Defense: TLS fingerprinting (JA3/JA4), behavioral bot scoring, per-account ticket caps (e.g., max 4 tickets per `(event_id, user_id)` enforced by a DB constraint), and proof-of-human challenges strictly at Waiting Room admission — never inside the critical checkout lock.'
            ]
          }
        ],
        callout: {
          type: 'tip',
          title: 'Staff Signal: Quantify the 9 KB Stadium Bitmap Trick',
          text: 'Pointing out that a 70,000-seat stadium’s live availability fits in a 9 KB bitmask (published to CDN every 1 second) turns a terrifying "500k QPS seat-map read storm" into a trivial static edge cache — leaving 100% of your database budget for actual seat holds and payments.'
        }
      }
    },

    designPattern: {
      patternName: 'Edge Virtual Waiting Room + Two-Phase TTL Seat Lease & ACID Final Commit',
      category: 'High-Contention Inventory, Admission Control & Zero-Oversell Pattern',
      context:
        'An online ticketing or flash-sale platform experiences sudden 1000x traffic spikes where millions of concurrent users compete for a tiny fixed pool of unique seats or limited inventory.',
      problem:
        'How do you absorb massive burst traffic fairly, guarantee zero overselling under extreme concurrency, and automatically reclaim abandoned carts without melting the primary database?',
      forces: [
        'Burst Absorption vs. Fairness: Shedding traffic randomly feels broken; FIFO/randomized Waiting Rooms shape demand fairly.',
        'Hold Throughput vs. Strict Correctness: Redis handles 100k+ locks/sec in RAM, while Postgres `UNIQUE` constraints guarantee zero double-booking on crash.',
        'Fresh Seat Maps vs. Read Scalability: Live DB reads melt under 500k viewers; 1-second CDN bitmaps are fast with rare `409` retries on click.',
        'Checkout Time vs. Inventory Lockout: Long holds starve other buyers; short holds cause payment-timeout races.'
      ],
      solution:
        'Place an Edge Virtual Waiting Room with signed `admission_token`s in front of mega-events to cap backend concurrency, serve stadium availability as a 1-second CDN-cached bitmap, execute two-phase reservations (atomic sorted multi-seat TTL holds in Redis/Postgres → Stripe payment → ACID `UNIQUE(event_id, seat_id)` final commit), and isolate Tier-1 mega-events onto dedicated database shards.',
      consequences: {
        benefits: [
          'Backend database stays completely protected regardless of whether 100k or 10M users show up.',
          'Mathematically zero double-booking via sorted locking and relational `UNIQUE` constraints.',
          'Abandoned seats self-heal automatically via TTL / `hold_expires_at < now()` checks.'
        ],
        liabilities: [
          'Requires careful UX handling for Waiting Room queue state and rare `409 Seat Taken` click collisions.',
          'Payment-after-hold-expiry edge cases require grace buffers and automated refund workflows.',
          'Tier-1 mega-event shard isolation adds pre-event operational orchestration.'
        ]
      },
      antiPatterns: [
        {
          name: 'Optimistic Locking Without a Waiting Room During a Flash Sale',
          desc: '10,000 concurrent retries hammering the same seat rows trigger a retry storm that pegs DB CPU at 100%.'
        },
        {
          name: 'Querying Postgres Directly for Every Seat-Map Refresh',
          desc: 'Hundreds of thousands of browsing fans crush DB read replicas before anyone even checks out.'
        },
        {
          name: 'Unsorted Multi-Seat Locking',
          desc: 'Locking `[A1, A2]` and `[A2, A1]` concurrently causes immediate database deadlocks under load.'
        }
      ],
      realWorldExamples: [
        'Ticketmaster: Queue-it / Smart Queue virtual waiting rooms, pre-verified fan lotteries, and TTL-based seat reservation engines.',
        'Cloudflare Waiting Room: Edge-native admission control protecting origin ticketing and e-commerce drops with signed cookies.',
        'Nike SNKRS / Shopify Flash Sales: Randomized lottery/queue admission + atomic Redis inventory pre-allocation + async order processing.'
      ]
    },

    simulatorPatterns: [
      {
        id: 'waiting-room-admission',
        name: 'Virtual Waiting Room + Signed Token',
        bestFor: 'Mega-event drops (10M fans fighting for 50k seats)',
        nodes: {
          app: 'Edge Waiting Room + Admission',
          cache: 'CDN 9KB Seat Bitmap',
          db: 'Isolated Event Shard'
        },
        steps: [
          '10M fans land on Edge Waiting Room before 10:00 AM; zero requests touch the origin Booking DB.',
          'At 10:00 AM, lobby users get randomized queue positions; Admission Controller admits 2,000 users/sec with signed `admission_token` JWTs.',
          'Admitted fans view the 9 KB stadium availability bitmap served from CDN (refreshed every 1s).',
          'API Gateway blocks any un-tokenized `/hold` request at the edge, keeping backend load flat and predictable.'
        ],
        tradeoff: 'Complete blast-radius protection and fair bot-resistant access. Downside: Adds waiting-room UX and token-management layer.'
      },
      {
        id: 'two-phase-seat-hold',
        name: 'Two-Phase TTL Hold → ACID Confirm',
        bestFor: 'Assigned seating (concerts, flights, movies) with zero double-booking',
        nodes: {
          app: 'Booking & Payment Orchestrator',
          cache: 'Redis Lua Seat Leases',
          db: 'Postgres `UNIQUE(event,seat)`'
        },
        steps: [
          'User selects `[A1, A2]`; API sorts IDs and runs atomic Redis Lua `SET NX EX 600` (plus Postgres `HELD` row with 10-min expiry).',
          'UI shows 8-minute countdown (2-minute backend grace buffer) while user completes Stripe payment.',
          'On payment success, Postgres atomically commits `BOOKED` guarded by `UNIQUE(event_id, seat_id)` and emits ticket QR.',
          'If user abandons cart, TTL expires and `hold_expires_at < now()` immediately makes `[A1, A2]` bookable again.'
        ],
        tradeoff: 'Zero double-booking and automatic cart reclamation. Downside: Requires automated refund handler if payment arrives past grace buffer.'
      },
      {
        id: 'sharded-ga-counter',
        name: 'Sharded Inventory Buckets (General Admission)',
        bestFor: 'Flash sales of 50,000 identical GA tickets or limited sneakers',
        nodes: {
          app: 'Flash-Sale Allocator',
          cache: 'Sharded Redis Counters',
          db: 'K=100 Postgres Stock Buckets'
        },
        steps: [
          'Before the drop, split 50,000 GA tickets across `K = 100` independent buckets (`ga:ev99#0..99`, 500 tickets each).',
          'Incoming buyer hashes to a random bucket and executes atomic `DECR` (falling back to neighboring buckets if empty).',
          'Concurrency scales 100x with zero single-row lock bottleneck!',
          'Winning reservations push to Kafka for durable async order creation; losers get instant `Sold Out` at the edge.'
        ],
        tradeoff: 'Eliminates single-row hot-spot contention completely. Downside: Slightly more complex tail logic when last few buckets empty out.'
      }
    ],

    tradeoffMatrix: [
      {
        strategy: 'Optimistic Locking (`version`)',
        readLatency: 'Fast',
        writeLatency: 'Severe retry storms under flash-sale contention',
        consistency: 'Strong',
        durability: 'High (ACID DB)',
        bestUseCase: 'Low-contention bookings (normal movie showtimes, hotels)'
      },
      {
        strategy: 'Pessimistic Row Lock (`UPDATE` / `FOR UPDATE`)',
        readLatency: 'Fast (via CDN bitmap)',
        writeLatency: 'Consistent (~5–15 ms, sort IDs to prevent deadlock)',
        consistency: 'Strongest (ACID)',
        durability: 'High (ACID DB)',
        bestUseCase: 'Assigned seating behind a Virtual Waiting Room'
      },
      {
        strategy: 'Redis Lua Lease + Postgres `UNIQUE` Final',
        readLatency: 'Sub-millisecond',
        writeLatency: 'Fastest (< 1 ms hold)',
        consistency: 'Strong (enforced by DB `UNIQUE` on confirm)',
        durability: 'High (final booking in Postgres)',
        bestUseCase: 'Ultra-high-contention drops & general admission flash sales'
      }
    ],

    capacityMath: {
      scenario: 'Interview Sizing: Mega-Concert On-Sale (5M Fans in Queue, 50,000 Stadium Seats)',
      steps: [
        '1. Unthrottled Spike (Without Waiting Room): 5M fans refreshing at 10:00 AM = 500k–1M QPS → instant DB collapse.',
        '2. Throttled Booking Traffic (With Waiting Room): Admitting 2,000 fans/sec → max ~2,000 hold attempts/sec and ~500 payment commits/sec (all 50,000 seats sell out in ~2–5 minutes!).',
        '3. Stadium Seat-Map Bitmap Size: 50,000 seats × 1 bit = 6.25 KB raw (~3 KB gzipped). Even 200,000 admitted fans polling every 2s = 100k QPS × 3 KB = 300 MB/sec (~2.4 Gbps) served 100% from CDN Edge.',
        '4. Inventory DB Footprint: 50,000 seat rows × 150 bytes = 7.5 MB! The entire mega-concert’s seat table fits completely inside PostgreSQL’s RAM `shared_buffers`!',
        '5. Key Takeaway: Storage is tiny (7.5 MB) — the entire engineering challenge is **concurrency control and burst admission shaping**, NOT data volume.'
      ]
    },

    interviewPlaybook: {
      scripts: [
        {
          level: 'Junior Bar',
          prompt: 'How do you prevent two fans from buying the exact same concert seat?',
          answer:
            '"I use a two-step reservation flow backed by an ACID relational database. When a user selects a seat, a short transaction atomically transitions the seat from `AVAILABLE` to `HELD` with a 10-minute `hold_expires_at` timestamp (sorting seat IDs to prevent deadlocks). Once Stripe confirms payment, a second transaction marks it `BOOKED` permanently. If they abandon checkout, expired holds automatically become bookable again."'
        },
        {
          level: 'Senior Bar',
          prompt: '5 million fans show up at 10:00 AM for 50,000 Taylor Swift seats. Your Postgres lock strategy works at 2k TPS, but 5M users will melt the site before anyone checks out. How do you handle the spike?',
          answer:
            '"I put an edge-hosted Virtual Waiting Room in front of the on-sale. Lobby users receive randomized queue positions at 10:00 AM and are admitted at a controlled rate (e.g., 2,000/sec) with short-lived HMAC-signed `admission_token`s; the API Gateway drops un-tokenized booking traffic at the edge. Seat-map reads are decoupled from Postgres via a 1-second CDN-cached 6 KB bitmap, and for General Admission drops I shard the stock counter across `K = 100` buckets to eliminate single-row lock contention."'
        },
        {
          level: 'Staff Bar',
          prompt: 'Walk me through two subtle production failures: (1) a user’s Stripe payment succeeds 3 seconds AFTER their 10-minute seat hold expired, and (2) this mega-drop slowing down 3,000 other events on our platform.',
          answer:
            '"First, for the payment-expiry race: I show an 8-minute countdown in the UI while holding the seat for 10 minutes on the backend (2-minute grace buffer) and block new payment submissions with < 60s left. On payment webhook, Postgres atomically checks `status = HELD AND hold_user_id = $u`; if the seat was somehow reclaimed, we NEVER double-book — we automatically issue a full Stripe refund and alert support. Second, for noisy-neighbor isolation: I bulkhead Tier-1 Mega-Events onto dedicated pre-warmed DB shards and Redis clusters via a shard directory so 3,000 normal events are completely unaffected."'
        }
      ],
      traps: [
        {
          question: 'Trap 1: "Why not just use Optimistic Locking (`version`) for a Taylor Swift drop?"',
          answer:
            'Optimistic locking shines when conflicts are rare. When 1,000 users click Seat A12 simultaneously, 999 fail and retry in a tight loop, burning huge DB CPU. Use a Virtual Waiting Room + pessimistic row locks (or Redis Lua leases) instead.'
        },
        {
          question: 'Trap 2: "What happens if User A locks `[Seat 1, Seat 2]` while User B locks `[Seat 2, Seat 1]`?"',
          answer:
            'Classic database deadlock! Always sort `seat_ids` in ascending canonical order before acquiring row locks or Redis keys so circular waits are impossible.'
        },
        {
          question: 'Trap 3: "If a background cron job releases expired holds every 60 seconds, is that enough?"',
          answer:
            'No — if the cron lags or crashes, seats stay artificially "Sold Out." Always check `(status = "AVAILABLE" OR (status = "HELD" AND hold_expires_at < now()))` inline during the hold query so expiration is instant and self-healing, using the cron only for cleanup/metrics.'
        }
      ]
    },

    githubRepos: [
      {
        name: 'redis/redis',
        url: 'https://github.com/redis/redis',
        tag: 'Atomic Lua Leases',
        description: 'In-memory store supporting single-threaded atomic Lua scripts for sub-millisecond seat holds and sharded flash-sale counters.'
      },
      {
        name: 'cloudflare/workers-sdk',
        url: 'https://github.com/cloudflare/workers-sdk',
        tag: 'Edge Admission Control',
        description: 'Build edge-native Virtual Waiting Rooms, signed admission tokens, and bot-filtering gates before traffic hits origin.'
      },
      {
        name: 'postgres/postgres',
        url: 'https://github.com/postgres/postgres',
        tag: 'ACID Seat Inventory',
        description: 'Relational engine supporting `SELECT ... FOR UPDATE SKIP LOCKED` and `UNIQUE` constraints for zero-oversell ticket booking.'
      }
    ],

    drills: [
      {
        id: 'drill-ticket-1',
        difficulty: 'Junior → Senior',
        title: 'Drill 1: Write the Deadlock-Free Multi-Seat Hold SQL',
        prompt:
          'A group of 4 friends tries to book seats `[B14, B11, B13, B12]` together (all-or-nothing). Write the exact atomic PostgreSQL transaction so: (1) partial holds never happen, (2) concurrent overlapping requests never deadlock, and (3) expired holds are reclaimed immediately.',
        hints: [
          'Sort the seat IDs first: `[B11, B12, B13, B14]`.',
          'Check `rowCount === 4`; if fewer than 4 rows updated, `ROLLBACK`.'
        ],
        solution:
          '1. Sort `seatIds = ["B11", "B12", "B13", "B14"]` in app code.\n2. `BEGIN;`\n3. `UPDATE event_seats SET status = \'HELD\', hold_user_id = $u, hold_expires_at = now() + interval \'10 min\' WHERE event_id = $e AND seat_id = ANY($sorted) AND (status = \'AVAILABLE\' OR (status = \'HELD\' AND hold_expires_at < now())) RETURNING seat_id;` (Postgres acquires row locks in deterministic index order when queried cleanly, or use `SELECT seat_id FROM event_seats ... ORDER BY seat_id FOR UPDATE`).\n4. If `returned.length < 4`, `ROLLBACK` and return `409 Conflict`; otherwise `COMMIT`.'
      },
      {
        id: 'drill-ticket-2',
        difficulty: 'Senior',
        title: 'Drill 2: Fix a Single-Row Bottleneck on a 100,000-Ticket General Admission Drop',
        prompt:
          'Your festival sells 100,000 identical General Admission wristbands (no assigned seats). All buyers run `UPDATE events SET remaining = remaining - 1 WHERE id = 42 AND remaining > 0`, which caps out at 1,200 TPS in Postgres and times out. Scale it to 50,000+ reservations/sec.',
        hints: [
          'Why is a single row capping at ~1,200 TPS?',
          'Think about sharding the counter into `K` buckets in Redis/Postgres.'
        ],
        solution:
          'Split `remaining = 100,000` into `K = 100` independent counter buckets (`ga:42:bucket:0..99`, each initialized to `1,000`). Each incoming request hashes `user_id % 100` (or picks randomly) and decrements that bucket atomically in Redis Lua (or Postgres). If a bucket hits 0, probe the next non-empty bucket from a tiny bitmask of active buckets. This multiplies write concurrency by 100x while guaranteeing total allocated tickets never exceed 100,000.'
      },
      {
        id: 'drill-ticket-3',
        difficulty: 'Staff',
        title: 'Drill 3: Design Fairness Against Sub-Millisecond Scalper Bots in the Waiting Room',
        prompt:
          'Scalper bots are scripting HTTP requests at `09:59:59.999` to grab the first 10,000 FIFO slots in your Virtual Waiting Room, locking out real human fans who click at `10:00:00.200`. How do you make admission fair?',
        hints: [
          'Why does pure FIFO at `10:00:00.000` always favor bots over humans?',
          'Think about a pre-sale lobby window + cryptographic shuffle.'
        ],
        solution:
          '1. Open a Pre-Sale Lobby from `09:30:00` to `09:59:59` (requiring verified account login + edge bot check). All fans who arrive anytime during those 30 minutes have equal standing.\n2. At `10:00:00`, assign every lobby participant a cryptographically random queue number (Fisher-Yates / HMAC(secret_seed, user_id)) so clicking 200 ms faster gives ZERO advantage.\n3. Anyone arriving *after* `10:00:00` joins the FIFO tail behind the randomized lobby pool.'
      }
    ],

    ankiDeck: [
      {
        id: 'anki-ticket-1',
        level: 'Intern',
        tag: 'Must Remember · Reservation',
        front: 'Why must ticket booking use a two-step flow (Temporary TTL Hold → Final Confirm) instead of holding a DB lock during payment?',
        back: 'Checkout/payment takes 30–180 seconds. Holding a DB transaction open that long would freeze the database. A 10-minute TTL Hold reserves the seat without holding DB locks, and auto-releases if the user abandons checkout.'
      },
      {
        id: 'anki-ticket-2',
        level: 'Junior',
        tag: 'Must Remember · Deadlocks',
        front: 'How do you prevent database deadlocks when users reserve multiple seats at once?',
        back: 'Always sort the requested `seat_id`s in ascending canonical order before acquiring row locks or Redis keys, eliminating circular wait conditions.'
      },
      {
        id: 'anki-ticket-3',
        level: 'Senior',
        tag: 'Must Remember · Spike Control',
        front: 'What is the purpose of a Virtual Waiting Room with signed `admission_token`s during a flash sale?',
        back: 'It absorbs millions of concurrent users at the CDN/Edge and drains them into the booking backend at a fixed safe rate (e.g., 2,000/sec), preventing origin DB collapse while preserving fairness.'
      },
      {
        id: 'anki-ticket-4',
        level: 'Senior',
        tag: 'Must Remember · Hot Row',
        front: 'Why do General Admission drops (50,000 identical tickets) bottleneck a single Postgres row, and how do you fix it?',
        back: 'All writes serialize on one `remaining` row (~1k TPS cap). Fix by sharding the counter into `K = 100` independent buckets (`bucket#0..99`) or pre-allocating via atomic Redis Lua `DECR`.'
      },
      {
        id: 'anki-ticket-5',
        level: 'Staff',
        tag: 'Must Remember · Read Scaling',
        front: 'How can 500,000 concurrent fans view a live 70,000-seat stadium map without touching PostgreSQL?',
        back: 'Represent seat availability as a compact 9 KB bitmask (1 bit per seat) updated via CDC/Redis and published to CDN Edge every 1 second — absorbing 100% of seat-map read traffic at the edge.'
      }
    ],

    quiz: [
      {
        id: 'q-ticket-1',
        level: 'Junior',
        question: 'Two users concurrently try to hold overlapping seat sets: User A requests `[C5, C4]` and User B requests `[C4, C5]`. How do you guarantee they never deadlock?',
        options: [
          'Use floating-point seat IDs',
          'Sort the `seat_id` array in ascending order before acquiring row locks in both transactions',
          'Disable database transactions',
          'Increase the hold TTL from 10 minutes to 1 hour'
        ],
        correctIndex: 1,
        explanation: 'Acquiring locks in a strict global canonical order (`C4` then `C5`) mathematically prevents circular wait deadlocks.'
      },
      {
        id: 'q-ticket-2',
        level: 'Senior',
        question: 'Why should your seat-hold SQL check `(status = "AVAILABLE" OR (status = "HELD" AND hold_expires_at < now()))` instead of relying only on a background cron job to release expired holds?',
        options: [
          'Cron jobs cannot connect to PostgreSQL',
          'Checking `hold_expires_at < now()` inline makes seat expiration instant and self-healing even if the background cleanup job lags or crashes',
          'It eliminates the need for a Virtual Waiting Room',
          'It compresses the stadium bitmap'
        ],
        correctIndex: 1,
        explanation: 'Inline expiration checks guarantee expired seats become immediately bookable on the exact millisecond their TTL passes, independent of cron scheduling lag.'
      },
      {
        id: 'q-ticket-3',
        level: 'Senior',
        question: 'What is the cleanest way to handle the rare edge case where a user’s Stripe payment webhook arrives 5 seconds AFTER their seat hold expired and the seat was re-assigned to another fan?',
        options: [
          'Issue both fans the same seat and let the venue sort it out',
          'Enforce `UNIQUE(event_id, seat_id)` in Postgres so the second commit fails, and automatically trigger a full Stripe refund + apology notification',
          'Delete the other fan’s confirmed ticket',
          'Ignore the Stripe webhook completely'
        ],
        correctIndex: 1,
        explanation: 'Never double-book a physical seat. Use a UI/backend grace buffer (8 min UI vs 10 min backend) to make this race near-zero, and if it still occurs, fail safely via the DB constraint and auto-refund.'
      },
      {
        id: 'q-ticket-4',
        level: 'Staff',
        question: 'How do you prevent a single Taylor Swift mega-drop from degrading checkout latency for 3,000 smaller events hosted on the same ticketing platform?',
        options: [
          'Put all events in one shared unsharded Postgres table',
          'Use bulkhead isolation: pre-route Tier-1 Mega-Events to dedicated isolated DB shards, Redis clusters, and Waiting Room partitions',
          'Turn off TLS encryption during the drop',
          'Require all 3,000 other events to pause sales during the drop'
        ],
        correctIndex: 1,
        explanation: 'Bulkheading Tier-1 mega-events onto isolated compute, cache, and database shards contains blast radius so noisy-neighbor spikes never impact the rest of the marketplace.'
      }
    ],

    ste100: {
      definedTerms: [
        { term: 'Virtual Waiting Room', definition: 'An edge queue that absorbs traffic spikes and admits users at a controlled rate.' },
        { term: 'Seat Hold', definition: 'A temporary reservation on a seat that expires automatically after a short TTL.' },
        { term: 'Pessimistic Lock', definition: 'A database row lock (SELECT FOR UPDATE) that blocks concurrent edits until commit.' },
        { term: 'Optimistic Lock', definition: 'A version-checked update that commits only if the row version did not change.' },
        { term: 'Inline Expiration', definition: 'A query check that treats a held seat as available immediately after its hold timestamp passes.' },
        { term: 'Bulkhead Isolation', definition: 'Dedicated compute, cache, and database shards reserved for one high-traffic event.' },
        { term: 'Seat Bitmap', definition: 'A compact bit array where one bit represents the availability of one stadium seat.' }
      ],
      pass1: {
        title: 'Core Function of Ticket Booking',
        summary: 'A ticket booking system prevents double-selling seats during extreme traffic spikes. It queues excess users and uses short-TTL seat holds.',
        sections: [
          {
            heading: 'Why Holding a Seat Differs From Buying It',
            text: 'Users need several minutes to enter payment details. A temporary seat hold reserves the seat during checkout. If the user abandons checkout, the hold expires and the seat returns to sale.'
          },
          {
            heading: 'Basic Booking Procedure',
            steps: [
              'Users enter the Virtual Waiting Room at the edge before the sale starts.',
              'The waiting room admits users into the booking site at a safe rate.',
              'An admitted user views the cached seat map and selects seats.',
              'The Booking Service places a 10-minute Seat Hold in the database.',
              'The user completes payment through the Payment Service.',
              'The Booking Service marks the seats as BOOKED and issues the tickets.'
            ]
          },
          {
            heading: 'Core Limits',
            rules: [
              'Never sell the same physical seat to two users.',
              'Keep the seat map read path separate from the strongly consistent booking write path.',
              'Allow 1 to 2 seconds of staleness on seat-map reads, but require strict consistency on seat holds.'
            ]
          }
        ]
      },
      pass2: {
        title: 'Seat Locking, Deadlock Control, and Hold Expiry Races',
        summary: 'Pick the right locking strategy for seat contention. Sort seat IDs to prevent deadlocks and handle late payment webhooks safely.',
        sections: [
          {
            heading: 'Safe Multi-Seat Hold Procedure',
            steps: [
              'Sort all requested seat IDs in ascending order before acquiring locks.',
              'Start a database transaction and check each seat status and hold_expires_at timestamp.',
              'Reject the entire request if any seat is BOOKED or has an unexpired hold.',
              'Set status to HELD, assign hold_user_id, and set hold_expires_at to now plus 10 minutes.',
              'Commit the transaction and show an 8-minute countdown timer in the user interface.'
            ]
          },
          {
            heading: 'Production Tradeoffs and Edge Cases',
            rules: [
              'Inline Expiration: Check hold_expires_at inside the booking SQL query so expired seats release on the exact millisecond.',
              'Locking Choice: Use Optimistic Locking or Redis Lua holds for high-read workloads, and Pessimistic Locking for extreme hot-seat contention.',
              'General Admission: Use atomic Redis DECRBY or sharded inventory counters instead of per-seat rows.',
              'Late Payment Webhook: Enforce a UNIQUE(event_id, seat_id) constraint. If payment arrives after expiry and resale, auto-refund the user.'
            ]
          }
        ]
      },
      pass3: {
        title: 'Interview Design and Sizing Procedure',
        summary: 'Protect the database first with a Virtual Waiting Room. Then design the seat state machine, locking query, and late-payment safety net.',
        sections: [
          {
            heading: 'Whiteboard Checklist',
            steps: [
              'Quantify the thundering herd: millions of concurrent users fighting for 50,000 seats.',
              'Place a Virtual Waiting Room at the CDN edge to cap backend checkout QPS.',
              'Draw the Seat Map Cache, Booking Service, Postgres Event Shard, and Payment Service.',
              'Write the exact SQL condition that checks AVAILABLE or expired HELD seats atomically.',
              'Explain how UI grace buffers (8 min UI vs 10 min backend) minimize late-payment races.'
            ]
          },
          {
            heading: 'Clear Tradeoff Statements',
            rules: [
              'State admission control: "Drop or queue excess traffic at the edge so the database never enters lock thrashing."',
              'State deadlock prevention: "Always lock multi-seat selections in sorted seat-ID order."',
              'State oversell defense: "Enforce zero oversell with database constraints, never with application-only checks."'
            ]
          }
        ]
      },
      pass4: {
        title: 'Bulkhead Isolation, Bitmap Broadcasts, and Anti-Bot Defense',
        summary: 'At mega-event scale, isolate noisy neighbors, compress seat-map broadcasts to kilobytes, and enforce multi-layer bot fairness.',
        sections: [
          {
            heading: 'Bulkhead Isolation and Compact Seat Maps',
            rules: [
              'Pre-provision dedicated compute, Redis, and database shards for Tier-1 mega-events so smaller events stay unaffected.',
              'Represent 60,000 stadium seats as a 7.5 KB Seat Bitmap cached at the CDN edge.',
              'Push incremental bitmap deltas every 1 to 2 seconds instead of querying the database per user refresh.'
            ]
          },
          {
            heading: 'Multi-Layer Anti-Bot and Fairness Controls',
            rules: [
              'Require pre-sale identity verification and issue cryptographically signed queue tokens at the edge.',
              'Bind each waiting-room token to a single account and session to stop token sharing.',
              'Enforce strict per-account ticket limits and rate limits at both edge WAF and booking API layers.'
            ]
          },
          {
            heading: 'When Not to Over-Engineer',
            rules: [
              'Do not enable a Virtual Waiting Room for normal low-demand events with steady traffic.',
              'Do not run distributed two-phase commit across Postgres and Stripe. Use local ACID holds plus idempotent webhooks and auto-refunds.'
            ]
          }
        ]
      }
    }
  }
};
