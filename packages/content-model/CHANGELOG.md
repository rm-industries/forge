# Changelog

All notable changes to `@rm-industries/content-model` are documented here.

## 1.2.1

- Extend Sveltia CMS peer compatibility through the 0.273 release line.
- Preserve named fields on generated entries and collection files with Sveltia CMS 5.26.0.
- No migration is required. Generated CMS configuration is unchanged.

## 1.2.0

- Add named Markdown and JSON file collections with typed, build-validated Astro
  entries and edit-only Sveltia configuration.
- Support several named files per collection, each with its own fields and Astro
  entry type. Validate unique entry names and file paths.
- Existing folder definitions and adapter usage require no migration.

## 1.1.15

- Validate @sveltia/cms 5.0.2 and update its supported peer range from
  `>=0.193.2 <0.271.0` to `>=0.193.2 <0.271.0 || ^5.0.2`.

## 1.1.14

- Validate @sveltia/cms 0.270.0 and update its supported peer range from
  `>=0.193.2 <0.266.0` to `>=0.193.2 <0.271.0`.

## 1.1.13

- Validate @sveltia/cms 0.265.1 and update its supported peer range from
  `>=0.193.2 <0.262.0` to `>=0.193.2 <0.266.0`.

## 1.1.12

- Validate @sveltia/cms 0.261.0 and update its supported peer range from
  `>=0.193.2 <0.256.0` to `>=0.193.2 <0.262.0`.

## 1.1.11

- Validate @sveltia/cms 0.255.1 and update its supported peer range from
  `>=0.193.2 <0.252.0` to `>=0.193.2 <0.256.0`.

## 1.1.10

- Validate @sveltia/cms 0.251.0 and update its supported peer range from
  `>=0.193.2 <0.246.0 || >=0.250.0 <0.251.0` to `>=0.193.2 <0.252.0`.

## 1.1.9

- Validate @sveltia/cms 0.250.0 and preserve existing support while extending
  `>=0.193.2 <0.246.0` to `>=0.193.2 <0.246.0 || >=0.250.0 <0.251.0`.
- Verify the released bound native serialization callback and recoverable save
  failures. Existing consumers need no migration; consumers adopting native
  serialization must use Sveltia 0.250.0. No formatter integration is included.

## 1.1.8

- Validate @sveltia/cms 0.245.0 and update its supported peer range from
  `>=0.193.2 <0.237.0` to `>=0.193.2 <0.246.0`.

## 1.1.7

- Validate @sveltia/cms 0.236.0 and update its supported peer range from
  `>=0.193.2 <0.236.0` to `>=0.193.2 <0.237.0`.

## 1.1.6

- Validate @sveltia/cms 0.235.1 and update its supported peer range from
  `>=0.193.2 <0.229.0` to `>=0.193.2 <0.236.0`.

## 1.1.5

- Publish the Sveltia CMS 0.228.0 compatibility update prepared in 1.1.4,
  which was not published after the release security gate detected an existing
  vulnerable root development dependency.
- Preserve the supported peer range `>=0.193.2 <0.229.0`; no consumer migration
  or API changes are required.

## 1.1.4

- Validate @sveltia/cms 0.228.0 and update its supported peer range from
  `>=0.193.2 <0.222.0` to `>=0.193.2 <0.229.0`.

## 1.1.3

- Validate @sveltia/cms 0.221.8 and update its supported peer range from
  `>=0.193.2 <0.221.0` to `>=0.193.2 <0.222.0`.

## 1.1.2

- Validate @sveltia/cms 0.220.0 and update its supported peer range from
  `>=0.193.2 <0.213.0` to `>=0.193.2 <0.221.0`.

## 1.1.1

- Validate @sveltia/cms 0.212.2 and update its supported peer range from
  `>=0.207.1 <0.208.0` to `>=0.193.2 <0.213.0`.

## 1.1.0

- Add integration-neutral single and multiple reference fields, recursive
  registry validation, Astro string-value schemas, and automatic Sveltia
  relation widgets.
- Add portable collection entry-label metadata and typed, immutable Sveltia
  collection and field customization options.
- Preserve all existing 1.0 model definitions without migration; string and
  list workarounds can move to references when relationship semantics are
  useful.

## 1.0.1

- Publish the validated Sveltia compatibility update directly as a stable patch
  release without API or content-model schema changes.
- Support Sveltia CMS `>=0.207.1 <0.208.0`, replacing the previously supported
  `>=0.203.2 <0.204.0` line after validating the adapter against Sveltia CMS
  0.207.1.
- Consumers using the Sveltia adapter must upgrade `@sveltia/cms` to 0.207.1 or
  another compatible 0.207 release. Consumers that do not use the optional
  Sveltia adapter require no migration.

## 1.0.0

- Promote the reviewed content-model API and its root, `astro`, and `sveltia`
  exports to the first stable release without behavioral or type-level changes
  from `1.0.0-rc.1`; no consumer migration is required.
- Support Astro `^7.2.3`, Sveltia CMS `>=0.203.2 <0.204.0`, Node.js
  22.22.2/24/26, and npm 10/11. Astro and Sveltia remain optional peers so
  consumers install only the adapters they use.
- Keep peer ranges intentionally narrow because Sveltia remains pre-1.0 and
  adapter compatibility is expanded only after Forge validation. Generated
  projects are owned source and are not updated automatically by this package.
- Report reproducible defects and feature proposals through Forge GitHub Issues;
  report vulnerabilities privately through the repository security policy.

## 1.0.0-rc.1

- Promote the reviewed integration-neutral model, runtime validation, Astro
  adapter, and Sveltia adapter contracts to the first 1.0 release candidate.
- Confirm compatibility with Astro `^7.2.3`, Sveltia CMS
  `>=0.203.2 <0.204.0`, Node.js 22.22.2/24/26, and npm 10/11 through the
  release-candidate matrix.
- Preserve the root, `astro`, and `sveltia` package exports without behavioral
  or type-level changes from `0.2.0-alpha.0`; no consumer migration is required.

## 0.2.0-alpha.0

- Validate @sveltia/cms 0.203.2 and update its supported peer range from `>=0.193.2 <0.194.0` to `>=0.203.2 <0.204.0`.

## 0.1.0-alpha.0

- Introduce integration-neutral content models, runtime validation, and Astro
  and Sveltia adapters.
