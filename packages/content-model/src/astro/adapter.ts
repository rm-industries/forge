import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import type { ImageMetadata } from 'astro';
import { defineCollection, type SchemaContext } from 'astro/content/config';
import { glob, type Loader } from 'astro/loaders';
import { parseFrontmatter } from 'astro/markdown';
import { z } from 'astro/zod';
import type { CollectionEntry, CollectionKey } from 'astro:content';
import { isMap, parseDocument } from 'yaml';

import { modelFiles } from '../model-files';
import type {
  ContentCollectionModel,
  ContentField,
  ContentFields,
  ContentModel,
  ContentModelRegistry,
  ContentNamedFileCollectionModel,
  NamedContentFile,
} from '../types';
import { validateContentModel, validateContentModels } from '../validation';

export class AstroContentAdapterError extends TypeError {}

type PresentFieldValue<Field extends ContentField> = Field extends { kind: 'string' }
  ? string
  : Field extends { kind: 'boolean' }
    ? boolean
    : Field extends { kind: 'number' }
      ? number
      : Field extends { kind: 'date' }
        ? Date
        : Field extends { kind: 'reference'; multiple: true }
          ? string[]
          : Field extends { kind: 'reference' }
            ? string
            : Field extends { kind: 'list'; items: infer Item extends ContentField }
              ? Array<PresentFieldValue<Item>>
              : Field extends { kind: 'object'; fields: infer Fields extends Record<string, ContentField> }
                ? AstroFieldsOutput<Fields>
                : Field extends { kind: 'asset'; assetType: 'image' }
                  ? ImageMetadata
                  : never;

export type AstroFieldOutput<Field extends ContentField> = Field extends { required: true } | { default: unknown }
  ? PresentFieldValue<Field>
  : PresentFieldValue<Field> | undefined;

export type AstroFieldsOutput<Fields extends Record<string, ContentField>> = {
  [Name in keyof Fields]: AstroFieldOutput<Fields[Name]>;
};

declare const fileId: unique symbol;

type AstroFileData<File extends NamedContentFile> = File extends NamedContentFile
  ? AstroFieldsOutput<File['fields']> & { readonly [fileId]?: File['name'] }
  : never;

export type AstroModelData<Model extends ContentModel> = Model extends ContentNamedFileCollectionModel
  ? AstroFileData<Model['files'][number]>
  : Model extends { fields: infer Fields extends ContentFields }
    ? AstroFieldsOutput<Fields>
    : never;

type NamedFileId<Collection extends CollectionKey, Data = CollectionEntry<Collection>['data']> = Data extends {
  readonly [fileId]?: infer Id extends string;
}
  ? Id
  : never;

type NamedFileEntry<Collection extends CollectionKey, Id extends string> = Id extends string
  ? Omit<CollectionEntry<Collection>, 'id' | 'data'> & {
      id: Id;
      data: Omit<Extract<CollectionEntry<Collection>['data'], { readonly [fileId]?: Id }>, typeof fileId>;
    }
  : never;

// Astro has one schema per collection. Connect each named schema branch to its entry ID.
declare module 'astro:content' {
  // @ts-ignore Astro's unsynced fallback declares getEntry as a const.
  export function getEntry<const Collection extends CollectionKey, const Id extends NamedFileId<NoInfer<Collection>>>(
    collection: Collection,
    id: Id,
  ): Promise<NamedFileEntry<Collection, Id> | undefined>;

  // @ts-ignore Astro's unsynced fallback declares getEntry as a const.
  export function getEntry<
    const Collection extends CollectionKey,
    const Id extends NamedFileId<NoInfer<Collection>>,
  >(entry: { collection: Collection; id: Id }): Promise<NamedFileEntry<Collection, Id> | undefined>;
}

const parseDate = (value: unknown) => {
  if (typeof value === 'string') return new Date(value);
  return value;
};

const parseOptionalDate = (value: unknown) => {
  if (value === null || value === '') return undefined;
  return parseDate(value);
};

