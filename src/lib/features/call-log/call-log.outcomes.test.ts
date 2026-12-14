import { describe, expect, it } from "vitest";
import { lineAt, scriptAt } from "./call-log.fixtures";
import { isFailed, outcomeOf } from "./call-log.outcomes";
import type { Outcome } from "./call-log.types";

describe("outcomeOf", () => {
  it.each<[string, Parameters<typeof lineAt>[1], Outcome]>([
    ["a query without errors", {}, "OK"],
    [
      "a query answered done",
      { excerpt: '{"$type":"done","data":{"title":"House"}}' },
      "OK",
    ],
    [
      "a query answered partial",
      {
        excerpt:
          '{"$type":"partial","errors":[{"code":"PARAMETER.READ","kind":"ParameterNotFound"}],"data":{"mark":null}}',
      },
      "PARTIAL",
    ],
    [
      "a query answered rejected",
      {
        excerpt:
          '{"$type":"rejected","errors":[{"code":"QUERY","kind":"UnknownField"}]}',
      },
      "INVALID_QUERY",
    ],
    [
      "a mutation answered done",
      {
        tool: "mutate",
        excerpt: '{"$type":"done","data":{"delete":{"elements":3}}}',
      },
      "OK",
    ],
    [
      "a mutation Revit undid",
      {
        tool: "mutate",
        excerpt:
          '{"$type":"failed","errors":[{"code":"REVIT","kind":"TransactionFailed"}]}',
      },
      "FAILED",
    ],
    [
      "a query the schema rejects",
      { excerpt: '{"errors":[{"message":"[GIRAFFTY.SCHEMA] no field x"}]' },
      "INVALID_QUERY",
    ],
    [
      "a mutation with wrong arguments",
      {
        tool: "mutate",
        excerpt: '{"errors":[{"message":"[GIRAFFTY.RT.ARGS] x"}]',
      },
      "INVALID_QUERY",
    ],
    [
      "a query with fields that failed",
      { excerpt: '{"errors":[{"message":"[GIRAFFTY.RT.EXEC] failed"}]' },
      "PARTIAL",
    ],
    [
      "a type that does not exist",
      { tool: "describe_type", isError: true },
      "NOT_FOUND",
    ],
    ["a tool that could not run", { isError: true }, "UNAVAILABLE"],
    [
      "a view Revit refused to export",
      {
        tool: "look_at_view",
        isError: true,
        excerpt:
          '{"errors":[{"code":"IMAGE.EXPORT","kind":"ViewIsATemplate","message":"View 703710 is a view template."}]}',
      },
      "QUERY_ERROR",
    ],
    [
      "a look at a view with pixels out of range",
      {
        tool: "look_at_view",
        isError: true,
        excerpt:
          "Invalid arguments for tool look_at_view: pixels must be between 32 and 2576, not 3000.",
      },
      "INVALID_QUERY",
    ],
    [
      "a look at a view that was cancelled",
      {
        tool: "look_at_view",
        isError: true,
        excerpt: "The request was cancelled",
      },
      "CANCELLED",
    ],
    [
      "a look at an element that is not a view",
      {
        tool: "look_at_view",
        isError: true,
        excerpt: "Element 1 is not a view or sheet.",
      },
      "UNAVAILABLE",
    ],
    [
      "a look at a view that came back as a picture",
      {
        tool: "look_at_view",
        excerpt: '[image]\nView 2705468 in "Project": 2000 × 1414 px.',
      },
      "OK",
    ],
    [
      "a search without matches",
      { tool: "search_schema", excerpt: 'No matches for "zzzz".' },
      "WEAK_SEARCH",
    ],
    [
      "a search of mostly enum values",
      {
        tool: "search_schema",
        excerpt: "A.x (enum value)\nA.y (enum value)\nWall (context)",
      },
      "WEAK_SEARCH",
    ],
    [
      "a search with types",
      { tool: "search_schema", excerpt: "Wall (context)\nA.x (enum value)" },
      "OK",
    ],
    ["any other tool", { tool: "ping", excerpt: "pong" }, "OK"],
  ])("%s", (_, overrides, outcome) => {
    expect(outcomeOf(lineAt(1, overrides))).toBe(outcome);
  });
});

describe("outcomeOf a script", () => {
  it.each<
    [
      string,
      Parameters<typeof scriptAt>[1],
      Parameters<typeof scriptAt>[2],
      Outcome,
    ]
  >([
    ["a script that returned", {}, {}, "OK"],
    [
      "a script that does not parse",
      {},
      { isError: true, excerpt: "Syntax error at line 1, column 5: x" },
      "SCRIPT_ERROR",
    ],
    [
      "a script that threw",
      {},
      {
        isError: true,
        excerpt: "Run-time error: the script returned nothing.",
      },
      "SCRIPT_ERROR",
    ],
    [
      "a script whose query threw",
      {},
      { isError: true, excerpt: "Query error: no field x" },
      "QUERY_ERROR",
    ],
    [
      "a script a limit stopped",
      { limit: { kind: "STOPPED", name: "time" } },
      { isError: true, excerpt: "Limit: the script ran for more than 30 s" },
      "LIMIT",
    ],
    [
      "a script the user cancelled",
      {},
      {
        isError: true,
        excerpt: "The request was cancelled and the script was stopped.",
      },
      "CANCELLED",
    ],
    [
      "a script the engine could not run",
      {},
      { isError: true, excerpt: "The script engine could not start: x" },
      "UNAVAILABLE",
    ],
    ["a query_script that returned", {}, { tool: "query_script" }, "OK"],
    ["a mutate_script that returned", {}, { tool: "mutate_script" }, "OK"],
    [
      "a mutate_script whose change Revit undid",
      {},
      {
        tool: "mutate_script",
        isError: true,
        excerpt: "Mutation error: Revit answered failed: []",
      },
      "FAILED",
    ],
    [
      "a query_script that does not parse",
      {},
      {
        tool: "query_script",
        isError: true,
        excerpt: "Syntax error at line 1, column 5: x",
      },
      "SCRIPT_ERROR",
    ],
  ])("%s", (_, script, overrides, outcome) => {
    expect(outcomeOf(scriptAt(1, script, overrides))).toBe(outcome);
  });
});

describe("isFailed", () => {
  it("counts invalid queries, unavailable tools, missing types, failed scripts and undone mutations as failed", () => {
    const outcomes: readonly Outcome[] = [
      "OK",
      "PARTIAL",
      "INVALID_QUERY",
      "UNAVAILABLE",
      "NOT_FOUND",
      "WEAK_SEARCH",
      "SCRIPT_ERROR",
      "QUERY_ERROR",
      "LIMIT",
      "FAILED",
      "CANCELLED",
    ];
    expect(outcomes.filter(isFailed)).toEqual([
      "INVALID_QUERY",
      "UNAVAILABLE",
      "NOT_FOUND",
      "SCRIPT_ERROR",
      "QUERY_ERROR",
      "LIMIT",
      "FAILED",
    ]);
  });
});
