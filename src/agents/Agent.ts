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
  private stanceGenerated: boolean = false;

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
   * Attach this agent to a ProcessManager (called by Orchestrator during initialization)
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

    const stancePrompt = buildStancePrompt(this.profile, this.workText, openingQuestion);

    // Use a one-off call (not the persistent session) to generate stance
    const response = await this.processManager.sendOneOffMessage(stancePrompt);

    try {
      // Extract JSON from response (might have markdown code blocks)
      let jsonStr = response.trim();
      if (jsonStr.startsWith('```')) {
        jsonStr = jsonStr.replace(/```json?\n?/g, '').replace(/```/g, '').trim();
      }

      const stance = JSON.parse(jsonStr) as AgentStance;
      this.profile.stance = stance;
      this.stanceGenerated = true;

      // Now build the full system prompt with the stance
      this.systemPrompt = buildSystemPrompt(
        this.profile,
        this.seminarRules,
        this.workText,
        this.otherParticipants,
        this.preamble
      );

      // Register with the process manager now that we have the full prompt
      this.processManager.registerAgent(this.name, this.systemPrompt);

      return stance;
    } catch (e) {
      // Fallback stance if parsing fails
      console.warn(`Failed to parse stance for ${this.name}, using default`);
      const fallbackStance: AgentStance = {
        type: 'exploratory',
        thesis: "I'm still figuring out what I think about this",
        burningPoint: 'I want to understand the main argument better',
        textFocus: 'the overall structure and flow',
      };
      this.profile.stance = fallbackStance;
      this.stanceGenerated = true;

      this.systemPrompt = buildSystemPrompt(
        this.profile,
        this.seminarRules,
        this.workText,
        this.otherParticipants,
        this.preamble
      );

      this.processManager.registerAgent(this.name, this.systemPrompt);

      return fallbackStance;
    }
  }

  /**
   * Generate a response to the current conversation state.
   */
  async generateResponse(conversationHistory: ConversationEntry[]): Promise<string> {
    if (!this.processManager) {
      throw new Error(`Agent ${this.name} not attached to a ProcessManager`);
    }

    if (!this.stanceGenerated) {
      throw new Error(`Agent ${this.name} stance not generated - call generateStance first`);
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
