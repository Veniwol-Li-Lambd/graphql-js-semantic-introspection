/** @category Introspection */

import { inspect } from '../jsutils/inspect.ts';
import { invariant } from '../jsutils/invariant.ts';

import { DirectiveLocation } from '../language/directiveLocation.ts';
import { print } from '../language/printer.ts';

import { getDefaultValueAST } from '../utilities/getDefaultValueAST.ts';
import { resolveSchemaCoordinate } from '../utilities/resolveSchemaCoordinate.ts';
import type { SchemaSearchResult } from '../utilities/searchSchema.ts';
import { getPathsToRoot, searchSchema } from '../utilities/searchSchema.ts';

import type {
  GraphQLEnumValue,
  GraphQLFieldConfigMap,
  GraphQLInputField,
  GraphQLNamedType,
  GraphQLType,
} from './definition.ts';
import {
  GraphQLEnumType,
  GraphQLField,
  GraphQLList,
  GraphQLNonNull,
  GraphQLObjectType,
  GraphQLUnionType,
  isAbstractType,
  isEnumType,
  isEnumValue,
  isField,
  isInputObjectType,
  isInterfaceType,
  isListType,
  isNonNullType,
  isObjectType,
  isScalarType,
  isType,
  isUnionType,
} from './definition.ts';
import type { GraphQLDirective } from './directives.ts';
import { isDirective } from './directives.ts';
import {
  GraphQLBoolean,
  GraphQLFloat,
  GraphQLInt,
  GraphQLString,
} from './scalars.ts';
import type { GraphQLSchema } from './schema.ts';

/** The introspection type describing a GraphQL schema. */
export const __Schema: GraphQLObjectType = new GraphQLObjectType({
  name: '__Schema',
  description:
    'A GraphQL Schema defines the capabilities of a GraphQL server. It exposes all available types and directives on the server, as well as the entry points for query, mutation, and subscription operations.',
  fields: () =>
    ({
      description: {
        type: GraphQLString,
        resolve: (schema) => schema.description,
      },
      types: {
        description: 'A list of all types supported by this server.',
        type: new GraphQLNonNull(new GraphQLList(new GraphQLNonNull(__Type))),
        resolve(schema) {
          return Object.values(schema.getTypeMap());
        },
      },
      queryType: {
        description: 'The type that query operations will be rooted at.',
        type: new GraphQLNonNull(__Type),
        resolve: (schema) => schema.getQueryType(),
      },
      mutationType: {
        description:
          'If this server supports mutation, the type that mutation operations will be rooted at.',
        type: __Type,
        resolve: (schema) => schema.getMutationType(),
      },
      subscriptionType: {
        description:
          'If this server support subscription, the type that subscription operations will be rooted at.',
        type: __Type,
        resolve: (schema) => schema.getSubscriptionType(),
      },
      directives: {
        description: 'A list of all directives supported by this server.',
        type: new GraphQLNonNull(
          new GraphQLList(new GraphQLNonNull(__Directive)),
        ),
        args: {
          includeDeprecated: {
            type: new GraphQLNonNull(GraphQLBoolean),
            default: { value: false },
          },
        },
        resolve: (schema, { includeDeprecated }) =>
          includeDeprecated === true
            ? schema.getDirectives()
            : schema
                .getDirectives()
                .filter((directive) => directive.deprecationReason == null),
      },
    }) as GraphQLFieldConfigMap<GraphQLSchema, unknown>,
});

/** The introspection type describing a GraphQL directive. */
export const __Directive: GraphQLObjectType = new GraphQLObjectType({
  name: '__Directive',
  description:
    "A Directive provides a way to describe alternate runtime execution and type validation behavior in a GraphQL document.\n\nIn some cases, you need to provide options to alter GraphQL's execution behavior in ways field arguments will not suffice, such as conditionally including or skipping a field. Directives provide this by describing additional information to the executor.",
  fields: () =>
    ({
      name: {
        type: new GraphQLNonNull(GraphQLString),
        resolve: (directive) => directive.name,
      },
      description: {
        type: GraphQLString,
        resolve: (directive) => directive.description,
      },
      isRepeatable: {
        type: new GraphQLNonNull(GraphQLBoolean),
        resolve: (directive) => directive.isRepeatable,
      },
      locations: {
        type: new GraphQLNonNull(
          new GraphQLList(new GraphQLNonNull(__DirectiveLocation)),
        ),
        resolve: (directive) => directive.locations,
      },
      args: {
        type: new GraphQLNonNull(
          new GraphQLList(new GraphQLNonNull(__InputValue)),
        ),
        args: {
          includeDeprecated: {
            type: new GraphQLNonNull(GraphQLBoolean),
            default: { value: false },
          },
        },
        resolve(field, { includeDeprecated }) {
          return includeDeprecated === true
            ? field.args
            : field.args.filter((arg) => arg.deprecationReason == null);
        },
      },
      isDeprecated: {
        type: new GraphQLNonNull(GraphQLBoolean),
        resolve: (directive) => directive.deprecationReason != null,
      },
      deprecationReason: {
        type: GraphQLString,
        resolve: (directive) => directive.deprecationReason,
      },
    }) as GraphQLFieldConfigMap<GraphQLDirective, unknown>,
});

