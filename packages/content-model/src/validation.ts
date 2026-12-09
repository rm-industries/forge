import { modelFiles } from './model-files';
import type {
  ContentBody,
  ContentField,
  ContentFields,
  ContentModel,
  ContentModelRegistry,
  DateContentField,
  FieldEntry,
  ListContentField,
  NamedContentFile,
  NumberContentField,
  ReferenceContentField,
  StringContentField,
} from './types';

export class ContentModelValidationError extends TypeError {}

const identifierPattern = /^[a-z][a-z0-9-]*$/u;
const fieldNamePattern = /^[a-z][A-Za-z0-9]*$/u;

const fail = (path: string, message: string): never => {
  throw new ContentModelValidationError(`${path}: ${message}`);
};

const requireText = (value: unknown, path: string): string => {
  if (typeof value !== 'string') return fail(path, 'must be a non-empty string.');
  if (!value.trim()) return fail(path, 'must be a non-empty string.');
  return value;
};

const requireIdentifier = (value: unknown, path: string): string => {
  const identifier = requireText(value, path);
  if (!identifierPattern.test(identifier)) fail(path, 'must use lowercase kebab-case.');
  return identifier;
};

const requireFieldName = (value: unknown, path: string): string => {
  const name = requireText(value, path);
  if (!fieldNamePattern.test(name)) fail(path, 'must use lower camelCase.');
  return name;
};

const validateDefault = (field: ContentField, path: string): void => {
  if (!Object.hasOwn(field, 'default')) return;

  const value = field.default;

  switch (field.kind) {
    case 'string':
    case 'date':
    case 'asset':
      if (typeof value !== 'string') fail(`${path}.default`, 'must be a string.');
      break;
    case 'reference':
      if (field.multiple) {
        if (!Array.isArray(value) || value.some((item) => typeof item !== 'string'))
          fail(`${path}.default`, 'must be an array of strings for a multiple reference.');
      } else if (typeof value !== 'string') fail(`${path}.default`, 'must be a string for a single reference.');
      break;
    case 'boolean':
      if (typeof value !== 'boolean') fail(`${path}.default`, 'must be a boolean.');
      break;
    case 'number':
      if (typeof value !== 'number' || !Number.isFinite(value)) fail(`${path}.default`, 'must be a finite number.');
      break;
    case 'list':
      if (!Array.isArray(value)) fail(`${path}.default`, 'must be an array.');
      break;
    case 'object':
      fail(`${path}.default`, 'object defaults are not supported in v1.');
  }
};

const validateReference = (field: ReferenceContentField, path: string): void => {
  requireIdentifier(field.collection, `${path}.collection`);
  if (field.multiple !== undefined && typeof field.multiple !== 'boolean')
    fail(`${path}.multiple`, 'must be a boolean.');
  if (field.valueField !== undefined) requireText(field.valueField, `${path}.valueField`);

  if (!Array.isArray(field.displayFields) || field.displayFields.length === 0)
    fail(`${path}.displayFields`, 'must contain at least one field.');

  for (const property of ['displayFields', 'searchFields'] as const) {
    const values = field[property];
    if (values === undefined) continue;
    if (!Array.isArray(values) || values.length === 0) fail(`${path}.${property}`, 'must contain at least one field.');
    values.forEach((value, index) => requireText(value, `${path}.${property}[${index}]`));
  }
};

const validateString = (field: StringContentField, path: string): void => {
  if (field.multiline !== undefined && typeof field.multiline !== 'boolean')
    fail(`${path}.multiline`, 'must be a boolean.');

  if (!field.options) return;
  if (field.options.length === 0) fail(`${path}.options`, 'must contain at least one option.');

  const values = new Set<string>();
  field.options.forEach((option, index) => {
    requireText(option.label, `${path}.options[${index}].label`);
    const value = requireText(option.value, `${path}.options[${index}].value`);
    if (values.has(value)) fail(`${path}.options`, `contains duplicate value "${value}".`);
    values.add(value);
  });

  if (field.default !== undefined && !values.has(field.default))
    fail(`${path}.default`, 'must match one of the configured option values.');
};

const validateNumber = (field: NumberContentField, path: string): void => {
  for (const bound of ['min', 'max'] as const) {
    const value = field[bound];
    if (value !== undefined && (!Number.isFinite(value) || typeof value !== 'number'))
      fail(`${path}.${bound}`, 'must be a finite number.');
  }
  if (field.min !== undefined && field.max !== undefined && field.min > field.max)
    fail(path, 'min must be less than or equal to max.');
  if (field.integer !== undefined && typeof field.integer !== 'boolean') fail(`${path}.integer`, 'must be a boolean.');
  if (field.default !== undefined) {
    if (field.integer && !Number.isInteger(field.default)) fail(`${path}.default`, 'must be an integer.');
    if (field.min !== undefined && field.default < field.min) fail(`${path}.default`, `must be at least ${field.min}.`);
    if (field.max !== undefined && field.default > field.max) fail(`${path}.default`, `must be at most ${field.max}.`);
  }
};

