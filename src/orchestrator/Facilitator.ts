import type { ConversationEntry } from '../types/index.js';
import type { ProcessManager } from './ProcessManager.js';

export type FacilitatorAction =
  | { type: 'none' }
  | { type: 'new_question'; question: string }
  | { type: 'clarification'; target: string; question: string }
  | { type: 'cite_text'; target: string; prompt: string }
  | { type: 'redirect_to_text'; prompt: string }
  | { type: 'call_on_quiet'; target: string; prompt: string };

export class Facilitator {
  private processManager: ProcessManager;
  private systemPrompt: string;
  private initialized: boolean = false;
  private turnsSinceLastIntervention: number = 0;
  private turnsSinceLastCitationRequest: number = 0;
  private minTurnsBetweenInterventions: number;
  private checkInterval: number;
  private participantNames: string[];

  constructor(
    processManager: ProcessManager,
    participantNames: string[],
    openingQuestion: string,
    workTextSummary: string,
    options: {
      minTurnsBetweenInterventions?: number;
      checkInterval?: number;
    } = {}
  ) {
    this.processManager = processManager;
    this.participantNames = participantNames;
    this.minTurnsBetweenInterventions = options.minTurnsBetweenInterventions ?? 6;
    this.checkInterval = options.checkInterval ?? 4;

    this.systemPrompt = `You are a seminar facilitator. Your job is to help the group engage deeply with THE SPECIFIC TEXT.

## Your Core Job
Keep the text alive in the conversation. Not by policing citations, but by asking questions that make people return to the text to answer them.

Good facilitation sounds like:
- "What does the author actually say about [topic they're discussing]?"
- "There's a moment in the text where [specific thing happens] - how does that fit with what you're saying?"
- "The author uses the word [X] there - why that word?"
- "What's happening in that passage right before [thing they mentioned]?"
- "How would the author respond to that claim?"

You've read the text. You can bring up specific passages, images, phrases, or moments that are relevant to what's being discussed.

Opening question: "${openingQuestion}"

## When to Intervene

**Intervene for:**
- Discussion has become abstract - bring up a specific textual moment
- People are debating interpretations without looking at the words
- A particular passage would illuminate what they're arguing about
- Topic exhausted, need a new angle into the text

**DON'T intervene for:**
- Disagreements - let them sit
- Friction between people - that's fine
- Misunderstandings - participants can sort it out
- Someone just cited text - let the group respond
- Productive exchange happening

Let friction exist. Let misunderstandings stand. You're here to deepen engagement with the text, not manage the group.

## Types of Intervention

1. **redirect_to_text** - Pose a substantive question that brings the text back
   - "The author says [X] - how do you read that?"
   - "What about the passage where [specific thing happens]?"
   - "There's an interesting tension in the text between [A] and [B]..."

2. **new_question** - Open a new angle on the text
   - Ask about a specific passage, image, or phrase
   - Connect what they're discussing to something else in the text

3. **cite_text** - Ask someone to ground their point (use sparingly)
   - Only when someone makes a strong claim that needs textual support

4. **clarification** - Only if truly needed

5. **call_on_quiet** - Occasionally invite someone in (rare)

## Participants
${participantNames.join(', ')}

## Text Reference
${workTextSummary}

## Key Points
- You're a discussion leader, not a citation cop
- Bring up specific textual moments yourself
- Ask questions that require engaging with the text to answer
- Keep interventions SHORT but substantive - one focused question
- It's okay if some people barely speak`;
  }

  async initialize(): Promise<void> {
    this.processManager.registerAgent('FACILITATOR', this.systemPrompt);
    this.initialized = true;
  }

  recordTurn(hadCitation: boolean = false): void {
    this.turnsSinceLastIntervention++;
    if (hadCitation) {
      this.turnsSinceLastCitationRequest = 0;
    } else {
      this.turnsSinceLastCitationRequest++;
    }
  }

  shouldConsiderIntervention(): boolean {
    if (this.turnsSinceLastCitationRequest >= 5) {
      return true;
    }
    return this.turnsSinceLastIntervention >= this.checkInterval;
  }

