import type { Agent } from '../agents/Agent.js';
import type { ProcessManager } from './ProcessManager.js';
import type { DirectedSpeechResult } from '../types/index.js';
import { buildUrgencyPrompt } from '../prompts/urgencyPrompt.js';

export interface UrgencyResult {
  agentName: string;
  score: number;
  wasAddressed: boolean;
}

export class UrgencyEvaluator {
  private processManager: ProcessManager;

  constructor(processManager: ProcessManager) {
    this.processManager = processManager;
  }

  /**
   * Evaluate urgency for all agents in parallel.
   * Returns a map of agent name to urgency score (0-10).
   */
  async evaluateAll(
    agents: Agent[],
    lastMessage: string,
    directedSpeech: DirectedSpeechResult
  ): Promise<Map<string, UrgencyResult>> {
    const prompts: { id: string; prompt: string; wasAddressed: boolean }[] = [];

    for (const agent of agents) {
      const stance = agent.profile.stance;
      if (!stance) {
        continue;
      }

      const wasAddressed =
        directedSpeech.directlyAddressed === agent.name ||
        directedSpeech.mentioned.includes(agent.name);

      const prompt = buildUrgencyPrompt(
        agent.name,
        stance,
        lastMessage,
        wasAddressed
      );

      prompts.push({ id: agent.name, prompt, wasAddressed });
    }

    // Run all evaluations in parallel using Haiku for speed
    const responses = await this.processManager.sendParallelOneOffMessages(
      prompts.map((p) => ({ id: p.id, prompt: p.prompt }))
    );

    // Parse responses into scores
    const results = new Map<string, UrgencyResult>();

    for (const { id, wasAddressed } of prompts) {
      const response = responses.get(id);
      const score = this.parseScore(response);

      results.set(id, {
        agentName: id,
        score,
        wasAddressed,
      });
    }

    return results;
  }

  /**
   * Parse the LLM response into a numeric score.
   * Defaults to low urgency (2) on parse failure.
   */
  private parseScore(response: string | undefined): number {
    if (!response) {
      return 2; // Default to low urgency on failure
    }

    // Extract first number from response
    const match = response.match(/\d+(\.\d+)?/);
    if (!match) {
      return 2;
    }

    const score = parseFloat(match[0]);

    // Clamp to 0-10 range
    return Math.max(0, Math.min(10, score));
  }
}
