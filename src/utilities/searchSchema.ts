/** @category Schema Search */

import type { ObjMap } from '../jsutils/ObjMap.ts';

import type { GraphQLNamedType } from '../type/definition.ts';
import {
  getNamedType,
  isAbstractType,
  isEnumType,
  isInputObjectType,
  isInterfaceType,
  isObjectType,
  isUnionType,
} from '../type/definition.ts';
import { isSpecifiedDirective } from '../type/directives.ts';
import type { GraphQLSchema } from '../type/schema.ts';

/** Arguments accepted by a schema search. */
export interface SchemaSearchArgs {
  /** Natural language query or search term. */
  readonly query: string;
  /** Maximum number of results to return. */
  readonly first: number;
  /** Cursor of the result after which to continue. */
  readonly after?: string | null | undefined;
  /** Minimum score a result must have. */
  readonly minScore?: number | null | undefined;
}

/** A schema element matched by a schema search. */
export interface SchemaSearchResult {
  /** Schema coordinate identifying the matched element. */
  readonly coordinate: string;
  /** Relevance of the match, between 0 and 1. */
  readonly score: number | null;
  /** Opaque cursor that continues the search after this result. */
  readonly cursor: string;
}

// Saturation and length normalization constants, at their customary values.
const K1 = 1.2;
const B = 0.75;

const DEFAULT_MAX_PATHS = 3;

// Words that carry the grammar of a question rather than its subject.
const STOP_WORDS: ReadonlySet<string> = new Set(
  (
    'a all an and any are as at be been by can could did do does each every ' +
    'for from had has have how i if in is it its many me much my no not of ' +
    'on or our should show tell that the their them there these they this ' +
    'those to us was we were what when where which who whom whose will with ' +
    'would you your'
  ).split(' '),
);

/**
 * Searches the elements of a schema by relevance to a natural language query.
 *
 * Types, fields, input fields, enum values and custom directives are ranked by
 * the words they share with the query. Names are split into words, words are
 * reduced to a common stem, and rare words weigh more than frequent ones. A
 * member also inherits the relevance of the type which owns it, so that of many
 * fields with the same name, those on the type the query talks about come first.
 *
 * The index is built on the first search of a schema and then reused. Ranking
 * needs no network access and always gives the same answer for the same schema.
 * @param schema - The schema to search.
 * @param args - The query and its pagination arguments.
 * @returns The matching elements, most relevant first.
 * @example
 * ```ts
 * import { buildSchema, searchSchema } from 'graphql/utilities';
 *
 * const schema = buildSchema(`
 *   type Query {
 *     userByEmail(email: String!): User
 *     posts: [Post]
 *   }
 *
 *   type User {
 *     email: String!
 *   }
 *
 *   type Post {
 *     title: String
 *   }
 * `);
 *
 * const results = searchSchema(schema, {
 *   query: 'Find a user by their email address',
 *   first: 2,
 * });
 *
 * results.map(({ coordinate }) => coordinate); // => ['User.email', 'Query.userByEmail']
 * ```
 */
export function searchSchema(
  schema: GraphQLSchema,
  args: SchemaSearchArgs,
): ReadonlyArray<SchemaSearchResult> {
  const { query, first, after, minScore } = args;

  if (!Number.isInteger(first) || first < 0) {
    throw new Error('Argument "first" must be a non-negative integer.');
  }

  let start = 0;
  if (after != null) {
    if (!/^[1-9]\d{0,8}$/.test(after)) {
      throw new Error(
        'Argument "after" must be the cursor of a previous search result.',
      );
    }
    start = Number(after);
  }

  return getSearchIndex(schema)
    .search(query)
    .filter(({ score }) => minScore == null || score >= minScore)
    .slice(start, start + first)
    .map(({ coordinate, score }, index) => ({
      coordinate,
      score,
      cursor: String(start + index + 1),
    }));
}