const optionalUnlessRequired = (schema: z.ZodType, field: ContentField, forcePresent: boolean) =>
  forcePresent || field.required ? schema : schema.optional();

const createAstroFieldsSchema = (
  fields: Readonly<Record<string, ContentField>>,
  image: SchemaContext['image'],
): z.ZodType =>
  z
    .object(
      Object.fromEntries(Object.entries(fields).map(([name, field]) => [name, createAstroField(name, field, image)])),
    )
    .superRefine((value, context) => {
      for (const [name, field] of Object.entries(fields)) {
        const condition = field.requiredWhen;
        if (condition && value[condition.field] === condition.equals && value[name] === undefined)
          context.addIssue({
            code: 'custom',
            path: [name],
            message: `${name} is required when ${condition.field} equals ${JSON.stringify(condition.equals)}.`,
          });
      }
    });

const createAstroField = (
  name: string,
  field: ContentField,
  image: SchemaContext['image'],
  forcePresent = false,
): z.ZodType => {
  switch (field.kind) {
    case 'string': {
      const schema = field.options
        ? z.string().refine((value) => field.options?.some((option) => option.value === value), {
            message: `Choose a configured value for ${name}.`,
          })
        : z.string();
      if (field.default !== undefined) return schema.default(field.default);
      return optionalUnlessRequired(schema, field, forcePresent);
    }
    case 'boolean': {
      const schema = z.boolean();
      if (field.default !== undefined) return schema.default(field.default);
      return optionalUnlessRequired(schema, field, forcePresent);
    }
    case 'number': {
      let schema = z.number();
      if (field.integer) schema = schema.int();
      if (field.min !== undefined) schema = schema.min(field.min);
      if (field.max !== undefined) schema = schema.max(field.max);
      if (field.default !== undefined) return schema.default(field.default);
      return optionalUnlessRequired(schema, field, forcePresent);
    }
    case 'date': {
      const schema = z.preprocess(parseDate, z.date());
      if (field.default !== undefined) return schema.default(new Date(field.default));
      if (forcePresent || field.required) return schema;
      return z.preprocess(parseOptionalDate, z.date().optional());
    }
    case 'reference': {
      if (field.multiple) {
        const schema = z.array(z.string());
        if (field.default !== undefined) return schema.default([...field.default]);
        return optionalUnlessRequired(schema, field, forcePresent);
      }
      const schema = z.string();
      if (field.default !== undefined) return schema.default(field.default);
      return optionalUnlessRequired(schema, field, forcePresent);
    }
    case 'list': {
      const schema = z.array(createAstroField(`${name} item`, field.items, image, true));
      if (field.default !== undefined) return schema.default([...field.default]);
      return optionalUnlessRequired(schema, field, forcePresent);
    }
    case 'object': {
      const schema = createAstroFieldsSchema(field.fields, image);
      return optionalUnlessRequired(schema, field, forcePresent);
    }
    case 'asset': {
      if (field.default !== undefined)
        throw new AstroContentAdapterError(
          `${name}.default: image defaults cannot be converted to Astro image metadata without loading an asset.`,
        );
      return optionalUnlessRequired(image(), field, forcePresent);
    }
  }
};

export const createAstroSchema = <const Model extends ContentModel>(
  model: Model,
  context: SchemaContext,
): z.ZodType<AstroModelData<Model>> => {
  validateContentModel(model);

  if (model.storage === 'file' && model.files) {
    const toSchema = (file: NamedContentFile) =>
      z.object({ id: z.literal(file.name), data: createAstroFieldsSchema(file.fields, context.image) });
    const [first, ...rest] = model.files;
    return z
      .discriminatedUnion('id', [toSchema(first), ...rest.map(toSchema)])
      .transform((entry) => entry.data) as z.ZodType<AstroModelData<Model>>;
  }
  return createAstroFieldsSchema(model.fields, context.image) as z.ZodType<AstroModelData<Model>>;
};