/** The introspection enum describing directive locations. */
export const __DirectiveLocation: GraphQLEnumType = new GraphQLEnumType({
  name: '__DirectiveLocation',
  description:
    'A Directive can be adjacent to many parts of the GraphQL language, a __DirectiveLocation describes one such possible adjacencies.',
  values: {
    QUERY: {
      value: DirectiveLocation.QUERY,
      description: 'Location adjacent to a query operation.',
    },
    MUTATION: {
      value: DirectiveLocation.MUTATION,
      description: 'Location adjacent to a mutation operation.',
    },
    SUBSCRIPTION: {
      value: DirectiveLocation.SUBSCRIPTION,
      description: 'Location adjacent to a subscription operation.',
    },
    FIELD: {
      value: DirectiveLocation.FIELD,
      description: 'Location adjacent to a field.',
    },
    FRAGMENT_DEFINITION: {
      value: DirectiveLocation.FRAGMENT_DEFINITION,
      description: 'Location adjacent to a fragment definition.',
    },
    FRAGMENT_SPREAD: {
      value: DirectiveLocation.FRAGMENT_SPREAD,
      description: 'Location adjacent to a fragment spread.',
    },
    INLINE_FRAGMENT: {
      value: DirectiveLocation.INLINE_FRAGMENT,
      description: 'Location adjacent to an inline fragment.',
    },
    VARIABLE_DEFINITION: {
      value: DirectiveLocation.VARIABLE_DEFINITION,
      description: 'Location adjacent to an operation variable definition.',
    },
    FRAGMENT_VARIABLE_DEFINITION: {
      value: DirectiveLocation.FRAGMENT_VARIABLE_DEFINITION,
      description: 'Location adjacent to a fragment variable definition.',
    },
    SCHEMA: {
      value: DirectiveLocation.SCHEMA,
      description: 'Location adjacent to a schema definition.',
    },
    SCALAR: {
      value: DirectiveLocation.SCALAR,
      description: 'Location adjacent to a scalar definition.',
    },
    OBJECT: {
      value: DirectiveLocation.OBJECT,
      description: 'Location adjacent to an object type definition.',
    },
    FIELD_DEFINITION: {
      value: DirectiveLocation.FIELD_DEFINITION,
      description: 'Location adjacent to a field definition.',
    },
    ARGUMENT_DEFINITION: {
      value: DirectiveLocation.ARGUMENT_DEFINITION,
      description: 'Location adjacent to an argument definition.',
    },
    INTERFACE: {
      value: DirectiveLocation.INTERFACE,
      description: 'Location adjacent to an interface definition.',
    },
    UNION: {
      value: DirectiveLocation.UNION,
      description: 'Location adjacent to a union definition.',
    },
    ENUM: {
      value: DirectiveLocation.ENUM,
      description: 'Location adjacent to an enum definition.',
    },
    ENUM_VALUE: {
      value: DirectiveLocation.ENUM_VALUE,
      description: 'Location adjacent to an enum value definition.',
    },
    INPUT_OBJECT: {
      value: DirectiveLocation.INPUT_OBJECT,
      description: 'Location adjacent to an input object type definition.',
    },
    INPUT_FIELD_DEFINITION: {
      value: DirectiveLocation.INPUT_FIELD_DEFINITION,
      description: 'Location adjacent to an input object field definition.',
    },
    DIRECTIVE_DEFINITION: {
      value: DirectiveLocation.DIRECTIVE_DEFINITION,
      description: 'Location adjacent to a directive definition.',
    },
  },
});