/**
 * Finds the shortest paths which lead from a root field to a schema element.
 *
 * Each path is a list of schema coordinates and ends with the given one. Input
 * elements are reached through the argument that accepts them. A path may cross
 * an interface or a union, in which case a query needs a fragment on the type
 * that owns the next coordinate. Elements that no operation can reach, and
 * directives, have no path.
 * @param schema - The schema to inspect.
 * @param coordinate - The coordinate of an existing schema element.
 * @param maxPaths - The maximum number of paths to return.
 * @returns The shortest paths, at most `maxPaths` of them.
 * @example
 * ```ts
 * import { buildSchema, getPathsToRoot } from 'graphql/utilities';
 *
 * const schema = buildSchema(`
 *   type Query {
 *     userByEmail(email: String!): User
 *     users: [User]
 *   }
 *
 *   type User {
 *     email: String!
 *   }
 * `);
 *
 * getPathsToRoot(schema, 'User.email', 1); // => [['Query.userByEmail', 'User.email']]
 * getPathsToRoot(schema, 'User.email').length; // => 2
 * ```
 */
export function getPathsToRoot(
  schema: GraphQLSchema,
  coordinate: string,
  maxPaths: number = DEFAULT_MAX_PATHS,
): ReadonlyArray<ReadonlyArray<string>> {
  const typeName = coordinate.split('.', 1)[0];
  return getReachability(schema)
    .pathsTo(typeName, maxPaths)
    .map((path) => {
      // An argument is reached through its field.
      const argumentStart = coordinate.indexOf('(');
      return argumentStart === -1
        ? [...path, coordinate]
        : [...path, coordinate.slice(0, argumentStart), coordinate];
    });
}

const searchIndexCache = new WeakMap<GraphQLSchema, SearchIndex>();

function getSearchIndex(schema: GraphQLSchema): SearchIndex {
  let index = searchIndexCache.get(schema);
  if (index === undefined) {
    index = new SearchIndex(schema);
    searchIndexCache.set(schema, index);
  }
  return index;
}

const reachabilityCache = new WeakMap<GraphQLSchema, Reachability>();

function getReachability(schema: GraphQLSchema): Reachability {
  let reachability = reachabilityCache.get(schema);
  if (reachability === undefined) {
    reachability = new Reachability(schema);
    reachabilityCache.set(schema, reachability);
  }
  return reachability;
}

/**
 * Splits text into lower case word stems, dropping words without a subject.
 *
 * @internal
 */
function getTerms(text: string): Array<string> {
  const words = text
    .replace(/([a-z\d])([A-Z])/g, '$1 $2')
    .replace(/([A-Z])([A-Z][a-z])/g, '$1 $2')
    .toLowerCase()
    .match(/[\p{L}\p{N}]+/gu);

  return words === null
    ? []
    : words.filter((word) => !STOP_WORDS.has(word)).map(getStem);
}

/**
 * Reduces the common English inflections of a word to one form. The form need
 * not be a word, it only has to be the same for "status" and "statuses" or for
 * "merge", "merged" and "merging".
 *
 * @internal
 */
function getStem(word: string): string {
  if (word.length <= 3) {
    return word;
  }

  let stem = word;
  if (stem.endsWith('ies')) {
    stem = stem.slice(0, -3) + 'y';
  } else if (/(?:s|x|z|ch|sh)es$/.test(stem)) {
    stem = stem.slice(0, -2);
  } else if (/[^sui]s$/.test(stem)) {
    stem = stem.slice(0, -1);
  }

  if (stem.endsWith('ied')) {
    stem = stem.slice(0, -3) + 'y';
  } else if (stem.endsWith('ing') && stem.length > 5) {
    stem = stem.slice(0, -3);
  } else if (stem.endsWith('ed') && stem.length > 4) {
    stem = stem.slice(0, -2);
  }

  if (/([^ls])\1$/.test(stem)) {
    stem = stem.slice(0, -1);
  }
  return stem.length > 4 ? stem.replace(/e$/, '') : stem;
}

type WeightedText = readonly [weight: number, text: string | null | undefined];

/**
 * Ranks documents of weighted text by the BM25 relevance function.
 *
 * @internal
 */
class TextIndex {
  private _size: number;
  private _postings: Map<string, Array<[document: number, weight: number]>>;

