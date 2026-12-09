import { defineModel } from '@rm-industries/content-model';

export const pagesModel = defineModel({
  name: 'pages',
  label: 'Pages',
  storage: 'file',
  files: [
    {
      name: 'business',
      path: 'src/content/business.md',
      label: 'Business details',
      fields: {
        summary: { kind: 'string', label: 'Summary', required: true },
        heading: { kind: 'string', label: 'Heading', required: true },
      },
      body: { name: 'body', label: 'Body' },
    },
    {
      name: 'hours',
      path: 'src/content/hours.json',
      label: 'Opening hours',
      fields: {
        summary: { kind: 'string', label: 'Summary', required: true },
      },
    },
    {
      name: 'contact',
      path: 'src/content/contact.md',
      label: 'Contact details',
      fields: {
        heading: { kind: 'string', label: 'Heading', required: true },
        summary: { kind: 'string', label: 'Summary', required: true },
      },
    },
  ],
});
