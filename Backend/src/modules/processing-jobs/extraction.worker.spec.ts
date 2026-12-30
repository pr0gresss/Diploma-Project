import { ConfigService } from '@nestjs/config';
import { ExtractionWorker } from './extraction.worker.js';
import { ProcessingJobsService } from './processing-jobs.service.js';
import type { ObjectStorage } from '../../infrastructure/storage/object-storage.interface.js';

describe('Extraction polling and recovery', () => {
  it.each([undefined, 'test-shared-token'])(
    'uses optional Tika authentication (%s)',
    async (token) => {
      const request = vi.fn().mockResolvedValue(new Response('extracted text'));
      vi.stubGlobal('fetch', request);
      const jobs = {
        recoverStaleJobs: vi.fn().mockResolvedValue(0),
        claimNextJob: vi
          .fn()
          .mockResolvedValue({ id: 'job', material: { storageKey: 'file' } }),
        completeExtraction: vi.fn(),
        failExtraction: vi.fn(),
      };
      try {
        const worker = new ExtractionWorker(
          new ConfigService({
            PROCESSING_WORKER_ENABLED: 'true',
            TIKA_URL: 'https://tika.example.com',
            TIKA_API_TOKEN: token,
          }),
          jobs as unknown as ProcessingJobsService,
          {
            get: vi.fn().mockResolvedValue(Buffer.from('document')),
          } as unknown as ObjectStorage,
        );
        await worker.runOnce();
        const headers = request.mock.calls[0][1].headers;
        expect(headers.Authorization).toBe(
          token ? `Bearer ${token}` : undefined,
        );
        expect(jobs.completeExtraction).toHaveBeenCalledWith(
          'job',
          'extracted text',
        );
      } finally {
        vi.unstubAllGlobals();
      }
    },
  );
  it.each(['txt', 'md', 'csv'])('extracts %s without Tika', async (ext) => {
    const jobs = {
      recoverStaleJobs: vi.fn(),
      claimNextJob: vi.fn().mockResolvedValue({
        id: 'job',
        material: { storageKey: 'original.' + ext },
      }),
      completeExtraction: vi.fn(),
      failExtraction: vi.fn(),
    };
    const worker = new ExtractionWorker(
      new ConfigService({ PROCESSING_WORKER_ENABLED: 'true', TIKA_URL: '' }),
      jobs as unknown as ProcessingJobsService,
      {
        get: async () => Buffer.from('\ufeffŽąsis,東京'),
      } as unknown as ObjectStorage,
    );
    await worker.runOnce();
    expect(jobs.claimNextJob).toHaveBeenCalledWith(true);
    expect(jobs.completeExtraction).toHaveBeenCalledWith('job', 'Žąsis,東京');
  });
  function setup(values: Record<string, unknown> = {}) {
    const jobs = {
      recoverStaleJobs: vi.fn().mockResolvedValue(0),
      claimNextJob: vi.fn().mockResolvedValue(null),
    };
    const worker = new ExtractionWorker(
      new ConfigService(values),
      jobs as unknown as ProcessingJobsService,
      {} as ObjectStorage,
    );
    return { jobs, worker };
  }
  it('can be completely disabled for scripts and tests', async () => {
    const { jobs, worker } = setup({
      PROCESSING_WORKER_ENABLED: 'false',
      TIKA_URL: 'http://tika:9998',
    });
    await worker.runOnce();
    expect(jobs.claimNextJob).not.toHaveBeenCalled();
    expect(jobs.recoverStaleJobs).not.toHaveBeenCalled();
  });
  it('recovers interrupted generation even when Tika is not configured', async () => {
    const { jobs, worker } = setup({
      PROCESSING_WORKER_ENABLED: 'true',
      TIKA_URL: '',
    });
    await worker.runOnce();
    await worker.runOnce();
    expect(jobs.recoverStaleJobs).toHaveBeenCalledTimes(1);
    expect(jobs.claimNextJob).toHaveBeenCalledWith(true);
  });
});