  constructor(documents: ReadonlyArray<ReadonlyArray<WeightedText>>) {
    this._size = documents.length;
    this._postings = new Map();

    const documentTerms = documents.map((texts) =>
      texts.map(([, text]) => (text == null ? [] : getTerms(text))),
    );

    const averageLengths = documents[0].map(
      (_, position) =>
        documentTerms.reduce((sum, terms) => sum + terms[position].length, 0) /
        this._size,
    );

    for (const [document, texts] of documentTerms.entries()) {
      const weights = new Map<string, number>();
      for (const [position, terms] of texts.entries()) {
        const relativeLength = terms.length / averageLengths[position];
        const weight =
          documents[document][position][0] / (1 - B + B * relativeLength);
        for (const term of terms) {
          weights.set(term, (weights.get(term) ?? 0) + weight);
        }
      }

      for (const [term, weight] of weights) {
        const postings = this._postings.get(term);
        if (postings === undefined) {
          this._postings.set(term, [[document, weight]]);
        } else {
          postings.push([document, weight]);
        }
      }
    }
  }

  // Adds up the scores of the given terms, along with the highest possible one.
  score(terms: ReadonlySet<string>): {
    scores: Float64Array;
    maxScore: number;
  } {
    const scores = new Float64Array(this._size);
    let maxScore = 0;
    for (const term of terms) {
      const postings = this._postings.get(term);
      if (postings !== undefined) {
        const rarity = Math.log(
          1 + (this._size - postings.length + 0.5) / (postings.length + 0.5),
        );
        maxScore += rarity;
        for (const [document, weight] of postings) {
          scores[document] += (rarity * weight) / (weight + K1);
        }
      }
    }
    return { scores, maxScore };
  }
}

interface SchemaMember {
  coordinate: string;
  /** Position of the owning type, or -1 for a directive. */
  owner: number;
}

class SearchIndex {
  private _types: ReadonlyArray<string>;
  private _members: ReadonlyArray<SchemaMember>;
  private _typeIndex: TextIndex;
  private _memberIndex: TextIndex | undefined;

  constructor(schema: GraphQLSchema) {
    const types: Array<string> = [];
    const typeTexts: Array<ReadonlyArray<WeightedText>> = [];
    const members: Array<SchemaMember> = [];
    const memberTexts: Array<ReadonlyArray<WeightedText>> = [];

    for (const type of Object.values(schema.getTypeMap())) {
      if (type.name.startsWith('__')) {
        continue;
      }

      const typeMembers = getMembers(type);
      for (const member of typeMembers) {
        members.push({
          coordinate: `${type.name}.${member.name}`,
          owner: types.length,
        });
        memberTexts.push([
          [2, member.name],
          [2, type.name],
          [0.5, member.description],
          [0.3, member.args?.map(({ name }) => name).join(' ')],
        ]);
      }

      types.push(type.name);
      typeTexts.push([
        [3, type.name],
        [1, type.description],
        [1, typeMembers.map(({ name }) => name).join(' ')],
      ]);
    }

    for (const directive of schema.getDirectives()) {
      if (!isSpecifiedDirective(directive)) {
        members.push({ coordinate: `@${directive.name}`, owner: -1 });
        memberTexts.push([
          [2, directive.name],
          [2, undefined],
          [0.5, directive.description],
          [0.3, directive.args.map(({ name }) => name).join(' ')],
        ]);
      }
    }

    this._types = types;
    this._members = members;
    this._typeIndex = new TextIndex(typeTexts);
    this._memberIndex =
      memberTexts.length === 0 ? undefined : new TextIndex(memberTexts);
  }

