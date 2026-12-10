import { CACHING_TOPIC } from './caching.js';
import { MODULE1_TOPICS } from './module1_foundations.js';
import { MODULE2_TOPICS } from './module2_networking.js';
import { MODULE3_TOPICS } from './module3_probabilistic.js';
import { MODULE4_TOPICS } from './module4_storage.js';
import { MODULE5_TOPICS } from './module5_distributed_data.js';
import { MODULE6_TOPICS } from './module6_async_streams.js';
import { MODULE7_TOPICS } from './module7_resilience_ops.js';
import { MODULE8A_TOPICS } from './module8a_case_studies.js';
import { MODULE8B_TOPICS } from './module8b_case_studies.js';

export const ALL_TOPICS = {
  ...MODULE1_TOPICS,
  ...MODULE2_TOPICS,
  caching: CACHING_TOPIC,
  ...MODULE3_TOPICS,
  ...MODULE4_TOPICS,
  ...MODULE5_TOPICS,
  ...MODULE6_TOPICS,
  ...MODULE7_TOPICS,
  ...MODULE8A_TOPICS,
  ...MODULE8B_TOPICS
};
