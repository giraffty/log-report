import { match, P } from "ts-pattern";
import type { LogLine, Outcome } from "./call-log.types";

const INVALID_QUERY_CODES = [
  "[GIRAFFTY.AST]",
  "[GIRAFFTY.SCHEMA]",
  "[GIRAFFTY.RT.ARGS]",
  "[GIRAFFTY.RT.ARB]",
  "[GIRAFFTY.RT.OPS]",
];

const ANSWER_OUTCOMES: readonly (readonly [string, Outcome])[] = [
  ['{"$type":"done"', "OK"],
  ['{"$type":"partial"', "PARTIAL"],
  ['{"$type":"rejected"', "INVALID_QUERY"],
  ['{"$type":"failed"', "FAILED"],
];

const olderQueryOutcome = (excerpt: string): Outcome =>
  excerpt.startsWith('{"errors":[]')
    ? "OK"
    : INVALID_QUERY_CODES.some((code) => excerpt.includes(code))
      ? "INVALID_QUERY"
      : "PARTIAL";

const queryOutcome = (excerpt: string): Outcome =>
  ANSWER_OUTCOMES.find(([start]) => excerpt.startsWith(start))?.[1] ??
  olderQueryOutcome(excerpt);

const searchOutcome = (excerpt: string): Outcome => {
  const results = excerpt.split("\n");
  const enumValues = results.filter((result) =>
    result.includes("(enum value)"),
  ).length;
  return excerpt.startsWith("No matches") || enumValues * 2 > results.length
    ? "WEAK_SEARCH"
    : "OK";
};

const SCRIPT_ERRORS = ["Syntax error", "Run-time error"];
const QUERY_ERROR = "Query error:";
const MUTATION_ERROR = "Mutation error:";
const CANCELLED = "The request was cancelled";

const scriptOutcome = (line: LogLine): Outcome =>
  match<LogLine, Outcome>(line)
    .with({ isError: false }, () => "OK")
    .with(
      { script: { kind: "SCRIPT", limit: { kind: "STOPPED" } } },
      () => "LIMIT",
    )
    .when(
      (l) => SCRIPT_ERRORS.some((start) => l.excerpt.startsWith(start)),
      () => "SCRIPT_ERROR",
    )
    .when(
      (l) => l.excerpt.startsWith(QUERY_ERROR),
      () => "QUERY_ERROR",
    )
    .when(
      (l) => l.excerpt.startsWith(MUTATION_ERROR),
      () => "FAILED",
    )
    .when(
      (l) => l.excerpt.startsWith(CANCELLED),
      () => "CANCELLED",
    )
    .otherwise(() => "UNAVAILABLE");

const lookOutcome = (excerpt: string): Outcome =>
  excerpt.startsWith('{"errors":')
    ? "QUERY_ERROR"
    : excerpt.startsWith("Invalid arguments")
      ? "INVALID_QUERY"
      : excerpt.startsWith(CANCELLED)
        ? "CANCELLED"
        : "UNAVAILABLE";

export const outcomeOf = (line: LogLine): Outcome =>
  match<LogLine, Outcome>(line)
    .with(
      { tool: P.union("query_script", "mutate_script", "run_script") },
      scriptOutcome,
    )
    .with({ isError: true, tool: "describe_type" }, () => "NOT_FOUND")
    .with({ isError: true, tool: "look_at_view" }, (l) =>
      lookOutcome(l.excerpt),
    )
    .with({ isError: true }, () => "UNAVAILABLE")
    .with({ tool: P.union("query", "mutate") }, (l) => queryOutcome(l.excerpt))
    .with({ tool: "search_schema" }, (l) => searchOutcome(l.excerpt))
    .otherwise(() => "OK");

export const isFailed = (outcome: Outcome): boolean =>
  match(outcome)
    .with(
      "INVALID_QUERY",
      "UNAVAILABLE",
      "NOT_FOUND",
      "SCRIPT_ERROR",
      "QUERY_ERROR",
      "LIMIT",
      "FAILED",
      () => true,
    )
    .with("OK", "PARTIAL", "WEAK_SEARCH", "CANCELLED", () => false)
    .exhaustive();
