import type { CollectionFile, EntryCollection, Field, FileCollection } from '@sveltia/cms';

import { modelFiles } from '../model-files';
import type { ContentBody, ContentField, ContentFields, ContentModel, ContentModelRegistry } from '../types';
import { validateContentModel, validateContentModels } from '../validation';

export interface SveltiaFieldCustomizationContext {
  collection: string;
  path: string;
  source: ContentField;
}

export interface SveltiaCollectionOptions {
  summary?: string;
  customizeField?: (field: Field, context: SveltiaFieldCustomizationContext) => Field;
}

const commonFieldProperties = (name: string, field: ContentField) => ({
  name,
  label: field.label,
  required: field.requiredWhen ? false : (field.required ?? false),
  after_input: field.help,
});

const toSveltiaReferenceField = (name: string) => (name === 'slug' ? '{{slug}}' : name);

const createSveltiaField = (
  name: string,
  field: ContentField,
  collection: string,
  path: string,
  customize?: SveltiaCollectionOptions['customizeField'],
): Field => {
  const common = commonFieldProperties(name, field);

  let generated: Field;

  switch (field.kind) {
    case 'string':
      if (field.options)
        generated = {
          ...common,
          widget: 'select',
          options: field.options.map((option) => ({ ...option })),
          default: field.default,
        };
      else if (field.multiline) generated = { ...common, widget: 'text', default: field.default };
      else generated = { ...common, default: field.default };
      break;
    case 'boolean':
      generated = { ...common, widget: 'boolean', default: field.default };
      break;
    case 'number':
      generated = {
        ...common,
        widget: 'number',
        value_type: field.integer ? 'int' : 'float',
        min: field.min,
        max: field.max,
        default: field.default,
      };
      break;
    case 'date':
      generated = {
        ...common,
        widget: 'datetime',
        type: field.mode === 'datetime' ? 'datetime-local' : 'date',
        format: field.mode === 'datetime' ? undefined : 'YYYY-MM-DD',
        default: field.default,
      };
      break;
    case 'reference':
      generated = {
        ...common,
        widget: 'relation',
        collection: field.collection,
        multiple: field.multiple ?? false,
        value_field: toSveltiaReferenceField(field.valueField ?? 'slug'),
        display_fields: field.displayFields?.map(toSveltiaReferenceField),
        search_fields: field.searchFields?.map(toSveltiaReferenceField),
        default:
          field.default === undefined ? undefined : Array.isArray(field.default) ? [...field.default] : field.default,
      };
      break;
    case 'list':
      if (field.items.kind === 'string' && field.items.options)
        generated = {
          ...common,
          widget: 'select',
          multiple: true,
          options: field.items.options.map((option) => ({ ...option })),
          default: field.default ? [...field.default] : undefined,
        };
      else if (field.items.kind === 'string')
        generated = { ...common, widget: 'list', default: field.default ? [...field.default] : undefined };
      else if (field.items.kind === 'object')
        generated = {
          ...common,
          widget: 'list',
          summary: field.itemLabel,
          default: field.default ? [...field.default] : undefined,
          fields: Object.entries(field.items.fields).map(([nestedName, nestedField]) =>
            createSveltiaField(nestedName, nestedField, collection, `${path}.items.fields.${nestedName}`, customize),
          ),
        };
      else
        generated = {
          ...common,
          widget: 'list',
          default: field.default ? [...field.default] : undefined,
          field: createSveltiaField('item', field.items, collection, `${path}.items`, customize),
        };
      break;
    case 'object':
      generated = {
        ...common,
        widget: 'object',
        fields: Object.entries(field.fields).map(([nestedName, nestedField]) =>
          createSveltiaField(nestedName, nestedField, collection, `${path}.fields.${nestedName}`, customize),
        ),
      };
      break;
    case 'asset':
      generated = { ...common, widget: 'image', default: field.default };
      break;
  }

  return customize ? customize(structuredClone(generated), { collection, path, source: field }) : generated;
};

type WithGeneratedFields<T> = Omit<T, 'fields'> & { fields: Field[] };
type GeneratedEntryCollection = WithGeneratedFields<EntryCollection>;
type EditableFileCollection = Omit<FileCollection, 'files'> & {
  create: false;
  delete: false;
  files: WithGeneratedFields<CollectionFile>[];
};

type SveltiaCollection<Model extends ContentModel> = Model extends { storage: 'file' }
  ? EditableFileCollection
  : GeneratedEntryCollection;

export function createSveltiaCollection<Model extends ContentModel>(
  model: Model,
  options?: SveltiaCollectionOptions,
): SveltiaCollection<Model>;
export function createSveltiaCollection(
  model: ContentModel,
  options: SveltiaCollectionOptions = {},
): GeneratedEntryCollection | EditableFileCollection {
  validateContentModel(model);

  const buildFields = ({ fields, body }: { fields: ContentFields; body?: ContentBody | undefined }, path: string) => {
    const generated = Object.entries(fields).map(([name, field]) =>
      createSveltiaField(name, field, model.name, `${path}.fields.${name}`, options.customizeField),
    );
    if (body)
      generated.push({
        name: body.name,
        label: body.label,
        widget: 'richtext',
        required: body.required ?? false,
        after_input: body.help,
      });
    return generated;
  };

  if (model.storage === 'file') {
    return {
      name: model.name,
      label: model.label,
      create: false,
      delete: false,
      files: modelFiles(model).map((file, index) => ({
        name: file.name,
        label: file.label,
        file: file.path,
        format: file.path.endsWith('.json') ? 'json' : 'frontmatter',
        summary: options.summary,
        fields: buildFields(file, model.files ? `${model.name}.files[${index}]` : model.name),
      })),
    };
  }

  const collection: GeneratedEntryCollection = {
    name: model.name,
    label: model.label,
    label_singular: model.labelSingular,
    folder: model.folder,
    slug: model.slug,
    identifier_field: model.entryLabelField,
    summary: options.summary,
    fields: buildFields(model, model.name),
  };

  if (model.format) {
    collection.format = model.format;
    collection.extension = model.extensions?.[0] ?? model.format;
  }
  if (model.sort) {
    collection.sortable_fields = { fields: [...model.sort.fields] };
    if (model.sort.default) collection.sortable_fields.default = { ...model.sort.default };
  }

  return collection;
}

export const createSveltiaCollections = <Model extends ContentModel>(
  models: ContentModelRegistry<Model>,
  options?: (model: Model) => SveltiaCollectionOptions | undefined,
): SveltiaCollection<Model>[] => {
  validateContentModels(models);
  return models.map((model) => createSveltiaCollection(model, options?.(model)));
};
