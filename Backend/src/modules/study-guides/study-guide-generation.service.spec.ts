import { StudyGuideGenerationService } from './study-guide-generation.service.js';
import { CompletionsService } from '../../infrastructure/ai/completions.service.js';
import { MaterialsService } from '../materials/materials.service.js';
import { StudyGuidesRepository } from './study-guides.repository.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { ObjectStorage } from '../../infrastructure/storage/object-storage.interface.js';
import {
  AiUnavailableError,
  ConflictError,
  NotFoundError,
  ValidationError,
} from '../../common/errors/index.js';

describe('Study-note generation from extracted content', () => {
  function setup() {
    const ai = {
      assertAllowed: vi.fn(),
      validateInput: vi.fn(),
      maxContextChars: 60000,
      completeJson: vi.fn().mockResolvedValue({
        displayName: 'Transactions',
        content: '# Transactions\n\nTransactions are atomic.',
      }),
    };
    const materials = {
      get: vi.fn().mockResolvedValue({ processingStatus: 'READY' }),
      readExtractedText: vi.fn().mockResolvedValue('Transactions are atomic.'),
    };
    const guides = {
      publishGenerated: vi
        .fn()
        .mockResolvedValue({ id: 'guide', materialId: 'material' }),
      recoverGeneratedPublication: vi.fn().mockResolvedValue(null),
    };
    const jobs = {
      create: vi.fn().mockResolvedValue({ id: 'job' }),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    };
    const storage = {
      put: vi.fn().mockResolvedValue(undefined),
      delete: vi.fn().mockResolvedValue(undefined),
    };
    const service = new StudyGuideGenerationService(
      ai as unknown as CompletionsService,
      materials as unknown as MaterialsService,
      guides as unknown as StudyGuidesRepository,
      { processingJob: jobs } as unknown as PrismaService,
      storage as unknown as ObjectStorage,
    );
    return { service, ai, materials, guides, jobs, storage };
  }
  it('uses owned extracted text and saves Markdown before publishing metadata/job success', async () => {
    const { service, ai, materials, guides, storage } = setup();
    expect(
      await service.generate('owner', 'material', { displayName: 'My notes' }),
    ).toMatchObject({ id: 'guide' });
    expect(materials.readExtractedText).toHaveBeenCalledWith(
      'owner',
      'material',
    );
    expect(ai.completeJson).toHaveBeenCalledWith(
      'owner',
      expect.stringContaining('Transactions are atomic.'),
      expect.anything(),
    );
    expect(ai.completeJson.mock.calls[0][1]).toContain(
      'Use only the supplied extracted text',
    );
    expect(storage.put).toHaveBeenCalledWith(
      expect.stringMatching(/^study-guides\/.+\/content\.md$/),
      '# Transactions\n\nTransactions are atomic.',
    );
    expect(guides.publishGenerated).toHaveBeenCalledWith(
      'owner',
      'job',
      expect.objectContaining({
        materialId: 'material',
        displayName: 'My notes',
      }),
    );
    expect(storage.put.mock.invocationCallOrder[0]).toBeLessThan(
      guides.publishGenerated.mock.invocationCallOrder[0],
    );
  });
  it('rejects another user and unready files before creating a job or calling OpenAI', async () => {
    const { service, materials, jobs, ai } = setup();
    materials.get.mockRejectedValueOnce(new NotFoundError());
    await expect(
      service.generate('other', 'material', {}),
    ).rejects.toBeInstanceOf(NotFoundError);
    materials.get.mockResolvedValue({ processingStatus: 'PROCESSING' });
    await expect(
      service.generate('owner', 'material', {}),
    ).rejects.toBeInstanceOf(ConflictError);
    expect(jobs.create).not.toHaveBeenCalled();
    expect(ai.completeJson).not.toHaveBeenCalled();
  });
  it('rejects supplied content, blank/oversized source and missing keys before job creation', async () => {
    const { service, materials, jobs, ai } = setup();
    await expect(
      service.generate('owner', 'material', { content: 'client source' }),
    ).rejects.toBeInstanceOf(ValidationError);
    materials.readExtractedText.mockResolvedValue(' ');
    await expect(
      service.generate('owner', 'material', {}),
    ).rejects.toBeInstanceOf(ValidationError);
    materials.readExtractedText.mockResolvedValue('x'.repeat(60001));
    await expect(
      service.generate('owner', 'material', {}),
    ).rejects.toBeInstanceOf(ValidationError);
    materials.readExtractedText.mockResolvedValue('real extracted source');
    ai.assertAllowed.mockRejectedValue(new AiUnavailableError());
    await expect(
      service.generate('owner', 'material', {}),
    ).rejects.toBeInstanceOf(AiUnavailableError);
    expect(jobs.create).not.toHaveBeenCalled();
  });
  it('checks the complete prompt budget before reserving a job', async () => {
    const { service, ai, jobs } = setup();
    ai.validateInput.mockImplementation(() => {
      throw new ValidationError('Too long');
    });
    await expect(
      service.generate('owner', 'material', {}),
    ).rejects.toBeInstanceOf(ValidationError);
    expect(jobs.create).not.toHaveBeenCalled();
  });
  it.each(['provider', 'output', 'storage', 'database'])(
    'fails %s safely without publishing a partial note',
    async (failure) => {
      const { service, ai, guides, jobs, storage } = setup();
      if (failure === 'provider')
        ai.completeJson.mockRejectedValue(new Error('sensitive-provider-data'));
      if (failure === 'output')
        ai.completeJson.mockResolvedValue({
          displayName: 'Note',
          content: ' ',
        });
      if (failure === 'storage')
        storage.put.mockRejectedValue(new Error('sensitive-provider-data'));
      if (failure === 'database')
        guides.publishGenerated.mockRejectedValue(
          new Error('sensitive-provider-data'),
        );
      await expect(
        service.generate('owner', 'material', {}),
      ).rejects.toBeInstanceOf(AiUnavailableError);
      expect(jobs.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'job', status: 'RUNNING' },
          data: expect.objectContaining({
            status: 'FAILED',
            errorMessage: expect.not.stringContaining('sensitive'),
          }),
        }),
      );
      if (failure === 'provider' || failure === 'output')
        expect(storage.put).not.toHaveBeenCalled();
      if (failure === 'storage' || failure === 'database')
        expect(storage.delete).toHaveBeenCalled();
    },
  );
  it('preserves committed content after an ambiguous publication error', async () => {
    const { service, guides, storage, jobs } = setup();
    guides.publishGenerated.mockRejectedValue(
      new Error('Lost commit acknowledgement'),
    );
    guides.recoverGeneratedPublication.mockResolvedValue({
      id: 'guide',
      materialId: 'material',
    });
    expect(await service.generate('owner', 'material', {})).toMatchObject({
      id: 'guide',
    });
    expect(storage.delete).not.toHaveBeenCalled();
    expect(jobs.updateMany).not.toHaveBeenCalled();
  });
  it('keeps content when the commit outcome cannot be established', async () => {
    const { service, guides, storage } = setup();
    guides.publishGenerated.mockRejectedValue(
      new Error('Unavailable database'),
    );
    guides.recoverGeneratedPublication.mockRejectedValue(
      new Error('Unavailable database'),
    );
    await expect(
      service.generate('owner', 'material', {}),
    ).rejects.toBeInstanceOf(AiUnavailableError);
    expect(storage.delete).not.toHaveBeenCalled();
  });
});
