import { describe, it } from 'node:test';

import { expect } from 'chai';

import { expectJSON } from '../../__testUtils__/expectJSON.ts';

import { parse } from '../../language/parser.ts';

import { NoSchemaIntrospectionCustomRule } from '../../validation/rules/custom/NoSchemaIntrospectionCustomRule.ts';
import { validate } from '../../validation/validate.ts';

import { buildSchema } from '../../utilities/buildASTSchema.ts';
import { buildClientSchema } from '../../utilities/buildClientSchema.ts';
import { extendSchema } from '../../utilities/extendSchema.ts';
import { introspectionFromSchema } from '../../utilities/introspectionFromSchema.ts';
import { lexicographicSortSchema } from '../../utilities/lexicographicSortSchema.ts';
import { printSchema } from '../../utilities/printSchema.ts';

import { graphql, graphqlSync } from '../../graphql.ts';

import type { GraphQLSchemaSearch } from '../schema.ts';
import { GraphQLSchema } from '../schema.ts';
import { validateSchema } from '../validate.ts';

const sdl = `
directive @throttle(perMinute: Int) on FIELD_DEFINITION

type Query {
  """Retrieve a user by their email address"""
  userByEmail(email: String!): User
  users(filter: UserFilter): [User]
}

type User {
  """The user's email address"""
  email: String!
  role: Role
}

input UserFilter {
  role: Role
}

enum Role {
  ADMIN
  MEMBER
}`.trim();

const disabled = buildSchema(sdl);

function enable(
  search: boolean | GraphQLSchemaSearch = true,
  schema: GraphQLSchema = disabled,
): GraphQLSchema {
  return new GraphQLSchema({
    ...schema.toConfig(),
    experimentalSemanticIntrospection: search,
  });
}

const enabled = enable();

