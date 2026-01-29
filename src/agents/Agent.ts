import Anthropic from '@anthropic-ai/sdk';
import type { AgentProfile, ConversationEntry, Config } from '../types/index.js';
import { buildSystemPrompt } from '../prompts/systemPrompt.js';

export class Agent {
  private client: Anthropic;
  private systemPrompt: string;
  public readonly profile: AgentProfile;
  private config: Config;

  constructor(
    profile: AgentProfile,
    seminarRules: string,
    workText: string,
    otherParticipants: string[],
    config: Config,
    preamble?: string
  ) {
    this.client = new Anthropic();
    this.profile = profile;
    this.config = config;
    this.systemPrompt = buildSystemPrompt(profile, seminarRules, workText, otherParticipants, preamble);
  }

  get name(): string {
    return this.profile.name;
  }

  async generateResponse(conversationHistory: ConversationEntry[]): Promise<string> {
    const messages = this.formatConversationForAPI(conversationHistory);

    const response = await this.client.messages.create({
      model: this.config.model,
      max_tokens: this.config.maxResponseTokens,
      system: this.systemPrompt,
      messages: messages,
    });

    const content = response.content[0];
    if (content.type !== 'text') {
      throw new Error('Unexpected response type from Claude API');
    }

    return this.postProcessResponse(content.text);
  }

  private formatConversationForAPI(
    history: ConversationEntry[]
  ): Array<{ role: 'user' | 'assistant'; content: string }> {
    const messages: Array<{ role: 'user' | 'assistant'; content: string }> = [];

    for (const entry of history) {
      const formattedContent =
        entry.speaker === 'SILENCE'
          ? '[A thoughtful pause as participants consider what has been said.]'
          : `[${entry.speaker}]: ${entry.content}`;

      // From this agent's perspective, their own messages are "assistant" and others are "user"
      if (entry.speaker === this.profile.name) {
        messages.push({ role: 'assistant', content: formattedContent });
      } else {
        // Combine consecutive "user" messages to avoid API issues
        if (messages.length > 0 && messages[messages.length - 1].role === 'user') {
          messages[messages.length - 1].content += '\n\n' + formattedContent;
        } else {
          messages.push({ role: 'user', content: formattedContent });
        }
      }
    }

    // Ensure we end with a user message (the prompt for response)
    if (messages.length === 0 || messages[messages.length - 1].role === 'assistant') {
      messages.push({
        role: 'user',
        content: 'Please contribute to the discussion.',
      });
    }

    return messages;
  }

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

    // Truncate overly long responses (monologue prevention)
    const sentences = processed.match(/[^.!?]+[.!?]+/g) || [processed];
    const maxSentences = Math.ceil(8 * (1 + this.profile.personality.verbosity * 0.5));

    if (sentences.length > maxSentences) {
      processed = sentences.slice(0, maxSentences).join(' ').trim();
    }

    return processed;
  }
}
