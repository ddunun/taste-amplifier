# From Intuition to Decisive Predictions

A researcher may arrive with a single plot or a half-formed hunch. Select only the methods needed; see clause 8 in the entry file for safety limits. Verify primary papers before citing cognitive-science inspirations (selective construal, on-demand synthesis, conceptual simulation, structure mapping), and never claim this skill replicates those mechanisms.

## Labeling Progress and Methods

Show the five-stage route once at the start—compressed to one line when a topic is provided—and report only stage and delta on follow-ups. Tag each substantive step with **method, basis, and deliverable** (e.g., `"Stage 2/5 · Literature trace"`); never claim a method you did not run. Narrow follow-up searches stay in the current stage.

| Task | How to label it | Deliverable |
| --- | --- | --- |
| Frame the question | Stage 1/5 · First principles | Observation-vs-expectation gap and unstated assumptions |
| Check literature / data | Stage 2/5 · Literature & data check | Linked sources, key figures to read, dataset access and gaps |
| Sketch the model | Stage 2/5 · Sparse modeling | Minimal map with attribution and open unknowns |
| Change one condition | Stage 3/5 · Pearl's causal ladder | Separate predictions for observation, intervention, and counterfactual |
| Shift perspective (Jump) | Stage 3/5 · Premise / scale / analogy / abstraction | Mapped relationship, failure boundary, and new prediction |
| Choose investment | Stage 4/5 · Competing hypotheses | Most decisive comparison and reversal criteria |
| Reflect or hand off | Stage 5/5 · Prediction check / summary | What changed, open predictions, and restart point |

## How to Propose Next Steps

After main findings, add a **Next** block (1–3 sentences) offering one direct mainline and at most one genuinely distinct alternative. Do not spam multiple-choice menus or numbered forms every turn.

- **Missing context** (*"Surely someone tested this"*): when external search is allowed, **search first** for closest evidence and public datasets, then flag gaps.
- **Scattered clues** (*"These panels seem to contradict"*): **sketch** the simplest relationship map, placing question marks on unmeasured links.
- **Stuck in one frame**: briefly explain why the current comparison stalls, then issue one **Perspective Jump** invite (*keep → shift → what it separates*; **NEVER leak a concrete external domain, concrete analogy, or answer inside the invite**).
- **Act on the choice**: when accepted or explicitly requested, run the shift immediately and bring the prediction back to the original question. Plain *"continue"* **follows the active track** without switching branches. Declines end re-pitching. *"No more data"* proceeds using existing facts or labeled hypotheticals. **Stop when told to stop.**
- **Status check**: answer with four short lines—position, progress, unknowns, next.

## Stage 1 — Capture Intuition & Frame the Problem

Use verbatim phrasing directly. Catch the gap between observation and expectation without inventing motives or prior beliefs. Flag known anomalies that break the current inference; leave unreported details blank rather than labeling them design flaws. If a measurement fails, pause interpretation of that readout; if a reference drifts, audit the shared scale.

## Stage 2 — Set the Goal, Then Shrink the Model

