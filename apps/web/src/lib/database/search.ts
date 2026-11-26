import { sql, type SQLWrapper } from "drizzle-orm";

type PatternToken =
  | { kind: "many" | "one" | "invalid" }
  | { kind: "literal"; choices: string[] };

function literal(character: string): PatternToken {
  const lower = character.toLowerCase();
  const choices = [character, lower, character.toUpperCase()];
  if (lower === "ß") choices.push("ẞ");
  return {
    kind: "literal",
    choices: [...new Set(choices.filter((choice) =>
      [...choice].length === 1 && choice.toLowerCase() === lower,
    ))],
  };
}

function patternTokens(pattern: string) {
  const tokens: PatternToken[] = [];
  let escaped = false;
  for (const character of pattern) {
    if (escaped) {
      tokens.push(literal(character));
      escaped = false;
    } else if (character === "\\") {
      escaped = true;
    } else if (character === "%") {
      if (tokens[tokens.length - 1]?.kind !== "many") tokens.push({ kind: "many" });
    } else if (character === "_") {
      tokens.push({ kind: "one" });
    } else {
      tokens.push(literal(character));
    }
  }
  if (escaped) tokens.push({ kind: "invalid" });
  return tokens;
}

function match(column: SQLWrapper, tokens: PatternToken[]) {
  // UNION bounds the state graph by input positions times pattern positions, rather than wildcard paths.
  // Invalid JSON supplies a conditional error because SQLite's RAISE is restricted to triggers.
  return sql<number | null>`(
    with recursive
    source(value) as (select ${column}),
    tokens as (
      select cast(key as integer) as position,
        json_extract(value, '$.kind') as kind,
        json_extract(value, '$.choices') as choices
      from json_each(${JSON.stringify(tokens)})
    ),
    matches(input_position, pattern_position) as (
      select 0, 0
      union
      select
        matches.input_position + case when tokens.kind = 'many' and moves.consume = 0 then 0 else 1 end,
        matches.pattern_position + case when tokens.kind = 'many' and moves.consume = 1 then 0 else 1 end
      from matches
      join tokens on tokens.position = matches.pattern_position
      cross join source
      cross join (select 0 as consume union all select 1) as moves
      where
        (tokens.kind = 'many' and (moves.consume = 0 or matches.input_position < length(source.value)))
        or (moves.consume = 0 and matches.input_position < length(source.value) and (
          tokens.kind = 'one'
          or exists (
            select 1 from json_each(tokens.choices) as choices
            where choices.value = substr(source.value, matches.input_position + 1, 1)
          )
        ))
    )
    select case
      when source.value is null then null
      when exists (
        select 1 from matches join tokens on tokens.position = matches.pattern_position
        where tokens.kind = 'invalid' and input_position < length(source.value)
      ) then json_extract('LIKE pattern must not end with an escape character', '$')
      else exists (
        select 1 from matches
        where input_position = length(source.value) and pattern_position = (select count(*) from tokens)
      )
    end from source
  )`;
}

export function caseInsensitiveLike(column: SQLWrapper, pattern: string) {
  return match(column, patternTokens(pattern));
}

export function caseInsensitiveContains(column: SQLWrapper, term: string) {
  return match(column, [{ kind: "many" }, ...[...term].map(literal), { kind: "many" }]);
}
