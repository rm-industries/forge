import { defineModels } from '@rm-industries/content-model';

import { articleContentModel } from './articles.ts';
import { publisherContentModel } from './publisher.ts';

export const contentModels = defineModels([articleContentModel, publisherContentModel]);