/** The introspection type describing GraphQL types. */
export const __Type: GraphQLObjectType = new GraphQLObjectType({
  name: '__Type',
  description:
    'The fundamental unit of any GraphQL Schema is the type. There are many kinds of types in GraphQL as represented by the `__TypeKind` enum.\n\nDepending on the kind of a type, certain fields describe information about that type. Scalar types provide no information beyond a name, description and optional `specifiedByURL`, while Enum types provide their values. Object and Interface types provide the fields they describe. Abstract types, Union and Interface, provide the Object types possible at runtime. List and NonNull types compose other types.',
  fields: () =>
    ({
      kind: {
        type: new GraphQLNonNull(__TypeKind),
        resolve(type) {
          if (isScalarType(type)) {
            return TypeKind.SCALAR;
          }
          if (isObjectType(type)) {
            return TypeKind.OBJECT;
          }
          if (isInterfaceType(type)) {
            return TypeKind.INTERFACE;
          }
          if (isUnionType(type)) {
            return TypeKind.UNION;
          }
          if (isEnumType(type)) {
            return TypeKind.ENUM;
          }
          if (isInputObjectType(type)) {
            return TypeKind.INPUT_OBJECT;
          }
          if (isListType(type)) {
            return TypeKind.LIST;
          }
          if (isNonNullType(type)) {
            return TypeKind.NON_NULL;
            /* node:coverage ignore next 4 */
          }
          // Not reachable, all possible types have been considered)
          invariant(false, `Unexpected type: "${inspect(type)}".`);
        },
      },
      name: {
        type: GraphQLString,
        resolve: (type) => ('name' in type ? type.name : undefined),
      },
      description: {
        type: GraphQLString,
        resolve: (type) =>
          'description' in type ? type.description : undefined,
      },
      specifiedByURL: {
        type: GraphQLString,
        resolve: (obj) =>
          'specifiedByURL' in obj ? obj.specifiedByURL : undefined,
      },
      fields: {
        type: new GraphQLList(new GraphQLNonNull(__Field)),
        args: {
          includeDeprecated: {
            type: new GraphQLNonNull(GraphQLBoolean),
            default: { value: false },
          },
        },
        resolve(type, { includeDeprecated }) {
          if (isObjectType(type) || isInterfaceType(type)) {
            const fields = Object.values(type.getFields());
            return includeDeprecated === true
              ? fields
              : fields.filter((field) => field.deprecationReason == null);
          }
        },
      },
      interfaces: {
        type: new GraphQLList(new GraphQLNonNull(__Type)),
        resolve(type) {
          if (isObjectType(type) || isInterfaceType(type)) {
            return type.getInterfaces();
          }
        },
      },
      possibleTypes: {
        type: new GraphQLList(new GraphQLNonNull(__Type)),
        resolve(type, _args, _context, { schema }) {
          if (isAbstractType(type)) {
            return schema.getPossibleTypes(type);
          }
        },
      },
      enumValues: {
        type: new GraphQLList(new GraphQLNonNull(__EnumValue)),
        args: {
          includeDeprecated: {
            type: new GraphQLNonNull(GraphQLBoolean),
            default: { value: false },
          },
        },
        resolve(type, { includeDeprecated }) {
          if (isEnumType(type)) {
            const values = type.getValues();
            return includeDeprecated === true
              ? values
              : values.filter((field) => field.deprecationReason == null);
          }
        },
      },
      inputFields: {
        type: new GraphQLList(new GraphQLNonNull(__InputValue)),
        args: {
          includeDeprecated: {
            type: new GraphQLNonNull(GraphQLBoolean),
            default: { value: false },
          },
        },
        resolve(type, { includeDeprecated }) {
          if (isInputObjectType(type)) {
            const values = Object.values(type.getFields());
            return includeDeprecated === true
              ? values
              : values.filter((field) => field.deprecationReason == null);
          }
        },
      },
      ofType: {
        type: __Type,
        resolve: (type) => ('ofType' in type ? type.ofType : undefined),
      },
      isOneOf: {
        type: GraphQLBoolean,
        resolve: (type) => {
          if (isInputObjectType(type)) {
            return type.isOneOf;
          }
        },
      },
    }) as GraphQLFieldConfigMap<GraphQLType, unknown>,
});

