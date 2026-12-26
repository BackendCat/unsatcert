# Contributing

## Before a change

- Open an issue first for a change of a promise: a clause in `checker/src/`, a definition in `checker/specs/`,
  a theorem in `checker/proofs/`. A weaker clause, or a precondition, breaks callers' proofs. A stronger clause breaks none.
- The README's list of guarantees is the list of what is proved. Do not add a sentence that no clause or test backs.

## Setting up

[docs/verification.md](docs/verification.md#building-and-the-program) lists the tools: a Rattle compiler built at the pinned
commit, Bazel through Bazelisk, gcc, and for the other checks `tsx`, git and make. Link your Rattle checkout as
`.cache/rattle` and `.cache/upstream`, as that page says. The consuming workspace also needs the passhash
override from `MODULE.bazel`. The optional unproved build uses a link to that checkout at `.cache/passhash`.

## Checks

```sh
tests/run.sh
```

It runs the README's example, the AnTT check of the definitions and lemmas, the proved build with its tests, the planted
bugs, the model on the hand-written certificates, the compiled program, and the differential run on CaDiCaL's certificates.
A step whose tool is missing is skipped and named; a change is ready when no step fails and you say which were skipped.

## Rules

- A new function in `checker/` gets its `requires` and `ensures`. The crate is `#![total]`: no `partial`, no `unproved`,
  no axiom.
- A new theorem is checked by AnTT with no hole (`?`) and no `axiom`.
- A change to the code needs a case in `checker/src/tests.rt` or in `tests/certificates/small/`: a proof does not show
  that the specification is what a user wants.
- A new planted bug is a patch in `tests/mutants/patches` that the proved build must refuse.
- A new promise gets a row in `docs/guarantees.md`, with what holds it. A row leaves or gets weaker only with a line in the changelog.
- A release is a tag `v*`: `.github/workflows/release.yml` makes its archive and a draft. The version is in `MODULE.bazel`, in
  `cli/src/main.rt` (a test compares the two) and in the README.
- If you change an example, change the document that shows it: `tests/readme.sh` compares them.
- Comments say why, not what. Text in code and documents is plain ASCII, except for AnTT's own symbols and real output.
- One change in one commit, with a one-line message that says what it does.
