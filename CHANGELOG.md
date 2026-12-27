# Changelog

## 0.4.1 - 2026-12-27

The stream tests now check earlier verdicts. The guide explains how to run the examples and read a refusal.

## 0.4.0 - 2026-12-26

The command now reads LRAT in blocks. It can check certificates much larger than memory when the formula, database, index and pending step with its comments fit.
The library adds `Blocks`. The binary DRAT example shows how to convert a trace and check the resulting LRAT against the original formula.
The proof now requires a complete refusal write for status 1, including both requested digests.

## 0.3.1 - 2026-12-26

The archive also holds the licences of bumpalo, crossbeam, fdlibm, flume and rustix, which were missing, and the README, its documents and two formulas with their LRAT certificates. Nothing in the program changed.

## 0.3.0 - 2026-12-26

- `unsatcert_cli --digest FORMULA.cnf CERTIFICATE.lrat` writes two SAT comments before the usual verdict.
  Each gives the SHA-256 of one complete input, formula first. A single write covers all three lines.
  A short write gives status 2. The two-file command skips hashing. Use `./--digest` for a formula named `--digest`.
- The command proof now ties both digests to the reads and the verified formula to the same bytes.
  Status 0 with files requires the complete answer. The library API is unchanged.
- The command uses SHA-256 from passhash 0.2.0. Who depends on the library neither names nor downloads it.
- The README release gate checks the producer's formula hash, solver status, certificate hash,
  checker status and full output. Tests exercise that script and six new planted bugs.

## 0.2.1 - 2026-12-25

- The archive of the program is made on GitHub, by a build with all proofs, and tested there. `gh attestation verify` shows that.
- New options `--version` and `--help`. They print to standard output and exit with 0.
- The program is proved to exit with 0, when it is given two files, only after the whole line `s VERIFIED` was written. What it
  writes besides a verdict is proved to be one printable line that begins with `unsatcert_cli`, on standard error too.
- If a formula has an empty clause, for which any certificate would do, the program says so on standard error, before the
  verdict, which is the same as ever. A script that joins both outputs will see it. For this, an accepted formula is read twice,
  which takes up to twice the time if the formula is most of the work.
- If a certificate is not LRAT, the message asks whether it is DRAT and names `--lrat`. This is `NotLrat` with `{}`, so a program
  that compares the text will see it. The status stays 1.
- `docs/guarantees.md` lists what is promised, what holds it, and what is not promised.
- The documents say what each exit status means, how little memory is too little, and that the program needs an x86-64-v3
  processor, which is more than AVX2.
- Tested now: DRAT proofs through `drat-trim`, comments between clauses, wrong arguments, and little memory.

Nothing changes for a caller of the library. In proofs about the program, `says_why` is `says_else`, and `main` promises more.

## 0.2.0 - 2026-12-25

- New `verify(formula, certificate)`: from the bytes of a DIMACS file and of an LRAT certificate to `Ok`, which is proved to mean
  that the file describes a formula that no assignment satisfies. What a DIMACS file says is defined in `checker/specs/Dimacs.antt`.
- `read_dimacs` and `read_lrat` moved from the program into the library, and `read_dimacs` is proved to read what the file says.
- The program is proved to write `s VERIFIED`, and to exit with 0, only if it read the whole of the file that its first argument
  names and no assignment satisfies the formula in it. `cli/specs/Lib.antt` says what that means.
- Binary LRAT, which CaDiCaL writes by default, is read and told from text by its first byte.
- RAT steps are accepted, and steps may name new variables: `Checker::add_rat`, `Resolvent`, `Step::Add { resolvents, .. }`. `replay`,
  `check` and `is_refuted` promise the same as before.
- New `Literal::from_dimacs`, and the name `Formula` for `Vec<Clause>`.
- `UnknownHint`, `HintNotUnit` and `Failure::Rejected` say which hint and which clause.
- A clause with a literal and its negation is accepted without hints.
- A formula with a carriage return that no line feed follows is refused, in comments too. Some programs end a line there.
- The line of a refusal is proved to be one line of printable ASCII, so that no reason can look like a verdict.
- The speed is measured again, beside three other checkers, in `docs/verification.md`.
- The command can be downloaded, as one static file for x86-64 Linux.

From 0.1 to 0.2:

- Label: `@unsatcert//:unsatcert`. `@unsatcert//checker:unsatcert` still works.
- Add `resolvents: vec![]` to each `Step::Add`.
- `match` on `Rejection`: `UnknownHint { hint }`, `HintNotUnit { hint }`, a new `ResolventNotRefuted { clause }`, and
  `TooManySkippedVariables` for `UnknownVariable`. `Failure::Rejected` has a field `id`. A step with a hint too few, which was
  `NoConflict`, is mostly `ResolventNotRefuted` in `replay`; from `Checker::add` it is still `NoConflict`.
- Contracts: a `Checker` is seen as `Replay { formula, implied }` and no longer as the formula, so `self.now` becomes `self.now.formula`.
  `add` promises entailment while `implied` is true, which it stays if you never call `add_rat`.
- The program prints `step N, clause ID: reason`, and `the certificate is not LRAT at byte N`.

## 0.1.1

- New `replay(formula, steps) -> Result<(), Failure>`: like `check`, and on failure it says which step (counting from 0) was
  not accepted and why, or that none derived the empty clause. `check` is unchanged and now calls it.
- `Rejection` and the new `Failure` print with `{}`, and each variant of `Rejection` has a doc comment.
- A rejected `Checker::add` no longer uses up its id: the same id can be tried again. Each call now records its values under a
  stamp of its own, not under the id. After 2^64 - 1 calls `add` rejects every step with `TooManySkippedIds`.
- New lemma `holds_append` in `Rattle.unsatcert.specs.Lemmas`, and the proof of `follows_from` in `example/` shrank to use it.
- New `docs/api.md` with every call, its clauses and the first mistakes. New example `example/refute`, the program of the README.
- The README follows the layout of the README standard. Added `CONTRIBUTING.md` and `SECURITY.md`.
- Planted bugs: 10 patches. Four were rewritten for the new `add` and `replay`, and one is new.

The speed numbers in `docs/verification.md` are those of 0.1.0 and are to be measured again.

## 0.1.0

First public version.
