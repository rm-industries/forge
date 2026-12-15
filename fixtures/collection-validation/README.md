# Collection validation fixture

`npm run test:template:collections` copies the default starter, adds these files
and runs production builds against them. The files are the worked example in
[Fail the build on invalid collections](../../docs/content-and-cms.md#fail-the-build-on-invalid-collections),
and a contract test keeps the guides in step with them.

- `services` is a required collection loaded with `file()`. Its page rejects an
  empty collection and duplicate `order` values.
- `announcements` is an optional collection loaded with `glob()`. It may be empty.

The harness checks that valid content renders in order and that an empty
optional collection builds. It then expects a failed build, naming the affected
file, entry or collection, for malformed JSON, an entry that breaks the schema,
a duplicate order, a missing source file and an empty source file. It checks exit
codes, rendered pages and names the fixture controls, not Astro's log wording.
The fixture is not copied into generated sites.
