# What unsatcert promises

The rows are about version 0.4.0. *Proof*: AnTT checked the contract that is named, for every input, in a build with
proofs. *Tests* are named `file: function` or by the name of the case, in `checker/src/tests.rt` and `tests/`. Those of
the program run on the one in the archive of the release. *Nothing*: we mean it, and no check of ours holds it.

**The proofs say when `VERIFIED` is right, and never that it comes.** Rejecting every certificate would still meet the soundness contracts. That good certificates are taken is tested.

## From a file to a status

| Step | Check |
|---|---|
| Paths to complete reads | For a verdict, `Inputs` requires a read through EOF on each path. Trust the OS and keep the files stable. |
| Formula bytes to ordered clauses | Proved by `read_dimacs`. Two readings agree by `describes_one`. |
| Certificate blocks to a positive answer | The command calls `read_certificate`. It uses `Blocks::new`, `push` and `finish`. Success implies `UnsatisfiableText` for the formula bytes. The proof allows a reader that skips certificate steps. Acceptance and agreement across block boundaries are tested. |
| Verdict to status with two files | Proved by `Delivered`. Status 0 needs a complete verified line. Status 1 needs a complete refusal. Both include any digest lines. `delivered` accepts a write exactly when the count matches the full length. `exit_status` keeps the exact judge code and gives 2 for an error. |
| Status 2 and the receiving process | Specific error paths are tested. The proof allows giving up. Trust the receiver to check the status and save the bytes. |

`Delivered` requires a matching full write in the log. It does not
require that write to be unique. A refusal reason need only be printable,
so even an empty reason meets the contract. A program that always exits
with 2 would meet the return clause of `main`.

## Promises

**Trust a `VERIFIED`**

