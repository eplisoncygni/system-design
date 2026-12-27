export const MODULE6_TOPICS = {
  'message-queues': {
    id: 'message-queues',
    category: '6. Async Systems, Streams & Pipelines',
    title: 'Message Queues (SQS, RabbitMQ, Task Queues)',
    subtitle:
      'Decoupling producers from slow or bursty consumers with asynchronous buffers — from restaurant order tickets to backpressure, Dead Letter Queues, and multi-tenant fair queuing.',
    readingTime: '22 min',
    sources: [
      'System Design Primer — Asynchronism & Message Queues',
      'DDIA Ch. 11 — Stream Processing & Message Brokers',
      'AWS Builders’ Library — Avoiding Insurmountable Queue Backlogs'
    ],
    goals: [
      {
        label: 'Understand',
        text: 'Why synchronous RPC chains fail under load spikes and how message queues provide temporal decoupling and load leveling.'
      },
      {
        label: 'Talk Tradeoffs',
        text: 'Compare RabbitMQ (AMQP smart broker), AWS SQS (Standard vs FIFO), and task queues (Celery/BullMQ) on ordering, throughput, and ops.'
      },
      {
        label: 'Pass Interviews',
        text: 'Handle poison pills, visibility timeouts, Dead Letter Queues (DLQs), backpressure, and competing consumers on the whiteboard.'
      },
      {
        label: 'Apply in Production',
        text: 'Size queue depth, set exponential backoff with jitter, isolate noisy tenants, and prevent retry storms from melting downstream services.'
      }
    ],

    levels: {
      layman: {
        headline: 'Take a Ticket and Let the Kitchen Catch Up',
        analogy:
          'Imagine a busy coffee shop during the morning rush. If the cashier refused to take the next customer’s order until the barista finished steaming milk and handing over the latte, the line would stretch out the door. Instead, the cashier prints an order ticket, sticks it on a rail, and immediately serves the next person. Baristas grab tickets off the rail at their own pace. That ticket rail is a message queue.',
        sections: [
          {
            title: 'What Problem Does a Message Queue Solve?',
            body: 'In web applications, some tasks are fast (saving a signup form takes 20 ms) while others are slow (sending a welcome email, resizing a 4K video, generating a PDF invoice). Making the user stare at a spinning wheel while all slow work finishes creates a terrible experience and causes servers to run out of threads during traffic spikes.'
          },
          {
            title: 'How a Queue Works in 3 Steps',
            bullets: [
              '1. Producer enqueues a job: The web server drops a small JSON message ("resize video #42") into the queue and immediately tells the user "Upload received!"',
              '2. Broker holds it safely: The queue stores the message on disk until a worker is free, absorbing sudden bursts of traffic.',
              '3. Consumer processes & acknowledges: A background worker pulls the job, finishes the work, and tells the queue "Done — delete this ticket."'
            ]
          },
          {
            title: 'What Happens When Something Goes Wrong?',
            bullets: [
              'Worker crashes mid-job: Because the worker never said "Done," the queue automatically hands the ticket to another worker after a short timeout.',
              'Corrupted job (Poison Pill): If a malformed job crashes workers 5 times in a row, the queue moves it to a side bin called a Dead Letter Queue (DLQ) so it stops blocking healthy jobs.'
            ]
          }
        ],
        callout: {
          type: 'tip',
          title: 'One-Sentence Mental Model',
          text: 'A message queue is a shock absorber between fast request handlers and slow background workers — trading immediate completion for resilience and smooth throughput.'
        }
      },

      intern: {
        headline: 'Producers, Brokers, Consumers, ACKs & Visibility Timeouts',
        analogy:
          'Think of a queue as a shared thread-safe FIFO buffer hosted on a separate server so multiple web servers can push work and a pool of worker processes can pull work independently.',
        sections: [
          {
            title: 'Core Queue Mechanics',
            bullets: [
              'Point-to-Point (Competing Consumers): Each message is delivered to exactly one worker in a pool. Adding more workers scales processing throughput horizontally.',
              'Pub/Sub (Fan-Out): One message is copied to multiple independent queues (e.g., SNS → SQS or RabbitMQ Fanout Exchange) so Billing, Email, and Analytics each receive their own copy.',
              'ACK (Acknowledgment): A message is only permanently removed from the queue when the consumer explicitly ACKs it. Never auto-ACK before finishing work!'
            ]
          },
          {
            title: 'Visibility Timeout & Leases',
            body: 'When Worker A pulls a message from SQS, the broker does not delete it immediately. Instead, it hides the message from other workers for a Visibility Timeout (e.g., 30 seconds). If Worker A finishes and calls `deleteMessage()` within 30s, it is gone. If Worker A crashes or hangs, the message becomes visible again after 30s and Worker B retries it.'
          }
        ],
        code: `// Minimal SQS-Style Worker Loop (Intern Level)
async function pollQueue(queueUrl) {
  while (true) {
    // Long-polling (WaitTimeSeconds: 20) avoids wasteful empty requests
    const { Messages = [] } = await sqs.receiveMessage({
      QueueUrl: queueUrl,
      MaxNumberOfMessages: 10,
      WaitTimeSeconds: 20,
      VisibilityTimeout: 60
    });

    for (const msg of Messages) {
      try {
        await processJob(JSON.parse(msg.Body));
        // Only delete AFTER work succeeds (manual ACK)
        await sqs.deleteMessage({ QueueUrl: queueUrl, ReceiptHandle: msg.ReceiptHandle });
      } catch (err) {
        logger.error("Job failed; will retry after visibility timeout", err);
      }
    }
  }
}`,
        callout: {
          type: 'ddia',
          title: 'Long Polling vs Short Polling',
          text: 'Always enable Long Polling (e.g., SQS `WaitTimeSeconds=20`) or broker push (RabbitMQ AMQP) instead of tight short-polling loops. Short polling burns CPU and bills you for millions of empty API calls when the queue is idle.'
        }
      },

      junior: {
        headline: 'RabbitMQ vs AWS SQS vs Redis Task Queues',
        analogy:
          'Choosing a message broker is like choosing shipping logistics: RabbitMQ is a smart postal sorting hub with complex routing rules, SQS is a managed serverless drop-box that scales infinitely, and BullMQ/Celery is a lightweight courier inside your existing Redis cluster.',
        sections: [
          {
            title: 'Comparing Major Queue Technologies',
            bullets: [
              'RabbitMQ (AMQP): Smart broker with Exchanges (Direct, Topic, Fanout, Headers) that route messages to queues. Push-based delivery with per-consumer prefetch (`basic_qos`). Low latency (< 5 ms), but requires cluster management and careful memory/disk paging.',
              'AWS SQS Standard: Fully managed, virtually unlimited throughput, pull-based, at-least-once delivery, best-effort ordering (messages may arrive out of order or duplicated). Zero ops.',
              'AWS SQS FIFO: Strict ordering per `MessageGroupId` and 5-minute deduplication window, but lower throughput (300 TPS per API action, or up to ~3,000–70,000 TPS with batching & high-throughput mode).',
              'Redis-backed Task Queues (BullMQ, Celery, Sidekiq): Easy to adopt if you already run Redis; supports delayed jobs, cron, and priorities. Risk: Redis is in-memory — losing a node without AOF/replication loses queued jobs.'
            ]
          },
          {
            title: 'Retries, Exponential Backoff & Dead Letter Queues (DLQ)',
            bullets: [
              'Immediate retries hammer a struggling downstream API and make outages worse.',
              'Use exponential backoff with jitter (e.g., retry after 2s, 4s, 8s, 16s ± random jitter) using visibility timeout changes or delay queues.',
              'Configure `maxReceiveCount` (e.g., 3–5 attempts): after N failures, automatically route the message to a Dead Letter Queue (DLQ) and trigger an alert so engineers can inspect and redrive it.'
            ]
          }
        ],
        callout: {
          type: 'warn',
          title: 'Visibility Timeout Shorter Than Processing Time',
          text: 'If a job takes 45 seconds to run but Visibility Timeout is 30 seconds, the broker assumes the worker died and hands the same job to a second worker at t=30s — causing duplicate execution! Either set timeout > p99 processing time or send heartbeats (`ChangeMessageVisibility`) to extend the lease.'
        }
      },

      senior: {
        headline: 'Backpressure, Poison Pills, Priority Queues & Scaling Workers',
        analogy:
          'A queue buys you time during a traffic spike, not infinite capacity. If producers consistently enqueue 1,200 jobs/sec and workers can only drain 1,000 jobs/sec, your queue will grow until memory fills up or latency stretches to hours.',
        sections: [
          {
            title: 'Queue Depth, Little’s Law & Backpressure',
            body: 'By Little’s Law ($L = \\lambda \\times W$), if 100,000 messages pile up in a queue and workers drain 500 msg/sec, the newest message waits 200 seconds before even starting! Worse, stale requests often time out at the client, so workers waste CPU processing jobs nobody wants anymore.',
            bullets: [
              'Bounded Queues & Load Shedding: Cap queue size or drop expired messages (check `enqueued_at` timestamp on dequeue; discard if TTL exceeded).',
              'Autoscale on Queue Age, Not Just CPU: Scale worker pods based on `ApproximateAgeOfOldestMessage` rather than worker CPU (I/O-bound workers have low CPU even when hopelessly backlogged).',
              'Consumer Prefetch Limits: In RabbitMQ, unbounded prefetch floods one worker’s RAM with thousands of unacked messages, starving other workers and causing OOM crashes. Set `prefetch_count` (e.g., 10–50).'
            ]
          },
          {
            title: 'Claim Check Pattern (Large Payloads)',
            body: 'Message brokers are optimized for small messages (SQS caps at 256 KB; RabbitMQ degrades with multi-MB payloads). Never put a 50 MB video or PDF inside a queue message. Instead, upload the blob to S3/GCS first and enqueue only the small metadata pointer (`{ s3Bucket, s3Key, checksum }`).'
          },
          {
            title: 'FIFO Head-of-Line Blocking & Partitioning',
            body: 'In a strictly ordered single queue, one slow or failing message blocks every message behind it (Head-of-Line blocking). Always shard ordering by entity key (e.g., `MessageGroupId = user_id` or `order_id`) so User A’s stuck job never stalls User B.'
          }
        ],
        code: `// Worker with Lease Heartbeat, Expiry Guard & Idempotent Claim Check
async function handleMessage(msg) {
  const payload = JSON.parse(msg.Body);

  // 1. Shed stale work if SLA already breached
  if (Date.now() - payload.enqueuedAt > 5 * 60_000) {
    metrics.increment("queue.dropped_expired");
    return;
  }

  // 2. Extend visibility lease every 20s for long-running jobs
  const heartbeat = setInterval(() => {
    sqs.changeMessageVisibility({
      QueueUrl: QUEUE_URL,
      ReceiptHandle: msg.ReceiptHandle,
      VisibilityTimeout: 60
    }).catch(() => {});
  }, 20_000);

  try {
    const blob = await s3.getObject(payload.s3Key); // Claim Check pattern
    await transcodeAndSaveIdempotently(payload.jobId, blob);
  } finally {
    clearInterval(heartbeat);
  }
}`,
        callout: {
          type: 'ddia',
          title: 'DDIA Ch. 11: Traditional Brokers Delete on ACK',
          text: 'Unlike log-based brokers (Kafka), traditional AMQP/SQS queues delete a message once acknowledged. Consumers cannot rewind to yesterday to replay events or attach a brand-new analytics consumer to historical messages.'
        }
      },

      staff: {
        headline: 'Multi-Tenant Fair Queuing, Shuffle Sharding & Insurmountable Backlogs',
        analogy:
          'At Staff scale, one enterprise tenant running a bulk import of 10 million jobs can starve 50,000 smaller tenants for hours — turning a single customer’s batch job into a platform-wide outage.',
        sections: [
          {
            title: 'Preventing Noisy-Neighbor Starvation (Fair Queuing)',
            bullets: [
              'Separate Queues by Latency Tier: Never mix interactive user-facing jobs (password reset email, SLA < 5s) with bulk background jobs (nightly CSV export, SLA < 1h) in the same queue.',
              'Shuffle Sharding / Virtual Queues: For multi-tenant SaaS, hash each tenant onto a subset of K queues (e.g., 2 out of 16) or use a weighted fair-queuing scheduler (Deficit Round Robin) so a flooding tenant can only degrade a tiny blast radius.',
              'LIFO vs FIFO Under Overload (AWS Builders’ Library): When a queue is hopelessly backlogged with latency-sensitive work, switching to LIFO (Last-In, First-Out) or dropping old items ensures at least new incoming requests succeed within SLA instead of every single request timing out.'
            ]
          },
          {
            title: 'Queue-Induced Retry Storms & Metastable Failures',
            body: 'Consider a downstream DB that slows down under load. Workers time out and NACK messages; the queue immediately redelivers them while new traffic keeps arriving. Effective load doubles or triples, locking the system in a metastable failure state even after the original traffic spike subsides. Defense: circuit breakers in workers that pause polling, adaptive concurrency limits, and token-bucket rate limiters per downstream dependency.'
          },
          {
            title: 'Staff Judgment: Queue vs Log vs Database Table',
            bullets: [
              'Use a Message Queue (SQS/RabbitMQ) when work is task-oriented, each job should be executed once by any competing worker, and per-message ACK/retry/DLQ semantics matter.',
              'Use a Distributed Log (Kafka) when multiple independent consumers need to read the same event stream, ordering within partitions is critical, or replayability is required.',
              'Do NOT build a high-throughput queue on Postgres (`SELECT ... FOR UPDATE SKIP LOCKED`) beyond a few thousand jobs/sec — table bloat, vacuum pressure, and index churn will hurt your primary OLTP database.'
            ]
          }
        ],
        callout: {
          type: 'tip',
          title: 'The DLQ Redrive Discipline (Staff Signal)',
          text: 'A Dead Letter Queue without monitoring and a tested redrive runbook is just a silent data graveyard. Always alarm on DLQ depth > 0, classify poison pills (transient vs permanent bugs), and make sure redriving messages is rate-limited so you do not DDoS yourself during recovery.'
        }
      }
    },

    designPattern: {
      patternName: 'Competing Consumers & Load-Leveling Queue Pattern',
      category: 'Asynchronous Decoupling & Resilience Pattern',
      context:
        'A frontend API or upstream service generates bursts of expensive, slow, or failure-prone work (emails, video transcoding, webhook delivery, billing) that must not block user-facing HTTP responses or overwhelm downstream dependencies.',
      problem:
        'How do you absorb unpredictable traffic spikes, isolate failures across services, and scale background processing independently without dropping tasks or overloading databases?',
      forces: [
        'Responsiveness vs. Consistency: Returning 202 Accepted immediately improves UX, but the client does not know the final outcome yet.',
        'Throughput vs. Strict Ordering: Parallel competing consumers scale linearly, but break strict global FIFO ordering.',
        'Durability vs. Latency: Persisting every message to replicated disk prevents loss on broker crash, adding a few milliseconds of enqueue latency.',
        'Retry Resilience vs. Retry Storms: Automatic retries heal transient blips, but naive retries amplify outages.'
      ],
      solution:
        'Insert a durable message broker (SQS, RabbitMQ) between producers and an auto-scaled pool of stateless competing consumers. Protect the pipeline with manual ACKs, visibility timeout heartbeats, exponential backoff with jitter, Claim Check for large payloads, and a monitored Dead Letter Queue.',
      consequences: {
        benefits: [
          'Peak load smoothing: Downstream databases only see steady, bounded concurrency.',
          'Temporal decoupling: Workers can be deployed, restarted, or crashed without failing incoming API requests.',
          'Independent horizontal scaling of producers and consumers.'
        ],
        liabilities: [
          'Eventual completion: Requires polling, WebSockets, or webhooks to notify users when async work finishes.',
          'At-least-once duplicates: Workers MUST be idempotent because network failures cause redelivery.',
          'Queue backlog risk: Unbounded queues can accumulate hours of stale work if consumers fall behind.'
        ]
      },
      antiPatterns: [
        {
          name: 'Auto-ACK Before Processing',
          desc: 'Deleting a message as soon as it is received means any worker crash or OOM kill permanently loses the job.'
        },
        {
          name: 'Mixed Priority Single Queue',
          desc: 'Putting 1M bulk marketing emails and real-time 2FA OTP codes in the same queue causes OTPs to arrive 40 minutes late.'
        },
        {
          name: 'Stuffing Blobs in Messages',
          desc: 'Embedding multi-megabyte PDFs or images directly in queue payloads exhausts broker RAM and throttles throughput.'
        }
      ],
      realWorldExamples: [
        'Stripe: Uses isolated, priority-tiered async queues for webhook delivery with exponential backoff and per-endpoint circuit breakers.',
        'Shopify: Uses massive sharded job queues (Sidekiq / Kafka) with tenant-level concurrency caps to prevent flash-sale merchants from starving other stores.',
        'YouTube: Uses async task pipelines + Claim Check (GCS/Colossus) to transcode uploaded videos into multiple resolutions and codecs.'
      ]
    },

    simulatorPatterns: [
      {
        id: 'competing-consumers',
        name: 'Competing Consumers (Work Queue)',
        bestFor: 'Parallel background jobs (transcoding, PDF generation, emails)',
        nodes: {
          app: 'API Producers (202 Accepted)',
          cache: 'Message Queue (SQS / RabbitMQ)',
          db: 'Worker Pool (Auto-scaled)'
        },
        steps: [
          'API validates request, persists metadata, and enqueues a lightweight job message (~1 KB).',
          'Queue durably buffers the burst (e.g., 50,000 jobs in 10 seconds).',
          'Worker pool pulls messages concurrently at a controlled rate (e.g., 500 jobs/sec).',
          'Each worker finishes its job and sends ACK; failed jobs retry with backoff or move to DLQ.'
        ],
        tradeoff: 'Maximum horizontal throughput and load leveling. Downside: no strict global ordering across messages.'
      },
      {
        id: 'pubsub-fanout',
        name: 'Pub/Sub Fan-Out (SNS → SQS)',
        bestFor: 'Broadcasting one domain event to multiple independent services',
        nodes: {
          app: 'Order Service (Publisher)',
          cache: 'Topic / Exchange (Fan-Out)',
          db: 'Independent Service Queues'
        },
        steps: [
          'Order Service publishes `OrderPlaced` once to an SNS Topic or RabbitMQ Fanout Exchange.',
          'Broker copies the message into separate durable queues: `billing-q`, `inventory-q`, `email-q`.',
          'Each downstream service consumes at its own pace; if Email is down for 1 hour, Billing is unaffected.',
          'Adding a new subscriber requires zero changes to the Order Service.'
        ],
        tradeoff: 'Clean service decoupling and fault isolation. Downside: duplicate storage per queue and eventual consistency across services.'
      },
      {
        id: 'dlq-retry',
        name: 'Exponential Retry + DLQ Pattern',
        bestFor: 'Unreliable external APIs (webhooks, third-party payment/SMS gateways)',
        nodes: {
          app: 'Primary Queue + Workers',
          cache: 'Delay / Backoff Queue',
          db: 'Dead Letter Queue (DLQ)'
        },
        steps: [
          'Worker attempts webhook POST to partner endpoint and receives HTTP 503.',
          'Worker does not ACK; message is re-queued with exponential delay (10s → 30s → 2m → 10m + jitter).',
          'If partner recovers on attempt 3, job succeeds and is ACKed.',
          'After max attempts (e.g., 5), broker moves message to DLQ and fires PagerDuty/Slack alert for inspection.'
        ],
        tradeoff: 'Prevents poison pills from blocking healthy traffic and avoids retry storms. Downside: requires DLQ monitoring and redrive tooling.'
      }
    ],

    tradeoffMatrix: [
      {
        strategy: 'AWS SQS Standard',
        readLatency: '10–50 ms (long poll)',
        writeLatency: '5–20 ms',
        consistency: 'At-least-once, best-effort order',
        durability: 'High (multi-AZ managed)',
        bestUseCase: 'Massive-scale serverless task queues with zero ops'
      },
      {
        strategy: 'AWS SQS FIFO',
        readLatency: '10–50 ms',
        writeLatency: '10–30 ms',
        consistency: 'Strict order per GroupId + 5m dedup',
        durability: 'High (multi-AZ managed)',
        bestUseCase: 'Ordered financial/state transitions per entity'
      },
      {
        strategy: 'RabbitMQ (Quorum Queues)',
        readLatency: '1–5 ms (broker push)',
        writeLatency: '1–5 ms',
        consistency: 'At-least-once, per-queue FIFO',
        durability: 'High (Raft-replicated)',
        bestUseCase: 'Complex routing rules, low-latency microservices'
      },
      {
        strategy: 'Redis (BullMQ / Sidekiq)',
        readLatency: '< 1 ms',
        writeLatency: '< 1 ms',
        consistency: 'At-least-once (lease-based)',
        durability: 'Medium (RAM + optional AOF)',
        bestUseCase: 'Lightweight app background jobs with cron/delays'
      }
    ],

    capacityMath: {
      scenario: 'Interview Sizing Example: E-Commerce Order Notification & Webhook Queue during Black Friday',
      steps: [
        '1. Peak Enqueue Rate: 20,000 orders/sec × 3 async jobs/order (email, SMS, webhook) = 60,000 msgs/sec.',
        '2. Bandwidth & Payload Size: Average message = 2 KB JSON → 60,000 × 2 KB = 120 MB/sec (~1 Gbps) ingress.',
        '3. Worker Pool Sizing: Each worker processes 1 job in 100 ms (10 jobs/sec per concurrency slot). At 50 concurrent async I/O tasks per pod = 500 jobs/sec per pod → need 60,000 / 500 = 120 worker pods (+30% headroom = ~160 pods).',
        '4. Backlog Buffer (1-Hour Downstream Outage): If SMS provider goes down for 1 hour (3,600s) at 20,000 SMS/sec → 72,000,000 messages × 2 KB = 144 GB of durable queue storage needed.',
        '5. Catch-Up Time: Provisioning 2x worker capacity (40,000 SMS/sec) drains a 1-hour outage backlog in 1 hour while handling live traffic.'
      ]
    },

    interviewPlaybook: {
      scripts: [
        {
          level: 'Junior Bar',
          prompt: 'Users complain that signing up takes 4 seconds because we send a welcome email and generate a PDF receipt.',
          answer:
            '"I will move email and PDF generation off the synchronous HTTP path. The signup API writes the user to Postgres, pushes a lightweight job to SQS/RabbitMQ, and returns 200 OK in ~50 ms. Background workers pull from the queue, process the jobs, and only ACK after completion."'
        },
        {
          level: 'Senior Bar',
          prompt: 'What happens when a bad payload keeps crashing our workers, or a downstream webhook API slows down?',
          answer:
            '"To stop poison pills from infinitely looping, I configure a Dead Letter Queue with `maxReceiveCount = 5` and alert on DLQ depth > 0. For slow downstreams, I use exponential backoff with jitter, extend visibility timeouts via heartbeats for long jobs, and ensure every worker handler is idempotent since SQS is at-least-once."'
        },
        {
          level: 'Staff Bar',
          prompt: 'One enterprise tenant uploads 5 million jobs and causes 30-minute delays for all other customers. How do you redesign the queueing tier?',
          answer:
            '"First, I split queues by latency SLA (interactive vs bulk). Second, to eliminate noisy-neighbor starvation across tenants, I introduce virtual queues or shuffle-sharded queues with per-tenant concurrency limits (weighted fair queuing) so a single tenant cannot monopolize worker slots. Finally, I autoscale workers on `AgeOfOldestMessage` and add a TTL expiry guard so workers shed already-expired work during severe backlogs."'
        }
      ],
      traps: [
        {
          question: 'Trap 1: "We switched to SQS FIFO, so we no longer need idempotent consumers, right?"',
          answer:
            'Wrong! SQS FIFO only deduplicates producer retries within a 5-minute window. If a worker processes a message and crashes right before calling `deleteMessage()`, SQS FIFO will still redeliver that message after the visibility timeout. Consumers MUST still be idempotent.'
        },
        {
          question: 'Trap 2: "Why not just use a Postgres table with a `status = PENDING` column as our message queue?"',
          answer:
            'At low scale (< 500 jobs/sec), Postgres `SELECT ... FOR UPDATE SKIP LOCKED` is pragmatic and gives transactional guarantees. At high scale, constant row updates create massive MVCC dead tuples, autovacuum lag, and lock contention that can degrade your primary OLTP database.'
        },
        {
          question: 'Trap 3: "Should we autoscale queue workers based on CPU utilization?"',
          answer:
            'Usually no! Most queue workers are I/O-bound (waiting on HTTP APIs, DBs, or S3), so CPU stays at 15% even when the queue has 500,000 backlogged messages. Autoscale on queue depth and `AgeOfOldestMessage` instead.'
        }
      ]
    },

    githubRepos: [
      {
        name: 'donnemartin/system-design-primer',
        url: 'https://github.com/donnemartin/system-design-primer#asynchronism',
        tag: 'Core Reference',
        description: 'Foundational guide to Asynchronism, Message Queues, Task Queues, and Backpressure.'
      },
      {
        name: 'rabbitmq/rabbitmq-server',
        url: 'https://github.com/rabbitmq/rabbitmq-server',
        tag: 'Production Broker',
        description: 'Open-source AMQP message broker featuring Quorum Queues, exchanges, and Erlang actor architecture.'
      },
      {
        name: 'taskforcesh/bullmq',
        url: 'https://github.com/taskforcesh/bullmq',
        tag: 'Task Queue',
        description: 'Modern Redis-backed distributed job queue for Node.js showing real-world patterns for retries, rate limiting, and flows.'
      }
    ],

    drills: [
      {
        id: 'mq-drill-1',
        difficulty: 'Junior → Senior',
        title: 'Drill 1: Debug a Duplicate-Charge Bug in an SQS Worker',
        prompt:
          'Your payment worker pulls orders from SQS (`VisibilityTimeout = 30s`), calls Stripe (which sometimes takes 40s during latency spikes), and then calls `deleteMessage()`. Customers are getting charged twice. Why, and how do you fix both the queue config and the worker?',
        hints: [
          'What happens at t = 30s while Worker A is still waiting on Stripe?',
          'How do you prevent double execution AND double billing?'
        ],
        solution:
          '1. Root cause: Visibility timeout (30s) < Stripe call duration (40s), so SQS redelivered the message to Worker B while Worker A was still in-flight.\n2. Queue fix: Set `VisibilityTimeout` > 6x max handler timeout (or use a heartbeat loop calling `ChangeMessageVisibility`), and set a strict HTTP timeout on Stripe calls.\n3. Correctness fix: Pass an `Idempotency-Key: order_<id>` to Stripe and guard DB writes with a unique constraint so even if two workers execute concurrently, the customer is charged only once.'
      },
      {
        id: 'mq-drill-2',
        difficulty: 'Senior',
        title: 'Drill 2: Design a Multi-Tier Webhook Delivery System',
        prompt:
          'You deliver 5,000 webhooks/sec to 10,000 customer endpoints. Customer A’s server goes down for 2 hours and starts timing out after 30s. Suddenly, Customers B–Z stop receiving webhooks too. Diagnose why and redesign the queue architecture.',
        hints: [
          'Think about worker thread/connection starvation when all workers hang on Customer A.',
          'How do circuit breakers and per-endpoint concurrency caps help?'
        ],
        solution:
          '1. Diagnosis: Head-of-line / thread-pool exhaustion — Customer A’s slow timeouts consumed all worker slots.\n2. Fix: Enforce tight connect/read timeouts (e.g., 5s), track per-customer failure rates with a Circuit Breaker (when Customer A fails >50%, open circuit and route A’s events to a separate slow-retry/parking queue), and enforce a per-tenant in-flight concurrency cap.'
      },
      {
        id: 'mq-drill-3',
        difficulty: 'Staff',
        title: 'Drill 3: Survive a 10x Flash-Sale Backlog Without Melting Postgres',
        prompt:
          'A viral promotion pushes 2M jobs into your order-fulfillment queue in 60 seconds. Your downstream Postgres DB can safely handle only 2,000 writes/sec. If you autoscale workers to 500 pods to drain the queue fast, Postgres will crash. How do you control drain rate safely?',
        hints: [
          'Scaling workers blindly transfers the burst directly to the database.',
          'Think about concurrency caps, batching, and adaptive rate limiting.'
        ],
        solution:
          '1. Cap max worker replicas or use a distributed token-bucket rate limiter (e.g., Redis/Envoy) pegged to 1,800 writes/sec.\n2. Batch writes: Have each worker pull 10–50 messages (`MaxNumberOfMessages`) and execute a single bulk `INSERT` transaction, multiplying DB throughput 10x.\n3. Monitor Postgres CPU/lock-wait metrics to dynamically throttle worker polling (closed-loop backpressure).'
      }
    ],

    ankiDeck: [
      {
        id: 'mq-anki-1',
        level: 'Intern',
        tag: 'Must Remember · Semantics',
        front: 'What is a Visibility Timeout in SQS and why is it needed?',
        back: 'The duration a message is hidden from other consumers after being pulled. If the worker finishes and ACKs in time, it is deleted; if the worker crashes, the message reappears after the timeout so another worker retries it.'
      },
      {
        id: 'mq-anki-2',
        level: 'Junior',
        tag: 'Must Remember · Resilience',
        front: 'What is a Poison Pill message and how do you handle it?',
        back: 'A malformed or unprocessable message that crashes workers repeatedly. Handle it by setting `maxReceiveCount` (e.g., 3–5 retries) to automatically route it to a Dead Letter Queue (DLQ) with alerting.'
      },
      {
        id: 'mq-anki-3',
        level: 'Junior',
        tag: 'Must Remember · Patterns',
        front: 'What is the Claim Check pattern for message queues?',
        back: 'Instead of putting large payloads (images, PDFs, videos) into the queue, upload the blob to object storage (S3/GCS) and enqueue only a small JSON message containing the S3 URL/key.'
      },
      {
        id: 'mq-anki-4',
        level: 'Senior',
        tag: 'Must Remember · Scaling',
        front: 'Why should you autoscale queue workers on `AgeOfOldestMessage` rather than CPU?',
        back: 'I/O-bound workers waiting on DBs or external APIs have low CPU utilization even when a massive backlog is building. Queue age directly measures SLA lag.'
      },
      {
        id: 'mq-anki-5',
        level: 'Staff',
        tag: 'Must Remember · Multi-Tenancy',
        front: 'How do you stop one noisy tenant from starving other tenants in a shared message queue?',
        back: 'Separate queues by latency tier (interactive vs bulk), enforce per-tenant concurrency limits, and use virtual/shuffle-sharded queues with weighted fair queuing (Deficit Round Robin).'
      }
    ],

    quiz: [
      {
        id: 'mq-q1',
        level: 'Junior',
        question: 'Your SQS worker occasionally takes 50 seconds to generate a report, while `VisibilityTimeout` is 30 seconds. What will happen?',
        options: [
          'SQS automatically extends the timeout to 60 seconds',
          'SQS redelivers the same message to another worker at t = 30s, causing duplicate processing',
          'The message is immediately moved to the Dead Letter Queue',
          'The worker process is killed by SQS'
        ],
        correctIndex: 1,
        explanation: 'When the visibility timeout expires before `deleteMessage()` is called, SQS assumes the first worker failed and makes the message visible to other workers, causing concurrent duplicate execution.'
      },
      {
        id: 'mq-q2',
        level: 'Junior',
        question: 'An API needs to process 50 MB user-uploaded videos asynchronously via SQS. What is the right design?',
        options: [
          'Base64-encode the video inside the SQS message body',
          'Split the video into 256 KB SQS chunks and reassemble in the worker',
          'Upload the video to S3 first and enqueue only the S3 object key (Claim Check pattern)',
          'Switch to RabbitMQ so you can put 50 MB payloads in RAM'
        ],
        correctIndex: 2,
        explanation: 'SQS has a 256 KB message limit, and putting huge blobs in any broker degrades throughput and memory. Always use the Claim Check pattern with S3/GCS.'
      },
      {
        id: 'mq-q3',
        level: 'Senior',
        question: 'Which statement about AWS SQS Standard vs SQS FIFO is TRUE?',
        options: [
          'SQS FIFO guarantees exactly-once processing even if a worker crashes before ACKing',
          'SQS Standard provides virtually unlimited throughput with at-least-once delivery and best-effort ordering',
          'SQS Standard guarantees strict global ordering if you run only one worker',
          'SQS FIFO cannot be used with Dead Letter Queues'
        ],
        correctIndex: 1,
        explanation: 'SQS Standard trades strict ordering for near-unlimited throughput. SQS FIFO provides strict ordering per MessageGroupId and 5-minute producer dedup, but workers still need idempotency for crash-before-ACK redelivery.'
      },
      {
        id: 'mq-q4',
        level: 'Staff',
        question: 'A sudden outage leaves 2 million latency-sensitive notifications (SLA: 30 seconds) backlogged in a queue. Workers can drain 5,000/sec (400s to clear). What strategy maximizes the number of notifications meeting SLA?',
        options: [
          'Process strictly FIFO so no message is skipped',
          'Increase worker retry count to 20',
          'Drop expired messages (check `enqueuedAt` TTL) or temporarily drain LIFO so fresh requests succeed',
          'Disable manual ACKs to speed up consumption'
        ],
        correctIndex: 2,
        explanation: 'Processing strictly FIFO during an insurmountable backlog means every single message is delivered 400s late (0% meet SLA). Shedding expired work or draining LIFO lets fresh requests succeed within SLA.'
      }
    ],

    ste100: {
      definedTerms: [
        { term: 'Message Queue', definition: 'A durable buffer that stores task messages between producers and workers.' },
        { term: 'Producer', definition: 'A service that creates and sends messages to the queue.' },
        { term: 'Consumer', definition: 'A background worker that reads and processes messages from the queue.' },
        { term: 'ACK (Acknowledgment)', definition: 'A signal from a consumer confirming that the broker can delete a message.' },
        { term: 'Visibility Timeout', definition: 'The time period during which a broker hides an in-flight message from other consumers.' },
        { term: 'DLQ (Dead Letter Queue)', definition: 'A separate queue that holds messages after repeated processing failures.' },
        { term: 'Backpressure', definition: 'A control mechanism that slows producers when consumers cannot keep up.' }
      ],
      pass1: {
        title: 'Core Function of a Message Queue',
        summary: 'A message queue buffers slow work between services. It absorbs traffic bursts and keeps user requests fast.',
        sections: [
          {
            heading: 'Why You Use a Message Queue',
            text: 'Web requests require fast responses. Tasks such as email delivery and video encoding take seconds or minutes. A message queue separates request handling from slow background work.'
          },
          {
            heading: 'Basic Queue Procedure',
            steps: [
              'The producer validates the user request.',
              'The producer writes a small job message to the message queue.',
              'The producer returns a fast success response to the user.',
              'A consumer pulls the message from the queue.',
              'The broker hides the message for the visibility timeout.',
              'The consumer completes the job and sends an ACK.',
              'The broker deletes the message after it receives the ACK.'
            ]
          },
          {
            heading: 'Core Rules',
            rules: [
              'Use long polling instead of short polling to avoid empty requests.',
              'Send the ACK only after the consumer finishes the job.',
              'If a consumer crashes before the ACK, the broker redelivers the message after the visibility timeout.'
            ]
          }
        ]
      },
      pass2: {
        title: 'Broker Selection, Retries, and Failure Control',
        summary: 'Select the broker that fits your ordering and throughput needs. Add retries, DLQs, and payload limits to protect workers.',
        sections: [
          {
            heading: 'Broker Selection Rules',
            rules: [
              'Use AWS SQS Standard for high throughput when the workload does not require strict order.',
              'Use AWS SQS FIFO when you need strict order per entity group.',
              'Use RabbitMQ when you need low latency and exchange-based routing rules.',
              'Use Redis task queues only when the workload tolerates occasional job loss on node failure.'
            ]
          },
          {
            heading: 'Safe Processing Procedure',
            steps: [
              'Check the message timestamp and discard expired work.',
              'Extend the visibility timeout with heartbeats during long jobs.',
              'Fetch large files from object storage using the Claim Check pointer.',
              'Retry transient errors with exponential backoff and random jitter.',
              'Move messages that fail repeatedly to the DLQ.'
            ]
          },
          {
            heading: 'Failure Controls',
            rules: [
              'Set the visibility timeout higher than the maximum job runtime to avoid duplicate runs.',
              'Limit consumer prefetch count in RabbitMQ to prevent out-of-memory crashes.',
              'Autoscale workers on queue age rather than CPU usage.'
            ]
          }
        ]
      },
      pass3: {
        title: 'Interview Design and Sizing Procedure',
        summary: 'Size queue throughput and backlog storage clearly. State delivery guarantees, failure isolation, and scaling triggers.',
        sections: [
          {
            heading: 'Whiteboard Checklist',
            steps: [
              'Calculate peak enqueue rate in messages per second.',
              'Multiply peak rate by average message size to find network bandwidth.',
              'Divide peak rate by per-worker throughput to size the worker pool.',
              'Calculate backlog disk capacity for a 1-hour downstream outage.',
              'Add a DLQ, retry backoff, and idempotent consumer handling.'
            ]
          },
          {
            heading: 'Clear Tradeoff Statements',
            rules: [
              'State the delivery contract: "The queue provides at-least-once delivery, so every worker handles duplicates safely."',
              'State the payload rule: "Store large files in object storage and send only the object key in the queue."',
              'State the ordering scope: "Shard FIFO ordering by entity ID to avoid head-of-line blocking."'
            ]
          }
        ]
      },
      pass4: {
        title: 'Multi-Tenant Fairness and Overload Control',
        summary: 'At large scale, protect shared queues from noisy tenants and retry storms. Control drain rate to protect downstream databases.',
        sections: [
          {
            heading: 'Tenant Isolation and Backlog Rules',
            rules: [
              'Separate interactive jobs and bulk batch jobs into different queues.',
              'Use shuffle sharding or weighted fair queuing so one heavy tenant cannot starve other tenants.',
              'Drop expired messages or switch to LIFO draining during severe backlogs so fresh requests meet SLA.'
            ]
          },
          {
            heading: 'Retry Storm and Database Protection',
            rules: [
              'Add circuit breakers in workers to pause polling when a downstream dependency fails.',
              'Cap worker drain rate or batch writes so backlog recovery does not overload the primary database.',
              'Monitor DLQ depth with active alerts and rate-limit every DLQ redrive.'
            ]
          },
          {
            heading: 'When Not to Use a Message Queue',
            rules: [
              'Use an event log such as Kafka when multiple independent teams need event replay.',
              'Do not build a high-throughput queue on a primary relational database table.'
            ]
          }
        ]
      }
    }
  },

  'event-logs-kafka': {
    id: 'event-logs-kafka',
    category: '6. Async Systems, Streams & Pipelines',
    title: 'Distributed Event Logs & Kafka Architecture',
    subtitle:
      'Why an append-only, partitioned, replicated disk log became the central nervous system of modern data infrastructure — from sequential disk I/O and zero-copy to consumer groups, ISR, and KRaft.',
    readingTime: '26 min',
    sources: [
      'DDIA Ch. 11 — Partitioned Logs & Event Sourcing',
      'Kreps et al. (LinkedIn, NetDB 2011) — Kafka: A Distributed Messaging System for Log Processing',
      'Apache Kafka Documentation — Replication, ISR & KRaft Consensus'
    ],
    goals: [
      {
        label: 'Understand',
        text: 'How log-based brokers differ fundamentally from traditional message queues (immutable append-only log, offsets, replayability).'
      },
      {
        label: 'Talk Tradeoffs',
        text: 'Balance durability (`acks=all`, `min.insync.replicas`) vs latency, and choose partition keys without creating hot partitions.'
      },
      {
        label: 'Pass Interviews',
        text: 'Explain Consumer Groups, partition rebalancing, zero-copy (`sendfile`), log compaction, and why Kafka achieves millions of msgs/sec on disk.'
      },
      {
        label: 'Apply in Production',
        text: 'Size partition counts, handle consumer lag and rebalancing storms, and understand KRaft + tiered storage in modern Kafka.'
      }
    ],

    levels: {
      layman: {
        headline: 'A Shared Ledger Book That Everyone Can Read at Their Own Pace',
        analogy:
          'A traditional message queue is like sticky notes: once a worker reads a note, they tear it up and throw it away. Kafka is like a numbered ledger book. Every new event is written on the next blank line at the bottom and stays there for days. Different teams (Billing, Fraud, Analytics) each keep their own bookmark in the ledger and read forward at their own speed — and if Analytics has a bug, they can flip their bookmark back to Monday morning and re-read everything.',
        sections: [
          {
            title: 'Why an Append-Only Log Changes Everything',
            body: 'In a traditional queue, once a message is consumed, it is gone forever. In a distributed event log like Apache Kafka, messages are simply appended to the end of immutable files on disk and kept for a retention period (e.g., 7 days or forever). Reading a message does not delete it.'
          },
          {
            title: 'How Multiple Teams Share One Event Stream',
            bullets: [
              'Topics: Named streams of related events (e.g., `orders`, `user-clicks`, `payments`).',
              'Partitions: A topic is split into parallel lanes (like checkout lanes at a supermarket) so multiple servers can write and read simultaneously.',
              'Offsets: Every event in a lane gets a sequential number (0, 1, 2, 3...). Each reading team just tracks "I am currently at line #4,812."'
            ]
          },
          {
            title: 'Why Replayability Is a Superpower',
            body: 'If you launch a brand-new Machine Learning recommendation service today, it can start reading the `user-clicks` log from offset 0 (7 days ago) without asking the website team to change a single line of code.'
          }
        ],
        callout: {
          type: 'tip',
          title: 'One-Sentence Mental Model',
          text: 'Kafka is a distributed, fault-tolerant, append-only commit log where producers append to the tail and independent consumer groups track their own read offsets.'
        }
      },

      intern: {
        headline: 'Topics, Partitions, Offsets & Consumer Groups',
        analogy:
          'Think of a Kafka Topic as a database table, a Partition as an ordered shard of that table, and an Offset as an auto-incrementing row ID within that shard.',
        sections: [
          {
            title: 'The Ordering Guarantee (Most Tested Concept)',
            bullets: [
              'Kafka ONLY guarantees strict ordering WITHIN a single partition — NOT across the entire topic.',
              'To keep all events for the same entity in order (e.g., `OrderCreated` → `OrderPaid` → `OrderShipped`), producers pass a Partition Key (e.g., `key = order_id`).',
              'Kafka computes `hash(key) % num_partitions` so all events with the same `order_id` always land in the same partition.'
            ]
          },
          {
            title: 'Consumer Groups: Both Pub/Sub and Queue in One Model',
            bullets: [
              'Within ONE Consumer Group: Each partition is assigned to at most ONE consumer instance. This gives you competing-consumer parallelism.',
              'Across MULTIPLE Consumer Groups: Every group gets its own copy of all messages (e.g., `fraud-group` and `analytics-group` both read the full `payments` topic independently).',
              'Max Parallelism Rule: If a topic has 12 partitions and your consumer group has 15 consumers, 3 consumers will sit completely idle! Parallelism is capped by partition count.'
            ]
          }
        ],
        code: `// Kafka Producer & Consumer Group Pseudocode (Intern Level)
// 1. Producer: key guarantees ordering per userId
await producer.send({
  topic: 'order-events',
  messages: [
    { key: order.userId, value: JSON.stringify(order) }
  ]
});

// 2. Consumer: joins a group and commits offsets after processing
await consumer.subscribe({ topic: 'order-events' });
await consumer.run({
  autoCommit: false,
  eachMessage: async ({ topic, partition, message }) => {
    await handleOrder(JSON.parse(message.value.toString()));
    // Commit next offset (offset + 1) ONLY after work succeeds
    await consumer.commitOffsets([{
      topic, partition, offset: String(Number(message.offset) + 1)
    }]);
  }
});`,
        callout: {
          type: 'ddia',
          title: 'Why Disk Can Be Faster Than Random RAM',
          text: 'Kafka stores everything on disk, yet hits millions of messages/sec. How? Sequential disk appends are nearly as fast as RAM, Linux Page Cache serves hot reads directly from OS memory without JVM GC overhead, and `sendfile()` zero-copy streams bytes straight from page cache to the network card.'
        }
      },

      junior: {
        headline: 'Producer ACKs, Replication (ISR), Retention & Log Compaction',
        analogy:
          'When you write a check, do you walk away after signing it (`acks=0`), after the teller takes it (`acks=1`), or after the bank manager confirms it is stamped in three backup vaults (`acks=all`)?',
        sections: [
          {
            title: 'Replication & In-Sync Replicas (ISR)',
            bullets: [
              'Every partition has 1 Leader broker (handles all reads and writes) and N-1 Follower brokers (e.g., Replication Factor = 3).',
              'Followers continuously fetch new records from the leader. Followers caught up within `replica.lag.time.max.ms` belong to the In-Sync Replicas (ISR) set.',
              'If the Leader crashes, Kafka elects a new Leader from the ISR so zero committed data is lost.'
            ]
          },
          {
            title: 'Producer Durability Settings (`acks` & `min.insync.replicas`)',
            bullets: [
              '`acks=0`: Fire-and-forget. Lowest latency, high risk of data loss (good for noisy metrics/logs).',
              '`acks=1`: Leader writes to its local log and ACKs. If leader crashes before followers replicate, message is lost.',
              '`acks=all` (or `-1`) + `min.insync.replicas=2` (with RF=3): Leader waits until at least 2 ISR brokers confirm the write. Survives 1 broker failure with zero data loss and still accepts writes!'
            ]
          },
          {
            title: 'Time Retention vs Log Compaction',
            bullets: [
              'Time/Size Retention (Default): Delete old log segments after e.g. 7 days or 1 TB per partition.',
              'Log Compaction (`cleanup.policy=compact`): Kafka periodically removes older records with the same key, retaining at least the latest value per key. Turns a Kafka topic into a durable, replayable key-value changelog (ideal for CDC and state rebuilds).'
            ]
          }
        ],
        callout: {
          type: 'warn',
          title: 'Never Set `unclean.leader.election.enable=true` for Critical Data',
          text: 'If all ISR brokers die, unclean leader election lets an out-of-sync follower become leader — preserving availability at the cost of permanently truncating committed messages and violating durability.'
        }
      },

      senior: {
        headline: 'Zero-Copy Physics, Rebalancing Storms, Hot Partitions & Schema Evolution',
        analogy:
          'Running Kafka at scale is about respecting physical bottlenecks: network batching, partition skew, and consumer rebalance pauses that can freeze processing across hundreds of pods.',
        sections: [
          {
            title: 'How Kafka Achieves Insane Throughput',
            bullets: [
              'Batching & Compression: Producers buffer records (`linger.ms`, `batch.size`) and compress entire batches (LZ4/Zstd) before sending — amortizing network and disk overhead.',
              'OS Page Cache: Kafka avoids caching messages in the JVM heap (avoiding multi-second GC pauses) and relies on Linux’s Page Cache.',
              'Zero-Copy (`sendfile` syscall): Normal read-then-send copies bytes 4 times (Disk → Kernel → User App → Socket Buffer → NIC). `sendfile` copies directly from Kernel Page Cache → NIC via DMA (2 copies, zero user-space context switches).'
            ]
          },
          {
            title: 'Consumer Rebalancing & Cooperative Sticky Assignor',
            body: 'Whenever a consumer joins, crashes, or takes longer than `max.poll.interval.ms` to process a batch, Kafka triggers a rebalance. Legacy "Eager Rebalance" revokes ALL partitions from ALL consumers (stop-the-world pause). Modern Kafka uses Incremental Cooperative Rebalancing (`CooperativeStickyAssignor`) + Static Group Membership (`group.instance.id`) so only moved partitions pause and rolling deploys do not trigger rebalance storms.'
          },
          {
            title: 'Hot Partitions & Schema Registry',
            bullets: [
              'Hot Partition (Skew): Partitioning by `country` or `tenant_id` when 1 celebrity or mega-tenant drives 60% of traffic overloads 1 broker and 1 consumer while other partitions sit idle. Fix: add a random salt (`tenant_id#0..N`) if strict per-tenant ordering is not needed, or isolate mega-tenants onto dedicated topics.',
              'Schema Registry (Avro / Protobuf): Kafka treats bytes as opaque. Without a Schema Registry enforcing backward/forward compatibility, one producer renaming a JSON field breaks 15 downstream consumers simultaneously.'
            ]
          }
        ],
        code: `// High-Durability, High-Throughput Kafka Producer Config (Senior Level)
const producerConfig = {
  acks: 'all',                     // Wait for all ISR replicas
  enableIdempotence: true,         // Prevents duplicates on producer retry (PID + SeqNum)
  maxInFlightRequestsPerConnection: 5, // Safe with idempotence enabled
  lingerMs: 10,                    // Wait up to 10ms to form larger batches
  batchSize: 65536,                // 64 KB batch size
  compressionType: 'lz4',          // Fast compression cuts network & disk I/O 3-5x
  retries: Number.MAX_SAFE_INTEGER // Rely on delivery.timeout.ms
};`,
        callout: {
          type: 'ddia',
          title: 'DDIA Ch. 11: Logs as the Source of Truth',
          text: 'Martin Kleppmann emphasizes that a partitioned log decouples writes from derived views: Search indexes (Elasticsearch), caches (Redis), and analytics warehouses can all subscribe to the same ordered log and stay consistent without fragile dual writes.'
        }
      },

      staff: {
        headline: 'KRaft Consensus, Tiered Storage, Multi-Region Mirroring & Partition Limits',
        analogy:
          'At Staff scale, Kafka is a multi-petabyte backbone spanning availability zones and regions, where ZooKeeper bottlenecks, broker recovery times, and cross-AZ network egress bills dominate architectural decisions.',
        sections: [
          {
            title: 'From ZooKeeper to KRaft (KIP-500)',
            body: 'Historically, Kafka relied on Apache ZooKeeper for cluster metadata, controller election, and topic configs — creating two distributed systems to operate and capping clusters around ~200k partitions because controller failover took minutes. Modern Kafka replaces ZooKeeper with KRaft (Kafka Raft), storing metadata inside an internal Raft-replicated topic. Controller failover drops from minutes to milliseconds and clusters scale to millions of partitions.'
          },
          {
            title: 'Tiered Storage & Cloud-Native Logs (KIP-405 / WarpStream / Redpanda)',
            bullets: [
              'Traditional Kafka couples compute (brokers) and storage (local EBS/NVMe disks). Keeping 90 days of retention bloats broker disks and makes broker replacement/rebalancing painfully slow (terabytes of data copied over the network).',
              'Tiered Storage offloads closed log segments automatically to cheap object storage (S3/GCS), keeping only the hot tail on local NVMe. Broker recovery becomes near-instant and infinite retention becomes cheap.',
              'Cross-AZ Egress Economics: Replicating 1 GB/s across 3 AWS AZs costs ~$100k+/month in cross-AZ transfer fees! Follower Fetching (KIP-392) lets consumers read from their local-AZ follower replica to slash cross-AZ egress.'
            ]
          },
          {
            title: 'Multi-Region Kafka (Active-Passive vs Active-Active)',
            body: 'Stretching a single synchronous Kafka cluster across continents adds 150 ms latency to every `acks=all` produce. Instead, run regional clusters and replicate asynchronously using MirrorMaker 2 (MM2) or Cluster Linking. Beware: offsets are NOT identical across mirrored clusters, so consumer failover requires offset translation (`RemoteClusterUtils`).'
          }
        ],
        callout: {
          type: 'tip',
          title: 'Partition Count Is Hard to Shrink (Staff Signal)',
          text: 'Increasing partitions on a keyed topic changes `hash(key) % N`, breaking key-to-partition affinity for in-flight stateful consumers! Always over-provision partitions slightly upfront (e.g., 12, 24, or 60 — numbers divisible by many factors) based on peak target throughput, while keeping per-broker partition counts healthy (< 4,000 per broker).'
        }
      }
    },

    designPattern: {
      patternName: 'Partitioned Append-Only Commit Log (Event Backbone) Pattern',
      category: 'Event-Driven & Derived Data Architecture Pattern',
      context:
        'Multiple microservices, search indexes, caches, and analytics pipelines need to react to the same high-throughput stream of business events with ordering guarantees, fault tolerance, and the ability to replay historical data.',
      problem:
        'How do you broadcast millions of events per second to many independent consumers without coupling producers to consumers, losing data on node crashes, or running out of RAM?',
      forces: [
        'Ordering vs. Parallelism: Strict global ordering limits throughput to 1 node; partitioning by key scales horizontally while preserving per-entity order.',
        'Durability vs. Latency: Waiting for `acks=all` across ISR adds network RTTs but guarantees zero data loss.',
        'Retention Cost vs. Replayability: Longer disk retention enables historical reprocessing but increases storage and recovery time (mitigated by tiered storage).'
      ],
      solution:
        'Adopt a partitioned, replicated distributed log (Apache Kafka / Redpanda / Pulsar) with keyed partitions, ISR replication (`RF=3`, `min.insync.replicas=2`, `acks=all`), independent Consumer Groups, Schema Registry enforcement, and optional log compaction or tiered S3 storage.',
      consequences: {
        benefits: [
          'True pub/sub + queue hybrid: Add new consumers anytime without touching producers.',
          'Replayability: Fix a bug in a consumer, reset offsets, and reprocess the last 7 days cleanly.',
          'Massive throughput: Sequential disk I/O + page cache + zero-copy reaches GB/sec per cluster.'
        ],
        liabilities: [
          'No per-message ACK/NACK: Committing offset 100 implicitly commits 0–99; poison pills require explicit retry topics + DLQ topics.',
          'Operational weight: Requires monitoring consumer lag, under-replicated partitions (URP), and rebalance stability.',
          'Partition key lock-in: Changing partition counts breaks key ordering affinity.'
        ]
      },
      antiPatterns: [
        {
          name: 'Using Kafka as a Random-Access Database',
          desc: 'Trying to query arbitrary keys directly from a Kafka topic; Kafka only supports sequential offset scans (build a materialized view or use Kafka Streams state stores instead).'
        },
        {
          name: 'Unbounded Partition Explosion',
          desc: 'Creating 10,000 partitions for a low-volume topic wastes file handles, memory buffers, and slows leader election.'
        },
        {
          name: 'Auto-Commit Enabled with Async Processing',
          desc: 'Leaving `enable.auto.commit=true` commits offsets on a timer before work finishes — silently losing events on crash.'
        }
      ],
      realWorldExamples: [
        'LinkedIn: Created Kafka; processes over 7 trillion messages per day across activity tracking, metrics, and CDC pipelines.',
        'Uber: Uses Kafka as the central event backbone for real-time trip events, surge pricing, fraud detection, and ETA pipelines.',
        'Netflix: Keystone Data Pipeline ingests trillions of playback and telemetry events daily via Kafka into Flink and Iceberg.'
      ]
    },

    simulatorPatterns: [
      {
        id: 'keyed-partitioning',
        name: 'Keyed Partitioning & Consumer Group',
        bestFor: 'Ordered entity streams (orders, user state, bank ledgers)',
        nodes: {
          app: 'Producers (key = orderId)',
          cache: 'Kafka Topic (N Partitions)',
          db: 'Consumer Group (≤ N pods)'
        },
        steps: [
          'Producer hashes `orderId` to pick Partition P (`hash(key) % N`) and appends record to leader.',
          'Leader replicates record to ISR followers; returns ACK once `min.insync.replicas` confirm.',
          'Exactly one consumer in the group owns Partition P and reads offsets sequentially (100 → 101 → 102).',
          'Consumer commits offset 103 to `__consumer_offsets` after processing succeeds.'
        ],
        tradeoff: 'Strict per-key ordering + horizontal scale up to N consumers. Downside: hot keys can skew one partition.'
      },
      {
        id: 'multi-group-fanout',
        name: 'Multi-Consumer-Group Event Backbone',
        bestFor: 'Feeding Search, Cache, Fraud, and Data Lake from one stream',
        nodes: {
          app: 'Domain Service (Single Write)',
          cache: 'Kafka Log (7-Day Retention)',
          db: 'Independent Consumer Groups'
        },
        steps: [
          'Checkout service appends `OrderCompleted` once to the `orders` topic.',
          '`fraud-group` reads at offset 90,000 in real time (< 50 ms lag).',
          '`warehouse-group` batches reads every 5 minutes into Snowflake/Iceberg.',
          'A newly deployed `ml-group` starts from offset 0 to backfill 7 days of training data.'
        ],
        tradeoff: 'Zero producer coupling and full replayability. Downside: schema changes must be strictly backward-compatible.'
      },
      {
        id: 'log-compaction',
        name: 'Log-Compacted Changelog Topic',
        bestFor: 'Distributing latest entity snapshots (configs, user profiles, CDC)',
        nodes: {
          app: 'DB / CDC Producer',
          cache: 'Compacted Kafka Topic',
          db: 'Stateful Services / Caches'
        },
        steps: [
          'Producer writes updates keyed by `userId`: `(u1: v1)`, `(u2: v1)`, `(u1: v2)`.',
          'Background log cleaner compacts older segments, discarding `(u1: v1)` and keeping `(u1: v2)`.',
          'Deletions are represented as Tombstone records `(u1: null)` retained briefly then purged.',
          'A fresh service boots up, reads from offset 0, and rebuilds the complete current state in memory.'
        ],
        tradeoff: 'Bounded storage proportional to unique keys + full state recovery. Downside: loses intermediate historical transitions after compaction.'
      }
    ],

    tradeoffMatrix: [
      {
        strategy: 'acks=0 (Fire & Forget)',
        readLatency: '5–15 ms',
        writeLatency: '< 1 ms',
        consistency: 'At-most-once (drops on error)',
        durability: 'Low (no broker confirmation)',
        bestUseCase: 'High-volume clickstreams, non-critical metrics'
      },
      {
        strategy: 'acks=1 (Leader Only)',
        readLatency: '5–15 ms',
        writeLatency: '2–5 ms',
        consistency: 'At-least-once (loss on leader crash)',
        durability: 'Medium (1 broker disk)',
        bestUseCase: 'General logs where rare data loss is tolerable'
      },
      {
        strategy: 'acks=all + min.isr=2 (RF=3)',
        readLatency: '5–15 ms',
        writeLatency: '5–15 ms',
        consistency: 'Strong durability + idempotence',
        durability: 'High (survives 1 broker crash)',
        bestUseCase: 'Payments, orders, CDC, mission-critical events'
      },
      {
        strategy: 'Kafka vs SQS/RabbitMQ',
        readLatency: 'Low (sequential page cache)',
        writeLatency: 'Low (batched appends)',
        consistency: 'Per-partition order + replayable',
        durability: 'High (replicated disk log)',
        bestUseCase: 'Multi-consumer event streams & stream processing'
      }
    ],

    capacityMath: {
      scenario: 'Interview Sizing Example: Clickstream & Order Event Cluster (200k msgs/sec, 7-Day Retention)',
      steps: [
        '1. Raw Ingress Rate: 200,000 msgs/sec × 1 KB avg payload = 200 MB/sec.',
        '2. Daily & 7-Day Storage (Raw): 200 MB/sec × 86,400 sec/day ≈ 17.3 TB/day → 7 days = 121 TB.',
        '3. Replication & Compression: With RF=3 (3x) and LZ4 compression (~0.5x): 121 TB × 3 × 0.5 ≈ 181.5 TB total cluster disk.',
        '4. Broker Count: Provision brokers with 16 TB usable NVMe each (keep < 70% full → ~11 TB usable) → 181.5 / 11 ≈ 17 brokers (provision 18–21 brokers across 3 AZs for headroom).',
        '5. Partition Count: Target ~10 MB/sec per partition max for easy consumer scaling → 200 MB/sec / 10 MB/sec = 20 partitions minimum; pick 36 or 48 partitions for clean multi-consumer divisibility.'
      ]
    },

    interviewPlaybook: {
      scripts: [
        {
          level: 'Junior Bar',
          prompt: 'Why would you choose Kafka over RabbitMQ or SQS for an order event pipeline?',
          answer:
            '"Because multiple downstream teams — Billing, Search, Fraud, and Analytics — all need the same `OrderPlaced` stream at their own pace. Kafka’s append-only log retains events for days and lets each Consumer Group track its own offset, so we can replay events or add new consumers later without changing the Order Service."'
        },
        {
          level: 'Senior Bar',
          prompt: 'How do you guarantee zero data loss and preserve per-order event ordering in Kafka?',
          answer:
            '"I partition by `order_id` so all events for one order land in the same partition in strict order. For durability, I configure Replication Factor = 3, `min.insync.replicas = 2`, producer `acks = all`, `enable.idempotence = true`, and disable unclean leader election. On the consumer side, I disable auto-commit and commit offsets only after idempotent persistence."'
        },
        {
          level: 'Staff Bar',
          prompt: 'Our Kafka consumer group stalls for 45 seconds during every Kubernetes rolling deploy, and cross-AZ egress is costing $80k/month. How do you fix both?',
          answer:
            '"The 45-second stall is an Eager Rebalance storm. I switch to `CooperativeStickyAssignor` with static group membership (`group.instance.id`) and tune `session.timeout.ms` so rolling restarts don’t revoke partitions unnecessarily. For the $80k cross-AZ bill, I enable Rack-Aware Follower Fetching (KIP-392) so consumers read from their local-AZ broker replica, and evaluate Tiered Storage (S3) to shrink local EBS volumes and speed up broker recovery."'
        }
      ],
      traps: [
        {
          question: 'Trap 1: "We have 10 partitions and 20 consumer pods — why are 10 pods doing nothing?"',
          answer:
            'Within a single Consumer Group, each partition can be assigned to at most ONE consumer to preserve partition ordering. Any consumers beyond the partition count sit completely idle as hot standbys.'
        },
        {
          question: 'Trap 2: "If a single message in Partition 3 fails, can Kafka skip it and ACK messages 4, 5, and 6?"',
          answer:
            'No! Kafka tracks a single sequential offset pointer per partition per consumer group. Committing offset 6 implicitly commits 3, 4, and 5. To handle poison pills without blocking the partition, route failed messages to a dedicated retry topic or Dead Letter Topic (DLT) and advance the offset.'
        },
        {
          question: 'Trap 3: "Kafka writes everything to disk, so shouldn’t Redis Streams always be faster?"',
          answer:
            'Not necessarily at scale. Kafka’s sequential disk appends + Linux Page Cache + `sendfile()` zero-copy saturate 10+ Gbps NICs at a fraction of DRAM cost, while supporting terabytes of durable retention that would OOM Redis.'
        }
      ]
    },

    githubRepos: [
      {
        name: 'apache/kafka',
        url: 'https://github.com/apache/kafka',
        tag: 'Core Engine',
        description: 'Official Apache Kafka repository — distributed event streaming platform, KRaft consensus, and Kafka Streams.'
      },
      {
        name: 'redpanda-data/redpanda',
        url: 'https://github.com/redpanda-data/redpanda',
        tag: 'C++ / Seastar',
        description: 'Kafka-API-compatible streaming engine written in C++ (thread-per-core, no JVM, built-in Raft & tiered storage).'
      },
      {
        name: 'confluentinc/examples',
        url: 'https://github.com/confluentinc/examples',
        tag: 'Patterns & Code',
        description: 'Production-ready Kafka, Schema Registry, CDC, and stream processing reference architectures.'
      }
    ],

    drills: [
      {
        id: 'kafka-drill-1',
        difficulty: 'Junior → Senior',
        title: 'Drill 1: Fix a Hot Partition in an IoT Telemetry Topic',
        prompt:
          'You partition a 24-partition `device-telemetry` topic by `customer_id`. One huge enterprise customer owns 70% of all IoT devices. Partition 7 lags by 40 minutes while the other 23 partitions have 0 lag. How do you fix it?',
        hints: [
          'Do you actually need strict ordering across ALL of that customer’s 500,000 devices, or only per device?',
          'What happens if you change the partition key?'
        ],
        solution:
          '1. Change the partition key from `customer_id` to `device_id` (or `customer_id:device_id`). Ordering is preserved per device while spreading the huge customer evenly across all 24 partitions.\n2. If you truly need customer-level aggregation later, do a two-stage aggregation (partial per-partition aggregate → repartition by `customer_id`).\n3. Alternatively, isolate whale tenants onto dedicated topics.'
      },
      {
        id: 'kafka-drill-2',
        difficulty: 'Senior',
        title: 'Drill 2: Diagnose a Consumer Rebalance Loop ("Poison Rebalance")',
        prompt:
          'Your consumer group processes batches of 500 records (`max.poll.records=500`). Each record takes 1 second to call an external ML model. Every 5 minutes, consumers get kicked out of the group, partitions rebalance, and the same 500 messages get reprocessed forever. Why?',
        hints: [
          '500 records × 1 second = 500 seconds (> 8 minutes).',
          'Check Kafka’s default `max.poll.interval.ms` (300,000 ms = 5 minutes).'
        ],
        solution:
          '1. Root cause: Processing 500 records takes 500s, exceeding `max.poll.interval.ms` (300s). The broker assumes the consumer is stuck, kicks it out, and reassigns the partition before offsets are committed.\n2. Fix: Lower `max.poll.records` to e.g. 20–50 so every batch finishes well within `max.poll.interval.ms`, OR parallelize I/O calls within the batch (preserving per-key order), OR increase `max.poll.interval.ms` if slow batches are expected.'
      },
      {
        id: 'kafka-drill-3',
        difficulty: 'Staff',
        title: 'Drill 3: Design Non-Blocking Retries + DLQ on Kafka',
        prompt:
          'Unlike SQS, Kafka has no per-message visibility timeout. If message offset #500 fails due to a transient downstream 503, how do you retry it after 1 minute and 5 minutes without blocking offsets #501–#10,000 in that partition?',
        hints: [
          'What if you publish failed messages to separate retry topics?',
          'What happens to per-key ordering when you do this?'
        ],
        solution:
          '1. Use Uber’s Non-Blocking Retry Topic pattern: Main topic → `retry-1m` topic → `retry-5m` topic → `dlq` topic.\n2. On transient failure, the main consumer produces the event (with failure metadata & `execute_after` timestamp) to `retry-1m` and immediately commits offset #500 so #501+ are unblocked.\n3. A separate consumer on `retry-1m` pauses until `now >= execute_after`, retries, and escalates to `retry-5m` or `dlq` on failure.\n4. Tradeoff: Breaks strict per-key ordering for the failed key while retrying (if strict per-key order is mandatory, you must block or use a per-key in-DB pending queue).'
      }
    ],

    ankiDeck: [
      {
        id: 'kafka-anki-1',
        level: 'Intern',
        tag: 'Must Remember · Ordering',
        front: 'What is Kafka’s exact ordering guarantee, and how do you keep events for one user in order?',
        back: 'Kafka guarantees strict ordering ONLY within a single partition, not across a topic. Pass `user_id` as the message key so `hash(key) % partitions` routes all of that user’s events to the same partition.'
      },
      {
        id: 'kafka-anki-2',
        level: 'Junior',
        tag: 'Must Remember · Durability',
        front: 'What combination of Kafka settings guarantees zero data loss when 1 broker crashes while staying available for writes?',
        back: 'Replication Factor = 3, `min.insync.replicas = 2`, producer `acks = all`, `enable.idempotence = true`, and `unclean.leader.election.enable = false`.'
      },
      {
        id: 'kafka-anki-3',
        level: 'Senior',
        tag: 'Must Remember · Performance',
        front: 'What are the 3 architectural reasons Kafka achieves millions of msgs/sec while persisting to disk?',
        back: '1. Sequential disk appends (no random seeks).\n2. OS Page Cache (avoids JVM heap & GC pauses).\n3. Zero-Copy `sendfile()` syscall + producer batching/compression.'
      },
      {
        id: 'kafka-anki-4',
        level: 'Senior',
        tag: 'Must Remember · Compaction',
        front: 'What does Kafka Log Compaction (`cleanup.policy=compact`) do?',
        back: 'It retains at least the latest value for every unique key in a partition (discarding older overwrites), turning a Kafka topic into a durable, replayable key-value snapshot log.'
      },
      {
        id: 'kafka-anki-5',
        level: 'Staff',
        tag: 'Must Remember · Modern Kafka',
        front: 'Why did Kafka replace ZooKeeper with KRaft (KIP-500)?',
        back: 'Eliminates managing a separate ZooKeeper cluster, cuts controller failover from minutes to milliseconds via Raft-replicated metadata, and scales clusters from ~200k to millions of partitions.'
      }
    ],

    quiz: [
      {
        id: 'kafka-q1',
        level: 'Intern',
        question: 'A Kafka topic has 8 partitions. You deploy a single Consumer Group with 12 consumer instances. How many consumers will actively read messages?',
        options: [
          'All 12 consumers share the 8 partitions equally',
          '8 consumers read 1 partition each; 4 consumers sit completely idle',
          'Only 1 leader consumer reads all 8 partitions',
          'Kafka automatically splits the topic into 12 partitions'
        ],
        correctIndex: 1,
        explanation: 'Within a single Consumer Group, each partition is assigned to at most one consumer. Consumers beyond the partition count remain idle as standbys.'
      },
      {
        id: 'kafka-q2',
        level: 'Junior',
        question: 'With Replication Factor = 3 and `min.insync.replicas = 2`, what happens if 2 of the 3 brokers for a partition go down and a producer sends with `acks = all`?',
        options: [
          'The remaining broker accepts the write anyway',
          'The write fails with `NotEnoughReplicasException` to preserve durability',
          'Kafka automatically drops `acks` to 1',
          'The message is silently discarded'
        ],
        correctIndex: 1,
        explanation: 'Only 1 ISR broker remains, which is below `min.insync.replicas = 2`. Kafka rejects `acks = all` writes (trading availability for consistency/durability — CP behavior).'
      },
      {
        id: 'kafka-q3',
        level: 'Senior',
        question: 'How does Linux `sendfile()` (zero-copy) speed up Kafka brokers serving consumers?',
        options: [
          'It compresses JSON into Protobuf inside the NIC',
          'It bypasses disk persistence completely',
          'It transfers bytes directly from the kernel Page Cache to the network socket without copying into JVM user space',
          'It encrypts messages using GPU acceleration'
        ],
        correctIndex: 2,
        explanation: 'Zero-copy eliminates redundant copies between kernel space and JVM user space and avoids CPU context switches, allowing Kafka to saturate network interfaces.'
      },
      {
        id: 'kafka-q4',
        level: 'Staff',
        question: 'You increase a keyed Kafka topic from 12 to 24 partitions while stateful consumers are running. What critical issue does this cause?',
        options: [
          'All existing messages are deleted',
          'New messages for existing keys hash to different partitions (`hash(key) % 24`), breaking per-key ordering with older unconsumed messages',
          'Kafka brokers must be restarted one by one',
          'Log compaction stops working permanently'
        ],
        correctIndex: 1,
        explanation: 'Changing partition count changes the modulo hash mapping. New events for `user_42` may land on Partition 19 while older events for `user_42` are still being processed on Partition 7, violating per-key ordering.'
      }
    ],

    ste100: {
      definedTerms: [
        { term: 'Event Log', definition: 'An append-only, immutable sequence of records stored sequentially on disk.' },
        { term: 'Topic', definition: 'A named stream of related events in Kafka.' },
        { term: 'Partition', definition: 'An ordered, append-only shard within a topic.' },
        { term: 'Offset', definition: 'A sequential integer ID that identifies one record inside a partition.' },
        { term: 'Consumer Group', definition: 'A set of consumers that share topic partitions and track one group offset per partition.' },
        { term: 'ISR (In-Sync Replicas)', definition: 'The set of follower brokers that stay caught up with the partition leader.' },
        { term: 'Log Compaction', definition: 'A background cleanup process that keeps only the latest value for each key.' }
      ],
      pass1: {
        title: 'Core Function of a Distributed Event Log',
        summary: 'Kafka stores events in an append-only disk log. Independent consumer groups read the same stream at their own pace.',
        sections: [
          {
            heading: 'Why You Use an Event Log',
            text: 'Traditional queues delete messages after consumption. Kafka keeps records on disk for a retention period. Multiple services read the same events and replay past data when needed.'
          },
          {
            heading: 'Basic Produce and Consume Procedure',
            steps: [
              'The producer attaches a partition key such as order ID to the event.',
              'The producer hashes the key to choose one partition.',
              'The partition leader appends the event to its disk log.',
              'One consumer in the consumer group reads records in offset order.',
              'The consumer processes the record and commits the next offset.'
            ]
          },
          {
            heading: 'Core Rules',
            rules: [
              'Kafka guarantees strict event order only within a single partition.',
              'Assign at most one consumer per partition inside one consumer group.',
              'Sequential disk writes, OS page cache, and zero-copy transfer give Kafka high throughput.'
            ]
          }
        ]
      },
      pass2: {
        title: 'Durability, Replication, and Consumer Stability',
        summary: 'Configure replication to prevent data loss on broker crashes. Prevent rebalance storms and hot partitions in production.',
        sections: [
          {
            heading: 'Durability Configuration Rules',
            rules: [
              'Set Replication Factor to 3 across separate availability zones.',
              'Set min.insync.replicas to 2 and producer acks to all for critical events.',
              'Enable producer idempotence and disable unclean leader election.',
              'Disable consumer auto-commit and commit offsets only after processing succeeds.'
            ]
          },
          {
            heading: 'Poison Pill Handling Procedure',
            steps: [
              'Detect a failing message during consumer processing.',
              'Publish the failed message to a separate retry topic or dead letter topic.',
              'Commit the current partition offset so healthy messages continue.',
              'Process retry topics with delayed consumers.'
            ]
          },
          {
            heading: 'Common Production Hazards',
            rules: [
              'Hot Partition: One popular key overloads a single partition. Choose a finer-grained key such as device ID.',
              'Rebalance Loop: Processing a batch takes longer than max.poll.interval.ms. Reduce max.poll.records.',
              'Partition Count Change: Increasing partitions changes key hashing and breaks per-key order for active keys.'
            ]
          }
        ]
      },
      pass3: {
        title: 'Interview Design and Sizing Procedure',
        summary: 'Justify Kafka over a simple queue with replay and multi-consumer needs. Size storage, brokers, and partitions with clear math.',
        sections: [
          {
            heading: 'Whiteboard Checklist',
            steps: [
              'Calculate raw ingress rate by multiplying events per second by average message size.',
              'Multiply daily ingress by retention days, replication factor, and compression ratio.',
              'Size broker count so every broker disk stays below 70% capacity.',
              'Choose partition count from target throughput per partition and future consumer parallelism.',
              'Define the partition key and durability settings explicitly.'
            ]
          },
          {
            heading: 'Clear Tradeoff Statements',
            rules: [
              'State the ordering boundary: "Partition by order ID to preserve per-order sequence while scaling horizontally."',
              'State the durability tradeoff: "Use acks=all with min.insync.replicas=2 to trade a few milliseconds for zero data loss."',
              'State the compaction use case: "Use log compaction for changelog topics that store the latest entity state."'
            ]
          }
        ]
      },
      pass4: {
        title: 'Large-Scale Operations and Cost Control',
        summary: 'Control rebalance pauses, cross-AZ network costs, and metadata scaling in large Kafka deployments.',
        sections: [
          {
            heading: 'Operational Stability Rules',
            rules: [
              'Use CooperativeStickyAssignor and static group membership to avoid stop-the-world rebalances during rolling deploys.',
              'Enable KRaft consensus to remove ZooKeeper and scale metadata to millions of partitions.',
              'Enforce backward-compatible event schemas through a Schema Registry.'
            ]
          },
          {
            heading: 'Cost and Storage Controls',
            rules: [
              'Enable rack-aware follower fetching so consumers read from local availability zones and cut cross-AZ egress cost.',
              'Use tiered storage on object storage to keep long retention cheap and speed up broker recovery.'
            ]
          },
          {
            heading: 'When Not to Use Kafka',
            rules: [
              'Do not query Kafka as a random-access key-value database.',
              'Use a simple task queue when you need per-message visibility timeouts and do not need event replay.'
            ]
          }
        ]
      }
    }
  },

  'cdc-outbox': {
    id: 'cdc-outbox',
    category: '6. Async Systems, Streams & Pipelines',
    title: 'Change Data Capture (CDC) & Transactional Outbox',
    subtitle:
      'Eliminating the dreaded dual-write problem forever — keeping databases, caches, search indexes, and event streams atomically in sync using WAL tailing (Debezium) and the Outbox Pattern.',
    readingTime: '22 min',
    sources: [
      'DDIA Ch. 11 — Keeping Systems in Sync & Change Data Capture',
      'DDIA Ch. 12 — The Future of Data Systems (Unbundling Databases)',
      'Chris Richardson — Microservices Patterns (Transactional Outbox)'
    ],
    goals: [
      {
        label: 'Understand',
        text: 'Why writing to a database AND publishing to Kafka/Redis in application code (dual writes) inevitably leads to silent data corruption.'
      },
      {
        label: 'Talk Tradeoffs',
        text: 'Compare Log-Based CDC (Debezium) vs Transactional Outbox (polling vs WAL tailing) vs Dual Writes vs Two-Phase Commit (2PC).'
      },
      {
        label: 'Pass Interviews',
        text: 'Architect an atomic DB-to-Event pipeline with initial consistent snapshots, schema evolution, and downstream idempotency.'
      },
      {
        label: 'Apply in Production',
        text: 'Operate Debezium safely: prevent Postgres WAL disk bloat from stale replication slots, handle DDL changes, and design outbox cleanup.'
      }
    ],

    levels: {
      layman: {
        headline: 'Read the Official Receipt Tape Instead of Writing Everything Twice',
        analogy:
          'Imagine a cashier who rings up a sale in the cash register AND tries to manually text the warehouse to ship the item. If the cashier’s phone dies right after ringing up the sale, the customer paid but the warehouse never ships the item. Worse, if two cashiers text at the same time, the warehouse might receive texts out of order. Instead, what if a scanner automatically reads the cash register’s official printed receipt tape and forwards every line to the warehouse? Now the register is the single source of truth — nothing is ever missed or out of order.',
        sections: [
          {
            title: 'The Dual-Write Problem (Why "Write to Both" Fails)',
            body: 'Modern apps rarely have just one datastore. An e-commerce site stores products in Postgres, indexes them in Elasticsearch for search, caches them in Redis, and streams them to Kafka for analytics. If your app code tries to update Postgres and then call Kafka/Elasticsearch separately, a crash or network blip in between leaves your systems permanently out of sync.'
          },
          {
            title: 'Two Battle-Tested Fixes',
            bullets: [
              'Change Data Capture (CDC): Attach a reader directly to the database’s internal transaction log (the "receipt tape"). Every committed INSERT, UPDATE, or DELETE automatically becomes an event in Kafka.',
              'Transactional Outbox: In the exact same database transaction where you save an Order, you also insert a row into an `outbox_events` table. Because both writes share one ACID transaction, either both commit or neither commits.'
            ]
          }
        ],
        callout: {
          type: 'tip',
          title: 'One-Sentence Mental Model',
          text: 'Never write to two different systems from your app and hope both succeed — write atomically to ONE database, and derive every other system from its commit log.'
        }
      },

      intern: {
        headline: 'Why Dual Writes Break & How Transactional Outbox Works',
        analogy:
          'A database transaction is an all-or-nothing envelope. Putting your domain row (`orders`) and your event row (`outbox`) inside the same envelope guarantees they can never be torn apart by a crash.',
        sections: [
          {
            title: 'The Two Failure Modes of Application Dual Writes',
            bullets: [
              '1. Partial Failure (Crash in the Middle): `db.insert(order)` succeeds, then the server crashes or Kafka times out before `kafka.send(orderCreated)`. Result: Order exists in DB, but Billing and Shipping never hear about it.',
              '2. Race Condition (Out-of-Order Overwrites): Request A updates price to $10, Request B updates price to $20. Postgres commits A then B ($20). Due to network jitter, Elasticsearch receives B then A ($10). Now search shows $10 while checkout charges $20 — forever!'
            ]
          },
          {
            title: 'How the Transactional Outbox Pattern Works',
            bullets: [
              'Step 1: Start a single local ACID transaction (`BEGIN`).',
              'Step 2: `INSERT INTO orders (...)` and `INSERT INTO outbox (id, topic, payload) VALUES (...)`.',
              'Step 3: `COMMIT` — both rows appear atomically.',
              'Step 4: A background Relay process (polling or Debezium CDC) reads the `outbox` table, publishes each event to Kafka, and marks it published (or deletes it).'
            ]
          }
        ],
        code: `// Atomic Write via Transactional Outbox (Intern Level)
async function createOrder(order) {
  await db.transaction(async (tx) => {
    // 1. Business state mutation
    await tx.query(
      'INSERT INTO orders (id, user_id, total_cents) VALUES ($1, $2, $3)',
      [order.id, order.userId, order.totalCents]
    );

    // 2. Domain event written in the EXACT SAME ACID transaction
    await tx.query(
      'INSERT INTO outbox_events (id, aggregate_id, event_type, payload) VALUES ($1, $2, $3, $4)',
      [crypto.randomUUID(), order.id, 'OrderCreated', JSON.stringify(order)]
    );
  });
  // No direct Kafka call here! Relay/Debezium publishes asynchronously.
}`,
        callout: {
          type: 'ddia',
          title: 'At-Least-Once Guarantee of Outbox Relay',
          text: 'If the Outbox Relay publishes an event to Kafka and crashes right before marking the outbox row as `SENT`, it will publish that event again on restart. Therefore, downstream Kafka consumers MUST be idempotent.'
        }
      },

      junior: {
        headline: 'Polling Publisher vs Log-Based CDC (Debezium)',
        analogy:
          'Polling a database table every second with `SELECT * FROM orders WHERE updated_at > ?` is like repeatedly asking "Are we there yet?" — it misses deletes and loads the DB. Log-based CDC is like reading the driver’s GPS log directly with zero extra queries.',
        sections: [
          {
            title: 'Why Query-Based Polling CDC Has Major Flaws',
            bullets: [
              'Misses hard `DELETE`s (you are forced to use soft-delete `is_deleted` flags everywhere).',
              'Misses intermediate updates between polls (if a row changes A → B → C within 1 second, polling only sees C).',
              'Adds continuous `SELECT` query load to your primary OLTP database and requires an indexed `updated_at` column.'
            ]
          },
          {
            title: 'How Log-Based CDC (Debezium) Works',
            bullets: [
              'Every relational database already writes every committed change sequentially to a durability log: Postgres WAL (Logical Replication), MySQL Binlog, MongoDB Oplog.',
              'Debezium connects as a logical replica, streams raw row-level changes (`before`, `after`, `op: c/u/d`, `lsn`) in exact commit order with millisecond latency, and publishes them to Kafka topics.',
              'Zero extra `SELECT` load on the primary tables, captures hard deletes, and never misses intermediate states.'
            ]
          }
        ],
        callout: {
          type: 'warn',
          title: 'CDC Schema Coupling Warning',
          text: 'Streaming raw internal database tables (`orders`, `order_items`) directly to other teams couples every downstream service to your private database schema! If you rename a column, you break 10 teams. Combining Debezium + an Outbox table gives you BOTH log-based efficiency AND clean, versioned public domain events.'
        }
      },

      senior: {
        headline: 'Initial Snapshots, WAL Tailing + Outbox Hybrid, and Production Hazards',
        analogy:
          'Tailing a database WAL only shows changes starting from today. To sync a brand-new Elasticsearch cluster, you need a consistent photograph of the existing 500M rows seamlessly stitched to the live WAL stream without losing or duplicating rows.',
        sections: [
          {
            title: 'Consistent Initial Snapshots (DDIA Ch. 11 & DBLog)',
            body: 'If you keep only 7 days of WAL, a new derived index cannot rebuild from the beginning of time. Debezium solves this with a consistent snapshot: it opens a repeatable-read transaction, records the current WAL position (LSN / GTID), streams all existing rows chunk-by-chunk (incremental snapshot via Netflix’s DBLog algorithm to avoid locking tables for hours), and then seamlessly switches to streaming the WAL from that exact LSN.'
          },
          {
            title: 'The Gold Standard: Outbox Table + Debezium (Log-Tailing Outbox)',
            bullets: [
              'Instead of polling the `outbox_events` table every 100ms, point Debezium ONLY at `outbox_events` using the Outbox Event Router SMT (Single Message Transform).',
              'You get sub-50ms latency, zero polling queries, zero internal schema leakage (you control the exact event contract), AND you can immediately `DELETE` the outbox row right after `INSERT` (or truncate partitions) because Debezium reads the `INSERT` straight from the WAL!'
            ]
          },
          {
            title: 'Production Hazards You Must Know in Interviews',
            bullets: [
              'Postgres Replication Slot Disk Exhaustion: If Debezium crashes or stalls for hours, Postgres refuses to recycle WAL segments needed by the logical replication slot — rapidly filling the primary DB disk to 100% and crashing production! Mitigation: alert on slot lag bytes and set `max_slot_wal_keep_size` (Postgres 13+).',
              'Massive Bulk Updates (`UPDATE users SET tier = 1`): A single SQL migration updating 50M rows floods the WAL and Kafka with 50M CDC events, causing hours of downstream lag.',
              '2PC (XA Transactions) vs Outbox: Distributed 2PC across Postgres and Kafka is slow, blocks on coordinator failure, and unsupported by many brokers. Outbox + CDC achieves eventual atomicity without distributed locks.'
            ]
          }
        ],
        code: `// Debezium Outbox Event Router Config (JSON SMT Snippet)
{
  "connector.class": "io.debezium.connector.postgresql.PostgresConnector",
  "plugin.name": "pgoutput",
  "slot.name": "orders_outbox_slot",
  "table.include.list": "public.outbox_events",
  "transforms": "outbox",
  "transforms.outbox.type": "io.debezium.transforms.outbox.EventRouter",
  "transforms.outbox.route.by.field": "aggregate_type",
  "transforms.outbox.route.topic.replacement": "events.\${routedByValue}",
  "transforms.outbox.table.field.event.key": "aggregate_id",
  "transforms.outbox.table.field.event.payload": "payload"
}`,
        callout: {
          type: 'ddia',
          title: 'DDIA Ch. 11: CDC vs Event Sourcing',
          text: 'CDC works at the mutable state level (the app updates rows in place; CDC extracts row diffs). Event Sourcing stores immutable domain events as the primary log and derives current state from them. CDC is much easier to retrofit onto existing CRUD apps; Event Sourcing gives richer business intent.'
        }
      },

      staff: {
        headline: 'Unbundling the Database, Causal Ordering Across Shards & Read-Your-Writes',
        analogy:
          'Martin Kleppmann’s DDIA Ch. 12 thesis: instead of forcing one monolithic database to do OLTP, full-text search, caching, and analytics, treat the commit log + CDC as the unifying fabric that turns heterogeneous systems into one coherent, derived-data architecture.',
        sections: [
          {
            title: 'Handling Read-Your-Own-Writes with Asynchronous CDC',
            body: 'CDC introduces a small replication lag (typically 50–500 ms) between Postgres commit and Elasticsearch/Redis update. If a user edits their profile and immediately refreshes the page, reading from a lagging derived store breaks Read-Your-Own-Writes (RYOW).',
            bullets: [
              'Fix 1 (LSN / Version Fencing): Return the Postgres commit LSN (or monotonic `version`) in the write response. The client passes `min_version` on subsequent reads; if the cache/index is behind, either wait briefly or fall back to the primary DB.',
              'Fix 2 (Short-Lived Session Pinning): Route the writing user’s own reads to the primary DB for 2 seconds after a mutation while other users read from the derived cache/search index.'
            ]
          },
          {
            title: 'CDC Across Sharded Databases & Watermarkless Snapshots',
            body: 'When Postgres is sharded across 32 shards, each shard has an independent WAL — there is NO global total order across shards! Downstream consumers joining streams from multiple shards must either partition by the same shard key or use causal metadata (Lamport/Hybrid Logical Clocks) if cross-shard causality matters.'
          },
          {
            title: 'Zero-Downtime Database Migrations via CDC',
            body: 'Staff engineers use CDC to perform live zero-downtime migrations (e.g., splitting a monolith DB or migrating MySQL → CockroachDB): (1) Start CDC from Old DB → New DB, (2) Run incremental snapshot backfill, (3) Run continuous shadow-read parity verifier, (4) Dual-verify & cut over writes with minimal lock window.'
          }
        ],
        callout: {
          type: 'tip',
          title: 'The Outbox Table Cleanup Trap (Staff Signal)',
          text: 'If you insert 10,000 outbox rows/sec and run `DELETE FROM outbox_events WHERE sent = true`, Postgres autovacuum will choke on dead tuples. With Debezium WAL-tailing, either immediately delete in the same/next statement OR use daily time-partitioned outbox tables and `DROP TABLE outbox_2026_12_09` (instant O(1) metadata drop, zero vacuum overhead!).'
        }
      }
    },

    designPattern: {
      patternName: 'Transactional Outbox & Log-Based Change Data Capture (CDC) Pattern',
      category: 'Data Consistency & Derived-State Synchronization Pattern',
      context:
        'A service must update its primary OLTP database AND reliably propagate changes to external systems (Kafka, Elasticsearch, Redis, data lakes, or other microservices) without using slow distributed 2PC transactions.',
      problem:
        'How do you guarantee atomic consistency between a database mutation and an emitted event stream — preserving commit order and surviving crashes — without application-level dual-write bugs?',
      forces: [
        'Atomicity vs. Performance: Distributed 2PC locks resources across systems; local ACID transactions are fast and reliable.',
        'Schema Decoupling vs. Simplicity: Raw table CDC leaks internal DB schemas; Outbox tables add an extra write but enforce clean domain contracts.',
        'Latency vs. Primary DB Load: Polling queries tax OLTP CPUs; WAL tailing adds negligible overhead but requires replication slot management.'
      ],
      solution:
        'Commit domain state and an `outbox_events` row inside a single local ACID database transaction. Stream committed changes from the database WAL/binlog via Debezium into Kafka (using an Outbox Event Router SMT) so downstream consumers update caches, search indexes, and services in exact commit order with idempotent handlers.',
      consequences: {
        benefits: [
          '100% eliminates partial dual-write failures and out-of-order race conditions.',
          'Exact commit-order event propagation with sub-100ms latency.',
          'Enables zero-downtime DB migrations and effortless addition of new derived views.'
        ],
        liabilities: [
          'Eventual consistency window (tens to hundreds of milliseconds) between OLTP write and derived views.',
          'Operational responsibility for Debezium connectors, replication slot disk monitoring, and schema evolution.',
          'At-least-once delivery requires idempotent downstream consumers.'
        ]
      },
      antiPatterns: [
        {
          name: 'App-Level Dual Writes (`db.save(); kafka.send();`)',
          desc: 'Inevitably produces ghost records and permanent cache/index drift under crashes and concurrency.'
        },
        {
          name: 'Unmonitored Postgres Logical Replication Slots',
          desc: 'A stopped CDC connector retains WAL segments indefinitely until the primary database disk hits 100% and crashes.'
        },
        {
          name: 'Exposing Private Internal Tables as Public CDC Contracts',
          desc: 'Allows downstream teams to depend on internal columns, paralyzing future database refactoring.'
        }
      ],
      realWorldExamples: [
        'Netflix: Built DBLog (open-sourced watermark-based incremental CDC) to sync MySQL/Postgres to Elasticsearch, caches, and Iceberg without locking tables.',
        'Uber: Uses CDC pipelines from Schemaless/Docstore into Kafka to keep search, trip history, and analytics synchronized.',
        'Shopify: Uses Debezium/Maxwell binlog tailing from sharded MySQL pods to invalidate caches and feed real-time merchant analytics.'
      ]
    },

    simulatorPatterns: [
      {
        id: 'dual-write-failure',
        name: 'Anti-Pattern: App Dual Write (Why It Breaks)',
        bestFor: 'Understanding the exact race condition CDC eliminates',
        nodes: {
          app: 'API Server (2 Calls)',
          cache: 'Kafka / Elasticsearch',
          db: 'Primary Postgres'
        },
        steps: [
          'App commits `UPDATE products SET price=20` to Postgres.',
          'Before App calls `kafka.send()`, the container gets OOM-killed (or network times out).',
          'Postgres has price=20, but Kafka/Search still has price=10 permanently.',
          'Even without crashes, concurrent writes A and B can arrive at Search in reverse order (B then A).'
        ],
        tradeoff: 'Simple to code in 5 lines, but fundamentally broken under concurrency and crashes. Never use for critical derived state.'
      },
      {
        id: 'wal-cdc-debezium',
        name: 'Log-Based CDC (Debezium Tailing WAL)',
        bestFor: 'Syncing DB tables to Elasticsearch, Redis invalidation, or Data Lake',
        nodes: {
          app: 'App (Writes DB Only)',
          cache: 'Debezium → Kafka',
          db: 'Postgres WAL + Derived Views'
        },
        steps: [
          'App writes ONLY to Postgres in a normal local transaction.',
          'Postgres appends committed row changes sequentially to its Write-Ahead Log (WAL).',
          'Debezium tails the WAL via logical replication and publishes ordered change events to Kafka.',
          'Search/Cache consumers apply updates in exact commit order (idempotently).'
        ],
        tradeoff: 'Zero dual-write bugs, sub-100ms lag, captures hard deletes. Downside: exposes internal DB schema unless paired with Outbox.'
      },
      {
        id: 'transactional-outbox',
        name: 'Transactional Outbox + Debezium Router',
        bestFor: 'Clean microservice domain events with atomic guarantees',
        nodes: {
          app: 'App (Single ACID Tx)',
          cache: 'Outbox Table → Debezium',
          db: 'Domain Kafka Topics'
        },
        steps: [
          'App opens 1 Postgres transaction: `INSERT orders` + `INSERT outbox_events` + `COMMIT`.',
          'Debezium tails only the `outbox_events` table from WAL (zero polling load).',
          'Outbox SMT transforms the row into a clean versioned `OrderCreated` event routed to `events.orders`.',
          'Outbox table partitions are periodically dropped with O(1) cost and zero vacuum bloat.'
        ],
        tradeoff: 'Gold standard: atomic, fast, and clean public event contracts. Downside: adds one extra table write and Debezium operational setup.'
      }
    ],

    tradeoffMatrix: [
      {
        strategy: 'App-Level Dual Write',
        readLatency: 'N/A',
        writeLatency: 'High (2 network calls)',
        consistency: 'Broken (silent drift on crash/race)',
        durability: 'Low for derived stores',
        bestUseCase: 'Non-critical telemetry where drift is acceptable'
      },
      {
        strategy: 'Polling Outbox Relay',
        readLatency: '0.5–5s lag (poll interval)',
        writeLatency: 'Low (1 local DB tx)',
        consistency: 'Atomic, at-least-once',
        durability: 'High',
        bestUseCase: 'Small/medium services without Debezium infra'
      },
      {
        strategy: 'Log-Based CDC (Debezium)',
        readLatency: '20–100 ms lag',
        writeLatency: 'Lowest (1 local DB tx)',
        consistency: 'Exact WAL commit order',
        durability: 'High (WAL-backed)',
        bestUseCase: 'Search sync, cache invalidation, data lake ingestion'
      },
      {
        strategy: 'Outbox + Debezium SMT',
        readLatency: '20–100 ms lag',
        writeLatency: 'Low (1 local DB tx)',
        consistency: 'Atomic + clean domain contract',
        durability: 'High',
        bestUseCase: 'Production microservices event publishing (Gold Standard)'
      }
    ],

    capacityMath: {
      scenario: 'Interview Sizing Example: WAL Volume & Replication Slot Disk Budget for Debezium CDC',
      steps: [
        '1. Write Rate: 5,000 OLTP writes/sec (INSERT/UPDATE/DELETE) on `orders` + `outbox_events`.',
        '2. WAL Overhead per Write: Average WAL record (with full row image for logical decoding) ≈ 2 KB → 5,000 × 2 KB = 10 MB/sec of WAL.',
        '3. Hourly WAL Retention: 10 MB/sec × 3,600 sec = 36 GB/hour.',
        '4. Outage Safety Buffer: If Debezium goes down for 6 hours during an incident, Postgres retains 6 × 36 GB = 216 GB of unrecycled WAL.',
        '5. Guardrail Config: Provision at least 500 GB WAL headroom, alert at 20 GB lag (~30 min), and set `max_slot_wal_keep_size = 200GB` so a dead connector triggers a controlled resnapshot instead of crashing the primary DB disk.'
      ]
    },

    interviewPlaybook: {
      scripts: [
        {
          level: 'Junior Bar',
          prompt: 'How do we make sure that whenever an order is saved in Postgres, an `OrderCreated` event is always sent to Kafka?',
          answer:
            '"Calling `db.insert()` and `kafka.send()` separately is a dual write — if the app crashes in between, the event is lost. Instead, I use the Transactional Outbox pattern: write the order and an outbox event row in the same Postgres transaction, then have a relay worker publish outbox rows to Kafka."'
        },
        {
          level: 'Senior Bar',
          prompt: 'Polling the outbox table every 100ms is putting too much load on Postgres. How do we scale this cleanly?',
          answer:
            '"I replace the polling worker with Log-Based CDC using Debezium tailing Postgres WAL via logical replication (`pgoutput`) with the Outbox Event Router SMT. That removes all `SELECT` polling load, drops latency to ~50 ms, preserves exact commit order, and keeps our internal DB schema decoupled from downstream Kafka consumers."'
        },
        {
          level: 'Staff Bar',
          prompt: 'What operational failure modes can Debezium introduce on our primary Postgres cluster, and how do you handle Read-Your-Own-Writes for search?',
          answer:
            '"First, a stalled Debezium connector holds open a Postgres logical replication slot, preventing WAL recycling until the primary disk fills up — so I enforce `max_slot_wal_keep_size` and alert on slot lag bytes. Second, to avoid vacuum bloat from deleting outbox rows, I use time-partitioned outbox tables and `DROP` old partitions. Third, for Read-Your-Own-Writes on Elasticsearch, I return the commit LSN/version to the client and fall back to Postgres (or short-pin the user session) if the index lags behind that version."'
        }
      ],
      traps: [
        {
          question: 'Trap 1: "Why not wrap Postgres and Kafka in a distributed 2PC (XA) transaction?"',
          answer:
            '2PC adds multiple network round-trips, holds database row locks across network calls (destroying throughput), blocks if the coordinator crashes, and Kafka does not natively participate in XA 2PC with relational databases. Outbox + CDC gives atomicity with local transactions only.'
        },
        {
          question: 'Trap 2: "Does CDC guarantee exactly-once delivery to Elasticsearch?"',
          answer:
            'No! CDC guarantees at-least-once delivery in commit order. If Debezium restarts before committing its Kafka Connect offset, it may replay the last few WAL records. Make Elasticsearch writes idempotent using the document ID and optimistic concurrency (`version_type=external` with the DB LSN/version).'
        },
        {
          question: 'Trap 3: "If we delete the outbox row immediately after inserting it in the same transaction, does Debezium still see it?"',
          answer:
            'Yes! Both the `INSERT` and `DELETE` are written to the WAL, and Debezium’s Outbox Router emits the `INSERT` event and ignores the `DELETE` — keeping the outbox table permanently tiny (though heavy `DELETE`s still generate vacuum work, so partitioned tables are even cleaner at high write rates).'
        }
      ]
    },

    githubRepos: [
      {
        name: 'debezium/debezium',
        url: 'https://github.com/debezium/debezium',
        tag: 'Industry Standard CDC',
        description: 'Open-source distributed platform for log-based Change Data Capture across Postgres, MySQL, MongoDB, and SQL Server.'
      },
      {
        name: 'netflix/dblog',
        url: 'https://github.com/netflix/dblog',
        tag: 'Paper & Architecture',
        description: 'Netflix’s generic CDC framework introducing watermark-based incremental snapshots without table locks.'
      },
      {
        name: 'zendesk/maxwell',
        url: 'https://github.com/zendesk/maxwell',
        tag: 'Lightweight MySQL CDC',
        description: 'Lightweight MySQL binlog-to-Kafka/Kinesis CDC daemon widely used in production.'
      }
    ],

    drills: [
      {
        id: 'cdc-drill-1',
        difficulty: 'Junior → Senior',
        title: 'Drill 1: Fix Stale Search Results Caused by Dual Writes',
        prompt:
          'Your product catalog service updates Postgres and then calls `elasticsearch.index(product)`. During flash sales, ~2% of products show old prices in Search even though Postgres has the new price. Explain the two exact root causes and redesign the sync pipeline.',
        hints: [
          'Consider both crash-in-the-middle AND concurrent updates to the same product.',
          'How does WAL order solve the race condition?'
        ],
        solution:
          '1. Root causes: (a) App crashes/timeouts between Postgres commit and ES HTTP call drop updates; (b) Concurrent writes A ($10) and B ($20) commit in Postgres as A→B, but arrive at ES out of order as B→A.\n2. Redesign: Remove `elasticsearch.index()` from the API entirely. Attach Debezium to Postgres WAL → Kafka (partitioned by `product_id`) → ES sink consumer using `version_type=external` (keyed on Postgres LSN/txid) so older updates can never overwrite newer ones.'
      },
      {
        id: 'cdc-drill-2',
        difficulty: 'Senior',
        title: 'Drill 2: Primary Postgres Disk Hits 98% Overnight After a Kafka Outage',
        prompt:
          'Kafka had a 4-hour maintenance window overnight. Your Postgres primary usually uses 200 GB of disk, but by 4 AM disk hit 98% and Postgres went read-only — even though table sizes barely changed. What happened and how do you recover safely?',
        hints: [
          'What directory grows when a logical replication slot stops advancing?',
          'What happens if you drop the replication slot?'
        ],
        solution:
          '1. Root cause: Debezium could not produce to Kafka, so it stopped acknowledging WAL offsets. Postgres retained all WAL files in `pg_wal/` for the logical replication slot.\n2. Immediate recovery: Restore Kafka so Debezium drains the slot; if disk is imminently fatal, drop the replication slot (freeing WAL immediately) and schedule a Debezium incremental snapshot afterward.\n3. Permanent prevention: Set `max_slot_wal_keep_size` in Postgres, add paging alerts on `pg_replication_slots` lag bytes, and monitor `pg_wal` disk usage.'
      },
      {
        id: 'cdc-drill-3',
        difficulty: 'Staff',
        title: 'Drill 3: Live Zero-Downtime Migration from Legacy Monolith DB to Microservice DB',
        prompt:
          'You need to extract the `billing` tables (2 TB, 4,000 writes/sec) out of a legacy MySQL monolith into a new Postgres Billing Service with < 5 seconds of write downtime. Outline the CDC-driven migration plan.',
        hints: [
          'Think in phases: Backfill + Live Sync → Parity Verification → Cutover → Rollback safety.',
          'How do you prove 100% data parity before switching traffic?'
        ],
        solution:
          '1. Deploy Debezium on MySQL binlog → Kafka → Postgres consumer (idempotent upserts) + incremental snapshot to backfill 2 TB with zero table locks.\n2. Run continuous shadow reads & an async parity checker comparing sampled rows between MySQL and Postgres until drift = 0.\n3. Cutover: Put billing writes in a 2-second read-only freeze, wait for Debezium consumer lag to hit 0 (verified via binlog GTID), flip write traffic to Postgres.\n4. Reverse CDC (optional): Stream Postgres → MySQL briefly as a warm rollback safety net.'
      }
    ],

    ankiDeck: [
      {
        id: 'cdc-anki-1',
        level: 'Intern',
        tag: 'Must Remember · Dual Writes',
        front: 'What are the two failure modes of application-level dual writes (`db.save(); kafka.send();`)?',
        back: '1. Partial failure: Crash/timeout between the two writes leaves systems permanently inconsistent.\n2. Race condition: Concurrent writes can arrive at the second system in reverse order, leaving stale data forever.'
      },
      {
        id: 'cdc-anki-2',
        level: 'Junior',
        tag: 'Must Remember · Outbox',
        front: 'How does the Transactional Outbox pattern guarantee atomicity without 2PC?',
        back: 'By inserting the domain entity AND an `outbox_events` row in the exact same local ACID database transaction, then asynchronously relaying outbox rows to the message broker.'
      },
      {
        id: 'cdc-anki-3',
        level: 'Junior',
        tag: 'Must Remember · CDC',
        front: 'Give 3 advantages of Log-Based CDC (Debezium) over query-based polling (`WHERE updated_at > ?`).',
        back: '1. Captures hard DELETEs.\n2. Captures every intermediate update (never misses changes between polls).\n3. Zero extra `SELECT` query load on primary OLTP tables and millisecond latency.'
      },
      {
        id: 'cdc-anki-4',
        level: 'Senior',
        tag: 'Must Remember · Operations',
        front: 'What is the #1 operational danger of Postgres logical replication slots with Debezium, and how do you guard against it?',
        back: 'If Debezium stalls, Postgres retains WAL files indefinitely until the primary DB disk hits 100% and crashes. Guard with `max_slot_wal_keep_size` and alerts on replication slot lag bytes.'
      },
      {
        id: 'cdc-anki-5',
        level: 'Staff',
        tag: 'Must Remember · Architecture',
        front: 'Why combine the Transactional Outbox table WITH Debezium WAL tailing?',
        back: 'You get sub-100ms latency and zero polling load from WAL tailing, PLUS clean, versioned public domain events that do not leak your private internal database schema.'
      }
    ],

    quiz: [
      {
        id: 'cdc-q1',
        level: 'Junior',
        question: 'Why does writing to Postgres and then calling `redis.set()` in application code fail under high concurrency even when neither server crashes?',
        options: [
          'Redis does not support concurrent connections',
          'Concurrent updates A and B can commit in Postgres as A→B but reach Redis out of order as B→A, leaving value A stuck in Redis',
          'Postgres rolls back transactions if Redis is called',
          'Redis automatically rejects writes from web servers'
        ],
        correctIndex: 1,
        explanation: 'Without a single serialized commit log ordering both writes, network/thread scheduling can invert the order of concurrent updates in the secondary store.'
      },
      {
        id: 'cdc-q2',
        level: 'Junior',
        question: 'Which problem does query-based CDC (`SELECT * FROM orders WHERE updated_at > last_ts`) fail to handle cleanly?',
        options: [
          'Inserting new rows',
          'Updating existing rows once per hour',
          'Capturing hard `DELETE` operations and rapid intermediate updates between poll intervals',
          'Reading integer primary keys'
        ],
        correctIndex: 2,
        explanation: 'A deleted row vanishes from the table so polling never sees it, and multiple updates between polls collapse into only the latest state.'
      },
      {
        id: 'cdc-q3',
        level: 'Senior',
        question: 'Your Debezium Postgres connector has been stopped for 12 hours due to a schema error. What is the biggest risk to your primary Postgres database?',
        options: [
          'Postgres will automatically delete the `orders` table',
          'Unrecycled WAL segments held by the logical replication slot will fill the primary DB disk to 100%',
          'Read queries will return stale data',
          'Primary keys will wrap around'
        ],
        correctIndex: 1,
        explanation: 'Postgres retains every WAL segment not yet acknowledged by an active logical replication slot. Without `max_slot_wal_keep_size` and lag alerts, `pg_wal` fills the disk.'
      },
      {
        id: 'cdc-q4',
        level: 'Staff',
        question: 'When syncing Postgres to Elasticsearch via CDC, how can you preserve Read-Your-Own-Writes for a user who just edited their profile?',
        options: [
          'Disable CDC and use dual writes for profile edits',
          'Return the commit version/LSN from the write and fall back to Postgres (or short-pin the user session) if Elasticsearch is behind that version',
          'Increase Elasticsearch refresh interval to 60 seconds',
          'Run a full Debezium snapshot on every profile edit'
        ],
        correctIndex: 1,
        explanation: 'Version/LSN fencing or brief session pinning to the primary DB bridges the 50–500 ms asynchronous CDC lag for the writing user without sacrificing CDC’s consistency guarantees.'
      }
    ],

    ste100: {
      definedTerms: [
        { term: 'Dual Write', definition: 'Application code that writes separately to two different data systems without a shared transaction.' },
        { term: 'CDC (Change Data Capture)', definition: 'A system that streams committed database changes from the database transaction log.' },
        { term: 'Transactional Outbox', definition: 'A database table that stores domain events inside the same ACID transaction as business state.' },
        { term: 'WAL (Write-Ahead Log)', definition: 'The sequential durability log where a database records every committed change.' },
        { term: 'Replication Slot', definition: 'A database cursor that tracks which WAL segments a CDC consumer still needs.' },
        { term: 'SMT (Single Message Transform)', definition: 'A lightweight transform in Debezium that reshapes outbox rows into clean domain events.' },
        { term: 'LSN (Log Sequence Number)', definition: 'A monotonic position marker inside a database transaction log.' }
      ],
      pass1: {
        title: 'Core Function of CDC and Transactional Outbox',
        summary: 'Application dual writes cause silent data drift. Write once to the primary database and derive all other views from its commit log.',
        sections: [
          {
            heading: 'Why Dual Writes Fail',
            text: 'An application that updates Postgres and then calls Kafka can crash between the two calls. Concurrent requests can also reach the second system in reverse order. Both failures leave systems permanently out of sync.'
          },
          {
            heading: 'Transactional Outbox Procedure',
            steps: [
              'The application starts one local ACID database transaction.',
              'The application writes the business row to the domain table.',
              'The application writes the domain event to the outbox table.',
              'The database commits both rows atomically.',
              'A background relay or CDC connector publishes the outbox event to Kafka.'
            ]
          },
          {
            heading: 'Core Rules',
            rules: [
              'Write to one source-of-truth database inside a single ACID transaction.',
              'Never call Kafka or Elasticsearch directly inside a database transaction.',
              'Design downstream consumers to handle at-least-once duplicate events safely.'
            ]
          }
        ]
      },
      pass2: {
        title: 'Log-Based CDC, Outbox Hybrid, and Production Hazards',
        summary: 'Prefer log-based CDC over table polling. Pair Debezium with an outbox table to keep event contracts clean.',
        sections: [
          {
            heading: 'CDC Approach Selection',
            rules: [
              'Avoid query-based polling because it misses hard deletes, misses intermediate updates, and adds primary database read load.',
              'Use log-based CDC such as Debezium to stream inserts, updates, and deletes in exact commit order.',
              'Pair Debezium with an outbox table and Outbox Event Router SMT to avoid exposing private internal table schemas.'
            ]
          },
          {
            heading: 'Consistent Initial Snapshot Procedure',
            steps: [
              'Start a repeatable-read snapshot transaction on the database.',
              'Record the current WAL position (LSN).',
              'Stream existing table rows in incremental chunks without locking tables.',
              'Switch to live WAL streaming starting from the recorded LSN.'
            ]
          },
          {
            heading: 'Production Failure Controls',
            rules: [
              'Replication Slot Disk Bloat: Set max_slot_wal_keep_size and alert on slot lag bytes so stalled CDC never fills primary disk.',
              'Bulk SQL Migrations: Break large table updates into small batches to prevent massive CDC lag spikes.',
              'Avoid Distributed 2PC: Use Outbox plus CDC instead of XA transactions to prevent coordinator blocking.'
            ]
          }
        ]
      },
      pass3: {
        title: 'Interview Design and Sizing Procedure',
        summary: 'Replace dual writes with Outbox plus CDC on the whiteboard. Explain WAL retention budgets and downstream idempotency.',
        sections: [
          {
            heading: 'Whiteboard Checklist',
            steps: [
              'Identify every derived store such as cache, search index, or analytics topic.',
              'Replace app-level dual writes with a single ACID write to domain and outbox tables.',
              'Connect Debezium to the database WAL and route events to Kafka topics.',
              'Estimate WAL growth per hour and set a disk budget for replication slot lag.',
              'State how downstream consumers deduplicate redelivered CDC events.'
            ]
          },
          {
            heading: 'Clear Tradeoff Statements',
            rules: [
              'State the consistency window: "Derived search and cache views lag the primary database by 50 to 500 milliseconds."',
              'State the schema contract: "Stream from an outbox table rather than raw tables to protect internal schema changes."',
              'State the CDC vs Event Sourcing choice: "Use CDC to retrofit existing CRUD tables without rewriting storage."'
            ]
          }
        ]
      },
      pass4: {
        title: 'Read-Your-Writes, Sharded WALs, and Zero-Downtime Migrations',
        summary: 'Bridge asynchronous CDC lag for writing users. Manage outbox vacuum cost and cross-shard ordering at scale.',
        sections: [
          {
            heading: 'Consistency and Cleanup Rules',
            rules: [
              'Return the commit LSN or version on writes and fall back to the primary database when a derived store lags.',
              'Pin the writing user session to the primary database for a short window when immediate read-your-writes matters.',
              'Use time-partitioned outbox tables and drop old partitions to avoid autovacuum bloat from row deletes.'
            ]
          },
          {
            heading: 'Multi-Shard and Migration Patterns',
            rules: [
              'Each database shard maintains an independent WAL with no global cross-shard order.',
              'Use CDC plus incremental snapshots and shadow-read verification to execute zero-downtime database migrations.'
            ]
          },
          {
            heading: 'When Not to Use CDC',
            rules: [
              'Use a simple polling outbox relay for low-volume services when the team does not run Debezium.',
              'Do not use CDC when the write path requires strict synchronous consistency across two systems.'
            ]
          }
        ]
      }
    }
  },

  'idempotency-delivery': {
    id: 'idempotency-delivery',
    category: '6. Async Systems, Streams & Pipelines',
    title: 'Delivery Guarantees & Idempotency',
    subtitle:
      'Why true "Exactly-Once" delivery across a network is impossible, and how production systems achieve Effectively-Once processing with Idempotency Keys, deduplication tables, fencing tokens, and Kafka transactions.',
    readingTime: '22 min',
    sources: [
      'DDIA Ch. 8 & 11 — Unreliable Networks, Fencing Tokens & Idempotency',
      'Stripe Engineering — Designing Robust and Predictable APIs with Idempotency',
      'Apache Kafka KIP-98 — Exactly-Once Delivery & Transactional Messaging'
    ],
    goals: [
      {
        label: 'Understand',
        text: 'The exact definitions and failure mechanics of At-Most-Once, At-Least-Once, and Effectively-Once ("Exactly-Once") semantics.'
      },
      {
        label: 'Talk Tradeoffs',
        text: 'Design Idempotency Keys across API gateways, payment processors, and message consumers — handling concurrent duplicate requests safely.'
      },
      {
        label: 'Pass Interviews',
        text: 'Explain why "Exactly-Once" in Kafka is scoped only to Kafka-to-Kafka pipelines, and how to make external DB/API side effects idempotent.'
      },
      {
        label: 'Apply in Production',
        text: 'Prevent double-charges, handle in-flight concurrent retries with atomic locks, expire idempotency records safely, and use fencing tokens.'
      }
    ],

    levels: {
      layman: {
        headline: 'Pressing the Elevator Button 5 Times Still Calls Only One Elevator',
        analogy:
          'If you press an elevator call button once, it lights up. If you get impatient and press it 4 more times, 5 elevators do not show up — the result is identical to pressing it once. That is idempotency. By contrast, clicking "Send $100" on a buggy banking app that does not recognize retries could accidentally send $500. Because Wi-Fi drops and browsers retry, great systems attach a unique receipt number to every request so repeats are safely recognized as the same action.',
        sections: [
          {
            title: 'Why Messages Get Duplicated Over the Internet',
            body: 'Suppose your phone sends "Charge $50" to a server. The server charges $50 and sends back "Success!" — but your phone goes into a tunnel and never receives the "Success!" message. Your phone cannot tell the difference between "The server never got my request" and "The server succeeded, but the reply got lost." When your phone retries, the server sees the same request a second time.'
          },
          {
            title: 'The 3 Delivery Promises',
            bullets: [
              'At-Most-Once (0 or 1 time): Send it once and never retry. Never duplicates, but messages can be lost (okay for live video frames or temperature pings).',
              'At-Least-Once (1 or more times): Keep retrying until you get a confirmed receipt. Never loses data, but duplicates WILL happen.',
              'Effectively-Once (At-Least-Once + Idempotency): Retry until confirmed, AND make the receiver ignore duplicates using a unique request ID so the final effect happens exactly once.'
            ]
          }
        ],
        callout: {
          type: 'tip',
          title: 'One-Sentence Mental Model',
          text: 'You cannot prevent duplicate messages on an unreliable network — instead, you achieve "Exactly-Once" by combining At-Least-Once delivery with an Idempotent receiver.'
        }
      },

      intern: {
        headline: 'Mathematical Idempotency, HTTP Methods & Idempotency Keys',
        analogy:
          'Setting `balance = 500` is idempotent (doing it 3 times still leaves 500). Running `balance = balance - 100` is NOT idempotent (doing it 3 times subtracts 300).',
        sections: [
          {
            title: 'Natural Idempotency vs Keyed Idempotency',
            bullets: [
              'Naturally Idempotent Operations: `SET status = "SHIPPED"`, `DELETE FROM sessions WHERE id = 9`, adding an element to a Set (`SADD`). Repeating them changes nothing.',
              'Non-Idempotent Operations: `POST /charges` (deducting money), `INSERT` with auto-increment ID, incrementing a counter, sending an email.',
              'Idempotency Key Pattern (Stripe-style): The client generates a unique UUID (`Idempotency-Key: 9b1deb4d-...`) before the first attempt and sends the SAME key on every retry. The server stores `(idempotency_key → saved_response)` and returns the cached response on duplicates.'
            ]
          },
          {
            title: 'HTTP Method Semantics',
            bullets: [
              'GET, PUT, DELETE: Defined by HTTP spec as idempotent.',
              'POST: NOT idempotent by default — always require an `Idempotency-Key` header for financial or state-creating POST endpoints.'
            ]
          }
        ],
        code: `// Database-Backed Idempotent Payment Handler (Intern Level)
async function chargeCustomer(idempotencyKey, userId, amountCents) {
  return await db.transaction(async (tx) => {
    // 1. Try to claim the key atomically via PRIMARY KEY / UNIQUE constraint
    const inserted = await tx.query(
      \`INSERT INTO idempotency_keys (key, status)
       VALUES ($1, 'IN_PROGRESS')
       ON CONFLICT (key) DO NOTHING
       RETURNING key\`,
      [idempotencyKey]
    );

    if (inserted.rowCount === 0) {
      // Already processed (or in progress) — return saved response!
      const existing = await tx.query(
        'SELECT status, response_body FROM idempotency_keys WHERE key = $1',
        [idempotencyKey]
      );
      if (existing.rows[0].status === 'IN_PROGRESS') {
        throw new ConflictError('Request already in progress — retry shortly');
      }
      return existing.rows[0].response_body;
    }

    // 2. Execute mutation safely inside the SAME transaction
    const ledgerRow = await tx.query(
      'INSERT INTO ledger (user_id, amount_cents) VALUES ($1, $2) RETURNING *',
      [userId, -amountCents]
    );

    // 3. Save response so future retries get the identical result
    await tx.query(
      \`UPDATE idempotency_keys SET status = 'COMPLETED', response_body = $2 WHERE key = $1\`,
      [idempotencyKey, JSON.stringify(ledgerRow.rows[0])]
    );
    return ledgerRow.rows[0];
  });
}`,
        callout: {
          type: 'ddia',
          title: 'Two-Generals Problem (Why Pure Exactly-Once Network Delivery Is Impossible)',
          text: 'Over an asynchronous network that can drop packets, no protocol can guarantee that both sender and receiver know a message was delivered in finite steps. Therefore, every durable system uses At-Least-Once + Idempotency.'
        }
      },

      junior: {
        headline: 'Concurrent Duplicates, Payload Fingerprints & Consumer Deduplication',
        analogy:
          'Checking `if (!exists) insert()` without a database lock is like checking if a parking spot is empty, looking away, and pulling in at the exact same second as another car — both crash into the same spot.',
        sections: [
          {
            title: '3 Classic Bugs in Naive Idempotency Implementations',
            bullets: [
              '1. Check-Then-Act Race Condition: Two identical retries arrive 2 ms apart. Both run `SELECT` and see "not found," so both charge the credit card! Fix: Always enforce a database `UNIQUE` constraint (`INSERT ... ON CONFLICT DO NOTHING`) or atomic `SET key val NX` lock.',
              '2. Reusing a Key with Different Parameters: A buggy client sends `Idempotency-Key: abc` for $10, then mistakenly reuses `abc` for $500. Fix: Store a SHA-256 hash of the request payload alongside the key; if the hash differs, return `422 Unprocessable Entity`!',
              '3. Caching 5xx Transient Errors: If a request fails with HTTP 503 (DB temporarily unavailable), do NOT permanently store that 503 under the idempotency key — delete/rollback the key so the client’s retry can actually succeed.'
            ]
          },
          {
            title: 'Idempotent Message Queue Consumers',
            body: 'In SQS/Kafka consumers, use the event’s unique `event_id` (or Kafka `topic + partition + offset`) as the idempotency key in a `processed_events` table inside the SAME database transaction as your business state update. If the consumer crashes before committing the Kafka offset, re-reading the event hits the `UNIQUE` constraint and cleanly skips it.'
          }
        ],
        callout: {
          type: 'warn',
          title: 'Beware Redis-Only Idempotency for Financial Systems',
          text: 'If you store idempotency keys only in Redis (with eviction or async replication) while storing balances in Postgres, a Redis failover can lose the key and allow a double charge! For money/inventory, store the idempotency record in the SAME ACID database transaction as the state mutation.'
        }
      },

      senior: {
        headline: 'External Side Effects, Recovery Points (Stripe) & Kafka EOS Scope',
        analogy:
          'Making a local Postgres update idempotent is straightforward because one transaction covers both the ledger and the dedup table. Making a workflow that calls Postgres AND an external bank API idempotent requires explicit state machines ("recovery points").',
        sections: [
          {
            title: 'Handling External Non-Transactional Side Effects (Stripe’s Recovery Points)',
            body: 'Never hold a Postgres transaction open while making a 3-second HTTP call to an external bank or email provider (that exhausts DB connection pools!). Instead, break the handler into durable atomic phases (Recovery Points):',
            bullets: [
              'Phase 1 (DB Tx 1): Insert idempotency row (`state = STARTED`, `external_key = uuid`). Commit.',
              'Phase 2 (External HTTP): Call external payment gateway passing `external_key` as ITS idempotency key. If our server crashes here, the retry reads `state = STARTED`, reuses the SAME `external_key`, and gets the original gateway result without double-charging.',
              'Phase 3 (DB Tx 2): Record gateway result, update `state = COMPLETED`, and commit.'
            ]
          },
          {
            title: 'What Kafka "Exactly-Once Semantics" (EOS) Actually Means',
            bullets: [
              'Idempotent Producer (`enable.idempotence=true`): Broker assigns each producer a Producer ID (PID) and tracks per-partition sequence numbers — rejecting duplicate retries caused by network blips.',
              'Kafka Transactions (Read-Process-Write): Atomically commits output messages to Topic B AND consumer offsets for Topic A in one coordinated transaction (`isolation.level=read_committed`).',
              'CRITICAL LIMITATION: Kafka EOS ONLY covers Kafka → Kafka (e.g., Kafka Streams / Flink). The moment your consumer writes to Postgres, Redis, or sends an email, Kafka EOS cannot coordinate that external system — you MUST still use transactional idempotency keys!'
            ]
          },
          {
            title: 'Bounded Storage: Expiring Idempotency Keys',
            body: 'Storing every idempotency key forever grows your table to terabytes. Set a clear retention window (e.g., Stripe retains keys for 24 hours; message dedup tables often retain 7–30 days matching Kafka retention) and drop old time-partitioned tables cleanly.'
          }
        ],
        code: `// Atomic Offset + State Commit in Postgres (End-to-End Exactly-Once Consumer)
async function processKafkaRecord(record) {
  await db.transaction(async (tx) => {
    // 1. Atomic deduplication check using deterministic eventId
    const res = await tx.query(
      'INSERT INTO processed_events (event_id) VALUES ($1) ON CONFLICT DO NOTHING',
      [record.eventId]
    );
    if (res.rowCount === 0) return; // Duplicate redelivery -> safe no-op

    // 2. Apply domain state mutation
    await tx.query(
      'UPDATE accounts SET balance = balance + $1 WHERE id = $2',
      [record.amount, record.accountId]
    );

    // 3. Optionally store partition offset in DB so crash recovery resumes exact offset
    await tx.query(
      \`INSERT INTO consumer_offsets (topic_partition, last_offset)
       VALUES ($1, $2) ON CONFLICT (topic_partition) DO UPDATE SET last_offset = $2\`,
      [\`\${record.topic}:\${record.partition}\`, record.offset]
    );
  });
}`,
        callout: {
          type: 'ddia',
          title: 'DDIA Ch. 8: Fencing Tokens Against Zombie Workers',
          text: 'Suppose Worker A pauses for 60s due to a GC freeze. Its lease expires, Worker B takes over and finishes the job, and then Worker A wakes up and writes stale data! Fix: Have the lock/lease service issue a monotonically increasing Fencing Token (e.g., #33 for A, #34 for B). The database rejects any write with a token smaller than the highest token it has already seen.'
        }
      },

      staff: {
        headline: 'End-to-End Idempotency Across Microservice Graphs & Non-Idempotent Reality',
        analogy:
          'At Staff scale, a single user click fans out across 6 microservices, 2 message brokers, and 3 external vendors. If even ONE link forgets to propagate a deterministic idempotency key, retries multiply into silent financial discrepancies.',
        sections: [
          {
            title: 'Deterministic Key Derivation Across Service Hops',
            body: 'Never generate a fresh `uuid4()` inside a retryable worker before calling a downstream service! If Worker A crashes after calling Service B, Worker A’s retry will generate a brand-new UUID and Service B will execute the action twice. Instead, derive downstream idempotency keys deterministically from the upstream key: `downstream_key = sha256(upstream_key + ":" + step_name)`.'
          },
          {
            title: 'When True Idempotency Is Impossible (Emails, SMS, Physical Shipping)',
            bullets: [
              'You cannot "unsend" an email or "un-ship" a physical box if the vendor API has no idempotency support.',
              'At Staff level, you explicitly classify side effects: (a) Strictly idempotent (ledger writes), (b) Best-effort deduped with short-window cache (push notifications — 1 duplicate in 100k is acceptable vs losing it), and (c) Reconciled asynchronously (nightly settlement/audit jobs comparing our ledger against Stripe/bank statements to catch and auto-refund anomalies).'
            ]
          },
          {
            title: 'Idempotency & Distributed State Machines (Temporal / Durable Execution)',
            body: 'For complex multi-step sagas (Reserve Inventory → Charge Card → Book Shipment → Send Receipt), hand-rolling recovery points per endpoint becomes brittle. Durable Execution engines (Temporal, AWS Step Functions, Restate) persist an event-sourced execution history so crashed workflows replay deterministically and never re-execute already-completed activities.'
          }
        ],
        callout: {
          type: 'tip',
          title: 'Reconciliation Is the Ultimate Safety Net (Staff Signal)',
          text: 'Even with idempotency keys and fencing tokens, bugs happen. In any payment, billing, or inventory interview, mention an asynchronous Reconciliation Job that compares internal ledger totals against external provider statements daily and alerts on any discrepancy.'
        }
      }
    },

    designPattern: {
      patternName: 'Idempotency Key & Atomic Deduplication Pattern',
      category: 'Reliability & Distributed Correctness Pattern',
      context:
        'Clients, API gateways, and message brokers (SQS, Kafka) operate over unreliable networks and MUST retry on timeouts or crashes (At-Least-Once delivery), creating duplicate requests for non-idempotent operations like payments, order creation, or inventory reservation.',
      problem:
        'How do you guarantee that retrying a request or redelivering a message any number of times produces the exact same system state and response as executing it once?',
      forces: [
        'Safety vs. Latency: Checking and persisting idempotency state in the primary ACID DB adds a write, whereas in-memory caches risk losing keys on failover.',
        'Concurrency vs. Throughput: Two simultaneous retries for the same key must serialize without locking unrelated keys.',
        'Storage Growth vs. Replay Window: Keeping keys forever bloats storage; expiring them too early allows late replays to re-execute.'
      ],
      solution:
        'Require clients/producers to attach a deterministic `Idempotency-Key` (or `event_id`). Atomically claim the key via a `UNIQUE` constraint inside the same ACID database transaction as the state mutation (or use multi-phase Recovery Points for external HTTP calls), validate request payload hashes, and cache the terminal response for bounded retention.',
      consequences: {
        benefits: [
          'Achieves Effectively-Once semantics over At-Least-Once networks and queues.',
          'Makes client retries, mobile reconnects, and worker crashes completely safe.',
          'Returns consistent, deterministic responses to retried API calls.'
        ],
        liabilities: [
          'Adds storage and write overhead for the `idempotency_keys` / `processed_events` table.',
          'Requires careful handling of `IN_PROGRESS` concurrent retries and 5xx rollback semantics.',
          'External vendors without idempotency support still require reconciliation.'
        ]
      },
      antiPatterns: [
        {
          name: 'Generating `uuid()` Inside the Server/Worker',
          desc: 'If the server generates the idempotency key on arrival instead of the client/producer, retries get a new key every time and execute repeatedly.'
        },
        {
          name: 'Check-Then-Insert Without a Unique Constraint',
          desc: 'Doing `SELECT` then `INSERT` without a DB `UNIQUE` index allows two concurrent retries to both pass the check and double-execute.'
        },
        {
          name: 'Swallowing Payload Mismatches',
          desc: 'Silently returning a cached $10 receipt when the client mistakenly reused the key for a $500 charge hides severe client bugs.'
        }
      ],
      realWorldExamples: [
        'Stripe API: Pioneered the `Idempotency-Key` header with atomic recovery points, payload fingerprinting, and 24-hour key retention.',
        'Uber / Lyft: Use deterministic trip/ride-request idempotency keys across mobile flaky networks so double-tapping "Request Ride" never dispatches two cars.',
        'Adyen / PayPal: Enforce strict idempotency keys + nightly ledger reconciliation across global banking rails.'
      ]
    },

    simulatorPatterns: [
      {
        id: 'at-most-once',
        name: 'At-Most-Once (Fire & Forget)',
        bestFor: 'Real-time metrics, live cursor positions, non-critical telemetry',
        nodes: {
          app: 'Producer (No Retry)',
          cache: 'Broker / Network',
          db: 'Consumer (ACK Before Work)'
        },
        steps: [
          'Producer sends event once (`acks=0`) and never retries on timeout.',
          'Consumer commits offset / ACKs message BEFORE processing it.',
          'If network drops packet or consumer crashes mid-work, the event is permanently lost.',
          'Duplicate execution is impossible (0 or 1 execution).'
        ],
        tradeoff: 'Lowest latency and zero deduplication overhead. Downside: guaranteed data loss during crashes or network blips.'
      },
      {
        id: 'at-least-once-idempotent',
        name: 'Effectively-Once (At-Least-Once + DB Dedup)',
        bestFor: 'Payments, order creation, inventory, billing ledgers',
        nodes: {
          app: 'Client / Queue (Retries)',
          cache: 'API / Worker (Idempotency Key)',
          db: 'ACID DB (Unique Key + State)'
        },
        steps: [
          'Client sends `POST /charge` with `Idempotency-Key: k1`; network times out after server succeeds.',
          'Client retries `POST /charge` with the EXACT SAME `Idempotency-Key: k1`.',
          'Server runs `INSERT INTO idempotency_keys (key) VALUES (k1) ON CONFLICT DO NOTHING` in the same TX as the ledger write.',
          'Conflict triggers: server skips the ledger write and returns the previously saved `200 OK` receipt.'
        ],
        tradeoff: 'Zero data loss AND zero double-execution. Downside: requires client-generated keys and DB unique-index storage.'
      },
      {
        id: 'fencing-token',
        name: 'Fencing Tokens (Preventing Zombie Writes)',
        bestFor: 'Distributed locks, leader-elected workers, long-running leases',
        nodes: {
          app: 'Worker A (Paused) & Worker B',
          cache: 'Lock Service (Monotonic Token)',
          db: 'Storage (Rejects Stale Tokens)'
        },
        steps: [
          'Worker A acquires lock with monotonic fencing token `#33`, then freezes for 60s (GC pause).',
          'Lease expires; Worker B acquires lock with token `#34` and writes to DB (`last_token = 34`).',
          'Worker A wakes up, unaware its lease expired, and sends a write carrying token `#33`.',
          'DB checks `33 < 34` and rejects Worker A’s zombie write, preserving data integrity.'
        ],
        tradeoff: 'Eliminates subtle GC-pause split-brain corruption. Downside: requires storage layer to validate monotonic tokens on writes.'
      }
    ],

    tradeoffMatrix: [
      {
        strategy: 'At-Most-Once',
        readLatency: 'Lowest',
        writeLatency: 'Lowest (no retry/ACK)',
        consistency: 'May drop events silently',
        durability: 'Low',
        bestUseCase: 'IoT sensor pings, live metrics, video frames'
      },
      {
        strategy: 'At-Least-Once (Raw)',
        readLatency: 'Low',
        writeLatency: 'Low–Medium',
        consistency: 'No loss, duplicates occur',
        durability: 'High',
        bestUseCase: 'Naturally idempotent ops (SET status, cache invalidation)'
      },
      {
        strategy: 'Effectively-Once (DB Idempotency)',
        readLatency: 'Low',
        writeLatency: 'Medium (extra unique index)',
        consistency: 'Strong (exact single effect)',
        durability: 'High (ACID)',
        bestUseCase: 'Payments, orders, ledgers, external webhooks'
      },
      {
        strategy: 'Kafka EOS Transactions',
        readLatency: 'Medium (read_committed)',
        writeLatency: 'Medium (2-phase Kafka tx)',
        consistency: 'Exact within Kafka → Kafka',
        durability: 'High',
        bestUseCase: 'Stream-to-stream pipelines (Kafka Streams / Flink)'
      }
    ],

    capacityMath: {
      scenario: 'Interview Sizing Example: `idempotency_keys` Table for a Payment API (5,000 TPS, 7-Day Retention)',
      steps: [
        '1. Daily Unique Requests: 5,000 TPS × 86,400 sec/day = 432,000,000 keys/day.',
        '2. Row Size: `key` (36 B UUID) + `payload_hash` (32 B) + `status` (16 B) + `response_json` (~400 B) + Postgres tuple/index overhead (~116 B) ≈ 600 bytes/row.',
        '3. Daily Storage: 432M × 600 B ≈ 259 GB/day.',
        '4. 7-Day Retention: 259 GB × 7 ≈ 1.81 TB (way too big for a single unpartitioned B-tree table!).',
        '5. Architectural Fix: Partition by `created_at` (hourly/daily partitions) and `DROP` partitions older than 24–72 hours (Stripe uses 24h), shrinking active hot table + index to ~260 GB and avoiding `DELETE` vacuum storms.'
      ]
    },

    interviewPlaybook: {
      scripts: [
        {
          level: 'Junior Bar',
          prompt: 'A mobile user taps "Pay Now" on shaky subway Wi-Fi and the app retries 3 times. How do you avoid charging them 3 times?',
          answer:
            '"Have the mobile client generate a unique `Idempotency-Key` UUID when the checkout screen loads and attach it to the `POST /payments` header on every retry. On the server, I insert that key into an `idempotency_keys` table with a `UNIQUE` constraint inside the same Postgres transaction as the charge, and return the cached receipt on conflict."'
        },
        {
          level: 'Senior Bar',
          prompt: 'What if the two duplicate requests arrive at the exact same millisecond, or we have to call an external bank API that takes 2 seconds?',
          answer:
            '"First, the DB `UNIQUE` constraint prevents check-then-act races: the second concurrent request sees `status = IN_PROGRESS` and gets a `409 Conflict` telling the client to retry shortly. Second, I never hold a DB transaction open during the 2-second bank call — I use Stripe-style Recovery Points: commit `STARTED` with a deterministic external key, call the bank passing that external key, then commit `COMPLETED` in a second DB transaction."'
        },
        {
          level: 'Staff Bar',
          prompt: 'Our team turned on Kafka Exactly-Once Semantics (`processing.guarantee=exactly_once_v2`), so they removed the deduplication table in Postgres. Is that safe?',
          answer:
            '"No — that is a classic misconception. Kafka EOS only coordinates atomic writes and offset commits *within Kafka itself*. It cannot wrap an external Postgres commit and a Kafka offset commit in one distributed transaction. If the consumer commits to Postgres and crashes before committing the Kafka offset, Kafka will redeliver the message. We must keep the `processed_events` unique constraint in Postgres (or store the Kafka offset inside the same Postgres transaction) and back financial flows with nightly reconciliation."'
        }
      ],
      traps: [
        {
          question: 'Trap 1: "Where should the Idempotency Key be generated — on the client or on the server?"',
          answer:
            'Always on the client (or original event producer)! If the server generates the key upon receiving the HTTP request, a retried request after a network timeout will receive a brand-new key and execute a second time.'
        },
        {
          question: 'Trap 2: "If a request fails with HTTP 500 or DB timeout, should we cache that 500 under the Idempotency Key?"',
          answer:
            'No! Caching a transient 5xx error permanently bricks that idempotency key so the client can never retry successfully. Roll back / clear the key on transient 5xx errors; only cache terminal responses (2xx and deterministic 4xx).'
        },
        {
          question: 'Trap 3: "Does a distributed lock (like Redis Redlock) alone guarantee a job won’t execute twice?"',
          answer:
            'No! As Martin Kleppmann showed in DDIA Ch. 8, a GC pause or network delay can cause a lock lease to expire while Worker A is still running, letting Worker B acquire the lock concurrently. You need monotonic Fencing Tokens checked by the storage layer (or DB unique constraints).'
        }
      ]
    },

    githubRepos: [
      {
        name: 'stripe/stripe-node',
        url: 'https://github.com/stripe/stripe-node',
        tag: 'Industry Reference',
        description: 'Official Stripe SDK demonstrating automatic client-side Idempotency-Key generation and safe retry loops.'
      },
      {
        name: 'temporalio/temporal',
        url: 'https://github.com/temporalio/temporal',
        tag: 'Durable Execution',
        description: 'Open-source durable workflow engine solving multi-step crash recovery, retries, and idempotency at scale.'
      },
      {
        name: 'restatedev/restate',
        url: 'https://github.com/restatedev/restate',
        tag: 'Durable State',
        description: 'Modern lightweight durable execution system combining idempotent RPCs, queues, and state machines.'
      }
    ],

    drills: [
      {
        id: 'idem-drill-1',
        difficulty: 'Junior → Senior',
        title: 'Drill 1: Spot the 3 Bugs in a Naive Idempotent Endpoint',
        prompt:
          'Review this pseudocode for `POST /transfer`: (1) `const existing = await redis.get(key); if (existing) return existing;` (2) `await db.query("UPDATE accounts SET bal = bal - $1 WHERE id = $2");` (3) `await redis.set(key, "OK", { EX: 3600 });`. List 3 distinct ways this code still double-charges users.',
        hints: [
          'Think about concurrency, crashes between DB and Redis, and Redis failover.',
          'What if two requests arrive 1 ms apart?'
        ],
        solution:
          '1. Race condition: Two simultaneous requests both see `redis.get(key) == null` and both debit the account.\n2. Crash window: Server crashes after Postgres commits the debit but before `redis.set(key)` runs — next retry debits again.\n3. Volatile cache: Redis evicts the key under memory pressure or restarts, losing the dedup record.\nFix: Store `idempotency_keys` with a `UNIQUE` constraint inside the SAME Postgres transaction as the `UPDATE accounts`.'
      },
      {
        id: 'idem-drill-2',
        difficulty: 'Senior',
        title: 'Drill 2: Idempotent Multi-Hop Microservice Chain',
        prompt:
          'Order Service calls Inventory Service (`POST /reserve`), then calls Payment Service (`POST /charge`), then calls Shipping Service (`POST /schedule`). Order Service crashes right after Inventory succeeds. When retried, how do you guarantee Inventory doesn’t reserve twice and Payment doesn’t charge twice?',
        hints: [
          'How should Order Service construct the idempotency keys sent to Inventory, Payment, and Shipping?',
          'Never call `uuid()` inside the retry handler!'
        ],
        solution:
          '1. Derive deterministic downstream keys from the root `order_id`: `inv_key = "reserve:" + order_id`, `pay_key = "charge:" + order_id`, `ship_key = "ship:" + order_id`.\n2. Each downstream service enforces idempotency on its key via an ACID unique constraint and returns the cached reservation/charge ID on retry.\n3. Order Service persists step progress (or runs on a Durable Execution engine like Temporal) so retries resume cleanly without duplicate side effects.'
      },
      {
        id: 'idem-drill-3',
        difficulty: 'Staff',
        title: 'Drill 3: Defend a File-Upload Worker Against Zombie GC Pauses',
        prompt:
          'A distributed worker acquires a 30s Redis lease to overwrite a user’s billing report in S3 (`s3://reports/u42.pdf`). Worker A acquires the lease, freezes for 40s (JVM GC pause), Worker B acquires the lease and writes the v2 report, then Worker A wakes up and overwrites S3 with stale v1. How do you make this impossible?',
        hints: [
          'A longer lease timeout only reduces probability — it does not eliminate it.',
          'Think about Fencing Tokens + conditional writes (S3 `If-Match` / ETag or versioned paths + atomic DB pointer).'
        ],
        solution:
          '1. Never overwrite a mutable S3 path directly from leased workers. Write immutable versioned objects (`u42_token33.pdf`, `u42_token34.pdf`).\n2. Have the lease service issue a monotonically increasing Fencing Token (`33`, `34`).\n3. Update the active report pointer in Postgres with a conditional fenced write: `UPDATE reports SET s3_key = $1, fencing_token = $2 WHERE user_id = 42 AND fencing_token < $2`. When Zombie Worker A tries to commit token `33` after `34`, 0 rows update and the stale write is safely rejected.'
      }
    ],

    ankiDeck: [
      {
        id: 'idem-anki-1',
        level: 'Intern',
        tag: 'Must Remember · Core Formula',
        front: 'How do distributed systems achieve "Effectively-Once" processing over unreliable networks?',
        back: 'Effectively-Once = At-Least-Once Delivery (retries until ACK) + Idempotent Receiver (deduplicating via a unique key so repeats produce the exact same state).'
      },
      {
        id: 'idem-anki-2',
        level: 'Junior',
        tag: 'Must Remember · API Design',
        front: 'Who must generate the `Idempotency-Key`, and what should the server do if the same key is sent with a different request body?',
        back: 'The client (or original producer) must generate it before the first attempt. The server stores a hash of the request payload and returns `422 Unprocessable Entity` if the same key is reused with different parameters.'
      },
      {
        id: 'idem-anki-3',
        level: 'Senior',
        tag: 'Must Remember · Kafka EOS',
        front: 'What is the critical limitation of Kafka’s built-in Exactly-Once Semantics (EOS)?',
        back: 'Kafka EOS only applies to Kafka → Kafka pipelines (atomic topic write + offset commit). As soon as a consumer writes to Postgres, Redis, or an external API, you still need transactional idempotency keys.'
      },
      {
        id: 'idem-anki-4',
        level: 'Senior',
        tag: 'Must Remember · External APIs',
        front: 'Why shouldn’t you hold a Postgres transaction open while calling Stripe/external APIs during an idempotent request?',
        back: 'Holding DB transactions open across slow network calls exhausts connection pools and locks rows. Use Recovery Points (DB Tx 1 `STARTED` → external call with deterministic key → DB Tx 2 `COMPLETED`).'
      },
      {
        id: 'idem-anki-5',
        level: 'Staff',
        tag: 'Must Remember · DDIA Ch. 8',
        front: 'What is a Fencing Token and what bug does it prevent?',
        back: 'A monotonically increasing number issued each time a lock/lease is granted. Storage rejects writes carrying a token lower than the highest seen token, preventing paused "zombie" workers from overwriting newer data.'
      }
    ],

    quiz: [
      {
        id: 'idem-q1',
        level: 'Intern',
        question: 'Which of the following operations is NOT naturally idempotent?',
        options: [
          'SET order_status = "CANCELLED" WHERE id = 42',
          'DELETE FROM sessions WHERE session_id = "abc"',
          'UPDATE accounts SET balance = balance - 50 WHERE id = 42',
          'PUT /users/42/email with body {"email": "a@b.com"}'
        ],
        correctIndex: 2,
        explanation: 'Relative decrements (`balance - 50`) change the result on every execution. Absolute assignments (`SET status = ...`) and deletes are naturally idempotent.'
      },
      {
        id: 'idem-q2',
        level: 'Junior',
        question: 'A payment endpoint uses `Idempotency-Key`. Request 1 is still processing when Request 2 arrives 50 ms later with the exact same key. What should the server do?',
        options: [
          'Process Request 2 in parallel to save latency',
          'Reject Request 2 with a retriable status (e.g., `409 Conflict` / `425 Too Early`) using an atomic DB unique constraint',
          'Silently drop Request 2 and return `200 OK` with an empty body',
          'Generate a new idempotency key for Request 2'
        ],
        correctIndex: 1,
        explanation: 'An atomic `UNIQUE` constraint claims the key as `IN_PROGRESS`. Concurrent retries receive `409 Conflict` (telling the client to retry shortly to fetch the final cached result) so the payment never runs twice.'
      },
      {
        id: 'idem-q3',
        level: 'Senior',
        question: 'Your Kafka consumer reads `OrderPaid` events and inserts rows into Postgres. You enable Kafka `isolation.level=read_committed` and idempotent producers. Can Postgres still receive duplicate inserts?',
        options: [
          'No, Kafka EOS guarantees Postgres will never see duplicates',
          'Yes — if the consumer commits to Postgres and crashes before committing the Kafka offset, Kafka will redeliver the event',
          'Only if Kafka has fewer than 3 brokers',
          'No, because Kafka deletes the message immediately after sending it'
        ],
        correctIndex: 1,
        explanation: 'Kafka transactions do not span Postgres. You must deduplicate in Postgres using a `UNIQUE` constraint on `event_id` (or commit the Kafka offset in the same Postgres transaction).'
      },
      {
        id: 'idem-q4',
        level: 'Staff',
        question: 'Worker A holds a 30s distributed lock, pauses for 45s in a GC freeze, and Worker B acquires the lock and updates a record. How does the storage engine block Worker A’s stale write when it wakes up?',
        options: [
          'Increase the lock TTL to 60 seconds',
          'Use a monotonic Fencing Token verified by the storage layer on every write',
          'Switch from Redis to Memcached for the lock',
          'Use HTTP POST instead of HTTP PUT'
        ],
        correctIndex: 1,
        explanation: 'Increasing TTL only reduces probability; a monotonic Fencing Token checked by the storage layer deterministically rejects any stale zombie write.'
      }
    ],

    ste100: {
      definedTerms: [
        { term: 'Idempotency', definition: 'The property that executing an operation multiple times produces the exact same state as executing it once.' },
        { term: 'Idempotency Key', definition: 'A unique client-generated identifier attached to a request so the server recognizes retries.' },
        { term: 'At-Most-Once', definition: 'A delivery mode that never retries and may lose messages during failures.' },
        { term: 'At-Least-Once', definition: 'A delivery mode that retries until confirmed and may deliver duplicate messages.' },
        { term: 'Effectively-Once', definition: 'End-to-end single execution achieved by combining at-least-once delivery with idempotent receivers.' },
        { term: 'Recovery Point', definition: 'A committed database checkpoint that tracks multi-step progress across external API calls.' },
        { term: 'Fencing Token', definition: 'A monotonically increasing number that storage checks to reject writes from stale workers.' }
      ],
      pass1: {
        title: 'Core Function of Delivery Guarantees and Idempotency',
        summary: 'Networks drop packets and clients retry. Combine at-least-once delivery with idempotency keys to produce one safe effect.',
        sections: [
          {
            heading: 'Why Networks Cause Duplicates',
            text: 'A server can process a request and send a success reply that drops on the network. The client sees a timeout and retries. Without an idempotency key, the server executes the action twice.'
          },
          {
            heading: 'Idempotent API Procedure',
            steps: [
              'The client generates a unique idempotency key before the first attempt.',
              'The client sends the exact same key on every retry.',
              'The server inserts the key into a unique-constrained database table inside the transaction.',
              'If the key already exists, the server returns the saved response.',
              'If the key is new, the server applies the mutation and saves the response.'
            ]
          },
          {
            heading: 'Core Rules',
            rules: [
              'Pure network exactly-once delivery is impossible due to the Two-Generals Problem.',
              'Absolute assignments are naturally idempotent, while relative updates such as subtracting balance are not.',
              'Require an Idempotency-Key header on every financial or state-creating POST endpoint.'
            ]
          }
        ]
      },
      pass2: {
        title: 'Concurrency Safety, Recovery Points, and Kafka EOS',
        summary: 'Use atomic unique constraints to stop race conditions. Split external API calls into durable recovery points.',
        sections: [
          {
            heading: 'Concurrency and Validation Rules',
            rules: [
              'Enforce a database UNIQUE constraint rather than check-then-insert code to block concurrent duplicate races.',
              'Return 409 Conflict when a duplicate request arrives while the first request stays IN_PROGRESS.',
              'Store a hash of the request payload and return 422 if a client reuses a key with different parameters.',
              'Clear or roll back the key on transient 5xx errors so the client can retry.'
            ]
          },
          {
            heading: 'External API Recovery Point Procedure',
            steps: [
              'Commit a database row with status STARTED and a deterministic external key.',
              'Close the database transaction before calling the external gateway.',
              'Call the external gateway with that deterministic external key.',
              'Commit the gateway result and update status to COMPLETED in a second transaction.'
            ]
          },
          {
            heading: 'Scope Limits',
            rules: [
              'Do not rely on volatile Redis alone for financial idempotency records.',
              'Kafka Exactly-Once Semantics covers only Kafka-to-Kafka pipelines, not external databases or HTTP APIs.',
              'Drop old time-partitioned idempotency tables after the retention window such as 24 hours to bound storage.'
            ]
          }
        ]
      },
      pass3: {
        title: 'Interview Design and Sizing Procedure',
        summary: 'Always specify who creates the key, where the server stores it, and how concurrent retries behave.',
        sections: [
          {
            heading: 'Whiteboard Checklist',
            steps: [
              'Assign key generation to the client or original event producer.',
              'Place the deduplication table inside the same ACID database as the business state.',
              'Handle concurrent IN_PROGRESS retries with a unique constraint and 409 response.',
              'Size daily key storage and plan time-based partition drops.',
              'Explain how message consumers deduplicate using event_id or stored partition offsets.'
            ]
          },
          {
            heading: 'Clear Tradeoff Statements',
            rules: [
              'State the delivery choice: "Use at-most-once for live metrics and effectively-once for payments and orders."',
              'State the transaction rule: "Never hold a database transaction open across a slow external HTTP call."',
              'State the Kafka boundary: "Keep a Postgres unique constraint on event_id even when you enable Kafka EOS."'
            ]
          }
        ]
      },
      pass4: {
        title: 'Fencing Tokens, Multi-Hop Keys, and Reconciliation',
        summary: 'Protect distributed systems against zombie workers and multi-service retry fan-out. Back financial flows with reconciliation.',
        sections: [
          {
            heading: 'Distributed Correctness Rules',
            rules: [
              'Derive downstream idempotency keys deterministically from the upstream key and step name.',
              'Never generate a fresh random UUID inside a retryable worker before calling another service.',
              'Issue monotonic fencing tokens from lock services and validate them inside the storage layer to block zombie writes.'
            ]
          },
          {
            heading: 'Workflow and Audit Patterns',
            rules: [
              'Use a durable execution engine such as Temporal for complex multi-step sagas.',
              'Run nightly reconciliation jobs to compare internal ledgers against external bank or payment statements.'
            ]
          },
          {
            heading: 'When Not to Enforce Strict Idempotency',
            rules: [
              'Use lightweight best-effort deduplication for non-critical push notifications where a rare duplicate causes no harm.',
              'Skip idempotency tables for naturally idempotent updates such as setting an order status.'
            ]
          }
        ]
      }
    }
  },

  'batch-processing': {
    id: 'batch-processing',
    category: '6. Async Systems, Streams & Pipelines',
    title: 'Batch Processing (MapReduce, Spark & Data Lakes)',
    subtitle:
      'Crunching terabytes to petabytes of immutable historical data offline — from Unix pipes and MapReduce’s shuffle phase to Spark DAGs, Parquet columnar storage, and Apache Iceberg lakehouses.',
    readingTime: '24 min',
    sources: [
      'DDIA Ch. 10 — Batch Processing (Unix Philosophy, MapReduce & Dataflow Engines)',
      'Dean & Ghemawat (OSDI 2004) — MapReduce: Simplified Data Processing on Large Clusters',
      'Zaharia et al. (NSDI 2012) — Resilient Distributed Datasets (Spark) & Apache Iceberg Spec'
    ],
    goals: [
      {
        label: 'Understand',
        text: 'How batch systems trade latency (minutes/hours) for massive throughput and fault-tolerant reprocessing of bounded datasets.'
      },
      {
        label: 'Talk Tradeoffs',
        text: 'Compare MapReduce vs Spark (DAGs & in-memory RDDs), and explain why shuffle is the primary bottleneck in distributed analytics.'
      },
      {
        label: 'Pass Interviews',
        text: 'Solve data skew (salted joins, broadcast joins), design ETL/ELT pipelines, and explain columnar formats (Parquet) and table formats (Iceberg/Delta).'
      },
      {
        label: 'Apply in Production',
        text: 'Design idempotent, backfill-safe partitioned pipelines, prevent the small-file problem on S3, and control cloud compute/storage costs.'
      }
    ],

    levels: {
      layman: {
        headline: 'Sorting 10 Million Receipts Overnight With 100 Accountants',
        analogy:
          'Imagine a retail chain wants to know its top-selling products across 10 million paper receipts from last month. One accountant would take weeks. Instead, you split the receipts into 100 piles and hand one pile to each accountant (Map). Each accountant tallies their pile and passes all "Shoes" totals to Accountant #1 and all "Hats" totals to Accountant #2 (Shuffle). Finally, each specialist adds up their category’s final total (Reduce). Because you never modify the original receipts, if an accountant spills coffee on their notes, you just hand their pile to someone else and redo that one pile.',
        sections: [
          {
            title: 'What Is Batch Processing?',
            body: 'Online systems (web servers, OLTP databases) optimize for low response time (milliseconds) on small requests. Batch processing systems optimize for throughput — scanning gigabytes or petabytes of bounded, historical data (like "all orders from yesterday") to compute analytics reports, ML training datasets, search indexes, or monthly billing statements.'
          },
          {
            title: 'Why Immutability Is the Secret Weapon',
            bullets: [
              'Inputs are read-only: A batch job NEVER edits the raw input files in S3/HDFS. It reads immutable inputs and writes brand-new output files.',
              'Fearless Recovery: If a machine crashes halfway through a 2-hour job, the scheduler simply reruns that failed task on another machine.',
              'Fearless Bug Fixes: If you deploy a buggy revenue formula on Tuesday, you fix the code on Wednesday and simply rerun Tuesday’s batch job over the untouched raw data.'
            ]
          }
        ],
        callout: {
          type: 'tip',
          title: 'One-Sentence Mental Model',
          text: 'Batch processing applies a deterministic function to a large, fixed, immutable dataset in parallel — trading real-time immediacy for massive throughput and effortless fault tolerance.'
        }
      },

      intern: {
        headline: 'Map, Shuffle, Reduce — and Why Spark Replaced Hadoop MapReduce',
        analogy:
          'MapReduce is like a factory where every station packs parts into shipping crates, drives them to a warehouse (HDFS disk), and unpacks them for the next station. Spark keeps parts on a fast conveyor belt in RAM between stations.',
        sections: [
          {
            title: 'The 3 Phases of Distributed Batch (MapReduce Mental Model)',
            bullets: [
              '1. Map: Parallel workers read input chunks (e.g., 128 MB blocks) and emit `(key, value)` pairs (e.g., `(product_id, 1)`). Runs embarrassingly in parallel with zero network traffic.',
              '2. Shuffle & Sort (The Expensive Step): The framework hashes keys and sends all records with the same `key` over the network to the same Reducer machine, sorted by key.',
              '3. Reduce: Each Reducer receives `(key, [v1, v2, v3...])` and aggregates them (e.g., sum, count, join) before writing final output files.'
            ]
          },
          {
            title: 'Why Apache Spark Beat Classic MapReduce by 10x–100x',
            bullets: [
              'No Mandatory Disk Materialization Between Stages: MapReduce wrote every intermediate job output to replicated HDFS disk. Spark compiles multi-step pipelines into a DAG (Directed Acyclic Graph) and pipelines operations in memory.',
              'Lineage-Based Fault Tolerance (RDDs): If a Spark executor crashes and loses an in-memory partition, Spark knows the exact DAG recipe (lineage) to recompute just that lost partition from the original S3/HDFS input.'
            ]
          }
        ],
        code: `# PySpark Batch Aggregation Example (Intern Level)
from pyspark.sql import SparkSession, functions as F

spark = SparkSession.builder.appName("DailyRevenue").getOrCreate()

# 1. Read immutable partitioned Parquet data from S3 Data Lake
orders = spark.read.parquet("s3://datalake/raw/orders/dt=2026-12-09/")

# 2. Filter (Map-side) -> GroupBy (Shuffle) -> Sum (Reduce-side)
daily_revenue = (
    orders
    .filter(F.col("status") == "PAID")
    .groupBy("merchant_id")
    .agg(F.sum("amount_cents").alias("total_revenue_cents"))
)

# 3. Idempotent partition overwrite (safe to rerun on retry/backfill!)
(daily_revenue.write
    .mode("overwrite")
    .parquet("s3://datalake/curated/daily_revenue/dt=2026-12-09/"))`,
        callout: {
          type: 'ddia',
          title: 'DDIA Ch. 10: The Unix Philosophy Scales to Clusters',
          text: 'Martin Kleppmann shows that MapReduce/Spark are distributed versions of Unix pipes (`cat access.log | awk ... | sort | uniq -c`). Separation of immutable input, pure transformation logic, and atomic output is what makes batch pipelines so reliable.'
        }
      },

      junior: {
        headline: 'Columnar Storage (Parquet), Joins (Broadcast vs Sort-Merge) & Orchestration',
        analogy:
          'Reading a row-oriented CSV/JSON file to sum 1 column out of 50 is like reading every word of 10,000 books just to count the page numbers. Columnar Parquet stores all values of each column together so you skip 98% of the bytes.',
        sections: [
          {
            title: 'Why Parquet + Partitioning Dominates Data Lakes',
            bullets: [
              'Column Pruning: Queries touching 3 out of 100 columns only read those 3 columns from S3 (10x–30x less I/O).',
              'Compression & Encoding: Because all values in a column share the same type (e.g., `country`), dictionary/RLE compression shrinks data 5x–10x.',
              'Predicate Pushdown (Min/Max Stats): Parquet footers store min/max values per row group, allowing Spark to skip entire chunks where `amount > 1000` is impossible.'
            ]
          },
          {
            title: 'Distributed Joins: Broadcast vs Sort-Merge Shuffle Join',
            bullets: [
              'Broadcast (Map-Side) Join: If one table is small (e.g., `countries` or `currencies` < 100 MB) and the other is huge (10 TB `clicks`), copy the small table into every worker’s RAM. ZERO shuffle of the 10 TB table!',
              'Sort-Merge (Reduce-Side) Join: When BOTH tables are huge (10 TB `clicks` ⋈ 2 TB `users`), shuffle both tables across the network by `user_id`, sort, and merge. Expensive network/disk I/O, so avoid unless necessary.'
            ]
          },
          {
            title: 'Workflow Orchestrators (Airflow / Dagster)',
            body: 'Real data pipelines are DAGs of dozens of dependent batch jobs (Ingest → Clean → Join → Train ML Model). Orchestrators like Apache Airflow or Dagster schedule runs, enforce dependencies, retry failures, and support date-parameterized backfills.'
          }
        ],
        callout: {
          type: 'warn',
          title: 'The Small-File Problem on S3 / HDFS',
          text: 'Writing 100,000 tiny 50 KB Parquet files instead of 100 files of 50 MB destroys Spark/Presto performance — the engine spends 95% of its time listing S3 metadata and opening HTTP connections! Always coalesce/repartition outputs to target 128 MB–512 MB file sizes.'
        }
      },

      senior: {
        headline: 'Data Skew (Stragglers), Lakehouses (Iceberg/Delta) & Idempotent Backfills',
        analogy:
          'In a 200-node Spark job, 199 tasks finish in 30 seconds and Task #147 runs for 45 minutes before crashing with OOM. Why? One celebrity key (`null` or `user_id = 0`) dragged 80% of the data onto one reducer.',
        sections: [
          {
            title: 'Solving Data Skew & Stragglers (Top Interview Question)',
            bullets: [
              '1. Filter or Separate Hot Keys: Often skew comes from `NULL`, `"anonymous"`, or bot IDs — filter them before shuffling or process them in a separate branch.',
              '2. Salted Join / Two-Stage Aggregation: For a skewed `GROUP BY` or join on `merchant_id`, append a random salt `0..9` (`merchant_id#3`), aggregate partially across 10 reducers, then strip the salt and do a tiny final aggregation.',
              '3. Spark Adaptive Query Execution (AQE): Dynamically splits skewed shuffle partitions at runtime and switches sort-merge joins to broadcast joins when post-filter sizes shrink.'
            ]
          },
          {
            title: 'Modern Data Lakehouses: Apache Iceberg & Delta Lake',
            body: 'Raw S3 Parquet folders lack ACID transactions: if a Spark job crashes halfway through overwriting a folder, readers see corrupted half-written data, and GDPR `DELETE WHERE user_id = 42` requires rewriting entire gigabyte files manually. Open Table Formats (Apache Iceberg, Delta Lake, Hudi) add a metadata manifest layer over Parquet on S3:',
            bullets: [
              'ACID Snapshot Isolation: Readers see an atomic snapshot; writers commit new manifests atomically (no partial reads).',
              'Time Travel & Rollback: Query `SELECT * FROM orders FOR SYSTEM_TIME AS OF "2026-12-08"` or instantly roll back a bad ETL deploy.',
              'Schema & Partition Evolution: Safely rename columns or change partitioning from daily to hourly without rewriting petabytes of historical Parquet files.'
            ]
          },
          {
            title: 'Designing Idempotent, Backfill-Safe Pipelines',
            body: 'Never write `INSERT INTO summary` blindly in a batch job — retrying a failed run will double-count every row! Always design jobs as pure functions of a logical date partition (`ds = 2026-12-09`) using atomic partition overwrite (`INSERT OVERWRITE` / Iceberg `REPLACE WHERE dt = ...`).'
          }
        ],
        code: `// Salted Two-Stage Aggregation in Spark SQL (Defeating Hot-Key Skew)
-- Stage 1: Append random salt (0..15) to spread hot merchant_id across 16 reducers
WITH salted AS (
  SELECT
    merchant_id,
    CAST(FLOOR(RAND() * 16) AS INT) AS salt,
    SUM(amount_cents) AS partial_sum
  FROM orders
  WHERE dt = '2026-12-09'
  GROUP BY merchant_id, CAST(FLOOR(RAND() * 16) AS INT)
)
-- Stage 2: Combine the 16 partial sums per merchant (tiny shuffle!)
SELECT merchant_id, SUM(partial_sum) AS total_revenue_cents
FROM salted
GROUP BY merchant_id;`,
        callout: {
          type: 'ddia',
          title: 'DDIA Ch. 10: Batch Output as Derived Indexes',
          text: 'Batch jobs don’t just feed BI dashboards — they also build search indexes, ML feature tables, and recommendation databases (like LinkedIn’s Voldemort/Venice) by building immutable read-only index files offline and swapping them into production atomically.'
        }
      },

      staff: {
        headline: 'Compute/Storage Separation, Spot Fleet Economics & Lambda vs Kappa Architecture',
        analogy:
          'At Staff scale, an inefficiently partitioned 50 TB nightly Spark job costs $400,000/year in cloud compute, and maintaining separate batch and streaming codebases creates silent metric drift between executive dashboards and real-time alerts.',
        sections: [
          {
            title: 'Disaggregated Storage, Compaction & Cost Governance',
            bullets: [
              'S3/GCS + Ephemeral Compute: Traditional Hadoop co-located HDFS disks and YARN compute (forcing you to pay for idle CPUs just to store data). Modern stacks separate cheap S3 object storage from ephemeral Kubernetes/EMR Spark clusters running on 70%-cheaper Spot/Preemptible VMs (using Shuffle-as-a-Service like Celeborn/Magnet so spot interruptions don’t lose shuffle files).',
              'Background Table Maintenance: Iceberg/Delta tables accumulate small files and expired snapshots from frequent streaming/batch writes. Run scheduled async compaction (bin-packing small Parquet files into 256 MB blocks + Z-order/clustering on filter columns) and vacuum expired snapshots.'
            ]
          },
          {
            title: 'Lambda Architecture vs Kappa Architecture (DDIA Ch. 11–12)',
            bullets: [
              'Lambda Architecture: Runs BOTH a Batch layer (Spark, accurate historical views) and a Speed layer (Flink, low-latency recent views) and merges them at query time. Pain point: maintaining identical business logic in two different frameworks leads to subtle metric discrepancies.',
              'Kappa Architecture: Treats everything as a stream (Kafka + Flink) and handles historical backfills by replaying the immutable log (or reading from Iceberg/Kafka tiered storage with a unified engine like Flink Batch+Stream mode).'
            ]
          },
          {
            title: 'Data Contracts & Audit-Write-Publish (WAP) Pattern',
            body: 'Before publishing a nightly Iceberg partition to production dashboards, write it to an isolated Iceberg branch (`Write`), run automated data-quality checks — row-count anomaly, null checks, revenue reconciliation (`Audit`), and fast-forward merge the branch into `main` (`Publish`) only if all checks pass.'
          }
        ],
        callout: {
          type: 'tip',
          title: 'The Write-Audit-Publish (WAP) Signal (Staff Interviews)',
          text: 'Mentioning Write-Audit-Publish (pioneered by Netflix on Apache Iceberg) immediately signals Staff-level data engineering maturity: bad upstream data is quarantined on a staging branch before executive dashboards or ML models ever see it.'
        }
      }
    },

    designPattern: {
      patternName: 'Immutable Partitioned Lakehouse Batch Pattern (Write-Audit-Publish)',
      category: 'Large-Scale Offline Analytics & Data Pipeline Pattern',
      context:
        'An organization needs to transform, join, and aggregate terabytes of daily operational events (orders, clicks, ad impressions) into reliable analytics tables, billing ledgers, and ML training datasets.',
      problem:
        'How do you process massive bounded datasets cost-effectively with fault tolerance, zero partial-read corruption, deterministic backfills, and resilience against skewed hot keys?',
      forces: [
        'Throughput vs. Latency: Batching maximizes hardware efficiency and compression but adds minutes-to-hours of data freshness lag.',
        'Read Speed vs. Write Frequency: Frequent small writes create tiny files that cripple query engines; compaction adds background compute cost.',
        'Compute Cost vs. Data Skew: Unbalanced shuffles leave 99% of a cluster idle waiting on 1 straggler task.'
      ],
      solution:
        'Store immutable raw events in columnar Parquet managed by an open ACID table format (Apache Iceberg / Delta Lake) on object storage (S3/GCS). Execute idempotent, date-partitioned Spark DAGs using Broadcast Joins, Salted Aggregations / AQE for skew, and Write-Audit-Publish branching to validate data quality before atomic snapshot publication.',
      consequences: {
        benefits: [
          'ACID snapshot isolation, time travel, and instant rollback of buggy ETL runs.',
          'Linear horizontal scaling on cheap ephemeral Spot compute separated from S3 storage.',
          '10x–30x I/O savings via Parquet columnar pruning, compression, and partition pruning.'
        ],
        liabilities: [
          'Minutes-to-hours latency (unsuitable for sub-second fraud detection or live alerting).',
          'Requires ongoing table maintenance (compaction, snapshot expiration, orphan file cleanup).',
          'Schema drift and upstream contract breaks require strict governance.'
        ]
      },
      antiPatterns: [
        {
          name: 'Non-Idempotent `APPEND` Pipelines',
          desc: 'Appending output rows without atomic partition overwrite causes silent 2x double-counting whenever Airflow retries a failed task.'
        },
        {
          name: 'Storing Raw Uncompressed JSON/CSV in Data Lakes',
          desc: 'Forces full-table text parsing on every query, inflating S3 storage and Spark compute bills by 10x–20x.'
        },
        {
          name: 'Ignoring the Small-File Problem',
          desc: 'Letting hourly/minute jobs write thousands of 100 KB files degrades query planning and S3 metadata operations to a crawl.'
        }
      ],
      realWorldExamples: [
        'Netflix: Created Apache Iceberg and Write-Audit-Publish (WAP) to manage multi-petabyte S3 data lakes across Spark, Flink, and Trino.',
        'Airbnb: Uses Spark + Iceberg + Airflow with strict data quality audits for pricing models, search ranking features, and financial reporting.',
        'Uber: Runs Apache Hudi / Spark lakehouse pipelines over petabytes of trip data to support incremental upserts and GDPR deletes.'
      ]
    },

    simulatorPatterns: [
      {
        id: 'mapreduce-shuffle',
        name: 'Map → Shuffle → Reduce (Sort-Merge)',
        bestFor: 'Aggregating or joining two massive datasets (TB-scale)',
        nodes: {
          app: 'Map Workers (Parallel Scan)',
          cache: 'Shuffle Network (Hash by Key)',
          db: 'Reduce Workers → S3 Parquet'
        },
        steps: [
          'Map workers read 128 MB Parquet blocks in parallel, filtering columns and rows locally.',
          'Map-side Combiner pre-aggregates local sums to shrink network transfer.',
          'Shuffle phase hashes `merchant_id` and routes matching keys across the network to Reducers.',
          'Reducers compute final aggregates and atomically commit compacted Parquet files to Iceberg.'
        ],
        tradeoff: 'Handles arbitrary TB/PB scale. Downside: Shuffle phase is network/disk heavy and vulnerable to hot-key skew.'
      },
      {
        id: 'broadcast-join',
        name: 'Broadcast (Map-Side) Join',
        bestFor: 'Joining a huge fact table (10 TB clicks) with a small dimension table (50 MB products)',
        nodes: {
          app: 'Driver (Broadcasts Small Table)',
          cache: 'Worker RAM (Hash Table Copy)',
          db: 'Zero-Shuffle Output Parquet'
        },
        steps: [
          'Spark Driver reads the small 50 MB `products` table and broadcasts it to every executor’s RAM.',
          'Each executor builds an in-memory HashMap of `products`.',
          'Executors stream through their local chunks of the 10 TB `clicks` table and probe the local HashMap.',
          'Result is written directly with ZERO network shuffle of the 10 TB table (5x–20x faster!).'
        ],
        tradeoff: 'Eliminates network shuffle completely. Downside: small table must fit comfortably in executor RAM (typically < 100–500 MB).'
      },
      {
        id: 'write-audit-publish',
        name: 'Write-Audit-Publish (Iceberg WAP)',
        bestFor: 'Mission-critical financial & ML pipelines requiring zero bad-data exposure',
        nodes: {
          app: 'Spark Job (Writes Staging Branch)',
          cache: 'Data Quality Audits (DQ Gate)',
          db: 'Iceberg Main Table (Atomic Swap)'
        },
        steps: [
          'Nightly Spark job writes `dt=2026-12-09` Parquet files to an isolated Iceberg staging branch.',
          'Automated Audit checks run: row count within ±20% of 7-day avg, 0 null primary keys, revenue reconciles.',
          'If Audit FAILS: alert engineers; production `main` table remains untouched and clean.',
          'If Audit PASSES: Iceberg atomically swaps the metadata pointer (`Publish`) in milliseconds.'
        ],
        tradeoff: 'Prevents corrupted data from ever reaching dashboards or ML models. Downside: slight extra latency for audit step.'
      }
    ],

    tradeoffMatrix: [
      {
        strategy: 'Hadoop MapReduce',
        readLatency: 'High (minutes–hours)',
        writeLatency: 'High (HDFS disk per stage)',
        consistency: 'Strong (atomic job commit)',
        durability: 'High (replicated HDFS)',
        bestUseCase: 'Legacy petabyte batch; largely superseded by Spark'
      },
      {
        strategy: 'Apache Spark (Parquet + S3)',
        readLatency: 'Medium (seconds–minutes)',
        writeLatency: 'Medium (in-memory DAG)',
        consistency: 'Weak without table format',
        durability: 'High (S3 object storage)',
        bestUseCase: 'General ETL, ML feature engineering, ad-hoc big data'
      },
      {
        strategy: 'Spark + Apache Iceberg (Lakehouse)',
        readLatency: 'Fast (metadata pruning)',
        writeLatency: 'Medium (ACID manifest)',
        consistency: 'ACID Snapshot Isolation',
        durability: 'Very High (time travel + S3)',
        bestUseCase: 'Modern production data lakes, GDPR deletes, WAP'
      },
      {
        strategy: 'Broadcast vs Shuffle Join',
        readLatency: 'Broadcast: 5x–20x faster',
        writeLatency: 'Broadcast: zero shuffle',
        consistency: 'Identical logical result',
        durability: 'High',
        bestUseCase: 'Broadcast when 1 side < 100 MB; Sort-Merge when both huge'
      }
    ],

    capacityMath: {
      scenario: 'Interview Sizing Example: Nightly Spark Job Processing 10 TB of Raw Clickstream Events',
      steps: [
        '1. Raw Input vs Columnar Parquet: 10 TB of raw JSON compresses ~5x in Parquet → ~2 TB on S3.',
        '2. Column Pruning: Job only needs 4 of 40 columns (`user_id`, `ts`, `page`, `country`) → actual S3 read ≈ 300 GB.',
        '3. Executor Read Throughput: Each worker node reads S3 at ~500 MB/sec → 300 GB / 0.5 GB/s = 600 node-seconds.',
        '4. Target SLA (Finish in 5 Minutes = 300s): Accounting for shuffle & overhead (~3x read time = 1,800 node-seconds) → 1,800 / 300s = 6 nodes minimum; provision 10–12 Spot nodes (e.g., 16 vCPU, 64 GB RAM each) for headroom.',
        '5. Output File Sizing: If output is 50 GB Parquet, coalesce to `50 GB / 256 MB ≈ 200` output files to avoid the small-file problem.'
      ]
    },

    interviewPlaybook: {
      scripts: [
        {
          level: 'Junior Bar',
          prompt: 'Our nightly analytics job reading 5 TB of raw JSON from S3 takes 3 hours. How do you speed it up?',
          answer:
            '"First, convert the raw JSON into date-partitioned Parquet files so Spark uses columnar pruning, predicate pushdown, and compression to read 10x–20x fewer bytes. Second, if we are joining against small lookup tables like countries or product catalogs, use a Broadcast Join to eliminate network shuffle."'
        },
        {
          level: 'Senior Bar',
          prompt: 'In our Spark job, 199 tasks finish in 40 seconds, but 1 task runs for 30 minutes and OOMs. How do you diagnose and fix it?',
          answer:
            '"That is classic Data Skew — one hot key (often `NULL`, a bot ID, or a mega-merchant) is funneling millions of rows to a single reducer. I inspect the Spark UI shuffle read size per task to confirm, filter/separate null or bot keys, enable Spark AQE skew join optimization, and for skewed `GROUP BY`s apply a two-stage Salted Aggregation so the hot key spreads across N reducers."'
        },
        {
          level: 'Staff Bar',
          prompt: 'How do you architect a multi-petabyte S3 data lake so concurrent Spark writers, GDPR deletes, and BI queries never see corrupted half-written data?',
          answer:
            '"I layer Apache Iceberg (or Delta Lake) over S3 Parquet to get ACID snapshot isolation, schema evolution, and time travel. All ETL pipelines must be idempotent partition overwrites following the Write-Audit-Publish (WAP) pattern — writing to an isolated staging branch, gating on automated row-count and reconciliation audits, and atomically swapping the metadata pointer. Finally, I schedule async compaction to prevent the small-file problem and run Spark on ephemeral Spot fleets with disaggregated shuffle."'
        }
      ],
      traps: [
        {
          question: 'Trap 1: "Why not just run heavy nightly analytics queries directly against our primary Postgres database?"',
          answer:
            'Full-table OLAP scans thrash Postgres’s `shared_buffers` cache, saturate disk IOPS, and hold long MVCC snapshots (blocking autovacuum), severely degrading latency for live OLTP customer traffic. Isolate OLAP onto a dedicated data lake / warehouse.'
        },
        {
          question: 'Trap 2: "If Spark keeps everything in RAM, does it crash if a dataset is larger than total cluster RAM?"',
          answer:
            'No! Spark streams partitions through memory and automatically spills intermediate shuffle/sort buffers to local NVMe disk when memory fills up. It only OOMs when a single skewed partition or oversized broadcast table exceeds an executor’s heap.'
        },
        {
          question: 'Trap 3: "More partitions always make Spark faster, right?"',
          answer:
            'No! Too many tiny partitions (e.g., 100,000 tasks for 10 GB) create massive task-scheduling overhead and produce the S3 small-file problem. Aim for ~128 MB–256 MB per partition.'
        }
      ]
    },

    githubRepos: [
      {
        name: 'apache/spark',
        url: 'https://github.com/apache/spark',
        tag: 'Compute Engine',
        description: 'Unified analytics engine for large-scale batch processing, SQL (Catalyst/AQE), and ML pipelines.'
      },
      {
        name: 'apache/iceberg',
        url: 'https://github.com/apache/iceberg',
        tag: 'Table Format',
        description: 'Open table format for huge analytic datasets adding ACID transactions, time travel, and WAP branching to S3/GCS.'
      },
      {
        name: 'apache/airflow',
        url: 'https://github.com/apache/airflow',
        tag: 'Orchestration',
        description: 'Industry-standard platform to programmatically author, schedule, backfill, and monitor batch pipeline DAGs.'
      }
    ],

    drills: [
      {
        id: 'batch-drill-1',
        difficulty: 'Junior → Senior',
        title: 'Drill 1: Fix a Double-Counting Nightly Billing Pipeline',
        prompt:
          'Your Airflow job runs at 2:00 AM, aggregates yesterday’s `usage_events`, and executes `INSERT INTO daily_billing SELECT ...`. Last night the job failed at 90% due to a Spot VM termination, Airflow retried it, and customers were billed 1.9x. How do you make the pipeline strictly idempotent?',
        hints: [
          'Never use blind `APPEND` / `INSERT INTO` in retryable batch jobs.',
          'Think about partitioning by `billing_date` + atomic overwrite.'
        ],
        solution:
          '1. Partition `daily_billing` by `billing_date` (`dt`).\n2. Change the write mode to atomic partition replacement (`INSERT OVERWRITE` / Iceberg `MERGE` or `REPLACE WHERE dt = "2026-12-09"`).\n3. Wrap in Write-Audit-Publish so a Spot termination halfway through discards the uncommitted staging branch; retrying produces the exact same output every time.'
      },
      {
        id: 'batch-drill-2',
        difficulty: 'Senior',
        title: 'Drill 2: Optimize a 2-Hour Join Between 5 TB Clicks and 20 MB Campaigns',
        prompt:
          'A Spark SQL query `SELECT c.campaign_name, COUNT(*) FROM clicks JOIN campaigns ON clicks.campaign_id = campaigns.id GROUP BY 1` shuffles 5 TB across the network and takes 2 hours. Fix it in one architectural change and explain the speed-up.',
        hints: [
          'Notice the size of `campaigns` (20 MB) vs `clicks` (5 TB).',
          'Why is Spark shuffling `clicks` at all?'
        ],
        solution:
          'Use a Broadcast Join (`/*+ BROADCAST(campaigns) */` or `F.broadcast(campaigns)`). Spark sends the 20 MB `campaigns` hash table to every executor’s RAM once, joining 5 TB of `clicks` locally in the Map phase with ZERO shuffle of the 5 TB table — cutting runtime from 2 hours to a few minutes.'
      },
      {
        id: 'batch-drill-3',
        difficulty: 'Staff',
        title: 'Drill 3: Tame a Streaming-to-Lake Small-File Explosion',
        prompt:
          'A Kafka Connect sink flushes events to S3 Parquet every 60 seconds across 48 partitions, creating `48 × 1,440 = 69,120` tiny 300 KB files per day. Trino BI queries over 30 days (2 million files!) now time out after 10 minutes. How do you redesign the lake ingestion & maintenance?',
        hints: [
          'You need both smarter write buffering AND async background compaction.',
          'How does Apache Iceberg make compaction invisible to live readers?'
        ],
        solution:
          '1. Store the table in Apache Iceberg (metadata manifests eliminate expensive S3 `LIST` calls).\n2. Increase sink flush interval/size where freshness allows (e.g., 5–10 min or 128 MB buffer).\n3. Run an hourly/daily Iceberg Compaction job (`rewrite_data_files`) that bin-packs tiny 300 KB files into 256 MB Parquet files (and Z-orders by query filter columns) atomically with zero downtime for live Trino readers, then expire old snapshots.'
      }
    ],

    ankiDeck: [
      {
        id: 'batch-anki-1',
        level: 'Intern',
        tag: 'Must Remember · Spark vs MR',
        front: 'Why is Apache Spark typically 10x–100x faster than classic Hadoop MapReduce?',
        back: 'Spark compiles multi-stage pipelines into a DAG and keeps intermediate data in memory (recomputing lost partitions via RDD lineage), whereas MapReduce materializes every stage’s output to replicated HDFS disk.'
      },
      {
        id: 'batch-anki-2',
        level: 'Junior',
        tag: 'Must Remember · Storage',
        front: 'Why does columnar Parquet outperform JSON/CSV by 10x–30x for analytical batch queries?',
        back: 'Column pruning (reads only queried columns), high same-type compression (RLE/dictionary), and min/max row-group statistics for predicate pushdown.'
      },
      {
        id: 'batch-anki-3',
        level: 'Junior',
        tag: 'Must Remember · Joins',
        front: 'When should you use a Broadcast Join instead of a Sort-Merge Shuffle Join in Spark?',
        back: 'When joining a massive table (TBs) with a small table that fits in executor RAM (< 100–500 MB). Broadcasting the small table eliminates shuffling the massive table across the network.'
      },
      {
        id: 'batch-anki-4',
        level: 'Senior',
        tag: 'Must Remember · Skew',
        front: 'How does Salted Two-Stage Aggregation fix Data Skew (straggler tasks) in a `GROUP BY`?',
        back: 'Append a random salt (`0..N-1`) to the hot key so Stage 1 spreads the key across N reducers for partial sums, then strip the salt in Stage 2 for a tiny final aggregation.'
      },
      {
        id: 'batch-anki-5',
        level: 'Staff',
        tag: 'Must Remember · Lakehouse',
        front: 'What is the Write-Audit-Publish (WAP) pattern in Apache Iceberg?',
        back: 'Write new batch output to an isolated Iceberg staging branch, run automated data-quality audits, and atomically swap/publish to `main` only if all audits pass — preventing bad data from reaching consumers.'
      }
    ],

    quiz: [
      {
        id: 'batch-q1',
        level: 'Junior',
        question: 'In a distributed batch job joining a 4 TB `events` table with a 30 MB `countries` table, which join strategy minimizes network I/O?',
        options: [
          'Sort-Merge Shuffle Join',
          'Broadcast (Map-Side) Join',
          'Nested-Loop Cross Join',
          'External Disk Merge Join'
        ],
        correctIndex: 1,
        explanation: 'Broadcasting the 30 MB `countries` table to every worker lets the join execute locally in the Map phase with zero network shuffle of the 4 TB `events` table.'
      },
      {
        id: 'batch-q2',
        level: 'Senior',
        question: 'A Spark job has 200 shuffle tasks: 199 finish in 20 seconds, and 1 task runs for 25 minutes before throwing an OOM error. What is the most likely cause?',
        options: [
          'Parquet compression is disabled',
          'Data Skew — a single hot key (e.g., `NULL` or a mega-tenant) routed a massive share of rows to one reducer',
          'S3 ran out of storage space',
          'The cluster has too many executors'
        ],
        correctIndex: 1,
        explanation: 'When 199/200 tasks finish fast and 1 task stalls/OOMs, hash partitioning has routed a disproportionate number of records for one hot key onto a single reducer.'
      },
      {
        id: 'batch-q3',
        level: 'Senior',
        question: 'What major limitation of raw S3 Parquet folders do Apache Iceberg and Delta Lake solve?',
        options: [
          'They replace S3 with in-memory Redis',
          'They add ACID snapshot isolation, atomic commits, time travel, and safe schema/partition evolution over object storage',
          'They eliminate the need for Spark or SQL engines',
          'They convert Parquet back into JSON'
        ],
        correctIndex: 1,
        explanation: 'Open table formats maintain versioned metadata manifests over Parquet files so readers never see partial writes and updates/deletes/rollbacks are atomic.'
      },
      {
        id: 'batch-q4',
        level: 'Staff',
        question: 'Why does writing 50,000 tiny 200 KB Parquet files per day hurt analytical query performance on S3?',
        options: [
          'S3 does not support files smaller than 1 MB',
          'Query engines spend most of their time on S3 metadata listing, HTTP handshakes, and Parquet footer reads instead of scanning data (the Small-File Problem)',
          'Parquet cannot compress files under 1 MB',
          'Spark refuses to read more than 1,000 files'
        ],
        correctIndex: 1,
        explanation: 'Each tiny file adds S3 API latency, metadata overhead, and task scheduling overhead. Periodic compaction into 128–512 MB files restores scan efficiency.'
      }
    ],

    ste100: {
      definedTerms: [
        { term: 'Batch Processing', definition: 'Offline parallel computation over a large, fixed, immutable dataset.' },
        { term: 'Shuffle', definition: 'The network phase that routes records with the same key to the same reducer node.' },
        { term: 'DAG (Directed Acyclic Graph)', definition: 'A multi-stage execution plan that Spark compiles and runs in memory.' },
        { term: 'Parquet', definition: 'A columnar storage file format that enables column pruning, compression, and predicate pushdown.' },
        { term: 'Data Skew', definition: 'An uneven key distribution that sends most records to one overloaded reducer task.' },
        { term: 'Lakehouse Table Format', definition: 'A metadata layer such as Apache Iceberg that adds ACID snapshots over object storage files.' },
        { term: 'WAP (Write-Audit-Publish)', definition: 'A pattern that writes to a staging branch, runs quality checks, and publishes atomically.' }
      ],
      pass1: {
        title: 'Core Function of Batch Processing',
        summary: 'Batch systems trade real-time speed for massive throughput. Immutable inputs make crash recovery and bug-fix reruns safe.',
        sections: [
          {
            heading: 'Why You Use Batch Processing',
            text: 'Online databases optimize for millisecond queries on small rows. Batch engines scan terabytes of historical files in parallel to build analytics reports, billing tables, and training datasets.'
          },
          {
            heading: 'Map-Shuffle-Reduce Procedure',
            steps: [
              'Map workers read immutable input blocks in parallel.',
              'Each map worker filters data and emits key-value pairs.',
              'The shuffle phase hashes keys and transfers matching keys to the same reducer.',
              'Each reducer aggregates its keys and writes new output files.'
            ]
          },
          {
            heading: 'Core Rules',
            rules: [
              'Never modify raw input files during a batch job.',
              'Apache Spark outperforms classic MapReduce by keeping intermediate DAG stages in memory.',
              'If a Spark worker crashes, Spark recomputes only the lost partition from its DAG lineage.'
            ]
          }
        ]
      },
      pass2: {
        title: 'Columnar Storage, Joins, Skew, and Lakehouse ACID',
        summary: 'Cut I/O with Parquet and broadcast joins. Fix data skew with salting and protect readers with Iceberg snapshots.',
        sections: [
          {
            heading: 'Storage and Join Rules',
            rules: [
              'Store analytical datasets in partitioned Parquet instead of raw JSON or CSV.',
              'Use a Broadcast Join when one table fits in executor RAM to avoid shuffling the large table.',
              'Use a Sort-Merge Join only when both joined tables exceed executor memory.',
              'Target 128 MB to 512 MB per output file to prevent the small-file problem.'
            ]
          },
          {
            heading: 'Skew Mitigation Procedure',
            steps: [
              'Inspect task metrics to find straggler tasks with huge shuffle reads.',
              'Filter null or bot keys before the shuffle when business rules allow.',
              'Append a random salt suffix to hot keys and run a partial aggregation.',
              'Strip the salt and compute the final aggregation in a second stage.'
            ]
          },
          {
            heading: 'Reliability Rules',
            rules: [
              'Use Apache Iceberg or Delta Lake for ACID snapshot isolation, time travel, and safe schema evolution.',
              'Write idempotent partition overwrites rather than blind appends so retries never double-count rows.'
            ]
          }
        ]
      },
      pass3: {
        title: 'Interview Design and Sizing Procedure',
        summary: 'Estimate compressed scan volume, executor count, and output file count. Address skew and idempotent backfills proactively.',
        sections: [
          {
            heading: 'Whiteboard Checklist',
            steps: [
              'Calculate compressed Parquet size and apply column pruning to find real scan bytes.',
              'Divide scan bytes by per-node object-storage throughput to estimate compute time.',
              'Size the worker cluster to finish within the target batch SLA.',
              'Coalesce output partitions so each Parquet file lands near 256 MB.',
              'Schedule dependencies and date-parameterized backfills with an orchestrator such as Airflow.'
            ]
          },
          {
            heading: 'Clear Tradeoff Statements',
            rules: [
              'State the workload separation: "Run heavy OLAP scans on a data lake, never on the primary OLTP database."',
              'State the join choice: "Broadcast tables under 100 MB to eliminate terabyte network shuffles."',
              'State the retry guarantee: "Overwrite logical date partitions atomically so reruns produce identical totals."'
            ]
          }
        ]
      },
      pass4: {
        title: 'Cost Economics, Compaction, and Write-Audit-Publish',
        summary: 'Separate cheap object storage from ephemeral spot compute. Gate production tables with automated quality audits.',
        sections: [
          {
            heading: 'Platform Governance Rules',
            rules: [
              'Run ephemeral Spark clusters on Spot VMs with disaggregated shuffle services to cut compute cost.',
              'Schedule background Iceberg compaction to merge small files and expire old snapshots.',
              'Apply Write-Audit-Publish so failed row-count or reconciliation checks block bad data from production.'
            ]
          },
          {
            heading: 'Architecture Unification',
            rules: [
              'Prefer a unified Kappa or Iceberg lakehouse architecture over dual Lambda codebases to prevent metric drift.',
              'Build immutable derived search or feature indexes offline and swap them atomically into serving systems.'
            ]
          },
          {
            heading: 'When Not to Use Batch Processing',
            rules: [
              'Use stream processing when business value requires sub-second or few-second reaction time.',
              'Do not spin up a distributed Spark cluster for datasets under a few gigabytes that fit on one machine.'
            ]
          }
        ]
      }
    }
  },

  'stream-processing': {
    id: 'stream-processing',
    category: '6. Async Systems, Streams & Pipelines',
    title: 'Stream Processing (Windowing, Watermarks, Flink)',
    subtitle:
      'Computing real-time aggregations, fraud alerts, and stateful joins over unbounded event streams — mastering Event Time vs Processing Time, Tumbling/Sliding/Session Windows, Watermarks, and Flink Checkpointing.',
    readingTime: '26 min',
    sources: [
      'DDIA Ch. 11 — Stream Processing, Reasoning About Time & Stateful Streams',
      'Akidau et al. (Google, VLDB 2015) — The Dataflow Model (Event Time & Watermarks)',
      'Carbone et al. (2015) — Apache Flink & Chandy-Lamport Distributed Snapshots'
    ],
    goals: [
      {
        label: 'Understand',
        text: 'Why reasoning about time is the hardest part of stream processing (Event Time vs Processing Time) and how Watermarks handle out-of-order late events.'
      },
      {
        label: 'Talk Tradeoffs',
        text: 'Choose between Tumbling, Hopping (Sliding), and Session windows, and compare Apache Flink vs Spark Structured Streaming vs Kafka Streams.'
      },
      {
        label: 'Pass Interviews',
        text: 'Design real-time fraud detection, trending-topics counters, or Uber surge-pricing pipelines with bounded state and exact checkpoint recovery.'
      },
      {
        label: 'Apply in Production',
        text: 'Bound RocksDB operator state with TTLs, handle late data (allowed lateness + side outputs), and tune Flink Checkpoints & Savepoints.'
      }
    ],

    levels: {
      layman: {
        headline: 'Counting Cars on a Highway While Traffic Is Still Moving',
        analogy:
          'Batch processing is waiting until midnight, locking the parking garage, and counting every car inside. Stream processing is standing on an overpass with a clicker, continuously reporting "how many cars passed in the last 5 minutes" in real time. The tricky part? Imagine a car whose toll-pass transponder had weak battery and only reported its 2:00 PM crossing at 2:04 PM. Do you count it in the 2:00 PM bucket or the 2:04 PM bucket? That exact puzzle is why real-time stream engines are fascinating.',
        sections: [
          {
            title: 'What Is Stream Processing?',
            body: 'Instead of waiting hours for a nightly batch job, stream processing evaluates events continuously within milliseconds of arrival. It powers credit-card fraud detection ("3 purchases in 2 different countries within 5 minutes"), Uber dynamic surge pricing, live ad-click billing, and real-time operational alerting.'
          },
          {
            title: 'Why Unbounded Streams Need "Windows"',
            body: 'A stream never ends — you cannot wait for "all clicks ever" to compute a sum. Instead, you slice the infinite river of events into finite time buckets called Windows (e.g., every 1 minute or every 5 minutes) and emit a result as each bucket closes.'
          },
          {
            title: 'The Late-Arrival Problem',
            body: 'Phones go through tunnels and upload events minutes later. A smart stream processor waits just long enough for stragglers (using a rule called a Watermark) before declaring a time window "complete," balancing speed against accuracy.'
          }
        ],
        callout: {
          type: 'tip',
          title: 'One-Sentence Mental Model',
          text: 'Stream processing is continuous, low-latency computation over an infinite sequence of events — using Windows to slice time and Watermarks to decide when late events are done arriving.'
        }
      },

      intern: {
        headline: 'Event Time vs Processing Time & The 3 Window Types',
        analogy:
          'Event Time is the timestamp printed on a movie ticket ("Showtime: 7:00 PM"). Processing Time is the clock on the wall when the theater manager counts the ticket stubs at 7:15 PM.',
        sections: [
          {
            title: 'Event Time vs Processing Time (DDIA Ch. 11 Core)',
            bullets: [
              'Event Time: The timestamp when the event actually happened on the user’s device or origin server. Deterministic — replaying yesterday’s Kafka log produces the exact same window totals!',
              'Processing Time: The system clock of the Flink/Spark worker when it happens to process the message. Fast and simple, but completely breaks during consumer lag or backfills (a 1-hour outage dumps 1 hour of events into a single 1-minute window!).',
              'Rule of Thumb: Always default to Event Time for business metrics, billing, and replayable analytics.'
            ]
          },
          {
            title: 'The 3 Essential Window Types',
            bullets: [
              '1. Tumbling Window: Fixed-size, non-overlapping buckets (e.g., `[10:00–10:05)`, `[10:05–10:10)`). Every event belongs to exactly 1 window. Great for per-minute billing or KPI rollups.',
              '2. Hopping (Sliding) Window: Fixed-size, overlapping buckets advancing by a smaller slide interval (e.g., 5-minute window sliding every 1 minute). Great for smooth moving averages and fraud velocity checks.',
              '3. Session Window: Dynamic, gap-based buckets grouped per user/key — closes after N minutes of inactivity (e.g., 30 min gap). Great for user click-session analytics.'
            ]
          }
        ],
        code: `// Apache Flink SQL: 5-Minute Tumbling Window with Event-Time Watermark
CREATE TABLE clicks (
  user_id STRING,
  page_url STRING,
  event_time TIMESTAMP(3),
  -- Allow up to 10 seconds of out-of-order late arrivals
  WATERMARK FOR event_time AS event_time - INTERVAL '10' SECOND
) WITH ('connector' = 'kafka', 'topic' = 'user-clicks', ...);

-- Count clicks per page in every 5-minute Event-Time tumbling window
SELECT
  window_start,
  window_end,
  page_url,
  COUNT(*) AS click_count
FROM TABLE(
  TUMBLE(TABLE clicks, DESCRIPTOR(event_time), INTERVAL '5' MINUTES)
)
GROUP BY window_start, window_end, page_url;`,
        callout: {
          type: 'ddia',
          title: 'Beware Untrusted Device Clocks (DDIA Ch. 11)',
          text: 'A mobile phone’s clock might be set 2 hours in the wrong direction! To fix clock skew, log three timestamps: device event time, device send time, and server receive time — then adjust event time by the offset `(server_receive - device_send)`.'
        }
      },

      junior: {
        headline: 'Watermarks, Late Data Handling & Stream Processing Frameworks',
        analogy:
          'A Watermark is like a bus driver saying: "It is now 8:05 AM; I am reasonably confident all 8:00 AM passengers have boarded, so I am closing the doors and departing." If a late passenger runs up at 8:07 AM, you either drop them, put them on a special late-bus (Side Output), or update the headcount.',
        sections: [
          {
            title: 'How Watermarks Work',
            body: 'A Watermark $W(t)$ is a special monotonic timestamp flowing through the stream asserting: "We expect no more events with `event_time < t`." For example, Bounded-Out-Of-Orderness sets $W = \\max(\\text{seen event\\_time}) - 10\\text{s}$. The moment $W$ passes a window’s end time (e.g., `10:05:00`), Flink triggers and emits that window’s result.',
            bullets: [
              'Small Watermark Delay (e.g., 2s): Lower latency, but more events arrive after the watermark and get treated as late.',
              'Large Watermark Delay (e.g., 2 min): Higher accuracy for slow mobile networks, but you wait 2 extra minutes to see results.'
            ]
          },
          {
            title: '3 Options for Truly Late Events (Arriving After Watermark)',
            bullets: [
              '1. Drop them (default): Simplest; okay for approximate dashboards.',
              '2. Allowed Lateness + Retraction/Update: Keep window state alive for e.g. 1 extra hour and emit updated/corrected totals when late events arrive.',
              '3. Side Output (Late-Data Topic): Route late events to a separate Kafka topic or S3 path for later batch reconciliation.'
            ]
          },
          {
            title: 'Choosing an Engine: Flink vs Kafka Streams vs Spark Structured Streaming',
            bullets: [
              'Apache Flink: True record-at-a-time streaming, sub-second latency, best-in-class Event Time, watermarks, massive RocksDB state, and Chandy-Lamport checkpoints. Gold standard for complex real-time streaming.',
              'Kafka Streams: Lightweight Java library embedded directly inside your microservice (no separate cluster to manage!). Ideal for simple Kafka → Kafka enrichment and stateful microservices.',
              'Spark Structured Streaming: Micro-batch engine (latency ~100ms–seconds). Great if your team already runs Spark and wants unified batch+stream DataFrame code.'
            ]
          }
        ],
        callout: {
          type: 'warn',
          title: 'The Idle Partition Watermark Trap',
          text: 'A Flink operator advances its watermark to the MINIMUM watermark across all its input Kafka partitions. If Partition 7 receives zero traffic for 10 minutes, its watermark freezes — stalling EVERY window across the entire cluster! Fix: configure `withIdleness(Duration.ofSeconds(30))` so idle partitions don’t hold back watermarks.'
        }
      },

      senior: {
        headline: 'Stateful Stream Processing, RocksDB State, Checkpoints & Stream Joins',
        analogy:
          'A stateless filter (`amount > 100`) is easy. A stateful stream job ("has this credit card spent > $5,000 across 3 countries in the last hour?") must remember millions of active keys across crashes without ever double-counting or running out of RAM.',
        sections: [
          {
            title: 'Fault Tolerance via Chandy-Lamport Distributed Snapshots (Flink Checkpointing)',
            body: 'How does Flink recover terabytes of in-flight window/join state with Exactly-Once internal state after a node crash? Periodically (e.g., every 30s), the JobManager injects lightweight Checkpoint Barriers into the input Kafka streams. As barriers flow through operators alongside records, each operator asynchronously snapshots its local RocksDB state (incremental SSTable diffs) + current Kafka offsets to S3. On failure, Flink restores the last completed checkpoint and replays Kafka from those exact offsets — zero lost or double-counted state!'
          },
          {
            title: 'The 3 Types of Stream Joins (DDIA Ch. 11)',
            bullets: [
              '1. Stream-Stream (Windowed) Join: Join `ad_impressions` with `ad_clicks` within a bounded window (e.g., clicks within 15 minutes of impression). Both sides buffer events in state until the window expires.',
              '2. Stream-Table (Enrichment) Join: Join a live `orders` stream against a compacted CDC changelog of `users` (held locally in RocksDB so enrichment takes microseconds with zero remote DB queries!).',
              '3. Table-Table Join: Maintain a live materialized view joining two CDC streams (e.g., `orders` ⋈ `payments` → live `order_status` view).'
            ]
          },
          {
            title: 'Bounding State Size (Preventing Infinite Memory Growth)',
            body: 'In an unbounded stream, state without a TTL grows forever until disk/RAM explodes! Always set State TTL (e.g., expire user session/dedup state after 24 hours) and use RocksDB state backend (spills to local NVMe SSD) when state exceeds JVM heap (~tens of GBs to TBs).'
          }
        ],
        code: `// Flink KeyedProcessFunction Concept: Bounded State + Event-Time Timer
// Pattern: Real-time Fraud Velocity Alert (> $5,000 spent in 10 min)
// 1. Key stream by card_id -> local RocksDB state per card
// 2. Configure StateTtlConfig (expire state after 1 hour of inactivity)
// 3. On each transaction:
//    - Add amount to RollingWindowState (evict entries > 10m old)
//    - If sum > 5000_00 -> emit FraudAlert immediately!
// 4. Register Event-Time Timer to clean up state when watermark passes T + 10m
// 5. Flink incremental checkpoints snapshot RocksDB + Kafka offsets to S3 every 30s`,
        callout: {
          type: 'ddia',
          title: 'End-to-End Exactly-Once in Flink Requires Transactional/Idempotent Sinks',
          text: 'Flink Checkpointing guarantees exactly-once INTERNAL operator state. For external outputs, pair Flink with either a Two-Phase Commit sink (Kafka transactional sink) or an idempotent upsert sink (Postgres `ON CONFLICT DO UPDATE`, Cassandra, Elasticsearch).'
        }
      },

      staff: {
        headline: 'Backpressure Propagation, Savepoints, State Evolution & Unified Batch+Stream',
        analogy:
          'At Staff scale, a single slow Elasticsearch sink doesn’t just lag — its backpressure ripples upstream through Flink’s credit-based network buffers, stalls checkpoint barrier alignment, and causes checkpoint timeouts across a 100-node job.',
        sections: [
          {
            title: 'Unaligned Checkpoints & Backpressure Physics',
            bullets: [
              'Credit-Based Backpressure: When a downstream sink slows down, its network buffers fill up and stop granting credits upstream, naturally throttling Kafka ingestion without dropping messages or OOMing.',
              'The Barrier Alignment Trap: Under heavy backpressure, traditional Aligned Checkpoints wait for barriers stuck behind full buffers, causing checkpoints to time out and fail repeatedly! Unaligned Checkpoints (Flink 1.11+) let barriers overtake in-flight buffers and snapshot the buffered records directly — keeping checkpoints fast even under severe backpressure.'
            ]
          },
          {
            title: 'Checkpoints vs Savepoints (Zero-Downtime Upgrades & Rescaling)',
            bullets: [
              'Checkpoints: Lightweight, incremental, engine-managed snapshots for automatic crash recovery.',
              'Savepoints: Portable, user-triggered canonical snapshots used to upgrade Flink code, change cluster parallelism (e.g., rescale from 32 to 64 slots), A/B test a new algorithm on live state, or migrate clusters without losing a single byte of stateful history.'
            ]
          },
          {
            title: 'Handling Massive State Recovery & Two-Phase Pre-Aggregation',
            body: 'If a viral trending-topic key hits 500k events/sec in a `keyBy(hashtag)` Flink job, that single subtask becomes a bottleneck and stalls the whole pipeline. Staff engineers apply Local-Global (Mini-Batch) Pre-Aggregation before the shuffle (`keyBy`), collapsing 500k events/sec into ~100 pre-aggregated deltas/sec per upstream worker before sending to the final reducer.'
          }
        ],
        callout: {
          type: 'tip',
          title: 'The "Do You Even Need Flink?" Check (Staff Signal)',
          text: 'Flink adds real operational complexity (state schema migration, checkpoint tuning, watermark debugging). If a 5-minute freshness SLA is acceptable, a simple incremental Spark/dbt job over Iceberg is 10x cheaper to operate. Reach for Flink when you genuinely need sub-second to few-second stateful reactions (fraud, live bidding, surge pricing, real-time anomaly detection).'
        }
      }
    },

    designPattern: {
      patternName: 'Event-Time Stateful Stream Processing & Checkpointed Pipeline Pattern',
      category: 'Real-Time Analytics & Low-Latency Event Processing Pattern',
      context:
        'A system must compute continuous aggregations, windowed joins, or pattern detection over high-throughput unbounded event streams (fraud detection, real-time ad billing, ride-share surge pricing, live metrics) with sub-second to few-second latency.',
      problem:
        'How do you produce accurate, deterministic results over out-of-order, late-arriving streams while maintaining terabytes of stateful aggregations that survive machine crashes without double-counting?',
      forces: [
        'Latency vs. Completeness: Closing windows early lowers latency but misses late mobile events; waiting longer increases freshness lag.',
        'State Size vs. Speed: Keeping state in JVM heap is fast but OOMs at scale; RocksDB scales to terabytes on NVMe with serialization overhead.',
        'Exactness vs. Complexity: At-least-once stateless consumers are simple; checkpointed stateful Flink pipelines require careful state TTLs, watermark tuning, and savepoint discipline.'
      ],
      solution:
        'Ingest events via a partitioned log (Kafka) into a stateful stream processor (Apache Flink) keyed by entity. Process using Event Time with Bounded-Out-Of-Orderness Watermarks (plus idle-partition detection and side outputs for late data), back state with incremental-checkpointed RocksDB + TTLs, and write to idempotent or transactional sinks.',
      consequences: {
        benefits: [
          'Sub-second to few-second end-to-end insight and automated reaction latency.',
          'Deterministic Event-Time results even during consumer lag or historical log replays.',
          'Exact internal state recovery across crashes via Chandy-Lamport distributed checkpoints.'
        ],
        liabilities: [
          'High operational complexity (watermarks, backpressure, state migration, RocksDB tuning).',
          'Unbounded state bugs (missing TTLs) cause gradual disk/memory exhaustion.',
          'Late data after allowed lateness requires explicit side-output reconciliation.'
        ]
      },
      antiPatterns: [
        {
          name: 'Using Processing Time for Financial / Billing Windows',
          desc: 'Any 10-minute consumer outage or replay collapses 10 minutes of events into a single 1-minute window, corrupting billing and alerts.'
        },
        {
          name: 'Stateful Operators Without State TTL',
          desc: 'Accumulating per-user or per-session state indefinitely without expiration guarantees eventual disk/RAM exhaustion.'
        },
        {
          name: 'Blocking Synchronous DB Lookups Inside Stream Operators',
          desc: 'Calling Postgres synchronously per event caps throughput at a few hundred events/sec and triggers massive backpressure; use Stream-Table CDC joins or Async I/O with local caching instead.'
        }
      ],
      realWorldExamples: [
        'Uber: Runs Apache Flink on massive Kafka streams for real-time dynamic surge pricing, ETA calculations, and marketplace balancing.',
        'Alibaba / Stripe: Uses Flink for real-time fraud velocity scoring and sub-second payment anomaly detection during peak Singles’ Day / Black Friday traffic.',
        'Netflix: Uses Flink in its Keystone streaming platform to process trillions of playback telemetry events per day into real-time QoS alerts and Iceberg tables.'
      ]
    },

    simulatorPatterns: [
      {
        id: 'tumbling-watermark',
        name: 'Event-Time Tumbling Window + Watermark',
        bestFor: 'Exact 1-minute/5-minute metrics, ad billing, real-time KPIs',
        nodes: {
          app: 'Kafka Stream (Out-of-Order Events)',
          cache: 'Flink Operator (RocksDB + Watermark)',
          db: 'Idempotent Sink / Iceberg'
        },
        steps: [
          'Events arrive slightly out of order (e.g., `10:04:58`, `10:05:03`, `10:04:59`).',
          'Watermark advances as `max_event_time - 10s`, tracking stream completeness.',
          'Events accumulate in their exact Event-Time bucket (`[10:00, 10:05)` or `[10:05, 10:10)`).',
          'Once Watermark crosses `10:05:00`, Flink closes `[10:00, 10:05)`, emits the final count, and routes any super-late stragglers to a Side Output.'
        ],
        tradeoff: 'Deterministic results even during lag or replays. Downside: window emission is delayed by the watermark bound (e.g., 10s).'
      },
      {
        id: 'stream-table-enrichment',
        name: 'Stream-Table Enrichment Join (CDC + Flink)',
        bestFor: 'Enriching high-volume click/order streams without querying OLTP DBs',
        nodes: {
          app: 'Live Clicks Stream + CDC Users Table',
          cache: 'Flink Local RocksDB State Store',
          db: 'Enriched Output Stream'
        },
        steps: [
          'Debezium streams `users` table changes into a log-compacted Kafka topic.',
          'Flink maintains a local RocksDB copy of `users` keyed by `user_id` right next to the stream operator.',
          'As live `clicks` arrive (keyed by `user_id`), Flink looks up the user profile locally in microseconds.',
          'Zero remote network calls to Postgres — handles 500k+ enrichments/sec effortlessly.'
        ],
        tradeoff: 'Massive throughput and zero OLTP DB load. Downside: state size grows with the dimension table (requires RocksDB + disk).'
      },
      {
        id: 'checkpoint-recovery',
        name: 'Chandy-Lamport Distributed Checkpointing',
        bestFor: 'Exactly-once stateful recovery across multi-node crashes',
        nodes: {
          app: 'Kafka Offsets + Checkpoint Barriers',
          cache: 'Flink Operators (Async Snapshot)',
          db: 'S3 Checkpoint Store'
        },
        steps: [
          'Every 30s, Flink JobManager injects Checkpoint Barrier #42 into all Kafka source partitions.',
          'As Barrier #42 passes each operator, it asynchronously uploads incremental RocksDB SSTable diffs + Kafka offsets to S3.',
          'Worker Node #7 crashes 12 seconds later, losing its local RAM and NVMe.',
          'Flink spins up a replacement node, downloads Checkpoint #42 from S3, and replays Kafka from exact Barrier #42 offsets — zero double-counting.'
        ],
        tradeoff: 'Strong fault tolerance without stopping the stream. Downside: heavy backpressure can delay aligned barriers (solved by unaligned checkpoints).'
      }
    ],

    tradeoffMatrix: [
      {
        strategy: 'Apache Flink',
        readLatency: 'Sub-second (10–100 ms)',
        writeLatency: 'Sub-second (record-at-a-time)',
        consistency: 'Exactly-once internal state',
        durability: 'High (S3 incremental checkpoints)',
        bestUseCase: 'Fraud detection, complex Event-Time windows, TB state'
      },
      {
        strategy: 'Kafka Streams',
        readLatency: 'Low (10–50 ms)',
        writeLatency: 'Low (embedded library)',
        consistency: 'Exactly-once (Kafka → Kafka)',
        durability: 'High (changelog Kafka topics)',
        bestUseCase: 'Lightweight microservice stream apps with no separate cluster'
      },
      {
        strategy: 'Spark Structured Streaming',
        readLatency: 'Medium (0.5–10s micro-batch)',
        writeLatency: 'Medium (batched commits)',
        consistency: 'Exactly-once (checkpointed)',
        durability: 'High (S3 / Iceberg)',
        bestUseCase: 'Unified batch + near-real-time lakehouse ingestion'
      },
      {
        strategy: 'Tumbling vs Sliding vs Session',
        readLatency: 'Window-end + watermark',
        writeLatency: 'Depends on overlap factor',
        consistency: 'Deterministic (Event Time)',
        durability: 'Checkpointed state',
        bestUseCase: 'Tumbling: KPIs; Sliding: fraud velocity; Session: user visits'
      }
    ],

    capacityMath: {
      scenario: 'Interview Sizing Example: Real-Time Fraud Detection (100k tx/sec, 1-Hour Sliding Window in Flink)',
      steps: [
        '1. Active Keys & State Size: 20M active credit cards/hour; storing compact 1-hour rolling velocity summary per card ≈ 200 bytes (including RocksDB key/metadata) → 20M × 200 B = 4 GB live state (tiny — fits in RAM or fast local NVMe!).',
        '2. Raw Event Window (If Storing Every Tx): 100k tx/sec × 3,600s = 360M events × 100 B = 36 GB live state (must use RocksDB state backend, not JVM heap).',
        '3. Compute Parallelism: Each Flink task slot processes ~5,000 stateful tx/sec comfortably → 100,000 / 5,000 = 20 task slots minimum; provision 32–48 slots (matching Kafka partition count = 48) for 2x peak headroom.',
        '4. Checkpoint Bandwidth (30s Interval): Incremental RocksDB checkpoint uploads only dirty SSTables (~100k tx/sec × 30s × 100 B ≈ 300 MB every 30s = 10 MB/sec to S3 — easily handled).',
        '5. End-to-End Latency Budget: Kafka produce (5 ms) + Flink process (15 ms) + alert sink (10 ms) ≈ ~30–50 ms p99 (for immediate velocity threshold alerts without waiting for window close).'
      ]
    },

    interviewPlaybook: {
      scripts: [
        {
          level: 'Junior Bar',
          prompt: 'How would you build a real-time dashboard showing active clicks per URL over the last 5 minutes?',
          answer:
            '"I would stream click events into Kafka and consume them with Apache Flink using a 5-minute Event-Time Sliding (Hopping) Window advancing every 1 minute, with a 10-second watermark to tolerate out-of-order network arrivals. Flink writes the updated counts idempotently to Redis or ClickHouse for fast dashboard reads."'
        },
        {
          level: 'Senior Bar',
          prompt: 'Mobile users frequently go offline in subways and upload events 15 minutes late. How do you keep our real-time ad-billing pipeline accurate without delaying dashboards by 15 minutes?',
          answer:
            '"I set a tight Event-Time Watermark (e.g., 30 seconds) so live dashboards emit quickly for 98% of traffic, AND configure Allowed Lateness (e.g., 30 minutes) so Flink updates the billing window with retractions/upserts when subway users reconnect. Events arriving even later than 30 minutes are routed to a Side Output topic and reconciled into our Iceberg billing ledger by a nightly batch job."'
        },
        {
          level: 'Staff Bar',
          prompt: 'Our 48-slot Flink job suffers checkpoint timeouts whenever downstream Elasticsearch slows down, and one viral hashtag is pegging a single Flink subtask at 100% CPU. How do you fix both?',
          answer:
            '"First, slow Elasticsearch creates backpressure that delays checkpoint barrier alignment; I enable Unaligned Checkpoints (so barriers overtake full network buffers) and add Async I/O + batched bulk writes to smooth sink latency. Second, for the viral hashtag hot key, I insert a Local-Global Mini-Batch Pre-Aggregation before `keyBy(hashtag)` so each upstream slot collapses thousands of increments into a single partial sum per second before shuffling. Finally, I ensure `withIdleness` is set on Kafka sources so quiet partitions never stall watermarks."'
        }
      ],
      traps: [
        {
          question: 'Trap 1: "If we use Processing Time instead of Event Time, isn’t our stream pipeline faster and just as accurate?"',
          answer:
            'It is slightly simpler, but NOT accurate! If a consumer lags for 20 minutes or you replay yesterday’s Kafka log to fix a bug, Processing Time dumps all 20 minutes of events into a single 1-minute bucket, producing completely bogus spikes.'
        },
        {
          question: 'Trap 2: "Why did our Flink window stop emitting results completely at 3:00 AM when traffic dropped?"',
          answer:
            'Idle Partition Watermark stall! Because a Flink operator’s watermark is the MINIMUM across all input partitions, even ONE idle Kafka partition with no new events freezes the watermark globally until you configure source idleness (`withIdleness`).'
        },
        {
          question: 'Trap 3: "Does Flink’s Exactly-Once Checkpointing prevent duplicate rows in Postgres automatically?"',
          answer:
            'No! Checkpointing guarantees exactly-once INTERNAL state. On crash recovery, Flink replays events since the last checkpoint and will re-emit output to Postgres unless your sink is idempotent (`INSERT ... ON CONFLICT DO UPDATE`) or transactional (2PC).'
        }
      ]
    },

    githubRepos: [
      {
        name: 'apache/flink',
        url: 'https://github.com/apache/flink',
        tag: 'Stream Engine',
        description: 'Industry-leading stateful stream processor featuring Event-Time watermarks, RocksDB state, and Chandy-Lamport checkpoints.'
      },
      {
        name: 'risingwavelabs/risingwave',
        url: 'https://github.com/risingwavelabs/risingwave',
        tag: 'Streaming SQL DB',
        description: 'Cloud-native Postgres-compatible streaming database for maintaining real-time incremental materialized views.'
      },
      {
        name: 'bytewax/bytewax',
        url: 'https://github.com/bytewax/bytewax',
        tag: 'Python + Rust',
        description: 'Lightweight Python/Rust stateful stream processing framework built on Timely Dataflow.'
      }
    ],

    drills: [
      {
        id: 'stream-drill-1',
        difficulty: 'Junior → Senior',
        title: 'Drill 1: Pick the Right Window for 3 Real-World Scenarios',
        prompt:
          'Choose Tumbling, Sliding (Hopping), or Session windows for each: (A) Hourly cloud compute billing per customer, (B) "Alert if > 5 failed logins in any 2-minute span" evaluated every 10 seconds, (C) Measuring average user shopping-cart visit duration where visits end after 20 minutes of inactivity.',
        hints: [
          'Does billing want overlapping or non-overlapping intervals?',
          'Which window type adapts dynamically to inactivity gaps?'
        ],
        solution:
          '• (A) Hourly Billing → Tumbling Window (1 hour): Non-overlapping, every usage event billed in exactly 1 hour.\n• (B) Failed Login Velocity → Sliding/Hopping Window (size 2 min, slide 10s): Smooth overlapping checks catch bursts straddling minute boundaries.\n• (C) Shopping Visit Duration → Session Window (20 min inactivity gap): Dynamically groups bursts of user clicks separated by idle gaps.'
      },
      {
        id: 'stream-drill-2',
        difficulty: 'Senior',
        title: 'Drill 2: Diagnose a 3 AM Flink Window Freeze',
        prompt:
          'Your Flink job reads a 16-partition Kafka topic (`country` as key) and computes 1-minute Event-Time tumbling windows. During daytime it works great. At 3:00 AM, Antarctica/small-region Partition 14 gets zero traffic for 2 hours — and ALL 16 partitions stop emitting window results! Why, and how do you fix it?',
        hints: [
          'How does Flink compute the watermark when merging 16 parallel Kafka partitions?',
          'Minimum of 16 numbers where one number is stuck at 2:59 AM...'
        ],
        solution:
          '1. Root cause: Flink computes the downstream watermark as `min(watermark_p0, ..., watermark_p15)`. Because Partition 14 received no events, its watermark stayed stuck at 2:59 AM, holding back the global watermark so no 3:00 AM+ windows could close.\n2. Fix: Configure `WatermarkStrategy.withIdleness(Duration.ofSeconds(30))` so Flink temporarily marks Partition 14 as idle after 30s of silence and excludes it from the minimum watermark calculation until traffic resumes.'
      },
      {
        id: 'stream-drill-3',
        difficulty: 'Staff',
        title: 'Drill 3: Design Real-Time Ad-Click Attribution (Stream-Stream Join at 200k/sec)',
        prompt:
          'Ad impressions arrive at 200,000/sec; clicks arrive at 10,000/sec (up to 30 minutes after an impression). You need to join every click with its matching impression in real time for advertiser billing, without OOMing your stream cluster. Size the state and design the Flink pipeline.',
        hints: [
          'How many impressions accumulate in 30 minutes at 200k/sec?',
          'How do you bound state and handle clicks arriving 35 minutes later?'
        ],
        solution:
          '1. State Sizing: 200,000 impressions/sec × 1,800s (30 min) = 360M impressions in state. At ~100 bytes/impression = ~36 GB live state → use RocksDB state backend on NVMe (spread across 48 slots = < 1 GB/slot!).\n2. Pipeline: Key both `impressions` and `clicks` Kafka topics by `impression_id` (48 partitions). Use a Flink Interval Join (`click.ts BETWEEN imp.ts AND imp.ts + 30m`) with State TTL = 35m so expired impressions are automatically pruned.\n3. Late Clicks (> 30m): Route unmatched late clicks to a Side Output → Iceberg batch reconciliation job so zero billable clicks are lost.'
      }
    ],

    ankiDeck: [
      {
        id: 'stream-anki-1',
        level: 'Intern',
        tag: 'Must Remember · Time',
        front: 'What is the difference between Event Time and Processing Time in stream processing?',
        back: 'Event Time is when the event actually occurred at the source (deterministic across lag/replays). Processing Time is the worker’s wall-clock time when processing it (breaks during outages/backfills).'
      },
      {
        id: 'stream-anki-2',
        level: 'Junior',
        tag: 'Must Remember · Watermarks',
        front: 'What is a Watermark in Apache Flink / Dataflow?',
        back: 'A monotonic timestamp $W(t)$ flowing through the stream asserting "no more events with `event_time < t` are expected," which triggers Event-Time windows ending at or before $t$ to close and emit.'
      },
      {
        id: 'stream-anki-3',
        level: 'Junior',
        tag: 'Must Remember · Windows',
        front: 'Distinguish Tumbling, Hopping (Sliding), and Session windows in one line each.',
        back: '• Tumbling: Fixed-size, non-overlapping buckets.\n• Hopping/Sliding: Fixed-size, overlapping buckets advancing by a smaller slide.\n• Session: Dynamic buckets closed after a gap of inactivity per key.'
      },
      {
        id: 'stream-anki-4',
        level: 'Senior',
        tag: 'Must Remember · Fault Tolerance',
        front: 'How does Apache Flink achieve Exactly-Once internal state recovery after a worker crash?',
        back: 'Chandy-Lamport distributed checkpoints: Checkpoint barriers flow through the stream, triggering operators to asynchronously snapshot incremental RocksDB state + Kafka offsets to S3.'
      },
      {
        id: 'stream-anki-5',
        level: 'Staff',
        tag: 'Must Remember · Operations',
        front: 'What is the difference between a Flink Checkpoint and a Savepoint?',
        back: 'Checkpoints are automatic, lightweight incremental snapshots for crash recovery. Savepoints are manual, portable canonical snapshots for zero-downtime code upgrades, rescaling parallelism, and cluster migrations.'
      }
    ],

    quiz: [
      {
        id: 'stream-q1',
        level: 'Intern',
        question: 'Why does using Processing Time break a 5-minute billing window when a Kafka consumer lags for 30 minutes and then catches up?',
        options: [
          'Kafka deletes messages after 5 minutes',
          'All 30 minutes of backlogged events get dumped into a single 5-minute Processing-Time window, creating massive artificial spikes',
          'Processing Time requires NTP synchronization with mobile phones',
          'Flink does not support Processing Time'
        ],
        correctIndex: 1,
        explanation: 'Processing Time uses the worker’s current wall clock. Catching up on a 30-minute backlog stamps all those historical events with "now," collapsing 30 minutes of data into one bucket.'
      },
      {
        id: 'stream-q2',
        level: 'Junior',
        question: 'You want to measure the duration of each user’s continuous website visit, where a visit ends after 15 minutes of inactivity. Which window type fits?',
        options: [
          'Tumbling Window (15 min)',
          'Hopping Window (15 min size, 1 min slide)',
          'Session Window (15 min gap)',
          'Global Window'
        ],
        correctIndex: 2,
        explanation: 'Session windows dynamically group per-key events separated by less than the inactivity gap and close once 15 minutes pass with no new events for that user.'
      },
      {
        id: 'stream-q3',
        level: 'Senior',
        question: 'In a multi-partition Kafka → Flink pipeline, one quiet partition receives zero events for 1 hour and stalls ALL Event-Time windows globally. What is the fix?',
        options: [
          'Switch to Processing Time',
          'Configure `withIdleness()` on the WatermarkStrategy so idle partitions do not hold back the minimum watermark',
          'Increase RocksDB disk size',
          'Disable checkpointing'
        ],
        correctIndex: 1,
        explanation: 'Downstream watermarks advance at the minimum of all input partition watermarks. Marking silent partitions idle allows the global watermark to keep progressing.'
      },
      {
        id: 'stream-q4',
        level: 'Staff',
        question: 'A Flink job experiences severe downstream backpressure, causing Checkpoint Barriers to queue behind full network buffers and repeatedly time out. What Flink feature directly solves this?',
        options: [
          'Unaligned Checkpoints (letting barriers overtake in-flight buffers and snapshotting buffered records)',
          'Disabling State TTLs',
          'Switching from RocksDB to JSON files',
          'Removing partition keys'
        ],
        correctIndex: 0,
        explanation: 'Unaligned Checkpoints bypass barrier alignment delays under backpressure by persisting in-flight network buffer records as part of the checkpoint snapshot.'
      }
    ],

    ste100: {
      definedTerms: [
        { term: 'Event Time', definition: 'The timestamp when an event actually occurs at the source device or server.' },
        { term: 'Processing Time', definition: 'The local wall-clock time of the stream worker when it processes an event.' },
        { term: 'Window', definition: 'A finite time bucket that groups unbounded stream events for aggregation.' },
        { term: 'Watermark', definition: 'A monotonic timestamp asserting that the stream expects no older events before that time.' },
        { term: 'State Backend', definition: 'Local storage such as RocksDB that holds operator state across millions of keys.' },
        { term: 'Checkpoint', definition: 'An automatic distributed snapshot of operator state and source offsets for crash recovery.' },
        { term: 'Savepoint', definition: 'A manual portable snapshot used for code upgrades, rescaling, and cluster migrations.' }
      ],
      pass1: {
        title: 'Core Function of Stream Processing',
        summary: 'Stream processing computes real-time results over infinite event streams. Use event time and windows to slice time accurately.',
        sections: [
          {
            heading: 'Why You Use Stream Processing',
            text: 'Batch jobs wait minutes or hours before producing results. Stream engines evaluate events within milliseconds to power fraud alerts, live pricing, and operational monitoring.'
          },
          {
            heading: 'Basic Windowed Stream Procedure',
            steps: [
              'The stream engine reads keyed events from Kafka partitions.',
              'Each event enters the window bucket matching its event time.',
              'The operator updates local state for that key and window.',
              'The watermark advances as newer events arrive.',
              'When the watermark passes window end, the operator emits the result.'
            ]
          },
          {
            heading: 'Core Rules',
            rules: [
              'Use event time instead of processing time so lag and replays produce identical results.',
              'Use tumbling windows for non-overlapping KPIs, hopping windows for moving averages, and session windows for user visits.',
              'Adjust mobile device timestamps against server receive time to correct skewed client clocks.'
            ]
          }
        ]
      },
      pass2: {
        title: 'Watermarks, Stateful Joins, and Checkpoint Recovery',
        summary: 'Balance latency and completeness with watermarks. Bound operator state with TTLs and recover crashes via checkpoints.',
        sections: [
          {
            heading: 'Engine and Late-Data Rules',
            rules: [
              'Use Apache Flink for sub-second stateful pipelines with complex event-time windows.',
              'Use Kafka Streams for lightweight embedded Kafka-to-Kafka microservice enrichment.',
              'Use Spark Structured Streaming when micro-batch latency fits a unified Spark codebase.',
              'Configure allowed lateness for window updates and route very late events to a side output.'
            ]
          },
          {
            heading: 'Checkpoint Recovery Procedure',
            steps: [
              'The JobManager injects checkpoint barriers into every input partition.',
              'Each operator writes incremental RocksDB state diffs and offsets to object storage.',
              'On worker crash, Flink launches a replacement task.',
              'Flink loads the latest checkpoint and replays Kafka from those exact offsets.'
            ]
          },
          {
            heading: 'Stateful Production Controls',
            rules: [
              'Configure source idleness so quiet Kafka partitions do not freeze the global watermark.',
              'Set a State TTL on every keyed operator so state cannot grow without limit.',
              'Pair Flink with idempotent or transactional sinks to achieve end-to-end exactly-once output.'
            ]
          }
        ]
      },
      pass3: {
        title: 'Interview Design and Sizing Procedure',
        summary: 'State the time semantics, window type, state size, and late-data plan. Size RocksDB state and task slots clearly.',
        sections: [
          {
            heading: 'Whiteboard Checklist',
            steps: [
              'Select event time and define the watermark delay bound.',
              'Pick tumbling, hopping, or session windows to match the business rule.',
              'Multiply active keys by per-key state bytes to size RocksDB storage.',
              'Match Flink task slot count to Kafka partition count with peak headroom.',
              'Define late-data side outputs and idempotent sink writes.'
            ]
          },
          {
            heading: 'Clear Tradeoff Statements',
            rules: [
              'State the watermark tradeoff: "A shorter watermark lowers alert latency but classifies more slow mobile events as late."',
              'State the join pattern: "Use a stream-table CDC join in RocksDB instead of synchronous database lookups per event."',
              'State the sink boundary: "Checkpoints protect internal state, so the external sink must still execute idempotent upserts."'
            ]
          }
        ]
      },
      pass4: {
        title: 'Backpressure Physics, Savepoints, and Skew Control',
        summary: 'Keep checkpoints alive under sink backpressure and collapse hot keys before shuffles. Avoid Flink when simple batch meets SLA.',
        sections: [
          {
            heading: 'High-Scale Stability Rules',
            rules: [
              'Enable Unaligned Checkpoints so checkpoint barriers overtake full network buffers during sink backpressure.',
              'Use Savepoints before code upgrades or parallelism rescaling to preserve stateful history without downtime.',
              'Insert local-global mini-batch pre-aggregation before keyBy to stop viral hot keys from overloading one subtask.'
            ]
          },
          {
            heading: 'Sink and State Operations',
            rules: [
              'Use asynchronous I/O and batched bulk writes when writing to slower search or analytics sinks.',
              'Use RocksDB on local NVMe with incremental checkpoints when live operator state exceeds JVM heap.'
            ]
          },
          {
            heading: 'When Not to Use Stream Processing',
            rules: [
              'Do not operate Flink when a 5-minute freshness SLA meets business needs; use incremental batch over Iceberg.',
              'Keep stateless event routing in simple consumers rather than a stateful stream cluster.'
            ]
          }
        ]
      }
    }
  }
};
