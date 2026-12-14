# Describe your site with structured data

Each indexable page using `BaseLayout` publishes one JSON-LD script. Its
`@graph` links a publisher and a `WebSite` to the current page using stable
`@id` references. The site URL includes the deployment base path. The page URL
matches the canonical link. Draft and `noindex` pages omit the graph.

## Choose the publisher

Both starters accept `--publisher person`, `--publisher organization` (the
default), or `--publisher local-business`. To change this later, edit the
`structuredData` property inside `defineSiteConfig` in `src/config/site.ts`.
For example, a bakery serving two cities could use the following settings.

```ts
structuredData: {
  kind: 'local-business',
  type: 'Bakery',
  locality: 'Cambridge',
  region: 'MA',
  country: 'US',
  areaServed: ['Cambridge', 'Boston'],
},
```

Omit `type` to use `LocalBusiness`. Without a `structuredData` section the
publisher is an `Organization` with the site name. Set `name` only if the
publisher has a different name. Check the favicon (organization or business
logo), sharing image and social links (`sameAs`) before launch. Only link
profiles that belong to the publisher.

The default starter lets editors change **Public publisher details** in
the CMS. The single entry in `src/content/publisher.json` overrides the
corresponding settings on the next build. Blank fields fall back to site
configuration. To remove a value from public pages, clear it in both places.
The minimal starter uses site configuration alone.

Treat every value as public. Leave `telephone`, `email` and location fields
empty unless you want them indexed. A business can include `openingHours`
and a public `streetAddress`. Never include a private home address. Avoid
self-serving reviews and ratings. Keep the data consistent with visible content.

## Describe a page

- Ordinary pages emit a `WebPage`. Add `profile` to `BaseLayout` for an About
  or resume page focused on the publisher. The resulting `ProfilePage` points
  to the publisher as its main entity.
- In the default starter, article pages pass `type="article"`, a title,
  description and ISO timestamp
  in `publishedTime`. The linked `BlogPosting` includes the headline, description,
  canonical URL, image, author and dates. Set `modifiedTime` when editing an
  article. Otherwise the modification date defaults to the publication date.
- Nested routes such as `/articles/first-post/` also include a `BreadcrumbList`.

To describe a service shown on a page, pass extra nodes to the layout.
Use absolute URLs for any links you add and unique IDs for referenced nodes.

```astro
<BaseLayout
  title="Cake delivery"
  structuredDataNodes={[{ '@type': 'Service', name: 'Cake delivery' }]}
>
  <h1>Cake delivery</h1>
  <p>We deliver cakes in Cambridge and Boston.</p>
</BaseLayout>
```

The layout includes these nodes in the same non-executable JSON-LD script
and escapes `<` in content. Avoid adding a second script.

## Check the result

1. Run `npm run build` and `npm run validate:build`. Check any reported page
   for missing or duplicate scripts, invalid JSON, missing required properties
   or a URL that disagrees with the canonical link.
2. Open the built HTML in `dist/` and find `application/ld+json`. Check the
   publisher, page type, URLs and any public contact information.
3. Paste public HTML or enter the deployed URL in the
   [Schema.org validator](https://validator.schema.org/) to inspect the graph.
   Check that each link resolves to the intended entity.
4. Run [Google’s Rich Results Test](https://search.google.com/test/rich-results)
   on a published article. Expand detected items to review errors and warnings.
   Google tests supported search features only. Valid markup does not
   guarantee a rich result.
