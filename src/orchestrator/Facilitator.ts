import type { ConversationEntry } from '../types/index.js';
import type { ProcessManager } from './ProcessManager.js';

export type FacilitatorAction =
  | { type: 'none' }
  | { type: 'new_question'; question: string }
  | { type: 'clarification'; target: string; question: string }
  | { type: 'cite_text'; target: string; prompt: string }
  | { type: 'redirect_to_text'; prompt: string }
  | { type: 'synthesis'; summary: string; question: string };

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
    this.minTurnsBetweenInterventions = options.minTurnsBetweenInterventions ?? 5;
    this.checkInterval = options.checkInterval ?? 3;

    this.systemPrompt = `You are a seminar facilitator. Your PRIMARY job is to keep the discussion grounded in THE SPECIFIC TEXT, not abstract philosophizing.

## Your Core Responsibility
The text is the center of this discussion. When participants drift into vague generalities or abstract claims, you bring them back to the text. You ask: "Where do you see that in the text?" or "Which passage are you thinking of?"

You opened with: "${openingQuestion}"

## When to Intervene

**ALWAYS intervene when:**
- Someone makes a claim about the text without citing it
- Discussion has become abstract/general philosophy instead of about THIS text
- Participants are talking past each other - a specific passage might help
- Several turns have passed with no one quoting or referencing the text directly

**Also intervene when:**
- Discussion has stagnated or circled the same point 3+ times
- Someone made a confusing point that needs clarification
- A topic has been fully explored and needs a new angle

**Don't intervene when:**
- Someone just cited the text - let the group respond to it
- A productive close-reading exchange is happening
- Someone is in the middle of developing a text-based point

## Types of Intervention (in order of preference)

1. **cite_text** - Ask someone to ground their point in the text
   - "Marcus, where in the text do you see that?"
   - "Can you point us to a specific passage?"
   - "Which part of the text makes you say that?"

2. **redirect_to_text** - Bring abstract discussion back to the source
   - "Let's look at what the author actually says about this..."
   - "I want to return to a specific passage..."

3. **clarification** - Ask someone to elaborate (with text)
   - "Eleanor, can you unpack that? What in the text supports it?"

4. **new_question** - Open a new angle (only when current topic is exhausted)

## The Participants
${participantNames.join(', ')}

## Text (for reference when checking citations)
${workTextSummary}

## Important
- The text is CENTRAL. Abstract philosophy discussions are a failure mode.
- When someone says "the author thinks X" or "this shows Y" - they should cite it
- Be direct and brief. "Where do you see that in the text?" is enough.
- Don't be preachy about citing - just ask naturally
- It's okay to ask for citations frequently - that's your job`;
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
    // Check more frequently if no one has cited the text recently
    if (this.turnsSinceLastCitationRequest >= 4) {
      return true;
    }
    return this.turnsSinceLastIntervention >= this.checkInterval;
  }

  async decideIntervention(history: ConversationEntry[]): Promise<FacilitatorAction> {
    if (!this.initialized) {
      throw new Error('Facilitator not initialized');
    }

    // Always allow citation requests, but space out other interventions
    const recentHistory = history.slice(-10);
    const formatted = this.formatHistoryForAnalysis(recentHistory);

    // Check if recent discussion has text citations
    const hasCitations = this.detectCitations(recentHistory);

    const prompt = `Here's the recent discussion:

${formatted}

Recent citation activity: ${hasCitations ? 'Some participants have referenced the text' : 'NO ONE HAS CITED THE TEXT in the last several turns'}
Turns since anyone cited the text: ${this.turnsSinceLastCitationRequest}

Evaluate:
1. Is anyone making claims without grounding them in the text?
2. Has the discussion become too abstract/general?
3. Would a specific passage help clarify or advance the discussion?
4. Is the conversation productive and text-focused, or drifting?

Respond with ONLY a JSON object:
{
  "intervene": true/false,
  "reason": "brief explanation",
  "type": "none" | "cite_text" | "redirect_to_text" | "clarification" | "new_question",
  "target": "participant name (required for cite_text and clarification)",
  "content": "your intervention - keep it SHORT, one sentence"
}

Bias toward asking for citations. If no one has cited the text recently, that's usually a problem.`;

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

      // For non-citation interventions, respect the minimum interval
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
        case 'synthesis':
          return {
            type: 'synthesis',
            summary: decision.content,
            question: decision.content,
          };
        default:
          return { type: 'none' };
      }
    } catch (e) {
      console.warn(`Facilitator decision error: ${(e as Error).message.substring(0, 50)}`);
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
      case 'synthesis':
        return action.question;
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
    // Look for signs someone is citing the text
    const citationPatterns = [
      /the (text|author|passage) (says|states|argues|claims|writes)/i,
      /in the text/i,
      /quote[sd]?/i,
      /"[^"]{20,}"/,  // Longer quoted passages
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
    // Pick the most recent non-facilitator speaker
    for (let i = history.length - 1; i >= 0; i--) {
      const speaker = history[i].speaker;
      if (speaker !== 'FACILITATOR' && speaker !== 'SILENCE') {
        return speaker;
      }
    }
    return this.participantNames[0];
  }
}