const validateDate = (field: DateContentField, path: string): void => {
  if (field.mode !== undefined && !['date', 'datetime'].includes(field.mode))
    fail(`${path}.mode`, 'must be "date" or "datetime".');
  if (field.default !== undefined) {
    const isDate =
      /^\d{4}-\d{2}-\d{2}$/u.test(field.default) && !Number.isNaN(Date.parse(`${field.default}T00:00:00Z`));
    const isDateTime = /^\d{4}-\d{2}-\d{2}T/u.test(field.default) && !Number.isNaN(Date.parse(field.default));
    if ((field.mode ?? 'date') === 'date' && !isDate) fail(`${path}.default`, 'must be an ISO calendar date.');
    if (field.mode === 'datetime' && !isDateTime) fail(`${path}.default`, 'must be an ISO date-time.');
  }
};

const validateListItem = (field: ContentField, value: unknown, path: string): void => {
  switch (field.kind) {
    case 'string':
    case 'date':
    case 'asset':
      if (typeof value !== 'string') fail(path, 'must be a string.');
      return;
    case 'reference':
      if (field.multiple) {
        if (!Array.isArray(value) || value.some((item) => typeof item !== 'string'))
          fail(path, 'must be an array of strings.');
      } else if (typeof value !== 'string') fail(path, 'must be a string.');
      return;
    case 'boolean':
      if (typeof value !== 'boolean') fail(path, 'must be a boolean.');
      return;
    case 'number':
      if (typeof value !== 'number' || !Number.isFinite(value)) fail(path, 'must be a finite number.');
      return;
    case 'list':
      if (!Array.isArray(value)) return fail(path, 'must be an array.');
      value.forEach((item, index) => validateListItem(field.items, item, `${path}[${index}]`));
      return;
    case 'object':
      if (!value || typeof value !== 'object' || Array.isArray(value)) fail(path, 'must be an object.');
      return;
  }
};

const validateList = (field: ListContentField, path: string): void => {
  validateField(field.items, `${path}.items`);
  if (field.items.requiredWhen !== undefined)
    fail(`${path}.items.requiredWhen`, 'is only supported for named fields in a collection or object.');
  if (field.itemLabel !== undefined) requireText(field.itemLabel, `${path}.itemLabel`);
  field.default?.forEach((item, index) => validateListItem(field.items, item, `${path}.default[${index}]`));
};

const validateField = (field: ContentField, path: string): void => {
  if (!field || typeof field !== 'object') fail(path, 'must be a field definition.');
  requireText(field.label, `${path}.label`);
  if (field.help !== undefined) requireText(field.help, `${path}.help`);
  if (field.required !== undefined && typeof field.required !== 'boolean')
    fail(`${path}.required`, 'must be a boolean.');
  if (field.requiredWhen !== undefined) {
    if (!field.requiredWhen || typeof field.requiredWhen !== 'object' || Array.isArray(field.requiredWhen))
      fail(`${path}.requiredWhen`, 'must be a conditional requirement.');
    requireFieldName(field.requiredWhen.field, `${path}.requiredWhen.field`);
    if (!Object.hasOwn(field.requiredWhen, 'equals')) fail(`${path}.requiredWhen.equals`, 'is required.');
    if (!['string', 'number', 'boolean'].includes(typeof field.requiredWhen.equals))
      fail(`${path}.requiredWhen.equals`, 'must be a string, number, or boolean.');
    if (typeof field.requiredWhen.equals === 'number' && !Number.isFinite(field.requiredWhen.equals))
      fail(`${path}.requiredWhen.equals`, 'must be a finite number.');
    if (field.required) fail(`${path}.requiredWhen`, 'cannot be combined with required: true.');
  }

  validateDefault(field, path);

  switch (field.kind) {
    case 'string':
      validateString(field, path);
      return;
    case 'boolean':
      return;
    case 'number':
      validateNumber(field, path);
      return;
    case 'date':
      validateDate(field, path);
      return;
    case 'reference':
      validateReference(field, path);
      return;
    case 'list':
      validateList(field, path);
      return;
    case 'object':
      validateFields(field.fields, `${path}.fields`);
      return;
    case 'asset':
      if (field.assetType !== 'image') fail(`${path}.assetType`, 'only image assets are supported in v1.');
      if (field.default !== undefined) requireText(field.default, `${path}.default`);
      return;
    default:
      fail(`${path}.kind`, `unsupported field kind "${String((field as { kind?: unknown }).kind)}".`);
  }
};

