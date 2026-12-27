<!-- cspell:ignore Qwen testonly -->

# Semantic introspection in graphql-js

This branch adds the `__search` and `__definitions` fields of the
[semantic introspection proposal](https://github.com/graphql/ai-wg/blob/main/rfcs/semantic-introspection.md)
to graphql-js 17. They are off unless a schema sets
`experimentalSemanticIntrospection`. There are no new dependencies. The usage
guide is in `website/pages/docs/semantic-introspection.mdx`.

## Does the search find the right fields?

Measured on the AI Working Group's
[benchmark](https://github.com/graphql/ai-wg/tree/main/benchmark/evaluation):
the 719 of its 816 questions that name target fields, over the schemas of
GitHub, GitLab, Linear, Shopify and Singapore's open data. The number is the share of target
fields among the first 20 or 50 fields returned.

| search                                        | first 20 | first 50 |
| --------------------------------------------- | -------: | -------: |
| **this branch, no model**                     | **53.4** | **66.2** |
| Qwen3-Embedding-0.6B-GraphQL (fine-tuned) \*  |     50.6 |     63.6 |
| OpenAI text-embedding-3-large \*              |     47.3 |     59.8 |
| Qwen3-Embedding-0.6B \*                       |     46.7 |     58.5 |
| OpenAI text-embedding-3-small \*              |     42.4 |     54.2 |
| BM25 over each element's name and description |     26.8 |     35.0 |

\* From the benchmark's own
[results](https://github.com/graphql/ai-wg/blob/main/benchmark/evaluation/runs/current/models/results.md).

After the first search has built the index (up to 0.3 seconds on these
schemas), a search took 1 to 3 milliseconds on one machine.

## What makes the difference

Each row removes one idea from the search (first 50 fields).

| removed                                             | recall |
| --------------------------------------------------- | -----: |
| nothing                                             |   66.2 |
| relevance inherited from the owning type            |   64.2 |
| name of the owning type in the text of a field      |   64.6 |
| both of these                                       |   45.9 |
| word stems, so "merged" no longer matches "merging" |   50.4 |

## What the numbers do not say

- The weights were chosen on the GitHub and Linear schemas. On the other three
  the recall at 50 is 65.9.
- The questions often use words that also occur in the schema, which favors a
  search by words. A question that avoids those words, or is not in English,
  will do worse. A server can plug in its own search for that.
- For types instead of fields, the recall at 50 is 87.1, just under
  text-embedding-3-large at 87.8.
- `__search` returns types, input fields and enum values in the same list as
  fields. Counted in that mixed list, the recall at 50 is 59.5.
- It has not been tested with a language model that writes the queries.

## Two findings about the proposal

- Its `__definitions` example does not validate. `name` is a `String` on
  `__Type` and a `String!` on `__Field`, so selecting both under one key is a
  conflict. An alias solves it.
- `Mutation.createPost(input: )`, given as an example of a coordinate, contains
  a space. The coordinate is `Mutation.createPost(input:)`.

## Run it

```sh
npm ci
npm run testonly
git clone https://github.com/graphql/ai-wg
node --experimental-strip-types benchmark/semantic-introspection/score.mjs ai-wg
```
