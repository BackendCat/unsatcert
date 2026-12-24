// Usage: tsx generate-cnf.mts pigeonhole HOLES | parity VARIABLES CHAINS SEED | random VARIABLES CLAUSES SEED
// Writes DIMACS to stdout. Pigeonhole HOLES has HOLES+1 pigeons and is unsatisfiable. Parity says of the sum of the same
// variables that it is even and that it is odd, CHAINS times in all and each time in another order, so it is unsatisfiable
// from two chains on. Random 3-SAT is seeded and may be either.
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

/** The clauses that make the sum of three variables, or two, odd or even. */
function sumIs(isOdd: boolean, variables: number[]): number[][] {
  const assignments = Array.from({ length: 1 << variables.length }, (_, bits) => variables.map((_, place) => ((bits >> place) & 1) === 1));
  return assignments
    .filter((values) => (values.filter(Boolean).length % 2 === 1) !== isOdd)
    .map((values) => values.map((value, place) => (value ? -variables[place] : variables[place])));
}

function parity(variables: number, chains: number, seed: number): number[][] {
  const next = seeded(seed);
  let largest = variables;
  return Array.from({ length: chains }, (_, chain) => {
    const order = Array.from({ length: variables }, (_, index) => ({ variable: index + 1, key: next() }))
      .sort((one, other) => one.key - other.key)
      .map(({ variable }) => variable);
    const last = order.pop()!;
    let sum = order.shift()!;
    const steps = order.flatMap((variable) => {
      const before = sum;
      sum = ++largest;
      return sumIs(false, [before, variable, sum]);
    });
    return [...steps, ...sumIs(chain % 2 === 1, [sum, last])];
  }).flat();
}

const families: Record<string, (...numbers: number[]) => number[][]> = { pigeonhole, parity, random: random3Sat };
const clauses = families[kind](...args.map(Number));
const variableCount = Math.max(...clauses.flat().map(Math.abs));
console.log(`p cnf ${variableCount} ${clauses.length}`);
for (const clause of clauses) console.log(`${clause.join(" ")} 0`);
