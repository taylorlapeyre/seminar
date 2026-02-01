import type {
  Personality,
  PhilosophicalLeaning,
  AcademicBackground,
  AgentProfile,
  ConversationalStyle,
} from '../types/index.js';

const PHILOSOPHICAL_LEANINGS: PhilosophicalLeaning[] = [
  'stoic',
  'existentialist',
  'pragmatist',
  'empiricist',
  'religious_traditional',
  'skeptic',
  'romantic',
  'rationalist',
  'naturalist',
  'idealist',
];

const ACADEMIC_BACKGROUNDS: AcademicBackground[] = [
  'philosophy',
  'literature',
  'sciences',
  'theology',
  'history',
  'classics',
  'psychology',
  'political_science',
  'arts',
];

const CONVERSATIONAL_STYLES: ConversationalStyle[] = [
  'casual',
  'thoughtful',
  'direct',
  'meandering',
  'provocative',
];

const NAMES = [
  'Eleanor',
  'Marcus',
  'James',
  'Sofia',
  'William',
  'Catherine',
  'Theodore',
  'Margaret',
  'Oliver',
  'Helena',
  'Francis',
  'Beatrice',
  'Edmund',
  'Clara',
  'Vincent',
  'Lydia',
];

// Beta distribution sampling for natural trait clustering
function betaRandom(alpha: number, beta: number): number {
  const gammaAlpha = gammaVariate(alpha);
  const gammaBeta = gammaVariate(beta);
  return gammaAlpha / (gammaAlpha + gammaBeta);
}

// Gamma distribution sampling (Marsaglia and Tsang's method)
function gammaVariate(shape: number): number {
  if (shape < 1) {
    return gammaVariate(shape + 1) * Math.pow(Math.random(), 1 / shape);
  }

  const d = shape - 1 / 3;
  const c = 1 / Math.sqrt(9 * d);

  while (true) {
    let x: number;
    let v: number;

    do {
      x = normalRandom();
      v = 1 + c * x;
    } while (v <= 0);

    v = v * v * v;
    const u = Math.random();

    if (u < 1 - 0.0331 * (x * x) * (x * x)) {
      return d * v;
    }

    if (Math.log(u) < 0.5 * x * x + d * (1 - v + Math.log(v))) {
      return d * v;
    }
  }
}

// Box-Muller transform for normal distribution
function normalRandom(): number {
  const u1 = Math.random();
  const u2 = Math.random();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

// Generate a trait value using beta distribution
function generateTrait(alpha: number = 2, beta: number = 2): number {
  return Math.max(0, Math.min(1, betaRandom(alpha, beta)));
}

function pickRandom<T>(array: T[]): T {
  return array[Math.floor(Math.random() * array.length)];
}

function pickMultiple<T>(array: T[], min: number, max: number): T[] {
  const count = min + Math.floor(Math.random() * (max - min + 1));
  const shuffled = [...array].sort(() => Math.random() - 0.5);
  return shuffled.slice(0, count);
}

export class PersonalityGenerator {
  private usedNames: Set<string> = new Set();

  generatePersonality(): Personality {
    return {
      // Core traits
      shyness: generateTrait(2, 2.5),
      assertiveness: generateTrait(2, 2),
      warmth: generateTrait(2.5, 2),
      intellectualHumility: generateTrait(2, 2),

      // Conversational dynamics
      agreeableness: generateTrait(2, 2),
      formality: generateTrait(1.5, 4), // Most casual
      focusedness: generateTrait(2, 2.5),
      interruptingness: generateTrait(2, 3),

      // Realism traits - calibrated for moderate messiness
      articulateness: generateTrait(3, 2),      // Most articulate, some struggle
      preparedness: generateTrait(2, 2),         // Even spread
      emotionalInvestment: generateTrait(2, 3),  // Most detached, few invested
      selfContradiction: generateTrait(1.5, 4),  // Rare
      distractibility: generateTrait(2, 3),      // Most focused, some wander

      // Philosophical leanings (1-3)
      philosophicalLeanings: pickMultiple(PHILOSOPHICAL_LEANINGS, 1, 3),

      // Communication style
      verbosity: generateTrait(2, 2.5),
      questionAsking: generateTrait(2, 2),
      citationFrequency: generateTrait(2, 3),
      conversationalStyle: pickRandom(CONVERSATIONAL_STYLES),

      // Background
      academicBackground: pickRandom(ACADEMIC_BACKGROUNDS),
    };
  }

  generateName(): string {
    const availableNames = NAMES.filter((n) => !this.usedNames.has(n));
    if (availableNames.length === 0) {
      const suffix = this.usedNames.size - NAMES.length + 1;
      return `Participant${suffix}`;
    }
    const name = pickRandom(availableNames);
    this.usedNames.add(name);
    return name;
  }

  generateAgent(): AgentProfile {
    return {
      name: this.generateName(),
      personality: this.generatePersonality(),
    };
  }

  generateAgents(count: number): AgentProfile[] {
    return Array.from({ length: count }, () => this.generateAgent());
  }

  reset(): void {
    this.usedNames.clear();
  }
}

// Helper to describe personality (for debugging/logging)
export function describePersonality(p: Personality): string {
  const traits: string[] = [];

  // Dominance indicator (for turn selection)
  const dominance = (1 - p.shyness) * 0.4 + p.assertiveness * 0.4 + p.interruptingness * 0.2;
  if (dominance > 0.65) traits.push('dominant');
  else if (dominance < 0.35) traits.push('quiet');

  if (p.agreeableness < 0.3) traits.push('contrarian');
  else if (p.agreeableness > 0.7) traits.push('agreeable');

  if (p.articulateness < 0.35) traits.push('inarticulate');
  else if (p.articulateness > 0.75) traits.push('articulate');

  if (p.preparedness < 0.3) traits.push('underprepared');

  if (p.emotionalInvestment > 0.7) traits.push('emotionally invested');

  if (p.distractibility > 0.6) traits.push('easily distracted');

  traits.push(`${p.conversationalStyle} style`);

  const background = p.academicBackground.replace('_', ' ');

  const traitStr = traits.length > 0 ? traits.join(', ') : 'balanced';
  return `${traitStr} | ${background}`;
}