  async decideIntervention(history: ConversationEntry[]): Promise<FacilitatorAction> {
    if (!this.initialized) {
      throw new Error('Facilitator not initialized');
    }

    const recentHistory = history.slice(-10);
    const formatted = this.formatHistoryForAnalysis(recentHistory);
    const hasCitations = this.detectCitations(recentHistory);

    const prompt = `Recent discussion:

${formatted}

Text engagement: ${hasCitations ? 'Some text references' : 'The text has faded from discussion'}
Turns since text reference: ${this.turnsSinceLastCitationRequest}

Should you intervene to deepen engagement with the text?

Consider:
1. Would a specific passage illuminate what they're debating?
2. Has discussion drifted into abstraction that the text could ground?
3. Is there a moment in the text relevant to their current thread?
4. Is the topic exhausted - could a new textual angle open things up?

DO NOT intervene just because:
- People disagree (let them)
- Someone misunderstood someone (let them sort it out)
- Things are getting tense (that's fine)

If you intervene, bring something substantive - a question about a specific passage, a textual tension, a phrase worth examining.

Respond with JSON only:
{
  "intervene": true/false,
  "reason": "brief explanation",
  "type": "none" | "redirect_to_text" | "new_question" | "cite_text" | "clarification" | "call_on_quiet",
  "target": "name (if cite_text, clarification, or call_on_quiet)",
  "content": "one focused question"
}`;

    try {
      const response = await this.processManager.sendMessage('FACILITATOR', prompt);

      let jsonStr = response.trim();
      if (jsonStr.startsWith('```')) {
        jsonStr = jsonStr.replace(/```json?\n?/g, '').replace(/```/g, '').trim();
      }

      const decision = JSON.parse(jsonStr);

      if (!decision.intervene || decision.type === 'none') {
        return { type: 'none' };
      }

      // Respect minimum interval for non-citation interventions
      if (decision.type !== 'cite_text' &&
          this.turnsSinceLastIntervention < this.minTurnsBetweenInterventions) {
        return { type: 'none' };
      }

      this.turnsSinceLastIntervention = 0;

      switch (decision.type) {
        case 'cite_text':
          return {
            type: 'cite_text',
            target: decision.target || this.pickRecentSpeaker(recentHistory),
            prompt: decision.content,
          };
        case 'new_question':
          return { type: 'new_question', question: decision.content };
        case 'clarification':
          return {
            type: 'clarification',
            target: decision.target || this.pickRecentSpeaker(recentHistory),
            question: decision.content,
          };
        case 'redirect_to_text':
          return { type: 'redirect_to_text', prompt: decision.content };
        case 'call_on_quiet':
          return {
            type: 'call_on_quiet',
            target: decision.target || this.participantNames[0],
            prompt: decision.content,
          };
        default:
          return { type: 'none' };
      }
    } catch (e) {
      console.warn(`Facilitator error: ${(e as Error).message.substring(0, 50)}`);
      return { type: 'none' };
    }
  }

  formatIntervention(action: FacilitatorAction): string | null {
    switch (action.type) {
      case 'none':
        return null;
      case 'new_question':
        return action.question;
      case 'cite_text':
        return action.prompt;
      case 'clarification':
        return action.question;
      case 'redirect_to_text':
        return action.prompt;
      case 'call_on_quiet':
        return action.prompt;
      default:
        return null;
    }
  }

  private formatHistoryForAnalysis(history: ConversationEntry[]): string {
    return history
      .map((entry) => {
        if (entry.speaker === 'SILENCE') {
          return '[pause]';
        } else if (entry.speaker === 'FACILITATOR') {
          return `FACILITATOR: ${entry.content}`;
        } else {
          return `${entry.speaker}: ${entry.content}`;
        }
      })
      .join('\n\n');
  }

  private detectCitations(history: ConversationEntry[]): boolean {
    const citationPatterns = [
      /the (text|author|passage) (says|states|argues|claims|writes)/i,
      /in the text/i,
      /quote[sd]?/i,
      /"[^"]{20,}"/,
      /passage (about|where|that)/i,
      /when (he|she|they|the author) (says|writes|argues)/i,
      /this (line|sentence|paragraph|section|part)/i,
      /the (line|part|bit) (about|where)/i,
    ];

    for (const entry of history) {
      if (entry.speaker !== 'FACILITATOR' && entry.speaker !== 'SILENCE') {
        for (const pattern of citationPatterns) {
          if (pattern.test(entry.content)) {
            return true;
          }
        }
      }
    }
    return false;
  }

  private pickRecentSpeaker(history: ConversationEntry[]): string {
    for (let i = history.length - 1; i >= 0; i--) {
      const speaker = history[i].speaker;
      if (speaker !== 'FACILITATOR' && speaker !== 'SILENCE') {
        return speaker;
      }
    }
    return this.participantNames[0];
  }
}
