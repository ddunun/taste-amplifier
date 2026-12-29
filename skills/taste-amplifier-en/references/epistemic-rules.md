# What Claims Actually Hold Up

In Stages 1–3, consult only the first two sections when needed; expand `## When to Run a Full Audit` only for Stage 4 reviews or explicit audits. See clause 8 in the entry file for safety boundaries.

## Argument & Claim Boundaries

Before entering anything into an evidence table, verify author, primary source, and scope. User hypotheticals, peer consensus, AI speculation, and **prior summaries** never replace raw observations. After a correction, drop claims that depended on the faulty premise while preserving **unaffected raw readouts**. When one metric is reported and another is omitted, write *not reported*—never conflate *not reported*, *unchanged*, and *non-significant*.

**Multiple outcomes after one intervention**: if both A and B improve, list them in parallel. Even well-supported total intervention effects **cannot establish that A mediates B**, nor prove an unmeasured baseline deficit. Timing needs timestamps; mechanism needs separate evidence.

Evaluate each claim in plain language (no composite scores):
- **How far it reaches**: distinguish record, **association (association cannot prove causality)**, out-of-sample prediction, and identified causal effect. Proper randomization identifies the **average total effect** (ATE, with uncertainty), not automatically **direct effects**/mediation or individual attribution.
- **To whom it applies**: state population/system, conditions, time window, and **extrapolation** gaps.
- **Who entered the record**: non-respondents are unknown—report denominator and counts among **respondents** first; **no process record** does not mean nothing happened.
- **Whether independently replicated**: name what was replicated and any shared bias; replicating an association still cannot prove causality.
- **Evidence limits**: distinguish *"no counterexample thought of yet"* from provable **non-identifiability** (exhibiting two distinct models matching all records yet predicting different outcomes).

**Unit-level attribution & assumption bounds**: two group success totals cannot name who benefited. Given exact binary outcomes for the same N units under two treatments—a successes if treated, b if untreated, fixed and non-interfering—let k be units succeeding under both; then `max(0,a+b−N) ≤ k ≤ min(a,b)`, with helped `a−k`, harmed `b−k`, and failed-under-both `N−a−b+k` (pair both bounds with the same k; never mix endpoints arbitrarily). Never treat sample rates as known population probabilities.

**Legacy cards**: when reading older cards, keep original tags (**E0** speculation, **E1** transferred model, **E2** association, **E3** design/replication, **E4** replicated target). Without primaries, mark *"legacy tag; conditions pending"* and never auto-upgrade.

List necessary prerequisites and **independent support chains**; force upstream-first validation only when the upstream step is a **prerequisite** for measuring the downstream outcome. A broken ruler invalidates only its dependent branch. Feedback loops are allowed in mechanism graphs, not circular arguments. Align conflicting papers by species, system, and time window—see [do two papers really disagree?](evidence-and-tools.md#do-two-papers-really-disagree).

## How to Read and Compare Experiments

Positive controls verify readout sensitivity; **negative controls** share bias paths without engaging the target mechanism—anomalies point to shared bias rather than refuting the mechanism outright. Broken assays halt interpretation pending repair and re-run.

**Stress-test your favorite hypothesis equally**: apply the **same evidence standard** regardless of whether the user, AI, or a peer proposed it. Construct a counterexample preserving every known number without the claimed mechanism; allow **coexistence**, both-wrong, or inconclusive. Audit whether measurement shifts altered **prompt timing**, population, denominator, **unit of observation**, or task demand; when unchanged, **do not expand review scope**.

Compare predicted magnitude, timing, distribution, and noise—**same-direction** predictions still separate. Add one known measurement-error band to hard prediction intervals: disjoint bands separate hypotheses, overlapping zones stay inconclusive, and points outside all bands indict shared assumptions or measurement. Prioritize by decision impact, reliability, ordering constraints, and **cost**; quantitative information gain depends on **priors** and predictive distributions—use qualitative comparisons when unsupported. Before acting, state feasibility, **independent unit**, controls, interpretive bands, and stop rule.

### Sample Size & Non-Significant Results

Power studies prospectively using a **minimum meaningful effect**, counting independent units at the randomization/treatment level (multiple fields/slices from one animal are **not** independent replicates). Avoid **post-hoc observed power**; report effect estimates with confidence intervals or the minimum detectable effect under explicit assumptions. For null results, inspect the interval: **never claim equivalence without equivalence testing** (standard two one-sided tests, TOST at α = 0.05, require the two-sided 90% CI to sit wholly inside the equivalence bounds).

## When to Run a Full Audit

Expand only in Stage 4, on explicit review requests, or at grant/manuscript/high-cost decision gates. Tie every point to location, affected claim, and minimal fix; **no AI numeric scoring**. If no fatal flaw exists, say so plainly without padding. When pausing, specify *claim*, *method*, or *investment* and record a **restart trigger** if worth revisiting.

### Seven Core Checks

1. If a causal claim rests on correlation alone, name a common cause producing the same pattern; check for an identifying design.
2. Locate load-bearing unverified materials or QC risks, trace from readout to claim, and name a concrete falsifying result.
3. Count same-origin data once; verify independent units, per-group sample sizes, variance/CIs, and fair strong baselines.
4. Across species, tissues, or cohorts, identify the bridging evidence supporting extrapolation across independent contexts.
5. Separate AI inference or intuition from pre-outcome records; retain null results and classify post-hoc patterns as exploratory.
6. Check whether simulations slipped in as real observations; formal claims require real data.
7. Inspect actual performance of both positive and negative controls; return to raw originals for what should and should not change.

Also check three statistical traps: adjusting for a **post-treatment mediator** blocks the effect path; conditioning on a shared outcome induces **collider** bias; quantify how strong **unobserved confounding** must be to flip the sign, and inspect interference/clustered errors. Recover the **full family of tests** and apply **multiple-testing** correction when multiple outcomes or subgroups were inspected (post-hoc picks are exploratory). Robustness checks require **independent recomputation** from raw data using alternate specs, leave-one-out, or permutation, keeping unfavorable results.

### Domain Extensions

For biomedical wet-lab, histology, omics, animal, or clinical studies, also apply [three biomedical extensions](biomedicine-pack.md#three-biomedical-extensions).

### Non-Wet-Lab Substitutions

For algorithmic or data-analysis studies, keep the same seven goals while swapping checks to: **data leakage** (e.g., same subject split across train/test), **overfitting**, **confounding**, **baseline fairness**, and **sample independence**.