/** The introspection type describing object and interface fields. */
export const __Field: GraphQLObjectType = new GraphQLObjectType({
  name: '__Field',
  description:
    'Object and Interface types are described by a list of Fields, each of which has a name, potentially a list of arguments, and a return type.',
  fields: () =>
    ({
      name: {
        type: new GraphQLNonNull(GraphQLString),
        resolve: (field) => field.name,
      },
      description: {
        type: GraphQLString,
        resolve: (field) => field.description,
      },
      args: {
        type: new GraphQLNonNull(
          new GraphQLList(new GraphQLNonNull(__InputValue)),
        ),
        args: {
          includeDeprecated: {
            type: new GraphQLNonNull(GraphQLBoolean),
            default: { value: false },
          },
        },
        resolve(field, { includeDeprecated }) {
          return includeDeprecated === true
            ? field.args
            : field.args.filter((arg) => arg.deprecationReason == null);
        },
      },
      type: {
        type: new GraphQLNonNull(__Type),
        resolve: (field) => field.type,
      },
      isDeprecated: {
        type: new GraphQLNonNull(GraphQLBoolean),
        resolve: (field) => field.deprecationReason != null,
      },
      deprecationReason: {
        type: GraphQLString,
        resolve: (field) => field.deprecationReason,
      },
    }) as GraphQLFieldConfigMap<GraphQLField<unknown, unknown>, unknown>,
});

/** The introspection type describing arguments and input fields. */
export const __InputValue: GraphQLObjectType = new GraphQLObjectType({
  name: '__InputValue',
  description:
    'Arguments provided to Fields or Directives and the input fields of an InputObject are represented as Input Values which describe their type and optionally a default value.',
  fields: () =>
    ({
      name: {
        type: new GraphQLNonNull(GraphQLString),
        resolve: (inputValue) => inputValue.name,
      },
      description: {
        type: GraphQLString,
        resolve: (inputValue) => inputValue.description,
      },
      type: {
        type: new GraphQLNonNull(__Type),
        resolve: (inputValue) => inputValue.type,
      },
      defaultValue: {
        type: GraphQLString,
        description:
          'A GraphQL-formatted string representing the default value for this input value.',
        resolve(inputValue) {
          const ast = getDefaultValueAST(inputValue);
          if (ast) {
            return print(ast);
          }
          return null;
        },
      },
      isDeprecated: {
        type: new GraphQLNonNull(GraphQLBoolean),
        resolve: (field) => field.deprecationReason != null,
      },
      deprecationReason: {
        type: GraphQLString,
        resolve: (obj) => obj.deprecationReason,
      },
    }) as GraphQLFieldConfigMap<GraphQLInputField, unknown>,
});

/** The introspection type describing enum values. */
export const __EnumValue: GraphQLObjectType = new GraphQLObjectType({
  name: '__EnumValue',
  description:
    'One possible value for a given Enum. Enum values are unique values, not a placeholder for a string or numeric value. However an Enum value is returned in a JSON response as a string.',
  fields: () =>
    ({
      name: {
        type: new GraphQLNonNull(GraphQLString),
        resolve: (enumValue) => enumValue.name,
      },
      description: {
        type: GraphQLString,
        resolve: (enumValue) => enumValue.description,
      },
      isDeprecated: {
        type: new GraphQLNonNull(GraphQLBoolean),
        resolve: (enumValue) => enumValue.deprecationReason != null,
      },
      deprecationReason: {
        type: GraphQLString,
        resolve: (enumValue) => enumValue.deprecationReason,
      },
    }) as GraphQLFieldConfigMap<GraphQLEnumValue, unknown>,
});

/**
 * The introspection enum describing the different kinds of GraphQL types.
 * @category Introspection
 */
export const TypeKind = {
  SCALAR: 'SCALAR' as const,
  OBJECT: 'OBJECT' as const,
  INTERFACE: 'INTERFACE' as const,
  UNION: 'UNION' as const,
  ENUM: 'ENUM' as const,
  INPUT_OBJECT: 'INPUT_OBJECT' as const,
  LIST: 'LIST' as const,
  NON_NULL: 'NON_NULL' as const,
} as const;

/**
 * The introspection enum describing the different kinds of GraphQL types.
 * @category Introspection
 */
// eslint-disable-next-line @typescript-eslint/no-redeclare
export type TypeKind = (typeof TypeKind)[keyof typeof TypeKind];

