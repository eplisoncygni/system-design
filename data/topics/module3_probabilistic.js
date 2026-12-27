export const MODULE3_TOPICS = {
  'consistent-hashing': {
    id: 'consistent-hashing',
    category: '3. Caching & Probabilistic Structures',
    title: 'Consistent Hashing & Virtual Nodes',
    subtitle:
      'How distributed caches, databases, and load balancers partition keys across a changing fleet of servers while remapping only ~1/N of data on node churn — from a circular clock face to Google Maglev and Bounded-Load Hashing.',
    readingTime: '22 min',
    sources: [
      'Karger et al. (STOC 1997) — Consistent Hashing and Random Trees',
      'DeCandia et al. (SOSP 2007) — Dynamo: Amazon’s Highly Available Key-Value Store',
      'Mirrokni, Thorup & Zadimoghaddam (2017) — Consistent Hashing with Bounded Loads'
    ],
    goals: [
      {
        label: 'Understand',
        text: 'Why naive modulo hashing (`hash(key) % N`) causes catastrophic cache avalanches when servers join or fail.'
      },
      {
        label: 'Talk Tradeoffs',
        text: 'Compare Basic Ring Hashing, Virtual Nodes (Vnodes), Rendezvous (HRW) Hashing, Jump Consistent Hash, and Maglev.'
      },
      {
        label: 'Pass Interviews',
        text: 'Calculate key migration ratios, balance variance with vnode counts, and handle hot keys or heterogeneous hardware.'
      },
      {
        label: 'Apply in Production',
        text: 'Design replication preference lists, bounded-load spillover, and safe shard rebalancing in Redis/Cassandra/CDN fleets.'
      }
    ],

    levels: {
      layman: {
        headline: 'A Circular Seating Chart That Barely Moves When a Guest Leaves',
        analogy:
          'Imagine 12 people sitting evenly around a giant clock face, and every coat in a coat-check room is assigned a number on the clock (0 to 59). Each coat belongs to the first person you meet walking clockwise from the coat’s number. If the person at 3 o’clock goes home, ONLY the coats between 2 o’clock and 3 o’clock get handed to the person at 4 o’clock — everyone else around the clock keeps their exact same coats!',
        sections: [
          {
            title: 'Why Regular Numbering Breaks When Servers Come and Go',
            body: 'Suppose you split 1 million user profiles across 4 servers by dividing each user ID by 4 and taking the remainder (0, 1, 2, or 3). That works fine until Server #4 crashes and you only have 3 servers left. Now you divide by 3 instead of 4 — almost EVERY user gets a different remainder and suddenly lands on the wrong server. Your cache forgets 75% of its data all at once!'
          },
          {
            title: 'How the Hash Ring Fixes It',
            bullets: [
              '1. Put servers on a circle: Instead of numbering servers 0, 1, 2, 3, place them at positions around a circular ring.',
              '2. Put data on the same circle: Hash each key (like `user:42`) onto a spot on that same ring.',
              '3. Walk clockwise: To find which server owns a key, walk clockwise from the key’s spot until you hit the first server.',
              '4. Minimal disruption: When one server leaves or a new one joins, only its immediate counterclockwise neighbor’s slice moves — the other 90%+ of keys stay untouched.'
            ]
          },
          {
            title: 'What Are Virtual Nodes?',
            body: 'If you only put 4 servers on a clock face, random placement might accidentally clump 3 servers near 12 o’clock and leave one unlucky server covering half the clock. Giving each physical server 100 "clones" (virtual nodes) scattered around the circle guarantees every server gets a fair, even share of the work.'
          }
        ],
        callout: {
          type: 'tip',
          title: 'One-Sentence Mental Model',
          text: 'Consistent hashing maps both keys and servers onto the same circle so that adding or removing a server only disturbs ~1/N of the keys instead of reshuffling the entire cluster.'
        }
      },

      intern: {
        headline: 'Modulo Hashing Breakdown, the Hash Ring & O(log N) Lookups',
        analogy:
          'Think of the hash ring as a sorted array of 32-bit integers `[0, 2^32 - 1]` wrapped around so the end connects back to 0. Finding the server for a key is literally a binary search (`lower_bound`) for the first server hash >= `hash(key)`.',
        sections: [
          {
            title: 'The Modulo Hashing Trap (`hash(key) % N`)',
            bullets: [
              'With N = 10 servers, adding 1 server (N = 11) changes `hash(k) % 10` vs `hash(k) % 11` for ~91% of all keys (10/11).',
              'In a caching tier, a 91% instant miss rate triggers a massive Cache Avalanche that can crush the backing database.',
              'In a stateful database (like Cassandra), moving 91% of data across the network saturates NICs and stalls production traffic.'
            ]
          },
          {
            title: 'Mechanics of a Consistent Hash Ring',
            bullets: [
              'Hash Space: Usually 32-bit (`0` to `2^32 - 1`) or 64-bit unsigned integer space using a fast, uniform non-cryptographic hash like MurmurHash3, xxHash, or MD5/SHA-1 truncated.',
              'Ring Data Structure: Store server positions in a balanced BST (e.g., Java `TreeMap`) or a sorted array. Routing a key takes O(log M) binary search, where M = total points on the ring.',
              'Wrap-Around: If `hash(key)` is greater than the largest server hash on the ring, wrap around and assign it to the server with the smallest hash (index 0).'
            ]
          },
          {
            title: 'Key Migration Math',
            body: 'When adding 1 node to an N-node ring (assuming uniform spacing), only ~K / (N + 1) keys need to move from their existing clockwise neighbor to the new node. When removing 1 node from N nodes, only its ~K / N keys move to the next clockwise node. Zero other keys are affected.'
          }
        ],
        code: `// Minimal Consistent Hash Ring with Virtual Nodes (Intern -> Junior)
class ConsistentHashRing {
  constructor(vnodesPerNode = 150) {
    this.vnodesPerNode = vnodesPerNode;
    this.ring = new Map(); // hash -> nodeId
    this.sortedHashes = [];
  }

  hash(str) {
    // FNV-1a 32-bit hash for illustration (use MurmurHash3 / xxHash in prod)
    let h = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    return h >>> 0;
  }

  addNode(nodeId) {
    for (let i = 0; i < this.vnodesPerNode; i++) {
      const h = this.hash(\`\${nodeId}#vnode-\${i}\`);
      this.ring.set(h, nodeId);
      this.sortedHashes.push(h);
    }
    this.sortedHashes.sort((a, b) => a - b);
  }

  getNode(key) {
    if (this.sortedHashes.length === 0) return null;
    const keyHash = this.hash(key);
    // Binary search for first hash >= keyHash
    let lo = 0, hi = this.sortedHashes.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (this.sortedHashes[mid] < keyHash) lo = mid + 1;
      else hi = mid;
    }
    const idx = lo === this.sortedHashes.length ? 0 : lo; // wrap around
    return this.ring.get(this.sortedHashes[idx]);
  }
}`,
        callout: {
          type: 'ddia',
          title: 'Uniformity Requires a Good Hash Function',
          text: 'Never use raw sequential user IDs or weak hashes like Java’s default `String.hashCode()` on a hash ring — clustered inputs create massive skew. Use avalanche-grade hashes like MurmurHash3, xxHash64, or SipHash.'
        }
      },

      junior: {
        headline: 'Virtual Nodes, Heterogeneous Weights & Replication Walk',
        analogy:
          'Without virtual nodes, a node failure dumps 100% of the dead server’s load onto ONE unlucky neighbor, potentially knocking that neighbor over too (cascading dominoes). Virtual nodes chop each server’s territory into 100+ tiny slices so a failure spreads evenly across the entire remaining fleet.',
        sections: [
          {
            title: 'Three Problems Virtual Nodes (Vnodes) Solve',
            bullets: [
              '1. Load Skew Elimination: With 1 point per server, standard deviation of partition sizes across 10 nodes can easily exceed 30%–50%. With 100–200 vnodes per physical server, standard deviation drops to ~5%–10%.',
              '2. Even Failure Absorption: When a physical node dies, its 150 vnodes are scattered around the ring, so its traffic is absorbed evenly by ALL remaining physical servers instead of overwhelming a single neighbor.',
              '3. Heterogeneous Hardware Weights: Have a 128 GB RAM server alongside 32 GB servers? Simply assign 4x as many vnodes (e.g., 400 vs 100) to the beefier machine so it proportionally owns 4x the keyspace.'
            ]
          },
          {
            title: 'Replication on the Hash Ring (Preference Lists)',
            body: 'In distributed databases like Amazon Dynamo and Apache Cassandra, a key is not stored on just 1 node — it is replicated to R nodes (e.g., RF = 3). To find the replicas, walk clockwise from `hash(key)` and collect the first R DISTINCT physical nodes (skipping additional vnodes belonging to a physical node you already picked, and optionally skipping nodes in the same Rack/AZ for fault tolerance).'
          },
          {
            title: 'The Vnode Count Tradeoff',
            bullets: [
              'Too few vnodes (e.g., 1–10): High key distribution variance and uneven failure recovery.',
              'Sweet spot (e.g., 100–256): Tight ~5%–8% standard deviation with tiny routing table memory (~few KB per client).',
              'Too many vnodes (e.g., 10,000+): Bloats cluster metadata/gossip traffic, slows binary search, and increases the probability that a random pair of nodes share data during multi-node failures (wider blast radius in storage systems).'
            ]
          }
        ],
        callout: {
          type: 'warn',
          title: 'Replication Bug to Watch Out For',
          text: 'When walking clockwise to pick RF = 3 replicas, you MUST deduplicate by physical host (and ideally by Availability Zone). Otherwise two adjacent vnodes belonging to the SAME physical server will store two copies of the data, giving you fake fault tolerance!'
        }
      },

      senior: {
        headline: 'Alternatives to the Ring: Rendezvous, Jump Hash & Bounded Loads',
        analogy:
          'A standard hash ring is great, but it does not know when one key goes viral and melts its owner, and maintaining a ring state across 10,000 stateless routers adds memory overhead. Senior engineers pick the right consistent-hashing variant for the exact workload.',
        sections: [
          {
            title: 'Beyond the Ring: Three Modern Variants',
            bullets: [
              'Rendezvous Hashing (Highest Random Weight / HRW): Instead of a ring, compute `weight(node, key) = hash(node_id + key)` for every node and pick the node with the highest score. Zero ring metadata, naturally produces a full ranked preference list for replicas, and achieves ideal ~1/N churn. Cost: O(N) per lookup (fast for N < 100, slow for N = 10,000).',
              'Jump Consistent Hash (Lamping & Veach, Google 2014): A 10-line, zero-memory, O(ln N) algorithm that achieves mathematically perfect balance. Catch: nodes MUST be numbered `0..N-1` — you can only add/remove from the tail, making it ideal for static shard counts or fixed bucket IDs, NOT arbitrary cache node failures.',
              'Consistent Hashing with Bounded Loads (Google / Vimeo / HAProxy): Caps every server’s load at `ceil((1 + epsilon) * avg_load)` (typically 1.25x average). If a key’s primary server is at its cap (due to a viral hot key), the request spills over clockwise to the next non-full server. Eliminates hot-key cascading failures without sacrificing cache locality!'
            ]
          },
          {
            title: 'Consistent Hashing vs. Fixed Hash Slots (Redis Cluster)',
            body: 'Redis Cluster does NOT use a traditional continuous hash ring — it uses 16,384 fixed hash slots (`CRC16(key) % 16384`) mapped to shards via a tiny 2 KB bitmap. Fixed slots (also used by Dynamo’s later "Strategy 3" and Elasticsearch/Kafka partitions) simplify atomic slot migration, snapshotting, and gossip metadata compared to arbitrary ring token splits.'
          },
          {
            title: 'Handling Rebalancing & Stale Routing Views',
            bullets: [
              'Split-Brain Ring Views: If Client A sees Server X as alive and Client B sees Server X as dead, they route `user:42` to different cache nodes — causing stale reads after writes. Mitigate with short TTLs, centralized topology pushes (ZooKeeper/etcd/Consul), or proxy-tier routing (Twemproxy, Envoy, McRouter).',
              'Cold-Start Warming on Scale-Up: Adding a new cache node steals ~1/N keys from neighbors, causing a temporary miss spike. Warm the new node via dual-read/shadow traffic or gradual weight ramp-up (adding vnodes in batches).'
            ]
          }
        ],
        code: `// Google Jump Consistent Hash (O(ln N) time, O(1) memory, ~10 lines)
function jumpConsistentHash(key64BigInt, numBuckets) {
  let b = -1n;
  let j = 0n;
  const n = BigInt(numBuckets);
  let k = BigInt.asUintN(64, key64BigInt);

  while (j < n) {
    b = j;
    k = BigInt.asUintN(64, k * 2862933555777941757n + 1n);
    const divisor = Number((k >> 33n) + 1n);
    j = BigInt(Math.floor(Number(b + 1n) * (2147483648 / divisor)));
  }
  return Number(b);
}`,
        callout: {
          type: 'ddia',
          title: 'Amazon Dynamo’s Real-World Evolution (DDIA Ch. 6)',
          text: 'Dynamo originally used random vnode tokens on a hash ring, but later switched to fixed-size Q partitions (like Redis’s 16,384 slots) decoupled from the number of physical nodes. Fixed partitions make backup, bootstrapping, and rebalancing dramatically simpler and faster.'
        }
      },

      staff: {
        headline: 'Google Maglev Hashing, Blast Radius & Multi-Tier Fleet Topology',
        analogy:
          'At hyperscale (millions of packets/sec in L4 load balancers or petabyte object stores), O(log N) binary search is too slow and random ring placement causes subtle multi-node failure correlations. Staff architects engineer lookup tables that run in O(1) CPU cycles while preserving connection affinity.',
        sections: [
          {
            title: 'Google Maglev Hashing (NSDI 2016)',
            bullets: [
              'Problem: L4 software load balancers route packets by 5-tuple hash at line rate (10M+ packets/sec) without storing per-connection state across machines. If a backend crashes, active TCP connections to OTHER backends must NOT break.',
              'Mechanism: Precompute a fixed-size prime lookup table M (e.g., M = 65,537). Each backend generates a pseudo-random permutation of `0..M-1` and takes turns claiming its next unclaimed slot until the table is full.',
              'Result: Packet routing is a single O(1) array index `table[hash(5-tuple) % M]`. Load balance is near-perfect (< 1% skew), and when a backend is removed, ~98%+ of flows stay pinned to their original backend!'
            ]
          },
          {
            title: 'The Vnode Blast-Radius Problem in Distributed Storage',
            body: 'In a storage cluster with 1,000 nodes and 256 vnodes per node (RF = 3), every single node shares replica ranges with almost EVERY other node in the cluster. That means ANY 3 simultaneous node failures anywhere in the datacenter have a near-100% chance of overlapping on at least one token range — causing data unavailability! Modern systems (Cassandra 4.0+, ScyllaDB, DynamoDB) cap vnodes low (e.g., 4–16) or use Copysets / Placement Groups to bound the blast radius.'
          },
          {
            title: 'Staff-Level Production Tradeoffs',
            bullets: [
              'Consistent Hashing Does NOT Fix Hot Keys: Hashing evenly distributes KEYS, not TRAFFIC. If 1 key gets 40% of all QPS, consistent hashing still sends all 40% to 1 node. Pair it with Bounded-Load Hashing (for stateless caches/CDNs), L1 in-process caching, or key salting.',
              'Proxy Tier vs. Fat Client Routing: Fat clients (smart SDKs) save 1 network hop (~0.3 ms) but suffer fleet-wide topology drift and O(C × N) connection explosion. Dedicated routing proxies (Envoy, McRouter, AWS ElastiCache Serverless) centralize ring state and connection pooling at the cost of an extra hop.'
            ]
          }
        ],
        callout: {
          type: 'tip',
          title: 'The Staff Signal on Vnodes & Availability',
          text: 'Junior and Senior candidates say "more vnodes = better balance." A Staff engineer adds: "For stateless caches, 150–200 vnodes is great. For replicated stateful storage, high vnode counts maximize the probability that any 3 simultaneous node failures lose a quorum — so we pair low vnodes or fixed partitions with Copysets to bound blast radius."'
        }
      }
    },

    designPattern: {
      patternName: 'Consistent Hash Ring with Virtual Nodes & Bounded Load',
      category: 'Distributed Partitioning & Stateful Routing Pattern',
      context:
        'A horizontally scaled distributed cache, L4/L7 load balancer, or partitioned key-value store must deterministically route keys to N backend nodes while nodes dynamically join, scale out, or fail without triggering cluster-wide data reshuffling.',
      problem:
        'How do you map a massive keyspace uniformly across a dynamic set of servers so that routing is fast and deterministic, heterogeneous hardware is utilized proportionally, and node churn remaps the theoretical minimum (~1/N) of keys?',
      forces: [
        'Minimal Churn vs. Perfect Balance: Pure ring placement minimizes churn (~1/N) but suffers variance unless smoothed with virtual nodes or lookup tables.',
        'Lookup Speed vs. Topology Flexibility: Jump Hash is O(ln N) with zero memory but cannot remove arbitrary interior nodes; Maglev is O(1) lookup but requires rebuilding a 65k table on topology change.',
        'Key Uniformity vs. Traffic Skew: Even key distribution does not prevent a single viral key from saturating its assigned shard.',
        'Balance vs. Fault Blast Radius: Spreading vnodes everywhere smooths load but increases multi-node failure correlation in stateful replicated stores.'
      ],
      solution:
        'Map each physical node to V virtual tokens across a circular hash space (weighted by node capacity) — or use fixed hash slots / Maglev lookup tables — routing keys clockwise in O(log(N×V)) or O(1). For replication, walk clockwise skipping duplicate physical hosts/AZs; for hot-key protection in caches/CDNs, enforce a bounded-load cap with clockwise spillover.',
      consequences: {
        benefits: [
          'Only ~1/N of keys remap when a node joins or leaves, preventing Cache Avalanches and network storms.',
          'Virtual nodes reduce partition skew from >30% standard deviation down to <5% and spread failure recovery evenly across all survivors.',
          'Naturally supports heterogeneous server capacities by scaling vnode counts proportionally.'
        ],
        liabilities: [
          'Clients or proxies must maintain synchronized cluster membership views to avoid split-brain routing.',
          'Does not inherently solve single hot-key saturation without bounded-load spillover or L1 caching.',
          'Excessive vnode counts increase gossip overhead and widen multi-node failure blast radius in storage systems.'
        ]
      },
      antiPatterns: [
        {
          name: 'Naive `hash(key) % N` on Elastic Fleets',
          desc: 'Remaps ~90%+ of keys whenever N changes, turning a routine autoscaling event or single-node crash into a full cluster cache miss storm.'
        },
        {
          name: 'Replica Walk Without Host/AZ Deduplication',
          desc: 'Storing RF = 3 replicas on consecutive ring positions without skipping repeated physical hosts or racks silently collapses fault tolerance.'
        },
        {
          name: 'Unbounded Vnodes in Replicated Storage',
          desc: 'Assigning 512+ random vnodes per node in a 500-node database guarantees that any 3 simultaneous machine failures will overlap on at least one range and cause data loss.'
        }
      ],
      realWorldExamples: [
        'Apache Cassandra & Amazon Dynamo: Token ring with vnodes and rack-aware clockwise preference lists.',
        'Google Maglev & Envoy Proxy: O(1) Maglev consistent hashing tables for L4/L7 sticky load balancing at millions of RPS.',
        'Vimeo & Google Cloud CDN: Consistent Hashing with Bounded Loads (1.25x cap) to keep video cache hit ratios high without hot-video overload.'
      ]
    },

    simulatorPatterns: [
      {
        id: 'ring-vnodes',
        name: 'Hash Ring + Vnodes',
        bestFor: 'Distributed caches (Memcached/Twemproxy) & dynamic storage clusters',
        nodes: {
          app: 'Binary searches ring (O(log NV))',
          cache: 'Each server owns 150 vnodes',
          db: 'Shielded from churn storms'
        },
        steps: [
          'Each cache node hashes `nodeId#0..149` onto the `[0, 2^32 - 1]` ring.',
          'App hashes `key` and binary searches for the first vnode clockwise.',
          'If Node 3 crashes, its 150 vnodes disappear and ~1/N keys spread evenly across surviving nodes.',
          'Remaining (N-1)/N keys stay warm in cache; DB only absorbs the 1/N miss slice.'
        ],
        tradeoff: 'Best general-purpose balance of minimal churn, heterogeneous weights, and low variance. Requires synchronized membership view.'
      },
      {
        id: 'bounded-load',
        name: 'Bounded-Load Hashing',
        bestFor: 'Video CDNs & cache tiers exposed to viral hot keys (Vimeo, HAProxy)',
        nodes: {
          app: 'Checks target node load cap',
          cache: 'Capped at 1.25x avg load',
          db: 'Protected from hot-key meltdown'
        },
        steps: [
          'Compute cluster load cap: `cap = ceil(1.25 * total_inflight / N)`.',
          'Route `key` clockwise to its primary cache node on the ring.',
          'If primary node’s inflight requests < `cap`, serve from primary (high cache locality).',
          'If primary is saturated by a viral key, spill over clockwise to the next node below `cap`.'
        ],
        tradeoff: 'Prevents a single viral key from melting one shard while keeping cache locality tight. Requires lightweight real-time load tracking at the router.'
      },
      {
        id: 'rendezvous-hrw',
        name: 'Rendezvous (HRW) Hashing',
        bestFor: 'Small-to-medium fleets (N < 100) needing zero ring state & ranked replicas',
        nodes: {
          app: 'Scores hash(node, key) for all N',
          cache: 'Highest-scoring node wins',
          db: 'Top-R scores form replica list'
        },
        steps: [
          'For incoming `key`, App computes `score_i = hash(node_i, key)` for every active node.',
          'App routes the request to the node with `argmax(score_i)`.',
          'For RF = 3 replication, simply pick the top 3 highest-scoring nodes — no deduplication needed.',
          'If a node fails, only keys where it ranked #1 move cleanly to their #2 node.'
        ],
        tradeoff: 'Zero ring memory, mathematically minimal churn, and trivial preference lists. Downside: O(N) CPU per lookup does not scale to thousands of nodes.'
      },
      {
        id: 'fixed-slots',
        name: 'Fixed Hash Slots (Redis)',
        bestFor: 'Managed sharded stores needing atomic slot migration (Redis Cluster)',
        nodes: {
          app: 'Maps CRC16(key) % 16384',
          cache: 'Shards own contiguous slot ranges',
          db: 'Slots migrate atomically'
        },
        steps: [
          'Keyspace is permanently divided into 16,384 logical slots (`CRC16(key) & 16383`).',
          'Cluster assigns slot ranges (e.g., 0–5460, 5461–10922, 10923–16383) to physical primaries.',
          'Client performs O(1) slot lookup in a tiny local slot-to-node map.',
          'On scale-out, admin migrates individual slots cleanly without recomputing ring hashes.'
        ],
        tradeoff: 'O(1) lookup, tiny 2 KB cluster state, and clean live migration. Requires explicit slot rebalancing orchestration when nodes are added.'
      }
    ],

    tradeoffMatrix: [
      {
        strategy: 'Hash Ring + Vnodes',
        readLatency: 'O(log(N×V)) routing (~µs)',
        writeLatency: 'O(log(N×V)) routing',
        consistency: 'Depends on ring view sync',
        durability: 'High with AZ-aware RF=3',
        bestUseCase: 'Dynamic Memcached, Cassandra, general sharded services'
      },
      {
        strategy: 'Bounded-Load Ring',
        readLatency: 'O(log(N×V)) + load check',
        writeLatency: 'Spillover may warm 2+ nodes',
        consistency: 'Eventual (read-only caches)',
        durability: 'N/A (cache/CDN routing)',
        bestUseCase: 'CDNs, video streaming, hot-key-prone edge caches'
      },
      {
        strategy: 'Rendezvous (HRW)',
        readLatency: 'O(N) hash evaluations',
        writeLatency: 'O(N) hash evaluations',
        consistency: 'Deterministic across clients',
        durability: 'Clean top-R replica selection',
        bestUseCase: 'Small clusters (5–50 nodes), service discovery, proxies'
      },
      {
        strategy: 'Maglev Lookup Table',
        readLatency: 'O(1) single array lookup',
        writeLatency: 'O(1) lookup; O(M log M) rebuild',
        consistency: '~98% flow affinity on churn',
        durability: 'Stateless L4/L7 routing',
        bestUseCase: 'High-PPS L4 load balancers (Google Maglev, Envoy)'
      }
    ],

    capacityMath: {
      scenario: 'Interview Sizing: Cache Cluster Churn & Vnode Memory for a 20-Node Memcached Fleet (100M Keys)',
      steps: [
        '1. Modulo Disaster Baseline: Adding 1 node (20 → 21) with `hash(k) % N` remaps ~20/21 ≈ 95.2% of keys = 95.2M instant cache misses.',
        '2. Consistent Hashing Churn: Adding 1 node (20 → 21) on a ring remaps only ~1/21 ≈ 4.76% of keys = 4.76M keys (20x less DB shock).',
        '3. Vnode Variance Calculation: With V = 150 vnodes/node, total ring points = 20 × 150 = 3,000 entries. Partition size std-dev ≈ 1 / √V ≈ 1 / 12.2 ≈ 8.2% (vs. ~100% with V = 1).',
        '4. Client Routing Table Size: 3,000 entries × (8 B uint64 hash + 8 B node pointer) ≈ 48 KB per app server — fits completely inside CPU L2 cache!',
        '5. Lookup Cost: Binary search over 3,000 sorted integers takes at most ⌈log₂(3000)⌉ = 12 comparisons (~50 nanoseconds).'
      ]
    },

    interviewPlaybook: {
      scripts: [
        {
          level: 'Junior Bar',
          prompt: 'How would you shard a Redis/Memcached cluster across 10 servers?',
          answer:
            '"Instead of `hash(key) % 10` — which remaps ~90% of keys if a server fails — I will use Consistent Hashing on a 32-bit ring with ~150 virtual nodes per server. That keeps key distribution within ~8% variance and ensures losing 1 server only remaps ~10% of keys, spread evenly across the 9 survivors."'
        },
        {
          level: 'Senior Bar',
          prompt: 'Consistent hashing balanced our keys evenly, yet Shard #4 is still at 100% CPU. Why, and how do you fix it?',
          answer:
            '"Consistent hashing balances the KEYSPACE, not request volume — a single viral key still hashes to one vnode. For a stateless cache or CDN, I would switch to Consistent Hashing with Bounded Loads (capping each shard at 1.25x average load with clockwise spillover), or layer a 2-second in-process L1 cache on API servers and salt the hot key across K shards."'
        },
        {
          level: 'Staff Bar',
          prompt: 'Should we use 512 vnodes per node in our 200-node replicated key-value store?',
          answer:
            '"No — while 512 vnodes smooths storage balance, in a replicated store (RF=3) it scatters every node’s peers across almost the entire 200-node fleet. That means any 3 simultaneous node failures almost certainly overlap on a shared token range and lose quorum. I would instead use fixed logical partitions (like Dynamo/Redis slots) paired with Copysets or rack-aware placement groups so multi-node failure blast radius stays strictly bounded."'
        }
      ],
      traps: [
        {
          question: 'Trap 1: "Does consistent hashing guarantee zero cache misses when adding a node?"',
          answer:
            'No! Adding a node to an N-node cluster MUST move ~1/(N+1) of the keys onto the new empty node so it can take load. Consistent hashing guarantees the theoretical MINIMUM churn (~1/N), not zero churn.'
        },
        {
          question: 'Trap 2: "Does consistent hashing solve the Hot Key problem?"',
          answer:
            'No. Even with 1,000 virtual nodes, a single key `celebrity:1` still hashes to ONE point on the ring and hits ONE server. You need Bounded-Load spillover, L1 local caching, or key salting to handle hot keys.'
        },
        {
          question: 'Trap 3: "Why not use Jump Consistent Hash for our Memcached fleet?"',
          answer:
            'Jump Consistent Hash requires buckets to be contiguously numbered `0..N-1` — you cannot remove an arbitrary crashed node #4 out of 10 without renumbering nodes 5–9 and invalidating their keys. Use a Hash Ring, Rendezvous, or Maglev when arbitrary nodes can fail.'
        }
      ]
    },

    githubRepos: [
      {
        name: 'golang/groupcache',
        url: 'https://github.com/golang/groupcache/blob/master/consistenthash/consistenthash.go',
        tag: 'Canonical Implementation',
        description: 'Brad Fitzpatrick’s clean, ~80-line production Go implementation of Consistent Hashing with virtual nodes used inside groupcache.'
      },
      {
        name: 'buraksezer/consistent',
        url: 'https://github.com/buraksezer/consistent',
        tag: 'Bounded Loads',
        description: 'Production Go implementation of Consistent Hashing with Bounded Loads (Mirrokni et al.) used in distributed cache clusters.'
      },
      {
        name: 'envoyproxy/envoy',
        url: 'https://github.com/envoyproxy/envoy/tree/main/source/extensions/load_balancing_policies/maglev',
        tag: 'Hyperscale L7/L4',
        description: 'Envoy’s production C++ implementation of Google’s Maglev and Ring Hash load balancing policies.'
      }
    ],

    drills: [
      {
        id: 'ch-drill-1',
        difficulty: 'Junior → Senior',
        title: 'Drill 1: Compute Exact Key Migration & Rack-Aware Replica List',
        prompt:
          'You have a 4-node ring (A in AZ1, B in AZ1, C in AZ2, D in AZ3) with RF = 3. A key hashes clockwise to vnodes in the order: `A#12 → A#47 → B#03 → C#88 → D#19`. Which 3 physical nodes store the key under naive clockwise walk vs. AZ-aware placement?',
        hints: [
          'First deduplicate physical nodes so A is not chosen twice.',
          'Then check if AZ1 would hold 2 replicas if both A and B are picked.'
        ],
        solution:
          '1. Naive host-deduplicated walk: picks `[A, B, C]` (skips `A#47`). Risk: both A and B are in AZ1, so an AZ1 outage loses 2 of 3 replicas (losing quorum!).\n2. AZ-aware walk: picks `A` (AZ1), skips `A#47` (same host), skips `B#03` (same AZ1), picks `C` (AZ2), picks `D` (AZ3) → `[A, C, D]`. Now any single AZ outage loses at most 1 replica.'
      },
      {
        id: 'ch-drill-2',
        difficulty: 'Senior',
        title: 'Drill 2: Zero-Downtime Scale-Out of a Stateful Sharded Cache',
        prompt:
          'You run 10 Memcached nodes at 85% CPU with a 98% hit rate. Your database can only handle 3x its normal miss rate. You need to add 5 new Memcached nodes during business hours. Adding all 5 at once remaps 5/15 = 33% of keys instantly — which will melt the DB. How do you safely add them?',
        hints: [
          'What happens if you add 1 node at a time, or ramp up its vnode weight gradually?',
          'Think about how vnode counts control the exact % of keys migrated per step.'
        ],
        solution:
          '1. Gradual Weight Ramp-Up: Add 1 node at a time, starting with 10% of its target vnodes (e.g., 15 vnodes instead of 150), wait 2–3 minutes for those ~1% of keys to warm up, then step up 25% → 50% → 100%.\n2. Dual-Read / Shadow Warmup (advanced): Proxy reads to the old ring while asynchronously mirroring writes/fills to the new node before cutting traffic over.\n3. Combine with singleflight on the app tier so the 1% migrating keys do not stampede.'
      },
      {
        id: 'ch-drill-3',
        difficulty: 'Staff',
        title: 'Drill 3: Design Routing for a 50-Node Video Edge CDN with Viral Streams',
        prompt:
          'Your CDN PoP has 50 caching servers (40 Gbps NIC each). Normally 100,000 video chunks are evenly requested, but during a live sports final, 10 chunks suddenly draw 120 Gbps of traffic. Standard consistent hashing melts 3 servers while 47 sit idle. Design the routing policy.',
        hints: [
          '120 Gbps across 10 chunks = 12 Gbps per chunk, or if 1 chunk gets 60 Gbps it exceeds a single 40 Gbps NIC.',
          'How does Bounded-Load Consistent Hashing behave as load crosses the cap?'
        ],
        solution:
          'Use Consistent Hashing with Bounded Loads (`epsilon = 0.25`, cap = 1.25x average active streams/bandwidth per node):\n1. Normal chunks hash to 1 primary server → maximizes disk/RAM cache hit ratio (~99%).\n2. When a viral chunk saturates its primary server’s load cap, excess requests automatically spill clockwise to the 2nd, 3rd, and 4th servers on the ring.\n3. Only those 3–4 servers cache the hot chunk (minimal RAM duplication) while the other 46 servers stay undisturbed. When the match ends, load drops below cap and routing snaps back to the primary node automatically.'
      }
    ],

    ankiDeck: [
      {
        id: 'ch-anki-1',
        level: 'Intern',
        tag: 'Must Remember · Churn Math',
        front: 'When adding 1 node to an N-node cluster, roughly what fraction of keys remap under `hash(k) % N` vs. Consistent Hashing?',
        back: '• `hash(k) % N`: ~N/(N+1) (for N=10, ~91% of keys remap → Cache Avalanche).\n• Consistent Hashing: ~1/(N+1) (for N=10, only ~9% of keys remap).'
      },
      {
        id: 'ch-anki-2',
        level: 'Junior',
        tag: 'Must Remember · Virtual Nodes',
        front: 'What are the 3 main benefits of Virtual Nodes (Vnodes) on a consistent hash ring?',
        back: '1. Uniform load distribution (cuts partition variance from >30% down to ~5–8%).\n2. Even failure absorption (a dead node’s load spreads across ALL survivors, not 1 neighbor).\n3. Heterogeneous hardware support (assign more vnodes to bigger machines).'
      },
      {
        id: 'ch-anki-3',
        level: 'Senior',
        tag: 'Must Remember · Variants',
        front: 'Compare Consistent Hash Ring, Rendezvous (HRW), Jump Hash, and Maglev in one line each.',
        back: '• Ring + Vnodes: O(log NV), flexible arbitrary add/remove.\n• Rendezvous (HRW): O(N) lookup, zero ring state, trivial top-R replica list.\n• Jump Hash: O(ln N), zero memory, perfect balance, but ONLY tail add/remove (0..N-1).\n• Maglev: O(1) array lookup, ~98% flow affinity, ideal for L4 load balancers.'
      },
      {
        id: 'ch-anki-4',
        level: 'Senior',
        tag: 'Must Remember · Hot Keys',
        front: 'How does Consistent Hashing with Bounded Loads prevent hot-key meltdowns?',
        back: 'Each server is capped at `ceil((1 + ε) × avg_load)` (e.g., 1.25x). If a viral key pushes its primary server to the cap, excess requests spill clockwise to the next non-full server — preserving cache locality without overloading one shard.'
      },
      {
        id: 'ch-anki-5',
        level: 'Staff',
        tag: 'Must Remember · Blast Radius',
        front: 'Why can assigning TOO MANY random vnodes (e.g., 512+) hurt availability in a replicated storage cluster?',
        back: 'With high vnode counts, every node shares replica ranges with almost every other node. Any 3 simultaneous node failures anywhere in the cluster then have a near-100% chance of overlapping on a range and losing quorum. Fix: low vnodes / fixed partitions + Copysets.'
      }
    ],

    quiz: [
      {
        id: 'ch-q1',
        level: 'Intern',
        question: 'You have 9 cache servers using `hash(key) % 9`. One server crashes (leaving 8). Roughly what percentage of cached keys now route to the wrong server?',
        options: [
          '~11% (1/9)',
          '~25%',
          '~50%',
          '~89% (8/9)'
        ],
        correctIndex: 3,
        explanation: 'Changing the modulus from 9 to 8 changes `hash(key) % N` for almost every key (~8/9 ≈ 89%), causing a massive Cache Avalanche.'
      },
      {
        id: 'ch-q2',
        level: 'Junior',
        question: 'When walking clockwise on a hash ring with virtual nodes to pick RF = 3 replicas for a key, what critical rule must you enforce?',
        options: [
          'Always pick the 3 numerically closest vnode hashes, even if they share a server',
          'Skip vnodes belonging to physical hosts (and ideally AZs) already in the replica list',
          'Walk counterclockwise for reads and clockwise for writes',
          'Rehash the key 3 times with MD5'
        ],
        correctIndex: 1,
        explanation: 'Adjacent vnodes on the ring can belong to the same physical machine or rack. Deduplicating by physical host and Availability Zone ensures true fault tolerance.'
      },
      {
        id: 'ch-q3',
        level: 'Senior',
        question: 'Why is Google’s Jump Consistent Hash generally NOT a drop-in replacement for a hash ring in an elastic Memcached cluster?',
        options: [
          'It uses too much RAM to store the ring',
          'It produces terrible key imbalance',
          'It only supports adding/removing buckets at the end (`0..N-1`), not arbitrary failed interior nodes',
          'Its lookup time is O(N²)'
        ],
        correctIndex: 2,
        explanation: 'Jump Consistent Hash has O(1) memory and perfect balance, but assumes contiguous bucket IDs `0..N-1`. Removing a crashed node #3 out of 10 forces renumbering and breaks consistency.'
      },
      {
        id: 'ch-q4',
        level: 'Staff',
        question: 'A single live-stream chunk goes viral on your 40-node consistent-hashed edge CDN, saturating Server #7 while 39 servers are idle. Which routing change fixes this while preserving high cache hit rates?',
        options: [
          'Increase virtual nodes per server from 150 to 5,000',
          'Switch from MurmurHash3 to SHA-256',
          'Adopt Consistent Hashing with Bounded Loads (e.g., 1.25x cap with clockwise spillover)',
          'Switch to random round-robin load balancing for all chunks'
        ],
        correctIndex: 2,
        explanation: 'More vnodes or SHA-256 still map one key to one server, and random round-robin destroys cache hit rates across all 40 servers. Bounded-Load Consistent Hashing keeps normal keys on 1 server and spills only the viral key onto 2–3 neighbors.'
      }
    ],

    ste100: {
      definedTerms: [
        { term: 'Hash Ring', definition: 'A circular range of integer values (0 to 2^32 - 1) that holds both server positions and key positions.' },
        { term: 'Virtual Node (Vnode)', definition: 'One of many ring positions that maps to a single physical server to balance key distribution.' },
        { term: 'Key Churn', definition: 'The fraction of keys that move to a different server when a server joins or leaves.' },
        { term: 'Preference List', definition: 'The ordered list of distinct physical servers clockwise from a key that store its replicas.' },
        { term: 'Bounded Load', definition: 'A routing limit that caps each server at a fixed multiple of the average cluster load.' },
        { term: 'Hash Slot', definition: 'A fixed logical bucket (such as 0 to 16,383 in Redis) that maps keys to a shard.' },
        { term: 'Maglev Table', definition: 'A fixed-size lookup array that maps packet hashes to backend servers in O(1) time.' }
      ],
      pass1: {
        title: 'Core Function of Consistent Hashing',
        summary: 'Consistent hashing places keys and servers on one circular Hash Ring. Adding or removing a server moves only 1/N of the keys.',
        sections: [
          {
            heading: 'Why Modulo Hashing Fails',
            text: 'Modulo hashing computes hash(key) % N to pick a server. When N changes, almost every key gets a new remainder. A cache cluster loses most of its stored keys at once.'
          },
          {
            heading: 'Basic Ring Lookup Procedure',
            steps: [
              'Compute the hash value of each server and place it on the Hash Ring.',
              'Sort all server hash positions in an array or balanced tree.',
              'Compute the hash value of the incoming key.',
              'Search the sorted positions for the first server hash equal to or greater than the key hash.',
              'If the key hash exceeds the largest server position, wrap around to the first server.'
            ]
          },
          {
            heading: 'Core Rules',
            rules: [
              'Adding one server to an N-node ring moves only about 1/(N + 1) of all keys.',
              'Removing one server moves only its 1/N keys to the next clockwise server.',
              'Use a uniform hash function such as MurmurHash3 or xxHash to avoid key clustering.'
            ]
          }
        ]
      },
      pass2: {
        title: 'Virtual Nodes, Replication, and Modern Variants',
        summary: 'Use Virtual Nodes to balance load and spread failures. Pick the hashing variant that matches your cluster size and failure pattern.',
        sections: [
          {
            heading: 'Virtual Nodes and Hardware Weights',
            rules: [
              'Assign 100 to 256 Virtual Nodes per physical server to cut partition size variance below 10%.',
              'When a physical server fails, its scattered Virtual Nodes spread the lost load across all surviving servers.',
              'Assign more Virtual Nodes to servers with larger RAM or CPU capacity.'
            ]
          },
          {
            heading: 'Fault-Tolerant Replication Procedure',
            steps: [
              'Hash the key onto the Hash Ring.',
              'Walk clockwise from the key position to build the Preference List.',
              'Skip any Virtual Node that belongs to a physical server already in the list.',
              'Skip servers in the same rack or Availability Zone when higher fault isolation is required.',
              'Stop when the list contains R distinct physical servers.'
            ]
          },
          {
            heading: 'Variant Selection and Failure Controls',
            rules: [
              'Use Bounded Load (1.25x average cap) to spill viral hot-key traffic clockwise to the next non-full server.',
              'Use Rendezvous Hashing for small clusters (under 100 nodes) that need zero ring metadata.',
              'Use fixed Hash Slots (like Redis Cluster) when you need clean, atomic shard migration.',
              'Do not use Jump Consistent Hash if arbitrary interior servers can crash and leave the cluster.',
              'Synchronize ring membership through a coordinator or proxy to prevent split-brain routing.'
            ]
          }
        ]
      },
      pass3: {
        title: 'Interview Design and Capacity Procedure',
        summary: 'Justify consistent hashing with Key Churn math, size the routing table, and state how you handle hot keys.',
        sections: [
          {
            heading: 'Whiteboard Checklist',
            steps: [
              'Compare modulo Key Churn (N/(N + 1)) against consistent hashing Key Churn (1/(N + 1)).',
              'Choose 150 Virtual Nodes per server and verify the routing table fits in CPU cache.',
              'State the binary search lookup time as O(log(N * V)).',
              'Explain host and Availability Zone deduplication when walking the ring for replicas.',
              'Ramp up Virtual Nodes gradually when adding new cache servers to protect the database.'
            ]
          },
          {
            heading: 'Clear Tradeoff Statements',
            rules: [
              'State the churn limit: "Consistent hashing minimizes Key Churn to 1/N, not zero."',
              'State the hot-key limit: "Consistent hashing balances keys, not request volume; add Bounded Load or L1 caching for hot keys."',
              'State the variant choice: "Use fixed Hash Slots for managed storage and a Hash Ring for dynamic cache fleets."'
            ]
          }
        ]
      },
      pass4: {
        title: 'Hyperscale Routing and Blast-Radius Control',
        summary: 'At large scale, move from binary search to O(1) tables and bound multi-node failure overlap in storage clusters.',
        sections: [
          {
            heading: 'O(1) Load Balancing with Maglev',
            rules: [
              'Use a Maglev Table (such as 65,537 slots) for L4 load balancers that route millions of packets per second.',
              'Index the table in O(1) time to keep less than 1% load skew and high TCP flow affinity during churn.'
            ]
          },
          {
            heading: 'Storage Blast Radius and Topology',
            rules: [
              'Do not assign 500 or more random Virtual Nodes per server in a large replicated storage cluster.',
              'High Virtual Node counts pair every server with almost every other server, so any 3 simultaneous failures can lose quorum.',
              'Cap Virtual Nodes low (4 to 16) or pair fixed partitions with Copysets to bound failure blast radius.',
              'Use a dedicated routing proxy tier when fat-client connection counts or topology drift become too large.'
            ]
          },
          {
            heading: 'When Not to Use a Hash Ring',
            rules: [
              'Do not use a dynamic Hash Ring for fixed bucket counts; use Jump Consistent Hash with O(1) memory.',
              'Do not add more Virtual Nodes to fix a single hot key; use Bounded Load, key salting, or edge caching.'
            ]
          }
        ]
      }
    }
  },

  'bloom-filters': {
    id: 'bloom-filters',
    category: '3. Caching & Probabilistic Structures',
    title: 'Bloom Filters, HyperLogLog & Count-Min Sketch',
    subtitle:
      'How to trade a tiny, mathematically bounded error rate (e.g., 1%) for 100x–10,000x memory savings on membership tests, unique cardinality counting, and streaming frequency estimation.',
    readingTime: '24 min',
    sources: [
      'Burton H. Bloom (1970) — Space/Time Trade-offs in Hash Coding with Allowable Errors',
      'Flajolet et al. (2007) — HyperLogLog: The Analysis of a Near-Optimal Cardinality Estimation Algorithm',
      'Cormode & Muthukrishnan (2005) — An Improved Data Stream Summary: The Count-Min Sketch'
    ],
    goals: [
      {
        label: 'Understand',
        text: 'Why exact HashSets fail at billion-item scale and how probabilistic structures compress gigabytes into kilobytes.'
      },
      {
        label: 'Talk Tradeoffs',
        text: 'Pick the right sketch for the question: Membership (Bloom/Cuckoo), Cardinality (HyperLogLog), or Frequency (Count-Min Sketch).'
      },
      {
        label: 'Pass Interviews',
        text: 'Size a Bloom Filter bit array (`~10 bits/key` for 1% FP), explain zero false negatives, and merge HLL registers across shards.'
      },
      {
        label: 'Apply in Production',
        text: 'Use Bloom Filters in LSM-trees (RocksDB/Cassandra) & Cache Penetration defense, HLL in Redis (`PFADD`), and CMS in real-time heavy-hitter detection.'
      }
    ],

    levels: {
      layman: {
        headline: 'Trading 1% Guesswork for 1,000x Less Memory',
        analogy:
          'Imagine you are a bouncer at a club with 100 million VIP members. Carrying a giant phonebook of every full name is impossible. Instead, you keep a tiny checklist of 3-letter initials: when someone arrives, if their initials are NOT checked off, you know 100% for sure they are NOT on the list. If their initials ARE checked off, they are *probably* a VIP — so only then do you call the back office to double-check!',
        sections: [
          {
            title: 'The Three Questions Probabilistic Structures Answer',
            bullets: [
              '1. "Have I seen this before?" → Bloom Filter (Membership). Never misses a real member (0% false negatives), occasionally says "maybe" for a stranger (~1% false positives).',
              '2. "Roughly how many UNIQUE items have I seen?" → HyperLogLog (Cardinality). Counts 1 billion unique visitors using just 12 KB of memory — smaller than a single thumbnail image!',
              '3. "Roughly how OFTEN has this item appeared?" → Count-Min Sketch (Frequency). Finds trending hashtags or DDoS IP addresses in real time without storing a counter for every user on Earth.'
            ]
          },
          {
            title: 'Why Not Just Use Exact Lists?',
            body: 'Storing 1 billion 16-byte user IDs in an exact HashSet takes ~16+ GB of RAM (often 30–50 GB with pointer overhead) per metric! If you track unique viewers across 10,000 videos, exact sets would cost petabytes of RAM. Probabilistic structures give you a 99% accurate answer in a few kilobytes.'
          },
          {
            title: 'The Golden Rule of Approximation',
            body: 'You NEVER use probabilistic structures for bank balances or auth permissions. You use them as fast front-door filters (saving expensive disk/DB lookups) or for analytics where "1,024,300 ± 0.8%" is just as useful to a human as the exact integer.'
          }
        ],
        callout: {
          type: 'tip',
          title: 'One-Sentence Mental Model',
          text: 'Probabilistic data structures deliberately throw away the raw keys and keep only a tiny mathematical fingerprint — trading ~1% controlled error for 100x–10,000x less RAM.'
        }
      },

      intern: {
        headline: 'Bit Arrays, Leading Zeros & Sub-Linear Sketches Explained',
        analogy:
          'A Bloom Filter is a light-switch board (an array of `m` bits). Each item flips `k` switches ON. Checking an item means checking its `k` switches: if even ONE switch is OFF, the item was definitely never added!',
        sections: [
          {
            title: 'How a Bloom Filter Works',
            bullets: [
              'State: A bit array of `m` bits (all initialized to `0`) and `k` independent hash functions `h₁..hₖ`.',
              'Insert(x): Compute `h₁(x) % m`, ..., `hₖ(x) % m` and set all `k` bits to `1`. Time: O(k).',
              'Contains(x): Check those same `k` bit positions. If ANY bit is `0` → return `DEFINITELY NO` (0% false negatives). If ALL `k` bits are `1` → return `PROBABLY YES` (small false-positive chance if other keys happened to flip those bits).',
              'No Standard Delete: Flipping a `1` bit back to `0` could break another item that hashed to that same bit!'
            ]
          },
          {
            title: 'How HyperLogLog (HLL) Counts Billions in 12 KB',
            body: 'Coin-flip intuition: If you flip a fair coin and tell me your longest streak of heads was 3, you probably flipped ~8 times (`2³`). If your longest streak was 20 heads in a row, you probably flipped ~1,000,000 times (`2²⁰`)! HLL hashes each item into a random bitstring, counts the leading zeros, splits items into `m` buckets (e.g., 16,384 buckets in Redis, 6 bits each = 12 KB), tracks the max leading zeros per bucket, and takes the harmonic mean across buckets to crush outliers.'
          },
          {
            title: 'How Count-Min Sketch (CMS) Tracks Frequencies',
            body: 'A CMS is a small 2D grid of integer counters (`d` rows × `w` columns). To increment `x`, hash `x` with `d` different hash functions (one per row) and increment those `d` cells by 1. To query `freq(x)`, read those same `d` cells and return the MINIMUM value — because hash collisions can only OVER-count, never under-count!'
          }
        ],
        code: `// Minimal Bloom Filter (Intern -> Junior)
class BloomFilter {
  constructor(numBits = 1024, numHashes = 3) {
    this.m = numBits;
    this.k = numHashes;
    this.bits = new Uint8Array(Math.ceil(numBits / 8));
  }

  // Double hashing trick: h_i(x) = (h1(x) + i * h2(x)) % m
  _hashes(str) {
    let h1 = 0x811c9dc5, h2 = 0x01000193;
    for (let i = 0; i < str.length; i++) {
      const c = str.charCodeAt(i);
      h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
      h2 = Math.imul(h2 ^ c, 0x85ebca6b) >>> 0;
    }
    const positions = [];
    for (let i = 0; i < this.k; i++) {
      positions.push((h1 + i * h2) % this.m);
    }
    return positions;
  }

  add(item) {
    for (const pos of this._hashes(item)) {
      this.bits[pos >> 3] |= 1 << (pos & 7);
    }
  }

  mightContain(item) {
    for (const pos of this._hashes(item)) {
      if ((this.bits[pos >> 3] & (1 << (pos & 7))) === 0) return false;
    }
    return true;
  }
}`,
        callout: {
          type: 'ddia',
          title: 'The Magic Numbers to Memorize for Interviews',
          text: 'Bloom Filter at 1% false-positive rate ≈ 9.6 bits (~1.2 bytes) per element with k = 7 hashes (every extra 4.8 bits/item cuts FP rate by 10x!). Redis HyperLogLog = 12 KB fixed size with 0.81% standard error up to 2⁶⁴ items.'
        }
      },

      junior: {
        headline: 'Sizing Formulas, Deletions & Real-World Use Cases',
        analogy:
          'Knowing the structures is step one; knowing their exact error guarantees (one-sided vs. two-sided) and when they break is what gets you through a Junior-to-Senior design loop.',
        sections: [
          {
            title: 'Exact Error Guarantees (Know Which Way They Lie!)',
            bullets: [
              'Bloom Filter: One-sided error. NEVER false negatives; false positives occur with probability `p ≈ (1 - e^(-kn/m))^k`. Optimal hashes: `k = (m/n) * ln(2) ≈ 0.693 * (m/n)`.',
              'HyperLogLog: Two-sided relative error. Standard error ≈ `1.04 / √m`. With `m = 16,384` registers (Redis), error is `1.04 / 128 ≈ 0.81%` (either slightly over or under).',
              'Count-Min Sketch: One-sided error. NEVER under-counts (`est >= true_count`). Over-count is bounded by `ε * N` with probability `1 - δ` when `w = ceil(e / ε)` and `d = ceil(ln(1 / δ))`.'
            ]
          },
          {
            title: 'Supporting Deletions: Counting Bloom vs. Cuckoo Filters',
            bullets: [
              'Counting Bloom Filter: Replaces each 1-bit cell with a 4-bit counter (increment on add, decrement on delete). Works, but uses 4x more memory and risks counter overflow.',
              'Cuckoo Filter (Fan et al., CoNEXT 2014): Stores compact fingerprints inside a Cuckoo hash table. Supports fast `delete()`, uses LESS space than a Bloom Filter when target FP rate < 3%, and has better CPU cache locality (only 2 bucket lookups instead of k random bit lookups).'
            ]
          },
          {
            title: 'Where You Actually Use Them in Production',
            bullets: [
              'Bloom Filters: LSM-Tree databases (RocksDB, LevelDB, Cassandra, HBase) attach a Bloom Filter to every SSTable on disk to skip 99% of disk seeks for non-existent keys; Cache Penetration protection; Web crawlers checking visited URLs; Chrome Safe Browsing (malicious URL pre-filter).',
              'HyperLogLog: Redis `PFADD` / `PFCOUNT` / `PFMERGE` for unique daily active users (DAU), unique ad impressions, and `COUNT(DISTINCT user_id)` in ClickHouse / BigQuery / Presto.',
              'Count-Min Sketch: Real-time heavy-hitter detection (top-K trending queries, DDoS IP rate monitoring, network flow accounting, hot-key detection in caches).'
            ]
          }
        ],
        callout: {
          type: 'warn',
          title: 'Watch Out for Bloom Filter Saturation!',
          text: 'A Bloom Filter’s capacity `n` must be estimated up front. If you size a filter for 1M items and insert 10M items, nearly all bits flip to `1` and the false-positive rate explodes toward 100% — silently rendering the filter useless! Monitor fill ratio (target <= 50% ones) or use a Scalable Bloom Filter.'
        }
      },

      senior: {
        headline: 'Distributed Merging (CRDTs), LSM-Tree Tuning & Heavy Hitters',
        analogy:
          'The secret superpower of Bloom Filters, HyperLogLog, and Count-Min Sketch is that they are all linear/monoid sketches: 500 edge servers can each maintain a local 12 KB sketch and merge them into a global answer with a single bitwise OR, element-wise MAX, or element-wise ADD — zero raw data transfer!',
        sections: [
          {
            title: 'Distributed Sketch Merging (MapReduce & Streaming Superpower)',
            bullets: [
              'Bloom Filter Union: Given two Bloom Filters of the same `(m, k)` and hash seeds, `BF_union = BF_A | BF_B` (bitwise OR). Intersection is bitwise AND (with slightly higher FP rate).',
              'HyperLogLog Union (`PFMERGE`): Given two HLLs with identical register count `m`, `HLL_union[i] = max(HLL_A[i], HLL_B[i])` for every register `i`. This makes HLL a commutative, associative, idempotent CRDT! Compute 7-day unique users by merging 7 daily 12 KB HLLs in microseconds.',
              'Count-Min Sketch Union: Given two sketches with identical `(w, d)` and hash seeds, `CMS_union[r][c] = CMS_A[r][c] + CMS_B[r][c]`. Aggregate global per-IP QPS across 100 API gateways without shipping raw logs.'
            ]
          },
          {
            title: 'Bloom Filters Inside LSM-Tree Storage Engines (RocksDB / Cassandra)',
            body: 'In an LSM-Tree, a point lookup for a missing key would otherwise binary-search every immutable SSTable across L0..L6 on SSD. Attaching a 10-bit/key Bloom Filter to each SSTable (~1.2% overhead) eliminates 99% of unnecessary disk reads. Senior optimization: Ribbon Filters (Meta/RocksDB) save ~30% RAM over standard Bloom Filters for static SSTables, and Prefix Bloom Filters accelerate range scans like `WHERE tenant_id = X`.'
          },
          {
            title: 'Top-K Heavy Hitters: Combining Count-Min Sketch + Min-Heap',
            body: 'A Count-Min Sketch can tell you the frequency of a GIVEN key, but it cannot list the top-K keys by itself (it does not store key names!). Standard streaming architecture: pair a CMS with a small Min-Heap of size K. On every event `x`, increment `CMS(x)`, query `est = CMS.query(x)`, and if `est > heap.min`, insert/update `(x, est)` in the heap. Memory: O(w × d + K) instead of O(unique keys).'
          }
        ],
        code: `// Count-Min Sketch + Min-Heap Heavy-Hitter Pattern (Senior)
class CountMinSketch {
  constructor(width = 2048, depth = 4) {
    this.w = width;
    this.d = depth;
    this.table = Array.from({ length: depth }, () => new Uint32Array(width));
    this.seeds = [0x9e3779b1, 0x85ebca77, 0xc2b2ae3d, 0x27d4eb2f];
  }

  _hash(str, seed) {
    let h = seed;
    for (let i = 0; i < str.length; i++) {
      h = Math.imul(h ^ str.charCodeAt(i), 0x01000193) >>> 0;
    }
    return h % this.w;
  }

  add(key, count = 1) {
    for (let r = 0; r < this.d; r++) {
      this.table[r][this._hash(key, this.seeds[r])] += count;
    }
  }

  estimate(key) {
    let min = Infinity;
    for (let r = 0; r < this.d; r++) {
      const val = this.table[r][this._hash(key, this.seeds[r])];
      if (val < min) min = val;
    }
    return min;
  }

  // Distributed merge across shards (element-wise addition)
  merge(other) {
    for (let r = 0; r < this.d; r++) {
      for (let c = 0; c < this.w; c++) {
        this.table[r][c] += other.table[r][c];
      }
    }
  }
}`,
        callout: {
          type: 'ddia',
          title: 'Conservative Update for Count-Min Sketch',
          text: 'When incrementing a key in a CMS (if you never need deletions), only increment the cells equal to the CURRENT minimum instead of all `d` cells! This "Conservative Update" trick dramatically reduces over-counting error for skewed Zipfian streams at zero extra memory cost.'
        }
      },

      staff: {
        headline: 'CPU Cache Locality, HLL++ Bias Correction & Modern Filter Zoo',
        analogy:
          'At Staff scale, a standard Bloom Filter’s `k = 7` random bit lookups trigger 7 separate L3/DRAM cache misses (~700 ns) per query — wasting CPU cycles. Modern production engines replace textbook sketches with cache-line-aligned Blocked Bloom Filters, Xor/Ribbon Filters, and HLL++.',
        sections: [
          {
            title: 'Modern Filter Evolution Beyond Textbook Bloom Filters',
            bullets: [
              'Blocked / Cache-Line Bloom Filters: First hash picks ONE 64-byte (512-bit) CPU cache line; all `k` remaining bit probes happen inside that single cache line. Trades a tiny bump in FP rate for 5x–7x faster lookups (1 DRAM fetch instead of 7).',
              'Xor Filters & Ribbon Filters (Static Datasets): For immutable data (like RocksDB SSTables or compiled blocklists), Xor Filters need only `1.23 × log₂(1/p)` bits/key (~8.2 bits for 1% FP vs. 9.6 for Bloom) and always do just 3 memory lookups. Meta’s Ribbon Filters save ~30% memory in RocksDB at petabyte scale.',
              'Quotient & Cuckoo Filters: Support dynamic inserts, deletes, and merging while staying cache-friendly.'
            ]
          },
          {
            title: 'HyperLogLog++ (Google, EDBT 2013) Production Refinements',
            bullets: [
              '64-Bit Hashes: Original HLL used 32-bit hashes, which suffer hash collisions once cardinality passes ~1 billion. HLL++ uses 64-bit hashes, scaling cleanly past 10¹⁸ items.',
              'Sparse Representation: If a bucket only has 5 unique visitors, allocating a full 12 KB dense HLL array wastes memory across millions of small entities (e.g., per-post unique views). HLL++ (and Redis!) starts in a tiny sparse sorted-list format (~bytes) and automatically promotes to 12 KB dense format only when cardinality grows.',
              'Empirical Bias Correction & LinearCounting: Raw HLL has systematic bias at low cardinalities (`< 5m`); HLL++ blends LinearCounting for small sets and empirical bias tables for medium sets.'
            ]
          },
          {
            title: 'Staff Judgment: Beware Composition & Cardinality Intersection',
            body: 'HLL unions (`A ∪ B`) are exact-error and trivial (`max` per register), but HLL INTERSECTIONS (`|A ∩ B| = |A| + |B| - |A ∪ B|` via Inclusion-Exclusion) suffer catastrophic relative error when overlap is small (e.g., 1% overlap of two 10M sets has ±0.8% error on 20M = ±160k noise, drowning out the 100k signal!). For set intersections in ad-tech or audience targeting, use Theta Sketches (Apache DataSketches) or Roaring Bitmaps instead of HLL.'
          }
        ],
        callout: {
          type: 'tip',
          title: 'The HLL Intersection Trap (Staff Interview Gold)',
          text: 'If an interviewer asks "Can we compute unique users who saw Ad A AND bought Product B by intersecting two HyperLogLogs?", say NO: Inclusion-Exclusion magnifies relative error when the intersection is small. Propose Apache DataSketches Theta Sketch or compressed Roaring Bitmaps instead.'
        }
      }
    },

    designPattern: {
      patternName: 'Probabilistic Sketch & Pre-Filter Pattern',
      category: 'Space-Efficient Analytics & Fast-Path Filtering Pattern',
      context:
        'A high-throughput system must answer membership, distinct-count, or frequency queries over hundreds of millions to billions of keys in real time, where exact HashSets or HashMaps would consume tens of gigabytes of RAM per node and blow memory budgets or network bandwidth.',
      problem:
        'How do you answer membership, cardinality, and frequency queries in O(1) time and sub-linear (kilobyte-to-megabyte) memory across distributed shards while keeping errors strictly bounded and mergeable?',
      forces: [
        'Accuracy vs. Memory: Exact data structures scale as O(N) memory; probabilistic sketches scale as O(1) or O(log log N) at the cost of bounded error.',
        'One-Sided vs. Two-Sided Error: Pre-filters (Bloom/Cuckoo) must guarantee 0% false negatives so valid requests are never dropped; analytics (HLL) can tolerate symmetric ±1% error.',
        'Mutability vs. Compression: Static filters (Xor/Ribbon) achieve the tightest memory footprint, whereas dynamic workloads need Cuckoo or Scalable Bloom Filters.',
        'Local Speed vs. Global Aggregation: Distributed edge nodes must aggregate metrics without shipping raw event streams.'
      ],
      solution:
        'Select a purpose-built sketch matched to the exact query type — Bloom/Cuckoo/Ribbon Filter for negative-lookup short-circuiting, HyperLogLog++ for distinct cardinality, or Count-Min Sketch (+ Min-Heap) for streaming frequency/heavy hitters — sized from explicit `(ε, δ)` error budgets and merged via associative register operations across shards.',
      consequences: {
        benefits: [
          '100x–10,000x RAM reduction compared to exact HashSets/HashMaps (e.g., 12 KB for 1B unique users).',
          'O(1) deterministic latency with zero lock-heavy resizing pauses.',
          'Trivially mergeable across distributed nodes (bitwise OR, register MAX, cell ADD) for real-time rollups.'
        ],
        liabilities: [
          'Controlled approximation: cannot be used as a source of truth for billing, inventory, or access control.',
          'Capacity planning required: overfilling a fixed Bloom Filter silently degrades false-positive rates toward 100%.',
          'Limited algebraic operations: standard Bloom Filters cannot delete; HLLs cannot accurately compute small intersections.'
        ]
      },
      antiPatterns: [
        {
          name: 'Using HLL Inclusion-Exclusion for Small Intersections',
          desc: 'Computing `|A ∩ B| = |A| + |B| - |A ∪ B|` on two HLLs when overlap is <5% yields garbage estimates because ±0.8% error on the union overwhelms the small intersection.'
        },
        {
          name: 'Unmonitored Bloom Filter Saturation',
          desc: 'Inserting 5x more keys than a Bloom Filter was sized for fills the bit array with 1s, turning it into a slow no-op that lets 100% of bad traffic hit the database.'
        },
        {
          name: 'Using Probabilistic Filters for Exact Auth or Billing',
          desc: 'Using a Bloom Filter as a blocklist without a fallback exact check will falsely block ~1% of legitimate users.'
        }
      ],
      realWorldExamples: [
        'RocksDB, LevelDB & Apache Cassandra: Per-SSTable Bloom and Ribbon Filters eliminate 99% of unnecessary SSD point reads.',
        'Redis (`PFADD`/`PFCOUNT`) & Google BigQuery (`APPROX_COUNT_DISTINCT`): HyperLogLog++ for 12 KB billion-scale unique counting.',
        'Cloudflare & Twitter/X: Count-Min Sketch + Heavy-Hitter heaps for real-time DDoS detection and trending topic extraction.'
      ]
    },

    simulatorPatterns: [
      {
        id: 'bloom-shield',
        name: 'Bloom Filter Pre-Filter',
        bestFor: 'Stopping Cache Penetration & skipping empty LSM-tree SSTable reads',
        nodes: {
          app: 'Queries in-memory Bloom Filter',
          cache: 'Only checked on "maybe yes"',
          db: 'Shielded from non-existent keys'
        },
        steps: [
          'App receives `GET /users/fake_id_999` and probes the local Bloom Filter (k = 7 hashes, ~100 ns).',
          'At least 1 bit is `0` → Filter returns `DEFINITELY NOT PRESENT` (0% false negatives).',
          'App immediately returns HTTP 404 without touching Redis or Postgres.',
          'Only valid keys (plus ~1% false positives) proceed to Cache/DB lookup.'
        ],
        tradeoff: 'Cuts DB load from random-ID attacks by 99% in ~1.2 bytes/key. Downside: cannot delete keys without rebuilding or switching to a Cuckoo Filter.'
      },
      {
        id: 'hll-rollup',
        name: 'Distributed HLL Rollup',
        bestFor: 'Real-time unique visitors (DAU/WAU/MAU) across sharded services',
        nodes: {
          app: 'Calls PFADD on local/shard HLL',
          cache: '12 KB Redis HLL per time bucket',
          db: 'Stores merged 12 KB snapshots'
        },
        steps: [
          'Each API server hashes `user_id` into today’s Redis HyperLogLog (`PFADD dau:2026-05-01 user_id`).',
          'Redis updates the max leading-zero count in 1 of 16,384 6-bit registers (12 KB fixed RAM).',
          'To compute 7-day WAU, call `PFMERGE` across 7 daily 12 KB keys (element-wise MAX).',
          'Returns unique count across 100M+ users in < 1 ms with ~0.81% standard error.'
        ],
        tradeoff: '10,000x smaller than exact sets and trivially mergeable across time/regions. Downside: ~0.81% error and unsuitable for small set intersections.'
      },
      {
        id: 'cms-heavy-hitters',
        name: 'Count-Min Sketch + Heap',
        bestFor: 'Real-time Top-K trending queries, hot-key detection & DDoS rate tracking',
        nodes: {
          app: 'Streams events into CMS + Heap',
          cache: 'Fixed d×w counter grid in RAM',
          db: 'Receives periodic Top-K snapshots'
        },
        steps: [
          'Every incoming request hashes `key` into `d = 4` rows of width `w = 2048` and increments those cells.',
          'App reads the minimum of those 4 cells (`est`) to bound collision over-counting.',
          'If `est` exceeds the smallest entry in a K-sized Min-Heap, update the Top-K leaderboard.',
          'Across shards, sum the `d × w` matrices element-wise to get exact global heavy hitters.'
        ],
        tradeoff: 'Constant memory regardless of cardinality; never under-counts. Downside: small-frequency tail items suffer collision noise; pair with a heap to track key names.'
      },
      {
        id: 'cuckoo-dynamic',
        name: 'Cuckoo Filter (Deletable)',
        bestFor: 'Dynamic membership sets requiring deletes (active sessions, revocations)',
        nodes: {
          app: 'Checks 2 candidate buckets',
          cache: 'Stores compact f-bit fingerprints',
          db: 'Authoritative fallback on hit'
        },
        steps: [
          'Compute short fingerprint `f = fingerprint(key)` and two candidate buckets `i₁` and `i₂ = i₁ ⊕ hash(f)`.',
          'On Insert: place `f` in `i₁` or `i₂`; if full, kick out an existing entry to its alternate bucket (Cuckoo eviction).',
          'On Lookup: check only 2 cache-friendly buckets for `f`.',
          'On Delete: remove 1 matching copy of `f` from `i₁` or `i₂` cleanly — zero false negatives.'
        ],
        tradeoff: 'Supports O(1) deletes and uses less RAM than Bloom Filters for FP < 3%. Downside: inserts can fail once load factor exceeds ~95%.'
      }
    ],

    tradeoffMatrix: [
      {
        strategy: 'Bloom Filter',
        readLatency: 'O(k) bit probes (~100 ns)',
        writeLatency: 'O(k) bit sets (no delete)',
        consistency: '0% FN, ~1% FP (one-sided)',
        durability: 'Rebuildable from DB/SSTable',
        bestUseCase: 'LSM-tree SSTables, Cache Penetration defense, URL crawlers'
      },
      {
        strategy: 'Cuckoo Filter',
        readLatency: 'O(1) (2 bucket probes)',
        writeLatency: 'O(1) amortized + DELETE',
        consistency: '0% FN, <1% FP (one-sided)',
        durability: 'Rebuildable / snapshotable',
        bestUseCase: 'Dynamic blocklists, active session/revocation filters'
      },
      {
        strategy: 'HyperLogLog++',
        readLatency: 'O(m) register scan (< 1 ms)',
        writeLatency: 'O(1) register max update',
        consistency: '±0.81% std error (two-sided)',
        durability: '12 KB compact binary blob',
        bestUseCase: 'Billion-scale DAU/MAU, ad reach, SQL APPROX_COUNT_DISTINCT'
      },
      {
        strategy: 'Count-Min Sketch',
        readLatency: 'O(d) cell min (~50 ns)',
        writeLatency: 'O(d) cell increments',
        consistency: 'Never under-counts (ε·N bound)',
        durability: 'Mergeable counter matrix',
        bestUseCase: 'Top-K heavy hitters, hot-key detection, DDoS rate monitoring'
      }
    ],

    capacityMath: {
      scenario: 'Interview Sizing: Bloom Filter vs. Exact HashSet for 100M Existing User IDs (1% FP Target)',
      steps: [
        '1. Exact HashSet Baseline: 100M × 16-byte UUIDs + ~48 bytes HashSet/object overhead ≈ 6.4 GB of RAM per server.',
        '2. Bloom Filter Bits Needed: Formula `m = -(n × ln(p)) / (ln 2)²` ≈ `100M × 9.585 bits` ≈ 958.5M bits.',
        '3. Convert to Megabytes: 958,500,000 bits / 8 / 1,048,576 ≈ 114.3 MB (a ~56x memory reduction vs. HashSet!).',
        '4. Optimal Hash Functions: `k = (m / n) × ln(2) ≈ 9.585 × 0.693 ≈ 6.64 → k = 7` hashes per lookup.',
        '5. Contrast with HyperLogLog: Counting how many of those 100M users visited today takes only 12 KB in Redis HLL — over 500,000x smaller than the exact HashSet!'
      ]
    },

    interviewPlaybook: {
      scripts: [
        {
          level: 'Junior Bar',
          prompt: 'How do you stop attackers from flooding `/api/users/{random_id}` with fake IDs that miss Redis and hit Postgres?',
          answer:
            '"That is Cache Penetration. I will put a Bloom Filter containing all valid user IDs in front of the cache — sized at ~10 bits per user (~120 MB for 100M users) for a 1% false-positive rate. Since a Bloom Filter has zero false negatives, 99% of fake IDs are rejected in memory in nanoseconds, and I will cache short-TTL null sentinels for the remaining 1%."'
        },
        {
          level: 'Senior Bar',
          prompt: 'We need real-time unique visitor counts for 1 million individual creator pages over the last 1 day, 7 days, and 30 days. How do you store it?',
          answer:
            '"Exact sets would explode RAM. I will store one daily HyperLogLog per page in Redis/ClickHouse. Small pages use sparse HLL encoding (~bytes), while viral pages cap out at 12 KB fixed RAM with 0.81% error. For 7-day or 30-day unique counts, I simply `PFMERGE` the daily HLL registers (element-wise MAX) on the fly without deduplicating raw user IDs."'
        },
        {
          level: 'Staff Bar',
          prompt: 'Our RocksDB cluster has 10 billion keys and Bloom Filters are consuming 12 GB of RAM per node, plus causing L3 cache misses. How do we optimize?',
          answer:
            '"First, switch from standard Bloom Filters to Cache-Line Blocked Bloom Filters so all `k` probes hit a single 64-byte CPU cache line (1 DRAM fetch instead of 7). Second, for immutable L3–L6 SSTables, migrate to Meta’s Ribbon Filters — cutting filter RAM by ~30% at the same FP rate. Third, apply tiered FP rates (e.g., 0.1% at L0–L2, 1%–5% at bottommost L6, or disable filters on L6 where 90% of keys live and a lookup is likely a true hit anyway)."'
        }
      ],
      traps: [
        {
          question: 'Trap 1: "Can a Bloom Filter ever return a False Negative?"',
          answer:
            'No — assuming you never delete bits from a standard Bloom Filter and the key was actually inserted before querying. A `0` bit is a 100% mathematical proof the element is absent. Only False Positives are possible.'
        },
        {
          question: 'Trap 2: "If we have 100M users in a Bloom Filter and 10M users delete their accounts, can we just flip their bits back to 0?"',
          answer:
            'Never! Those `1` bits are shared with other active users via hash collisions; clearing them introduces False Negatives and breaks active accounts. Use a Cuckoo Filter, a Counting Bloom Filter, or periodically rebuild the Bloom Filter asynchronously from a DB snapshot.'
        },
        {
          question: 'Trap 3: "Can we use two HyperLogLogs to measure the exact overlap of two small user cohorts?"',
          answer:
            'No. Inclusion-Exclusion (`|A| + |B| - |A ∪ B|`) amplifies relative error catastrophically when `|A ∩ B|` is small compared to `|A ∪ B|`. Use Theta Sketches or Roaring Bitmaps for set intersections.'
        }
      ]
    },

    githubRepos: [
      {
        name: 'RedisBloom/RedisBloom',
        url: 'https://github.com/RedisBloom/RedisBloom',
        tag: 'Production Module',
        description: 'Official Redis probabilistic data structures module implementing Scalable Bloom Filters, Cuckoo Filters, Count-Min Sketch, and Top-K.'
      },
      {
        name: 'apache/datasketches-java',
        url: 'https://github.com/apache/datasketches-java',
        tag: 'Industry Standard',
        description: 'Apache DataSketches — production-grade HLL, Theta Sketches (for intersections), CPC, KLL quantiles, and Frequent Items used in Druid, Pinot, and Spark.'
      },
      {
        name: 'facebook/rocksdb',
        url: 'https://github.com/facebook/rocksdb/tree/main/util',
        tag: 'Storage Internals',
        description: 'RocksDB’s C++ implementations of Cache-Local Blocked Bloom Filters and Ribbon Filters used at petabyte scale.'
      }
    ],

    drills: [
      {
        id: 'bf-drill-1',
        difficulty: 'Junior → Senior',
        title: 'Drill 1: Size a Bloom Filter for a Web Crawler (1 Billion URLs)',
        prompt:
          'You are building a distributed web crawler that will visit 1 billion URLs and must avoid re-crawling already-seen URLs. You have a 2 GB RAM budget for the URL deduplication filter. What false-positive rate can you achieve, and how many hash functions `k` should you use?',
        hints: [
          '2 GB = 2 × 10⁹ bytes ≈ 16 billion bits for 1 billion URLs → 16 bits/URL.',
          'Recall: ~4.8 bits/item per 10x reduction in FP rate (10 bits ≈ 1%, 14.4 bits ≈ 0.1%).'
        ],
        solution:
          '1. Bits per key: `m / n = (2 × 8 × 10⁹ bits) / 10⁹ keys = 16 bits/key`.\n2. Optimal hash count: `k = 16 × ln(2) ≈ 11.09 → k = 11` hash functions.\n3. Resulting FP rate: `p ≈ (0.6185)^(m/n) = (0.6185)^16 ≈ 0.00046` (~0.046%, less than 1 in 2,000!).\n4. Tradeoff note: A 0.046% FP rate means 0.046% of brand-new URLs are skipped as "already seen" — acceptable for a web crawler, saving ~80+ GB of RAM compared to storing raw URL strings.'
      },
      {
        id: 'bf-drill-2',
        difficulty: 'Senior',
        title: 'Drill 2: Design a Real-Time Hot-Key Detector Across 50 API Gateways',
        prompt:
          'You want to detect any cache key receiving > 10,000 QPS globally across 50 API gateway servers within 5 seconds so you can automatically enable local L1 caching for that key. You cannot send every request log to a central server. Design the telemetry pipeline.',
        hints: [
          'You need frequency estimation per key + global aggregation across 50 nodes.',
          'Count-Min Sketch merges via simple element-wise addition.'
        ],
        solution:
          '1. On each of the 50 gateways, maintain a tiny Count-Min Sketch (e.g., `d = 4, w = 4096` → `4 × 4096 × 4 B = 64 KB`) reset every 5 seconds, plus a local Top-100 candidate Min-Heap.\n2. Every 5 seconds, each gateway sends its 64 KB sketch + top-100 key names to a lightweight aggregator (total network: 50 × 64 KB = 3.2 MB / 5s).\n3. Aggregator sums the 50 matrices element-wise into a global CMS, queries the union of candidate key names, and broadcasts any key exceeding 50,000 hits / 5s (10k QPS) to all gateways to enable a 5-second L1 cache.'
      },
      {
        id: 'bf-drill-3',
        difficulty: 'Staff',
        title: 'Drill 3: Debug Why Rolling-Window Unique Counts Drifted in Production',
        prompt:
          'A team uses Redis HyperLogLog (`PFADD`) to count unique users per hour, then computes "users who visited BOTH the Homepage AND the Checkout Page" via `PFCOUNT(home) + PFCOUNT(checkout) - PFCOUNT(PFMERGE(home, checkout))`. On a day with 10M homepage visits and 50k checkouts, the dashboard occasionally displays NEGATIVE conversion counts (-12,000 users)! Why, and how do you fix it?',
        hints: [
          'What is 0.81% standard error on 10,000,000?',
          'Compare that error magnitude to the 50,000 true intersection.'
        ],
        solution:
          'Root Cause: 0.81% standard error on 10M is ±81,000 users! When you subtract `|A ∪ B|` from `|A| + |B|`, the ±81,000 noise easily overwhelms the 50,000 true overlap, even producing negative numbers.\nFixes:\n1. Direct Event Tracking (simplest): Emit a dedicated `checkout_after_home` event into its own single HLL when the user converts.\n2. General Ad-Hoc Intersections: Replace HLL with Apache DataSketches Theta Sketch (which supports bounded-error intersections) or compressed Roaring Bitmaps if user IDs are dense 32-bit integers.'
      }
    ],

    ankiDeck: [
      {
        id: 'bf-anki-1',
        level: 'Intern',
        tag: 'Must Remember · Sizing',
        front: 'What is the rule-of-thumb memory cost and hash count for a Bloom Filter at 1% false-positive rate?',
        back: '~9.6 bits (~1.2 bytes) per element with `k = 7` hash functions. Adding ~4.8 bits/element reduces the false-positive rate by another 10x (e.g., ~14.4 bits/element for 0.1% FP).'
      },
      {
        id: 'bf-anki-2',
        level: 'Junior',
        tag: 'Must Remember · Error Direction',
        front: 'Which direction do Bloom Filters, HyperLogLog, and Count-Min Sketch err?',
        back: '• Bloom Filter: One-sided — 0% false negatives, small % false positives.\n• HyperLogLog: Two-sided — ±0.81% standard relative error (12 KB in Redis).\n• Count-Min Sketch: One-sided — NEVER under-counts (can only over-count due to hash collisions).'
      },
      {
        id: 'bf-anki-3',
        level: 'Junior',
        tag: 'Must Remember · Deletions',
        front: 'Why can’t you delete from a standard Bloom Filter, and what are the two main alternatives?',
        back: 'Clearing a `1` bit to `0` can corrupt other keys that hashed to the same bit (creating false negatives). Alternatives:\n1. Cuckoo Filter (stores fingerprints in 2 buckets; supports deletes & uses less RAM for FP < 3%).\n2. Counting Bloom Filter (4-bit counters per slot; 4x RAM).'
      },
      {
        id: 'bf-anki-4',
        level: 'Senior',
        tag: 'Must Remember · Merging',
        front: 'How do you merge two distributed Bloom Filters, HyperLogLogs, and Count-Min Sketches?',
        back: '• Bloom Filter union: Bitwise OR.\n• HyperLogLog union (`PFMERGE`): Element-wise MAX of registers.\n• Count-Min Sketch union: Element-wise ADD of counter cells.\n(All require identical dimensions & hash seeds.)'
      },
      {
        id: 'bf-anki-5',
        level: 'Staff',
        tag: 'Must Remember · LSM & HLL Limits',
        front: 'How do RocksDB Ribbon/Blocked Bloom Filters improve on standard Bloom Filters, and why shouldn’t you intersect HLLs?',
        back: '• Blocked Bloom Filters keep all `k` probes in 1 CPU cache line (1 DRAM fetch); Ribbon Filters cut static SSTable RAM by ~30%.\n• HLL intersection via `|A|+|B|-|A∪B|` blows up relative error on small overlaps — use Theta Sketches or Roaring Bitmaps instead.'
      }
    ],

    quiz: [
      {
        id: 'bf-q1',
        level: 'Intern',
        question: 'A Bloom Filter in front of your database returns `false` for `user_id = 48291`. What do you know with certainty?',
        options: [
          'The user probably does not exist, with a 1% chance they actually do',
          'The user definitely was never inserted into the Bloom Filter (0% false negatives)',
          'The Bloom Filter bit array is 100% full',
          'You must still query the database to verify'
        ],
        correctIndex: 1,
        explanation: 'A `false` response means at least one of the `k` hashed bit positions is `0`. Since inserts only set bits to `1`, the key was guaranteed never to have been inserted.'
      },
      {
        id: 'bf-q2',
        level: 'Junior',
        question: 'You need to track unique daily visitors across 500M users and compute 7-day rolling unique counts using minimal RAM. Which structure fits best?',
        options: [
          'Bloom Filter',
          'Count-Min Sketch',
          'HyperLogLog (merged daily via element-wise MAX)',
          'Cuckoo Filter'
        ],
        correctIndex: 2,
        explanation: 'HyperLogLog estimates cardinality up to billions in just 12 KB (~0.81% error), and 7 daily HLLs merge cleanly in microseconds via `PFMERGE` (element-wise MAX).'
      },
      {
        id: 'bf-q3',
        level: 'Senior',
        question: 'In a Count-Min Sketch, why do we take the MINIMUM across the `d` hashed rows when estimating a key’s frequency?',
        options: [
          'Because hash collisions can only increment counters upward, so the minimum cell has the least collision noise and never under-counts',
          'Because taking the maximum causes integer overflow',
          'Because Count-Min Sketch deletes expired entries randomly',
          'To make the estimate symmetrically distributed around the true count'
        ],
        correctIndex: 0,
        explanation: 'Every counter for key `x` equals `true_count(x) + collision_noise >= true_count(x)`. Taking the minimum across `d` independent rows minimizes the over-count while guaranteeing you never under-count.'
      },
      {
        id: 'bf-q4',
        level: 'Staff',
        question: 'Your team needs a compact probabilistic membership filter that supports deleting revoked API tokens in real time with a 0.5% false-positive rate. Which filter is the best choice?',
        options: [
          'Standard Bloom Filter',
          'HyperLogLog++',
          'Cuckoo Filter',
          'Xor Filter'
        ],
        correctIndex: 2,
        explanation: 'Standard Bloom Filters and static Xor Filters do not support deletions, and HyperLogLog counts cardinality rather than membership. Cuckoo Filters support O(1) deletes and beat Bloom Filters on space efficiency below ~3% FP.'
      }
    ],

    ste100: {
      definedTerms: [
        { term: 'Bloom Filter', definition: 'A compact bit array that tests set membership with zero false negatives and a small false-positive rate.' },
        { term: 'False Positive', definition: 'A query result that says an absent item is present in the set.' },
        { term: 'False Negative', definition: 'A query result that says a present item is absent from the set.' },
        { term: 'HyperLogLog (HLL)', definition: 'A fixed-size probabilistic sketch that estimates the count of unique items in a stream.' },
        { term: 'Count-Min Sketch (CMS)', definition: 'A 2D counter grid that estimates item frequency in a stream and never under-counts.' },
        { term: 'Cuckoo Filter', definition: 'A compact fingerprint hash table that tests membership and supports item deletion.' },
        { term: 'SSTable', definition: 'An immutable sorted data file stored on disk by an LSM-Tree database engine.' }
      ],
      pass1: {
        title: 'Core Function of Probabilistic Data Structures',
        summary: 'Probabilistic structures discard raw keys and store compact fingerprints. They trade a small bounded error for 100x to 10,000x less RAM.',
        sections: [
          {
            heading: 'Three Core Questions',
            text: 'A Bloom Filter checks if an item is in a set. HyperLogLog counts unique items in 12 KB of RAM. Count-Min Sketch estimates how often an item appears.'
          },
          {
            heading: 'Bloom Filter Lookup Procedure',
            steps: [
              'Initialize a bit array of m bits to 0 and select k hash functions.',
              'On insert, hash the item k times and set those k bit positions to 1.',
              'On lookup, hash the item with the same k hash functions.',
              'If any of the k bits is 0, return definitely absent.',
              'If all k bits are 1, return probably present and verify against primary storage.'
            ]
          },
          {
            heading: 'Core Rules',
            rules: [
              'A standard Bloom Filter produces zero False Negatives and a small False Positive rate.',
              'Do not clear a 1 bit to 0 in a standard Bloom Filter because other keys share that bit.',
              'Never use probabilistic structures as the primary source of truth for billing or access control.'
            ]
          }
        ]
      },
      pass2: {
        title: 'Error Bounds, Deletions, and Distributed Merging',
        summary: 'Match each sketch to its error direction. Merge local sketches across servers without sending raw event logs.',
        sections: [
          {
            heading: 'Error Guarantees and Deletions',
            rules: [
              'Bloom Filter has one-sided error: zero False Negatives and about 1% False Positives at 9.6 bits per key.',
              'HyperLogLog has two-sided relative error of about 0.81% using 16,384 registers (12 KB in Redis).',
              'Count-Min Sketch has one-sided error: it never under-counts and bounds over-counting with the minimum of d rows.',
              'Use a Cuckoo Filter instead of a Bloom Filter when the set requires fast item deletion.',
              'Monitor Bloom Filter bit density and keep it at or below 50% ones to prevent saturation.'
            ]
          },
          {
            heading: 'Distributed Top-K Heavy-Hitter Procedure',
            steps: [
              'Maintain one Count-Min Sketch and one size-K Min-Heap on each edge server.',
              'On each event, increment the key in the local Count-Min Sketch.',
              'Read the minimum cell across all d rows as the frequency estimate.',
              'Update the Min-Heap if the estimate exceeds the smallest value in the heap.',
              'Add all server sketches element-wise to compute global frequencies.'
            ]
          },
          {
            heading: 'Distributed Sketch Merging',
            rules: [
              'Merge two identical Bloom Filters with a bitwise OR operation.',
              'Merge two identical HyperLogLogs with an element-wise MAX operation (Redis PFMERGE).',
              'Merge two identical Count-Min Sketches with an element-wise ADD operation.',
              'Attach a Bloom Filter to each database SSTable to skip about 99% of missing-key disk reads.'
            ]
          }
        ]
      },
      pass3: {
        title: 'Interview Sizing and Selection Procedure',
        summary: 'State the memory savings with exact numbers, pick the right sketch for the query, and specify the fallback path.',
        sections: [
          {
            heading: 'Whiteboard Sizing Checklist',
            steps: [
              'Estimate total items n and choose the target False Positive rate p (typically 1%).',
              'Size a 1% Bloom Filter at 10 bits (1.25 bytes) per item and k = 7 hashes.',
              'Add 4.8 bits per item for each 10x reduction in False Positive rate.',
              'Size each HyperLogLog metric at 12 KB fixed RAM regardless of unique user count.',
              'Pair a Count-Min Sketch with a Min-Heap when the prompt asks for Top-K key names.'
            ]
          },
          {
            heading: 'Clear Tradeoff Statements',
            rules: [
              'State the penetration fix: "Put a Bloom Filter in front of Redis and cache short-TTL nulls for the 1% False Positives."',
              'State the cardinality fix: "Store one daily 12 KB HyperLogLog per page and run PFMERGE for 7-day or 30-day unique counts."',
              'State the deletion plan: "Use a Cuckoo Filter or rebuild the Bloom Filter asynchronously when items are deleted."'
            ]
          }
        ]
      },
      pass4: {
        title: 'Cache Locality, Static Filters, and Composition Limits',
        summary: 'Optimize memory bandwidth with cache-line filters and static encodings. Avoid algebraic operations that amplify sketch error.',
        sections: [
          {
            heading: 'Hardware-Friendly Filter Designs',
            rules: [
              'Use Blocked Bloom Filters so all k bit probes stay inside one 64-byte CPU cache line.',
              'Use Xor Filters or Ribbon Filters on immutable SSTable files to cut filter RAM by about 30%.',
              'Use tiered False Positive rates in LSM-Trees and disable filters on the bottom level where most keys live.',
              'Use HyperLogLog++ with 64-bit hashes and sparse encoding to avoid wasting 12 KB on small counters.'
            ]
          },
          {
            heading: 'When Not to Use These Sketches',
            rules: [
              'Do not intersect two HyperLogLogs with |A| + |B| - |A union B| when the overlap is small.',
              'Use Apache DataSketches Theta Sketches or Roaring Bitmaps for accurate set intersections.',
              'Do not deploy a fixed Bloom Filter without capacity alerts; an overfilled filter silently fails open.'
            ]
          }
        ]
      }
    }
  }
};
