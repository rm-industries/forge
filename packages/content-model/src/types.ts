export interface FieldPresentation {
  label: string;
  help?: string;
}

export interface ConditionalFieldRequirement {
  field: string;
  equals: string | number | boolean;
}

interface FieldRequirement {
  required?: boolean;
  requiredWhen?: ConditionalFieldRequirement;
}

interface ContentFieldBase<Kind extends string, Default = never> extends FieldPresentation, FieldRequirement {
  kind: Kind;
  default?: Default;
}

export interface SelectOption {
  label: string;
  value: string;
}

export interface StringContentField extends ContentFieldBase<'string', string> {
  multiline?: boolean;
  options?: readonly SelectOption[];
}

export type BooleanContentField = ContentFieldBase<'boolean', boolean>;

export interface NumberContentField extends ContentFieldBase<'number', number> {
  integer?: boolean;
  min?: number;
  max?: number;
}

export interface DateContentField extends ContentFieldBase<'date', string> {
  mode?: 'date' | 'datetime';
}

interface ReferenceContentFieldBase extends FieldPresentation, FieldRequirement {
  kind: 'reference';
  collection: string;
  valueField?: string;
  displayFields: readonly string[];
  searchFields?: readonly string[];
}

export interface SingleReferenceContentField extends ReferenceContentFieldBase {
  multiple?: false;
  default?: string;
}

export interface MultipleReferenceContentField extends ReferenceContentFieldBase {
  multiple: true;
  default?: readonly string[];
}

export type ReferenceContentField = SingleReferenceContentField | MultipleReferenceContentField;

export interface ListContentField extends ContentFieldBase<'list', readonly unknown[]> {
  items: ContentField;
  itemLabel?: string;
}

export interface ObjectContentField extends ContentFieldBase<'object'> {
  fields: ContentFields;
}

export interface ImageContentField extends ContentFieldBase<'asset', string> {
  assetType: 'image';
}

export type ContentField =
  | StringContentField
  | BooleanContentField
  | NumberContentField
  | DateContentField
  | ReferenceContentField
  | ListContentField
  | ObjectContentField
  | ImageContentField;

export type ContentFields = Readonly<Record<string, ContentField>>;

export interface ContentBody extends FieldPresentation {
  name: string;
  required?: boolean;
}

interface CollectionModelBase {
  name: string;
  label: string;
  fields: ContentFields;
  body?: ContentBody;
}

export interface ContentCollectionModel extends CollectionModelBase {
  storage?: 'folder';
  labelSingular: string;
  folder: string;
  extensions?: readonly ('json' | 'md' | 'mdx')[];
  format?: 'json';
  slug: string;
  entryLabelField?: string;
  sort?: {
    fields: readonly string[];
    default?: {
      field: string;
      direction: 'ascending' | 'descending';
    };
  };
}

export interface ContentFileCollectionModel extends CollectionModelBase {
  storage: 'file';
  file: ContentFile;
  files?: never;
}

interface ContentFile {
  name: string;
  path: string;
  label?: string;
}

export interface NamedContentFile extends ContentFile {
  fields: ContentFields;
  body?: ContentBody;
}

export interface ContentNamedFileCollectionModel {
  name: string;
  label: string;
  storage: 'file';
  files: readonly [NamedContentFile, ...NamedContentFile[]];
  file?: never;
  fields?: never;
  body?: never;
}

export type ContentModel = ContentCollectionModel | ContentFileCollectionModel | ContentNamedFileCollectionModel;

export type ContentModelRegistry<Model extends ContentModel = ContentCollectionModel> = readonly Model[];

export type FieldEntry = readonly [name: string, field: ContentField];

export type FieldsFromEntries<Entries extends readonly FieldEntry[]> = {
  readonly [Entry in Entries[number] as Entry[0]]: Entry[1];
};
