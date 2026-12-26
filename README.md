# unsatcert

How do you check a SAT solver's answer of `UNSAT`?
`unsatcert` replays its LRAT proof against your DIMACS file to check that the formula is unsatisfiable.

Use the Rattle library with `bazel_dep(name = "unsatcert")` and the
[overrides and caller](docs/first-use.md). Feed both pieces to `Blocks::push`, then ask `finish` for the answer.
In that project, `bazel build //:check && "$PWD/bazel-bin/check"` prints `require final hints`.
Check [what can change](docs/guarantees.md#using-another-release) before updating.

The command and library are written in [Rattle](https://github.com/anthropics/rattle), a Rust-like language with a proof checker.
In a proved build, `Ok` from `verify` means that no assignment satisfies the formula in those DIMACS bytes.

[![proved build](https://github.com/BackendCat/unsatcert/actions/workflows/proved.yml/badge.svg)](https://github.com/BackendCat/unsatcert/actions/workflows/proved.yml)
[![Rattle at commit 3237c14](https://img.shields.io/badge/Rattle-3237c14-5cc8b8)](https://github.com/anthropics/rattle/tree/3237c1496bb7566637d2bacf51c67d8c984d4e56)
[![platform: x86-64-v3 Linux](https://img.shields.io/badge/platform-x86--64--v3%20Linux-e9a93c)](#limits)
[![license: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

Rattle is a research preview. The command is [one download](#install) for x86-64-v3 Linux.

## Example

[Three talks, two rooms](example/rooms.cnf), all at the same hour. Cut the last step from [CaDiCaL 3.1.1's proof](example/rooms.lrat) and the empty clause is missing.

<!-- output of the next script -->
```text
$ unsatcert_cli rooms.cnf rooms.lrat
s VERIFIED
$ head -n 6 rooms.lrat > cut.lrat
$ unsatcert_cli rooms.cnf cut.lrat
s NOT VERIFIED: the certificate ends without the empty clause
```

The second call exits 1. It leaves the question open. A refused proof does not mean the talks fit.

## Which proof do I have?

- With [CaDiCaL 3.1.1](https://github.com/arminbiere/cadical), ask for `--lrat` (binary) or `--lrat --no-binary` (text). Both go straight to the checker.
- For an existing **binary DRAT** file use [drat-trim](https://github.com/marijnheule/drat-trim) first. In a private directory with a fresh output name, run the following. The `-i` forces binary input. Keep the original CNF unchanged.

```sh
./drat-trim formula.cnf trace.drat -i -L converted.lrat >conversion.log &&
  ./unsatcert_cli formula.cnf converted.lrat
```

Only the last command can give this checker's verdict. Conversion may take much more space than the trace. Stop on an error and discard any partial output. This checks unsatisfiability of the CNF. It cannot certify the converter or the history of the DRAT trace.

- **FRAT** needs an elaborator such as [frat-rs](https://github.com/digama0/frat). Check the resulting LRAT with the matching CNF.
- **VeriPB** proofs need a [pseudo-Boolean checker](https://veripb.org/) and the matching input. A filename alone cannot identify any of these formats.

## Install

The command is one static file for Linux on an x86-64-v3 processor. The last three lines are the example above:

<!-- script -->
```sh
curl -fLO "https://github.com/BackendCat/unsatcert/releases/download/v0.4.0/unsatcert-0.4.0-linux-x86_64.tar.gz{,.sha256}" &&
  sha256sum -c unsatcert-0.4.0-linux-x86_64.tar.gz.sha256 &&
  tar -xf unsatcert-0.4.0-linux-x86_64.tar.gz &&
  cd unsatcert-0.4.0-linux-x86_64/examples &&
  ../unsatcert_cli rooms.cnf rooms.lrat &&
  head -n 6 rooms.lrat > cut.lrat &&
  ../unsatcert_cli rooms.cnf cut.lrat
```
<!-- status 1 -->

The `.sha256` shows only that the archive arrived whole. [gh](https://cli.github.com) 2.68 or later, after `gh auth login`, tells whether [our workflow](.github/workflows/release.yml) on GitHub made it from this tag. That workflow builds with all proofs and tests the program. Where a wrong verdict costs something, ask this before you unpack:

```sh
gh attestation verify unsatcert-0.4.0-linux-x86_64.tar.gz --repo BackendCat/unsatcert \
  --signer-workflow BackendCat/unsatcert/.github/workflows/release.yml --source-ref refs/tags/v0.4.0
```

For a program in Rattle, see [the library](#library).

## Command line

| Exit status | Meaning |
|---|---|
| 0 | It printed `s VERIFIED` |
| 1 | It printed `s NOT VERIFIED: reason`. This says nothing about SAT |
| 2 | No verdict: it cannot read a file or write the verdict, or the formula is not DIMACS text |
| any other | No verdict. A signal or the supervisor may have ended the run |

Check status 0 for this invocation. `--version` and `--help` alone also exit 0.
`grep VERIFIED` matches refusals too. A formula with an empty clause needs no
proof step, and the note on standard error can be lost. Replay can stop at the
first refutation. Success proves UNSAT even if the certificate ends in garbage.

### Identify the inputs

`unsatcert_cli --digest formula.cnf certificate.lrat` puts two SAT comments on
standard output before either verdict. Each is `c ` followed by a `sha256sum`
record with 64 lowercase hex digits, two spaces, a fixed label and LF.
For `p cnf 1 2\n1 0\n-1 0\n` and `3 0 1 2 0\n` the answer is

```text
c ac42a371b5a124286c410ed5dfa2e3be7ee7d5b1feac6f08e7e1715f0c3669a8  formula
c 2e9bf73f333fd3624376d1eb676ce8d6240ba39924936c22bc1a522bfb01b8cc  certificate
s VERIFIED
```

Each hash covers every byte read, including comments, line endings and unused
certificate bytes. The program holds the formula in memory and hashes the certificate
as it reads each block. Without `--digest` it skips hashing the input bytes. For a formula named `--digest` use `./--digest`.

Both comments and the unchanged verdict go in one write. A short write can
leave any prefix, even `s VERIFIED` missing only its final LF after both
comments. The command returns 2 on a short or failed write. Input errors
give no comments. Check the whole output and the status separately.

### Release gate

Use a fresh private directory with just the completed `formula.cnf`, pinned
executables `cadical` and `unsatcert_cli`, and an independently trusted
`tools.sha256` made with `sha256sum cadical unsatcert_cli` in that order.
Keep inputs and tools immutable and all output and log files distinct.
Export `expected`: the 64 hex digits that `sha256sum formula.cnf` gave on the
machine that wrote the formula, right after that, kept with the property and the
revision. Do not compute it here: a cut or replaced file matches its own hash, and
the gate would pass. Run this as a shell script and require its own status 0. Behind
a pipe, as in `sh gate.sh | tee log`, a shell without `pipefail` sees the status of
`tee`, which is 0. The gate mostly stops without a message, and `sh -x` shows at which line. CaDiCaL returns 20 for UNSAT. Its default proof
format is DRAT, so request LRAT explicitly. Set memory and time limits for the job.

```sh
sha256sum cadical unsatcert_cli >tools.actual && cmp -s tools.sha256 tools.actual || exit 2
cnf=$(sha256sum formula.cnf) || exit 2
[ "${cnf%% *}" = "$expected" ] || exit 2
rc=0
timeout 60 ./cadical --lrat -q formula.cnf certificate.lrat >solver.log || rc=$?
[ "$rc" -eq 20 ] || exit 2
proof=$(sha256sum certificate.lrat) || exit 2
printf 'c %s  formula\nc %s  certificate\ns VERIFIED\n' "$expected" "${proof%% *}" >wanted || exit 2
timeout 60 ./unsatcert_cli --digest formula.cnf certificate.lrat >actual || exit 2
cmp -s wanted actual || exit 2
```

Keep the files immutable through publication, since a name can change after the check.
The proof may have an ignored tail or come from another run, even when the result is right.
Check the encoding against a known failing case, since inconsistent assumptions can prove every property.

## Library

Here `x` and `not x` are the clauses 1 and 2. The first certificate adds the empty clause as clause 3, from the hints 1 and 2. The second gives one hint only:

```rust
#![targets("x86_64-linux")]

use unsatcert::{Literal, Step, replay};

#[unconfined] // allows printing
fn main() {
    let x = Literal { variable: 1, negated: false };
    let not_x = Literal { variable: 1, negated: true };
    let formula = vec![vec![x], vec![not_x]];

    let derives_empty_clause = vec![Step::Add { id: 3, clause: vec![], hints: vec![1, 2], resolvents: vec![] }];
    println!("{:?}", replay(formula.clone(), derives_empty_clause));

    let one_hint_short = vec![Step::Add { id: 3, clause: vec![], hints: vec![1], resolvents: vec![] }];
    if let Err(failure) = replay(formula, one_hint_short) {
        println!("{failure}");
    }
}
```

It prints:

```text
Ok(())
step 0, clause 3: the hints end without a conflict
```

[Build this example](docs/api.md#build-the-library-example) with Rattle and Bazel on x86-64-v3 Linux.
The first build checks the standard library and can use up to 14 GiB.

| Call | Effect |
|---|---|
| `verify(formula: &[u8], certificate: &[u8]) -> Result<(), Refusal>` | Checks the bytes of a DIMACS file against those of an LRAT certificate, text or binary. It never holds the whole certificate as steps |
| `Blocks::new(formula)`, `push(bytes)`, `finish()` | Supply the certificate one piece at a time in order. Call `finish` once for the verdict |
| `read_dimacs(bytes) -> Result<Formula, NotDimacs>`, `read_lrat(bytes) -> Result<Vec<Step>, NotLrat>` | The two readers alone |
| `replay(formula: Formula, steps: Vec<Step>) -> Result<(), Failure>` | Replays a certificate against a formula that you built. `Err` says which step failed and why, or that none derived the empty clause |
| `check(formula, steps) -> bool` | `replay` without the reason |
| `Checker::new(formula)`, `add(id, clause, &hints)`, `add_rat(id, clause, &hints, &resolvents)`, `remove(id)`, `is_refuted()` | A replay that you drive step by step. A step that is not accepted leaves its id free |

Data: `Literal { variable: u32, negated: bool }`, or `Literal::from_dimacs(-3)`; `Clause = Vec<Literal>`; `Formula = Vec<Clause>`; `Step::Add { id, clause, hints, resolvents }`, where `resolvents` is empty but for RAT steps; `Step::Remove(id)`. Ids are `usize`. The formula's clauses get the ids 1, 2 and so on, so a hint 0 names no clause. Every reason prints with `{}`.

## Prove your own function

[`follows_from`](example/src/lib.rt) proves that a conclusion follows from the premises if the check succeeds.
Use `Rattle.unsatcert.specs` in your crate. Its own `specs` names a different module.
[The proof and the clause](docs/api.md#prove-your-own-function) show how to use `holds_append`.
No clause promises that a certificate will be accepted.

## Guarantees

In a build with proofs, the compiler has checked these for every input:

- If `verify` returns `Ok`, the formula's bytes are a DIMACS file, and no assignment satisfies the formula that they describe.
- If `read_dimacs` returns a formula, it is the one that the bytes describe.
- If `replay` returns `Ok`, or `check` returns `true`, every assignment makes some clause of the formula false.
- If `is_refuted` returns `true`, the same holds for the formula given to `Checker::new`, whatever was added and removed since.
- If `add` returns `Ok`, and no RAT step was accepted before, the clause follows from the formula. A clause from a RAT step need not follow from it.
- Every call returns, and none panics.

Two short files say what these words mean: `Unsatisfiable` in [`checker/specs/Lib.antt`](checker/specs/Lib.antt), and what a DIMACS file says in [`checker/specs/Dimacs.antt`](checker/specs/Dimacs.antt).

The command's proof ties `s VERIFIED` to a complete read of an unsatisfiable DIMACS formula.
With `--digest` the first SHA-256 is of those same bytes and the second is of the complete certificate read.
Given two files, exit 0 requires the whole answer to have been written.
See [the contract](cli/specs/Lib.antt) and [its system assumptions](docs/verification.md#what-the-command-assumes-of-the-system).
Termination of the command and refusal reasons are tested.

**[All promises](docs/guarantees.md)**, what holds each, and what we do not promise.

## Speed

For the [cost of `--digest`](docs/verification.md#cost-of-digest), see the separate comparison with 0.2.1.

Milliseconds, the median of 21 runs in which the programs took turns, on a laptop with a Core Ultra 9 285H:

| Certificate from CaDiCaL | unsatcert | [lrat-trim](https://github.com/arminbiere/lrat-trim) | [lrat-check](https://github.com/marijnheule/drat-trim) | [cake_lpr](https://github.com/tanyongkiam/cake_lpr) |
|---|---|---|---|---|
| pigeonhole, 5.7 MB of text | 49 | 51 | 105 | 697 |
| random, 13.9 MB of text | 109 | 110 | 183 | 1560 |
| random, 22.0 MB of text | 149 | 151 | 255 | 1771 |
| the last one in binary, 10.2 MB | 117 | 128 | not read | 2264 |

`lrat-trim` can also shorten certificates. `cake_lpr` is the other one here that is proved. [All ten files](docs/verification.md#speed).

## Limits

- A refusal means only that this certificate was not accepted, not that the formula is satisfiable.
- For an empty clause any readable certificate will do. Check the parsed formula if that matters. Even `-0` can end a clause.
- A formula is one `p cnf` line that matches the clauses, then clauses that each end in 0. Words are separated by spaces and tabs, lines end with LF or CRLF, and a comment takes a whole line. Unpack and convert SATLIB inputs before recording their expected hashes. Regenerate a suspect file from its source. A refusal of a formula names no line.
- A 1 GB text certificate that repeatedly added and removed a unit clause took 2.0 seconds and 608 MiB on one Linux builder. With `--digest` it took 3.9 seconds and the same memory.
- The command holds the formula and reads the certificate in 64 KiB blocks. One unfinished step with its comments can still take the whole file. Memory also grows with the largest variable number, at 16 bytes each, and with the largest id, at 24. A tiny file that names variable 100000000 takes 1.5 GB, and each step of a certificate can skip 2^24 variables (256 MB) or ids (384 MB). Running out of memory or stack aborts without a verdict. Under `ulimit -v`, the command needs 270000 to start.
- Time can grow with the square of the size of a file that was made to be slow. For files that you do not trust, limit their size, the memory and the time.
- DRAT is not read; `drat-trim` turns it into LRAT. Binary certificates from CaDiCaL before 1.9.0 cannot be read.
- The Rattle compiler is not itself verified; its [threat model](https://github.com/anthropics/rattle/blob/3237c1496bb7566637d2bacf51c67d8c984d4e56/rattle/docs/THREAT_MODEL.md) lists what you trust.

## Documentation

- [`docs/api.md`](docs/api.md): every call with its clauses, first mistakes
- [`docs/verification.md`](docs/verification.md): every theorem, trusted base, checks
- [CHANGELOG](CHANGELOG.md), [CONTRIBUTING](CONTRIBUTING.md), [SECURITY](SECURITY.md), [`example/`](example)

Did it find something, or miss something? [Tell us](https://github.com/BackendCat/unsatcert/issues)

## License

[MIT](LICENSE). The command uses [passhash](https://github.com/BackendCat/passhash) and includes its [SHA-256 port notice](tools/sha2-MIT).

AI agents (Claude and Codex) wrote the code, the proofs and the texts. [docs/guarantees.md](docs/guarantees.md) says what is proved, what is tested and what is trusted.