| Promise | Held by | Where |
|---|---|---|
| If the program, given two files, prints `s VERIFIED` or exits with 0, no assignment satisfies the formula in the bytes read from the formula path | proof, with [assumptions](verification.md#what-the-command-assumes-of-the-system) about the system | `main` (`Judging`, `IsRefuted`) |
| With `--digest` the first SHA-256 in a verified answer is of those very bytes. The second is of all bytes read from the certificate path | proof | `IsRefuted` shares `Inputs` with `UnsatisfiableText` and `answer` |
| Both hashes also cover the complete reads on a refusal, including any unused suffix | proof | `IsRefusal`, `ReadFile`, `IsWholeFile` |
| If `verify` returns `Ok`, the formula bytes describe an unsatisfiable formula | proof | `verify` (`UnsatisfiableText`) |
| Nothing in a certificate can bring about a wrong `VERIFIED`: not a wrong step, a wrong format, new variables or deletions | proof | `read_certificate` for the command, `replay` for a supplied list of steps |
| For a verdict both files were read to EOF. A failed read cannot stand for EOF | proof | `IsWholeFile` |
| A formula is read as [`Dimacs.antt`](../checker/specs/Dimacs.antt) says, or refused. It is never read as another one, and a text describes one formula at most | proof | `read_dimacs`; `describes_one` |
| A file with fewer or more clauses than its header says, or with a last clause without its 0, is refused, so most cut files are | proof | `clause_count`, `clauses`; `refusals.test.mts: wrong clause count`, `open last clause` |
| A number that is too large is refused, and doesn't become another variable | proof, tests | `in_range`; `refusals.test.mts: count above a solver's limit` |
| CR LF, tabs, clauses over several lines, comment lines between clauses and a missing last line end change nothing in the formula | proof | `unix`, `words`, `content` |
| Input cannot inject lines. The optional comments use fixed labels. Messages outside the answer begin with `unsatcert_cli` on either stream | proof | `IsNext` (`says_not_verified`, `says_else`) |
| If the formula has an empty clause, so that any certificate would do, the program tries to say so on standard error | tests | `refusals.test.mts: says that any certificate would do for a formula with an empty clause` and `the empty clause note can be lost` |

**Get a good certificate taken**

| Promise | Held by | Where |
|---|---|---|
| What CaDiCaL 3.1.1 writes with `--lrat` is taken, text and binary, with new variables too | tests on 7 formulas; on our machine 6 more, the largest certificate 22 MB | `differential.mts: checkOriginal` |
| Text and binary of one certificate get the same answer | tests | `small.test.mts`; `reads_the_same_steps_from_text_and_from_binary` |
| What `drat-trim -L` makes of a DRAT proof is taken. Not if there are comments among the clauses, which drat-trim reads in another way | tests on the same formulas | `differential.mts: lratByDratTrim` |
| A refusal names the step, the clause and the hint, or the byte where the certificate is no LRAT | tests, to the byte | `small.test.mts`, `refusals.test.mts` |

**Use it in a script**

| Promise | Held by | Where |
|---|---|---|
| Given two files, status 0 requires a full write through the LF of `s VERIFIED`. With `--digest` the same write starts with the formula and certificate comments, in that order. A short or failed write gives 2 | proof for the 0, tests for the 2 | `main` (`IsSaid`); `refusals.test.mts: full disk`, `closed output`, `digest.test.mts` (short writes) |
| The [release gate](../README.md#release-gate) checks both identities, both statuses and the entire answer | tests | `gate.test.mts` with CaDiCaL 3.1.1, `tests/readme.sh` |
| 1 means the certificate was refused. Unreadable inputs, bad DIMACS and wrong arguments give 2 | tests | `small.test.mts`; `refusals.test.mts: asks whether a DRAT proof is one`, `names the file that it cannot read`, `tells the usage for the wrong arguments` |
| Too little memory gives no verdict and a status that is neither 0 nor 1: a signal, 133 or 139 in a shell, mostly without a message | tests, at 200, 300 and 400 MB | `refusals.test.mts: gives no verdict in ... KB of memory` |
| With 307200000 bytes of address space, a 128 MiB certificate ending in an unused tail is hashed in full for the two-unit test | test | `digest.test.mts: hashes a long unused certificate tail under the same memory limit` |
| `--version` prints the version, and `--help` that and the usage, on standard output with status 0. Beside another argument they are none, but names of files | tests; proof that 0 without a verdict comes only for these two | `refusals.test.mts: tells its version, which is that of the module`; `IsQuestion` |
| The program opens the two files to read, and changes, makes and sends nothing | proof | `IsNext` |
| It ends, if both files do | **nothing**: `main` is not proved to end, `verify` is | `#![total]` in `checker/src/lib.rt` |
| Paths may be non-UTF-8. A leading `--digest` is reserved. Use `./--digest` for a formula of that name | tests | `refusals.test.mts: reads a file whose name is not UTF-8`, `digest.test.mts: reads a formula named ./--digest` |

**Use the library**

| Promise | Held by | Where |
|---|---|---|
| `is_refuted()` is only true if the formula given to `new` has no solution, whatever was added and removed since | proof | `is_refuted` |
| `add` preserves `implied` and proves entailment on success when it holds. `add_rat` can lose that guarantee even on rejection | proof | `add` (`derived`) |
| A step that is not accepted changes nothing that a later one can see, and leaves its id free | proof for the formula, tests for the rest | `add`; `a_rejected_step_leaves_no_values_for_the_next`, `accepts_a_step_again_under_the_id_of_a_rejected_one` |
| No input makes a call panic or run for ever, nothing is printed or opened. Not if memory runs out | proof | `#![total]` |
| `check`, `replay` and `verify` agree on one formula and certificate | proof that `check` returns the success bit of the `replay` it calls, tests for `verify` | `check-returns` in `checker/proofs/Lib.antt`, `check`; `verifies_the_bytes_of_two_files` |

## Together

| Promise | Held by | Where |
|---|---|---|
| Comments and line ends don't shift the ids: the clauses count from 1 in the order of the file | proof for the order, tests for the ids | `read_dimacs`; `refusals.test.mts: counts the clauses past the comments between them` |
| A deleted clause counts in no later step, and a RAT step has to deal with each one that is left | proof that the result is right, tests | `Keeps`; `rejects_a_removed_clause_as_a_hint`, `a_rat_step_does_not_look_at_removed_clauses` |
| A satisfiable formula stays so for us, whatever new variables a certificate defines | proof | `Rat.antt` |
| A downstream writer saved the output | **nothing**. Check its status and storage separately | |

## What we rely on

- **AnTT, Rattle's compiler, and the definitions** in `Dimacs.antt` and `Unsatisfiable`. For the digests, also the [SHA-256 definition in passhash](https://github.com/BackendCat/passhash/blob/6b1ea952a0d8c188460449b521560f891eab5dfa/hashing/sha256/specs/Lib.antt).
- **That the download is what we say.** The attestation says which workflow made the archive, from which commit. You then trust GitHub, that workflow, and the
  compiler that it downloads by its hash. Whoever can write to the repository can also move a tag and have it signed again. The archive's `.sha256`
  only shows that it arrived whole. To trust less, build it yourself.
- **Ordinary files, open standard streams, an x86-64-v3 processor**, which is more than AVX2.
- **For release use, a trusted expected hash and stable storage.** A valid shorter DIMACS file can survive a cut. Compare with the producer's hash, even if the header agrees.

## What we do not promise

- **That a refused certificate means a satisfiable formula,** or a wrong solver. Often it is DRAT, FRAT or a file cut short.
- **That a valid certificate is accepted.** Checkers [differ](verification.md#running-the-checks).
- **That the formula is the one of your problem.** If its file has an empty clause, a lone `0`, it has no solution, and any certificate is good, also an empty one. Look at what wrote it.
- **That the rest of a certificate is right.** Replay can stop at the empty clause. The digest still includes the suffix.
- **Who produced the bytes or which file a path names later.** A concurrent edit could mix generations. Neither the solver's reads nor collision resistance are proved.
- **A bound on memory.** 400 bytes can ask for more than 7 GB. For files by others set one: `ulimit -v 4000000`. Below about 270,000 the program crashes before it starts.
- **A bound on time.** 1.3 MB that were made to be slow took 5 s, and twice as much took 25 s. Use `timeout`.
- **Compressed files, DRAT, FRAT, VeriPB, headers that are wrong.** Unpack first. Use CaDiCaL with `--lrat` or `drat-trim -L`. Check the source of a bad header.
- **That `read_lrat` reads right.** It is only proved to return. Pass what it gives to `replay`, and build no other checker on it.
- **Which words are on the standard error,** or that they stay. Ask for the status.

## Rebuilding a release

In a source checkout on Linux x86-64 with Bazelisk as bazel, Git, curl, zstd, GNU tar, gzip and a C toolchain, `tools/rebuild.sh vX.Y.Z` fetches the tag, checks the pinned Rattle compiler package, builds the program and compares the whole archive byte for byte with the download.

## Using another release

The [caller](first-use.md) pins v0.4.0. Within 0.x, public types, error cases
and proof imports may change between minor releases. Rebuild the caller
and its proofs before upgrading. Check any file compatibility promises
separately.
