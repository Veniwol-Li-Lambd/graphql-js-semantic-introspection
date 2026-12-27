/* eslint-disable n/no-extraneous-import, no-console */
// Scores searchSchema() on the semantic search benchmark of the GraphQL AI
// Working Group, with the metric of its "models" board.
//
//   git clone https://github.com/graphql/ai-wg
//   node --experimental-strip-types benchmark/semantic-introspection/score.mjs ai-wg
import fs from 'node:fs';
import path from 'node:path';

import * as yaml from 'js-yaml';

import { isInterfaceType, isObjectType } from '../../src/type/definition.ts';
import { buildSchema } from '../../src/utilities/buildASTSchema.ts';
import { searchSchema } from '../../src/utilities/searchSchema.ts';

const source = path.join(process.argv[2], 'benchmark/evaluation/src');
const cutoffs = [20, 50, 100, 200];
// The weights of the search were chosen on these two schemas only.
const tuningSchemas = ['github', 'linear'];

const questions = fs
  .readdirSync(path.join(source, 'queries'), { recursive: true })
  .filter((file) => file.endsWith('.yaml'))
  .map((file) =>
    yaml.load(fs.readFileSync(path.join(source, 'queries', file), 'utf8')),
  );

function recall(ranked, targets) {
  const position = new Map(ranked.map((name, index) => [name, index]));
  return cutoffs.map(
    (cutoff) =>
      targets.filter((name) => (position.get(name) ?? Infinity) < cutoff)
        .length / targets.length,
  );
}

const rows = [];
for (const id of fs.readdirSync(path.join(source, 'schemas'))) {
  const sdl = path.join(source, 'schemas', id, 'schema.graphql');
  const schema = buildSchema(fs.readFileSync(sdl, 'utf8'), {
    assumeValid: true,
    assumeValidSDL: true,
  });
  // Like the board, rank only object and interface types and their fields.
  const isOutput = (name) => {
    const type = schema.getType(name.split('.')[0]);
    return isObjectType(type) || isInterfaceType(type);
  };

  for (const question of questions) {
    if (question.schemaId !== id) {
      continue;
    }
    const names = searchSchema(schema, {
      query: question.query,
      first: Number.MAX_SAFE_INTEGER,
    }).map(({ coordinate }) => coordinate);
    const ranked = names.filter(isOutput);
    const { targetFields: fields = [], targetTypes: types = [] } = question;
    rows.push({
      schema: id,
      field: fields.length
        ? recall(
            ranked.filter((name) => name.includes('.')),
            fields,
          )
        : undefined,
      type: types.length
        ? recall(
            ranked.filter((name) => !name.includes('.')),
            types,
          )
        : undefined,
      results: fields.length ? recall(names, fields) : undefined,
    });
  }
}

function report(label, selection) {
  const mean = (kind) => {
    const values = selection.map((row) => row[kind]).filter(Boolean);
    return cutoffs.map((_, index) => {
      const sum = values.reduce((total, value) => total + value[index], 0);
      return ((100 * sum) / values.length).toFixed(1);
    });
  };
  const count = selection.filter(({ field }) => field).length;
  console.log(
    `${label.padEnd(10)} ${String(count).padStart(3)} questions` +
      ` | field ${mean('field').join(' / ')}` +
      ` | type ${mean('type').join(' / ')}` +
      ` | field in mixed results ${mean('results').join(' / ')}`,
  );
}

console.log(`Recall in percent at ${cutoffs.join(' / ')} results\n`);
for (const id of new Set(rows.map((row) => row.schema))) {
  report(
    id,
    rows.filter((row) => row.schema === id),
  );
}
report(
  'held out',
  rows.filter((row) => !tuningSchemas.includes(row.schema)),
);
report('all', rows);
