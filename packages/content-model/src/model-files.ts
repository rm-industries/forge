import type { ContentModel, NamedContentFile } from './types';

export const modelFiles = (model: Extract<ContentModel, { storage: 'file' }>): readonly NamedContentFile[] =>
  model.files ?? [{ ...model.file, fields: model.fields, ...(model.body && { body: model.body }) }];
