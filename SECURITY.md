# Security

## What counts

unsatcert checks files that may come from anywhere: the formula and the certificate. A report is wanted for:

- a certificate that the checker accepts for a formula that has a satisfying assignment;
- a call of the library that panics or does not return, or a crash of the program on some input;
- a digest that is not of the bytes that the verdict beside it is about;
- a theorem in `checker/` or `cli/` that is stated so that it is empty, or proved from an axiom;
- a build rule that turns proofs off without saying so.

Not a vulnerability, since the README says it: a file that makes the program use much memory (memory grows with the largest
variable number, so a tiny file can take gigabytes), and a certificate that is rejected although the formula is
unsatisfiable. A problem in Rattle's compiler or in AnTT belongs to [Rattle](https://github.com/anthropics/rattle).

## How to report

Use "Report a vulnerability" on the Security tab of the repository, which is private. Please do not open a public issue
before there is a fix. Say the version, the input (or its size and shape, if it is large) and what you saw.

Only the latest version is maintained.
