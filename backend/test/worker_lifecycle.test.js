import test from 'node:test';
import assert from 'node:assert/strict';
import photoQueue, { InProcessPhotoQueue } from '../src/config/queue.js';
import { getMemoryUsage, HOSTING_LIMITS } from '../src/utils/resourceMonitor.js';

test('Worker Lifecycle: In-Process Queue initializes without Docker or Redis', async () => {
  assert.ok(photoQueue, 'photoQueue instance must exist');
  assert.ok(photoQueue instanceof InProcessPhotoQueue, 'photoQueue must be an InProcessPhotoQueue instance');
  
  const stats = photoQueue.getStats();
  assert.strictEqual(stats.type, 'in-process-js', 'Queue type must be in-process-js');
  assert.strictEqual(stats.concurrency, 1, 'Default queue concurrency must be bounded to 1 for shared hosting');
  assert.strictEqual(stats.activeCount, 0, 'Initial active count must be 0');
});

test('Worker Lifecycle: Queue respects deduplication and concurrency controls', async () => {
  const customQueue = new InProcessPhotoQueue({ concurrency: 1 });
  customQueue.pause(); // Pause so jobs accumulate in queue

  const job1 = await customQueue.add('test-job', { photoId: 'photo_test_1', filePath: 'fake/path/1.jpg', eventId: 'event_1' }, { jobId: 'job_test_1' });
  assert.strictEqual(job1.id, 'job_test_1');

  // Attempt duplicate enqueue of the same jobId
  const duplicate = await customQueue.add('test-job', { photoId: 'photo_test_1', filePath: 'fake/path/1.jpg', eventId: 'event_1' }, { jobId: 'job_test_1' });
  assert.strictEqual(duplicate.id, 'job_test_1');

  const stats = customQueue.getStats();
  assert.strictEqual(stats.pendingCount, 1, 'Deduplication must prevent duplicate queue entries');

  await customQueue.close(100);
});

test('Resource Monitor: Memory limits and statistics are accurately computed', async () => {
  const mem = getMemoryUsage();
  assert.ok(mem.rssMb > 0, 'RSS memory must be positive');
  assert.ok(mem.heapUsedMb > 0, 'Heap used must be positive');
  assert.ok(mem.heapTotalMb >= mem.heapUsedMb, 'Heap total must be >= heap used');
  
  assert.strictEqual(HOSTING_LIMITS.cpuCoreEquivalent, 0.9, 'Documented CPU core equivalent is 0.9');
  assert.strictEqual(HOSTING_LIMITS.maxMemoryMb, 2048, 'Documented memory limit is 2 GiB');
  assert.strictEqual(HOSTING_LIMITS.maxPids, 25, 'Documented max tasks/PIDs is 25');
  assert.strictEqual(HOSTING_LIMITS.maxStorageGb, 25, 'Documented storage quota is 25 GB');
});