const validateFields = (fields: ContentFields, path: string): void => {
  if (!fields || typeof fields !== 'object' || Array.isArray(fields)) fail(path, 'must be a field record.');

  const entries = Object.entries(fields);
  if (entries.length === 0) fail(path, 'must define at least one field.');

  for (const [name, field] of entries) {
    requireFieldName(name, `${path}.${name}`);
    validateField(field, `${path}.${name}`);
  }

  for (const [name, field] of entries) {
    const condition = field.requiredWhen;
    if (!condition) continue;
    if (condition.field === name) fail(`${path}.${name}.requiredWhen.field`, 'cannot reference the same field.');

    const source =
      fields[condition.field] ??
      fail(`${path}.${name}.requiredWhen.field`, `references unknown sibling field "${condition.field}".`);

    const equalsType = typeof condition.equals;
    if (source.kind === 'string') {
      if (equalsType !== 'string')
        fail(`${path}.${name}.requiredWhen.equals`, `must be a string because "${condition.field}" is a string field.`);
      if (source.options && !source.options.some((option) => option.value === condition.equals))
        fail(`${path}.${name}.requiredWhen.equals`, `must match an option configured for "${condition.field}".`);
    } else if (source.kind === 'boolean') {
      if (equalsType !== 'boolean')
        fail(
          `${path}.${name}.requiredWhen.equals`,
          `must be a boolean because "${condition.field}" is a boolean field.`,
        );
    } else if (source.kind === 'number') {
      if (equalsType !== 'number')
        fail(`${path}.${name}.requiredWhen.equals`, `must be a number because "${condition.field}" is a number field.`);
    } else {
      fail(
        `${path}.${name}.requiredWhen.field`,
        `must reference a string, boolean, or number field; "${condition.field}" is ${source.kind}.`,
      );
    }
  }
};

const validateEntryFields = ({ fields, body }: { fields: ContentFields; body?: ContentBody }, path: string) => {
  validateFields(fields, `${path}.fields`);
  if (!body) return;
  requireFieldName(body.name, `${path}.body.name`);
  requireText(body.label, `${path}.body.label`);
  if (body.help !== undefined) requireText(body.help, `${path}.body.help`);
  if (body.required !== undefined && typeof body.required !== 'boolean')
    fail(`${path}.body.required`, 'must be a boolean.');
  if (body.name in fields) fail(`${path}.body.name`, `duplicates field name "${body.name}".`);
};

const validateFile = (
  file: Pick<NamedContentFile, 'name' | 'path' | 'label'>,
  body: ContentBody | undefined,
  path: string,
  bodyPath: string,
) => {
  if (!file || typeof file !== 'object' || Array.isArray(file)) fail(path, 'must be a named file definition.');

  requireIdentifier(file.name, `${path}.name`);
  if (file.label !== undefined) requireText(file.label, `${path}.label`);
  const filePath = requireText(file.path, `${path}.path`);
  if (/[:\\]/u.test(filePath) || filePath.split('/').some((segment) => !segment || segment === '.' || segment === '..'))
    fail(`${path}.path`, 'must be a project-relative path without dot segments.');
  if (!/\.(md|json)$/u.test(filePath)) fail(`${path}.path`, 'must end in .md or .json.');
  if (filePath.endsWith('.json') && body) fail(bodyPath, 'is supported only for Markdown files.');
};

