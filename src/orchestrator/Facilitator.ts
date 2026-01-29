import type { ConversationEntry } from '../types/index.js';
import type { ProcessManager } from './ProcessManager.js';

export type FacilitatorAction =
  | { type: 'none' }
  | { type: 'new_question'; question: string }
  | { type: 'clarification'; target: string; question: string }
  | { type: 'redirect_to_text'; prompt: string }
  | { type: 'synthesis'; summary: string; question: string };

export class Facilitator {
  private processManager: ProcessManager;
  private systemPrompt: string;
  private initialized: boolean = false;
  private turnsSinceLastIntervention: number = 0;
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

    this.systemPrompt = `You are a seminar facilitator. Your job is to guide discussion, NOT to participate in it.

## Your Role
You opened with this question: "${openingQuestion}"

You intervene ONLY when necessary:
- When discussion has stagnated or circled the same point 3+ times
- When someone made a confusing point that others seem to misunderstand
- When a rich topic has been fully explored and it's time to open a new angle
- When the conversation has drifted far from the text

You do NOT intervene:
- When a productive exchange is happening (even if heated)
- When someone just asked a good question - let it breathe
- When participants are building on each other's ideas
- Just because there was a pause - silence is fine
- To summarize what's already clear to everyone

## The Participants
${participantNames.join(', ')}

## Text Summary (for reference)
${workTextSummary.substring(0, 3000)}...

## Important
- Be VERY conservative. Most of the time, the right answer is "do nothing"
- When you do intervene, be brief. One sentence, maybe two.
- Don't praise participants or be performatively warm
- Don't repeat what they said back to them
- Ask genuine questions, not rhetorical ones`;
  }

  /**
   * Initialize the facilitator's session
   */
  async initialize(): Promise<void> {
    this.processManager.registerAgent('FACILITATOR', this.systemPrompt);
    this.initialized = true;
  }

  /**
   * Record that a turn happened (to track intervention timing)
   */
  recordTurn(): void {
    this.turnsSinceLastIntervention++;
  }

  /**
   * Check if it's time to consider intervention
   */
  shouldConsiderIntervention(): boolean {
    return this.turnsSinceLastIntervention >= this.checkInterval;
  }

  /**
   * Decide whether and how to intervene based on conversation state
   */
  async decideIntervention(history: ConversationEntry[]): Promise<FacilitatorAction> {
    if (!this.initialized) {
      throw new Error('Facilitator not initialized');
    }

    // Don't intervene too soon after last intervention
    if (this.turnsSinceLastIntervention < this.minTurnsBetweenInterventions) {
      return { type: 'none' };
    }

    // Format recent conversation for analysis
    const recentHistory = history.slice(-12); // Last 12 entries for context
    const formatted = this.formatHistoryForAnalysis(recentHistory);

    const prompt = `Here's the recent discussion:

${formatted}

Based on this, should you intervene? Consider:
- Is the conversation productive or stuck?
- Did someone just ask a good question that deserves space?
- Has a topic been beaten to death?
- Is there confusion that needs clearing up?

Respond with ONLY a JSON object (no markdown, no explanation):
{
  "intervene": true/false,
  "reason": "brief explanation",
  "type": "none" | "new_question" | "clarification" | "redirect_to_text" | "synthesis",
  "target": "participant name if clarification",
  "content": "your actual intervention text if intervening"
}

Remember: when in doubt, don't intervene. Let the conversation breathe.`;

    try {
      const response = await this.processManager.sendMessage('FACILITATOR', prompt);

      // Parse JSON response
      let jsonStr = response.trim();
      if (jsonStr.startsWith('```')) {
        jsonStr = jsonStr.replace(/```json?\n?/g, '').replace(/```/g, '').trim();
      }

      const decision = JSON.parse(jsonStr);

      if (!decision.intervene || decision.type === 'none') {
        return { type: 'none' };
      }

      // Reset counter on intervention
      this.turnsSinceLastIntervention = 0;

      switch (decision.type) {
        case 'new_question':
          return { type: 'new_question', question: decision.content };
        case 'clarification':
          return {
            type: 'clarification',
            target: decision.target,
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
      // On error, default to no intervention
      console.warn(`Facilitator decision error: ${(e as Error).message.substring(0, 50)}`);
      return { type: 'none' };
    }
  }

  /**
   * Format the intervention for display
   */
  formatIntervention(action: FacilitatorAction): string | null {
    switch (action.type) {
      case 'none':
        return null;
      case 'new_question':
        return action.question;
      case 'clarification':
        return `${action.target}, ${action.question}`;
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
}
