import { Module } from '@nestjs/common';
import { MaterialsModule } from '../materials/materials.module.js';
import { StudyGuidesRepository } from './study-guides.repository.js';
import { StudyGuidesService } from './study-guides.service.js';
import { StudyGuidesController } from './study-guides.controller.js';
import { AiCompletionsModule } from '../../infrastructure/ai/ai.module.js';
import { StudyGuideGenerationService } from './study-guide-generation.service.js';

@Module({
  imports: [MaterialsModule, AiCompletionsModule],
  providers: [
    StudyGuidesRepository,
    StudyGuidesService,
    StudyGuideGenerationService,
  ],
  controllers: [StudyGuidesController],
  exports: [StudyGuidesRepository, StudyGuidesService],
})
export class StudyGuidesModule {}
