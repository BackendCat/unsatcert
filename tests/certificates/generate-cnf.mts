// Usage: tsx generate-cnf.mts pigeonhole HOLES | random VARIABLES CLAUSES SEED   -- writes DIMACS to stdout.
// Pigeonhole HOLES has HOLES+1 pigeons and is unsatisfiable. Random 3-SAT is seeded and may be either.
import { seeded } from "./seeded.mts";

const [kind, ...args] = process.argv.slice(2);

function pigeonhole(holes: number): number[][] {
  const pigeons = holes + 1;
  const variable = (pigeon: number, hole: number) => pigeon * holes + hole + 1;
  const clauses: number[][] = [];
  for (let pigeon = 0; pigeon < pigeons; pigeon++) {
    clauses.push(Array.from({ length: holes }, (_, hole) => variable(pigeon, hole)));
  }
  for (let hole = 0; hole < holes; hole++) {
    for (let first = 0; first < pigeons; first++) {
      for (let second = first + 1; second < pigeons; second++) {
        clauses.push([-variable(first, hole), -variable(second, hole)]);
      }
    }
  }
  return clauses;
}

function random3Sat(variables: number, count: number, seed: number): number[][] {
  const next = seeded(seed);
  return Array.from({ length: count }, () => {
    const chosen = new Set<number>();
    while (chosen.size < 3) chosen.add(1 + Math.floor(next() * variables));
    return [...chosen].map((variable) => (next() < 0.5 ? -variable : variable));
  });
}

const [first, second, third] = args.map(Number);
const clauses = kind === "pigeonhole" ? pigeonhole(first) : random3Sat(first, second, third);
const variableCount = Math.max(...clauses.flat().map(Math.abs));
console.log(`p cnf ${variableCount} ${clauses.length}`);
for (const clause of clauses) console.log(`${clause.join(" ")} 0`);