  search(query: string): Array<{ coordinate: string; score: number }> {
    const terms = new Set(getTerms(query));
    const byType = this._typeIndex.score(terms);
    const byMember = this._memberIndex?.score(terms);
    const maxScore = byType.maxScore + (byMember?.maxScore ?? 0);

    const matches: Array<{ coordinate: string; score: number }> = [];
    const addMatch = (coordinate: string, score: number) => {
      if (score > 0) {
        matches.push({ coordinate, score: score / maxScore });
      }
    };

    for (const [position, coordinate] of this._types.entries()) {
      addMatch(coordinate, byType.scores[position]);
    }
    if (byMember !== undefined) {
      for (const [position, { coordinate, owner }] of this._members.entries()) {
        const ownScore = byMember.scores[position];
        addMatch(
          coordinate,
          owner === -1 ? ownScore : ownScore + byType.scores[owner],
        );
      }
    }

    // Sorting is stable, so equal scores keep the order of the schema.
    return matches.sort((a, b) => b.score - a.score);
  }
}

function getMembers(type: GraphQLNamedType): ReadonlyArray<{
  name: string;
  description: string | null | undefined;
  args?: ReadonlyArray<{ name: string }>;
}> {
  if (isEnumType(type)) {
    return type.getValues();
  }
  return 'getFields' in type ? Object.values(type.getFields()) : [];
}

interface Step {
  from: string;
  coordinates: ReadonlyArray<string>;
}

/**
 * The shortest ways to arrive at each type, starting from the root types.
 *
 * @internal
 */
class Reachability {
  private _steps: ObjMap<Array<Step>>;

  constructor(schema: GraphQLSchema) {
    this._steps = Object.create(null);

    let frontier: Array<GraphQLNamedType> = [];
    const rootTypes = [
      schema.getQueryType(),
      schema.getMutationType(),
      schema.getSubscriptionType(),
    ];
    for (const rootType of rootTypes) {
      if (rootType != null) {
        this._steps[rootType.name] = [];
        frontier.push(rootType);
      }
    }

    // Breadth first, one distance from the root at a time.
    while (frontier.length > 0) {
      const next = new Map<string, GraphQLNamedType>();
      const nextSteps: ObjMap<Array<Step>> = Object.create(null);

      const arrive = (
        type: GraphQLNamedType,
        from: string,
        coordinates: ReadonlyArray<string>,
      ) => {
        if (this._steps[type.name] === undefined) {
          next.set(type.name, type);
          (nextSteps[type.name] ??= []).push({ from, coordinates });
        }
      };

      for (const type of frontier) {
        if (isObjectType(type) || isInterfaceType(type)) {
          for (const field of Object.values(type.getFields())) {
            const coordinate = `${type.name}.${field.name}`;
            const fieldType = getNamedType(field.type);
            arrive(fieldType, type.name, [coordinate]);
            if (isAbstractType(fieldType)) {
              for (const concreteType of getConcreteTypes(schema, fieldType)) {
                arrive(concreteType, type.name, [coordinate]);
              }
            }
            for (const arg of field.args) {
              arrive(getNamedType(arg.type), type.name, [
                coordinate,
                `${coordinate}(${arg.name}:)`,
              ]);
            }
          }
        } else if (isInputObjectType(type)) {
          for (const field of Object.values(type.getFields())) {
            arrive(getNamedType(field.type), type.name, [
              `${type.name}.${field.name}`,
            ]);
          }
        }
      }

      Object.assign(this._steps, nextSteps);
      frontier = Array.from(next.values());
    }
  }

  pathsTo(typeName: string, maxPaths: number): Array<Array<string>> {
    const steps = this._steps[typeName];
    if (steps === undefined || maxPaths <= 0) {
      return [];
    }
    if (steps.length === 0) {
      return [[]];
    }

    const paths: Array<Array<string>> = [];
    for (const { from, coordinates } of steps) {
      for (const path of this.pathsTo(from, maxPaths - paths.length)) {
        paths.push([...path, ...coordinates]);
      }
      if (paths.length === maxPaths) {
        break;
      }
    }
    return paths;
  }
}

function getConcreteTypes(
  schema: GraphQLSchema,
  type: GraphQLNamedType,
): ReadonlyArray<GraphQLNamedType> {
  if (isUnionType(type)) {
    return type.getTypes();
  }
  const { objects, interfaces } = schema.getImplementations(
    type as Parameters<typeof schema.getImplementations>[0],
  );
  return [...objects, ...interfaces];
}
