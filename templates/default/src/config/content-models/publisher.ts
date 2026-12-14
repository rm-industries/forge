import { defineModel } from '@rm-industries/content-model';

export const publisherContentModel = defineModel({
  name: 'publisher',
  label: 'Public publisher details',
  storage: 'file',
  file: { name: 'publisher', path: 'src/content/publisher.json' },
  fields: {
    name: { kind: 'string', label: 'Name' },
    telephone: { kind: 'string', label: 'Telephone' },
    email: { kind: 'string', label: 'Email' },
    locality: { kind: 'string', label: 'Locality' },
    region: { kind: 'string', label: 'Region' },
    country: { kind: 'string', label: 'Country' },
    streetAddress: { kind: 'string', label: 'Public street address', help: 'Do not publish a private home address.' },
    openingHours: { kind: 'string', label: 'Opening hours' },
    areaServed: {
      kind: 'list',
      label: 'Service areas',
      items: { kind: 'string', required: true, label: 'Area' },
    },
  },
});