export const validateContentModel = (model: ContentModel): void => {
  if (!model || typeof model !== 'object') fail('model', 'must be a collection definition.');

  requireIdentifier(model.name, 'model.name');
  requireText(model.label, 'model.label');
  const { name } = model;

  if (model.storage === 'file') {
    if (model.files !== undefined) {
      if (model.file !== undefined || model.fields !== undefined || model.body !== undefined)
        fail(`${name}.files`, 'cannot be combined with collection-level file, fields, or body.');
      if (!Array.isArray(model.files) || model.files.length === 0)
        fail(`${name}.files`, 'must contain at least one named file.');
      const names = new Set<string>();
      const paths = new Set<string>();
      for (const [index, file] of model.files.entries()) {
        const path = `${name}.files[${index}]`;
        validateFile(file, file?.body, path, `${path}.body`);
        if (names.has(file.name)) fail(`${path}.name`, `duplicates file name "${file.name}".`);
        names.add(file.name);
        if (paths.has(file.path)) fail(`${path}.path`, `duplicates file path "${file.path}".`);
        paths.add(file.path);
        validateEntryFields(file, path);
      }
    } else {
      validateEntryFields(model, name);
      validateFile(model.file, model.body, `${name}.file`, `${name}.body`);
    }
    return;
  }
  validateEntryFields(model, name);
  if (model.storage !== undefined && model.storage !== 'folder') fail('model.storage', 'must be "folder" or "file".');
  requireText(model.labelSingular, 'model.labelSingular');
  requireText(model.folder, 'model.folder');
  requireText(model.slug, 'model.slug');

  if (model.entryLabelField !== undefined) {
    requireFieldName(model.entryLabelField, `${model.name}.entryLabelField`);
    if (!(model.entryLabelField in model.fields))
      fail(`${model.name}.entryLabelField`, `references unknown field "${model.entryLabelField}".`);
    if (model.fields[model.entryLabelField]?.kind !== 'string')
      fail(`${model.name}.entryLabelField`, 'must reference a string field.');
  }

  if (model.extensions) {
    if (model.extensions.length === 0) fail(`${model.name}.extensions`, 'must contain at least one extension.');
    const extensions = new Set<string>();
    for (const extension of model.extensions) {
      if (!['json', 'md', 'mdx'].includes(extension))
        fail(`${model.name}.extensions`, `contains unsupported extension "${extension}".`);
      if (extensions.has(extension)) fail(`${model.name}.extensions`, `contains duplicate extension "${extension}".`);
      extensions.add(extension);
    }
  }
  if (model.format !== undefined && model.format !== 'json') fail(`${model.name}.format`, 'only json is supported.');

  const fieldNames = new Set(Object.keys(model.fields));
  for (const field of model.sort?.fields ?? []) {
    if (field !== 'slug' && !fieldNames.has(field))
      fail(`${model.name}.sort.fields`, `references unknown field "${field}".`);
  }
  if (model.sort?.default && model.sort.default.field !== 'slug' && !fieldNames.has(model.sort.default.field))
    fail(`${model.name}.sort.default.field`, `references unknown field "${model.sort.default.field}".`);
  if (model.sort?.default && !['ascending', 'descending'].includes(model.sort.default.direction))
    fail(`${model.name}.sort.default.direction`, 'must be "ascending" or "descending".');
};

export const validateContentModels = (models: ContentModelRegistry<ContentModel>): void => {
  const names = new Set<string>();
  const filePaths = new Set<string>();

  for (const model of models) {
    validateContentModel(model);
    if (names.has(model.name)) fail('models', `contains duplicate collection name "${model.name}".`);
    names.add(model.name);
    if (model.storage === 'file')
      for (const file of modelFiles(model)) {
        if (filePaths.has(file.path)) fail(model.name, `contains duplicate file path "${file.path}".`);
        filePaths.add(file.path);
      }
  }

  const validateReferences = (field: ContentField, path: string): void => {
    if (field.kind === 'reference') {
      const target = models.find((model) => model.name === field.collection);
      if (!target) return fail(`${path}.collection`, `references unknown collection "${field.collection}".`);

      for (const [property, values] of [
        ['valueField', field.valueField ? [field.valueField] : []],
        ['displayFields', field.displayFields ?? []],
        ['searchFields', field.searchFields ?? []],
      ] as const)
        values.forEach((name, index) => {
          if (
            name !== 'slug' &&
            !(target.storage === 'file' && target.files
              ? target.files.every((file) => name in file.fields)
              : name in target.fields)
          ) {
            const suffix = property === 'valueField' ? property : `${property}[${index}]`;
            fail(`${path}.${suffix}`, `references unknown field "${name}" in collection "${target.name}".`);
          }
        });
    }
    if (field.kind === 'list') validateReferences(field.items, `${path}.items`);
    if (field.kind === 'object')
      Object.entries(field.fields).forEach(([name, nested]) => validateReferences(nested, `${path}.fields.${name}`));
  };

  for (const model of models) {
    if (model.storage === 'file' && model.files) {
      model.files.forEach((file, index) => {
        Object.entries(file.fields).forEach(([name, field]) =>
          validateReferences(field, `${model.name}.files[${index}].fields.${name}`),
        );
      });
    } else {
      Object.entries(model.fields).forEach(([name, field]) =>
        validateReferences(field, `${model.name}.fields.${name}`),
      );
    }
  }
};

export const fieldsFromEntries = <const Entries extends readonly FieldEntry[]>(
  entries: Entries,
): Record<string, ContentField> => {
  const fields: Record<string, ContentField> = {};

  for (const [name, field] of entries) {
    requireFieldName(name, 'fields.name');
    if (Object.hasOwn(fields, name)) fail('fields', `contains duplicate field name "${name}".`);
    fields[name] = field;
  }

  return fields;
};
