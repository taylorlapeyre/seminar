export type PhilosophicalLeaning =
  | 'stoic'
  | 'existentialist'
  | 'pragmatist'
  | 'empiricist'
  | 'religious_traditional'
  | 'skeptic'
  | 'romantic'
  | 'rationalist'
  | 'naturalist'
  | 'idealist';

export type AcademicBackground =
  | 'philosophy'
  | 'literature'
  | 'sciences'
  | 'theology'
  | 'history'
  | 'classics'
  | 'psychology'
  | 'political_science'
  | 'arts';

export type ConversationalStyle =
  | 'casual'        // "I mean, isn't it kinda..."
  | 'thoughtful'    // Pauses, hedges, thinks aloud
  | 'direct'        // Gets to the point, can be blunt
  | 'meandering'    // Goes on tangents, circles back
  | 'provocative';  // Likes to challenge, play devil's advocate

export type StanceType =
  | 'strong_thesis'    // Has a clear argument they want to make
  | 'skeptical'        // Doubts the text's premise or value
  | 'exploratory'      // Genuinely uncertain, wants to figure it out
  | 'contrarian'       // Tends to push back on whatever others say
  | 'connecting'       // Always linking to other ideas/experiences
  | 'close_reader';    // Focuses on specific passages and language

export interface Personality {
  // Core traits (0.0 - 1.0)
  shyness: number;
  assertiveness: number;
  warmth: number;
  intellectualHumility: number;

  // Conversational dynamics
  agreeableness: number;        // How likely to go along vs. push back
  formality: number;            // 0 = very casual, 1 = academic/formal
  focusedness: number;          // How likely to stay on topic vs. tangent
  interruptingness: number;     // How likely to jump in mid-thought

  // Philosophical leanings (1-3 selected)
  philosophicalLeanings: PhilosophicalLeaning[];

  // Communication style
  verbosity: number;
  questionAsking: number;
  citationFrequency: number;
  conversationalStyle: ConversationalStyle;

  // Background
  academicBackground: AcademicBackground;
}

export interface AgentStance {
  type: StanceType;
  thesis: string;           // Their main idea or question going in
  burningPoint: string;     // Something they really want to say at some point
  textFocus: string;        // A passage or idea they keep coming back to
}

export interface AgentProfile {
  name: string;
  personality: Personality;
  stance?: AgentStance;     // Developed after reading the text
}

export interface ConversationEntry {
  speaker: string; // Agent name or 'FACILITATOR' or 'SILENCE'
  content: string;
  timestamp: Date;
  turnNumber: number;
}

export interface SpeakingWeights {
  [agentName: string]: number;
}

export interface DirectedSpeechResult {
  directlyAddressed: string | null;
  mentioned: string[];
}

export interface Config {
  agentCount: number;
  maxTurns: number;
  textPath: string;
  rulesPath: string;
  preamblePath?: string;
  outputDir: string;
  openingQuestion: string;
  silenceChance: number;
  maxResponseTokens: number;
  model: string;
}

export interface AgentState {
  name: string;
  turnsSinceSpoke: number;
  totalTurns: number;
}

export interface OrchestratorState {
  currentTurn: number;
  conversationHistory: ConversationEntry[];
  agentStates: Map<string, AgentState>;
  lastSpeaker: string | null;
  secondToLastSpeaker: string | null;
}
