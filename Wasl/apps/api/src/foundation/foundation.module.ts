import { SupportGroupsController } from './support-groups.controller';
import { SupportGroupsService } from './support-groups.service';
import { ParentLearningController } from './parent-learning.controller';
import { ParentLearningService } from './parent-learning.service';
import { AnnouncementsController, NotificationsController } from './communication.controllers';
import { CommunicationService } from './communication.service';
import { AssessmentsController, SubmissionsController, ResultsController } from './assessment.controllers';
import { AiModule } from '../ai/ai.module';
import { MisconceptionService } from './misconception.service';
import { CoachingService } from './coaching.service';
import { ReviewController } from './review.controller';
import { ReviewService } from './review.service';
import { ReadingCoachController, ReadingCoachService } from './reading-coach';
import { OfflinePacksController, OfflinePacksService } from './offline-packs';
import { ExperimentsController, ExperimentsService } from './experiments';
import { VideoController } from './interactive-video.controller';
import { VideoService } from './interactive-video.service';
import { Snapshots } from './adaptive.snapshot';
import { AdaptiveService } from './adaptive.service';
import { AdaptiveController } from './adaptive.controller';
import { AssessmentService } from './assessment.service';
import { Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { PushInterceptor, PushSender } from './push';
import { SupportContext } from './support.context';
import { supportControllers, supportProviders } from './support.controllers';
import { foundationControllers } from './controllers';
import { FoundationService } from './foundation.service';
import { LessonsController, UnitsController } from './content.controllers';
import { ContentService } from './content.service';
import { QuestionBanksController, QuestionsController, ResourcesController, StudentQuestionsController } from './learning.controllers';
import { LearningService } from './learning.service';
@Module({
  imports: [AiModule],
  controllers: [ExperimentsController, OfflinePacksController, ReadingCoachController, VideoController, SupportGroupsController, ReviewController, AdaptiveController, ...foundationControllers, UnitsController, LessonsController, ResourcesController, QuestionBanksController, QuestionsController, StudentQuestionsController, AssessmentsController, SubmissionsController, ResultsController, AnnouncementsController, NotificationsController, ParentLearningController, ...supportControllers],
  providers: [ExperimentsService, OfflinePacksService, ReadingCoachService, VideoService, SupportGroupsService, ReviewService, MisconceptionService, Snapshots, CoachingService, AdaptiveService, FoundationService, ContentService, LearningService, AssessmentService, CommunicationService, ParentLearningService, SupportContext, PushSender, { provide: APP_INTERCEPTOR, useClass: PushInterceptor }, ...supportProviders],
})
export class FoundationModule {}