describe('Semantic introspection', () => {
  it('is disabled by default', () => {
    expectJSON(
      graphqlSync({
        schema: disabled,
        source: '{ __search(query: "user") { coordinate } }',
      }),
    ).toDeepNestedProperty(
      'errors[0].message',
      'Cannot query field "__search" on type "Query".',
    );
    expectJSON(
      graphqlSync({
        schema: disabled,
        source: '{ __definitions(coordinates: ["User"]) { __typename } }',
      }),
    ).toDeepNestedProperty(
      'errors[0].message',
      'Cannot query field "__definitions" on type "Query".',
    );
    expect(disabled.getType('__SearchResult')).to.equal(undefined);
  });

  it('adds valid types and leaves the printed schema unchanged', () => {
    expect(validateSchema(enabled)).to.deep.equal([]);
    expect(printSchema(enabled)).to.equal(printSchema(disabled));
  });

  it('answers the example of the proposal', () => {
    const result = graphqlSync({
      schema: enabled,
      source: `
        {
          __search(query: "Find a user by their email address", first: 2) {
            coordinate
            pathsToRoot
            definition {
              ... on __Field {
                name
                description
                args { name type { kind ofType { name } } }
              }
            }
          }
        }
      `,
    });

    expectJSON(result).toDeepEqual({
      data: {
        __search: [
          {
            coordinate: 'User.email',
            pathsToRoot: [
              ['Query.userByEmail', 'User.email'],
              ['Query.users', 'User.email'],
            ],
            definition: {
              name: 'email',
              description: "The user's email address",
              args: [],
            },
          },
          {
            coordinate: 'Query.userByEmail',
            pathsToRoot: [['Query.userByEmail']],
            definition: {
              name: 'userByEmail',
              description: 'Retrieve a user by their email address',
              args: [
                {
                  name: 'email',
                  type: { kind: 'NON_NULL', ofType: { name: 'String' } },
                },
              ],
            },
          },
        ],
      },
    });
  });

  it('pages through results with cursors', () => {
    const source = `
      query ($after: String) {
        __search(query: "user", first: 1, after: $after) { score cursor }
      }
    `;
    const first: any = graphqlSync({ schema: enabled, source });
    const [{ score, cursor }] = first.data.__search;
    expect(score).to.be.within(0, 1);

    const second: any = graphqlSync({
      schema: enabled,
      source,
      variableValues: { after: cursor },
    });
    expect(second.data.__search).to.have.length(1);
    expect(second.data.__search[0].cursor).to.not.equal(cursor);
  });

  it('looks up every kind of definition by coordinate', () => {
    const result = graphqlSync({
      schema: enabled,
      source: `
        {
          __definitions(
            coordinates: [
              "Query.userByEmail"
              "User"
              "UserFilter.role"
              "Query.userByEmail(email:)"
              "Role.ADMIN"
              "@throttle"
              "@throttle(perMinute:)"
            ]
          ) {
            __typename
            ... on __Type { typeName: name }
            ... on __Field { name }
            ... on __InputValue { name }
            ... on __EnumValue { name }
            ... on __Directive { name }
          }
        }
      `,
    });

    expectJSON(result).toDeepEqual({
      data: {
        __definitions: [
          { __typename: '__Field', name: 'userByEmail' },
          { __typename: '__Type', typeName: 'User' },
          { __typename: '__InputValue', name: 'role' },
          { __typename: '__InputValue', name: 'email' },
          { __typename: '__EnumValue', name: 'ADMIN' },
          { __typename: '__Directive', name: 'throttle' },
          { __typename: '__InputValue', name: 'perMinute' },
        ],
      },
    });
  });

  it('reports coordinates that do not exist', () => {
    const result = graphqlSync({
      schema: enabled,
      source: '{ __definitions(coordinates: ["User.age"]) { __typename } }',
    });
    expectJSON(result).toDeepNestedProperty(
      'errors[0].message',
      'Schema coordinate "User.age" does not exist in the schema.',
    );
  });

  it('uses a custom search function', async () => {
    const calls: Array<unknown> = [];
    const schema = enable((searchedSchema, args) => {
      calls.push([searchedSchema, { ...args }]);
      return Promise.resolve([
        { coordinate: 'Role.ADMIN', score: null, cursor: 'opaque' },
      ]);
    });

    const result = await graphql({
      schema,
      source: `
        {
          __search(query: "who is in charge?", minScore: 0.5) {
            coordinate
            score
            cursor
            pathsToRoot
          }
        }
      `,
    });

    expectJSON(result).toDeepEqual({
      data: {
        __search: [
          {
            coordinate: 'Role.ADMIN',
            score: null,
            cursor: 'opaque',
            pathsToRoot: [
              ['Query.userByEmail', 'User.role', 'Role.ADMIN'],
              ['Query.users', 'User.role', 'Role.ADMIN'],
              [
                'Query.users',
                'Query.users(filter:)',
                'UserFilter.role',
                'Role.ADMIN',
              ],
            ],
          },
        ],
      },
    });
    expect(calls).to.deep.equal([
      [schema, { query: 'who is in charge?', first: 10, minScore: 0.5 }],
    ]);
  });

  it('stays enabled when a schema is extended or sorted', () => {
    const extended = extendSchema(
      enabled,
      parse('extend type User { nickname: String }'),
    );
    const sorted = lexicographicSortSchema(extended);

    for (const schema of [extended, sorted]) {
      expectJSON(
        graphqlSync({
          schema,
          source: '{ __search(query: "nickname", first: 1) { coordinate } }',
        }),
      ).toDeepEqual({
        data: { __search: [{ coordinate: 'User.nickname' }] },
      });
    }
  });

  it('survives a round trip through introspection', () => {
    const clientSchema = buildClientSchema(introspectionFromSchema(enabled));
    expect(clientSchema.getType('__SearchResult')).to.equal(
      enabled.getType('__SearchResult'),
    );
    expect(printSchema(clientSchema)).to.equal(printSchema(enabled));
  });

  it('is covered by the rules that restrict introspection', () => {
    const errors = validate(
      enabled,
      parse('{ __search(query: "user") { coordinate } }'),
      [NoSchemaIntrospectionCustomRule],
    );
    expect(errors).to.have.length(1);

    const deep = `
      ... on __Type {
        fields { type { fields { type { fields { name } } } } }
      }
    `;
    for (const field of [
      `__search(query: "user") { definition { ${deep} } }`,
      `__definitions(coordinates: ["User"]) { ${deep} }`,
    ]) {
      expectJSON(
        graphqlSync({ schema: enabled, source: `{ ${field} }` }),
      ).toDeepNestedProperty(
        'errors[0].message',
        'Maximum introspection depth exceeded',
      );
    }
  });
});
