import type { AgentProfile, AgentState, SpeakingWeights, DirectedSpeechResult } from '../types/index.js';
import type { UrgencyResult } from './UrgencyEvaluator.js';

export class TurnSelector {
  private agentProfiles: Map<string, AgentProfile>;
  private agentStates: Map<string, AgentState>;
  private dominanceScores: Map<string, number>;
  private lastSpeaker: string | null = null;
  private secondToLastSpeaker: string | null = null;
  private silenceChance: number;

  constructor(profiles: AgentProfile[], silenceChance: number = 0.15) {
    this.agentProfiles = new Map();
    this.agentStates = new Map();
    this.dominanceScores = new Map();
    this.silenceChance = silenceChance;

    for (const profile of profiles) {
      this.agentProfiles.set(profile.name, profile);
      this.agentStates.set(profile.name, {
        name: profile.name,
        turnsSinceSpoke: 999,
        totalTurns: 0,
      });

      // Calculate dominance score: low shyness + high assertiveness + high interruptingness
      const p = profile.personality;
      const dominance = (1 - p.shyness) * 0.4 + p.assertiveness * 0.4 + p.interruptingness * 0.2;
      this.dominanceScores.set(profile.name, dominance);
    }
  }

  selectNextSpeaker(directedSpeech: DirectedSpeechResult): string | null {
    const weights = this.calculateWeights(directedSpeech);

    if (!directedSpeech.directlyAddressed && this.shouldBeSilent(weights)) {
      return null;
    }

    const totalWeight = Object.values(weights).reduce((sum, w) => sum + w, 0);

    if (totalWeight === 0) {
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

    return Object.keys(weights)[0];
  }

  private calculateWeights(directedSpeech: DirectedSpeechResult): SpeakingWeights {
    const weights: SpeakingWeights = {};

    for (const [name, profile] of this.agentProfiles) {
      const state = this.agentStates.get(name)!;
      const p = profile.personality;
      const dominance = this.dominanceScores.get(name)!;

      // Base weight
      let weight = 1.0;

      // Dominance factor - dominant people speak 2-3x more
      // dominance ranges 0-1, we want multiplier of 0.5-2.5
      weight *= 0.5 + dominance * 2.0;

      // Low agreeableness = more eager to respond (to disagree)
      if (this.lastSpeaker && p.agreeableness < 0.4) {
        weight *= 1.4;
      }

      // High emotional investment = more likely to jump in
      if (p.emotionalInvestment > 0.6) {
        weight *= 1.2;
      }

      // Directed speech factors
      if (directedSpeech.directlyAddressed === name) {
        weight *= 5.0;
      } else if (directedSpeech.mentioned.includes(name)) {
        weight *= 1.5;
      }

      // Cooldown - can't speak twice in a row
      if (name === this.lastSpeaker) {
        weight = 0;
      } else if (name === this.secondToLastSpeaker) {
        // Reduced penalty for dominant speakers
        weight *= dominance > 0.6 ? 0.5 : 0.25;
      }

      // Minimal participation balancing - only boost if someone has been quiet for a LONG time
      // This allows some people to barely speak in a session
      if (state.turnsSinceSpoke > 10) {
        weight *= 1.3; // Small boost, not enough to override dominance
      }

      // More random noise for variety (±40%)
      weight *= 0.6 + Math.random() * 0.8;

      weights[name] = Math.max(0, weight);
    }

    return weights;
  }

  private shouldBeSilent(weights: SpeakingWeights): boolean {
    let silenceProb = this.silenceChance;

    const avgTurnsSinceSpoke =
      Array.from(this.agentStates.values()).reduce((sum, s) => sum + s.turnsSinceSpoke, 0) /
      this.agentStates.size;

    if (avgTurnsSinceSpoke < 2) {
      silenceProb *= 1.5;
    }

    return Math.random() < silenceProb;
  }

  recordTurn(speaker: string | null): void {
    this.secondToLastSpeaker = this.lastSpeaker;
    this.lastSpeaker = speaker;

    for (const state of this.agentStates.values()) {
      if (speaker && state.name === speaker) {
        state.turnsSinceSpoke = 0;
        state.totalTurns++;
      } else if (speaker) {
        state.turnsSinceSpoke++;
      }
    }
  }

  getStats(): { name: string; totalTurns: number }[] {
    return Array.from(this.agentStates.values())
      .map((s) => ({ name: s.name, totalTurns: s.totalTurns }))
      .sort((a, b) => b.totalTurns - a.totalTurns);
  }

  /**
   * Select next speaker based on urgency scores.
   * Applies personality-based modifiers and noise to the raw urgency scores.
   */
  selectByUrgency(urgencyScores: Map<string, UrgencyResult>): string | null {
    const adjustedScores: { name: string; score: number }[] = [];

    for (const [name, result] of urgencyScores) {
      const profile = this.agentProfiles.get(name);
      if (!profile) continue;

      const p = profile.personality;
      let score = result.score;

      // Can't speak twice in a row
      if (name === this.lastSpeaker) {
        adjustedScores.push({ name, score: -999 });
        continue;
      }

      // Penalty for speaking recently (second to last speaker)
      if (name === this.secondToLastSpeaker) {
        score -= 3;
      }

      // Shy people need more urgency to actually speak up
      if (p.shyness > 0.6) {
        score -= 2;
      }

      // Assertive people speak up even with moderate interest
      if (p.assertiveness > 0.6) {
        score += 1;
      }

      // High interruptingness = more likely to jump in even with moderate urgency
      if (p.interruptingness > 0.6) {
        score += 0.5;
      }

      // Add noise (more for less assertive people)
      // Assertive people are more consistent; shy/unassertive people have more variance
      const noiseRange = 2 * (1 - p.assertiveness);
      const noise = (Math.random() * 2 - 1) * noiseRange; // Random between -noiseRange and +noiseRange
      score += noise;

      // Boost if directly addressed (on top of the urgency the agent already felt)
      if (result.wasAddressed) {
        score += 2;
      }

      adjustedScores.push({ name, score });
    }

    // Sort by score descending
    adjustedScores.sort((a, b) => b.score - a.score);

    // If highest score is very low, return null for silence
    if (adjustedScores.length === 0 || adjustedScores[0].score < 2) {
      return null;
    }

    return adjustedScores[0].name;
  }
}