const createFileLoader = (model: Extract<ContentModel, { storage: 'file' }>): Loader => ({
  name: 'forge-file-collection',
  async load({ config, collection, store, parseData, renderMarkdown, watcher, logger }) {
    const root = fileURLToPath(config.root);
    const files = modelFiles(model).map((file) => ({
      ...file,
      filePath: resolve(root, file.path),
    }));

    const loadEntry = async ({ name: id, path, body: bodyModel, filePath }: (typeof files)[number]) => {
      try {
        // Read and validate on every sync so a previous build cannot hide a broken file.
        const source = await readFile(filePath, 'utf8');
        const parsed = path.endsWith('.md') ? parseFrontmatter(source) : undefined;
        if (parsed) {
          const fence = /^\s*(---|\+\+\+)[\t ]*\r?\n/u.exec(source)?.[1];
          if (fence && !parsed.rawFrontmatter) throw new Error('Unclosed Markdown frontmatter.');
          if (fence === '---') {
            // Astro normalizes scalar YAML to an empty object. Check the root before accepting it.
            const { contents } = parseDocument(parsed.rawFrontmatter);
            if (contents !== null && !isMap(contents)) throw new Error('Expected a record of content fields.');
          }
        }
        const raw: unknown = parsed ? parsed.frontmatter : JSON.parse(source);
        if (!raw || typeof raw !== 'object' || Array.isArray(raw))
          throw new Error('Expected a record of content fields.');
        const body = parsed?.content;
        if (bodyModel?.required && !body?.trim()) throw new Error('Markdown body is required.');

        const fields = raw as Record<string, unknown>;
        const data = await parseData({ id, data: model.files ? { id, data: fields } : fields, filePath });
        const entry = { id, data, filePath: path };
        if (body === undefined) return entry;

        const rendered = await renderMarkdown(body, { fileURL: pathToFileURL(filePath) });
        const assetImports = rendered.metadata?.imagePaths;
        return { ...entry, body, rendered, ...(assetImports && { assetImports }) };
      } catch (cause) {
        const detail = cause instanceof Error ? cause.message : String(cause);
        throw new AstroContentAdapterError(
          `Failed to load collection "${collection}", entry "${id}" (${path}): ${detail}`,
          { cause },
        );
      }
    };

    const entries = await Promise.all(files.map(loadEntry));
    store.clear();
    for (const entry of entries) store.set(entry);

    watcher?.add(files.map((file) => file.filePath));
    let reload = Promise.resolve();
    watcher?.on('all', (event, changedPath) => {
      if (!['add', 'change', 'unlink'].includes(event)) return;
      const file = files.find(({ filePath }) => filePath === changedPath);
      if (!file) return;
      reload = reload
        .then(async () => {
          store.set(await loadEntry(file));
        })
        .catch((error: Error) => {
          store.delete(file.name);
          logger.error(error.message);
        });
    });
  },
});

const createFolderLoader = (model: ContentCollectionModel) => {
  const extensions = model.extensions ?? ['md', 'mdx'];
  const pattern = extensions.length === 1 ? `**/*.${extensions[0]}` : `**/*.{${extensions.join(',')}}`;
  return glob({ base: `./${model.folder}`, pattern });
};

export const createAstroCollection = <const Model extends ContentModel>(model: Model) => {
  validateContentModel(model);
  return defineCollection({
    loader: model.storage === 'file' ? createFileLoader(model) : createFolderLoader(model),
    schema: (context) => createAstroSchema(model, context),
  });
};

type AstroCollections<Models extends ContentModelRegistry<ContentModel>> = {
  [Model in Models[number] as Model['name']]: ReturnType<typeof createAstroCollection<Model>>;
};

export const createAstroCollections = <const Models extends ContentModelRegistry<ContentModel>>(
  models: Models,
): AstroCollections<Models> => {
  validateContentModels(models);

  return Object.fromEntries(
    models.map((model) => [model.name, createAstroCollection(model)]),
  ) as AstroCollections<Models>;
};