/** The introspection enum describing GraphQL type kinds. */
export const __TypeKind: GraphQLEnumType = new GraphQLEnumType({
  name: '__TypeKind',
  description: 'An enum describing what kind of type a given `__Type` is.',
  values: {
    SCALAR: {
      value: TypeKind.SCALAR,
      description: 'Indicates this type is a scalar.',
    },
    OBJECT: {
      value: TypeKind.OBJECT,
      description:
        'Indicates this type is an object. `fields` and `interfaces` are valid fields.',
    },
    INTERFACE: {
      value: TypeKind.INTERFACE,
      description:
        'Indicates this type is an interface. `fields`, `interfaces`, and `possibleTypes` are valid fields.',
    },
    UNION: {
      value: TypeKind.UNION,
      description:
        'Indicates this type is a union. `possibleTypes` is a valid field.',
    },
    ENUM: {
      value: TypeKind.ENUM,
      description:
        'Indicates this type is an enum. `enumValues` is a valid field.',
    },
    INPUT_OBJECT: {
      value: TypeKind.INPUT_OBJECT,
      description:
        'Indicates this type is an input object. `inputFields` is a valid field.',
    },
    LIST: {
      value: TypeKind.LIST,
      description: 'Indicates this type is a list. `ofType` is a valid field.',
    },
    NON_NULL: {
      value: TypeKind.NON_NULL,
      description:
        'Indicates this type is a non-null. `ofType` is a valid field.',
    },
  },
});

/**
 * The union of the schema elements which semantic introspection can describe.
 * @category Introspection
 */
export const __SchemaDefinition: GraphQLUnionType = new GraphQLUnionType({
  name: '__SchemaDefinition',
  description:
    'Any definition of a schema that can be identified by a schema coordinate.',
  types: () => [__Type, __Field, __InputValue, __EnumValue, __Directive],
  resolveType(definition) {
    if (isType(definition)) {
      return __Type.name;
    }
    if (isField(definition)) {
      return __Field.name;
    }
    if (isEnumValue(definition)) {
      return __EnumValue.name;
    }
    return isDirective(definition) ? __Directive.name : __InputValue.name;
  },
});

/**
 * The introspection type describing one result of a schema search.
 * @category Introspection
 */
export const __SearchResult: GraphQLObjectType = new GraphQLObjectType({
  name: '__SearchResult',
  description: 'A schema definition that matches a search of the schema.',
  fields: () =>
    ({
      coordinate: {
        description:
          'The schema coordinate of the matched definition, such as `Query.user`.',
        type: new GraphQLNonNull(GraphQLString),
        resolve: (result) => result.coordinate,
      },
      definition: {
        description: 'The matched definition.',
        type: new GraphQLNonNull(__SchemaDefinition),
        resolve: (result, _args, _context, { schema }) =>
          getSchemaDefinition(schema, result.coordinate),
      },
      pathsToRoot: {
        description:
          'Paths of schema coordinates that lead from a root field to the matched definition. The list is not exhaustive.',
        type: new GraphQLNonNull(
          new GraphQLList(
            new GraphQLNonNull(
              new GraphQLList(new GraphQLNonNull(GraphQLString)),
            ),
          ),
        ),
        resolve: (result, _args, _context, { schema }) =>
          getPathsToRoot(schema, result.coordinate),
      },
      score: {
        description:
          'How relevant the match is, where 1.0 is the highest relevance.',
        type: GraphQLFloat,
        resolve: (result) => result.score,
      },
      cursor: {
        description:
          'Pass this value as the `after` argument of `__search` to get the results that follow this one.',
        type: new GraphQLNonNull(GraphQLString),
        resolve: (result) => result.cursor,
      },
    }) as GraphQLFieldConfigMap<SchemaSearchResult, unknown>,
});

function getSchemaDefinition(
  schema: GraphQLSchema,
  coordinate: string,
): unknown {
  const element = resolveSchemaCoordinate(schema, coordinate);
  switch (element?.kind) {
    case 'NamedType':
      return element.type;
    case 'Field':
      return element.field;
    case 'InputField':
      return element.inputField;
    case 'EnumValue':
      return element.enumValue;
    case 'FieldArgument':
      return element.fieldArgument;
    case 'Directive':
      return element.directive;
    case 'DirectiveArgument':
      return element.directiveArgument;
    case undefined:
      throw new Error(
        `Schema coordinate ${inspect(coordinate)} does not exist in the schema.`,
      );
  }
}

/**
 * Note that these are GraphQLField and not GraphQLFieldConfig,
 * so the format for args is different.
 */
