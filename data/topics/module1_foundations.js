export const MODULE1_TOPICS = {
  'latency-vs-throughput': {
    id: 'latency-vs-throughput',
    category: '1. Core Foundations',
    title: 'Latency, Throughput & Tail Latency (p99)',
    subtitle:
      'Why averages lie in distributed systems, how Little’s Law connects concurrency to throughput, and how to tame p99/p999 tail-latency amplification at scale.',
    readingTime: '22 min',
    sources: [
      'DDIA Ch. 1 — Describing Performance & Percentiles',
      'Jeffrey Dean & Luiz André Barroso (CACM 2013) — The Tail at Scale',
      'System Design Primer — Latency vs Throughput & Numbers Every Programmer Should Know'
    ],
    goals: [
      {
        label: 'Understand',
        text: 'Distinguish latency, response time, throughput, and why percentiles (p50, p95, p99, p999) beat averages.'
      },
      {
        label: 'Talk Tradeoffs',
        text: 'Reason about batching vs. low latency, queueing delay vs. utilization, and hedged requests vs. extra load.'
      },
      {
        label: 'Pass Interviews',
        text: 'Apply Little’s Law, explain tail-latency amplification across fan-out calls, and diagnose p99 spikes.'
      },
      {
        label: 'Apply in Production',
        text: 'Instrument HDR histograms, enforce per-hop deadline propagation, and isolate noisy neighbors with bulkheads.'
      }
    ],

    levels: {
      layman: {
        headline: 'Speed of One Car vs. Cars Per Hour on a Highway',
        analogy:
          'Imagine a highway toll plaza. Latency is how long ONE car takes to drive from entry to exit. Throughput is how many cars pass through the toll plaza per minute. Adding more toll lanes boosts throughput (more cars per minute), even if each individual car still takes 30 seconds to pay.',
        sections: [
          {
            title: 'Why Both Numbers Matter',
            body: 'A fast sports car on a single-lane road has low latency (quick trip) but low throughput (only a few cars get through). A massive cargo ship crossing the ocean has terrible latency (two weeks per trip) but enormous throughput (20,000 shipping containers at once). Software systems face the exact same tension.'
          },
          {
            title: 'Why Averages Hide Angry Customers',
            bullets: [
              'Suppose 99 customers get their coffee in 1 minute, and 1 customer waits 60 minutes. The average is ~1.6 minutes — which sounds fine!',
              'In reality, that 1% of users is furious and leaves. And in web apps, your best power users click the most pages, so they are the MOST likely to hit that slow 1%.',
              'Engineers therefore track "p99" (the 99th percentile): the worst wait time experienced by the fastest 99% of requests.'
            ]
          },
          {
            title: 'How Traffic Jams Happen (Queueing)',
            body: 'When a coffee shop runs at 50% capacity, you walk right up. When it runs at 98% capacity, a single complicated order creates a line out the door. Waiting in line — not making the coffee — is where most delay comes from.'
          }
        ],
        callout: {
          type: 'tip',
          title: 'One-Sentence Mental Model',
          text: 'Latency is how long one request waits; throughput is how much total work finishes per second — and once a system gets near 100% busy, waiting in line makes latency explode.'
        }
      },

      intern: {
        headline: 'Response Time, Percentiles & Orders of Magnitude',
        analogy:
          'Think of a request as a relay race: DNS lookup, TCP/TLS handshake, load balancer queue, app CPU time, DB disk read, and network return. Latency is the stopwatch for the whole relay.',
        sections: [
          {
            title: 'Precise Definitions (DDIA Ch. 1)',
            bullets: [
              'Response Time: What the client observes end-to-end — service processing time PLUS network delays and queueing delays.',
              'Latency: Strictly the duration a request is waiting to be handled (often used interchangeably with response time in interviews, though DDIA distinguishes them).',
              'Throughput: Rate of completed work — measured in requests/sec (RPS/QPS), queries/sec, or bytes/sec (bandwidth).'
            ]
          },
          {
            title: 'Percentiles You Must Read Fluentlly',
            bullets: [
              'p50 (Median): Half of requests are faster, half are slower. Represents the typical user experience.',
              'p95 / p99: 95% or 99% of requests finish within this bound. The remaining 1%–5% are the "tail".',
              'p99.9 (p999): 1 in 1,000 requests. Crucial for high-volume services (e.g., Amazon found 100 ms extra latency measurably reduced sales, and p999 often hits users with the largest shopping carts).'
            ]
          },
          {
            title: 'Why You Cannot Average Percentiles',
            body: 'If Server A has p99 = 20 ms and Server B has p99 = 80 ms, the combined p99 is NOT 50 ms. Percentiles are non-additive. To aggregate across servers, you must merge raw latency histograms (e.g., HDRHistogram or Prometheus histogram buckets).'
          }
        ],
        code: `// Little's Law & Basic Percentile Calculation
// Little's Law: L = λ * W
//   L = average concurrent requests in flight
//   λ = arrival rate (throughput, req/sec)
//   W = average response time (seconds)
//
// Example: λ = 2,000 RPS, W = 0.05s (50 ms)
//   => L = 2,000 * 0.05 = 100 concurrent in-flight requests

function percentile(sortedSamples, p) {
  if (!sortedSamples.length) return 0;
  const idx = Math.ceil((p / 100) * sortedSamples.length) - 1;
  return sortedSamples[Math.max(0, Math.min(idx, sortedSamples.length - 1))];
}`,
        callout: {
          type: 'ddia',
          title: 'DDIA Ch. 1 Warning on Averages',
          text: 'Mean (average) latency tells you almost nothing about how many users actually experienced a delay. Always report p50 alongside p95/p99 in dashboards, postmortems, and interviews.'
        }
      },

      junior: {
        headline: 'Queueing Theory, Utilization Cliffs & Batching Tradeoffs',
        analogy:
          'Running a CPU or database at 95% utilization is like scheduling flights 1 minute apart on a single runway: everything works in theory until one 3-minute delay backs up the entire airport for hours.',
        sections: [
          {
            title: 'The Utilization Hockey Stick (M/M/1 Queueing)',
            body: 'In queueing theory, average wait time scales roughly with ρ / (1 - ρ), where ρ is server utilization (0 to 1). At 50% utilization, wait factor is 1x. At 80%, it is 4x. At 95%, it is 19x! This is why production services autoscale around 60%–70% CPU rather than waiting for 95%.'
          },
          {
            title: 'Latency vs. Throughput Tradeoff: Batching',
            bullets: [
              'Sending 1 message per network packet gives the lowest latency for that message, but wastes CPU on syscalls and TCP headers — capping throughput.',
              'Batching (e.g., Kafka `linger.ms=5`, DB bulk inserts, Nagle’s algorithm) waits a few milliseconds to pack 100 messages into one call. Throughput jumps 10x, at the cost of +5 ms added latency.',
              'Rule of thumb: Interactive user paths optimize for low p99 latency; async pipelines and analytics optimize for high throughput.'
            ]
          },
          {
            title: 'Head-of-Line (HoL) Blocking',
            body: 'A single slow request (e.g., an unindexed SQL query or a huge report export) sitting at the front of a shared worker pool or single TCP connection stalls dozens of fast 2 ms requests behind it. Separate slow/batch workloads from interactive API traffic.'
          }
        ],
        callout: {
          type: 'warn',
          title: 'Common Junior Mistake: Fixing Latency with Only More Throughput',
          text: 'Adding 10 more servers increases throughput and removes queueing delay, but it will NEVER make a single sequential 500 ms SQL query run faster than 500 ms. Always check whether latency is queueing time (scale out) or service time (optimize query, cache, parallelize).'
        }
      },

      senior: {
        headline: 'Tail-Latency Amplification, Fan-Out & Deadline Propagation',
        analogy:
          'If you invite 20 friends to dinner and refuse to order until everyone arrives, even if each friend is 99% punctual, there is an 18% chance your table sits hungry waiting on at least one latecomer.',
        sections: [
          {
            title: 'Tail-Latency Amplification Math',
            body: 'When a single user request fans out to N downstream microservices or database shards in parallel and waits for all N responses, the overall latency is max(L_1, L_2, ..., L_N). If each backend has a 1% chance of being slow (p99), the chance that at least one call is slow is:',
            bullets: [
              'Formula: P(slow) = 1 - (1 - 0.01)^N = 1 - 0.99^N',
              'N = 10 calls → 9.6% of user requests hit the tail!',
              'N = 50 calls → 39.5% of user requests hit the tail!',
              'N = 100 calls → 63.4% of user requests hit the tail! What was a backend p99 becomes the frontend p50.'
            ]
          },
          {
            title: 'Root Causes of Tail Latency in Production',
            bullets: [
              'Garbage Collection (GC) Stop-the-World pauses in JVM/Go/Node runtimes.',
              'Shared resource contention: noisy neighbors on multi-tenant VMs, SSD compaction/garbage collection, or NIC microbursts.',
              'TCP packet loss & retransmission timeouts (RTO) or DNS resolution stalls.',
              'Lock contention and database checkpointing / vacuuming spikes.'
            ]
          },
          {
            title: 'Senior Mitigations: Budgets, Deadlines & Load Shedding',
            bullets: [
              'Deadline Propagation (gRPC context deadlines): Pass the remaining time budget (e.g., 180 ms left) across every RPC hop. If time expires, downstream services abort immediately instead of doing wasted "zombie work" for a client that already timed out.',
              'Bulkheads & Priority Queues: Isolate critical checkout endpoints from low-priority background crawlers so a burst in one cannot starve the other.',
              'Coordinated Omission Awareness: In load tests (like wrk2), ensure the generator sends at a constant arrival rate even when the server stalls — otherwise your test hides the worst p99 spikes.'
            ]
          }
        ],
        code: `// Hedged Request Pattern (Jeffrey Dean - "The Tail at Scale")
// Send a backup request only if the primary hasn't responded by p95 (~15 ms).
// Adds ~5% extra load while slashing p999 latency dramatically.
async function hedgedGet(key, replicas, hedgeDelayMs = 15) {
  const controller = new AbortController();
  const primary = fetchFrom(replicas[0], key, controller.signal);

  const backup = new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      fetchFrom(replicas[1], key, controller.signal).then(resolve, reject);
    }, hedgeDelayMs);
    primary.finally(() => clearTimeout(timer));
  });

  try {
    return await Promise.any([primary, backup]);
  } finally {
    controller.abort(); // Cancel the slower in-flight RPC
  }
}`,
        callout: {
          type: 'ddia',
          title: 'The Tail at Scale (Dean & Barroso, Google 2013)',
          text: 'Sending a hedged (duplicate) request after the primary exceeds the p95 latency adds only ~5% extra traffic while often cutting p999 latency by >90% — provided the operation is idempotent (like reads) and you cancel the loser.'
        }
      },

      staff: {
        headline: 'Tied Requests, Adaptive Concurrency & Tail-Tolerant Architecture',
        analogy:
          'At Staff scale, you accept that individual machines WILL hiccup every second across a 10,000-node fleet. Instead of trying to make every server 100% jitter-free, you design the protocol and topology to be immune to stragglers.',
        sections: [
          {
            title: 'Tied Requests & Micro-Partitioning',
            bullets: [
              'Tied Requests: Send a request to two replicas simultaneously, tagging each with the other’s identity. Whichever replica starts executing first immediately sends a cancellation message to the peer’s queue — eliminating duplicate execution while masking queueing stalls.',
              'Micro-Partitioning + Selective Replication: Split datasets into far more shards than machines (e.g., 10x) so load can be rebalanced rapidly, and replicate hot micro-partitions so hedged reads have multiple fast targets.',
              'Canary Requests: Before fanning a brand-new query shape out to 1,000 shards (which could trigger a crash bug on all 1,000 at once), send it to 1 canary shard first.'
            ]
          },
          {
            title: 'Adaptive Concurrency Limiting (Little’s Law in Control Loops)',
            body: 'Static thread pools fail when downstream latency shifts. Systems like Netflix Concurrency Limits (inspired by TCP Vegas / CoDel) continuously measure min-RTT vs. current RTT to infer queue buildup and dynamically shrink the concurrency limit before a retry storm melts the service.'
          },
          {
            title: 'Good-Enough Partial Results & Latency Budgets',
            body: 'In massive fan-out systems (web search, ads, feeds), waiting for 100% of shards is untenable. Staff engineers define "good enough" completeness thresholds (e.g., return once 98% of shards respond or 80 ms elapses, degrading non-essential widgets gracefully) and enforce strict per-team SLO latency budgets across the org.'
          }
        ],
        callout: {
          type: 'tip',
          title: 'Staff Signal: Always Separate Queueing vs. Service Time',
          text: 'When diagnosing a p99 regression in an interview, immediately ask: "Did service time increase (slow query, GC, CPU throttle), or did queueing time increase (thread-pool saturation, connection pool exhaustion, downstream stall)?" The fixes are completely opposite.'
        }
      }
    },

    designPattern: {
      patternName: 'Tail-Tolerant Fan-Out & Deadline Propagation Pattern',
      category: 'Performance, Reliability & Latency Engineering Pattern',
      context:
        'A user-facing distributed system fans out each incoming request across multiple microservices or storage shards (N >= 10) where strict p99/p999 SLOs (< 100 ms) must hold despite transient per-node jitter (GC pauses, network microbursts, noisy neighbors).',
      problem:
        'How do you keep end-to-end p99 latency predictable when fan-out amplifies rare 1% backend hiccups into widespread user-visible slowness, without over-provisioning hardware by 5x?',
      forces: [
        'Latency vs. Extra Load: Hedged requests cut tail latency dramatically but add 5%–10% redundant traffic that can worsen an overload if uncapped.',
        'Completeness vs. Speed: Waiting for 100% of shards guarantees full results but exposes the user to the single slowest straggler.',
        'Throughput vs. Response Time: Aggressive batching and high utilization improve hardware efficiency but inflate queueing delay.',
        'Idempotency Safety: Only idempotent reads/writes can safely be hedged or retried without corrupting state.'
      ],
      solution:
        'Combine end-to-end deadline propagation, bounded hedged/tied requests (triggered only after p95 delay with a global retry/hedge budget of <= 5% traffic), adaptive concurrency limits (CoDel/Vegas), and graceful partial-result degradation for non-critical fan-out branches.',
      consequences: {
        benefits: [
          'Cuts p99 and p999 latency by 50%–90% in high fan-out architectures.',
          'Eliminates wasted "zombie work" when upstream callers have already timed out.',
          'Prevents retry/hedge storms from turning transient jitter into full outages.'
        ],
        liabilities: [
          'Requires idempotent APIs or deduplication tokens for safe hedging.',
          'Adds instrumentation complexity (HDR histograms, distributed tracing spans per hop).',
          'Partial results require explicit UX and product sign-off.'
        ]
      },
      antiPatterns: [
        {
          name: 'Unbounded Retries Without Budgets',
          desc: 'Retrying every slow request immediately multiplies traffic 3x–5x during a brownout, turning a minor latency blip into a total retry storm.'
        },
        {
          name: 'Monitoring Only Mean Latency',
          desc: 'Alerting on average latency hides severe p99/p999 degradation affecting your highest-value users until churn or timeouts spike.'
        },
        {
          name: 'Missing Deadline Propagation',
          desc: 'Each microservice uses a hardcoded 30s timeout while the gateway times out at 500 ms, wasting CPU finishing work nobody is waiting for.'
        }
      ],
      realWorldExamples: [
        'Google Search & Bigtable: Pioneered hedged requests, tied requests, and canary queries ("The Tail at Scale").',
        'Netflix API Gateway: Uses adaptive concurrency limits (`concurrency-limits`) and bulkheads to protect p99 latency under downstream jitter.',
        'Amazon Dynamo & Shopping Cart: Enforces strict p99.9 SLAs across internal service contracts because power users trigger the highest fan-out.'
      ]
    },

    simulatorPatterns: [
      {
        id: 'sync-fanout',
        name: 'Naive Parallel Fan-Out',
        bestFor: 'Low fan-out (2–3 services) with strict completeness requirements',
        nodes: {
          app: 'Fans out to N backends',
          cache: 'Waits for ALL N replies',
          db: 'Slowest shard dictates p99'
        },
        steps: [
          'Gateway receives user request and fires 20 parallel RPCs to backend shards.',
          '19 shards respond in 8 ms; 1 shard hits a 120 ms GC pause.',
          'Gateway blocks until the 20th shard finishes at 120 ms.',
          'Overall latency = max(all 20) = 120 ms (tail-latency amplification).'
        ],
        tradeoff: 'Simple and returns 100% complete data, but P(slow) = 1 - 0.99^N turns rare 1% hiccups into frequent user delays.'
      },
      {
        id: 'hedged-requests',
        name: 'Hedged Requests (p95 Trigger)',
        bestFor: 'Idempotent read-heavy services with replicated storage',
        nodes: {
          app: 'Sends primary + delayed hedge',
          cache: 'Replica A (primary) / B (backup)',
          db: 'Cancels loser on first ACK'
        },
        steps: [
          'Client sends read to Replica A with a 15 ms (p95) hedge timer.',
          'If Replica A replies in 8 ms (95% of cases), timer cancels — zero extra load.',
          'If Replica A stalls past 15 ms, client fires identical read to Replica B.',
          'Replica B replies in 9 ms (total 24 ms instead of 150 ms); Replica A is cancelled.'
        ],
        tradeoff: 'Slashes p99/p999 latency dramatically for ~5% extra load. Must enforce a hedge budget so overloaded clusters do not amplify traffic.'
      },
      {
        id: 'deadline-budget',
        name: 'Deadline Propagation + Shedding',
        bestFor: 'Deep microservice call graphs with strict SLA budgets',
        nodes: {
          app: 'Stamps 100 ms deadline',
          cache: 'Middle tier checks remaining ms',
          db: 'Aborts expired work early'
        },
        steps: [
          'Edge gateway attaches `deadline = now + 100 ms` to RPC metadata.',
          'Service A takes 30 ms, forwards `70 ms remaining` to Service B.',
          'If Service B’s queue wait exceeds 70 ms, it sheds the request immediately without touching DB.',
          'Prevents zombie work and keeps tail latency bounded under overload.'
        ],
        tradeoff: 'Protects system stability and stops cascading queues. Requires synchronized propagation across every hop and client-side timeout tuning.'
      },
      {
        id: 'micro-batching',
        name: 'Bounded Micro-Batching',
        bestFor: 'High-throughput ingestion (metrics, Kafka producers, analytics)',
        nodes: {
          app: 'Buffers up to 5 ms or 100 items',
          cache: 'Flushes single compressed batch',
          db: '1 bulk write instead of 100'
        },
        steps: [
          'Incoming events accumulate in an in-memory ring buffer.',
          'Flush triggers when EITHER batch size hits 100 OR `linger.ms` hits 5 ms.',
          'Single network syscall + bulk disk append amortizes overhead 50x.',
          'Throughput skyrockets while added latency is strictly capped at 5 ms.'
        ],
        tradeoff: 'Maximizes throughput per core. Adds bounded latency (up to `linger.ms`) — unsuitable for ultra-low-latency HFT or sync gaming ticks.'
      }
    ],

    tradeoffMatrix: [
      {
        strategy: 'Naive Sync Fan-Out',
        readLatency: 'High p99 (1 - 0.99^N)',
        writeLatency: 'High p99',
        consistency: 'Complete (100% shards)',
        durability: 'High',
        bestUseCase: 'Small fan-out (2–3 hops) where partial results are unacceptable'
      },
      {
        strategy: 'Hedged Requests (p95)',
        readLatency: 'Very low p99 / p999',
        writeLatency: 'N/A (unsafe if non-idempotent)',
        consistency: 'Replica-dependent',
        durability: 'High (reads only)',
        bestUseCase: 'Replicated read-heavy services with strict p999 SLAs'
      },
      {
        strategy: 'Micro-Batching',
        readLatency: 'Adds bounded linger delay',
        writeLatency: 'Slightly higher per-item, 10x+ throughput',
        consistency: 'Eventual / Batched',
        durability: 'Risk of buffer loss on crash unless ACKed after flush',
        bestUseCase: 'Telemetry, Kafka ingestion, bulk DB writes'
      },
      {
        strategy: 'Partial Results + Timeout',
        readLatency: 'Strictly bounded by SLA cap',
        writeLatency: 'N/A',
        consistency: 'Degraded completeness (e.g., 98% shards)',
        durability: 'High',
        bestUseCase: 'Search, ads, recommendation feeds where speed beats 100% recall'
      }
    ],

    capacityMath: {
      scenario: 'Applying Little’s Law & Tail-Latency Amplification to a Checkout API',
      steps: [
        '1. Concurrency via Little’s Law: Traffic λ = 4,000 RPS, average latency W = 40 ms (0.04 s) → L = 4,000 × 0.04 = 160 concurrent in-flight requests.',
        '2. Connection Pool Sizing: With 16 stateless API servers, each server averages 10 concurrent requests; provision DB/RPC pool for p99 bursts (3x–4x headroom) = 32–40 connections per instance.',
        '3. Fan-Out Tail Impact: Each checkout page calls 12 downstream services in parallel, each with p99 = 50 ms (1% chance of >50 ms).',
        '4. Probability of Slow Checkout: P(at least 1 slow) = 1 - (0.99)^12 = 1 - 0.886 = 11.4% of checkouts exceed 50 ms!',
        '5. Hedge Load Budget: Adding p95 hedged reads on the 8 read-only calls adds only 5% extra read traffic while dropping slow checkouts from 11.4% to < 0.3%.'
      ]
    },

    interviewPlaybook: {
      scripts: [
        {
          level: 'Junior Bar',
          prompt: 'Our API average latency is 35 ms, so why are customers complaining it feels slow?',
          answer:
            '"Averages hide outliers. I would immediately check p95 and p99 latencies using histograms rather than means. If 2% of requests are taking 4 seconds due to a slow query or GC pause, thousands of users — especially power users making many clicks — are hitting that tail."'
        },
        {
          level: 'Senior Bar',
          prompt: 'Our homepage fans out to 25 microservices and p99 latency jumped to 800 ms even though every individual service has p99 < 100 ms. Why?',
          answer:
            '"That is classic tail-latency amplification: with 25 parallel calls at 1% tail probability each, 1 - 0.99^25 ≈ 22% of homepage loads hit at least one slow backend. I would profile traces to find the worst stragglers, enforce strict deadline propagation, batch or consolidate chatty RPCs, add p95 hedged requests for idempotent reads, and return partial/cached fallbacks for non-critical widgets."'
        },
        {
          level: 'Staff Bar',
          prompt: 'How do you keep p999 latency stable during traffic spikes without over-provisioning 3x hardware?',
          answer:
            '"I separate queueing delay from service time. Because M/M/1 queues explode above ~75% utilization, I use adaptive concurrency limits (TCP Vegas / CoDel style) to shed excess load at the edge with 429s before queues build, isolate critical traffic via bulkheads, propagate deadlines so downstream tiers drop expired zombie work, and cap hedged-request budgets at 5% so hedging never amplifies an overload."'
        }
      ],
      traps: [
        {
          question: 'Trap 1: "Can we just average the p99 from each of our 10 servers to get the global p99?"',
          answer:
            'No! Percentiles are mathematically non-additive. Averaging p99s across nodes produces a meaningless number. You must aggregate raw latency histograms (e.g., HDRHistogram or Prometheus `histogram_quantile`) across all nodes.'
        },
        {
          question: 'Trap 2: "If we double the number of servers, will latency cut in half?"',
          answer:
            'Only if the current latency is dominated by queueing delay (CPU/thread saturation). If a request takes 200 ms of sequential DB queries or cross-region network RTT, adding more servers increases throughput but leaves single-request latency at 200 ms.'
        },
        {
          question: 'Trap 3: "Should we hedge every RPC right away to get the lowest latency?"',
          answer:
            'No — sending immediate duplicates doubles cluster load (which increases queueing delay and can make latency WORSE) and is dangerous for non-idempotent writes (like charging a credit card twice). Only hedge idempotent calls after a p95 delay, with a strict retry/hedge budget.'
        }
      ]
    },

    githubRepos: [
      {
        name: 'HdrHistogram/HdrHistogram',
        url: 'https://github.com/HdrHistogram/HdrHistogram',
        tag: 'Telemetry Standard',
        description: 'High Dynamic Range Histogram by Gil Tene — the industry standard for accurately measuring p99/p999 latencies without coordinated omission.'
      },
      {
        name: 'Netflix/concurrency-limits',
        url: 'https://github.com/Netflix/concurrency-limits',
        tag: 'Adaptive Control',
        description: 'Netflix’s Java library implementing TCP Vegas / Gradient adaptive concurrency limits based on Little’s Law to protect tail latency.'
      },
      {
        name: 'giltene/wrk2',
        url: 'https://github.com/giltene/wrk2',
        tag: 'Benchmarking',
        description: 'Constant-throughput HTTP load generator that avoids coordinated omission so your p99/p999 benchmarks reflect real production traffic.'
      },
      {
        name: 'donnemartin/system-design-primer',
        url: 'https://github.com/donnemartin/system-design-primer#latency-vs-throughput',
        tag: 'Core Reference',
        description: 'System Design Primer section on Latency vs. Throughput and Latency Numbers Every Programmer Should Know.'
      }
    ],

    drills: [
      {
        id: 'lt-drill-1',
        difficulty: 'Junior → Senior',
        title: 'Drill 1: Size Thread Pools Using Little’s Law',
        prompt:
          'Your payment API handles 1,500 RPS at peak. Each request spends 60 ms waiting on an external bank API and 5 ms on local CPU. How many concurrent requests are in flight on average, and what happens if the bank API slows down to 600 ms?',
        hints: [
          'Use L = λ × W (remember to convert ms to seconds).',
          'Think about what happens to a fixed 100-thread pool when W jumps 10x.'
        ],
        solution:
          'Normally: W = 0.065 s, λ = 1,500 RPS → L = 1,500 × 0.065 = 97.5 concurrent requests.\nWhen bank slows to 600 ms (0.605 s): L = 1,500 × 0.605 = 907.5 concurrent requests! A 100-thread pool immediately saturates, queues grow unbounded, and latency snowballs to timeouts. Fix: use non-blocking async I/O, strict downstream timeouts + circuit breaker, and load shedding.'
      },
      {
        id: 'lt-drill-2',
        difficulty: 'Senior',
        title: 'Drill 2: Diagnose a Mysterious p99 Spike Without CPU Saturation',
        prompt:
          'Your Go microservice runs at 30% CPU with p50 = 6 ms, but every 45 seconds p99 spikes to 420 ms for 2 seconds. Memory is at 60%. How do you isolate the cause?',
        hints: [
          'Periodic spikes (every 45s) strongly point to a scheduled background task, GC cycle, connection pool refresh, or DB checkpoint.',
          'Check distributed traces (OpenTelemetry) to separate queueing time vs. external RPC time vs. local runtime pauses.'
        ],
        solution:
          '1. Inspect distributed traces for the 420 ms spans: check if the gap is inside app code (GC / goroutine scheduler / mutex contention) or inside a downstream call (DB WAL checkpoint, Redis BGSAVE fork latency, DNS TTL expiry).\n2. Check runtime metrics (`go_gc_duration_seconds`, heap alloc rate) and lock profiles.\n3. If it is a periodic cron/cache-refresh job sharing the same DB/connection pool, move it to an isolated worker pool (bulkhead) and rate-limit its concurrency.'
      },
      {
        id: 'lt-drill-3',
        difficulty: 'Senior → Staff',
        title: 'Drill 3: Design a Tail-Tolerant Search Aggregator',
        prompt:
          'A search aggregator fans out every query to 50 index shards. Each shard has p50 = 15 ms, p95 = 35 ms, and p99 = 180 ms. Product requires frontend p99 < 70 ms. Design the fan-out strategy.',
        hints: [
          'With 50 shards at 1% tail each, 1 - 0.99^50 = 39.5% of queries will hit a 180 ms shard!',
          'Combine hedged requests with partial-result cutoffs.'
        ],
        solution:
          '1. Replicate each index shard across at least 2 nodes.\n2. Issue hedged requests at 35 ms (p95) to a replica shard, capped at a 5% cluster-wide hedge budget, cancelling the slower RPC on first response.\n3. Set a hard aggregator cutoff at 60 ms: if >= 48 of 50 shards (96%) have replied, return the merged top-K results immediately with a `partial: true` metric.\nResult: Frontend p99 drops from >180 ms to ~55 ms with <5% extra compute.'
      }
    ],

    ankiDeck: [
      {
        id: 'lt-anki-1',
        level: 'Intern',
        tag: 'Must Remember · Metrics',
        front: 'Why are p95 and p99 percentiles preferred over average (mean) latency?',
        back: 'Averages hide severe outliers. Power users make the most requests and are the most likely to hit the slow 1% tail. Also, percentiles cannot be averaged across servers — you must merge raw histograms.'
      },
      {
        id: 'lt-anki-2',
        level: 'Junior',
        tag: 'Must Remember · Little’s Law',
        front: 'State Little’s Law and what each variable represents.',
        back: 'L = λ × W\n• L = average concurrent requests in the system\n• λ = arrival rate / throughput (req/sec)\n• W = average response time (seconds)\nIf latency W jumps 10x at constant traffic, concurrency L jumps 10x and exhausts thread/connection pools.'
      },
      {
        id: 'lt-anki-3',
        level: 'Junior',
        tag: 'Must Remember · Queueing',
        front: 'Why do production systems autoscale around 60%–70% CPU instead of 95%?',
        back: 'Queueing delay scales roughly as ρ / (1 - ρ). Above ~75%–80% utilization, latency hits a nonlinear hockey-stick cliff where tiny traffic bursts cause massive queues and timeouts.'
      },
      {
        id: 'lt-anki-4',
        level: 'Senior',
        tag: 'Must Remember · Tail Amplification',
        front: 'What is the formula for tail-latency amplification across N parallel backend calls?',
        back: 'P(at least 1 slow) = 1 - (1 - p)^N.\nAt p = 1% (p99) and N = 50 parallel calls: 1 - 0.99^50 ≈ 39.5% of user requests experience a tail-latency stall.'
      },
      {
        id: 'lt-anki-5',
        level: 'Staff',
        tag: 'Must Remember · The Tail at Scale',
        front: 'How do Hedged Requests work, and what two safeguards do they require?',
        back: 'Wait until the primary request exceeds p95 latency, then send a duplicate request to another replica and take whichever finishes first.\nSafeguards: (1) Only use for idempotent operations, (2) Cap hedges with a strict retry/hedge budget (~5%) and cancel the slower RPC.'
      }
    ],

    quiz: [
      {
        id: 'lt-q1',
        level: 'Intern',
        question: 'Your service processes 2,500 RPS with an average response time of 80 ms. Using Little’s Law, how many concurrent requests are in flight on average?',
        options: ['50', '200', '312', '2,000'],
        correctIndex: 1,
        explanation: 'L = λ × W = 2,500 req/s × 0.08 s = 200 concurrent requests.'
      },
      {
        id: 'lt-q2',
        level: 'Junior',
        question: 'Server A reports p99 = 30 ms and Server B reports p99 = 90 ms over the same minute. What is the global p99 across both servers?',
        options: [
          'Exactly 60 ms',
          '90 ms',
          'Cannot be determined from p99s alone — you must merge the underlying latency histograms',
          '120 ms'
        ],
        correctIndex: 2,
        explanation: 'Percentiles are non-additive. Without knowing the request counts and full latency distributions (histograms) on each server, you cannot compute the combined p99.'
      },
      {
        id: 'lt-q3',
        level: 'Senior',
        question: 'A product page makes 30 parallel RPCs to independent microservices, each with a 1% chance of taking >200 ms. Roughly what percentage of page loads will take >200 ms?',
        options: ['1%', '~10%', '~26%', '~74%'],
        correctIndex: 2,
        explanation: 'P(at least 1 slow) = 1 - (0.99)^30 ≈ 1 - 0.7397 = 26.0%.'
      },
      {
        id: 'lt-q4',
        level: 'Staff',
        question: 'Which practice specifically prevents downstream services from wasting CPU on requests whose upstream client has already timed out?',
        options: [
          'Increasing the downstream thread pool size',
          'Deadline propagation across RPC hops',
          'Switching from p99 to mean latency alerts',
          'Enabling Nagle’s algorithm on TCP sockets'
        ],
        correctIndex: 1,
          explanation: 'Deadline propagation carries the remaining end-to-end time budget across every RPC hop so downstream services abort expired ("zombie") work immediately.'
      }
    ],

    ste100: {
      definedTerms: [
        { term: 'Latency', definition: 'The time a single request waits before a service starts to process it, or total single-request duration.' },
        { term: 'Response Time', definition: 'The total time a user waits from sending a request until receiving the complete reply.' },
        { term: 'Throughput', definition: 'The number of requests or units of data a system completes per second (RPS or QPS).' },
        { term: 'Percentile (p50, p95, p99)', definition: 'A value below which a given percentage of measured response times fall.' },
        { term: 'Tail Latency', definition: 'The slowest response times at the top of the distribution, such as p99 and p999.' },
        { term: 'Queueing Delay', definition: 'The time a request waits in a queue because all workers are busy.' },
        { term: 'Fan-Out', definition: 'One incoming request that calls multiple backend services or shards in parallel.' },
        { term: 'Hedged Request', definition: 'A duplicate read sent to a second replica when the first replica responds too slowly.' },
        { term: 'Deadline Propagation', definition: 'Passing the remaining client timeout budget to every downstream service call.' }
      ],
      pass1: {
        title: 'Latency, Throughput, and Percentiles',
        summary: 'Latency measures how fast one request finishes. Throughput measures how many requests finish each second.',
        sections: [
          {
            heading: 'Core Difference',
            text: 'Latency is the speed of one task. Throughput is the total volume of tasks completed per second. A system can have high throughput and still have high latency.'
          },
          {
            heading: 'Why Averages Hide Problems',
            rules: [
              'Average latency hides slow outliers. Ninety-nine fast requests and one slow request still show a low average.',
              'Use p50 (median) to measure normal speed for half of all users.',
              'Use p99 to measure the slowest 1% of requests. Slow p99 often hurts your most active users.'
            ]
          },
          {
            heading: 'Five Rough Latency Buckets',
            steps: [
              'Local RAM access takes about 100 nanoseconds.',
              'A same-datacenter network call or Redis read takes about 0.5 to 1 millisecond.',
              'An indexed SSD database read takes about 1 to 10 milliseconds.',
              'A heavy SQL join or disk seek takes about 20 to 150 milliseconds.',
              'A cross-continent network round trip takes about 150 milliseconds.'
            ]
          }
        ]
      },
      pass2: {
        title: 'Queueing Cliffs, Little’s Law, and Tail Amplification',
        summary: 'High server utilization creates long queues. Parallel fan-out turns rare 1% delays into common user slowness.',
        sections: [
          {
            heading: 'Queueing Delay and Utilization',
            rules: [
              'Total response time equals service time plus queueing delay.',
              'When CPU utilization passes 70% to 80%, queueing delay grows sharply.',
              'Autoscale stateless servers near 60% to 70% utilization to keep headroom for traffic bursts.'
            ]
          },
          {
            heading: 'Apply Little’s Law',
            steps: [
              'Use the formula L = λ × W.',
              'Set λ to your request rate per second.',
              'Set W to your average response time in seconds.',
              'Calculate L to find the average number of concurrent requests in flight.',
              'Notice the failure risk: if response time W increases 10x, active connections L increase 10x and fill thread pools.'
            ]
          },
          {
            heading: 'Tail-Latency Amplification',
            text: 'A page that calls 20 shards in parallel waits for the slowest shard. If each shard has a 1% chance of a slow response, the chance of at least one slow shard is 1 - (0.99)^20 = 18.2%.'
          }
        ]
      },
      pass3: {
        title: 'Interview Targets and Tradeoff Statements',
        summary: 'Define clear p99 latency targets early in the interview. Protect p99 by limiting fan-out, batching calls, and setting strict timeouts.',
        sections: [
          {
            heading: 'Whiteboard Checklist',
            steps: [
              'State explicit non-functional targets, such as p99 read latency under 100 ms at 50,000 RPS.',
              'Check the critical path for sequential network calls. Replace sequential loops with batched or parallel calls.',
              'Check the fan-out count. Reduce fan-out or cache precomputed results when N exceeds 10.',
              'Size worker pools with Little’s Law so slow dependencies do not exhaust threads.',
              'Add explicit timeouts and fallback behavior for every external dependency.'
            ]
          },
          {
            heading: 'Clear Tradeoff Statements',
            rules: [
              'Throughput vs Latency: "Batching writes increases throughput, but adds batch-wait latency to each item."',
              'Consistency vs Latency: "Cross-region synchronous replication adds about 150 ms to every write."',
              'Percentiles Aggregation: "You cannot average p99 values across servers. You must merge latency histograms."'
            ]
          }
        ]
      },
      pass4: {
        title: 'Tail-Tolerant Architecture at Scale',
        summary: 'At large scale, eliminate tail stalls with hedged requests, deadline propagation, and adaptive concurrency limits.',
        sections: [
          {
            heading: 'Hedged Request Procedure',
            steps: [
              'Confirm the read operation is idempotent.',
              'Send the primary request to Replica A and start a timer at the p95 latency threshold.',
              'If Replica A finishes before the timer expires, cancel the timer and return the result.',
              'If the timer expires, send an identical request to Replica B.',
              'Return the first reply and cancel the slower request immediately.',
              'Enforce a global hedge budget of 5% maximum extra traffic to prevent overload.'
            ]
          },
          {
            heading: 'System-Wide Tail Controls',
            rules: [
              'Propagate the remaining client deadline across every RPC hop so downstream services abort expired work.',
              'Use adaptive concurrency limits (such as CoDel or TCP Vegas algorithms) to shed excess load before queues grow.',
              'Isolate slow or heavy tenants into separate resource pools (bulkheads) to stop noisy-neighbor jitter.',
              'Return graceful partial results for non-critical branches when a straggler misses the deadline.'
            ]
          }
        ]
      }
    }
  },

  'availability-slas': {
    id: 'availability-slas',
    category: '1. Core Foundations',
    title: 'Availability, Reliability & SLAs (The Nines)',
    subtitle:
      'Understanding "the nines" of uptime, serial vs. parallel availability math, SLIs/SLOs/SLAs, error budgets, and why chasing 99.999% can bankrupt your velocity.',
    readingTime: '20 min',
    sources: [
      'Google SRE Book Ch. 3 & 4 — Embracing Risk & Service Level Objectives',
      'DDIA Ch. 1 — Reliability, Faults vs. Failures',
      'System Design Primer — Availability in Numbers & Failover'
    ],
    goals: [
      {
        label: 'Understand',
        text: 'Know the exact downtime budgets for 99%, 99.9%, 99.99%, and 99.999%, and distinguish availability from reliability.'
      },
      {
        label: 'Talk Tradeoffs',
        text: 'Balance availability targets against release velocity, architectural complexity, and infrastructure cost.'
      },
      {
        label: 'Pass Interviews',
        text: 'Compute composite availability for components in series vs. parallel and eliminate Single Points of Failure (SPOFs).'
      },
      {
        label: 'Apply in Production',
        text: 'Define meaningful SLIs/SLOs, govern deployments with Error Budgets, and plan Active-Passive vs. Active-Active failover.'
      }
    ],

    levels: {
      layman: {
        headline: 'Is the Store Open — and Does It Give You the Right Order?',
        analogy:
          'Availability is whether the coffee shop’s doors are unlocked when you walk up. Reliability is whether they consistently hand you the exact hot latte you ordered without dropping the cup. A shop can be "open" (available) but hand everyone cold water (unreliable)!',
        sections: [
          {
            title: 'What "The Nines" Actually Mean in Real Time',
            bullets: [
              '99% ("Two Nines"): Down up to 3.65 days per year. Fine for an internal hobby tool.',
              '99.9% ("Three Nines"): Down up to 8.76 hours per year (~43 min/month). Typical for standard SaaS apps.',
              '99.99% ("Four Nines"): Down up to 52.6 minutes per year (~4.3 min/month). Required for payments, cloud APIs, and major consumer apps.',
              '99.999% ("Five Nines"): Down up to 5.26 minutes per year (~26 sec/month). Telecoms, emergency systems, core banking — extraordinarily expensive.'
            ]
          },
          {
            title: 'Why 100% Uptime Is a Myth',
            body: 'Nothing in the physical world works 100% of the time: power grids blink, fiber cables get cut by backhoes, and even the best engineers push bugs. Moreover, the user’s own Wi-Fi or cell network drops far more often than 99.99%, so paying 10x more to go from 99.99% to 99.999% is often invisible to the customer.'
          }
        ],
        callout: {
          type: 'tip',
          title: 'One-Sentence Mental Model',
          text: 'Availability measures how often a system is reachable and working ("uptime"); reliability measures whether it continues performing correctly even when parts break.'
        }
      },

      intern: {
        headline: 'SLI, SLO, SLA & Faults vs. Failures',
        analogy:
          'An SLI is your car’s speedometer reading; an SLO is your personal goal to stay under 65 mph; an SLA is the speeding ticket you pay the state if you cross 70 mph.',
        sections: [
          {
            title: 'SLI vs. SLO vs. SLA (Google SRE Framework)',
            bullets: [
              'SLI (Service Level Indicator): A quantitative metric of service health, usually expressed as a ratio: `Good Events / Total Valid Events` (e.g., % of HTTP requests returning non-5xx in < 200 ms).',
              'SLO (Service Level Objective): The internal target range for an SLI over a rolling window (e.g., "99.95% of checkout requests succeed over 30 days").',
              'SLA (Service Level Agreement): The legal/business contract with customers specifying penalties (service credits, refunds) if availability drops below a threshold. Always set your internal SLO STRICTER than your external SLA (e.g., 99.95% SLO for a 99.9% SLA).'
            ]
          },
          {
            title: 'Fault vs. Failure (DDIA Ch. 1)',
            bullets: [
              'Fault: One component deviating from spec (e.g., a hard drive dies, a single server crashes, a network switch drops packets). Faults are inevitable.',
              'Failure: The entire system stops providing the required service to users. Fault-tolerant architecture prevents localized faults from escalating into system-wide failures.'
            ]
          },
          {
            title: 'Time-Based vs. Request-Based Availability',
            body: 'Traditional uptime is `MTBF / (MTBF + MTTR)` (Mean Time Between Failures / Total Time). Modern distributed systems prefer request-based availability: `Successful Requests / Total Valid Requests`, because a 2-minute outage at 3:00 AM hurts far fewer users than a 2-minute outage during Black Friday.'
          }
        ],
        code: `// Downtime Budget & Composite Availability Formulas
// 1. Annual Downtime = (1 - Availability) * 525,600 minutes/year
//    99.9%   => 0.001   * 525,600 = 525.6 min (~8.76 hours/yr)
//    99.99%  => 0.0001  * 525,600 =  52.6 min/yr
//    99.999% => 0.00001 * 525,600 =   5.26 min/yr

// 2. Components in SERIES (all must work):
//    A_total = A_1 * A_2 * ... * A_n
//    Example: 3 services each at 99.9% => 0.999^3 = 99.70% (worse!)

// 3. Components in PARALLEL (redundant failover):
//    A_total = 1 - (1 - A_1) * (1 - A_2)
//    Example: 2 independent 99% nodes => 1 - (0.01 * 0.01) = 99.99%!`,
        callout: {
          type: 'ddia',
          title: 'MTTR Often Beats MTBF',
          text: 'You can spend years trying to double MTBF (preventing every possible bug), or invest in automated health checks, instant rollbacks, and failover to cut MTTR from 60 minutes to 30 seconds — which yields a far bigger jump in real-world nines.'
        }
      },

      junior: {
        headline: 'Serial vs. Parallel Math, SPOFs & Failover Topologies',
        analogy:
          'A chain is weaker than its weakest link (series), whereas a twin-engine airplane can lose an engine and keep flying safely (parallel).',
        sections: [
          {
            title: 'Eliminating Single Points of Failure (SPOFs)',
            body: 'Every component in your architecture diagram that has no redundant counterpart is a SPOF: a single load balancer, a single primary database, a single Availability Zone, or a single DNS provider. In interviews, trace the request path from client to disk and verify every hop has redundancy.'
          },
          {
            title: 'Active-Passive vs. Active-Active Failover',
            bullets: [
              'Active-Passive (Hot/Warm/Cold Standby): One primary serves all traffic while a standby waits. On failure, traffic fails over via DNS or floating IP. Simpler consistency, but standby hardware sits idle and failover takes seconds to minutes (risk of cold caches!).',
              'Active-Active: Multiple nodes or regions serve live traffic simultaneously behind a load balancer. Maximizes utilization and gives near-zero failover time, but introduces hard multi-master data synchronization and conflict resolution challenges.'
            ]
          },
          {
            title: 'RTO & RPO (Disaster Recovery Vocabulary)',
            bullets: [
              'RTO (Recovery Time Objective): Maximum acceptable downtime before service is restored (e.g., < 5 minutes).',
              'RPO (Recovery Point Objective): Maximum acceptable data loss measured in time (e.g., RPO = 0 requires synchronous replication; RPO = 5 min allows async snapshots).'
            ]
          }
        ],
        callout: {
          type: 'warn',
          title: 'The Hidden Trap in Parallel Availability Math',
          text: 'The formula `1 - (1 - A)^2` assumes failures are INDEPENDENT. If two "redundant" servers share the same bad config push, the same power rack, or the same buggy code release, their failures are correlated — and your true availability is much lower than the math promises.'
        }
      },

      senior: {
        headline: 'Error Budgets, Multi-AZ vs. Multi-Region & Blast Radius',
        analogy:
          'An Error Budget is like a monthly travel allowance for risk: if your SLO is 99.9% (43 minutes/month), you have 43 minutes of "allowed unreliability" to ship risky features and run chaos experiments. Once the budget is empty, feature launches freeze until reliability is restored.',
        sections: [
          {
            title: 'How Error Budgets Align Product & Engineering',
            bullets: [
              '100% reliability is the wrong target because it paralyzes innovation. An Error Budget = `100% - SLO` (e.g., 0.1% bad requests over 30 days).',
              'If the team has burned < 50% of its budget, ship fast! If a bad deploy burns 100% of the budget, enforce a release freeze and prioritize testing, rollbacks, and hardening.',
              'Multi-window burn-rate alerts (Google SRE Workbook): Page on-call only when the current error rate will exhaust a significant chunk of the monthly budget soon (e.g., 2% of monthly budget burned in 1 hour), eliminating noisy false alarms.'
            ]
          },
          {
            title: 'The Exponential Cost of Each Extra Nine',
            bullets: [
              '99.9% (3 nines): Single-region, multi-AZ, automated backups, basic CI/CD.',
              '99.99% (4 nines): Multi-AZ active-active compute, synchronous DB failover, automated canary rollbacks, zero-downtime schema migrations.',
              '99.999% (5 nines): Multi-region active-active with automated traffic shifting, cellular architecture, formal chaos testing, no human-in-the-loop failover (you only have 5 minutes/year — a human cannot even wake up and open a laptop in time!).'
            ]
          },
          {
            title: 'Reducing Blast Radius: Graceful Degradation & Circuit Breakers',
            body: 'If a non-critical dependency (like personalized recommendations) fails, a hard dependency chain drags down your entire checkout availability (`A_checkout * A_recs`). Wrap non-essential calls in circuit breakers with cached or static fallbacks so their outages never touch core SLOs.'
          }
        ],
        callout: {
          type: 'ddia',
          title: 'The Rule of the Extra Nine (Dependency Math)',
          text: 'A service CANNOT reliably offer a higher SLA than a hard synchronous dependency. To achieve 99.99% on your API, either every hard dependency must be >= 99.995%, OR you must decouple it asynchronously (queues), cache it, or gracefully degrade when it fails.'
        }
      },

      staff: {
        headline: 'Cellular Architecture, Correlated Failures & Gray Failures',
        analogy:
          'Bulkheads in a ship’s hull ensure that if an iceberg punctures one compartment, the other compartments stay dry and the ship stays afloat. Cellular architecture applies watertight bulkheads to entire cloud fleets.',
        sections: [
          {
            title: 'Cellular Architecture & Shuffle Sharding (AWS Playbook)',
            bullets: [
              'Instead of one giant multi-tenant cluster where a poison-pill request or bad deploy impacts 100% of customers, partition the system into independent "Cells" (each a full self-contained stack serving e.g. 5%–10% of tenants) behind a thin, rock-solid routing layer.',
              'Deployments roll out cell-by-cell (1 cell → 5% → 25% → 100%), capping blast radius to a single cell.',
              'Shuffle Sharding: Assign each customer a unique random subset of workers (e.g., 2 out of 8). Even if a noisy neighbor kills both of their workers, the probability another customer shares that exact pair is tiny (1 in 28).'
            ]
          },
          {
            title: 'Gray Failures & Split-Brain Hazards',
            body: 'Hard crashes are easy to detect. The deadliest outages are "gray failures" — where a node’s health check returns `200 OK`, yet it drops 30% of real customer packets or hangs on disk I/O. Combat gray failures with deep end-to-end synthetic probes, outlier ejection at the load balancer (Envoy), and fencing tokens to prevent split-brain during failover.'
          },
          {
            title: 'Static Stability (Surviving Control-Plane Outages)',
            body: 'During a major outage, your control plane (autoscaler, config push, orchestration API) is often broken too. Design your data plane for "static stability": pre-provision enough headroom across AZs so that if one AZ dies, the remaining AZs absorb 100% of traffic WITHOUT needing to launch new instances or call a control-plane API.'
          }
        ],
        callout: {
          type: 'tip',
          title: 'Staff Signal: Human Failover Cannot Achieve 4.5+ Nines',
          text: 'If an interviewer asks for 99.999% availability (~5.26 min/year), immediately point out that manual paging and human-driven failover cannot meet that budget — it demands automated multi-region health detection, automated DNS/Anycast drain, and regular GameDay failover drills.'
        }
      }
    },

    designPattern: {
      patternName: 'Redundant Multi-AZ / Cellular High-Availability Pattern',
      category: 'Resilience, Fault Tolerance & Disaster Recovery Pattern',
      context:
        'A mission-critical distributed application requires 99.95%–99.999% availability despite routine hardware crashes, AZ power/network failures, and frequent continuous deployments.',
      problem:
        'How do you keep a service continuously available and meet strict RTO/RPO targets when individual servers, disks, racks, and even entire data centers inevitably fail?',
      forces: [
        'Availability vs. Consistency (CAP/PACELC): Active-active multi-region maximizes availability but forces asynchronous replication or cross-region consensus latency.',
        'Cost vs. Nines: Each extra nine roughly doubles to triples engineering and infrastructure cost (idle headroom for static stability).',
        'Velocity vs. Stability: Shipping code causes the majority of outages, yet freezing releases kills product competitiveness.',
        'Independent vs. Correlated Failures: Redundant hardware still fails together if coupled by a shared config push or single control plane.'
      ],
      solution:
        'Eliminate all SPOFs using multi-AZ active-active stateless tiers, redundant load balancers, synchronous or semi-synchronous DB replication with automated failover, circuit breakers for non-critical dependencies, and (at highest tiers) cellular blast-radius isolation governed by Error Budgets.',
      consequences: {
        benefits: [
          'Survives single-node, rack, and entire Availability Zone outages transparently.',
          'Error budgets provide an objective, data-driven contract between product velocity and SRE reliability.',
          'Static stability ensures data-plane continuity even if the cloud control plane is impaired.'
        ],
        liabilities: [
          'Requires 33%–100% spare compute capacity across zones/regions for failover headroom.',
          'Failover paths rot if untested — requires continuous chaos testing and GameDays.',
          'Multi-region active-active introduces complex conflict resolution and cross-region egress costs.'
        ]
      },
      antiPatterns: [
        {
          name: 'Untested Failover ("Schrödinger’s Backup")',
          desc: 'Maintaining a cold standby region that has never been failed over in production; when a real outage hits, stale configs, missing IAM roles, and cold caches cause failover to fail.'
        },
        {
          name: 'Chasing Five Nines Everywhere',
          desc: 'Building expensive multi-region active-active infrastructure for an internal admin dashboard that only needs 99.5% availability.'
        },
        {
          name: 'Hard-Coupling Non-Critical Dependencies',
          desc: 'Allowing a 99% analytics or recommendation microservice to fail the entire 99.99% checkout transaction.'
        }
      ],
      realWorldExamples: [
        'AWS Route 53 & DynamoDB: Use Shuffle Sharding and Cellular Architecture to isolate tenant blast radius and deliver 99.99%–100% SLA targets.',
        'Netflix Chaos Engineering (Simian Army / Chaos Kong): Continuously simulates instance and full-region failures in production so failover stays muscle memory.',
        'Google SRE Error Budgets: Used across Search, Gmail, and Cloud to objectively gate releases when burn rates spike.'
      ]
    },

    simulatorPatterns: [
      {
        id: 'active-passive',
        name: 'Active-Passive (Warm Standby)',
        bestFor: 'Stateful primaries & relational DBs needing simple strong consistency',
        nodes: {
          app: 'Routes 100% to Primary',
          cache: 'Standby replicates WAL',
          db: 'Promoted on health failure'
        },
        steps: [
          'Primary node serves 100% of read/write traffic; Standby continuously replays replication stream.',
          'Health checker detects 3 consecutive heartbeat failures on Primary.',
          'Orchestrator fences old Primary (prevents split-brain) and promotes Standby.',
          'Load balancer / DNS flips traffic to new Primary (RTO ~15–60 seconds).'
        ],
        tradeoff: 'Simple consistency and no multi-master conflicts. Downside: Standby sits underutilized and failover incurs a brief pause + cold cache warm-up.'
      },
      {
        id: 'active-active',
        name: 'Active-Active Multi-AZ',
        bestFor: 'Stateless APIs & globally distributed 99.99%+ workloads',
        nodes: {
          app: 'Global LB splits traffic 50/50',
          cache: 'AZ-A & AZ-B both serve live',
          db: 'Sync or multi-leader store'
        },
        steps: [
          'Global/Regional Load Balancer distributes live traffic evenly across AZ-A and AZ-B.',
          'Each AZ is provisioned at <= 50% capacity (static stability headroom).',
          'AZ-A suffers a power outage; health checks drain AZ-A in seconds.',
          'AZ-B absorbs 100% of traffic immediately with near-zero RTO.'
        ],
        tradeoff: 'Near-zero downtime and full hardware utilization. Downside: Requires 2x headroom and complex data sync for stateful writes.'
      },
      {
        id: 'circuit-breaker',
        name: 'Circuit Breaker + Graceful Fallback',
        bestFor: 'Protecting high-SLA core paths from flaky downstream dependencies',
        nodes: {
          app: 'Core API (99.99% SLO)',
          cache: 'Circuit Breaker (Closed/Open)',
          db: 'Non-critical Recs (99% SLO)'
        },
        steps: [
          'Downstream Recommendations service starts timing out (50% error rate).',
          'Circuit Breaker trips to OPEN after threshold errors, stopping calls for 30s.',
          'Core API instantly returns cached "Trending Items" fallback in 1 ms.',
          'Breaker enters HALF-OPEN to probe recovery; core checkout stays at 99.99%.'
        ],
        tradeoff: 'Prevents serial availability collapse and thread-pool exhaustion. Requires designing acceptable degraded UX fallbacks.'
      },
      {
        id: 'cellular-isolation',
        name: 'Cellular Architecture (Bulkheads)',
        bestFor: 'Ultra-high-scale multi-tenant platforms (99.99%+)',
        nodes: {
          app: 'Thin Cell Router (tenant hash)',
          cache: 'Cell 1 (10% users) | Cell 2...',
          db: 'Isolated DB per Cell'
        },
        steps: [
          'Thin routing layer maps each tenant deterministically to one isolated Cell.',
          'A bad deployment or poison-pill query crashes Cell 1.',
          'Cells 2 through 10 share zero state with Cell 1 and remain 100% healthy.',
          'Blast radius is mathematically capped at 10% instead of 100%.'
        ],
        tradeoff: 'Drastically caps blast radius and enables safe canary rollouts. Increases operational overhead and complicates cross-tenant queries.'
      }
    ],

    tradeoffMatrix: [
      {
        strategy: 'Active-Passive (Cold/Warm)',
        readLatency: 'Normal (single region)',
        writeLatency: 'Normal',
        consistency: 'Strong (single primary)',
        durability: 'High (RPO depends on sync vs async)',
        bestUseCase: '99.9%–99.95% SQL primaries where simplicity beats zero-second RTO'
      },
      {
        strategy: 'Active-Active Multi-AZ',
        readLatency: 'Low (local AZ)',
        writeLatency: 'Low (+1–2 ms cross-AZ sync)',
        consistency: 'Strong (within region)',
        durability: 'Very High (RPO = 0)',
        bestUseCase: '99.99% standard production web & API services'
      },
      {
        strategy: 'Active-Active Multi-Region',
        readLatency: 'Lowest (geo-routed)',
        writeLatency: 'Low (async) or High (+80–150 ms consensus)',
        consistency: 'Eventual or Global Consensus (Spanner)',
        durability: 'Extreme (survives region loss)',
        bestUseCase: '99.999% global services (payments, auth, global feeds)'
      },
      {
        strategy: 'Cellular / Bulkhead Isolation',
        readLatency: 'Low (+1 hop thin router)',
        writeLatency: 'Low',
        consistency: 'Strong within cell',
        durability: 'Very High (bounded blast radius)',
        bestUseCase: 'Large multi-tenant SaaS & cloud control/data planes'
      }
    ],

    capacityMath: {
      scenario: 'Calculating Composite Availability & Error Budget for a 3-Tier E-Commerce Checkout',
      steps: [
        '1. Serial Baseline: Checkout synchronously calls Auth (99.95%), Inventory (99.9%), and Payment (99.95%) in series.',
        '2. Composite Serial Availability: 0.9995 × 0.999 × 0.9995 = 0.9980 (99.80%) → 17.5 hours of downtime per year (misses a 99.9% SLA!).',
        '3. Adding Parallel Redundancy: Deploying a secondary payment processor in parallel (each 99.95%) boosts Payment availability to 1 - (0.0005)^2 = 99.999975%.',
        '4. Decoupling Non-Critical Calls: Moving receipt-emailing to an async queue removes it from the synchronous availability chain.',
        '5. Monthly Error Budget at 99.95% SLO: 0.0005 × 43,200 min/month = 21.6 minutes of allowed downtime (or 500 failed requests per 1,000,000 requests).'
      ]
    },

    interviewPlaybook: {
      scripts: [
        {
          level: 'Junior Bar',
          prompt: 'How do you make this single-server web app highly available?',
          answer:
            '"First, I eliminate every Single Point of Failure: I run at least 2 stateless API servers across separate Availability Zones behind a redundant load balancer, and add a primary-standby database with automated failover so no single machine or rack failure takes the site down."'
        },
        {
          level: 'Senior Bar',
          prompt: 'Product wants a 99.99% SLA for checkout, which calls 4 internal microservices each at 99.9%. Is that possible?',
          answer:
            '"Not if they are synchronous hard dependencies in series — 0.999^4 is 99.6%, which allows 35 hours of downtime/year versus 52 minutes for 99.99%. We must either upgrade hard dependencies to >= 99.995%, decouple non-essential ones asynchronously via Kafka/SQS, or add circuit breakers with graceful fallbacks so their failures do not fail checkout."'
        },
        {
          level: 'Staff Bar',
          prompt: 'How would you design for 99.999% availability on a global authentication service?',
          answer:
            '"Five nines allows only 5.26 minutes of downtime per year — humans cannot even respond to a page that fast. I would design a multi-region active-active cellular architecture with Anycast/Geo-DNS automated health-based draining, static stability (each region pre-provisioned to absorb a peer region’s load without autoscaling), zero-downtime canary rollouts by cell, and regular GameDay region-evacuation drills."'
        }
      ],
      traps: [
        {
          question: 'Trap 1: "Should we set our internal SLO equal to our external customer SLA?"',
          answer:
            'Never! Always set your internal SLO stricter than your external SLA (e.g., 99.95% SLO for a 99.9% SLA). That gives your team an early-warning safety buffer to react and freeze risky deploys before you owe customers financial penalties.'
        },
        {
          question: 'Trap 2: "Does 99.99% availability mean our system is also 99.99% reliable?"',
          answer:
            'No. A service returning HTTP 200 with corrupted or empty data is technically "available" to a naive ping check, yet completely unreliable. Always define SLIs on correctness and latency, not just port-open pings.'
        },
        {
          question: 'Trap 3: "If we run two 99% servers in parallel, are we guaranteed 99.99%?"',
          answer:
            'Only if their failures are statistically independent. Shared code pushes, shared database primaries, shared DNS, or shared power/network zones create correlated failures that break the `1 - (1 - A)^2` assumption.'
        }
      ]
    },

    githubRepos: [
      {
        name: 'Netflix/chaosmonkey',
        url: 'https://github.com/Netflix/chaosmonkey',
        tag: 'Chaos Engineering',
        description: 'Netflix’s famous resiliency tool that randomly terminates production instances to ensure services survive faults automatically.'
      },
      {
        name: 'resilience4j/resilience4j',
        url: 'https://github.com/resilience4j/resilience4j',
        tag: 'Fault Tolerance',
        description: 'Lightweight fault-tolerance library implementing Circuit Breakers, Bulkheads, Rate Limiters, and Retries.'
      },
      {
        name: 'envoyproxy/envoy',
        url: 'https://github.com/envoyproxy/envoy',
        tag: 'Edge & Mesh Resilience',
        description: 'Cloud-native proxy featuring outlier ejection, health checking, circuit breaking, and retry budgets for high availability.'
      },
      {
        name: 'donnemartin/system-design-primer',
        url: 'https://github.com/donnemartin/system-design-primer#availability-in-numbers',
        tag: 'Core Reference',
        description: 'Quick-reference tables for the nines of availability, failover strategies, and replication patterns.'
      }
    ],

    drills: [
      {
        id: 'avail-drill-1',
        difficulty: 'Junior → Senior',
        title: 'Drill 1: Audit an Architecture for SPOFs & Composite Availability',
        prompt:
          'A startup runs: 1 NGINX load balancer (99.9%), 3 stateless Node servers in parallel (each 99.0%), and 1 Postgres instance (99.9%). What is the system’s theoretical composite availability, and which single upgrade gives the biggest gain?',
        hints: [
          'Compute the parallel availability of the 3 Node servers first.',
          'Then multiply the 3 tiers in series.'
        ],
        solution:
          '1. 3 Node servers in parallel: 1 - (0.01)^3 = 99.9999% (not the bottleneck!).\n2. Total in series: 0.999 (LB) × 0.999999 (App) × 0.999 (DB) ≈ 99.80% (~17.5 hrs/yr downtime).\n3. Biggest gain: Eliminate the two SPOFs — put NGINX in an Active-Active/Managed LB pair and add a Multi-AZ Postgres Standby. That jumps availability from 99.80% to ~99.99%.'
      },
      {
        id: 'avail-drill-2',
        difficulty: 'Senior',
        title: 'Drill 2: Design an Error Budget Policy & Burn-Rate Alert',
        prompt:
          'Your API serves 100M requests per 30-day month with a 99.9% SLO. A bad deployment starts failing 1% of requests. How many total failed requests are in your monthly budget, and how long until the entire month’s budget is exhausted?',
        hints: [
          '0.1% of 100M = allowed error budget.',
          'Compare 1% error rate (10x the allowed 0.1% rate) to 30 days.'
        ],
        solution:
          '1. Monthly Error Budget: 0.001 × 100,000,000 = 100,000 failed requests.\n2. At a 1% error rate (burn rate = 10x), you consume 10x the sustainable error rate → the entire 30-day budget burns out in 30 / 10 = 3 days (72 hours).\n3. Policy: Alert immediately when 2% of the monthly budget burns in 1 hour (burn rate 14.4x), auto-rollback the canary, and freeze non-emergency deploys if budget hits 0%.'
      },
      {
        id: 'avail-drill-3',
        difficulty: 'Senior → Staff',
        title: 'Drill 3: Survive a Full AWS Region Outage with Static Stability',
        prompt:
          'You operate in 2 regions (us-east-1 and us-west-2) at 100k RPS total (50k RPS each). Each region currently runs at 80% CPU utilization and relies on EC2 Auto Scaling to add capacity on spikes. What happens if us-east-1 goes down, and how do you fix it?',
        hints: [
          'Can us-west-2 absorb 100k RPS immediately if it is already at 80% CPU for 50k RPS?',
          'What happens if the cloud Auto Scaling control plane is degraded or takes 5 minutes to boot VMs?'
        ],
        solution:
          'Failure mode: Shifting 50k RPS to us-west-2 pushes it to 160% CPU immediately → cascading OOMs and timeouts before Auto Scaling can spin up instances (if the control plane is even healthy).\nFix (Static Stability): Run each of the 2 regions at <= 40%–45% utilization (2x headroom), OR run 3 regions at <= 60% utilization (N+1 = only 50% extra headroom instead of 100%!). Pre-warm caches and enforce edge load shedding for low-priority traffic during failover.'
      }
    ],

    ankiDeck: [
      {
        id: 'avail-anki-1',
        level: 'Intern',
        tag: 'Must Remember · The Nines',
        front: 'Memorize the annual downtime budgets for 99%, 99.9%, 99.99%, and 99.999%.',
        back: '• 99% (2 nines): 3.65 days / year\n• 99.9% (3 nines): 8.76 hours / year (~43 min/mo)\n• 99.99% (4 nines): 52.6 minutes / year (~4.3 min/mo)\n• 99.999% (5 nines): 5.26 minutes / year (~26 sec/mo)'
      },
      {
        id: 'avail-anki-2',
        level: 'Intern',
        tag: 'Must Remember · SRE',
        front: 'What is the difference between SLI, SLO, and SLA?',
        back: '• SLI (Indicator): The measured metric (e.g., % successful requests).\n• SLO (Objective): Internal target for the SLI (e.g., 99.95% over 30 days).\n• SLA (Agreement): External customer contract with penalties (always looser than internal SLO, e.g., 99.9%).'
      },
      {
        id: 'avail-anki-3',
        level: 'Junior',
        tag: 'Must Remember · Math',
        front: 'How do you compute composite availability in Series vs. Parallel?',
        back: '• Series (all required): A_total = A1 × A2 × ... × An (availability drops).\n• Parallel (redundant failover): A_total = 1 - (1 - A1)(1 - A2) (availability rises, assuming independent failures).'
      },
      {
        id: 'avail-anki-4',
        level: 'Senior',
        tag: 'Must Remember · DR',
        front: 'Distinguish RTO and RPO in disaster recovery.',
        back: '• RTO (Recovery Time Objective): Max tolerable downtime before service is back up.\n• RPO (Recovery Point Objective): Max tolerable data loss in time (RPO = 0 requires synchronous replication).'
      },
      {
        id: 'avail-anki-5',
        level: 'Staff',
        tag: 'Must Remember · Resilience',
        front: 'What is Static Stability in high-availability design?',
        back: 'Designing the data plane with enough pre-provisioned headroom across AZs/regions so it survives a zone or region loss WITHOUT needing to invoke the control plane (e.g., launching new VMs or pushing new configs) during the outage.'
      }
    ],

    quiz: [
      {
        id: 'avail-q1',
        level: 'Intern',
        question: 'Approximately how much total downtime per year is allowed under a 99.99% ("four nines") availability target?',
        options: ['8.76 hours', '52.6 minutes', '5.26 minutes', '3.65 days'],
        correctIndex: 1,
        explanation: '0.0001 × 525,600 minutes/year = 52.56 minutes per year (~4.38 minutes per month).'
      },
      {
        id: 'avail-q2',
        level: 'Junior',
        question: 'A request must synchronously succeed against two independent services in series, each with 99.9% availability. What is the combined availability?',
        options: ['99.9999%', '99.9%', '~99.8%', '99.0%'],
        correctIndex: 2,
        explanation: 'In series, availabilities multiply: 0.999 × 0.999 = 0.998001 (~99.80%).'
      },
      {
        id: 'avail-q3',
        level: 'Senior',
        question: 'Your team’s 30-day SLO is 99.9% and your customer SLA is 99.5%. Halfway through the month, a buggy release consumes 100% of your SLO error budget. According to Google SRE best practices, what should happen?',
        options: [
          'Nothing, because you have not breached the external SLA yet',
          'Freeze non-critical feature launches and prioritize reliability hardening until budget recovers',
          'Raise the SLO to 99.99% immediately',
          'Disable health checks so availability metrics look better'
        ],
        correctIndex: 1,
        explanation: 'Error budgets objectively balance velocity and reliability: exhausting the internal SLO budget triggers a feature freeze and reliability sprint BEFORE the external SLA is ever breached.'
      },
      {
        id: 'avail-q4',
        level: 'Staff',
        question: 'Why does a 3-region active-active architecture often cost LESS for static stability than a 2-region active-active architecture?',
        options: [
          'Three regions eliminate the speed of light delay',
          'N+1 headroom requires only 50% extra capacity across 3 regions (each at 66% max) vs. 100% extra capacity across 2 regions (each at 50% max)',
          'Cloud providers make the third region free',
          'Three regions do not require any data replication'
        ],
        correctIndex: 1,
        explanation: 'To survive losing 1 region without autoscaling, 2 regions must each run at <=50% load (100% overhead), whereas 3 regions can each run at <=66% load (only 50% overhead).'
      }
    ],

    ste100: {
      definedTerms: [
        { term: 'Availability', definition: 'The percentage of time a service stays online and responds to requests.' },
        { term: 'Reliability', definition: 'The ability of a system to return correct results even when hardware or software faults occur.' },
        { term: 'SPOF (Single Point of Failure)', definition: 'One component whose failure stops the entire system.' },
        { term: 'SLI (Service Level Indicator)', definition: 'A measured metric of service health, such as percentage of successful requests.' },
        { term: 'SLO (Service Level Objective)', definition: 'An internal target for an SLI over a set time window.' },
        { term: 'SLA (Service Level Agreement)', definition: 'A legal contract with customers that defines uptime targets and refund penalties.' },
        { term: 'Error Budget', definition: 'The maximum allowed amount of downtime or failed requests within an SLO window.' },
        { term: 'RTO (Recovery Time Objective)', definition: 'The maximum allowed time to restore a service after an outage.' },
        { term: 'RPO (Recovery Point Objective)', definition: 'The maximum allowed amount of data loss measured in time.' },
        { term: 'Static Stability', definition: 'Pre-provisioning enough extra capacity so a system survives a zone or region outage without launching new servers.' }
      ],
      pass1: {
        title: 'Availability, Reliability, and The Nines',
        summary: 'Availability measures uptime. Reliability measures correctness. Remove single points of failure to keep your system online.',
        sections: [
          {
            heading: 'Availability vs Reliability',
            text: 'A service is available when it responds to requests. A service is reliable when it returns accurate results without losing data. A broken service that returns empty pages can look available, yet it is not reliable.'
          },
          {
            heading: 'The Nines of Downtime (Per Year)',
            steps: [
              '99% (two nines) allows 3.65 days of downtime per year.',
              '99.9% (three nines) allows 8.76 hours of downtime per year.',
              '99.99% (four nines) allows 52.6 minutes of downtime per year.',
              '99.999% (five nines) allows 5.26 minutes of downtime per year.'
            ]
          },
          {
            heading: 'SLI, SLO, and SLA',
            rules: [
              'SLI is the number you measure (for example, 99.96% successful requests).',
              'SLO is your internal team goal (for example, 99.95% over 30 days).',
              'SLA is the external customer contract (for example, 99.9% with credit refunds). Always keep your internal SLO stricter than your external SLA.'
            ]
          }
        ]
      },
      pass2: {
        title: 'Series vs Parallel Math, Failover, and Error Budgets',
        summary: 'Chaining services in series lowers total availability. Running redundant copies in parallel raises availability.',
        sections: [
          {
            heading: 'Composite Availability Rules',
            rules: [
              'Series (every service must succeed): multiply their availabilities (A1 × A2). Two 99.9% services in series give 99.8%.',
              'Parallel (any backup can take over): use 1 - (1 - A1) × (1 - A2). Two independent 99% servers in parallel give 99.99%.',
              'Parallel math holds only when failures are independent. Shared databases or shared code pushes break independence.'
            ]
          },
          {
            heading: 'Failover Modes and Recovery Targets',
            rules: [
              'Active-Passive: One primary handles traffic while a standby waits. Failover takes seconds to minutes (higher RTO).',
              'Active-Active: Multiple nodes or regions serve traffic at the same time. Failover is near-instant, but data sync is harder.',
              'Set RPO = 0 only when zero data loss is mandatory. Synchronous replication adds write latency.'
            ]
          },
          {
            heading: 'Error Budget Procedure',
            steps: [
              'Calculate the monthly error budget from your SLO (for 99.9%, the budget is 0.1% failed requests).',
              'Track how fast releases consume the budget.',
              'When the budget remains positive, ship new features normally.',
              'When the budget hits zero, freeze feature launches and fix reliability first.'
            ]
          }
        ]
      },
      pass3: {
        title: 'Interview Design and SPOF Audit Procedure',
        summary: 'Identify every single point of failure on your diagram. Match your availability target to business value instead of guessing five nines.',
        sections: [
          {
            heading: 'Whiteboard SPOF Checklist',
            steps: [
              'Ask the interviewer what availability target the product needs (typically 99.9% or 99.99%).',
              'Place at least two stateless application servers across separate Availability Zones behind a redundant load balancer.',
              'Add a database standby replica with automated failover so one machine crash does not stop writes.',
              'Decouple non-critical downstream services with queues or circuit breakers so they do not lower critical-path availability.',
              'Define clear RTO and RPO targets for database recovery.'
            ]
          },
          {
            heading: 'Clear Tradeoff Statements',
            rules: [
              'Cost vs Nines: "Each extra nine multiplies infrastructure cost and slows release speed. Use 99.99% only on revenue-critical paths."',
              'Consistency vs Availability: "Active-Active multi-region improves uptime, but introduces cross-region write conflicts."',
              'SLO vs SLA: "Set internal SLOs tighter than external SLAs so alerts fire before you owe customer credits."'
            ]
          }
        ]
      },
      pass4: {
        title: 'Static Stability, Cellular Architecture, and GameDays',
        summary: 'At five-nines scale, human operators are too slow to respond. Design systems that survive full region loss automatically.',
        sections: [
          {
            heading: 'Static Stability Economics',
            rules: [
              'Do not depend on cloud Auto Scaling during a region outage. Control planes often fail during large incidents.',
              'With 2 active regions, run each region at 50% maximum load (100% extra capacity overhead).',
              'With 3 active regions (N+1), run each region at 66% maximum load (only 50% extra capacity overhead).'
            ]
          },
          {
            heading: 'Blast-Radius Isolation',
            steps: [
              'Partition users into independent cells so a bad rollout or overload affects only one cell.',
              'Deploy code changes one cell at a time with automated canary rollback.',
              'Run regular GameDay drills to evacuate a live region and verify failover actually works.'
            ]
          }
        ]
      }
    }
  },

  'scaling-strategies': {
    id: 'scaling-strategies',
    category: '1. Core Foundations',
    title: 'Vertical vs Horizontal Scaling & Statelessness',
    subtitle:
      'When to buy a bigger machine vs. adding more machines, why stateless compute unlocks elastic autoscaling, and how to externalize state cleanly.',
    readingTime: '22 min',
    sources: [
      'System Design Primer — Scalability, Clones & Statelessness',
      'DDIA Ch. 1 & 6 — Approaches to Coping with Load & Shared-Nothing Architecture',
      'Martin Abbott & Michael Fisher — The Art of Scalability (AKF Scale Cube)'
    ],
    goals: [
      {
        label: 'Understand',
        text: 'Compare vertical scaling (scale-up) vs. horizontal scaling (scale-out) across cost, limits, and complexity.'
      },
      {
        label: 'Talk Tradeoffs',
        text: 'Know when a beefy single node beats a distributed cluster — and when statelessness is mandatory.'
      },
      {
        label: 'Pass Interviews',
        text: 'Apply the AKF Scale Cube (X, Y, Z axes), remove sticky sessions, and externalize state to Redis/S3/DB.'
      },
      {
        label: 'Apply in Production',
        text: 'Design stateless containers, graceful shutdowns, predictive autoscaling, and avoid Stateful-in-Disguise anti-patterns.'
      }
    ],

    levels: {
      layman: {
        headline: 'Buy a Bigger Truck vs. Hire a Fleet of Vans',
        analogy:
          'If your delivery business grows, you can either buy one gigantic 18-wheeler truck (vertical scaling: bigger, stronger, simpler to coordinate — until it gets too big for city streets or breaks down) OR hire 10 regular vans (horizontal scaling: can grow forever and keep delivering if one van gets a flat tire, but needs a dispatcher to coordinate routes).',
        sections: [
          {
            title: 'Vertical Scaling (Scale Up)',
            body: 'Swap your server for a machine with more CPU cores, more RAM, and faster SSDs. Your code barely needs to change! The catch: eventually you hit the biggest machine money can buy, upgrading often requires a reboot (downtime), and if that one super-machine dies, everything stops.'
          },
          {
            title: 'Horizontal Scaling (Scale Out)',
            body: 'Add more standard machines side by side behind a load balancer ("traffic cop"). Need 2x capacity for Black Friday? Add 2x machines in minutes. Traffic drops at night? Turn half of them off to save money.'
          },
          {
            title: 'Why "Stateless" Is the Secret Ingredient',
            body: 'Imagine a customer support hotline where Agent #3 wrote your case notes on a sticky note on their own desk. If you call back and get Agent #7, they have no idea who you are! That is "stateful." If every agent saves notes in a shared computer system instead of their desk, ANY agent can help you on any call. That is "stateless."'
          }
        ],
        callout: {
          type: 'tip',
          title: 'One-Sentence Mental Model',
          text: 'Vertical scaling makes one machine stronger; horizontal scaling makes many interchangeable machines work together — and statelessness is what makes those machines interchangeable.'
        }
      },

      intern: {
        headline: 'Stateless Tiers, Sticky Sessions & Shared-Nothing Architecture',
        analogy:
          'Treat your application servers like "cattle, not pets": if one gets sick, replace it with an identical clone in seconds without losing a single user’s login or uploaded photo.',
        sections: [
          {
            title: 'What Makes a Server Stateful (and Breaks Horizontal Scaling)',
            bullets: [
              'In-Memory Sessions: Storing `req.session.userId` in local RAM means a user gets logged out if the Load Balancer sends their next request to Server B.',
              'Local Disk Uploads: Saving a user’s avatar to `/var/uploads/pic.jpg` on Server A means Server B returns `404 Not Found` when rendering that profile.',
              'In-Process Cron Jobs: Running a billing cron inside every web server causes 10 servers to charge the customer 10 times!'
            ]
          },
          {
            title: 'How to Make Your App Tier Stateless',
            bullets: [
              'Move sessions to a shared external store (Redis) or use stateless signed tokens (JWTs) when appropriate.',
              'Store user media/files in shared Object Storage (AWS S3 / GCS) served via CDN.',
              'Move scheduled jobs to a dedicated worker tier with distributed locking or a job queue (SQS/BullMQ/Temporal).'
            ]
          },
          {
            title: 'Why Sticky Sessions Are a Crutch',
            body: 'Load balancers offer "Sticky Sessions" (Session Affinity) to pin a user to the same server via a cookie. Avoid relying on it for correctness: if that server crashes or scales down, the user loses their session, and uneven power-user traffic creates hot servers while other servers sit idle.'
          }
        ],
        code: `// BAD (Stateful): breaks when scaling to 2+ servers
const localSessions = new Map(); // trapped in one server's RAM!

// GOOD (Stateless App Tier): any clone can handle any request
async function getSession(sessionId) {
  const raw = await redis.get(\`sess:\${sessionId}\`);
  return raw ? JSON.parse(raw) : null;
}

async function saveAvatar(userId, buffer) {
  // Store in shared Object Storage, never local /tmp or disk
  await s3.putObject({ Bucket: 'app-avatars', Key: \`\${userId}.png\`, Body: buffer });
}`,
        callout: {
          type: 'ddia',
          title: 'Shared-Nothing Architecture (DDIA Ch. 1 & 6)',
          text: 'Horizontal scaling is also called Shared-Nothing architecture: each node uses its own CPU, RAM, and disk independently, coordinating strictly over the network via shared storage or messaging.'
        }
      },

      junior: {
        headline: 'The AKF Scale Cube (X, Y, Z Axes) & Scaling Bottlenecks',
        analogy:
          'Scaling is not a single dial — it is a 3D cube. You can clone the whole app (X-axis), split it by feature/team (Y-axis), or split users/data into shards (Z-axis).',
        sections: [
          {
            title: 'The AKF Scale Cube (Classic Interview Framework)',
            bullets: [
              'X-Axis (Horizontal Cloning): Run N identical copies of a stateless service behind a load balancer. Cheapest, easiest, and first step for every system.',
              'Y-Axis (Functional Decomposition / Microservices): Split a monolith by domain (Users, Orders, Search, Billing). Lets each service scale independently (e.g., 50 Search pods, 2 Billing pods) and decouples team deployments.',
              'Z-Axis (Data Partitioning / Sharding): Split identical copies by a partition key (e.g., `user_id % N` or geography: US/EU/APAC). Required when a single database or cache can no longer hold all data or write throughput.'
            ]
          },
          {
            title: 'The Golden Rule: Scale Vertically Until It Hurts',
            body: 'Do not prematurely distribute! A modern single server (e.g., 64 vCPU, 256 GB RAM, NVMe SSD) can handle 50,000+ RPS and terabytes of indexed data with zero network hops, zero distributed transactions, and simple ACID guarantees. Start with vertical scaling + X-axis stateless clones before touching Z-axis sharding.'
          },
          {
            title: 'Where Horizontal Compute Hits a Wall: The Database',
            body: 'Adding 100 stateless web servers is trivial — and immediately shifts the bottleneck to your single primary database (connection pool exhaustion, write lock contention). That is why scaling stateless compute is always paired with connection pooling (PgBouncer), read replicas, caching, and eventually sharding.'
          }
        ],
        callout: {
          type: 'warn',
          title: 'Watch Out for Connection Pool Explosion',
          text: 'If each stateless pod opens 20 DB connections and autoscaling jumps from 10 pods to 200 pods during a spike, Postgres suddenly faces 4,000 connections and crashes! Always place a connection pooler (PgBouncer / RDS Proxy) between elastic stateless fleets and relational DBs.'
        }
      },

      senior: {
        headline: 'Autoscaling Mechanics, Stateful Workloads & Graceful Lifecycle',
        analogy:
          'Adding waiters to a crowded restaurant only helps if they know the menu before walking onto the floor (warm-up) and finish serving their current table before clocking out (graceful drain).',
        sections: [
          {
            title: 'Autoscaling Pitfalls in Production',
            bullets: [
              'Reactive Lag & Cold Starts: If traffic spikes 5x in 30 seconds (e.g., push notification or Super Bowl ad), CPU-based autoscaling that takes 3 minutes to boot VMs and warm JIT/caches arrives too late. Use predictive/scheduled scaling for known events and scale on leading indicators (queue depth, RPS/pod, inflight requests) rather than lagging CPU alone.',
              'Thrashing (Scale-Up / Scale-Down Oscillation): Without cooldown windows and asymmetric policies (scale up fast, scale down slowly over 10–15 min), fleets flap continuously and waste warm caches.',
              'Graceful Shutdown (SIGTERM Drain): When scaling in, stop accepting new traffic (fail readiness probe), finish in-flight requests, flush telemetry/buffers, then exit — otherwise every scale-down causes 502 errors.'
            ]
          },
          {
            title: 'When Stateful Compute IS the Right Choice',
            body: 'Not every service should be purely stateless! Real-time multiplayer game servers, WebSocket chat brokers, Kafka brokers, and in-memory stream processors (Flink) keep hot state in local RAM for sub-millisecond access. You scale them horizontally using consistent hashing / sticky routing + durable WAL/checkpointing so state can be rebuilt on another node after a crash.'
          },
          {
            title: 'Amdahl’s Law & Universal Scalability Law (USL)',
            body: 'Amdahl’s Law shows that any serial bottleneck (e.g., a global DB lock taking 5% of request time) caps maximum speedup at 1 / 0.05 = 20x no matter how many servers you add. Gunther’s Universal Scalability Law goes further: cross-node coordination (coherency delay) eventually causes throughput to become RETROGRADE (adding more nodes actually makes the system SLOWER).'
          }
        ],
        callout: {
          type: 'ddia',
          title: 'Hybrid Reality: Vertical + Horizontal Together',
          text: 'Real-world systems rarely choose purely vertical OR purely horizontal. They run horizontally scaled fleets of medium-to-large "sweet-spot" instances (minimizing per-node OS/sidecar overhead while keeping blast radius and bin-packing efficient).'
        }
      },

      staff: {
        headline: 'Elasticity Economics, Stateless-at-Edge & Disaggregated Storage',
        analogy:
          'Modern cloud databases (Aurora, Snowflake, Neon) realized that even databases can split stateless compute from shared distributed storage — letting you scale query CPUs up in seconds without copying terabytes of disk.',
        sections: [
          {
            title: 'Disaggregated Compute & Storage (Modern Cloud Pattern)',
            bullets: [
              'Traditional databases tightly couple compute and local disk, making horizontal scaling slow (hours to rebalance terabytes of data).',
              'Modern cloud-native stores (AWS Aurora, Snowflake, CockroachDB/TiKV, Neon) separate stateless SQL/query compute nodes from a distributed, log-structured storage tier. You can add a read replica in seconds without copying data.'
            ]
          },
          {
            title: 'Right-Sizing & Fleet Economics (Vertical vs. Horizontal Cost)',
            bullets: [
              'Tiny instances waste 15%–25% of RAM/CPU on OS kernels, service-mesh sidecars (Envoy), and monitoring agents.',
              'Giant instances create huge blast radius during failures and poor bin-packing.',
              'Staff engineers benchmark cost-per-million-requests across instance families (e.g., ARM/Graviton vs. x86) and mix reserved base capacity with spot/autoscaled burst fleets.'
            ]
          },
          {
            title: 'Edge Compute & Soft State',
            body: 'For global low-latency apps, push stateless auth/routing/rendering to Edge Workers (Cloudflare Workers, Lambda@Edge) while allowing bounded "soft state" (short-TTL local L1 caches) on app nodes — giving you stateless elasticity with stateful speed.'
          }
        ],
        callout: {
          type: 'tip',
          title: 'Staff Signal: Name the Next Bottleneck Immediately',
          text: 'Whenever you propose horizontal scaling of the app tier in an interview, immediately follow with: "That makes the stateless tier elastic, which shifts our next bottleneck to DB connections, primary write IOPS, and downstream rate limits — here is how we protect those."'
        }
      }
    },

    designPattern: {
      patternName: 'Stateless Horizontal Scale-Out & Externalized State Pattern',
      category: 'Scalability, Elasticity & Cloud-Native Architecture Pattern',
      context:
        'A growing web or API service experiences variable traffic (diurnal peaks, viral spikes) and requires zero-downtime deployments, high availability, and linear throughput growth beyond a single server’s hardware ceiling.',
      problem:
        'How do you scale compute capacity dynamically from 2 nodes to 2,000 nodes and survive arbitrary node crashes without losing user sessions, uploaded files, or triggering database meltdowns?',
      forces: [
        'Simplicity vs. Scale Ceiling: Vertical scaling is trivial to code but hits hardware/cost cliffs and creates a SPOF.',
        'Local Speed vs. Interchangeability: Keeping state in local RAM/disk is fast, but breaks load balancing and autoscaling.',
        'Elasticity vs. Downstream Limits: Spinning up 200 app pods in 60 seconds can DDoS your own relational database via connection pool exhaustion.',
        'Cost Efficiency vs. Cold-Start Lag: Aggressive scale-down saves money but leaves you exposed to sudden traffic spikes.'
      ],
      solution:
        'Design the application tier to be strictly stateless (externalizing sessions to Redis/JWT, blobs to S3/GCS, and durable records to a pooled DB), deploy behind a Layer-7 Load Balancer across multiple AZs, apply AKF X/Y/Z decomposition as needed, and guard downstream stores with connection poolers and graceful shutdown drains.',
      consequences: {
        benefits: [
          'Near-linear horizontal throughput scaling and pay-as-you-go elasticity.',
          'Zero-downtime rolling deployments and instant self-healing on node failure.',
          'Eliminates sticky-session hot-spotting and simplifies load balancing.'
        ],
        liabilities: [
          'Adds network hops (0.5–2 ms) to fetch externalized session/state from Redis or DB.',
          'Requires distributed tracing, centralized logging, and connection-pool management.',
          'Not suitable for ultra-low-latency stateful workloads (e.g., 60 Hz game physics) without hybrid soft-state patterns.'
        ]
      },
      antiPatterns: [
        {
          name: 'Local-Disk State in an Autoscaling Group',
          desc: 'Writing user uploads or temp reports to local container disk; files vanish on container restart and return 404 on peer pods.'
        },
        {
          name: 'Unpooled Elastic Fleet Hitting Postgres',
          desc: 'Autoscaling 500 stateless Lambdas or pods directly against Postgres without PgBouncer/RDS Proxy, exhausting `max_connections`.'
        },
        {
          name: 'Premature Z-Axis Sharding',
          desc: 'Sharding a 200 GB database across 16 shards before trying proper indexing, vertical scale-up, and read replicas.'
        }
      ],
      realWorldExamples: [
        'Stack Overflow: Famous example of pragmatic vertical scaling — ran massive traffic for years on a small fleet of beefy, heavily tuned SQL Server & IIS machines.',
        'Netflix & Uber API Tiers: Thousands of stateless microservices autoscaling horizontally across AWS AZs with externalized EVCache/Redis state.',
        'Snowflake & AWS Aurora: Disaggregated stateless compute nodes scaling independently over shared distributed storage.'
      ]
    },

    simulatorPatterns: [
      {
        id: 'vertical-scale',
        name: 'Vertical Scaling (Scale Up)',
        bestFor: 'Early-stage apps, monolithic SQL DBs, low-latency in-memory graphs',
        nodes: {
          app: '4 vCPU → 64 vCPU box',
          cache: 'Local RAM (zero network hop)',
          db: 'Bigger NVMe + RAM'
        },
        steps: [
          'Traffic grows 8x; team upgrades instance from 8 vCPU / 32 GB to 64 vCPU / 256 GB.',
          'Zero code changes, zero distributed locks, sub-microsecond local memory access.',
          'Eventually hits hardware ceiling ($/core skyrockets) and remains a single SPOF.'
        ],
        tradeoff: 'Fastest engineering velocity and simplest consistency. Hard ceiling on max hardware size and downtime risk during upgrades/crashes.'
      },
      {
        id: 'stateless-x-axis',
        name: 'Stateless Horizontal (AKF X-Axis)',
        bestFor: 'Web APIs, microservices, elastic bursty traffic',
        nodes: {
          app: 'N identical clones behind LB',
          cache: 'External Redis (sessions)',
          db: 'Pooled DB + S3 blobs'
        },
        steps: [
          'User sends Request 1 → LB routes to Pod A → Pod A stores session in Redis.',
          'User sends Request 2 → LB routes to Pod B → Pod B reads session from Redis seamlessly.',
          'Traffic spikes 4x → Autoscaler adds 12 identical pods in 90 seconds.',
          'Pod A crashes → LB ejects Pod A; zero user sessions are lost.'
        ],
        tradeoff: 'Elastic, fault-tolerant, and zero-downtime deploys. Adds tiny network hop for external state and requires DB connection pooling.'
      },
      {
        id: 'y-axis-split',
        name: 'Functional Split (AKF Y-Axis)',
        bestFor: 'Growing orgs with asymmetric resource profiles (e.g., Search vs. Billing)',
        nodes: {
          app: 'API Gateway routes by path',
          cache: 'Search (50 pods) | Billing (2 pods)',
          db: 'Domain-owned stores'
        },
        steps: [
          'Monolith splits into independent Services: Search (CPU-heavy) and Billing (compliance-heavy).',
          'Search scales horizontally to 50 pods during a sale without scaling Billing.',
          'A memory leak in Search does not crash Billing.'
        ],
        tradeoff: 'Independent scaling and fault isolation per domain. Introduces RPC latency, distributed tracing, and deployment coordination.'
      },
      {
        id: 'z-axis-sharding',
        name: 'Data/Tenant Partitioning (AKF Z-Axis)',
        bestFor: 'Massive write throughput or datasets exceeding one DB node (>5–10 TB)',
        nodes: {
          app: 'Router hashes tenant_id',
          cache: 'Shard 1 (A–M) | Shard 2 (N–Z)',
          db: 'Independent DB per shard'
        },
        steps: [
          'Incoming write for `user_id = 8842` hashes to Shard 2.',
          'Shard 2 handles all reads/writes for its subset of users independently.',
          'Write throughput scales linearly as new shards are added.'
        ],
        tradeoff: 'Unlocks virtually unlimited write/storage scale. High operational complexity: cross-shard joins, resharding, and hot-shard skew.'
      }
    ],

    tradeoffMatrix: [
      {
        strategy: 'Vertical Scaling (Scale Up)',
        readLatency: 'Lowest (no network hops)',
        writeLatency: 'Lowest',
        consistency: 'Strong (single node ACID)',
        durability: 'Single-node SPOF unless replicated',
        bestUseCase: 'Early-stage startups, primary SQL DBs up to several TB'
      },
      {
        strategy: 'Horizontal Stateless (X-Axis)',
        readLatency: 'Low (+1 ms LB & Redis hop)',
        writeLatency: 'Low (limited by shared DB)',
        consistency: 'Depends on shared store',
        durability: 'High (no local state to lose)',
        bestUseCase: 'All production web/API tiers needing HA and elasticity'
      },
      {
        strategy: 'Functional Split (Y-Axis)',
        readLatency: 'Medium (inter-service RPCs)',
        writeLatency: 'Medium',
        consistency: 'Eventual across services',
        durability: 'High (isolated failure domains)',
        bestUseCase: 'Large teams & workloads with very different scaling needs'
      },
      {
        strategy: 'Sharding / Partitioning (Z-Axis)',
        readLatency: 'Low (single shard) / High (scatter-gather)',
        writeLatency: 'Scales linearly across shards',
        consistency: 'Strong per shard; eventual cross-shard',
        durability: 'High (replicated per shard)',
        bestUseCase: 'Hyper-scale write/storage tiers (>10k writes/sec or >5 TB)'
      }
    ],

    capacityMath: {
      scenario: 'Sizing a Stateless API Fleet + Connection Pool for 20,000 Peak RPS',
      steps: [
        '1. Single-Node Benchmark: One 4-vCPU / 8 GB stateless container sustains 800 RPS at 65% CPU (safe queueing headroom).',
        '2. Baseline Fleet Size: 20,000 RPS / 800 RPS per pod = 25 pods needed at peak.',
        '3. Multi-AZ Static Stability: Spread across 3 AZs with N+1 AZ resilience → need 25 pods surviving across 2 AZs → 13 pods/AZ × 3 AZs = 39 pods total.',
        '4. Connection Pool Guard: If each pod opened 20 Postgres connections, 39 × 20 = 780 connections (and 2,000+ during deploy surges). Route all pods through PgBouncer in transaction-pooling mode, capping actual Postgres connections at 100.',
        '5. External Session RAM: 2M concurrent logged-in users × 500 B session JSON ≈ 1 GB in Redis — trivial for a single 4 GB replicated Redis pair.'
      ]
    },

    interviewPlaybook: {
      scripts: [
        {
          level: 'Junior Bar',
          prompt: 'Our web app is running out of CPU on one server. Should we scale vertically or horizontally?',
          answer:
            '"For immediate relief with zero code changes, we can scale vertically one step up, but for high availability and long-term growth we should scale horizontally (AKF X-axis). To do that cleanly, I will make the app servers stateless by moving sessions to Redis and file uploads to S3, then run multiple instances across AZs behind a load balancer."'
        },
        {
          level: 'Senior Bar',
          prompt: 'We made our API stateless and enabled autoscaling, but during a flash sale Postgres crashed anyway. Why?',
          answer:
            '"Scaling stateless compute shifts the bottleneck straight to the stateful tier. When the fleet scaled from 20 to 200 pods, two things likely happened: connection pool exhaustion (200 pods × 20 conns = 4,000 Postgres connections) and read/write saturation. I would add PgBouncer transaction pooling, offload reads to Redis + read replicas, and add rate limiting/load shedding at the gateway."'
        },
        {
          level: 'Staff Bar',
          prompt: 'When would you deliberately choose vertical scaling or stateful compute over stateless horizontal scaling?',
          answer:
            '"I choose vertical scaling first for primary relational databases and tightly coupled compute until we approach hardware/cost cliffs — avoiding distributed-systems tax prematurely. And for ultra-low-latency workloads like multiplayer game engines, WebSocket hubs, or stream processors, I use sharded stateful compute with consistent hashing and durable WAL checkpointing so we keep sub-millisecond local state while still scaling horizontally."'
        }
      ],
      traps: [
        {
          question: 'Trap 1: "Can we just turn on Sticky Sessions on the load balancer instead of moving sessions to Redis?"',
          answer:
            'Sticky sessions break true statelessness: if a server crashes or scales down, pinned users lose their sessions; rolling deploys disrupt traffic; and power users create hot spots on individual servers. Use sticky sessions only as a temporary migration bridge or for stateful protocols like WebSockets.'
        },
        {
          question: 'Trap 2: "If 1 server handles 1,000 RPS, will 100 servers handle 100,000 RPS?"',
          answer:
            'Not automatically (Amdahl’s Law & Universal Scalability Law). Any shared serial bottleneck — a single primary DB, a global lock, or a hot cache key — will cap throughput long before 100,000 RPS.'
        },
        {
          question: 'Trap 3: "Does stateless mean the system has no state at all?"',
          answer:
            'No! Every useful application has state. "Stateless" means the COMPUTE tier holds no durable user state between requests — state is pushed down to dedicated, specialized stateful tiers (Redis, Postgres, S3) so compute nodes remain freely interchangeable.'
        }
      ]
    },

    githubRepos: [
      {
        name: 'donnemartin/system-design-primer',
        url: 'https://github.com/donnemartin/system-design-primer#scalability',
        tag: 'Core Reference',
        description: 'Foundational walkthrough of scaling from 1 user to millions — vertical vs. horizontal, clones, and statelessness.'
      },
      {
        name: 'kubernetes/autoscaler',
        url: 'https://github.com/kubernetes/autoscaler',
        tag: 'Elasticity Engine',
        description: 'Kubernetes Horizontal Pod Autoscaler (HPA), Vertical Pod Autoscaler (VPA), and Cluster Autoscaler implementations.'
      },
      {
        name: 'pgbouncer/pgbouncer',
        url: 'https://github.com/pgbouncer/pgbouncer',
        tag: 'DB Connection Pooling',
        description: 'Lightweight connection pooler for PostgreSQL — essential when scaling stateless fleets horizontally against relational DBs.'
      },
      {
        name: 'kedacore/keda',
        url: 'https://github.com/kedacore/keda',
        tag: 'Event-Driven Scaling',
        description: 'Kubernetes Event-driven Autoscaling — scale stateless workers on leading indicators like Kafka lag or SQS queue depth instead of lagging CPU.'
      }
    ],

    drills: [
      {
        id: 'scale-drill-1',
        difficulty: 'Junior',
        title: 'Drill 1: Refactor a Stateful Monolith for Horizontal Scaling',
        prompt:
          'You inherit a single-server Express app that: (1) stores login sessions in `express-session` MemoryStore, (2) saves user PDF exports to `./exports/`, and (3) runs `setInterval(sendDailyDigest, 86400000)` on startup. List the exact bugs if you put 5 copies behind a Load Balancer, and fix each.',
        hints: [
          'Trace what happens when Request 1 hits Server A and Request 2 hits Server B.',
          'What happens at midnight when all 5 servers fire `setInterval`?'
        ],
        solution:
          '1. Sessions: Users randomly log out when routed to another server → Fix: Switch `express-session` to Redis store (`connect-redis`) or signed JWTs.\n2. PDFs: User downloads fail with 404 on 4 out of 5 servers → Fix: Upload PDFs to S3/GCS and return pre-signed URLs.\n3. Cron: Users receive 5 duplicate daily digest emails → Fix: Extract to a dedicated singleton cron/Kubernetes CronJob or distributed lock/queue (BullMQ/Temporal).'
      },
      {
        id: 'scale-drill-2',
        difficulty: 'Senior',
        title: 'Drill 2: Diagnose Retrograde Scaling (Amdahl’s Law)',
        prompt:
          'You scale your stateless order service from 10 pods to 50 pods to handle a sale, but total throughput actually DROPS from 4,000 RPS to 2,200 RPS and p99 jumps from 30 ms to 3 seconds. What happened?',
        hints: [
          'Think about shared bottlenecks: DB connection pools, row-level locks, or thread thrashing.',
          'Universal Scalability Law: contention + coherency cost.'
        ],
        solution:
          'Classic retrograde scaling! Adding 5x pods increased concurrency against a shared serial bottleneck — typically (a) Postgres connection storm causing heavy OS context-switching, or (b) hot row-level lock contention (e.g., updating a single global counter or inventory row). Fix: Add PgBouncer pooling, cap per-pod concurrency, eliminate hot-row locks (shard counters or use atomic Redis), and load-shed excess traffic.'
      },
      {
        id: 'scale-drill-3',
        difficulty: 'Senior → Staff',
        title: 'Drill 3: Design Zero-Downtime Scale-In & Predictive Scaling',
        prompt:
          'Every day at 12:00 PM sharp, a food-delivery app’s traffic jumps 8x within 60 seconds, causing 3 minutes of 503 errors while CPU autoscaling boots new pods. At 2:00 PM, scaling down causes sporadic 502 errors. Fix both.',
        hints: [
          'Reactive CPU scaling is always too slow for predictable step-function spikes.',
          'Why do 502s happen when Kubernetes terminates a pod?'
        ],
        solution:
          '1. Noon Spike: Add scheduled/predictive scaling at 11:50 AM to pre-warm capacity before the cliff, and switch reactive scaling metrics from lagging CPU to leading RPS-per-pod or queue depth.\n2. Scale-Down 502s: Implement graceful shutdown — on `SIGTERM`, fail the readiness probe immediately, wait 5–10s (`preStop` sleep) so the LB stops routing new connections, drain all in-flight HTTP requests, and only then exit.'
      }
    ],

    ankiDeck: [
      {
        id: 'scale-anki-1',
        level: 'Intern',
        tag: 'Must Remember · Fundamentals',
        front: 'What are the core tradeoffs of Vertical Scaling vs. Horizontal Scaling?',
        back: '• Vertical (Scale Up): Simple, no code changes, lowest latency — but hits hard hardware/cost limits and remains a SPOF.\n• Horizontal (Scale Out): Virtually unlimited scale, fault-tolerant, elastic — but requires statelessness, load balancing, and distributed coordination.'
      },
      {
        id: 'scale-anki-2',
        level: 'Intern',
        tag: 'Must Remember · Statelessness',
        front: 'What 3 things must be externalized to make an application server truly stateless?',
        back: '1. User sessions (move to Redis or signed JWTs).\n2. Local file/media uploads (move to S3/GCS Object Storage).\n3. In-process scheduled cron jobs & local mutable caches (move to dedicated workers/queues).'
      },
      {
        id: 'scale-anki-3',
        level: 'Junior',
        tag: 'Must Remember · AKF Cube',
        front: 'Name the 3 axes of the AKF Scale Cube.',
        back: '• X-Axis: Horizontal cloning of stateless servers behind a load balancer.\n• Y-Axis: Functional decomposition by domain (microservices).\n• Z-Axis: Data/tenant partitioning (sharding).'
      },
      {
        id: 'scale-anki-4',
        level: 'Senior',
        tag: 'Must Remember · Bottlenecks',
        front: 'Why can autoscaling stateless app pods crash a relational database?',
        back: 'Connection pool explosion! 200 pods × 20 connections = 4,000 DB connections, exhausting `max_connections` and thrashing DB RAM/CPU. Fix with a connection pooler (PgBouncer / RDS Proxy) in transaction-pooling mode.'
      },
      {
        id: 'scale-anki-5',
        level: 'Staff',
        tag: 'Must Remember · Scalability Laws',
        front: 'How does Gunther’s Universal Scalability Law extend Amdahl’s Law?',
        back: 'Amdahl’s Law says serial bottlenecks cap max speedup (1 / α). The Universal Scalability Law adds cross-node coherency/coordination overhead (β), showing that beyond a point, adding more nodes causes RETROGRADE scaling (throughput actually drops).'
      }
    ],

    quiz: [
      {
        id: 'scale-q1',
        level: 'Intern',
        question: 'Which of the following prevents an API service from being horizontally scaled cleanly behind a round-robin load balancer?',
        options: [
          'Storing user sessions in a shared Redis cluster',
          'Saving uploaded user profile pictures to the local server filesystem',
          'Reading configuration from environment variables',
          'Using an external PostgreSQL database'
        ],
        correctIndex: 1,
        explanation: 'Local disk files are trapped on one server; subsequent requests routed to other clones will fail with 404. Store media in shared object storage (S3/GCS).'
      },
      {
        id: 'scale-q2',
        level: 'Junior',
        question: 'In the AKF Scale Cube, splitting a monolithic e-commerce app into separate Users, Catalog, and Checkout services is scaling along which axis?',
        options: ['X-Axis', 'Y-Axis', 'Z-Axis', 'Vertical Axis'],
        correctIndex: 1,
        explanation: 'Y-Axis scaling is functional decomposition (splitting by service/domain), while X-Axis is cloning and Z-Axis is data/tenant sharding.'
      },
      {
        id: 'scale-q3',
        level: 'Senior',
        question: 'According to Amdahl’s Law, if 10% of every request must run serially (e.g., acquiring a global database lock), what is the theoretical maximum speedup no matter how many servers you add?',
        options: ['2x', '10x', '90x', 'Unlimited'],
        correctIndex: 1,
        explanation: 'Max speedup = 1 / serial_fraction = 1 / 0.10 = 10x. You must eliminate or partition the serial bottleneck before adding more compute.'
      },
      {
        id: 'scale-q4',
        level: 'Staff',
        question: 'Why do modern cloud databases like AWS Aurora and Snowflake decouple compute nodes from shared log-structured storage?',
        options: [
          'To eliminate the need for SQL queries',
          'To let stateless query/compute nodes scale up or add replicas in seconds without copying terabytes of disk data',
          'To replace RAM with spinning HDDs',
          'To force all workloads to use sticky sessions'
        ],
        correctIndex: 1,
        explanation: 'Disaggregating compute from shared distributed storage gives databases near-stateless compute elasticity without slow multi-hour data rebalancing.'
      }
    ],

    ste100: {
      definedTerms: [
        { term: 'Vertical Scaling (Scale Up)', definition: 'Adding more CPU, RAM, or faster storage to one existing server.' },
        { term: 'Horizontal Scaling (Scale Out)', definition: 'Adding more separate servers to share the workload.' },
        { term: 'Stateless Server', definition: 'A server that stores no user session or file data on its local disk or RAM between requests.' },
        { term: 'Stateful Server', definition: 'A server that keeps client state in local memory or on local disk.' },
        { term: 'Sticky Session', definition: 'A load balancer rule that always sends one user to the same backend server.' },
        { term: 'Connection Pooler', definition: 'A proxy (such as PgBouncer) that multiplexes many application connections onto fewer database connections.' },
        { term: 'AKF Scale Cube', definition: 'A model that separates scaling into X-axis cloning, Y-axis service splitting, and Z-axis data sharding.' },
        { term: 'Amdahl’s Law', definition: 'A formula showing that the serial portion of a task limits maximum parallel speedup.' }
      ],
      pass1: {
        title: 'Vertical Scaling, Horizontal Scaling, and Statelessness',
        summary: 'Scale up by buying a bigger machine. Scale out by adding more machines. Keep application servers stateless so any server can handle any request.',
        sections: [
          {
            heading: 'Vertical vs Horizontal Scaling',
            rules: [
              'Vertical scaling upgrades one machine with more CPU or RAM. It requires no code changes, but it hits a hard hardware limit and remains a single point of failure.',
              'Horizontal scaling runs many identical machines behind a load balancer. It removes single points of failure and scales far beyond one machine.'
            ]
          },
          {
            heading: 'How to Make a Server Stateless',
            steps: [
              'Move user login sessions out of local server RAM into a shared Redis cache or signed JWT.',
              'Move uploaded images and files off local server disk into shared object storage (such as S3).',
              'Move local scheduled jobs into a dedicated background worker queue.',
              'Verify that any server can crash or restart without losing user data.'
            ]
          },
          {
            heading: 'Why Sticky Sessions Hurt Scaling',
            text: 'Sticky sessions pin a user to one server. If that server crashes, the user loses their session. Sticky sessions also create uneven load across servers.'
          }
        ]
      },
      pass2: {
        title: 'AKF Scale Cube, Autoscaling Signals, and Bottlenecks',
        summary: 'Horizontal scaling moves bottlenecks downstream to the database. Scale along the right axis and protect shared databases from connection floods.',
        sections: [
          {
            heading: 'The Three Axes of the AKF Scale Cube',
            rules: [
              'X-Axis (Cloning): Run identical stateless copies behind a load balancer. Use this first because it is the simplest.',
              'Y-Axis (Functional Split): Split a monolith into separate services by domain (such as Users, Catalog, Checkout) so teams scale independently.',
              'Z-Axis (Data Partitioning): Split data by user ID or tenant across shards when one database can no longer hold all writes or storage.'
            ]
          },
          {
            heading: 'Protect Databases During Autoscaling',
            steps: [
              'Scale stateless compute pods on leading indicators such as CPU (60%–70%), queue depth, or request latency.',
              'Calculate maximum database connections: pod count multiplied by pool size per pod.',
              'Place a connection pooler (such as PgBouncer or RDS Proxy) in front of PostgreSQL.',
              'Set a hard maximum pod limit so sudden traffic spikes cannot exhaust database connections.'
            ]
          },
          {
            heading: 'Amdahl’s Law Constraint',
            text: 'Adding more servers speeds up only the parallel part of a request. If 10% of every request waits on a single global lock, maximum speedup stops at 10x regardless of server count.'
          }
        ]
      },
      pass3: {
        title: 'Interview Scaling Playbook',
        summary: 'Start simple, prove when one node is not enough, and separate stateless compute scaling from stateful storage scaling.',
        sections: [
          {
            heading: 'Whiteboard Scaling Sequence',
            steps: [
              'Start with stateless application servers behind a load balancer (X-axis cloning).',
              'Store sessions in Redis and media files in S3 so compute pods remain disposable.',
              'Explain what breaks first as traffic grows 10x: usually database read IOPS, write IOPS, or connection limits.',
              'Add caching and read replicas for read-heavy growth. Add sharding (Z-axis) only when write throughput or storage exceeds one primary.',
              'Use vertical scaling intentionally for the primary database first before paying the complexity cost of sharding.'
            ]
          },
          {
            heading: 'Clear Tradeoff Statements',
            rules: [
              'Vertical vs Horizontal: "Vertical scaling buys time quickly with zero code changes, while horizontal scaling provides high availability and elastic growth."',
              'Stateless vs Local Cache: "Keep compute stateless for sessions and files, but allow tiny short-TTL read caches for hot keys."'
            ]
          }
        ]
      },
      pass4: {
        title: 'Universal Scalability Law and Disaggregated Storage',
        summary: 'At large scale, cross-node coordination can make throughput drop as you add servers. Decouple compute from storage for fast elasticity.',
        sections: [
          {
            heading: 'Retrograde Scaling (Universal Scalability Law)',
            rules: [
              'Cross-node locks, cache invalidation chatter, and distributed transactions add coordination overhead.',
              'Beyond a threshold, adding more servers reduces total throughput instead of increasing it.',
              'Eliminate shared mutable state by partitioning data cleanly into independent shards or cells.'
            ]
          },
          {
            heading: 'Compute-Storage Disaggregation',
            rules: [
              'Modern cloud databases (such as AWS Aurora and Snowflake) separate stateless query compute from shared distributed storage.',
              'Disaggregation lets you add read or query compute nodes in seconds without copying terabytes of disk data.',
              'Use vertical scaling on single-node stateful engines until sharding ROI clearly exceeds operational cost.'
            ]
          }
        ]
      }
    }
  },

  'back-of-envelope': {
    id: 'back-of-envelope',
    category: '1. Core Foundations',
    title: 'Back-of-the-Envelope Capacity Estimation',
    subtitle:
      'Turn vague product requirements ("100M DAU") into concrete QPS, storage, RAM, and bandwidth numbers in 3 minutes — and use them to justify every architectural decision.',
    readingTime: '20 min',
    sources: [
      'Alex Xu — System Design Interview Vol. 1 Ch. 2 (Back-of-the-Envelope Estimation)',
      'Jeff Dean — Numbers Everyone Should Know',
      'System Design Primer — Powers of Two & Latency Numbers'
    ],
    goals: [
      {
        label: 'Understand',
        text: 'Internalize the core cheat-sheet constants (seconds/day, powers of 2/10, single-node QPS & storage limits).'
      },
      {
        label: 'Talk Tradeoffs',
        text: 'Know when numbers prove a single server is enough vs. when they force sharding, CDNs, or caching.'
      },
      {
        label: 'Pass Interviews',
        text: 'Execute clean, rounded 3-minute whiteboard math for QPS, peak traffic, storage (5-year), cache RAM, and bandwidth.'
      },
      {
        label: 'Apply in Production',
        text: 'Validate cloud cost budgets, spot network NIC bottlenecks early, and size clusters with realistic headroom.'
      }
    ],

    levels: {
      layman: {
        headline: 'Estimating How Much Food to Buy for a 500-Person Party',
        analogy:
          'You do not need to know whether guests will eat 1,247 or 1,263 slices of pizza. You round cleanly: "500 guests × 3 slices each = 1,500 slices ÷ 8 slices/box ≈ 200 boxes." That rough 30-second math tells you immediately whether it fits in one car trunk or requires a catering van.',
        sections: [
          {
            title: 'Why Engineers Do Rough Math Before Drawing Boxes',
            body: 'Before spending 6 months building a complex 50-server distributed database, 2 minutes of multiplication might reveal your entire 5-year dataset is only 80 GB — which fits comfortably on a single laptop SSD! Conversely, math might reveal your video site needs 100 Gbps of bandwidth, proving immediately that you need a CDN.'
          },
          {
            title: 'The 4 Questions Every Estimate Answers',
            bullets: [
              'Traffic (QPS): How many requests hit us per second on average, and at peak rush hour?',
              'Storage: How many gigabytes or terabytes of data will we accumulate over 5 years?',
              'Memory (Cache): How much RAM do we need to keep the hottest 20% of data fast?',
              'Bandwidth: How many megabytes or gigabits per second flow through our network cables?'
            ]
          }
        ],
        callout: {
          type: 'tip',
          title: 'One-Sentence Mental Model',
          text: 'Back-of-the-envelope math is not about 4 decimal places — it is about finding the right order of magnitude (KB vs. GB vs. PB) so you pick the right architecture.'
        }
      },

      intern: {
        headline: 'The Essential Constants & Powers of 10 Cheat Sheet',
        analogy:
          'Just like chefs memorize "3 teaspoons = 1 tablespoon," system designers memorize 6 magic numbers so they never get stuck doing long division on a whiteboard.',
        sections: [
          {
            title: 'The 6 Magic Numbers to Memorize Forever',
            bullets: [
              '1 Day = 86,400 seconds ≈ 100,000 (10^5) seconds! (This single rounding trick makes every QPS division instant.)',
              '1 Month ≈ 2.5 × 10^6 seconds; 1 Year ≈ 3 × 10^7 seconds (or ~365 days ≈ 400 days for easy 5-year math: 5 years ≈ 1,825 ≈ 2,000 days).',
              '1 KB = 10^3 B | 1 MB = 10^6 B | 1 GB = 10^9 B | 1 TB = 10^12 B | 1 PB = 10^15 B.',
              '1 Million (10^6) × 1 KB (10^3 B) = 1 GB (10^9 B)! Memorize this shortcut: 1M items of 1 KB = 1 GB.',
              'Peak QPS ≈ 2x–3x Average QPS (or up to 5x–10x for spiky events like breaking news or lunch-hour delivery).',
              '1 Byte = 8 bits: Convert MB/s to Gbps by multiplying by 8 (e.g., 125 MB/s = 1 Gbps).'
            ]
          },
          {
            title: 'Typical Data Size Benchmarks',
            bullets: [
              'UUID / Timestamp / Int64: 8–16 bytes.',
              'Tweet / Short Message / URL mapping row: ~100–500 bytes (round to 0.5–1 KB with metadata/indexes).',
              'Compressed Web Photo (JPEG/WebP): ~200–500 KB.',
              '1 Minute of 1080p Video: ~50–100 MB.'
            ]
          }
        ],
        code: `// Universal 4-Line Interview Math Template
// Given: DAU = 10M, each user makes 20 reads/day & 2 writes/day, avg payload = 1 KB

// 1. Average QPS (divide daily events by 10^5 sec/day)
Read_QPS  = (10M * 20) / 100,000 = 200M / 10^5 = 2,000 QPS
Write_QPS = (10M * 2)  / 100,000 =  20M / 10^5 =   200 QPS
Peak_Read = 2,000 * 3 = 6,000 QPS

// 2. Daily & 5-Year Storage (~2,000 days)
Daily_Storage = 20M writes * 1 KB = 20 GB/day
FiveYr_Storage = 20 GB/day * 2,000 days = 40 TB

// 3. Cache RAM (80/20 rule on 1 day of hot reads)
Cache_RAM = 20% * (10M users * 1 KB) = 2 GB (tiny! fits on 1 Redis node)

// 4. Bandwidth (QPS * Payload)
Egress = 6,000 QPS * 1 KB = 6 MB/s ≈ 48 Mbps (trivial!)`,
        callout: {
          type: 'ddia',
          title: 'Rounding Discipline',
          text: 'Always announce your rounding aloud: "86,400 seconds is roughly 10^5, which is ~15% conservative on storage and ~15% optimistic on QPS — close enough for order-of-magnitude sizing." Interviewers love clean, confident rounding.'
        }
      },

      junior: {
        headline: 'Single-Node Capacity Ceilings (When Do You Actually Need to Scale?)',
        analogy:
          'Estimating "we need 4,000 QPS and 2 TB storage" is useless unless you know how much ONE server can handle. Single-node ceilings turn raw numbers into architectural decisions.',
        sections: [
          {
            title: 'Rule-of-Thumb Single-Node Limits (Modern Cloud Hardware)',
            bullets: [
              'Stateless Web / API Server (4–8 vCPU): ~1,000–5,000 RPS for typical JSON/DB APIs; up to 50k+ RPS for lightweight Go/Rust proxies.',
              'Relational DB (Postgres / MySQL on NVMe): ~1,000–5,000 writes/sec, ~10,000–30,000 indexed reads/sec, comfortable up to ~2–5 TB per primary before operational pain (backups, schema migrations, vacuum) forces sharding.',
              'Distributed Cache (1 Redis shard): ~80,000–100,000 ops/sec (small payloads), ~32–128 GB usable RAM per node.',
              'Message Broker (1 Kafka broker): ~100,000–500,000 msgs/sec or ~500 MB/s–1 GB/s sequential disk/NIC throughput.',
              'Network Interface (NIC): Standard cloud VM = 1–10 Gbps (125 MB/s–1.25 GB/s); high-network nodes = 25–100 Gbps.'
            ]
          },
          {
            title: 'Mapping Numbers Directly to Architecture Choices',
            bullets: [
              'Storage < 2 TB and Writes < 1,000/s → Single Primary SQL DB + Read Replicas (DO NOT shard!).',
              'Read:Write >= 10:1 and hot working set < 100 GB → Add Redis Cache-Aside.',
              'Media egress > 10 Gbps (images/video) → Mandatory CDN + Object Storage (S3).',
              'Writes > 10,000/s or Storage > 10 TB → Partition/Shard DB or use wide-column/NoSQL (Cassandra/DynamoDB).'
            ]
          }
        ],
        callout: {
          type: 'warn',
          title: 'Classic Junior Trap: Doing Math and Never Using It',
          text: 'Never spend 5 minutes calculating QPS and TB, then ignore your own numbers and draw 12 microservices anyway! Explicitly tie every number to a box: "Because egress is 40 Gbps of images, we MUST put a CDN in front of S3."'
        }
      },

      senior: {
        headline: 'Replication Factor, Indexes, Peak Multipliers & Bottleneck Hunting',
        analogy:
          'Raw payload size is like the weight of groceries before you include the shopping bags, boxes, and spare backup pantry. In production, real disk and RAM usage is 2x–5x the raw math.',
        sections: [
          {
            title: 'Hidden Multipliers Senior Engineers Always Include',
            bullets: [
              'Replication Factor (3x): Storing 40 TB of raw data with 3-way replication (1 primary + 2 replicas, or 3 Cassandra replicas) requires 120 TB of raw disk.',
              'Index & Compression Overhead: B-Tree secondary indexes often add 30%–100% extra storage; conversely, text/JSON compresses 3x–5x with Zstd/Snappy.',
              'Headroom Factor (1.5x–2x): Never run disks at 100% (SSD write amplification & compaction stall above 70%–80% full) or CPUs above 70% (queueing cliff). Multiply raw needs by ~2x for safe provisioning.',
              'Network vs. CPU Bottleneck Check: A Redis node can do 100k ops/sec for 100-byte keys (10 MB/s), but for 50 KB values, 100k ops/sec = 5 GB/s = 40 Gbps — your NIC dies long before Redis CPU hits 20%!'
            ]
          },
          {
            title: 'Distinguishing Average vs. Burst / Celebrity Skew',
            body: 'Global average QPS hides two huge spikes: (1) Diurnal peak (2x–3x average during prime time), and (2) Event/Hot-Key skew (e.g., 1% of traffic hits a single viral post during a World Cup goal). Always size compute for diurnal peak and add hot-key defenses (L1 cache, CDN, sharded counters) for skew.'
          }
        ],
        callout: {
          type: 'ddia',
          title: 'Write Amplification & Compaction Headroom',
          text: 'LSM-tree databases (RocksDB, Cassandra) and Postgres MVCC need 30%–50% free disk space for background compaction and WAL segments. Sizing a 10 TB dataset onto a 10 TB disk is a guaranteed production outage.'
        }
      },

      staff: {
        headline: 'Unit Economics, Cloud Cost Math & Identifying the Binding Constraint',
        analogy:
          'At Staff level, you do not run a mechanical checklist of 5 formulas — you glance at the problem, spot the ONE binding constraint (is it write IOPS? egress cost? DRAM?), and prove the design’s financial viability in 60 seconds.',
        sections: [
          {
            title: 'Find the Binding Constraint First (Skip Irrelevant Math)',
            bullets: [
              'URL Shortener: Tiny storage (GBs), moderate reads → Binding constraint is read latency & unique ID generation, NOT disk.',
              'YouTube / TikTok: Massive video egress → Binding constraint is CDN bandwidth & transcoding compute cost, NOT metadata QPS.',
              'Chat App (WhatsApp): Massive concurrent TCP connections (50M online users) → Binding constraint is WebSocket memory/file descriptors (~10–50 KB/conn → ~1 TB RAM across fleet) & fan-out.',
              'Metrics / Telemetry Pipeline: 10M writes/sec → Binding constraint is write IOPS, compression, and hot-to-cold tiering.'
            ]
          },
          {
            title: 'Back-of-the-Envelope Cloud Economics (Rough Monthly Costs)',
            bullets: [
              'Object Storage (S3): ~$23 / TB / month (1 PB ≈ $23,000/month).',
              'Block SSD (EBS gp3): ~$80 / TB / month (3x–4x S3).',
              'RAM (Managed Redis / EC2 memory): ~$5–$10 / GB / month ($5,000–$10,000 / TB / month — ~200x S3!).',
              'Cloud Egress / CDN: ~$0.01–$0.08 / GB (1 PB egress/month ≈ $10,000–$80,000/month — often the #1 bill for media companies!).'
            ]
          },
          {
            title: 'Data Lifecycle & Tiering Driven by Math',
            body: 'If 5-year storage math shows 5 PB of logs, storing 5 PB on SSD ($400k/mo) is absurd. Tiering math immediately dictates: 7 days hot on SSD, 90 days warm on S3 Standard, and 5 years cold in S3 Glacier ($1–$4/TB/mo), slashing costs by >95%.'
          }
        ],
        callout: {
          type: 'tip',
          title: 'Staff Signal: Connect Math to Cost & Tiering',
          text: 'Saying "500 TB in DRAM would cost ~$3M/month, so we keep only the 1% hottest working set (5 TB) in Redis/NVMe and tier the rest to S3" instantly signals Staff-level judgment.'
        }
      }
    },

    designPattern: {
      patternName: 'Constraint-Driven Capacity & Bottleneck Sizing Pattern',
      category: 'Architecture Analysis, Sizing & FinOps Pattern',
      context:
        'Before designing or scaling a distributed system — whether in a 45-minute system design interview or a real RFC — engineers face ambiguous scale targets (DAU, retention years, SLA) and must choose the right storage, caching, and network topology.',
      problem:
        'How do you rapidly determine which resource (CPU, RAM, disk IOPS, storage volume, or network bandwidth) is the true binding constraint so you neither under-provision for production nor over-engineer with premature sharding?',
      forces: [
        'Speed vs. Precision: Spending 15 minutes on exact arithmetic wastes time; skipping math entirely leads to blind over- or under-engineering.',
        'Raw vs. Provisioned Scale: Ignoring replication (3x), indexes, and 70% utilization headroom causes real clusters to collapse at half their nominal limit.',
        'Average vs. Peak/Skew: Sizing for 24-hour average fails during prime-time peaks and viral hot-key spikes.',
        'Technical Scale vs. Unit Economics: An architecture that works in RAM may be financially unviable compared to hybrid SSD/S3 tiering.'
      ],
      solution:
        'Apply standardized order-of-magnitude constants (10^5 sec/day, 1M × 1 KB = 1 GB, 2,000 days = 5 years) to compute QPS, storage, cache RAM, and bandwidth; apply replication/headroom multipliers; compare against single-node hardware ceilings; and let the binding constraint dictate architecture and storage tiering.',
      consequences: {
        benefits: [
          'Prevents premature distributed complexity when a single vertical node suffices.',
          'Exposes hidden NIC, egress-cost, or connection-pool bottlenecks before writing code.',
          'Creates objective, defensible justifications for every component in an RFC or interview.'
        ],
        liabilities: [
          'Estimates are only as good as initial assumptions (payload size, DAU activity) — must be validated with real load tests.',
          'Over-focusing on mechanical math in interviews without tying numbers back to design wastes valuable minutes.'
        ]
      },
      antiPatterns: [
        {
          name: 'Orphaned Whiteboard Math',
          desc: 'Computing QPS and TB at minute 5 and never referencing a single number again while drawing the architecture.'
        },
        {
          name: 'Forgetting Bits vs. Bytes (8x Error)',
          desc: 'Confusing 500 MB/s with 500 Mbps — an 8x error that misses a 1 Gbps NIC saturation.'
        },
        {
          name: 'Ignoring Replication & Headroom',
          desc: 'Provisioning a 10 TB disk for 10 TB of raw data, forgetting 3x replication, indexes, and 30% compaction headroom.'
        }
      ],
      realWorldExamples: [
        'Google ("Numbers Everyone Should Know"): Jeff Dean’s latency and throughput constants used daily in Google design docs.',
        'WhatsApp Engineering: Famously sized and tuned FreeBSD/Erlang nodes to hold 2M+ concurrent TCP connections per server by calculating per-socket RAM overhead.',
        'Instagram Photo Storage: Used back-of-the-envelope storage and CDN egress math to justify S3 + multi-CDN + tiered thumbnail sizing.'
      ]
    },

    simulatorPatterns: [
      {
        id: 'qps-sizing',
        name: 'Traffic & QPS Sizing Flow',
        bestFor: 'Compute fleet & database read/write tier sizing',
        nodes: {
          app: 'DAU × Actions / 10^5 = Avg QPS',
          cache: 'Peak = 3x Avg QPS',
          db: 'Compare vs single-node ceiling'
        },
        steps: [
          'Start with DAU (e.g., 50M) × actions/day (e.g., 10 reads, 1 write).',
          'Divide daily events by 10^5 sec/day → 5,000 Read QPS, 500 Write QPS.',
          'Multiply by 3x for diurnal peak → 15,000 Peak Read QPS, 1,500 Peak Write QPS.',
          'Conclusion: 1 Postgres primary handles 1,500 writes/s; add Redis + read replicas for 15k reads/s.'
        ],
        tradeoff: 'Fastest way to size compute and decide whether DB sharding is needed. Must still check for viral hot-key skew beyond 3x diurnal peak.'
      },
      {
        id: 'storage-sizing',
        name: '5-Year Storage & Replication Flow',
        bestFor: 'Database capacity, sharding thresholds & S3 cost estimation',
        nodes: {
          app: 'Daily Writes × Row Size',
          cache: '× 2,000 days (5 yrs)',
          db: '× 3 (replication) × 1.5 (headroom)'
        },
        steps: [
          'Calculate daily raw ingest: 50M writes/day × 1 KB = 50 GB/day.',
          'Project 5 years (~2,000 days): 50 GB × 2,000 = 100 TB raw.',
          'Apply 3x replication + index/compaction headroom → ~350–400 TB provisioned.',
          'Conclusion: Exceeds single-node SQL comfort zone (~5 TB) → requires sharding or tiered cold storage.'
        ],
        tradeoff: 'Prevents surprise disk exhaustion and justifies sharding or TTL/archival policies early.'
      },
      {
        id: 'bandwidth-sizing',
        name: 'Ingress / Egress Bandwidth Flow',
        bestFor: 'Media apps (images, video, audio) & NIC/CDN sizing',
        nodes: {
          app: 'Peak QPS × Payload Bytes',
          cache: '× 8 to convert MB/s → Mbps',
          db: 'Check 10 Gbps NIC & CDN cost'
        },
        steps: [
          'Photo app serves 10,000 Peak Read QPS × 300 KB avg compressed image.',
          'Egress = 3,000 MB/s = 3 GB/s.',
          'Convert to bits: 3 GB/s × 8 = 24 Gbps sustained peak egress!',
          'Conclusion: Origin servers cannot cheaply absorb 24 Gbps → mandatory CDN edge caching (>95% offload).'
        ],
        tradeoff: 'Immediately surfaces network and egress-bill bottlenecks that QPS alone hides.'
      },
      {
        id: 'cache-memory-sizing',
        name: '80/20 Working-Set RAM Flow',
        bestFor: 'Sizing Redis / Memcached clusters & DRAM cost checks',
        nodes: {
          app: 'Daily Read Dataset × 20%',
          cache: '+ Key overhead & 2x headroom',
          db: 'Divide by 32–64 GB per shard'
        },
        steps: [
          'Identify daily active read set (e.g., 100M objects × 2 KB = 200 GB).',
          'Apply Zipfian 80/20 rule: 20% hot keys = 40 GB raw working set.',
          'Multiply by 2x for Redis pointers, fragmentation, and growth = 80 GB usable.',
          'Provision 3 primary shards × 32 GB (+ 3 replicas for HA).'
        ],
        tradeoff: 'Avoids over-buying expensive DRAM while ensuring high cache hit ratios (90%–99%).'
      }
    ],

    tradeoffMatrix: [
      {
        strategy: 'Single-Node SQL (Vertical)',
        readLatency: '1–5 ms (indexed)',
        writeLatency: '2–10 ms',
        consistency: 'Strong ACID',
        durability: 'High (with standby)',
        bestUseCase: 'Writes < 3k/s, Storage < 5 TB (avoid premature sharding)'
      },
      {
        strategy: 'SQL + Redis Cache + Replicas',
        readLatency: '< 1 ms (cache hit)',
        writeLatency: '2–10 ms',
        consistency: 'Eventual on reads; strong on primary',
        durability: 'High',
        bestUseCase: 'Read-heavy (>10:1), Peak Reads 10k–500k QPS, Writes < 3k/s'
      },
      {
        strategy: 'Sharded DB / Wide-Column NoSQL',
        readLatency: '2–10 ms (by partition key)',
        writeLatency: '2–10 ms (scales linearly)',
        consistency: 'Tunable / Per-shard strong',
        durability: 'Very High (3x replicated)',
        bestUseCase: 'Peak Writes > 10k/s or Storage > 10 TB'
      },
      {
        strategy: 'Object Storage (S3) + CDN',
        readLatency: '10–30 ms (edge hit)',
        writeLatency: '50–200 ms (upload)',
        consistency: 'Strong (S3) / TTL-bounded (CDN)',
        durability: '11 nines (99.999999999%)',
        bestUseCase: 'Media/blobs > 10 KB, Egress > 5 Gbps, PB-scale archives'
      }
    ],

    capacityMath: {
      scenario: 'Full 3-Minute Interview Estimate: URL Shortener (TinyURL) with 100M New URLs/Month',
      steps: [
        '1. Write QPS: 100M writes / (2.5 × 10^6 sec/month) ≈ 40 Write QPS (Peak ~120 Write QPS) — trivial for a single SQL primary!',
        '2. Read QPS (100:1 read:write ratio): 40 × 100 = 4,000 Avg Read QPS → ~12,000 Peak Read QPS.',
        '3. 5-Year Storage: 100M/mo × 60 months = 6 Billion URLs × 500 B/row = 3 TB raw (~9 TB with 3x replication) — fits comfortably on a modest DB or 2–4 shards.',
        '4. Cache RAM (80/20 on 1 day of reads): 4,000 QPS × 10^5 sec = 400M daily reads; 20% hot = 80M URLs × 500 B = 40 GB raw → 2 × 64 GB Redis nodes.',
        '5. Architectural Takeaway: Because Write QPS is only 40–120/s and 5-year storage is 3 TB, we do NOT need complex write sharding — focus design on fast Redis caching, unique 7-char Base62 ID generation, and 301 vs. 302 redirects.'
      ]
    },

    interviewPlaybook: {
      scripts: [
        {
          level: 'Junior Bar',
          prompt: 'Estimate the QPS and 5-year storage for a chat app with 10M DAU sending 40 messages/day.',
          answer:
            '"10M users × 40 messages = 400M messages/day. Dividing by 10^5 seconds/day gives 4,000 avg write QPS, or ~12,000 peak QPS. At ~100 bytes per message (plus ~100 B metadata = 200 B), daily storage is 400M × 200 B = 80 GB/day. Over 5 years (~2,000 days), that is 160 TB raw — so we will definitely need a horizontally partitioned store like Cassandra or sharded Postgres."'
        },
        {
          level: 'Senior Bar',
          prompt: 'Our photo-sharing app serves 5,000 image views/sec at 400 KB each. Can our 2 application servers handle this?',
          answer:
            '"Let’s check bandwidth: 5,000 QPS × 400 KB = 2,000 MB/s = 2 GB/s. Multiplying by 8 gives 16 Gbps of egress! Two standard 1 Gbps or 10 Gbps app servers would immediately saturate their NICs and rack up huge cloud egress bills. We must serve images directly from S3 + a CDN so our app servers only handle lightweight metadata."'
        },
        {
          level: 'Staff Bar',
          prompt: 'We have 45 minutes to design an Instagram-scale feed. How much time should we spend on capacity math?',
          answer:
            '"About 2 to 3 minutes focused strictly on the binding constraints. I’ll quickly compute peak read/write QPS (to decide fan-out-on-write vs. fan-out-on-read), hot timeline RAM (to check Redis feasibility and DRAM cost), and media egress Gbps (to size CDN/S3) — then immediately use those numbers to drive the architecture rather than doing irrelevant arithmetic."'
        }
      ],
      traps: [
        {
          question: 'Trap 1: "How many seconds are in a day? Let me divide by 86,400..."',
          answer:
            'Don’t waste time doing long division by 86,400 on a whiteboard! Round 86,400 to 100,000 (10^5) and state it aloud. Clean mental math beats stalled precision every time.'
        },
        {
          question: 'Trap 2: "We calculated 500 MB/s bandwidth, so a 1 Gbps NIC is plenty, right?"',
          answer:
            'Wrong by 8x! Network links are measured in BITS per second (Gbps), while payloads are in BYTES (MB/s). 500 MB/s × 8 = 4 Gbps, which is 4x over a 1 Gbps NIC!'
        },
        {
          question: 'Trap 3: "Should I always shard the database after doing my capacity estimate?"',
          answer:
            'Only if the numbers actually demand it! If your estimate shows 200 Write QPS and 800 GB over 5 years, proposing a 16-shard database is a red flag for over-engineering. Let the math justify simplicity.'
        }
      ]
    },

    githubRepos: [
      {
        name: 'donnemartin/system-design-primer',
        url: 'https://github.com/donnemartin/system-design-primer#appendix',
        tag: 'Powers of 2 & Latency',
        description: 'Contains the classic Powers of Two table and Jeff Dean’s Latency Numbers Every Programmer Should Know.'
      },
      {
        name: 'colin-scott/interactive_latencies',
        url: 'https://github.com/colin-scott/interactive_latencies',
        tag: 'Visual Reference',
        description: 'Interactive visualization showing how CPU, RAM, SSD, and network latency numbers have evolved over the years.'
      },
      {
        name: 'ByteByteGoHq/system-design-101',
        url: 'https://github.com/ByteByteGoHq/system-design-101',
        tag: 'Interview Prep',
        description: 'Visual guides for back-of-the-envelope estimation, QPS sizing, and real-world system architectures.'
      }
    ],

    drills: [
      {
        id: 'boe-drill-1',
        difficulty: 'Intern → Junior',
        title: 'Drill 1: 90-Second Estimation for a Pastebin Service',
        prompt:
          'Users create 5M new pastes per day (avg 10 KB text each) with a 10:1 read:write ratio and 5-year retention. Compute: (a) Avg & Peak Write/Read QPS, (b) 5-year raw storage, and (c) whether you need DB sharding.',
        hints: [
          'Use 10^5 sec/day and 2,000 days for 5 years.',
          '1M × 1 KB = 1 GB, so 5M × 10 KB = 50 GB/day.'
        ],
        solution:
          '• Write QPS: 5M / 10^5 = 50 Avg Write QPS (~150 Peak).\n• Read QPS: 50 × 10 = 500 Avg Read QPS (~1,500 Peak).\n• 5-Year Storage: 50 GB/day × 2,000 days = 100 TB raw.\n• Architecture Decision: QPS is tiny (1 SQL DB handles metadata easily), but 100 TB of text blobs should NOT sit inside Postgres! Store paste text in S3 (compressed ~30 TB ≈ $700/mo) and keep only lightweight metadata (5M × 200 B × 2,000 = 2 TB) in Postgres + Redis.'
      },
      {
        id: 'boe-drill-2',
        difficulty: 'Senior',
        title: 'Drill 2: Catch the Hidden NIC Bottleneck in a Redis Cluster',
        prompt:
          'Your team plans to serve 80,000 QPS of 100 KB user feed payloads from a single Redis node, arguing "Redis handles 100k ops/sec easily." Prove mathematically why this will fail.',
        hints: [
          'Calculate total bytes/sec = QPS × payload size.',
          'Convert bytes/sec to Gbps (× 8) and compare to a 10 Gbps NIC.'
        ],
        solution:
          'Bandwidth = 80,000 QPS × 100 KB = 8,000,000 KB/s = 8 GB/s.\nIn bits: 8 GB/s × 8 = 64 Gbps! Even a beefy 25 Gbps cloud NIC will completely saturate at ~30k QPS, causing massive p99 spikes and dropped packets. Fix: (1) Compress payloads (Zstd cuts 100 KB JSON to ~15–20 KB), (2) Shard across >= 4–8 Redis nodes + read replicas, and (3) Store only post IDs in the feed cache rather than full hydrated objects.'
      },
      {
        id: 'boe-drill-3',
        difficulty: 'Senior → Staff',
        title: 'Drill 3: Cost-Driven Storage Tiering for IoT Telemetry',
        prompt:
          '1M IoT sensors emit a 500 B reading every 10 seconds. Users query the last 24 hours frequently, the last 30 days occasionally, and must retain 3 years for compliance. Estimate daily ingest, 3-year volume, and design a cost-effective tiered storage plan.',
        hints: [
          '1 sensor emits 6 readings/min × 60 × 24 ≈ 8,640 ≈ 10,000 readings/day (or 1M / 10s = 100k writes/sec).',
          'Compare S3 ($23/TB/mo) vs. NVMe/EBS ($80/TB/mo) vs. Glacier ($4/TB/mo).'
        ],
        solution:
          '• Write QPS: 1M sensors / 10 s = 100,000 writes/sec.\n• Daily Ingest: 100k/s × 500 B = 50 MB/s → × 10^5 s/day = 5 TB/day raw (with ~5x time-series compression like Gorilla/Parquet → ~1 TB/day compressed).\n• 3-Year Compressed Volume: 1 TB/day × 1,000 days ≈ 1 PB.\n• Tiering Plan: Hot (24 hrs = 1 TB) on NVMe time-series DB (ClickHouse/Timescale); Warm (30 days = 30 TB) on S3 Standard Parquet (~$700/mo); Cold (3 yrs = 1 PB) on S3 Glacier Deep Archive (~$1,000–$4,000/mo instead of $80,000/mo on SSD!).'
      }
    ],

    ankiDeck: [
      {
        id: 'boe-anki-1',
        level: 'Intern',
        tag: 'Must Remember · Shortcuts',
        front: 'What are the 3 fastest whiteboard rounding shortcuts for QPS and storage math?',
        back: '1. 1 day ≈ 100,000 (10^5) seconds.\n2. 1 Million (10^6) × 1 KB (10^3 B) = 1 GB (10^9 B).\n3. 5 years ≈ 2,000 days (actual 1,825).'
      },
      {
        id: 'boe-anki-2',
        level: 'Intern',
        tag: 'Must Remember · Bandwidth',
        front: 'How do you convert MB/s into Gbps (network link speed)?',
        back: 'Multiply by 8 (8 bits per byte) and divide by 1,000.\nExample: 125 MB/s × 8 = 1,000 Mbps = 1 Gbps. 1.25 GB/s = 10 Gbps.'
      },
      {
        id: 'boe-anki-3',
        level: 'Junior',
        tag: 'Must Remember · Single-Node Ceilings',
        front: 'Roughly what can 1 modern Postgres primary and 1 Redis shard handle?',
        back: '• 1 Postgres primary (NVMe): ~1k–5k writes/s, ~10k–30k indexed reads/s, ~2–5 TB comfortable size.\n• 1 Redis shard: ~80k–100k ops/s (small keys), ~32–128 GB RAM (watch out for NIC limits on large values!).'
      },
      {
        id: 'boe-anki-4',
        level: 'Senior',
        tag: 'Must Remember · Real-World Multipliers',
        front: 'What 3 multipliers separate raw storage math from actual provisioned disk?',
        back: '1. Replication factor (typically 3x).\n2. Index / metadata overhead (+30%–100%, offset by compression if applicable).\n3. Free-space headroom (keep disks <= 70% full for compaction/WAL).'
      },
      {
        id: 'boe-anki-5',
        level: 'Staff',
        tag: 'Must Remember · Cloud Unit Costs',
        front: 'Order these 4 cloud resources from cheapest to most expensive per TB/month: S3, RAM, EBS SSD, Glacier.',
        back: '1. S3 Glacier: ~$1–$4 / TB / mo\n2. S3 Standard: ~$23 / TB / mo\n3. EBS SSD: ~$80 / TB / mo\n4. DRAM / Managed Redis: ~$5,000–$10,000 / TB / mo (~200x S3!)'
      }
    ],

    quiz: [
      {
        id: 'boe-q1',
        level: 'Intern',
        question: 'An app has 20M DAU, and each user makes 5 API calls per day. Using the 10^5 sec/day approximation, what is the average QPS?',
        options: ['100 QPS', '1,000 QPS', '10,000 QPS', '100,000 QPS'],
        correctIndex: 1,
        explanation: '20M × 5 = 100M calls/day. 100,000,000 / 100,000 = 1,000 avg QPS.'
      },
      {
        id: 'boe-q2',
        level: 'Intern',
        question: 'If your service stores 10 million new records per day and each record is 1 KB, how much raw storage is added per day?',
        options: ['10 MB', '100 MB', '10 GB', '100 GB'],
        correctIndex: 2,
        explanation: 'Using the shortcut (1M × 1 KB = 1 GB): 10M × 1 KB = 10 GB/day.'
      },
      {
        id: 'boe-q3',
        level: 'Senior',
        question: 'A service serves 2,500 requests/sec with an average response payload of 200 KB. What is the required network egress bandwidth in Gbps?',
        options: ['0.5 Gbps', '4 Gbps', '16 Gbps', '500 Gbps'],
        correctIndex: 1,
        explanation: '2,500 × 200 KB = 500,000 KB/s = 500 MB/s. Multiply by 8 bits/byte = 4,000 Mbps = 4 Gbps.'
      },
      {
        id: 'boe-q4',
        level: 'Staff',
        question: 'Your 3-minute estimate for a new internal tool shows 80 Peak Write QPS, 400 Peak Read QPS, and 600 GB total 5-year storage. What is the best database architecture?',
        options: [
          '16-shard Cassandra cluster across 3 regions',
          'Single-primary PostgreSQL with a Multi-AZ standby (and optional read replica/Redis if p99 requires)',
          'Custom distributed LSM engine in Rust',
          'Store all records exclusively in Redis with noeviction'
        ],
        correctIndex: 1,
        explanation: '80 writes/s and 600 GB are well within a single vertical Postgres primary’s comfort zone (<5k writes/s, <5 TB). Avoid premature sharding!'
      }
    ],

    ste100: {
      definedTerms: [
        { term: 'DAU (Daily Active Users)', definition: 'The count of unique users who use a system in one day.' },
        { term: 'QPS (Queries Per Second)', definition: 'The count of read or write requests a system processes each second.' },
        { term: 'Peak QPS', definition: 'The highest request rate during busy hours, usually 2x to 3x average QPS.' },
        { term: 'Working Set', definition: 'The active subset of data that a system reads frequently and keeps in RAM.' },
        { term: 'Bandwidth (Egress / Ingress)', definition: 'The rate of data moving out of or into a network interface, measured in bits per second.' },
        { term: 'Replication Factor', definition: 'The number of copies of each data item stored across separate nodes for durability.' },
        { term: 'Headroom', definition: 'Reserved unused CPU, RAM, or disk capacity that protects a node during traffic spikes.' },
        { term: 'Binding Constraint', definition: 'The single resource limit (CPU, RAM, disk, or network) that forces an architectural change first.' }
      ],
      pass1: {
        title: 'Core Constants and the Four-Step Estimate',
        summary: 'Back-of-the-envelope math finds the right order of magnitude for traffic, storage, cache RAM, and bandwidth.',
        sections: [
          {
            heading: 'Why Rough Math Matters',
            text: 'Rough math prevents two costly errors. It stops you from building a complex cluster for small data, and it exposes network limits before you write code.'
          },
          {
            heading: 'Six Constants to Memorize',
            rules: [
              'Round 1 day (86,400 seconds) to 100,000 (10^5) seconds for fast QPS division.',
              'Round 5 years (1,825 days) to 2,000 days for fast storage totals.',
              'Remember that 1 million items of 1 KB equal 1 GB.',
              'Multiply average QPS by 2x to 3x to estimate normal peak QPS.',
              'Multiply bytes per second by 8 to convert MB/s into Mbps or GB/s into Gbps.',
              'Use standard payload sizes: 500 B for a text row, 300 KB for a web photo, and 50 MB for one minute of video.'
            ]
          },
          {
            heading: 'Four-Step Estimation Procedure',
            steps: [
              'Multiply DAU by actions per user and divide by 10^5 to get average QPS.',
              'Multiply average QPS by 3 to get peak QPS.',
              'Multiply daily writes by average record size and by 2,000 days for 5-year storage.',
              'Take 20% of one day of read data to estimate hot cache RAM.',
              'Multiply peak QPS by payload size and by 8 to get peak network bandwidth in bits per second.'
            ]
          }
        ]
      },
      pass2: {
        title: 'Single-Node Ceilings and Real-World Multipliers',
        summary: 'Compare raw estimates against single-node hardware limits. Include replication, index overhead, and free-space headroom before sizing clusters.',
        sections: [
          {
            heading: 'Single-Node Hardware Ceilings',
            rules: [
              'One stateless web server (4 to 8 vCPU) handles about 1,000 to 5,000 JSON API requests per second.',
              'One relational database primary (NVMe SSD) handles about 1,000 to 5,000 writes per second and 2 to 5 TB comfortably.',
              'One Redis shard handles about 80,000 to 100,000 small operations per second and holds 32 to 128 GB of RAM.',
              'One standard cloud network interface (NIC) handles 1 to 10 Gbps (125 MB/s to 1.25 GB/s).'
            ]
          },
          {
            heading: 'Apply Production Multipliers',
            steps: [
              'Multiply raw storage by 3 when the system uses 3-way replication.',
              'Add 30% to 100% storage overhead for database B-Tree indexes, or divide by 3x to 5x for compressed text.',
              'Multiply required disk and CPU capacity by 1.5x to 2x so utilization stays below 70%.',
              'Check NIC bandwidth for large cache values so network limits do not stall low-CPU nodes.'
            ]
          },
          {
            heading: 'Peak Traffic and Hot-Key Skew',
            text: 'Daily averages hide prime-time peaks and viral hot keys. Size compute clusters for 3x peak QPS, and protect hot keys with caching or sharded counters.'
          }
        ]
      },
      pass3: {
        title: 'Three-Minute Whiteboard Estimation',
        summary: 'Spend two to three minutes on clean rounded math, then tie every number directly to a component on your diagram.',
        sections: [
          {
            heading: 'Whiteboard Execution Steps',
            steps: [
              'State your rounding rules aloud before you write the first equation.',
              'Compute average and peak read and write QPS to decide if one database primary suffices.',
              'Compute 5-year storage to decide between one SQL node, sharding, or object storage.',
              'Compute peak egress bandwidth in Gbps whenever the system serves images, audio, or video.',
              'Link each result to a box: do not shard if writes stay under 1,000 QPS and storage stays under 2 TB.'
            ]
          },
          {
            heading: 'Clear Tradeoff Statements',
            rules: [
              'Simplicity vs Sharding: "Writes are 120 QPS and 5-year storage is 3 TB, so one SQL primary with replicas avoids sharding complexity."',
              'CDN Justification: "Peak image egress reaches 24 Gbps, so we serve media from S3 behind a CDN instead of application servers."',
              'Bits vs Bytes Check: "Always multiply MB/s by 8 to compare against a 1 Gbps or 10 Gbps NIC limit."'
            ]
          }
        ]
      },
      pass4: {
        title: 'Binding Constraints and Cloud Unit Economics',
        summary: 'Skip mechanical checklists and identify the single binding constraint first. Use cloud unit costs to drive storage tiering.',
        sections: [
          {
            heading: 'Identify the Binding Constraint First',
            rules: [
              'For video or image platforms, calculate CDN egress bandwidth and transcoding cost before metadata QPS.',
              'For real-time chat systems, calculate concurrent TCP socket RAM (10 to 50 KB per connection) before disk storage.',
              'For telemetry pipelines, calculate write IOPS, compression ratios, and retention tiering first.'
            ]
          },
          {
            heading: 'Cloud Unit Cost Benchmarks',
            rules: [
              'Cold archive storage (S3 Glacier) costs about $1 to $4 per TB per month.',
              'Object storage (S3 Standard) costs about $23 per TB per month.',
              'Block SSD storage (EBS) costs about $80 per TB per month.',
              'Managed RAM (Redis) costs about $5,000 to $10,000 per TB per month, roughly 200x object storage.',
              'Network egress costs about $0.01 to $0.08 per GB, making bandwidth the top bill for media systems.'
            ]
          },
          {
            heading: 'Cost-Driven Storage Tiering',
            steps: [
              'Keep only the active 1% to 20% working set in expensive RAM or NVMe SSD.',
              'Move warm data (30 to 90 days) to compressed object storage.',
              'Move compliance archives (1 to 5 years) to cold archive storage to cut monthly costs by over 90%.'
            ]
          }
        ]
      }
    }
  }
};
