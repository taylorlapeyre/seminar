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
    // Most people are relatively casual - formality skewed low
    const formality = generateTrait(1.5, 4);

    // Agreeableness varies but we want some disagreeable people
    const agreeableness = generateTrait(2, 2);

    return {
      // Core traits
      shyness: generateTrait(2, 2.5), // Slightly skewed toward less shy
      assertiveness: generateTrait(2, 2),
      warmth: generateTrait(2.5, 2), // Slightly warm
      intellectualHumility: generateTrait(2, 2),

      // Conversational dynamics - these drive naturalness
      agreeableness,
      formality,
      focusedness: generateTrait(2, 2.5), // Slightly unfocused (more tangents)
      interruptingness: generateTrait(2, 3), // Most people don't interrupt much

      // Philosophical leanings (1-3)
      philosophicalLeanings: pickMultiple(PHILOSOPHICAL_LEANINGS, 1, 3),

      // Communication style
      verbosity: generateTrait(2, 2.5), // Slightly concise
      questionAsking: generateTrait(2, 2),
      citationFrequency: generateTrait(2, 3), // Most people don't cite that much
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

// Helper to describe personality in natural language (for debugging/logging)
export function describePersonality(p: Personality): string {
  const traits: string[] = [];

  if (p.shyness > 0.7) traits.push('reserved');
  else if (p.shyness < 0.3) traits.push('outspoken');

  if (p.agreeableness < 0.3) traits.push('contrarian');
  else if (p.agreeableness > 0.7) traits.push('agreeable');

  if (p.formality > 0.7) traits.push('formal');
  else if (p.formality < 0.3) traits.push('casual');

  if (p.assertiveness > 0.7) traits.push('assertive');
  else if (p.assertiveness < 0.3) traits.push('tentative');

  if (p.focusedness < 0.3) traits.push('tangential');
  else if (p.focusedness > 0.7) traits.push('focused');

  if (p.warmth > 0.7) traits.push('warm');
  else if (p.warmth < 0.3) traits.push('detached');

  traits.push(`${p.conversationalStyle} style`);

  const background = p.academicBackground.replace('_', ' ');
  const leanings = p.philosophicalLeanings.join(', ').replace(/_/g, ' ');

  const traitStr = traits.length > 0 ? traits.join(', ') : 'balanced';
  return `${traitStr} | background: ${background} | leanings: ${leanings}`;
}
