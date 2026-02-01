import type { AgentStance } from '../types/index.js';

export function buildUrgencyPrompt(
  name: string,
  stance: AgentStance,
  lastMessage: string,
  wasAddressed: boolean
): string {
  let prompt = `You are ${name}. You're in a book discussion.\n\n`;

  prompt += `Your thesis: "${stance.thesis}"\n`;
  prompt += `Something you want to say: "${stance.burningPoint}"\n`;

  if (stance.emotionalTrigger) {
    prompt += `Topic that gets you defensive: "${stance.emotionalTrigger}"\n`;
  }
  if (stance.stuckPoint) {
    prompt += `Something you keep returning to: "${stance.stuckPoint}"\n`;
  }

  prompt += `\nLast thing said: "${lastMessage}"\n`;

  if (wasAddressed) {
    prompt += `(They were speaking to you directly.)\n`;
  }

  prompt += `\nHow urgently do you want to respond? (0 = nothing to add, 10 = need to speak)\nJust the number:`;

  return prompt;
}