export const SchemaMetaFieldDef: GraphQLField<unknown, unknown> =
  new GraphQLField<unknown, unknown>(undefined, '__schema', {
    type: new GraphQLNonNull(__Schema),
    description: 'Access the current type schema of this server.',
    resolve: (_source, _args, _context, { schema }) => schema,
  });

/** The `__type` meta field definition used by introspection. */
export const TypeMetaFieldDef: GraphQLField<unknown, unknown> =
  new GraphQLField<unknown, unknown>(undefined, '__type', {
    type: __Type,
    description: 'Request the type information of a single type.',
    args: { name: { type: new GraphQLNonNull(GraphQLString) } },
    resolve: (_source, { name }, _context, { schema }) => schema.getType(name),
  });

/** The `__typename` meta field definition used by execution and introspection. */
export const TypeNameMetaFieldDef: GraphQLField<unknown, unknown> =
  new GraphQLField<unknown, unknown>(undefined, '__typename', {
    type: new GraphQLNonNull(GraphQLString),
    description: 'The name of the current Object type at runtime.',
    resolve: (_source, _args, _context, { parentType }) => parentType.name,
  });

/**
 * The `__search` meta field definition used by semantic introspection. It is
 * part of a schema only when `experimentalSemanticIntrospection` is enabled.
 */
export const SearchMetaFieldDef: GraphQLField<unknown, unknown> =
  new GraphQLField<unknown, unknown>(undefined, '__search', {
    type: new GraphQLNonNull(
      new GraphQLList(new GraphQLNonNull(__SearchResult)),
    ),
    description:
      'Search the schema for definitions that match a description in natural language. The most relevant results come first.',
    args: {
      query: {
        description: 'Natural language query or search term.',
        type: new GraphQLNonNull(GraphQLString),
      },
      first: {
        description: 'Maximum number of results to return.',
        type: new GraphQLNonNull(GraphQLInt),
        default: { value: 10 },
      },
      after: {
        description: 'The cursor of the result after which to continue.',
        type: GraphQLString,
      },
      minScore: {
        description: 'Minimum score required for a result to be included.',
        type: GraphQLFloat,
      },
    },
    resolve(_source, args, _context, { schema }) {
      const search = schema.experimentalSemanticIntrospection;
      return typeof search === 'function'
        ? search(schema, args)
        : searchSchema(schema, args);
    },
  });

/**
 * The `__definitions` meta field definition used by semantic introspection. It
 * is part of a schema only when `experimentalSemanticIntrospection` is enabled.
 */
export const DefinitionsMetaFieldDef: GraphQLField<unknown, unknown> =
  new GraphQLField<unknown, unknown>(undefined, '__definitions', {
    type: new GraphQLNonNull(
      new GraphQLList(new GraphQLNonNull(__SchemaDefinition)),
    ),
    description:
      'Look up definitions by their schema coordinates. The definitions are in the order of the coordinates.',
    args: {
      coordinates: {
        description: 'The schema coordinates to look up.',
        type: new GraphQLNonNull(
          new GraphQLList(new GraphQLNonNull(GraphQLString)),
        ),
      },
    },
    resolve: (_source, { coordinates }, _context, { schema }) =>
      coordinates.map((coordinate: string) =>
        getSchemaDefinition(schema, coordinate),
      ),
  });

/** All introspection types defined by the GraphQL specification. */
export const introspectionTypes: ReadonlyArray<GraphQLNamedType> =
  Object.freeze([
    __Schema,
    __Directive,
    __DirectiveLocation,
    __Type,
    __Field,
    __InputValue,
    __EnumValue,
    __TypeKind,
  ]);

/** Introspection types added by the experimental semantic introspection. */
export const semanticIntrospectionTypes: ReadonlyArray<GraphQLNamedType> =
  Object.freeze([__SearchResult, __SchemaDefinition]);

/**
 * Returns true when the type is one of the built-in introspection types.
 * @param type - The GraphQL type to inspect.
 * @returns True when the type is one of the built-in introspection types.
 * @example
 * ```ts
 * import { GraphQLString, isIntrospectionType, __Type } from 'graphql/type';
 *
 * isIntrospectionType(__Type); // => true
 * isIntrospectionType(GraphQLString); // => false
 * ```
 */
export function isIntrospectionType(type: GraphQLNamedType): boolean {
  return (
    introspectionTypes.some(({ name }) => type.name === name) ||
    semanticIntrospectionTypes.some(({ name }) => type.name === name)
  );
}
