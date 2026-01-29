import type { AgentProfile, AgentState, SpeakingWeights, DirectedSpeechResult } from '../types/index.js';

export class TurnSelector {
  private agentProfiles: Map<string, AgentProfile>;
  private agentStates: Map<string, AgentState>;
  private lastSpeaker: string | null = null;
  private secondToLastSpeaker: string | null = null;
  private silenceChance: number;

  constructor(profiles: AgentProfile[], silenceChance: number = 0.15) {
    this.agentProfiles = new Map();
    this.agentStates = new Map();
    this.silenceChance = silenceChance;

    for (const profile of profiles) {
      this.agentProfiles.set(profile.name, profile);
      this.agentStates.set(profile.name, {
        name: profile.name,
        turnsSinceSpoke: 999, // Large number so everyone starts "cold"
        totalTurns: 0,
      });
    }
  }

  selectNextSpeaker(directedSpeech: DirectedSpeechResult): string | null {
    const weights = this.calculateWeights(directedSpeech);

    // Check for silence (but not if someone is directly addressed)
    if (!directedSpeech.directlyAddressed && this.shouldBeSilent(weights)) {
      return null; // Silence
    }

    // Weighted random selection
    const totalWeight = Object.values(weights).reduce((sum, w) => sum + w, 0);

    if (totalWeight === 0) {
      // Edge case: all weights are 0, pick randomly from non-last speakers
      const eligible = Array.from(this.agentProfiles.keys()).filter(
        (name) => name !== this.lastSpeaker
      );
      return eligible[Math.floor(Math.random() * eligible.length)] || null;
    }

    let random = Math.random() * totalWeight;

    for (const [name, weight] of Object.entries(weights)) {
      random -= weight;
      if (random <= 0) {
        return name;
      }
    }

    // Fallback (shouldn't reach here)
    return Object.keys(weights)[0];
  }

  private calculateWeights(directedSpeech: DirectedSpeechResult): SpeakingWeights {
    const weights: SpeakingWeights = {};

    for (const [name, profile] of this.agentProfiles) {
      const state = this.agentStates.get(name)!;
      const personality = profile.personality;

      // Base weight
      let weight = 1.0;

      // Shyness factor: shy agents (0.7+) speak less frequently
      // Formula: weight *= (1 - shyness * 0.8)
      // At shyness=0: weight *= 1.0
      // At shyness=0.5: weight *= 0.6
      // At shyness=1.0: weight *= 0.2
      weight *= 1 - personality.shyness * 0.8;

      // Directed speech factors
      if (directedSpeech.directlyAddressed === name) {
        weight *= 5.0; // Strong boost if directly addressed
      } else if (directedSpeech.mentioned.includes(name)) {
        weight *= 1.5; // Moderate boost if mentioned
      }

      // Cooldown factor
      if (name === this.lastSpeaker) {
        weight = 0; // Cannot speak twice in a row
      } else if (name === this.secondToLastSpeaker) {
        weight *= 0.3; // Penalty for speaking too frequently
      }

      // Participation balancing: boost those who haven't spoken recently
      if (state.turnsSinceSpoke > 5) {
        weight *= 1.2; // Slight boost for quiet participants
      }

      // Random noise for variety (±20%)
      weight *= 0.8 + Math.random() * 0.4;

      weights[name] = Math.max(0, weight);
    }

    return weights;
  }

  private shouldBeSilent(weights: SpeakingWeights): boolean {
    // Base silence chance
    let silenceProb = this.silenceChance;

    // Increase silence probability if conversation has been rapid
    // (many turns without silence)
    const avgTurnsSinceSpoke =
      Array.from(this.agentStates.values()).reduce((sum, s) => sum + s.turnsSinceSpoke, 0) /
      this.agentStates.size;

    if (avgTurnsSinceSpoke < 2) {
      silenceProb *= 1.5; // More likely to pause after rapid exchange
    }

    return Math.random() < silenceProb;
  }

  recordTurn(speaker: string | null): void {
    // Update last speakers
    this.secondToLastSpeaker = this.lastSpeaker;
    this.lastSpeaker = speaker;

    // Update all agent states
    for (const state of this.agentStates.values()) {
      if (speaker && state.name === speaker) {
        state.turnsSinceSpoke = 0;
        state.totalTurns++;
      } else if (speaker) {
        // Only increment turnsSinceSpoke for non-silence turns
        state.turnsSinceSpoke++;
      }
    }
  }

  getStats(): { name: string; totalTurns: number }[] {
    return Array.from(this.agentStates.values())
      .map((s) => ({ name: s.name, totalTurns: s.totalTurns }))
      .sort((a, b) => b.totalTurns - a.totalTurns);
  }
}
