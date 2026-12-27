import { describe, it } from 'node:test';

import { expect } from 'chai';

import { buildSchema } from '../buildASTSchema.ts';
import { getPathsToRoot, searchSchema } from '../searchSchema.ts';

const schema = buildSchema(`
  """Limits how often a field can be requested."""
  directive @throttle(perMinute: Int) on FIELD_DEFINITION

  type Query {
    """Retrieve a user by their email address"""
    userByEmail(email: String!): User
    users(status: AccountStatus): [User]
    node(id: ID!): Node
    search(text: String!): [SearchHit]
  }

  type Mutation {
    createPost(input: CreatePostInput!): Post
  }

  interface Node {
    id: ID!
  }

  union SearchHit = Post | Tag

  type User implements Node {
    id: ID!
    """The user's email address"""
    email: String!
    posts: [Post]
  }

  type Post implements Node {
    id: ID!
    title: String
    mergedAt: String
    author: User
  }

  type Tag {
    label: String
  }

  type Orphan {
    lonely: Boolean
  }

  input CreatePostInput {
    title: String!
    visibility: PostVisibility
  }

  enum PostVisibility {
    PUBLIC
    PRIVATE
  }

  enum AccountStatus {
    ACTIVE
    SUSPENDED
  }
`);

function search(query: string, first: number = 100): Array<string> {
  return searchSchema(schema, { query, first }).map(
    ({ coordinate }) => coordinate,
  );
}

describe('searchSchema', () => {
  it('finds fields by the words of a question', () => {
    expect(search('Find a user by their email address', 2)).to.deep.equal([
      'User.email',
      'Query.userByEmail',
    ]);
  });

  it('finds every kind of element', () => {
    expect(search('tag', 1)).to.deep.equal(['Tag.label']);
    expect(search('orphan')).to.include.members(['Orphan', 'Orphan.lonely']);
    expect(search('visibility')).to.include('CreatePostInput.visibility');
    expect(search('private posts')[0]).to.equal('PostVisibility.PRIVATE');
    expect(search('throttle', 1)).to.deep.equal(['@throttle']);
    expect(search('how often can I request a field?')).to.include('@throttle');
  });

  it('ranks a field by the type that owns it', () => {
    const results = search('the id of a post');
    expect(results.indexOf('Post.id')).to.be.lessThan(
      results.indexOf('User.id'),
    );
  });

  it('matches inflected words', () => {
    expect(search('merging', 1)).to.deep.equal(['Post.mergedAt']);
    expect(search('statuses')).to.include('AccountStatus.ACTIVE');
    const inflected = buildSchema(`
      type Query {
        categories: Int
        copied: Int
        boxes: Int
        process: Int
        stopped: Int
        bed: Int
        ring: Int
      }
    `);
    const find = (query: string) =>
      searchSchema(inflected, { query, first: 1 })[0]?.coordinate;
    expect(find('category')).to.equal('Query.categories');
    expect(find('copy')).to.equal('Query.copied');
    expect(find('box')).to.equal('Query.boxes');
    expect(find('processes')).to.equal('Query.process');
    expect(find('stop')).to.equal('Query.stopped');
    expect(find('bed')).to.equal('Query.bed');
    expect(find('ring')).to.equal('Query.ring');
  });

  it('finds nothing when no word matches', () => {
    expect(search('quantum entanglement')).to.deep.equal([]);
    expect(search('what is the')).to.deep.equal([]);
    expect(search('?!')).to.deep.equal([]);
    expect(search('')).to.deep.equal([]);
  });

  it('does not find introspection types or specified directives', () => {
    expect(search('__Schema directives deprecated skip')).to.deep.equal([]);
  });

  it('returns scores between 0 and 1 in descending order', () => {
    const scores = searchSchema(schema, {
      query: 'email of the user',
      first: 100,
    }).map(({ score }) => Number(score));

    expect(scores).to.have.length.greaterThan(3);
    expect(scores).to.deep.equal([...scores].sort((a, b) => b - a));
    expect(scores[0]).to.be.at.most(1);
    expect(scores.at(-1)).to.be.greaterThan(0);
  });

  it('leaves out results below the minimum score', () => {
    const query = 'email of the user';
    const all = searchSchema(schema, { query, first: 100 });
    const minScore = Number(all[2].score);
    const some = searchSchema(schema, { query, first: 100, minScore });

    expect(some).to.deep.equal(
      all.filter(({ score }) => Number(score) >= minScore),
    );
    expect(some).to.have.length.lessThan(all.length);
  });

  it('continues after a cursor', () => {
    const query = 'user post';
    const all = searchSchema(schema, { query, first: 100 });
    const pages = [];
    let after: string | undefined;
    while (true) {
      const page = searchSchema(schema, { query, first: 3, after });
      pages.push(...page);
      if (page.length < 3) {
        break;
      }
      after = page[2].cursor;
    }

    expect(pages).to.deep.equal(all);
  });

  it('rejects invalid pagination arguments', () => {
    expect(() => searchSchema(schema, { query: 'user', first: -1 })).to.throw(
      'Argument "first" must be a non-negative integer.',
    );
    for (const after of ['', '0', '-1', '1.5', 'User.email']) {
      expect(() =>
        searchSchema(schema, { query: 'user', first: 1, after }),
      ).to.throw(
        'Argument "after" must be the cursor of a previous search result.',
      );
    }
  });

  it('searches a schema whose types have no members', () => {
    const scalars = buildSchema('scalar Money', { assumeValid: true });
    expect(
      searchSchema(scalars, { query: 'money', first: 10 }).map(
        ({ coordinate }) => coordinate,
      ),
    ).to.deep.equal(['Money']);
  });
});

describe('getPathsToRoot', () => {
  it('returns a root field on its own', () => {
    expect(getPathsToRoot(schema, 'Query.users')).to.deep.equal([
      ['Query.users'],
    ]);
  });

  it('returns the shortest paths to a field', () => {
    expect(getPathsToRoot(schema, 'User.email')).to.deep.equal([
      ['Query.userByEmail', 'User.email'],
      ['Query.users', 'User.email'],
      ['Query.node', 'User.email'],
    ]);
  });

  it('limits the number of paths', () => {
    expect(getPathsToRoot(schema, 'User.email', 1)).to.deep.equal([
      ['Query.userByEmail', 'User.email'],
    ]);
    expect(getPathsToRoot(schema, 'User.email', 0)).to.deep.equal([]);
  });

  it('crosses interfaces and unions', () => {
    expect(getPathsToRoot(schema, 'Tag.label')).to.deep.equal([
      ['Query.search', 'Tag.label'],
    ]);
    expect(getPathsToRoot(schema, 'Post')).to.deep.include([
      'Query.node',
      'Post',
    ]);
  });

  it('reaches input elements through arguments', () => {
    expect(getPathsToRoot(schema, 'PostVisibility.PUBLIC')).to.deep.equal([
      [
        'Mutation.createPost',
        'Mutation.createPost(input:)',
        'CreatePostInput.visibility',
        'PostVisibility.PUBLIC',
      ],
    ]);
    expect(getPathsToRoot(schema, 'Query.node(id:)')).to.deep.equal([
      ['Query.node', 'Query.node(id:)'],
    ]);
  });

  it('returns no path to elements that no operation reaches', () => {
    expect(getPathsToRoot(schema, 'Orphan.lonely')).to.deep.equal([]);
    expect(getPathsToRoot(schema, '@throttle')).to.deep.equal([]);
  });
});
