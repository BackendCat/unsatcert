# Checking a certificate in 1.x

Keep the formula bytes with the certificate. On x86-64 Linux use
@unsatcert//:unsatcert with the stated Rattle pin. Keep the calls,
types, cases and clauses in [the API](api.md), including Refusal,
NotDimacs, NotLrat, Failure and Rejection. Proofs can still import
Assignment, Formula, Entails and formula_holds from Rattle.unsatcert.specs,
holds_append from its Lemmas module, and Dimacs and UnsatisfiableText
from its Dimacs module. Generated goals and tactics may change.

* Give Blocks::new the complete formula. Push certificate bytes in
  order. Empty pushes do nothing. Only finish ends the stream. It
  consumes the checker, including a final number without a newline.
  Discard the checker after an input error. Closing a truncated stream
  can accept a different number.
* Expect the same result as verify on the joined bytes. Bad DIMACS
  comes first. Stop at the first refusal or refutation. An empty
  clause in the formula suffices. Later bytes after a complete
  refutation cannot undo it. Use read_lrat to parse the whole stream.
* Certificate(NotLrat { offset }) counts bytes from zero in the whole
  certificate, up to and including its length at EOF. Report the
  parser cursor. Heading blanks and comments before and after a valid
  text id are skipped. A failed number leaves its leading blanks and
  comments unread. A number rejected for its value has been consumed.
  For example, the unfinished text "3 0 1 2 " stops at 7. Keep the
  total length within usize. Proof(Rejected) counts steps from zero,
  one per deleted id. NoEmptyClause means replay ended without refuting.

Read old DIMACS and text or binary LRAT directly. There is no saved
checker state. For two files, status 0 and the complete s VERIFIED line
mean success. Status 1 means refusal. Status 2 means no verdict, including
bad DIMACS. With --digest the two SHA-256 comments cover both complete
inputs, formula first. Keep stderr separate. Never trust a partial write.

The soundness proof covers successful checks. Splits, offsets and
acceptance are tested. No promise of accepting every valid proof,
fixed memory, diagnostic wording or rejection of every bad suffix.
