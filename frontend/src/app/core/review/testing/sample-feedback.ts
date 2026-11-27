/** A realistic, well-formed model answer used by unit and component tests. */
export const SAMPLE_FEEDBACK = `Criteria met: Length, Approach
Criteria almost met: Problem and goal, Results, Contribution, Focus
Criteria not met: Self-contained and precise

Overall: The abstract states its setting and method clearly, but the outcomes and their significance stay vague. The final claim goes beyond what a survey can show.

Length: Met
At 44 words, the abstract is well within the limit.

Problem and goal: Almost met
Expected: A strong abstract names the gap the study addresses.
Current: The opening sentence states a common belief but not what is unknown.
Next step: What exactly does prior work leave open about green spaces and wellbeing?

Approach: Met
"We surveyed 412 residents of Zürich" names the method and sample.

Results: Almost met
Expected: Key quantitative outcomes of the survey.
Current: "people living near parks reported better wellbeing" gives no effect size.
Next step: Which measure and which difference support this statement?

Contribution: Almost met
Expected: What is new and why it matters for HCI.
Current: The contribution is implied only through the policy recommendation.
Next step: State what this study adds beyond existing evidence.

Focus: Almost met
Expected: Background limited to one or two sentences.
Current: The background is short, but the study aim is only hinted at.
Next step: Move the study aim into the second sentence.

Self-contained and precise: Not met
Expected: Claims that match what a survey can show.
Current: "cities should build more parks" is a causal policy claim from correlational data.
Next step: Describe the finding as an association, then frame implications cautiously.`;

export const SAMPLE_REJECTION =
  'I can only give feedback on the abstract of an academic paper. The text you provided appears to be an email. Please paste your abstract to receive feedback.';
