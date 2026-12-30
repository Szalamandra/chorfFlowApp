// Reads XML piece by piece, so that a large file never has to be in memory as a whole tree.
import { SaxesParser } from 'saxes';

import { FileProblem } from './score';

export class XmlNode {
  children: XmlNode[] = [];
  text = '';
  constructor(
    readonly name: string,
    readonly attributes: Readonly<Record<string, string>>,
  ) {}
  first(name: string): XmlNode | undefined {
    return this.children.find((child) => child.name === name);
  }
  all(name: string): XmlNode[] {
    return this.children.filter((child) => child.name === name);
  }
  /** The text of a child, without spaces around it, or null when it is missing or empty. */
  value(name: string): string | null {
    return this.first(name)?.text.trim() || null;
  }
  number(name: string): number | null {
    const text = this.value(name);
    const number = text === null ? NaN : Number(text);
    return Number.isFinite(number) ? number : null;
  }
}

/** Calls `onNode` for every element that closes, with the elements around it. When it gives true, the element is forgotten. */
export function readXml(text: string, onNode: (node: XmlNode, around: readonly XmlNode[]) => boolean): void {
  const parser = new SaxesParser();
  const open: XmlNode[] = [];
  parser.on('error', (error) => {
    throw new FileProblem(`The file is damaged: ${error.message}`);
  });
  parser.on('opentag', ({ name, attributes }) => {
    const node = new XmlNode(name, attributes as Record<string, string>);
    open.at(-1)?.children.push(node);
    open.push(node);
  });
  const addText = (part: string) => {
    const node = open.at(-1);
    if (node) node.text += part;
  };
  parser.on('text', addText);
  parser.on('cdata', addText);
  parser.on('closetag', () => {
    const node = open.pop();
    if (node && onNode(node, open)) open.at(-1)?.children.pop();
  });
  parser.write(text).close();
}
