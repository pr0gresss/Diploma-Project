import { StudyGuidesRepository } from './study-guides.repository.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { ConflictError } from '../../common/errors/index.js';

describe('Atomic generated-note publication', () => {
  function setup() {
    const transaction = {
      processingJob: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
      studyGuide: {
        create: vi.fn().mockResolvedValue({ id: 'guide' }),
        findFirst: vi.fn().mockResolvedValue(null),
      },
    };
    const repository = new StudyGuidesRepository({
      $transaction: (fn: (tx: typeof transaction) => unknown) =>
        fn(transaction),
    } as unknown as PrismaService);
    return { repository, transaction };
  }
  it('refuses to create metadata for a cancelled/expired job', async () => {
    const { repository, transaction } = setup();
    transaction.processingJob.updateMany.mockResolvedValue({ count: 0 });
    await expect(
      repository.publishGenerated('owner', 'job', {
        id: 'guide',
        materialId: 'material',
        displayName: 'Notes',
        storageKey: 'key',
      }),
    ).rejects.toBeInstanceOf(ConflictError);
    expect(transaction.studyGuide.create).not.toHaveBeenCalled();
  });
  it('waits for the publication fence before deciding that an object is unreferenced', async () => {
    const { repository, transaction } = setup();
    let fence!: (value: { count: number }) => void;
    transaction.processingJob.updateMany.mockReturnValue(
      new Promise((resolve) => {
        fence = resolve;
      }),
    );
    const recovery = repository.recoverGeneratedPublication(
      'job',
      'guide',
      'key',
    );
    expect(transaction.studyGuide.findFirst).not.toHaveBeenCalled();
    fence({ count: 0 });
    await recovery;
    expect(transaction.processingJob.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'job', jobType: 'GENERATE_GUIDE', status: 'RUNNING' },
      }),
    );
    expect(transaction.studyGuide.findFirst).toHaveBeenCalled();
  });
});
