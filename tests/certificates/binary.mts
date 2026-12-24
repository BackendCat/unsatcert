// The binary form of an LRAT text, as CaDiCaL writes it by default. The model reads text only, so that each certificate can be
// given to the program in both forms.
import { linesOf, parseStep } from "../model/model.mts";

/** Seven bits in each byte, the lowest first, and the top bit in all but the last. The lowest bit of the whole is the sign. */
function encoded(value: number): number[] {
  let rest = 2 * Math.abs(value) + (value < 0 ? 1 : 0);
  const bytes: number[] = [];
  while (rest > 127) {
    bytes.push((rest % 128) + 128);
    rest = Math.floor(rest / 128);
  }
  return [...bytes, rest];
}

/** Undefined if a line is no LRAT, for then there is nothing to encode. */
export function toBinary(text: string): Uint8Array | undefined {
  const chunks: Uint8Array[] = [];
  const write = (letter: string, numbers: number[]) =>
    chunks.push(Uint8Array.from([letter.charCodeAt(0), ...numbers.flatMap(encoded)]));
  for (const line of linesOf(text)) {
    const step = parseStep(line);
    if (step === undefined) return undefined;
    if (step === "nothing") continue;
    if (step.kind === "delete") {
      write("d", [...step.ids, 0]);
      continue;
    }
    const literals = step.clause.map(({ variable, negated }) => (negated ? -variable : variable));
    const resolvents = [...step.resolvents].flatMap(([clause, hints]) => [-clause, ...hints]);
    write("a", [step.id, ...literals, 0, ...step.hints, ...resolvents, 0]);
  }
  return Buffer.concat(chunks);
}
