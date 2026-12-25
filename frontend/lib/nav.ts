/** In-app history rules, kept pure so they can be checked (nav.check.ts). */

/** Steps that finish: going on from them replaces them, so Back never returns to a spent review or a reading spinner. */
const SPENT: [RegExp, RegExp][] = [
  [/^\/add\/(reading|error|type)$/, /^\/add\//],
  [/^\/add\/[^/]+$/, /^\/add\/[^/]+\/saved$/],
  [/^\/buy\/review$/, /^\/buy\//],
  [/^\/buy\/[^/]+$/, /^\/buy\/review$/],
  [/^\/sell\/review\//, /^\/sell\//],
  [/^\/borrow$/, /^\/loans\//],
  [/^\/gmail\/finish$/, /./],
  [/^\/(onboarding\/rules|signin)$/, /./],
];
const route = (p: string) => p.split(/[?#]/)[0];
export const replaces = (from: string, to: string) => SPENT.some(([a, b]) => a.test(route(from)) && b.test(route(to)));
