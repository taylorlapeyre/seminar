import type { AgentProfile, ConversationEntry, Config, AgentStance } from '../types/index.js';
import { buildSystemPrompt, buildStancePrompt } from '../prompts/systemPrompt.js';
import type { ProcessManager } from '../orchestrator/ProcessManager.js';

export class Agent {
  public readonly profile: AgentProfile;
  private systemPrompt: string = '';
  private processManager: ProcessManager | null = null;
  private config: Config;
  private seminarRules: string;
  private workText: string;
  private otherParticipants: string[];
  private preamble?: string;
  private initialized: boolean = false;

  constructor(
    profile: AgentProfile,
    seminarRules: string,
    workText: string,
    otherParticipants: string[],
    config: Config,
    preamble?: string
  ) {
    this.profile = profile;
    this.config = config;
    this.seminarRules = seminarRules;
    this.workText = workText;
    this.otherParticipants = otherParticipants;
    this.preamble = preamble;
  }

  get name(): string {
    return this.profile.name;
  }

  /**
   * Attach this agent to a ProcessManager
   */
  attachToProcessManager(manager: ProcessManager): void {
    this.processManager = manager;
  }

  /**
   * Generate the agent's stance on the text before the discussion begins.
   * This gives them a pre-formed opinion and things they want to say.
   */
  async generateStance(openingQuestion: string): Promise<AgentStance> {
    if (!this.processManager) {
      throw new Error(`Agent ${this.name} not attached to a ProcessManager`);
    }

    let stance: AgentStance;

    try {
      const stancePrompt = buildStancePrompt(this.profile, this.workText, openingQuestion);
      const response = await this.processManager.sendOneOffMessage(stancePrompt);

      // Extract JSON from response (might have markdown code blocks)
      let jsonStr = response.trim();
      if (jsonStr.startsWith('```')) {
        jsonStr = jsonStr.replace(/```json?\n?/g, '').replace(/```/g, '').trim();
      }

      stance = JSON.parse(jsonStr) as AgentStance;
    } catch (e) {
      // Fallback stance if generation or parsing fails
      console.warn(`  (Using default stance due to: ${(e as Error).message.substring(0, 50)}...)`);
      stance = this.generateFallbackStance();
    }

    this.profile.stance = stance;

    // Build the full system prompt with the stance
    this.systemPrompt = buildSystemPrompt(
      this.profile,
      this.seminarRules,
      this.workText,
      this.otherParticipants,
      this.preamble
    );

    // Register with the process manager now that we have the full prompt
    this.processManager.registerAgent(this.name, this.systemPrompt);
    this.initialized = true;

    return stance;
  }

  /**
   * Generate a fallback stance based on personality
   */
  private generateFallbackStance(): AgentStance {
    const p = this.profile.personality;

    // Choose type based on personality
    let type: AgentStance['type'];
    if (p.agreeableness < 0.3) {
      type = 'contrarian';
    } else if (p.agreeableness > 0.7) {
      type = 'connecting';
    } else if (p.intellectualHumility > 0.6) {
      type = 'exploratory';
    } else if (p.assertiveness > 0.6) {
      type = 'strong_thesis';
    } else {
      type = 'exploratory';
    }

    const stance: AgentStance = {
      type,
      thesis: "I'm still forming my thoughts on this",
      burningPoint: "I want to understand what the text is really getting at",
      textFocus: "the overall argument and structure",
    };

    // Add optional fields based on personality
    if (p.emotionalInvestment > 0.5) {
      stance.emotionalTrigger = "dismissive attitudes toward the text's main argument";
    }

    if (p.distractibility > 0.5) {
      stance.stuckPoint = "something that keeps nagging at me about this";
    }

    if (p.preparedness < 0.4) {
      stance.misreading = "I might be oversimplifying part of the argument";
    }

    return stance;
  }

  /**
   * Generate a response to the current conversation state.
   */
  async generateResponse(conversationHistory: ConversationEntry[]): Promise<string> {
    if (!this.processManager) {
      throw new Error(`Agent ${this.name} not attached to a ProcessManager`);
    }

    if (!this.initialized) {
      throw new Error(`Agent ${this.name} not initialized - call generateStance first`);
    }

    // Format the context for this turn
    const context = this.formatContextForTurn(conversationHistory);

    // Send to Claude Code process and get response
    const response = await this.processManager.sendMessage(this.name, context);

    // Post-process the response
    return this.postProcessResponse(response);
  }

  /**
   * Format the conversation context for the agent.
   */
  private formatContextForTurn(history: ConversationEntry[]): string {
    // Find where this agent last spoke
    let lastSpokeIndex = -1;
    for (let i = history.length - 1; i >= 0; i--) {
      if (history[i].speaker === this.name) {
        lastSpokeIndex = i;
        break;
      }
    }

    // Get messages since then
    const relevantHistory = history.slice(lastSpokeIndex + 1);

    if (relevantHistory.length === 0) {
      return "What do you think?";
    }

    // Format as conversation context
    const lines: string[] = [];

    for (const entry of relevantHistory) {
      if (entry.speaker === 'SILENCE') {
        lines.push('[silence]');
      } else {
        lines.push(`${entry.speaker}: ${entry.content}`);
      }
    }

    lines.push(`\nYou may speak.`);

    return lines.join('\n');
  }

  /**
   * Clean up the response from Claude
   */
  private postProcessResponse(response: string): string {
    let processed = response.trim();

    // Remove self-labels like "[Eleanor]:" or "Eleanor:" at the start
    const labelPattern = new RegExp(`^\\[?${this.profile.name}\\]?:\\s*`, 'i');
    processed = processed.replace(labelPattern, '');

    // Remove any quotation marks wrapping the entire response
    if (
      (processed.startsWith('"') && processed.endsWith('"')) ||
      (processed.startsWith("'") && processed.endsWith("'"))
    ) {
      processed = processed.slice(1, -1);
    }

    // Less aggressive truncation - let verbosity determine length more naturally
    const sentences = processed.match(/[^.!?]+[.!?]+/g) || [processed];
    const maxSentences = Math.ceil(6 + this.profile.personality.verbosity * 6);

    if (sentences.length > maxSentences) {
      processed = sentences.slice(0, maxSentences).join(' ').trim();
    }

    return processed;
  }
}
