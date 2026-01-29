import fs from 'fs/promises';
import pdf from 'pdf-parse';

export class TextProcessor {
  private textContent: string | null = null;

  async loadPDF(filePath: string): Promise<string> {
    const dataBuffer = await fs.readFile(filePath);
    const data = await pdf(dataBuffer);
    this.textContent = data.text;
    return this.textContent;
  }

  async loadText(filePath: string): Promise<string> {
    const content = await fs.readFile(filePath, 'utf-8');
    this.textContent = content;
    return this.textContent;
  }

  async load(filePath: string): Promise<string> {
    const ext = filePath.toLowerCase().split('.').pop();

    if (ext === 'pdf') {
      return this.loadPDF(filePath);
    } else {
      // Treat as plain text (.txt, .md, or any other extension)
      return this.loadText(filePath);
    }
  }

  getTextContent(): string {
    if (!this.textContent) {
      throw new Error('No text content loaded. Call loadPDF first.');
    }
    return this.textContent;
  }

  // Extract a relevant passage around a keyword for citation help
  findPassage(keyword: string, contextChars: number = 200): string | null {
    if (!this.textContent) return null;

    const lowerContent = this.textContent.toLowerCase();
    const lowerKeyword = keyword.toLowerCase();
    const index = lowerContent.indexOf(lowerKeyword);

    if (index === -1) return null;

    const start = Math.max(0, index - contextChars);
    const end = Math.min(this.textContent.length, index + keyword.length + contextChars);

    let passage = this.textContent.slice(start, end);

    // Clean up to start/end at word boundaries
    if (start > 0) {
      const firstSpace = passage.indexOf(' ');
      if (firstSpace > 0) {
        passage = '...' + passage.slice(firstSpace + 1);
      }
    }

    if (end < this.textContent.length) {
      const lastSpace = passage.lastIndexOf(' ');
      if (lastSpace > 0) {
        passage = passage.slice(0, lastSpace) + '...';
      }
    }

    return passage;
  }

  // Get a summary of the text structure (for system prompts)
  getSummary(maxLength: number = 2000): string {
    if (!this.textContent) return '';

    if (this.textContent.length <= maxLength) {
      return this.textContent;
    }

    // Return beginning and indicate there's more
    return this.textContent.slice(0, maxLength) + '\n\n[Text continues...]';
  }
}