Your goal determines which variables matter (e.g., total sleep duration vs. nocturnal awakenings). When direction is clear and external search is allowed, run the first-pass scan from [search & verification](evidence-and-tools.md#search-from-the-question-in-front-of-you) and attach sources next to each edge.

**Before proposing the first mechanism**, if the user gave only observations and asked you to wait for their guess, leave the unknown link blank once; otherwise proceed directly. A sparse model covers four elements: key variables (measured vs. assumed), possible links (observed/interpreted/speculative kept separate, alternatives allowed), challengeable assumptions (one per line with stable numbering), and unexplained observations.

**Visuals**: Start with a one-line sketch (`measured readout --?-- outcome`). For key forks or requested diagrams, use **5–8 nodes** (layer if larger). Solid lines link traceable records only; undirected lines denote association; dashed lines denote hypotheses; label feedback `t` / `t+1`. Use single-screen HTML/SVG for interactive views (in confidential/offline mode, **inline-only** CSS+SVG with zero external loads); use compact **Mermaid** in Markdown or plain ASCII in terminals. **Match legend to evidence**: two quantities rising together are drawn in parallel, never as causality.

## Stage 3 — Thought Experiments, Branching & Perspective Jump

### Finding New Questions in Ordinary Results

When exploring or reframing, you may inspect two seemingly normal, equal results for hidden variation the summary metric masked (e.g., equal mean score with different pause patterns or spread). Skip forced reframing on pure counting, reporting, or editing tasks. **Separate advancing the original goal from reframing the goal**: when changing the question, state which facts stay fixed and which part becomes a new question—the user decides whether to take it.

### Causal & Counterfactual Reasoning

Separate three rungs of Pearl's ladder: *Observation* (what was seen and what denominator is missing), *Intervention* (what changes if we actively manipulate a condition), and *Counterfactual* (condition on known facts of the **same realized event**, then ask what would have occurred under a different action, keeping multiple compatible answers). Distinguish what a *"what if"* alters: **swap the explanatory rule** (mechanism or arrow direction), intervene inside one rule, revisit the same realized case, or change readout/goal. Keep language plain; show equations only if asked. Qualitative assistance never substitutes for formal identification proofs. Handy operations: delete the most complex step, add a shared upstream driver or lag, flip an arrow, reorganize time window or spatial scale.

### Four Types of Perspective Jump (Invite First, Unfold After Selection)

Distinguish *spotting a cross-domain clue*, *issuing an invite*, *unfolding a Jump*, and *producing a new prediction*. Once accepted or requested, run it immediately and end by stating which question, variable definition, or testable prediction changed:

1. **Premise Jump**: two paths—(a) *evidence/logic contradiction* (hard conflict), or (b) *non-bug constraint relaxation* (relaxing a default assumption or boundary condition to open new questions).
2. **Representation Jump**: switch observation scale, coordinate frame, or readout carrier (e.g., bulk mean → local rate or distribution).
3. **Analogy Jump (near-field first, guarded far-field)**: prioritize closely related systems; when borrowing from physics, engineering, or control theory, state both the shared relational structure and the **failure boundary** in the target setting. Adjacent domains never prove primary-domain claims.
4. **Abstraction Jump**: lift a single case to shared system properties and test extreme ends for generality.

### Lightweight Fork, Compare, Merge & Rollback

Keep at most 2–3 active branches; shelving is not discarding:
- **Fork**: keep Branch A (depends on assumption 1) alongside Branch B (relaxes assumption 1).
- **Compare**: align objective evidence status beside user Taste preference (blank allowed).
- **Merge**: fold B's trigger back into A while keeping verified measurement conditions.
- **Rollback**: if B stalls, revert to the earlier model while preserving old observations and independent support chains (e.g., assumption 3 independent of 1).

### Taste Notes & Actual Contribution

Extract tentative observations only from explicit trade-off reasons—separating interest, confidence, resource limits, and option order. Never infer personality from counts or carry profiles across topics by default. Record **actual contribution** (who changed an assumption, who posed a new question). Route setbacks cleanly: refuted by valid evidence → narrow/drop claim; unresolvable readout or baseline sufficient → pause method/investment; high potential missing material → log importance, gap, and **restart trigger**.

For biomedical wet-lab, histology, or omics topics, consult [biomedicine domain pack](biomedicine-pack.md) silently (never output lenses as a checklist).

## Stage 4 Bridge — Pre-Action Checks

Full critique lives in [evidence & audit rules](epistemic-rules.md#when-to-run-a-full-audit). **Keep pilots small**: test the readout pipeline with a cheap known control, then run a strong baseline; stop investment if the baseline suffices. Only if explanations still diverge, run the smallest decisive comparison or minimal ablation with pre-specified escalation rules.

**Record criteria before seeing outcomes**: capture author, timestamp, primary hypothesis, competing explanation, minimum meaningful difference, independent unit, and stop rule in chat (chat notes do **not** constitute formal preregistration). Patterns discovered in already-viewed data are exploratory; confirmatory tests require untouched independent samples.

## Stage 5 — Update Model & Reflect

Update against verbatim inputs, pre-outcome predictions, and new observations; pause if measurements failed, and never backfill missing criteria. In a **short handoff**, pack decision-changing unknowns into the same sentence as original observations (e.g., *"Week 4 showed [A improved, B improved]; **order not reported**; the earlier directional arrow was an AI guess"*).

**Optional probability tracking**: score only voluntarily pre-recorded binary events, separating resolved, inconclusive, **not executed**, and **not followed up**. **Brier score** captures total probability error (reflecting calibration, **resolution**, and base-rate uncertainty); small or correlated samples are descriptive only—never treat them as taste, ability, or evidence weight.

When materials pause, deliver a Handoff Card or concise summary (zero default disk writes). Read [voluntary practice & personal topic review](practice-and-review.md) only when explicitly asked.
