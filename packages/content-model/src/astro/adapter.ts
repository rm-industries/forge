import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import type { ImageMetadata } from 'astro';
import { defineCollection, type SchemaContext } from 'astro/content/config';
import { glob, type Loader } from 'astro/loaders';
import { parseFrontmatter } from 'astro/markdown';
import { z } from 'astro/zod';

import type {
  ContentCollectionModel,
  ContentField,
  ContentFileCollectionModel,
  ContentModel,
  ContentModelRegistry,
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

export type AstroModelData<Model extends ContentModel> = AstroFieldsOutput<Model['fields']>;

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

  return createAstroFieldsSchema(model.fields, context.image) as z.ZodType<AstroModelData<Model>>;
};

const createFileLoader = (model: ContentFileCollectionModel): Loader => ({
  name: 'forge-file-collection',
  async load({ config, collection, store, parseData, renderMarkdown, watcher, logger }) {
    const { name: id, path } = model.file;
    const filePath = resolve(fileURLToPath(config.root), path);
    const markdown = path.endsWith('.md');

    const load = async () => {
      try {
        // Read and validate on every sync so a previous build cannot hide a broken file.
        const source = await readFile(filePath, 'utf8');
        const parsed = markdown ? parseFrontmatter(source) : undefined;
        if (parsed && /^\s*(---|\+\+\+)[\t ]*\r?\n/u.test(source) && !parsed.rawFrontmatter)
          throw new Error('Unclosed Markdown frontmatter.');
        const raw: unknown = parsed ? parsed.frontmatter : JSON.parse(source);
        if (!raw || typeof raw !== 'object' || Array.isArray(raw))
          throw new Error('Expected a record of content fields.');
        const body = parsed?.content;
        if (model.body?.required && !body?.trim()) throw new Error('Markdown body is required.');

        const data = await parseData({ id, data: raw as Record<string, unknown>, filePath });
        const entry = { id, data, filePath: path };
        if (body === undefined) {
          store.clear();
          store.set(entry);
          return;
        }

        const rendered = await renderMarkdown(body, { fileURL: pathToFileURL(filePath) });
        const assetImports = rendered.metadata?.imagePaths;
        store.clear();
        store.set({ ...entry, body, rendered, ...(assetImports && { assetImports }) });
      } catch (cause) {
        const detail = cause instanceof Error ? cause.message : String(cause);
        throw new AstroContentAdapterError(
          `Failed to load collection "${collection}", entry "${id}" (${path}): ${detail}`,
          {
            cause,
          },
        );
      }
    };

    await load();
    watcher?.add(filePath);
    let reload = Promise.resolve();
    watcher?.on('all', (event, changedPath) => {
      if (changedPath !== filePath || !['add', 'change', 'unlink'].includes(event)) return;
      reload = reload.then(load).catch((error: Error) => {
        store.delete(id);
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
