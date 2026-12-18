import { describe, expect, it } from 'vitest';
import type { HandlerSpec } from './handlerSpec';
import { createRouteMatcher, matchHandler, matchHandlerWithParams, matchRoute, routeShape } from './routeMatch';
import { renderEngineDataSource } from './adapters/handlerEngineData';

const spec = (route: string, method: HandlerSpec['method'] = 'GET', name = `${method} ${route}`): HandlerSpec => ({
  name,
  route,
  method,
  verify: 'none',
  steps: [],
  respond: { kind: 'empty' },
});

describe('matchRoute', () => {
  it('regression: /todos/:id binds params.id, keeping the value as sent', () => {
    expect(matchRoute('/todos/:id', '/todos/AbC-7')).toEqual({ id: 'AbC-7' });
  });

  it('decodes an escaped segment and compares literals case-insensitively', () => {
    expect(matchRoute('/files/:name', '/FILES/read%20me.md')).toEqual({ name: 'read me.md' });
  });

  it('refuses a path with a different segment count or literal', () => {
    expect(matchRoute('/todos/:id', '/todos')).toBeNull();
    expect(matchRoute('/todos/:id', '/notes/1')).toBeNull();
  });

  it('knows which routes declare parameters', () => {
    // Through the matcher: a route without parameters binds nothing, one with them binds them.
    expect(matchRoute('/todos', '/todos')).toEqual({});
    expect(matchRoute('/todos/:id', '/todos/1')).toEqual({ id: '1' });
  });
});

describe('matchHandlerWithParams', () => {
  it('regression: an exact route wins over a param route, whatever the file order', () => {
    const specs = [spec('/todos/:id'), spec('/todos/new')];
    expect(matchHandlerWithParams(specs, '/todos/new', 'GET')).toEqual({ spec: specs[1], params: {} });
    expect(matchHandlerWithParams([...specs].reverse(), '/todos/new', 'GET')?.spec.route).toBe('/todos/new');
  });

  it('regression: a param route answers what no exact route claims, with its params bound', () => {
    const match = matchHandlerWithParams([spec('/todos/new'), spec('/todos/:id')], '/todos/42', 'GET');
    expect(match?.spec.route).toBe('/todos/:id');
    expect(match?.params).toEqual({ id: '42' });
  });

  it('lets a param route answer a method the exact route does not claim', () => {
    const match = matchHandlerWithParams([spec('/todos/new', 'POST'), spec('/todos/:id', 'GET')], '/todos/new', 'GET');
    expect(match?.spec.route).toBe('/todos/:id');
  });

  it('ranks the param route with more literal segments first', () => {
    const match = matchHandlerWithParams([spec('/:a/:b'), spec('/todos/:id')], '/todos/1', 'GET');
    expect(match?.spec.route).toBe('/todos/:id');
  });

  it('keeps the named-method-beats-ANY rule on a param route', () => {
    const match = matchHandlerWithParams([spec('/todos/:id', 'ANY', 'any'), spec('/todos/:id', 'DELETE', 'del')], '/todos/1', 'DELETE');
    expect(match?.spec.name).toBe('del');
  });

  it('matchHandler still answers with the spec alone', () => {
    expect(matchHandler([spec('/todos/:id')], '/todos/1', 'GET')?.route).toBe('/todos/:id');
    expect(matchHandler([spec('/todos/:id')], '/todos', 'GET')).toBeNull();
  });
});

describe('routeShape', () => {
  it('regression: routes that differ only in a param name have one shape (M5)', () => {
    expect(routeShape('/todos/:id')).toBe(routeShape('/todos/:todoid'));
    expect(routeShape('/todos/:id')).not.toBe(routeShape('/todos/new'));
    expect(routeShape('/Todos/:id')).toBe(routeShape('/todos/:x'));
  });
});

describe('the matcher the self-hosted engine embeds', () => {
  // The generated Worker carries `createRouteMatcher`'s own source, not a hand copy:
  // evaluating that source must give the same answers as the module.
  // Through the public renderer: the matcher is the part of the engine data source before its collections code.
  const engineData = renderEngineDataSource({ apiOrigin: 'https://api.example', projectId: 1 } as never);
  const matcherSource = engineData.slice(0, engineData.indexOf('const COLLECTIONS_URL'));
  const generated = new Function(`${matcherSource}\nreturn ROUTES;`)() as ReturnType<typeof createRouteMatcher>;

  it('regression: answers exactly as the platform matcher does', () => {
    const specs = [spec('/todos/new'), spec('/todos/:id'), spec('/:a/:b'), spec('/files/:name', 'POST')];
    for (const [path, method] of [['/todos/new', 'GET'], ['/todos/42', 'GET'], ['/x/y', 'GET'], ['/FILES/read%20me.md', 'POST'], ['/nope', 'GET']] as const) {
      expect(generated.matchWithParams(specs, path, method), `${method} ${path}`).toEqual(matchHandlerWithParams(specs, path, method));
    }
    expect(generated.routeShape('/todos/:id')).toBe(routeShape('/todos/:id'));
  });
});
